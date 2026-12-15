import { Router } from 'express';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { classScheduleEntries, profiles, subjects } from '../db/schema.ts';
import { requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { getSmartStudySchemaStatus } from '../services/smartStudySchema.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

function isValidTimeRange(startTime: string, endTime: string): boolean {
  if (!TIME_REGEX.test(startTime) || !TIME_REGEX.test(endTime)) return false;
  return endTime > startTime;
}

function normalizeEntryType(raw?: unknown): 'CLASS' | 'BREAK' {
  return String(raw || '').toUpperCase() === 'BREAK' ? 'BREAK' : 'CLASS';
}

function normalizeWeekPattern(raw?: unknown): 'ALL' | 'A' | 'B' {
  const val = String(raw || '').toUpperCase();
  if (val === 'A' || val === 'B') return val;
  return 'ALL';
}

function weeksCanOverlap(w1?: string | null, w2?: string | null): boolean {
  const a = normalizeWeekPattern(w1);
  const b = normalizeWeekPattern(w2);
  return a === 'ALL' || b === 'ALL' || a === b;
}

router.get('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    const [entries, subjectRows, profRow] = await Promise.all([
      schema.scheduleV2
        ? db
            .select()
            .from(classScheduleEntries)
            .where(eq(classScheduleEntries.userId, userId))
            .orderBy(asc(classScheduleEntries.dayOfWeek), asc(classScheduleEntries.startTime))
        : db
            .select({
              id: classScheduleEntries.id,
              userId: classScheduleEntries.userId,
              subjectId: classScheduleEntries.subjectId,
              subjectName: classScheduleEntries.subjectName,
              dayOfWeek: classScheduleEntries.dayOfWeek,
              startTime: classScheduleEntries.startTime,
              endTime: classScheduleEntries.endTime,
              classroom: classScheduleEntries.classroom,
              teacher: classScheduleEntries.teacher,
              color: classScheduleEntries.color,
              notes: classScheduleEntries.notes,
              externalProvider: classScheduleEntries.externalProvider,
              externalCalendarId: classScheduleEntries.externalCalendarId,
              externalEventId: classScheduleEntries.externalEventId,
              createdAt: classScheduleEntries.createdAt,
              updatedAt: classScheduleEntries.updatedAt,
            })
            .from(classScheduleEntries)
            .where(eq(classScheduleEntries.userId, userId))
            .orderBy(asc(classScheduleEntries.dayOfWeek), asc(classScheduleEntries.startTime)),
      db.select().from(subjects).where(eq(subjects.userId, userId)).orderBy(asc(subjects.name)),
      schema.scheduleV2
        ? db
            .select({
              scheduleShowWeekends: profiles.scheduleShowWeekends,
              scheduleAlternatingEnabled: profiles.scheduleAlternatingEnabled,
              scheduleWeekAStart: profiles.scheduleWeekAStart,
            })
            .from(profiles)
            .where(eq(profiles.id, userId))
            .limit(1)
        : db
            .select({ scheduleShowWeekends: profiles.scheduleShowWeekends })
            .from(profiles)
            .where(eq(profiles.id, userId))
            .limit(1),
    ]);

    const prof = profRow[0] as
      | {
          scheduleShowWeekends?: boolean;
          scheduleAlternatingEnabled?: boolean;
          scheduleWeekAStart?: string | null;
        }
      | undefined;

    const subjectMap = new Map(subjectRows.map((s) => [s.id, s]));

    res.json({
      entries: entries.map((e) => ({
        entryType: 'CLASS',
        weekPattern: 'ALL',
        ...e,
        subject: e.subjectId ? subjectMap.get(e.subjectId) || null : null,
      })),
      subjects: subjectRows,
      showWeekends: Boolean(prof?.scheduleShowWeekends),
      alternatingEnabled: Boolean(prof?.scheduleAlternatingEnabled),
      weekAStart: prof?.scheduleWeekAStart || '2026-01-05',
    });
  } catch (error) {
    console.error('GET /schedule error:', error);
    res.status(500).json({ error: 'No se pudo cargar el horario semanal.' });
  }
});

router.patch('/preferences', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    const updateObj: Record<string, unknown> = { updatedAt: new Date() };
    if (req.body.showWeekends !== undefined) {
      updateObj.scheduleShowWeekends = Boolean(req.body.showWeekends);
    }
    if (schema.scheduleV2 && req.body.alternatingEnabled !== undefined) {
      updateObj.scheduleAlternatingEnabled = Boolean(req.body.alternatingEnabled);
    }
    if (schema.scheduleV2 && req.body.weekAStart !== undefined) {
      updateObj.scheduleWeekAStart = req.body.weekAStart ? String(req.body.weekAStart).slice(0, 10) : null;
    }

    await db.update(profiles).set(updateObj).where(eq(profiles.id, userId));

    res.json({
      showWeekends: req.body.showWeekends !== undefined ? Boolean(req.body.showWeekends) : undefined,
      alternatingEnabled:
        req.body.alternatingEnabled !== undefined ? Boolean(req.body.alternatingEnabled) : undefined,
      weekAStart: req.body.weekAStart !== undefined ? req.body.weekAStart : undefined,
    });
  } catch (error) {
    console.error('PATCH /schedule/preferences error:', error);
    res.status(500).json({ error: 'No se pudo guardar la preferencia del horario.' });
  }
});

router.post('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    const force = Boolean(req.body.force);
    const entryType = normalizeEntryType(req.body.entryType);
    const weekPattern = normalizeWeekPattern(req.body.weekPattern);
    const subjectId = entryType === 'BREAK' ? null : req.body.subjectId ? String(req.body.subjectId) : null;
    let subjectName = String(req.body.subjectName || '').trim();
    if (entryType === 'BREAK' && !subjectName) subjectName = 'Descanso / Recreo';
    const dayOfWeek = Number(req.body.dayOfWeek);
    const startTime = String(req.body.startTime || '').trim();
    const endTime = String(req.body.endTime || '').trim();
    let classroom = String(req.body.classroom || '').trim();
    let teacher = String(req.body.teacher || '').trim();
    let color = String(req.body.color || (entryType === 'BREAK' ? '#64748B' : '#2563EB')).trim();
    const notes = String(req.body.notes || '').trim();

    if (subjectId) {
      const [subj] = await db
        .select()
        .from(subjects)
        .where(and(eq(subjects.id, subjectId), eq(subjects.userId, userId)))
        .limit(1);
      if (!subj) {
        return res.status(404).json({ error: 'La asignatura seleccionada no existe.' });
      }
      if (!subjectName) subjectName = subj.name;
      if (!req.body.color) color = subj.color;
      if (!classroom && subj.classroom) classroom = subj.classroom;
      if (!teacher && subj.teacher) teacher = subj.teacher;
    }

    if (!subjectName) {
      return res.status(400).json({ error: 'El nombre de la asignatura o bloque es obligatorio.' });
    }
    if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) {
      return res.status(400).json({ error: 'El día de la semana debe estar entre 1 (Lunes) y 7 (Domingo).' });
    }
    if (!isValidTimeRange(startTime, endTime)) {
      return res.status(400).json({ error: 'La hora de finalización debe ser posterior a la de inicio (HH:MM).' });
    }

    // Conflict detection (considering alternating weeks)
    const existingEntries = schema.scheduleV2
      ? await db
          .select()
          .from(classScheduleEntries)
          .where(and(eq(classScheduleEntries.userId, userId), eq(classScheduleEntries.dayOfWeek, dayOfWeek)))
      : await db
          .select({
            id: classScheduleEntries.id,
            subjectName: classScheduleEntries.subjectName,
            startTime: classScheduleEntries.startTime,
            endTime: classScheduleEntries.endTime,
          })
          .from(classScheduleEntries)
          .where(and(eq(classScheduleEntries.userId, userId), eq(classScheduleEntries.dayOfWeek, dayOfWeek)));

    const conflict = existingEntries.find(
      (e) =>
        startTime < e.endTime &&
        endTime > e.startTime &&
        weeksCanOverlap(
          weekPattern,
          'weekPattern' in e && typeof e.weekPattern === 'string' ? e.weekPattern : 'ALL'
        )
    );

    if (conflict && !force) {
      return res.status(409).json({
        error: `Conflicto detectado: Se solapa con ${conflict.subjectName} (${conflict.startTime} - ${conflict.endTime}).`,
        conflict,
      });
    }

    const [created] = schema.scheduleV2
      ? await db
          .insert(classScheduleEntries)
          .values({
            userId,
            subjectId,
            subjectName,
            dayOfWeek,
            startTime,
            endTime,
            classroom,
            teacher,
            color,
            notes,
            entryType,
            weekPattern,
          })
          .returning()
      : await db
          .insert(classScheduleEntries)
          .values({
            userId,
            subjectId,
            subjectName,
            dayOfWeek,
            startTime,
            endTime,
            classroom,
            teacher,
            color,
            notes,
          })
          .returning({
            id: classScheduleEntries.id,
            userId: classScheduleEntries.userId,
            subjectId: classScheduleEntries.subjectId,
            subjectName: classScheduleEntries.subjectName,
            dayOfWeek: classScheduleEntries.dayOfWeek,
            startTime: classScheduleEntries.startTime,
            endTime: classScheduleEntries.endTime,
            classroom: classScheduleEntries.classroom,
            teacher: classScheduleEntries.teacher,
            color: classScheduleEntries.color,
            notes: classScheduleEntries.notes,
            createdAt: classScheduleEntries.createdAt,
            updatedAt: classScheduleEntries.updatedAt,
          });

    res.status(201).json({ entry: { entryType, weekPattern, ...created } });
  } catch (error) {
    console.error('POST /schedule error:', error);
    res.status(500).json({ error: 'No se pudo añadir la clase al horario.' });
  }
});

router.post('/bulk', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    const force = Boolean(req.body.force);
    const entryType = normalizeEntryType(req.body.entryType);
    const weekPattern = normalizeWeekPattern(req.body.weekPattern);
    const subjectId = entryType === 'BREAK' ? null : req.body.subjectId ? String(req.body.subjectId) : null;
    let subjectName = String(req.body.subjectName || '').trim();
    if (entryType === 'BREAK' && !subjectName) subjectName = 'Descanso / Recreo';
    let color = String(req.body.color || (entryType === 'BREAK' ? '#64748B' : '#2563EB')).trim();
    let defaultClassroom = String(req.body.classroom || '').trim();
    let defaultTeacher = String(req.body.teacher || '').trim();
    const notes = String(req.body.notes || '').trim();

    if (subjectId) {
      const [subj] = await db
        .select()
        .from(subjects)
        .where(and(eq(subjects.id, subjectId), eq(subjects.userId, userId)))
        .limit(1);
      if (subj) {
        if (!subjectName) subjectName = subj.name;
        if (!req.body.color) color = subj.color;
        if (!defaultClassroom && subj.classroom) defaultClassroom = subj.classroom;
        if (!defaultTeacher && subj.teacher) defaultTeacher = subj.teacher;
      }
    }

    if (!subjectName) {
      return res.status(400).json({ error: 'El nombre de la asignatura o bloque es obligatorio.' });
    }

    type SessionInput = {
      dayOfWeek: number;
      startTime: string;
      endTime: string;
      classroom?: string;
      teacher?: string;
    };
    let sessions: SessionInput[] = [];

    if (Array.isArray(req.body.sessions) && req.body.sessions.length > 0) {
      sessions = req.body.sessions.map((s: any) => ({
        dayOfWeek: Number(s.dayOfWeek),
        startTime: String(s.startTime || '').trim(),
        endTime: String(s.endTime || '').trim(),
        classroom: s.classroom !== undefined ? String(s.classroom).trim() : defaultClassroom,
        teacher: s.teacher !== undefined ? String(s.teacher).trim() : defaultTeacher,
      }));
    } else if (Array.isArray(req.body.days) && req.body.days.length > 0) {
      const startTime = String(req.body.startTime || '').trim();
      const endTime = String(req.body.endTime || '').trim();
      sessions = req.body.days.map((d: any) => ({
        dayOfWeek: Number(d),
        startTime,
        endTime,
        classroom: defaultClassroom,
        teacher: defaultTeacher,
      }));
    } else {
      return res.status(400).json({ error: 'Debes especificar los días u horarios para la creación masiva.' });
    }

    for (const s of sessions) {
      if (!Number.isInteger(s.dayOfWeek) || s.dayOfWeek < 1 || s.dayOfWeek > 7) {
        return res.status(400).json({ error: `Día de la semana inválido: ${s.dayOfWeek}` });
      }
      if (!isValidTimeRange(s.startTime, s.endTime)) {
        return res.status(400).json({
          error: `Horario inválido (${s.startTime} - ${s.endTime}): la hora fin debe superar la hora inicio.`,
        });
      }
    }

    const allUserEntries = await db
      .select()
      .from(classScheduleEntries)
      .where(eq(classScheduleEntries.userId, userId));

    const conflicts: Array<{ session: SessionInput; conflictingWith: typeof allUserEntries[0] }> = [];
    for (const s of sessions) {
      const match = allUserEntries.find(
        (e) =>
          e.dayOfWeek === s.dayOfWeek &&
          s.startTime < e.endTime &&
          s.endTime > e.startTime &&
          weeksCanOverlap(weekPattern, e.weekPattern)
      );
      if (match) {
        conflicts.push({ session: s, conflictingWith: match });
      }
    }

    if (conflicts.length > 0 && !force) {
      const conflictMsg = conflicts
        .map(
          (c) =>
            `Día ${c.session.dayOfWeek} (${c.session.startTime}-${c.session.endTime}) choca con ${c.conflictingWith.subjectName} (${c.conflictingWith.startTime}-${c.conflictingWith.endTime})`
        )
        .join('; ');
      return res.status(409).json({
        error: `Conflictos de horario detectados: ${conflictMsg}`,
        conflicts,
      });
    }

    const created = await db.transaction(async (tx) => {
      const results = [];
      for (const s of sessions) {
        const alreadySame = allUserEntries.some(
          (e) =>
            e.dayOfWeek === s.dayOfWeek &&
            e.startTime === s.startTime &&
            e.endTime === s.endTime &&
            (e.weekPattern || 'ALL') === weekPattern &&
            e.subjectName.toLowerCase() === subjectName.toLowerCase()
        );
        if (alreadySame) continue;

        const [row] = await tx
          .insert(classScheduleEntries)
          .values({
            userId,
            subjectId,
            subjectName,
            dayOfWeek: s.dayOfWeek,
            startTime: s.startTime,
            endTime: s.endTime,
            classroom: s.classroom || defaultClassroom,
            teacher: s.teacher || defaultTeacher,
            color,
            notes,
            ...(schema.scheduleV2 ? { entryType, weekPattern } : {}),
          })
          .returning();
        results.push(row);
      }
      return results;
    });

    res.status(201).json({ created, count: created.length });
  } catch (error) {
    console.error('POST /schedule/bulk error:', error);
    res.status(500).json({ error: 'No se pudieron crear las clases en bloque.' });
  }
});

router.post('/copy-day', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const fromDay = Number(req.body.fromDay);
    const toDays: number[] = Array.isArray(req.body.toDays)
      ? req.body.toDays.map(Number).filter((d: number) => d >= 1 && d <= 7 && d !== fromDay)
      : [Number(req.body.toDay)].filter((d: number) => d >= 1 && d <= 7 && d !== fromDay);

    if (!Number.isInteger(fromDay) || fromDay < 1 || fromDay > 7) {
      return res.status(400).json({ error: 'Día de origen inválido.' });
    }
    if (toDays.length === 0) {
      return res.status(400).json({ error: 'Selecciona al menos un día destino válido diferente al de origen.' });
    }

    const sourceEntries = await db
      .select()
      .from(classScheduleEntries)
      .where(and(eq(classScheduleEntries.userId, userId), eq(classScheduleEntries.dayOfWeek, fromDay)))
      .orderBy(asc(classScheduleEntries.startTime));

    if (sourceEntries.length === 0) {
      return res.status(400).json({ error: 'El día de origen no contiene clases para copiar.' });
    }

    const allEntries = await db
      .select()
      .from(classScheduleEntries)
      .where(eq(classScheduleEntries.userId, userId));

    const schema = await getSmartStudySchemaStatus();
    const force = Boolean(req.body.force);
    const conflicts: string[] = [];

    for (const targetDay of toDays) {
      for (const src of sourceEntries) {
        const hasOverlap = allEntries.some(
          (e) =>
            e.dayOfWeek === targetDay &&
            src.startTime < e.endTime &&
            src.endTime > e.startTime &&
            weeksCanOverlap(src.weekPattern, e.weekPattern) &&
            e.subjectName.toLowerCase() !== src.subjectName.toLowerCase()
        );
        if (hasOverlap) {
          conflicts.push(`Día ${targetDay}: Solapamiento en ${src.startTime}-${src.endTime} para ${src.subjectName}`);
        }
      }
    }

    if (conflicts.length > 0 && !force) {
      return res.status(409).json({
        error: `Conflictos detectados al copiar jornada: ${conflicts.join(', ')}`,
        conflicts,
      });
    }

    const created = await db.transaction(async (tx) => {
      const results = [];
      for (const targetDay of toDays) {
        for (const src of sourceEntries) {
          const alreadyExists = allEntries.some(
            (e) =>
              e.dayOfWeek === targetDay &&
              e.startTime === src.startTime &&
              e.endTime === src.endTime &&
              normalizeWeekPattern(e.weekPattern) === normalizeWeekPattern(src.weekPattern) &&
              e.subjectName.toLowerCase() === src.subjectName.toLowerCase()
          );
          if (alreadyExists) continue;

          const [row] = await tx
            .insert(classScheduleEntries)
            .values({
              userId,
              subjectId: src.subjectId,
              subjectName: src.subjectName,
              dayOfWeek: targetDay,
              startTime: src.startTime,
              endTime: src.endTime,
              classroom: src.classroom,
              teacher: src.teacher,
              color: src.color,
              notes: src.notes,
              ...(schema.scheduleV2
                ? {
                    entryType: normalizeEntryType(src.entryType),
                    weekPattern: normalizeWeekPattern(src.weekPattern),
                  }
                : {}),
            })
            .returning();
          results.push(row);
        }
      }
      return results;
    });

    res.status(201).json({ created, count: created.length });
  } catch (error) {
    console.error('POST /schedule/copy-day error:', error);
    res.status(500).json({ error: 'No se pudo copiar la jornada completa.' });
  }
});

router.get('/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [entry] = await db
      .select()
      .from(classScheduleEntries)
      .where(and(eq(classScheduleEntries.id, req.params.id), eq(classScheduleEntries.userId, userId)))
      .limit(1);

    if (!entry) {
      return res.status(404).json({ error: 'Entrada de horario no encontrada.' });
    }

    const [subj] = entry.subjectId
      ? await db.select().from(subjects).where(eq(subjects.id, entry.subjectId)).limit(1)
      : [null];

    res.json({
      entry: {
        ...entry,
        subject: subj || null,
      },
    });
  } catch (error) {
    console.error('GET /schedule/:id error:', error);
    res.status(500).json({ error: 'No se pudo obtener la entrada del horario.' });
  }
});

router.patch('/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    const force = Boolean(req.body.force);
    const [existing] = await db
      .select()
      .from(classScheduleEntries)
      .where(and(eq(classScheduleEntries.id, req.params.id), eq(classScheduleEntries.userId, userId)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Clase del horario no encontrada.' });
    }

    const entryType =
      req.body.entryType !== undefined
        ? normalizeEntryType(req.body.entryType)
        : normalizeEntryType(existing.entryType);
    const weekPattern =
      req.body.weekPattern !== undefined
        ? normalizeWeekPattern(req.body.weekPattern)
        : normalizeWeekPattern(existing.weekPattern);

    const subjectId =
      entryType === 'BREAK'
        ? null
        : req.body.subjectId !== undefined
        ? req.body.subjectId
          ? String(req.body.subjectId)
          : null
        : existing.subjectId;

    if (subjectId) {
      const [subj] = await db
        .select({ id: subjects.id })
        .from(subjects)
        .where(and(eq(subjects.id, subjectId), eq(subjects.userId, userId)))
        .limit(1);
      if (!subj) return res.status(404).json({ error: 'Asignatura no encontrada.' });
    }

    const subjectName =
      req.body.subjectName !== undefined
        ? String(req.body.subjectName).trim()
        : existing.subjectName;
    const dayOfWeek =
      req.body.dayOfWeek !== undefined ? Number(req.body.dayOfWeek) : existing.dayOfWeek;
    const startTime =
      req.body.startTime !== undefined ? String(req.body.startTime).trim() : existing.startTime;
    const endTime =
      req.body.endTime !== undefined ? String(req.body.endTime).trim() : existing.endTime;

    if (!subjectName) {
      return res.status(400).json({ error: 'El nombre de la asignatura o bloque es obligatorio.' });
    }
    if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) {
      return res.status(400).json({ error: 'Día de la semana inválido.' });
    }
    if (!isValidTimeRange(startTime, endTime)) {
      return res.status(400).json({ error: 'Horario inválido: la hora fin debe superar la hora inicio.' });
    }

    // Conflict detection
    const existingEntries = await db
      .select()
      .from(classScheduleEntries)
      .where(and(eq(classScheduleEntries.userId, userId), eq(classScheduleEntries.dayOfWeek, dayOfWeek)));

    const conflict = existingEntries.find(
      (e) =>
        e.id !== existing.id &&
        startTime < e.endTime &&
        endTime > e.startTime &&
        weeksCanOverlap(weekPattern, e.weekPattern)
    );

    if (conflict && !force) {
      return res.status(409).json({
        error: `Conflicto detectado: Se solapa con ${conflict.subjectName} (${conflict.startTime} - ${conflict.endTime}).`,
        conflict,
      });
    }

    const [updated] = await db
      .update(classScheduleEntries)
      .set({
        subjectId,
        subjectName,
        dayOfWeek,
        startTime,
        endTime,
        ...(schema.scheduleV2 ? { entryType, weekPattern } : {}),
        ...(req.body.classroom !== undefined ? { classroom: String(req.body.classroom).trim() } : {}),
        ...(req.body.teacher !== undefined ? { teacher: String(req.body.teacher).trim() } : {}),
        ...(req.body.color !== undefined ? { color: String(req.body.color).trim() } : {}),
        ...(req.body.notes !== undefined ? { notes: String(req.body.notes).trim() } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(classScheduleEntries.id, req.params.id), eq(classScheduleEntries.userId, userId)))
      .returning();

    res.json({ entry: updated });
  } catch (error) {
    console.error('PATCH /schedule/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la clase del horario.' });
  }
});

router.post('/:id/duplicate', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const rawDays: unknown[] = Array.isArray(req.body.days) ? req.body.days : [];
    const targetDays = Array.from(
      new Set(rawDays.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))
    );

    if (targetDays.length === 0) {
      return res.status(400).json({ error: 'Selecciona al menos un día para duplicar la clase.' });
    }

    const [source] = await db
      .select()
      .from(classScheduleEntries)
      .where(and(eq(classScheduleEntries.id, req.params.id), eq(classScheduleEntries.userId, userId)))
      .limit(1);

    if (!source) {
      return res.status(404).json({ error: 'Clase del horario no encontrada.' });
    }

    const schema = await getSmartStudySchemaStatus();
    const existingAll = await db
      .select()
      .from(classScheduleEntries)
      .where(eq(classScheduleEntries.userId, userId));

    const createdEntries = await db.transaction(async (tx) => {
      const created = [];
      for (const day of targetDays) {
        if (day === source.dayOfWeek) continue;
        const alreadySame = existingAll.some(
          (e) =>
            e.dayOfWeek === day &&
            e.startTime === source.startTime &&
            e.endTime === source.endTime &&
            normalizeWeekPattern(e.weekPattern) === normalizeWeekPattern(source.weekPattern) &&
            e.subjectName.toLowerCase() === source.subjectName.toLowerCase()
        );
        if (alreadySame) continue;

        const [row] = await tx
          .insert(classScheduleEntries)
          .values({
            userId,
            subjectId: source.subjectId,
            subjectName: source.subjectName,
            dayOfWeek: day,
            startTime: source.startTime,
            endTime: source.endTime,
            classroom: source.classroom,
            teacher: source.teacher,
            color: source.color,
            notes: source.notes,
            ...(schema.scheduleV2
              ? {
                  entryType: normalizeEntryType(source.entryType),
                  weekPattern: normalizeWeekPattern(source.weekPattern),
                }
              : {}),
          })
          .returning();
        created.push(row);
      }
      return created;
    });

    res.status(201).json({ created: createdEntries, count: createdEntries.length });
  } catch (error) {
    console.error('POST /schedule/:id/duplicate error:', error);
    res.status(500).json({ error: 'No se pudo duplicar la clase.' });
  }
});

router.delete('/:id', async (req: AuthRequest, res) => {
  try {
    const [deleted] = await db
      .delete(classScheduleEntries)
      .where(
        and(eq(classScheduleEntries.id, req.params.id), eq(classScheduleEntries.userId, req.profile!.id))
      )
      .returning();

    if (!deleted) {
      return res.status(404).json({ error: 'Clase del horario no encontrada.' });
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /schedule/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la clase del horario.' });
  }
});

export default router;
