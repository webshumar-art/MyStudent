import { and, eq, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { calendarEvents, exams, notifications, reminders, subjects, tasks } from '../db/schema.ts';
import { broadcastToUser } from './realtime.ts';
import { sendWebPushToUser } from './push.ts';

function linkPathForReminderType(type: string): string {
  switch (type) {
    case 'TASK':
      return '/academic/tasks';
    case 'EXAM':
      return '/academic/exams';
    case 'EVENT':
      return '/academic/calendar';
    case 'STUDY':
      return '/study';
    case 'GOAL':
    default:
      return '/reminders';
  }
}

function advanceNextTrigger(currentTrigger: Date, frequency: string, now: Date): Date | null {
  if (frequency === 'ONCE') return null;

  const stepDays = frequency === 'WEEKLY' ? 7 : 1;
  const next = new Date(currentTrigger.getTime());
  // Advance past `now` so a user returning after multiple missed days doesn't get spammed repeatedly
  let safety = 0;
  while (next.getTime() <= now.getTime() && safety < 400) {
    next.setUTCDate(next.getUTCDate() + stepDays);
    safety++;
  }
  return next;
}

/**
 * Evaluates due active reminders for a user using atomic conditional updates
 * so concurrent requests can never emit duplicate notifications.
 */
export async function processDueRemindersForUser(userId: string): Promise<number> {
  const now = new Date();
  let triggeredCount = 0;
  const pushPayloads: Array<{ title: string; body: string; url: string }> = [];

  try {
    const dueRows = await db
      .select()
      .from(reminders)
      .where(
        and(
          eq(reminders.userId, userId),
          eq(reminders.isActive, true),
          lte(reminders.nextTriggerAt, now)
        )
      );

    if (dueRows.length === 0) return 0;

    for (const r of dueRows) {
      if (!r.nextTriggerAt) continue;
      const oldTrigger = r.nextTriggerAt;
      const nextTrigger = advanceNextTrigger(oldTrigger, r.frequency, now);
      const keepActive = r.frequency !== 'ONCE';

      const claimed = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(reminders)
          .set({
            lastTriggeredAt: now,
            nextTriggerAt: nextTrigger,
            isActive: keepActive,
            updatedAt: now,
          })
          .where(
            and(
              eq(reminders.id, r.id),
              eq(reminders.userId, userId),
              eq(reminders.isActive, true),
              eq(reminders.nextTriggerAt, oldTrigger)
            )
          )
          .returning();

        if (!updated) return null;

        const typeLabel =
          r.reminderType === 'EXAM'
            ? 'Recordatorio de examen'
            : r.reminderType === 'TASK'
            ? 'Recordatorio de deberes'
            : r.reminderType === 'EVENT'
            ? 'Recordatorio de evento'
            : r.reminderType === 'STUDY'
            ? 'Recordatorio de estudio'
            : 'Objetivo académico';

        const defaultBody = r.targetAt
          ? `${r.title} · Programado para ${new Date(r.targetAt).toLocaleString('es-ES', {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })}`
          : r.title;

        const notifTitle = `${typeLabel}: ${r.title}`;
        const notifBody = r.message?.trim() || defaultBody;
        const linkPath = linkPathForReminderType(r.reminderType);

        await tx.insert(notifications).values({
          userId,
          type: 'REMINDER',
          title: notifTitle,
          body: notifBody,
          linkPath,
        });

        return { title: notifTitle, body: notifBody, url: linkPath };
      });

      if (claimed) {
        triggeredCount++;
        pushPayloads.push(claimed);
      }
    }

    if (triggeredCount > 0) {
      broadcastToUser(userId, {
        type: 'notification:new',
        payload: { refresh: true, source: 'reminder' },
      });
      for (const p of pushPayloads.slice(0, 3)) {
        void sendWebPushToUser(userId, 'ACADEMIC', p);
      }
    }
  } catch (err) {
    console.error('Error processing due reminders:', err);
  }

  return triggeredCount;
}

export interface SmartSuggestion {
  key: string;
  reminderType: 'EXAM' | 'TASK' | 'EVENT';
  targetId: string;
  subjectId: string | null;
  title: string;
  targetAt: string;
  suggestedOffsetMinutes: number;
  reason: string;
}

export async function getSmartReminderSuggestions(userId: string): Promise<SmartSuggestion[]> {
  const now = new Date();
  const in14Days = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

  const [examRows, taskRows, eventRows, existingReminders, subjectRows] = await Promise.all([
    db
      .select({
        id: exams.id,
        subjectId: exams.subjectId,
        title: exams.title,
        examDate: exams.examDate,
        examTime: exams.examTime,
      })
      .from(exams)
      .where(eq(exams.userId, userId)),
    db
      .select({
        id: tasks.id,
        subjectId: tasks.subjectId,
        title: tasks.title,
        dueDate: tasks.dueDate,
        status: tasks.status,
      })
      .from(tasks)
      .where(eq(tasks.userId, userId)),
    db.select().from(calendarEvents).where(eq(calendarEvents.userId, userId)),
    db
      .select({
        reminderType: reminders.reminderType,
        targetId: reminders.targetId,
      })
      .from(reminders)
      .where(and(eq(reminders.userId, userId), eq(reminders.isActive, true))),
    db
      .select({ id: subjects.id, name: subjects.name })
      .from(subjects)
      .where(eq(subjects.userId, userId)),
  ]);

  const subjectMap = new Map(subjectRows.map((s) => [s.id, s.name]));
  const coveredKeys = new Set(
    existingReminders
      .filter((r) => r.targetId)
      .map((r) => `${r.reminderType}:${r.targetId}`)
  );

  const suggestions: SmartSuggestion[] = [];

  for (const ex of examRows) {
    if (coveredKeys.has(`EXAM:${ex.id}`)) continue;
    const examDt = new Date(ex.examDate);
    if (examDt <= now || examDt > in14Days) continue;

    // Combine examDate with examTime if provided
    if (ex.examTime && /^\d{2}:\d{2}/.test(ex.examTime)) {
      const [hh, mm] = ex.examTime.split(':').map(Number);
      examDt.setHours(hh, mm, 0, 0);
    }
    const subj = ex.subjectId ? subjectMap.get(ex.subjectId) : null;
    suggestions.push({
      key: `EXAM:${ex.id}`,
      reminderType: 'EXAM',
      targetId: ex.id,
      subjectId: ex.subjectId,
      title: ex.title,
      targetAt: examDt.toISOString(),
      suggestedOffsetMinutes: 1440,
      reason: `${subj ? `${subj} · ` : ''}Examen el ${examDt.toLocaleDateString('es-ES', {
        day: '2-digit',
        month: 'short',
      })} — avisar 1 día antes`,
    });
  }

  for (const t of taskRows) {
    if (t.status === 'COMPLETED' || !t.dueDate) continue;
    if (coveredKeys.has(`TASK:${t.id}`)) continue;
    const dueDt = new Date(t.dueDate);
    if (dueDt <= now || dueDt > in14Days) continue;

    const subj = t.subjectId ? subjectMap.get(t.subjectId) : null;
    suggestions.push({
      key: `TASK:${t.id}`,
      reminderType: 'TASK',
      targetId: t.id,
      subjectId: t.subjectId,
      title: t.title,
      targetAt: dueDt.toISOString(),
      suggestedOffsetMinutes: 1440,
      reason: `${subj ? `${subj} · ` : ''}Entrega el ${dueDt.toLocaleDateString('es-ES', {
        day: '2-digit',
        month: 'short',
      })} — avisar 1 día antes`,
    });
  }

  for (const ev of eventRows) {
    if (coveredKeys.has(`EVENT:${ev.id}`)) continue;
    const startDt = new Date(ev.startAt);
    if (startDt <= now || startDt > in14Days) continue;

    suggestions.push({
      key: `EVENT:${ev.id}`,
      reminderType: 'EVENT',
      targetId: ev.id,
      subjectId: ev.subjectId,
      title: ev.title,
      targetAt: startDt.toISOString(),
      suggestedOffsetMinutes: 60,
      reason: `Evento el ${startDt.toLocaleDateString('es-ES', {
        day: '2-digit',
        month: 'short',
      })} — avisar 1 hora antes`,
    });
  }

  return suggestions.sort((a, b) => a.targetAt.localeCompare(b.targetAt)).slice(0, 6);
}
