import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { studySessions, subjects, notes } from '../db/schema.ts';
import { requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { awardXpAndEvaluate } from '../services/gamification.ts';
import { trackAnalyticsEvent } from '../services/analytics.ts';
import { analyzeDailyLogPhoto } from '../services/ai/MyStudentAIEngine.ts';
import { getSmartStudySchemaStatus } from '../services/smartStudySchema.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

function computeLiveElapsedSeconds(session: typeof studySessions.$inferSelect, now = new Date()): number {
  let total = session.accumulatedSeconds || 0;
  if (session.status === 'ACTIVE' && session.lastResumedAt) {
    const delta = Math.max(0, Math.floor((now.getTime() - new Date(session.lastResumedAt).getTime()) / 1000));
    total += delta;
  }
  return total;
}

function toShiftedDate(date: Date, tzOffsetMinutes: number): Date {
  // JS getTimezoneOffset() = UTC - Local in minutes, so local = UTC - offset
  return new Date(date.getTime() - tzOffsetMinutes * 60000);
}

function dateKeyUTC(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function getStudyStatsForUser(userId: string, tzOffsetMinutes = 0) {
  const [completedRows, subjectRows] = await Promise.all([
    db
      .select()
      .from(studySessions)
      .where(and(eq(studySessions.userId, userId), eq(studySessions.status, 'COMPLETED')))
      .orderBy(desc(studySessions.startedAt)),
    db.select().from(subjects).where(eq(subjects.userId, userId)),
  ]);

  const subjectMap = new Map(subjectRows.map((s) => [s.id, s]));
  const now = new Date();
  const nowLocal = toShiftedDate(now, tzOffsetMinutes);
  const todayKey = dateKeyUTC(nowLocal);
  const currentMonthKey = todayKey.slice(0, 7); // YYYY-MM

  // Monday of current week in shifted local time
  const dayIdxFromMon = (nowLocal.getUTCDay() + 6) % 7;
  const weekMonday = new Date(
    Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), nowLocal.getUTCDate() - dayIdxFromMon)
  );
  const weekDayKeys = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekMonday.getTime());
    d.setUTCDate(weekMonday.getUTCDate() + i);
    return {
      dateKey: dateKeyUTC(d),
      label: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'][i],
      seconds: 0,
    };
  });
  const weekDayMap = new Map(weekDayKeys.map((w) => [w.dateKey, w]));

  let todaySeconds = 0;
  let weekSeconds = 0;
  let monthSeconds = 0;
  let totalSeconds = 0;

  const bySubjectAgg = new Map<
    string,
    { subjectId: string | null; subjectName: string; color: string; totalSeconds: number; sessionsCount: number }
  >();

  for (const s of completedRows) {
    const dur = s.durationSeconds || 0;
    totalSeconds += dur;

    const shiftedStart = toShiftedDate(new Date(s.startedAt), tzOffsetMinutes);
    const key = dateKeyUTC(shiftedStart);
    if (key === todayKey) todaySeconds += dur;
    if (key.slice(0, 7) === currentMonthKey) monthSeconds += dur;

    const weekBucket = weekDayMap.get(key);
    if (weekBucket) {
      weekBucket.seconds += dur;
      weekSeconds += dur;
    }

    const aggKey = s.subjectId || '__general__';
    const subj = s.subjectId ? subjectMap.get(s.subjectId) : null;
    if (!bySubjectAgg.has(aggKey)) {
      bySubjectAgg.set(aggKey, {
        subjectId: s.subjectId,
        subjectName: subj?.name || 'Estudio general',
        color: subj?.color || '#64748B',
        totalSeconds: 0,
        sessionsCount: 0,
      });
    }
    const entry = bySubjectAgg.get(aggKey)!;
    entry.totalSeconds += dur;
    entry.sessionsCount += 1;
  }

  return {
    stats: {
      todaySeconds,
      weekSeconds,
      monthSeconds,
      totalSeconds,
      sessionsCount: completedRows.length,
      bySubject: Array.from(bySubjectAgg.values()).sort((a, b) => b.totalSeconds - a.totalSeconds),
      weeklyEvolution: weekDayKeys.map((w) => ({
        dateKey: w.dateKey,
        label: w.label,
        seconds: w.seconds,
        minutes: Math.round(w.seconds / 60),
      })),
    },
    completedRows,
    subjectMap,
  };
}

router.get('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const rawTz = Number(req.query.tzOffsetMinutes ?? 0);
    const tzOffsetMinutes = Number.isFinite(rawTz) ? Math.max(-840, Math.min(840, rawTz)) : 0;

    const [openRows, statsData] = await Promise.all([
      db
        .select()
        .from(studySessions)
        .where(and(eq(studySessions.userId, userId), inArray(studySessions.status, ['ACTIVE', 'PAUSED'])))
        .limit(1),
      getStudyStatsForUser(userId, tzOffsetMinutes),
    ]);

    const { stats, completedRows, subjectMap } = statsData;
    const openSession = openRows[0] || null;
    const now = new Date();

    res.json({
      activeSession: openSession
        ? {
            ...openSession,
            subject: openSession.subjectId ? subjectMap.get(openSession.subjectId) || null : null,
            liveSeconds: computeLiveElapsedSeconds(openSession, now),
            serverTime: now.toISOString(),
          }
        : null,
      history: completedRows.slice(0, 60).map((s) => ({
        ...s,
        subject: s.subjectId ? subjectMap.get(s.subjectId) || null : null,
      })),
      stats,
    });
  } catch (error) {
    console.error('GET /study error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las sesiones de estudio.' });
  }
});

router.post('/start', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const subjectId = req.body.subjectId ? String(req.body.subjectId) : null;
    const description = String(req.body.description || '').trim().slice(0, 400);

    if (subjectId) {
      const [subj] = await db
        .select({ id: subjects.id })
        .from(subjects)
        .where(and(eq(subjects.id, subjectId), eq(subjects.userId, userId)))
        .limit(1);
      if (!subj) {
        return res.status(404).json({ error: 'Asignatura no encontrada.' });
      }
    }

    const existingOpen = await db
      .select()
      .from(studySessions)
      .where(and(eq(studySessions.userId, userId), inArray(studySessions.status, ['ACTIVE', 'PAUSED'])))
      .limit(1);

    if (existingOpen.length > 0) {
      const open = existingOpen[0];
      return res.status(409).json({
        error: 'Ya tienes una sesión de estudio abierta. Finalízala o descártala antes de iniciar otra.',
        activeSession: {
          ...open,
          liveSeconds: computeLiveElapsedSeconds(open),
          serverTime: new Date().toISOString(),
        },
      });
    }

    const now = new Date();
    const [created] = await db
      .insert(studySessions)
      .values({
        userId,
        subjectId,
        description,
        status: 'ACTIVE',
        startedAt: now,
        lastResumedAt: now,
        accumulatedSeconds: 0,
        durationSeconds: 0,
      })
      .returning();

    res.status(201).json({
      session: {
        ...created,
        liveSeconds: 0,
        serverTime: now.toISOString(),
      },
    });
  } catch (error: unknown) {
    const pgCode = (error as { code?: string; cause?: { code?: string } })?.code ||
      (error as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      const [open] = await db
        .select()
        .from(studySessions)
        .where(
          and(
            eq(studySessions.userId, req.profile!.id),
            inArray(studySessions.status, ['ACTIVE', 'PAUSED'])
          )
        )
        .limit(1);
      return res.status(409).json({
        error: 'Ya existe una sesión de estudio en curso.',
        activeSession: open
          ? {
              ...open,
              liveSeconds: computeLiveElapsedSeconds(open),
              serverTime: new Date().toISOString(),
            }
          : null,
      });
    }
    console.error('POST /study/start error:', error);
    res.status(500).json({ error: 'No se pudo iniciar la sesión de estudio.' });
  }
});

router.post('/:id/pause', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const now = new Date();

    const updated = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(studySessions)
        .where(and(eq(studySessions.id, req.params.id), eq(studySessions.userId, userId)))
        .limit(1);

      if (!current) return { status: 404 as const };
      if (current.status !== 'ACTIVE') return { status: 409 as const, session: current };

      const delta = current.lastResumedAt
        ? Math.max(0, Math.floor((now.getTime() - new Date(current.lastResumedAt).getTime()) / 1000))
        : 0;
      const newAccumulated = (current.accumulatedSeconds || 0) + delta;

      const [saved] = await tx
        .update(studySessions)
        .set({
          status: 'PAUSED',
          accumulatedSeconds: newAccumulated,
          pausedAt: now,
          lastResumedAt: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(studySessions.id, req.params.id),
            eq(studySessions.userId, userId),
            eq(studySessions.status, 'ACTIVE')
          )
        )
        .returning();

      return { status: 200 as const, session: saved };
    });

    if (updated.status === 404) {
      return res.status(404).json({ error: 'Sesión de estudio no encontrada.' });
    }
    if (updated.status === 409) {
      return res.json({
        session: {
          ...updated.session,
          liveSeconds: computeLiveElapsedSeconds(updated.session, now),
          serverTime: now.toISOString(),
        },
      });
    }

    res.json({
      session: {
        ...updated.session,
        liveSeconds: updated.session.accumulatedSeconds,
        serverTime: now.toISOString(),
      },
    });
  } catch (error) {
    console.error('POST /study/:id/pause error:', error);
    res.status(500).json({ error: 'No se pudo pausar la sesión.' });
  }
});

router.post('/:id/resume', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const now = new Date();

    const [saved] = await db
      .update(studySessions)
      .set({
        status: 'ACTIVE',
        lastResumedAt: now,
        pausedAt: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(studySessions.id, req.params.id),
          eq(studySessions.userId, userId),
          eq(studySessions.status, 'PAUSED')
        )
      )
      .returning();

    if (!saved) {
      const [current] = await db
        .select()
        .from(studySessions)
        .where(and(eq(studySessions.id, req.params.id), eq(studySessions.userId, userId)))
        .limit(1);
      if (!current) return res.status(404).json({ error: 'Sesión no encontrada.' });
      return res.json({
        session: {
          ...current,
          liveSeconds: computeLiveElapsedSeconds(current, now),
          serverTime: now.toISOString(),
        },
      });
    }

    res.json({
      session: {
        ...saved,
        liveSeconds: saved.accumulatedSeconds,
        serverTime: now.toISOString(),
      },
    });
  } catch (error) {
    console.error('POST /study/:id/resume error:', error);
    res.status(500).json({ error: 'No se pudo reanudar la sesión.' });
  }
});

router.post('/:id/finish', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const now = new Date();
    const nextDescription =
      req.body.description !== undefined ? String(req.body.description).trim().slice(0, 400) : undefined;

    const outcome = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(studySessions)
        .where(and(eq(studySessions.id, req.params.id), eq(studySessions.userId, userId)))
        .limit(1);

      if (!current) return { status: 404 as const };
      if (current.status === 'COMPLETED') {
        return { status: 200 as const, session: current, alreadyCompleted: true };
      }

      const finalSeconds = computeLiveElapsedSeconds(current, now);

      const [saved] = await tx
        .update(studySessions)
        .set({
          status: 'COMPLETED',
          accumulatedSeconds: finalSeconds,
          durationSeconds: finalSeconds,
          endedAt: now,
          lastResumedAt: null,
          pausedAt: null,
          ...(nextDescription !== undefined ? { description: nextDescription } : {}),
          updatedAt: now,
        })
        .where(
          and(
            eq(studySessions.id, req.params.id),
            eq(studySessions.userId, userId),
            inArray(studySessions.status, ['ACTIVE', 'PAUSED'])
          )
        )
        .returning();

      return { status: 200 as const, session: saved, alreadyCompleted: false };
    });

    if (outcome.status === 404) {
      return res.status(404).json({ error: 'Sesión de estudio no encontrada.' });
    }

    let reward = null;
    if (!outcome.alreadyCompleted && outcome.session.durationSeconds >= 60 && !outcome.session.xpAwarded) {
      const xpAmount = Math.min(60, Math.max(5, Math.floor(outcome.session.durationSeconds / 300) * 5));
      const mins = Math.max(1, Math.round(outcome.session.durationSeconds / 60));
      reward = await awardXpAndEvaluate(userId, {
        amount: xpAmount,
        sourceType: 'FOCUS',
        sourceId: outcome.session.id,
        description: `Sesión de estudio (${mins} min)`,
        missionActionType: 'STUDY_SESSION',
        activityMetrics: { studyMinutes: mins },
      });
      await db
        .update(studySessions)
        .set({ xpAwarded: true })
        .where(eq(studySessions.id, outcome.session.id));
    }

    if (!outcome.alreadyCompleted) {
      void trackAnalyticsEvent({
        eventName: 'study_session_completed',
        module: 'study',
        userId,
        metadata: { durationSeconds: outcome.session.durationSeconds },
      });
    }

    res.json({ session: outcome.session, reward });
  } catch (error) {
    console.error('POST /study/:id/finish error:', error);
    res.status(500).json({ error: 'No se pudo finalizar la sesión de estudio.' });
  }
});

router.get('/daily-logs', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const subjectFilter = typeof req.query.subjectId === 'string' && req.query.subjectId.trim()
      ? req.query.subjectId.trim()
      : null;
    const dateFilter = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date.trim())
      ? req.query.date.trim()
      : null;
    const topicFilter = typeof req.query.topic === 'string' ? req.query.topic.trim().toLowerCase() : '';

    const schema = await getSmartStudySchemaStatus();
    const baseConditions = [eq(notes.userId, userId), eq(notes.category, 'Diario de Aprendizaje')];
    if (subjectFilter) baseConditions.push(eq(notes.subjectId, subjectFilter));

    const rows = schema.notesExtended
      ? await db
          .select({
            id: notes.id,
            userId: notes.userId,
            subjectId: notes.subjectId,
            title: notes.title,
            content: notes.content,
            category: notes.category,
            attachmentUrl: notes.attachmentUrl,
            attachmentName: notes.attachmentName,
            topicTags: notes.topicTags,
            learnedDate: notes.learnedDate,
            attachmentsJson: notes.attachmentsJson,
            visibility: notes.visibility,
            createdAt: notes.createdAt,
            updatedAt: notes.updatedAt,
          })
          .from(notes)
          .where(and(...baseConditions))
          .orderBy(desc(notes.createdAt))
          .limit(80)
      : await db
          .select({
            id: notes.id,
            userId: notes.userId,
            subjectId: notes.subjectId,
            title: notes.title,
            content: notes.content,
            category: notes.category,
            attachmentUrl: notes.attachmentUrl,
            attachmentName: notes.attachmentName,
            visibility: notes.visibility,
            createdAt: notes.createdAt,
            updatedAt: notes.updatedAt,
          })
          .from(notes)
          .where(and(...baseConditions))
          .orderBy(desc(notes.createdAt))
          .limit(80);

    const normalized = rows
      .map((r) => {
        const ext = r as {
          topicTags?: string[];
          learnedDate?: string | null;
          attachmentsJson?: Array<{ url: string; name: string; mimeType?: string }>;
        };
        const learnedDate =
          ext.learnedDate || new Date(r.createdAt).toISOString().slice(0, 10);
        const attachments =
          Array.isArray(ext.attachmentsJson) && ext.attachmentsJson.length > 0
            ? ext.attachmentsJson
            : r.attachmentUrl
            ? [{ url: r.attachmentUrl, name: r.attachmentName || 'Archivo adjunto' }]
            : [];
        return {
          ...r,
          topicTags: Array.isArray(ext.topicTags) ? ext.topicTags : [],
          learnedDate,
          attachmentsJson: attachments,
        };
      })
      .filter((r) => {
        if (dateFilter && r.learnedDate !== dateFilter) return false;
        if (topicFilter) {
          const hay = `${r.title} ${r.content} ${r.topicTags.join(' ')}`.toLowerCase();
          if (!hay.includes(topicFilter)) return false;
        }
        return true;
      });

    res.json({ dailyLogs: normalized });
  } catch (error) {
    console.error('GET /study/daily-logs error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los registros diarios.' });
  }
});

router.post('/daily-log/analyze', async (req: AuthRequest, res) => {
  try {
    const result = await analyzeDailyLogPhoto({
      userId: req.profile!.id,
      subjectId: req.body.subjectId ? String(req.body.subjectId) : null,
      documentIds: Array.isArray(req.body.documentIds) ? req.body.documentIds.map(String) : [],
      draftText: String(req.body.draftText || ''),
    });
    res.json(result);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    res.status(code === 'INSUFFICIENT_CREDITS' ? 429 : 400).json({
      error: error instanceof Error ? error.message : 'No se pudieron analizar las fotos de clase.',
      code,
    });
  }
});

router.post('/daily-log', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const subjectId = req.body.subjectId ? String(req.body.subjectId) : null;
    const content = String(req.body.content || '').trim();

    const attachmentsInput = Array.isArray(req.body.attachments)
      ? (req.body.attachments as Array<{ url?: string; name?: string; mimeType?: string }>)
          .filter((a) => a && a.url)
          .map((a) => ({
            url: String(a.url),
            name: String(a.name || 'Archivo adjunto').slice(0, 120),
            mimeType: a.mimeType ? String(a.mimeType) : undefined,
          }))
          .slice(0, 10)
      : [];

    const attachmentUrl = attachmentsInput[0]?.url || (req.body.attachmentUrl ? String(req.body.attachmentUrl) : null);
    const attachmentName = attachmentsInput[0]?.name || (req.body.attachmentName ? String(req.body.attachmentName) : null);
    const finalAttachments =
      attachmentsInput.length > 0
        ? attachmentsInput
        : attachmentUrl
        ? [{ url: attachmentUrl, name: attachmentName || 'Archivo adjunto' }]
        : [];

    if (!content && finalAttachments.length === 0) {
      return res.status(400).json({ error: 'Debes escribir lo que has aprendido o adjuntar una fotografía/documento.' });
    }

    const learnedDate =
      typeof req.body.learnedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.learnedDate.trim())
        ? req.body.learnedDate.trim()
        : new Date().toISOString().slice(0, 10);

    const topicTags = Array.isArray(req.body.topicTags)
      ? Array.from(
          new Set(
            req.body.topicTags
              .map((t: unknown) => String(t).trim())
              .filter(Boolean)
          )
        ).slice(0, 10)
      : typeof req.body.topicTags === 'string'
      ? req.body.topicTags
          .split(',')
          .map((t: string) => t.trim())
          .filter(Boolean)
          .slice(0, 10)
      : [];

    const dateLabel = new Date(`${learnedDate}T12:00:00Z`).toLocaleDateString('es-ES', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const customTitle = String(req.body.title || '').trim().slice(0, 140);
    const title = customTitle || `Diario de clase — ${dateLabel}`;

    const schema = await getSmartStudySchemaStatus();

    const [createdNote] = schema.notesExtended
      ? await db
          .insert(notes)
          .values({
            userId,
            subjectId,
            title,
            content,
            category: 'Diario de Aprendizaje',
            attachmentUrl,
            attachmentName,
            topicTags,
            learnedDate,
            attachmentsJson: finalAttachments,
            visibility: 'PRIVATE',
          })
          .returning()
      : await db
          .insert(notes)
          .values({
            userId,
            subjectId,
            title,
            content,
            category: 'Diario de Aprendizaje',
            attachmentUrl,
            attachmentName,
            visibility: 'PRIVATE',
          })
          .returning({
            id: notes.id,
            userId: notes.userId,
            subjectId: notes.subjectId,
            title: notes.title,
            content: notes.content,
            category: notes.category,
            attachmentUrl: notes.attachmentUrl,
            attachmentName: notes.attachmentName,
            visibility: notes.visibility,
            createdAt: notes.createdAt,
            updatedAt: notes.updatedAt,
          });

    await awardXpAndEvaluate(userId, {
      amount: 15,
      sourceType: 'NOTE',
      sourceId: createdNote.id,
      description: 'Registro diario de aprendizaje',
      missionActionType: 'CREATE_NOTE',
    });

    res.status(201).json({
      dailyLog: {
        ...createdNote,
        topicTags: (createdNote as { topicTags?: string[] }).topicTags ?? topicTags,
        learnedDate: (createdNote as { learnedDate?: string | null }).learnedDate ?? learnedDate,
        attachmentsJson:
          (createdNote as { attachmentsJson?: typeof finalAttachments }).attachmentsJson ?? finalAttachments,
      },
    });
  } catch (error) {
    console.error('POST /study/daily-log error:', error);
    res.status(500).json({ error: 'No se pudo guardar el registro de aprendizaje.' });
  }
});

router.patch('/daily-log/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (req.body.title !== undefined) {
      const t = String(req.body.title).trim().slice(0, 140);
      if (!t) return res.status(400).json({ error: 'El título no puede estar vacío.' });
      updates.title = t;
    }
    if (req.body.content !== undefined) updates.content = String(req.body.content);
    if (req.body.subjectId !== undefined) updates.subjectId = req.body.subjectId ? String(req.body.subjectId) : null;
    if (schema.notesExtended) {
      if (Array.isArray(req.body.topicTags)) {
        updates.topicTags = req.body.topicTags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 10);
      }
      if (typeof req.body.learnedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.learnedDate)) {
        updates.learnedDate = req.body.learnedDate;
      }
      if (Array.isArray(req.body.attachments)) {
        const cleanAtt = (req.body.attachments as Array<{ url?: string; name?: string; mimeType?: string }>)
          .filter((a) => a && a.url)
          .slice(0, 10)
          .map((a) => ({ url: String(a.url), name: String(a.name || 'Archivo adjunto'), mimeType: a.mimeType ? String(a.mimeType) : undefined }));
        updates.attachmentsJson = cleanAtt;
        updates.attachmentUrl = cleanAtt[0]?.url || null;
        updates.attachmentName = cleanAtt[0]?.name || null;
      }
    }

    const [updated] = await db
      .update(notes)
      .set(updates)
      .where(and(eq(notes.id, req.params.id), eq(notes.userId, userId), eq(notes.category, 'Diario de Aprendizaje')))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Registro diario no encontrado.' });
    res.json({ dailyLog: updated });
  } catch (error) {
    console.error('PATCH /study/daily-log/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el registro diario.' });
  }
});

router.delete('/daily-log/:id', async (req: AuthRequest, res) => {
  try {
    const [deleted] = await db
      .delete(notes)
      .where(
        and(
          eq(notes.id, req.params.id),
          eq(notes.userId, req.profile!.id),
          eq(notes.category, 'Diario de Aprendizaje')
        )
      )
      .returning({ id: notes.id });

    if (!deleted) return res.status(404).json({ error: 'Registro diario no encontrado.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /study/daily-log/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar el registro diario.' });
  }
});

router.delete('/:id', async (req: AuthRequest, res) => {
  try {
    const [deleted] = await db
      .delete(studySessions)
      .where(and(eq(studySessions.id, req.params.id), eq(studySessions.userId, req.profile!.id)))
      .returning();

    if (!deleted) {
      return res.status(404).json({ error: 'Sesión de estudio no encontrada.' });
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /study/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la sesión de estudio.' });
  }
});

export default router;
