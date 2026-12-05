import { Router } from 'express';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { calendarEvents, exams, reminders, subjects, tasks } from '../db/schema.ts';
import { requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { getSmartReminderSuggestions, processDueRemindersForUser } from '../services/reminders.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

const VALID_TYPES = ['TASK', 'EXAM', 'EVENT', 'STUDY', 'GOAL'] as const;
const VALID_FREQS = ['ONCE', 'DAILY', 'WEEKLY'] as const;

function computeNextTriggerAt(params: {
  remindAt?: string | null;
  targetAt?: string | null;
  offsetMinutes: number;
}): Date | null {
  if (params.remindAt) {
    const d = new Date(params.remindAt);
    return isNaN(d.getTime()) ? null : d;
  }
  if (params.targetAt) {
    const target = new Date(params.targetAt);
    if (isNaN(target.getTime())) return null;
    return new Date(target.getTime() - params.offsetMinutes * 60000);
  }
  return null;
}

router.get('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    await processDueRemindersForUser(userId);

    const [reminderRows, suggestions, subjectRows, taskRows, examRows, eventRows] = await Promise.all([
      db
        .select()
        .from(reminders)
        .where(eq(reminders.userId, userId))
        .orderBy(desc(reminders.isActive), asc(reminders.nextTriggerAt), desc(reminders.createdAt)),
      getSmartReminderSuggestions(userId),
      db
        .select({
          id: subjects.id,
          userId: subjects.userId,
          classId: subjects.classId,
          name: subjects.name,
          color: subjects.color,
          teacher: subjects.teacher,
          classroom: subjects.classroom,
          description: subjects.description,
          createdAt: subjects.createdAt,
          updatedAt: subjects.updatedAt,
        })
        .from(subjects)
        .where(eq(subjects.userId, userId))
        .orderBy(asc(subjects.name)),
      db
        .select({
          id: tasks.id,
          userId: tasks.userId,
          subjectId: tasks.subjectId,
          title: tasks.title,
          description: tasks.description,
          dueDate: tasks.dueDate,
          priority: tasks.priority,
          status: tasks.status,
          completedAt: tasks.completedAt,
          createdAt: tasks.createdAt,
          updatedAt: tasks.updatedAt,
        })
        .from(tasks)
        .where(eq(tasks.userId, userId))
        .orderBy(asc(tasks.dueDate)),
      db
        .select({
          id: exams.id,
          userId: exams.userId,
          subjectId: exams.subjectId,
          title: exams.title,
          examDate: exams.examDate,
          examTime: exams.examTime,
          description: exams.description,
          syllabus: exams.syllabus,
          prepStatus: exams.prepStatus,
          createdAt: exams.createdAt,
          updatedAt: exams.updatedAt,
        })
        .from(exams)
        .where(eq(exams.userId, userId))
        .orderBy(asc(exams.examDate)),
      db
        .select()
        .from(calendarEvents)
        .where(eq(calendarEvents.userId, userId))
        .orderBy(asc(calendarEvents.startAt)),
    ]);

    const subjectMap = new Map(subjectRows.map((s) => [s.id, s]));

    res.json({
      reminders: reminderRows.map((r) => ({
        ...r,
        subject: r.subjectId ? subjectMap.get(r.subjectId) || null : null,
      })),
      suggestions,
      subjects: subjectRows,
      tasks: taskRows.filter((t) => t.status !== 'COMPLETED'),
      exams: examRows,
      events: eventRows,
    });
  } catch (error) {
    console.error('GET /reminders error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los recordatorios.' });
  }
});

router.post('/sync', async (req: AuthRequest, res) => {
  try {
    const triggeredCount = await processDueRemindersForUser(req.profile!.id);
    res.json({ triggeredCount });
  } catch (error) {
    console.error('POST /reminders/sync error:', error);
    res.status(500).json({ error: 'No se pudieron comprobar los recordatorios pendientes.' });
  }
});

router.post('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const reminderType = VALID_TYPES.includes(req.body.reminderType) ? req.body.reminderType : 'GOAL';
    const frequency = VALID_FREQS.includes(req.body.frequency) ? req.body.frequency : 'ONCE';
    const title = String(req.body.title || '').trim();
    const message = String(req.body.message || '').trim().slice(0, 500);
    const offsetMinutes = Math.max(0, Math.round(Number(req.body.offsetMinutes ?? 0) || 0));
    const targetId = req.body.targetId ? String(req.body.targetId) : null;
    const subjectId = req.body.subjectId ? String(req.body.subjectId) : null;

    if (!title) {
      return res.status(400).json({ error: 'El título del recordatorio es obligatorio.' });
    }

    if (subjectId) {
      const [subj] = await db
        .select({ id: subjects.id })
        .from(subjects)
        .where(and(eq(subjects.id, subjectId), eq(subjects.userId, userId)))
        .limit(1);
      if (!subj) return res.status(404).json({ error: 'Asignatura no encontrada.' });
    }

    if (targetId) {
      if (reminderType === 'TASK') {
        const [t] = await db
          .select({ id: tasks.id })
          .from(tasks)
          .where(and(eq(tasks.id, targetId), eq(tasks.userId, userId)))
          .limit(1);
        if (!t) return res.status(404).json({ error: 'Tarea vinculada no encontrada.' });
      } else if (reminderType === 'EXAM') {
        const [ex] = await db
          .select({ id: exams.id })
          .from(exams)
          .where(and(eq(exams.id, targetId), eq(exams.userId, userId)))
          .limit(1);
        if (!ex) return res.status(404).json({ error: 'Examen vinculado no encontrado.' });
      } else if (reminderType === 'EVENT') {
        const [ev] = await db
          .select({ id: calendarEvents.id })
          .from(calendarEvents)
          .where(and(eq(calendarEvents.id, targetId), eq(calendarEvents.userId, userId)))
          .limit(1);
        if (!ev) return res.status(404).json({ error: 'Evento vinculado no encontrado.' });
      }
    }

    const targetAt = req.body.targetAt ? new Date(req.body.targetAt) : null;
    if (targetAt && isNaN(targetAt.getTime())) {
      return res.status(400).json({ error: 'Fecha de referencia inválida.' });
    }

    const nextTriggerAt = computeNextTriggerAt({
      remindAt: req.body.remindAt,
      targetAt: req.body.targetAt,
      offsetMinutes,
    });

    if (!nextTriggerAt) {
      return res.status(400).json({ error: 'Debes indicar la fecha y hora del aviso.' });
    }

    const [created] = await db
      .insert(reminders)
      .values({
        userId,
        reminderType,
        targetId,
        subjectId,
        title,
        message,
        targetAt,
        offsetMinutes,
        frequency,
        nextTriggerAt,
        isActive: true,
        pushPrepared: Boolean(req.body.pushPrepared),
      })
      .returning();

    // Immediately evaluate in case the user picked a trigger time already at/before now
    await processDueRemindersForUser(userId);

    const [refetched] = await db
      .select()
      .from(reminders)
      .where(eq(reminders.id, created.id))
      .limit(1);

    res.status(201).json({ reminder: refetched || created });
  } catch (error) {
    console.error('POST /reminders error:', error);
    res.status(500).json({ error: 'No se pudo crear el recordatorio.' });
  }
});

router.patch('/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [existing] = await db
      .select()
      .from(reminders)
      .where(and(eq(reminders.id, req.params.id), eq(reminders.userId, userId)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Recordatorio no encontrado.' });
    }

    const reminderType =
      req.body.reminderType && VALID_TYPES.includes(req.body.reminderType)
        ? req.body.reminderType
        : existing.reminderType;
    const frequency =
      req.body.frequency && VALID_FREQS.includes(req.body.frequency)
        ? req.body.frequency
        : existing.frequency;
    const title = req.body.title !== undefined ? String(req.body.title).trim() : existing.title;
    const message =
      req.body.message !== undefined ? String(req.body.message).trim().slice(0, 500) : existing.message;
    const offsetMinutes =
      req.body.offsetMinutes !== undefined
        ? Math.max(0, Math.round(Number(req.body.offsetMinutes) || 0))
        : existing.offsetMinutes;
    const isActive =
      req.body.isActive !== undefined ? Boolean(req.body.isActive) : existing.isActive;

    if (!title) return res.status(400).json({ error: 'El título no puede quedar vacío.' });

    const targetAt =
      req.body.targetAt !== undefined
        ? req.body.targetAt
          ? new Date(req.body.targetAt)
          : null
        : existing.targetAt;

    let nextTriggerAt = existing.nextTriggerAt;
    if (
      req.body.remindAt !== undefined ||
      req.body.targetAt !== undefined ||
      req.body.offsetMinutes !== undefined
    ) {
      nextTriggerAt =
        computeNextTriggerAt({
          remindAt: req.body.remindAt,
          targetAt: targetAt ? targetAt.toISOString() : null,
          offsetMinutes,
        }) || existing.nextTriggerAt;
    }

    // If re-activating a past ONCE reminder without a new future date, bump or keep explicit date
    if (isActive && !nextTriggerAt && targetAt) {
      nextTriggerAt = new Date(targetAt.getTime() - offsetMinutes * 60000);
    }

    const [updated] = await db
      .update(reminders)
      .set({
        reminderType,
        frequency,
        title,
        message,
        offsetMinutes,
        targetAt,
        nextTriggerAt,
        isActive,
        ...(req.body.subjectId !== undefined ? { subjectId: req.body.subjectId || null } : {}),
        ...(req.body.pushPrepared !== undefined ? { pushPrepared: Boolean(req.body.pushPrepared) } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(reminders.id, req.params.id), eq(reminders.userId, userId)))
      .returning();

    res.json({ reminder: updated });
  } catch (error) {
    console.error('PATCH /reminders/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el recordatorio.' });
  }
});

router.delete('/:id', async (req: AuthRequest, res) => {
  try {
    const [deleted] = await db
      .delete(reminders)
      .where(and(eq(reminders.id, req.params.id), eq(reminders.userId, req.profile!.id)))
      .returning();

    if (!deleted) return res.status(404).json({ error: 'Recordatorio no encontrado.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /reminders/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar el recordatorio.' });
  }
});

export default router;
