import { Router } from 'express';
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  calendarEvents,
  classMembers,
  classScheduleEntries,
  classes,
  communityEventParticipants,
  communityEvents,
  exams,
  friendships,
  gradeHistory,
  grades,
  gradingCategories,
  groupMembers,
  noteShares,
  notes,
  notifications,
  profiles,
  studyGroups,
  subjectTermConfigs,
  subjects,
  tasks,
  userBlocks,
} from '../db/schema.ts';
import {
  isFamilyAccountRole,
  requireAuth,
  requireOnboarded,
  type AuthRequest,
} from '../middleware/auth.ts';
import { awardXpAndEvaluate } from '../services/gamification.ts';
import { signAttachmentUrlIfNeeded } from '../services/growth.ts';
import { broadcastToUsers } from '../services/realtime.ts';
import { getSmartStudySchemaStatus } from '../services/smartStudySchema.ts';
import { upsertGradePublication } from '../services/family/GradePublicationService.ts';
import {
  computeAnnualEvaluation,
  deriveExamEffectiveStatus,
  inferTermFromDate,
  isExamPendingFollowup,
  normalizeRoundingMode,
  validateWeightsSum,
} from '../services/academic/GradingService.ts';

const router = Router();
router.use(requireAuth, requireOnboarded, (req: AuthRequest, res, next) => {
  if (isFamilyAccountRole(req.profile?.role)) {
    return res.status(403).json({
      error: 'Las cuentas familiares solo pueden acceder mediante el portal MyStudent Family.',
    });
  }
  return next();
});

function sanitizeSubjectTopics(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item || '').trim().slice(0, 140);
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    out.push(clean);
    if (out.length >= 40) break;
  }
  return out;
}

function sanitizeChecklistItems(raw: unknown): Array<{ id: string; title: string; done: boolean }> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{ id: string; title: string; done: boolean }> = [];
  for (let i = 0; i < raw.length && out.length < 40; i++) {
    const item = raw[i] as { id?: unknown; title?: unknown; done?: unknown } | string;
    if (typeof item === 'string') {
      const t = item.trim().slice(0, 160);
      if (t) out.push({ id: `item-${i}-${Date.now()}`, title: t, done: false });
      continue;
    }
    if (item && typeof item === 'object') {
      const t = String(item.title || '').trim().slice(0, 160);
      if (!t) continue;
      out.push({
        id: String(item.id || `item-${i}-${Date.now()}`).slice(0, 64),
        title: t,
        done: Boolean(item.done),
      });
    }
  }
  return out;
}

async function selectSubjectsSafe(userId: string) {
  const schema = await getSmartStudySchemaStatus();
  if (schema.academicV2) {
    return db.select().from(subjects).where(eq(subjects.userId, userId)).orderBy(subjects.name);
  }
  const rows = await db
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
    .orderBy(subjects.name);
  return rows.map((r) => ({ ...r, topicsJson: [] as string[] }));
}

async function selectTasksSafe(userId: string) {
  const schema = await getSmartStudySchemaStatus();
  if (schema.academicV2) {
    return db.select().from(tasks).where(eq(tasks.userId, userId)).orderBy(desc(tasks.createdAt));
  }
  const rows = await db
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
      xpAwarded: tasks.xpAwarded,
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
    })
    .from(tasks)
    .where(eq(tasks.userId, userId))
    .orderBy(desc(tasks.createdAt));
  return rows.map((r) => ({ ...r, subtasksJson: [] as Array<{ id: string; title: string; done: boolean }> }));
}

async function selectExamsSafe(userId: string) {
  const schema = await getSmartStudySchemaStatus();
  if (schema.academicV3) {
    const rows = await db.select().from(exams).where(eq(exams.userId, userId)).orderBy(exams.examDate);
    return rows.map((r) => ({
      ...r,
      effectiveStatus: deriveExamEffectiveStatus(r),
    }));
  }
  if (schema.academicV2) {
    const rows = await db
      .select({
        id: exams.id,
        userId: exams.userId,
        subjectId: exams.subjectId,
        title: exams.title,
        examDate: exams.examDate,
        examTime: exams.examTime,
        description: exams.description,
        syllabus: exams.syllabus,
        topicsJson: exams.topicsJson,
        linkedGradeId: exams.linkedGradeId,
        prepStatus: exams.prepStatus,
        createdAt: exams.createdAt,
        updatedAt: exams.updatedAt,
      })
      .from(exams)
      .where(eq(exams.userId, userId))
      .orderBy(exams.examDate);
    return rows.map((r) => ({
      ...r,
      startTime: r.examTime || null,
      endTime: null as string | null,
      term: inferTermFromDate(r.examDate),
      status: deriveExamEffectiveStatus(r),
      effectiveStatus: deriveExamEffectiveStatus(r),
      observations: '',
      gradeType: 'NUMERIC',
      gradePromptPostponedUntil: null as Date | null,
      gradePromptOutcome: null as string | null,
    }));
  }
  const rows = await db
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
    .orderBy(exams.examDate);
  return rows.map((r) => ({
    ...r,
    topicsJson: [] as Array<{ id: string; title: string; done: boolean }>,
    linkedGradeId: null as string | null,
    startTime: r.examTime || null,
    endTime: null as string | null,
    term: inferTermFromDate(r.examDate),
    status: deriveExamEffectiveStatus(r),
    effectiveStatus: deriveExamEffectiveStatus(r),
    observations: '',
    gradeType: 'NUMERIC',
    gradePromptPostponedUntil: null as Date | null,
    gradePromptOutcome: null as string | null,
  }));
}

async function selectGradesSafe(userId: string) {
  const schema = await getSmartStudySchemaStatus();
  if (schema.academicV3) {
    return db.select().from(grades).where(eq(grades.userId, userId)).orderBy(grades.gradedAt);
  }
  const rows = await db
    .select({
      id: grades.id,
      userId: grades.userId,
      subjectId: grades.subjectId,
      assessmentName: grades.assessmentName,
      score: grades.score,
      maxScore: grades.maxScore,
      gradedAt: grades.gradedAt,
      comment: grades.comment,
      createdAt: grades.createdAt,
      updatedAt: grades.updatedAt,
    })
    .from(grades)
    .where(eq(grades.userId, userId))
    .orderBy(grades.gradedAt);
  return rows.map((r) => ({
    ...r,
    categoryId: null as string | null,
    examId: null as string | null,
    term: inferTermFromDate(r.gradedAt),
    gradeType: 'NUMERIC',
    gradeLabel: '',
    countsTowardAverage: true,
  }));
}

async function selectNotesSafe(userId: string) {
  const schema = await getSmartStudySchemaStatus();
  if (schema.academicV2 && schema.notesExtended) {
    return db.select().from(notes).where(eq(notes.userId, userId)).orderBy(desc(notes.updatedAt));
  }
  if (schema.notesExtended) {
    const rows = await db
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
      .where(eq(notes.userId, userId))
      .orderBy(desc(notes.updatedAt));
    return rows.map((r) => ({ ...r, summary: '', studyStatus: 'RAW' }));
  }
  const rows = await db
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
    .where(eq(notes.userId, userId))
    .orderBy(desc(notes.updatedAt));
  return rows.map((r) => ({
    ...r,
    summary: '',
    studyStatus: 'RAW',
    topicTags: [] as string[],
    learnedDate: null as string | null,
    attachmentsJson: [] as Array<{ url: string; name: string; mimeType?: string }>,
  }));
}

// ==================== SUBJECTS ====================
router.get('/subjects', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const rows = await selectSubjectsSafe(userId);
    res.json({ subjects: rows });
  } catch (error) {
    console.error('GET /subjects error:', error);
    res.status(500).json({ error: 'No se pudieron obtener las asignaturas.' });
  }
});

router.get('/subjects/teachers', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [subRows, schedRows] = await Promise.all([
      db.select({ teacher: subjects.teacher }).from(subjects).where(eq(subjects.userId, userId)),
      db
        .select({ teacher: classScheduleEntries.teacher })
        .from(classScheduleEntries)
        .where(eq(classScheduleEntries.userId, userId)),
    ]);

    const teacherSet = new Set<string>();
    for (const r of subRows) {
      const t = (r.teacher || '').trim();
      if (t) teacherSet.add(t);
    }
    for (const r of schedRows) {
      const t = (r.teacher || '').trim();
      if (t) teacherSet.add(t);
    }

    const uniqueTeachers = Array.from(teacherSet).sort((a, b) => a.localeCompare(b, 'es'));
    res.json({ teachers: uniqueTeachers });
  } catch (error) {
    console.error('GET /subjects/teachers error:', error);
    res.status(500).json({ error: 'No se pudieron obtener los profesores registrados.' });
  }
});

router.post('/subjects', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const name = String(req.body.name || '').trim();
    const color = String(req.body.color || '#2563EB').trim();
    const teacher = String(req.body.teacher || '').trim();
    const classroom = String(req.body.classroom || '').trim();
    const description = String(req.body.description || '').trim();
    const topicsJson = sanitizeSubjectTopics(req.body.topicsJson);

    if (!name) {
      return res.status(400).json({ error: 'El nombre de la asignatura es obligatorio.' });
    }

    const schema = await getSmartStudySchemaStatus();
    const [created] = schema.academicV2
      ? await db
          .insert(subjects)
          .values({ userId, name, color, teacher, classroom, description, topicsJson })
          .returning()
      : await db
          .insert(subjects)
          .values({ userId, name, color, teacher, classroom, description })
          .returning({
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
          });
    res.status(201).json({ subject: { topicsJson: [], ...created } });
  } catch (error) {
    console.error('POST /subjects error:', error);
    res.status(500).json({ error: 'No se pudo crear la asignatura.' });
  }
});

router.patch('/subjects/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const { id } = req.params;
    const name = req.body.name !== undefined ? String(req.body.name).trim() : undefined;
    const color = req.body.color !== undefined ? String(req.body.color).trim() : undefined;
    const teacher = req.body.teacher !== undefined ? String(req.body.teacher).trim() : undefined;
    const classroom = req.body.classroom !== undefined ? String(req.body.classroom).trim() : undefined;
    const description =
      req.body.description !== undefined ? String(req.body.description).trim() : undefined;
    const topicsJson =
      req.body.topicsJson !== undefined ? sanitizeSubjectTopics(req.body.topicsJson) : undefined;

    if (name !== undefined && !name) {
      return res.status(400).json({ error: 'El nombre no puede estar vacío.' });
    }

    const schema = await getSmartStudySchemaStatus();
    const updateValues = {
      ...(name !== undefined ? { name } : {}),
      ...(color !== undefined ? { color } : {}),
      ...(teacher !== undefined ? { teacher } : {}),
      ...(classroom !== undefined ? { classroom } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(schema.academicV2 && topicsJson !== undefined ? { topicsJson } : {}),
      updatedAt: new Date(),
    };

    const [updated] = schema.academicV2
      ? await db
          .update(subjects)
          .set(updateValues)
          .where(and(eq(subjects.id, id), eq(subjects.userId, userId)))
          .returning()
      : await db
          .update(subjects)
          .set(updateValues)
          .where(and(eq(subjects.id, id), eq(subjects.userId, userId)))
          .returning({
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
          });

    if (!updated) return res.status(404).json({ error: 'Asignatura no encontrada.' });

    // Propagate updates to linked class schedule entries if name, color, teacher, or classroom changed
    const scheduleUpdatePayload: Record<string, unknown> = {};
    if (name !== undefined) scheduleUpdatePayload.subjectName = name;
    if (color !== undefined) scheduleUpdatePayload.color = color;
    if (teacher !== undefined) scheduleUpdatePayload.teacher = teacher;
    if (classroom !== undefined) scheduleUpdatePayload.classroom = classroom;

    if (Object.keys(scheduleUpdatePayload).length > 0) {
      await db
        .update(classScheduleEntries)
        .set({
          ...scheduleUpdatePayload,
          updatedAt: new Date(),
        })
        .where(and(eq(classScheduleEntries.subjectId, id), eq(classScheduleEntries.userId, userId)));
    }

    res.json({ subject: { topicsJson: [], ...updated } });
  } catch (error) {
    console.error('PATCH /subjects error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la asignatura.' });
  }
});

router.delete('/subjects/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [deleted] = await db
      .delete(subjects)
      .where(and(eq(subjects.id, req.params.id), eq(subjects.userId, userId)))
      .returning({ id: subjects.id });
    if (!deleted) return res.status(404).json({ error: 'Asignatura no encontrada.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /subjects error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la asignatura.' });
  }
});

// ==================== TASKS ====================
router.get('/tasks', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const rows = await selectTasksSafe(userId);
    res.json({ tasks: rows });
  } catch (error) {
    console.error('GET /tasks error:', error);
    res.status(500).json({ error: 'No se pudieron obtener las tareas.' });
  }
});

router.post('/tasks', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const title = String(req.body.title || '').trim();
    const description = String(req.body.description || '').trim();
    const subjectId = req.body.subjectId ? String(req.body.subjectId) : null;
    const dueDate = req.body.dueDate ? new Date(req.body.dueDate) : null;
    const priority = ['LOW', 'MEDIUM', 'HIGH'].includes(req.body.priority)
      ? req.body.priority
      : 'MEDIUM';
    const status = ['PENDING', 'IN_PROGRESS', 'COMPLETED'].includes(req.body.status)
      ? req.body.status
      : 'PENDING';
    const subtasksJson = sanitizeChecklistItems(req.body.subtasksJson);

    if (!title) return res.status(400).json({ error: 'El título de la tarea es obligatorio.' });

    const schema = await getSmartStudySchemaStatus();
    const [created] = schema.academicV2
      ? await db
          .insert(tasks)
          .values({
            userId,
            subjectId,
            title,
            description,
            dueDate,
            priority,
            status,
            subtasksJson,
            completedAt: status === 'COMPLETED' ? new Date() : null,
            xpAwarded: status === 'COMPLETED',
          })
          .returning()
      : await db
          .insert(tasks)
          .values({
            userId,
            subjectId,
            title,
            description,
            dueDate,
            priority,
            status,
            completedAt: status === 'COMPLETED' ? new Date() : null,
            xpAwarded: status === 'COMPLETED',
          })
          .returning({
            id: tasks.id,
            userId: tasks.userId,
            subjectId: tasks.subjectId,
            title: tasks.title,
            description: tasks.description,
            dueDate: tasks.dueDate,
            priority: tasks.priority,
            status: tasks.status,
            completedAt: tasks.completedAt,
            xpAwarded: tasks.xpAwarded,
            createdAt: tasks.createdAt,
            updatedAt: tasks.updatedAt,
          });

    let reward = null;
    if (status === 'COMPLETED') {
      reward = await awardXpAndEvaluate(userId, {
        amount: 20,
        sourceType: 'TASK',
        sourceId: created.id,
        description: `Tarea completada: ${created.title}`,
        missionActionType: 'COMPLETE_TASK',
      });
    }

    res.status(201).json({ task: { subtasksJson: [], ...created }, reward });
  } catch (error) {
    console.error('POST /tasks error:', error);
    res.status(500).json({ error: 'No se pudo crear la tarea.' });
  }
});

router.patch('/tasks/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    const [existing] = await db
      .select({
        id: tasks.id,
        status: tasks.status,
        completedAt: tasks.completedAt,
        xpAwarded: tasks.xpAwarded,
      })
      .from(tasks)
      .where(and(eq(tasks.id, req.params.id), eq(tasks.userId, userId)))
      .limit(1);

    if (!existing) return res.status(404).json({ error: 'Tarea no encontrada.' });

    const nextStatus =
      req.body.status && ['PENDING', 'IN_PROGRESS', 'COMPLETED'].includes(req.body.status)
        ? req.body.status
        : existing.status;

    const becomingCompleted = nextStatus === 'COMPLETED' && !existing.xpAwarded;
    const subtasksJson =
      req.body.subtasksJson !== undefined ? sanitizeChecklistItems(req.body.subtasksJson) : undefined;

    const updateValues = {
      ...(req.body.title !== undefined ? { title: String(req.body.title).trim() } : {}),
      ...(req.body.description !== undefined
        ? { description: String(req.body.description).trim() }
        : {}),
      ...(req.body.subjectId !== undefined ? { subjectId: req.body.subjectId || null } : {}),
      ...(req.body.dueDate !== undefined
        ? { dueDate: req.body.dueDate ? new Date(req.body.dueDate) : null }
        : {}),
      ...(req.body.priority !== undefined && ['LOW', 'MEDIUM', 'HIGH'].includes(req.body.priority)
        ? { priority: req.body.priority }
        : {}),
      ...(schema.academicV2 && subtasksJson !== undefined ? { subtasksJson } : {}),
      status: nextStatus,
      completedAt: nextStatus === 'COMPLETED' ? existing.completedAt || new Date() : null,
      xpAwarded: existing.xpAwarded || becomingCompleted,
      updatedAt: new Date(),
    };

    const [updated] = schema.academicV2
      ? await db
          .update(tasks)
          .set(updateValues)
          .where(and(eq(tasks.id, req.params.id), eq(tasks.userId, userId)))
          .returning()
      : await db
          .update(tasks)
          .set(updateValues)
          .where(and(eq(tasks.id, req.params.id), eq(tasks.userId, userId)))
          .returning({
            id: tasks.id,
            userId: tasks.userId,
            subjectId: tasks.subjectId,
            title: tasks.title,
            description: tasks.description,
            dueDate: tasks.dueDate,
            priority: tasks.priority,
            status: tasks.status,
            completedAt: tasks.completedAt,
            xpAwarded: tasks.xpAwarded,
            createdAt: tasks.createdAt,
            updatedAt: tasks.updatedAt,
          });

    let reward = null;
    if (becomingCompleted) {
      reward = await awardXpAndEvaluate(userId, {
        amount: 20,
        sourceType: 'TASK',
        sourceId: updated.id,
        description: `Tarea completada: ${updated.title}`,
        missionActionType: 'COMPLETE_TASK',
      });
    }

    res.json({ task: { subtasksJson: [], ...updated }, reward });
  } catch (error) {
    console.error('PATCH /tasks error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la tarea.' });
  }
});

router.delete('/tasks/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [deleted] = await db
      .delete(tasks)
      .where(and(eq(tasks.id, req.params.id), eq(tasks.userId, userId)))
      .returning({ id: tasks.id });
    if (!deleted) return res.status(404).json({ error: 'Tarea no encontrada.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /tasks error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la tarea.' });
  }
});

// ==================== EXAMS ====================
router.get('/exams', async (req: AuthRequest, res) => {
  try {
    const rows = await selectExamsSafe(req.profile!.id);
    res.json({ exams: rows });
  } catch (error) {
    console.error('GET /exams error:', error);
    res.status(500).json({ error: 'No se pudieron obtener los exámenes.' });
  }
});

router.get('/exams/pending-followups', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [examRows, subjectRows] = await Promise.all([
      selectExamsSafe(userId),
      selectSubjectsSafe(userId),
    ]);
    const subjectMap = new Map(subjectRows.map((s) => [s.id, s]));
    const now = new Date();
    const pending = examRows
      .filter((ex) => isExamPendingFollowup(ex, now))
      .map((ex) => ({
        ...ex,
        subject: ex.subjectId ? subjectMap.get(ex.subjectId) || null : null,
      }));
    res.json({ pendingExams: pending });
  } catch (error) {
    console.error('GET /exams/pending-followups error:', error);
    res.status(500).json({ error: 'No se pudieron consultar los exámenes pendientes de nota.' });
  }
});

router.post('/exams', async (req: AuthRequest, res) => {
  try {
    const title = String(req.body.title || '').trim();
    const subjectId = req.body.subjectId ? String(req.body.subjectId) : null;
    const examDate = req.body.examDate ? new Date(req.body.examDate) : null;
    const startTime = req.body.startTime
      ? String(req.body.startTime).trim()
      : req.body.examTime
      ? String(req.body.examTime).trim()
      : null;
    const endTime = req.body.endTime ? String(req.body.endTime).trim() : null;
    const examTime = startTime || (req.body.examTime ? String(req.body.examTime).trim() : null);
    const term =
      req.body.term !== undefined && [1, 2, 3].includes(Number(req.body.term))
        ? Number(req.body.term)
        : examDate
        ? inferTermFromDate(examDate)
        : 1;
    const status = ['UPCOMING', 'PENDING_GRADE', 'GRADED', 'CANCELLED'].includes(req.body.status)
      ? String(req.body.status)
      : 'UPCOMING';
    const observations = String(req.body.observations || '').trim();
    const gradeType = ['NUMERIC', 'PASS_FAIL', 'QUALITATIVE'].includes(req.body.gradeType)
      ? String(req.body.gradeType)
      : 'NUMERIC';
    const description = String(req.body.description || '').trim();
    const syllabus = String(req.body.syllabus || '').trim();
    const prepStatus = ['NOT_STARTED', 'IN_PROGRESS', 'READY'].includes(req.body.prepStatus)
      ? req.body.prepStatus
      : 'NOT_STARTED';
    const topicsJson = sanitizeChecklistItems(req.body.topicsJson);

    if (!title || !examDate || isNaN(examDate.getTime())) {
      return res.status(400).json({ error: 'El nombre y la fecha del examen son obligatorios.' });
    }

    const schema = await getSmartStudySchemaStatus();
    const [created] = schema.academicV3
      ? await db
          .insert(exams)
          .values({
            userId: req.profile!.id,
            subjectId,
            title,
            examDate,
            examTime,
            startTime,
            endTime,
            term,
            status,
            observations,
            gradeType,
            description,
            syllabus,
            topicsJson,
            prepStatus,
          })
          .returning()
      : schema.academicV2
      ? await db
          .insert(exams)
          .values({
            userId: req.profile!.id,
            subjectId,
            title,
            examDate,
            examTime,
            description,
            syllabus,
            topicsJson,
            prepStatus,
          })
          .returning({
            id: exams.id,
            userId: exams.userId,
            subjectId: exams.subjectId,
            title: exams.title,
            examDate: exams.examDate,
            examTime: exams.examTime,
            description: exams.description,
            syllabus: exams.syllabus,
            topicsJson: exams.topicsJson,
            linkedGradeId: exams.linkedGradeId,
            prepStatus: exams.prepStatus,
            createdAt: exams.createdAt,
            updatedAt: exams.updatedAt,
          })
      : await db
          .insert(exams)
          .values({
            userId: req.profile!.id,
            subjectId,
            title,
            examDate,
            examTime,
            description,
            syllabus,
            prepStatus,
          })
          .returning({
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
          });

    const examResult = {
      topicsJson: [],
      linkedGradeId: null,
      startTime,
      endTime,
      term,
      status,
      observations,
      gradeType,
      ...created,
    };
    res.status(201).json({
      exam: {
        ...examResult,
        effectiveStatus: deriveExamEffectiveStatus(examResult),
      },
    });
  } catch (error) {
    console.error('POST /exams error:', error);
    res.status(500).json({ error: 'No se pudo registrar el examen.' });
  }
});

router.patch('/exams/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    const topicsJson =
      req.body.topicsJson !== undefined ? sanitizeChecklistItems(req.body.topicsJson) : undefined;
    const nextStartTime =
      req.body.startTime !== undefined
        ? req.body.startTime || null
        : req.body.examTime !== undefined
        ? req.body.examTime || null
        : undefined;
    const updateValues = {
      ...(req.body.title !== undefined ? { title: String(req.body.title).trim() } : {}),
      ...(req.body.subjectId !== undefined ? { subjectId: req.body.subjectId || null } : {}),
      ...(req.body.examDate !== undefined ? { examDate: new Date(req.body.examDate) } : {}),
      ...(req.body.examTime !== undefined || req.body.startTime !== undefined
        ? { examTime: nextStartTime ?? null }
        : {}),
      ...(req.body.description !== undefined
        ? { description: String(req.body.description).trim() }
        : {}),
      ...(req.body.syllabus !== undefined ? { syllabus: String(req.body.syllabus).trim() } : {}),
      ...(req.body.prepStatus !== undefined &&
      ['NOT_STARTED', 'IN_PROGRESS', 'READY'].includes(req.body.prepStatus)
        ? { prepStatus: req.body.prepStatus }
        : {}),
      ...(schema.academicV2 && topicsJson !== undefined ? { topicsJson } : {}),
      ...(schema.academicV2 && req.body.linkedGradeId !== undefined
        ? { linkedGradeId: req.body.linkedGradeId ? String(req.body.linkedGradeId) : null }
        : {}),
      ...(schema.academicV3 && req.body.startTime !== undefined
        ? { startTime: req.body.startTime || null }
        : {}),
      ...(schema.academicV3 && req.body.endTime !== undefined
        ? { endTime: req.body.endTime || null }
        : {}),
      ...(schema.academicV3 &&
      req.body.term !== undefined &&
      (req.body.term === null || [1, 2, 3].includes(Number(req.body.term)))
        ? { term: req.body.term === null ? null : Number(req.body.term) }
        : {}),
      ...(schema.academicV3 &&
      req.body.status !== undefined &&
      ['UPCOMING', 'PENDING_GRADE', 'GRADED', 'CANCELLED'].includes(req.body.status)
        ? { status: req.body.status }
        : {}),
      ...(schema.academicV3 && req.body.observations !== undefined
        ? { observations: String(req.body.observations).trim() }
        : {}),
      ...(schema.academicV3 &&
      req.body.gradeType !== undefined &&
      ['NUMERIC', 'PASS_FAIL', 'QUALITATIVE'].includes(req.body.gradeType)
        ? { gradeType: req.body.gradeType }
        : {}),
      updatedAt: new Date(),
    };

    const [updated] = schema.academicV3
      ? await db
          .update(exams)
          .set(updateValues)
          .where(and(eq(exams.id, req.params.id), eq(exams.userId, userId)))
          .returning()
      : schema.academicV2
      ? await db
          .update(exams)
          .set(updateValues)
          .where(and(eq(exams.id, req.params.id), eq(exams.userId, userId)))
          .returning({
            id: exams.id,
            userId: exams.userId,
            subjectId: exams.subjectId,
            title: exams.title,
            examDate: exams.examDate,
            examTime: exams.examTime,
            description: exams.description,
            syllabus: exams.syllabus,
            topicsJson: exams.topicsJson,
            linkedGradeId: exams.linkedGradeId,
            prepStatus: exams.prepStatus,
            createdAt: exams.createdAt,
            updatedAt: exams.updatedAt,
          })
      : await db
          .update(exams)
          .set(updateValues)
          .where(and(eq(exams.id, req.params.id), eq(exams.userId, userId)))
          .returning({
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
          });

    if (!updated) return res.status(404).json({ error: 'Examen no encontrado.' });
    const full = { topicsJson: [], linkedGradeId: null, ...updated };
    res.json({ exam: { ...full, effectiveStatus: deriveExamEffectiveStatus(full) } });
  } catch (error) {
    console.error('PATCH /exams error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el examen.' });
  }
});

router.post('/exams/:id/grade-followup', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    const action = String(req.body.action || '').toUpperCase();

    if (!['SUBMIT_GRADE', 'NO_GRADE_YET', 'POSTPONE', 'NOT_HELD'].includes(action)) {
      return res.status(400).json({ error: 'Acción de seguimiento de examen no válida.' });
    }

    const [exam] = schema.academicV3
      ? await db
          .select()
          .from(exams)
          .where(and(eq(exams.id, req.params.id), eq(exams.userId, userId)))
          .limit(1)
      : await db
          .select({
            id: exams.id,
            title: exams.title,
            subjectId: exams.subjectId,
            examDate: exams.examDate,
          })
          .from(exams)
          .where(and(eq(exams.id, req.params.id), eq(exams.userId, userId)))
          .limit(1);

    if (!exam) return res.status(404).json({ error: 'Examen no encontrado.' });

    if (action === 'NO_GRADE_YET') {
      if (schema.academicV3) {
        await db
          .update(exams)
          .set({
            status: 'PENDING_GRADE',
            gradePromptOutcome: 'NO_GRADE_YET',
            gradePromptPostponedUntil: null,
            updatedAt: new Date(),
          })
          .where(and(eq(exams.id, exam.id), eq(exams.userId, userId)));
      }
      return res.json({ status: 'PENDING_GRADE', outcome: 'NO_GRADE_YET' });
    }

    if (action === 'POSTPONE') {
      const hours = Math.max(1, Math.min(168, Number(req.body.postponeHours || 24)));
      const postponedUntil = new Date(Date.now() + hours * 3600_000);
      if (schema.academicV3) {
        await db
          .update(exams)
          .set({
            status: 'PENDING_GRADE',
            gradePromptOutcome: 'POSTPONED',
            gradePromptPostponedUntil: postponedUntil,
            updatedAt: new Date(),
          })
          .where(and(eq(exams.id, exam.id), eq(exams.userId, userId)));
      }
      return res.json({
        status: 'PENDING_GRADE',
        outcome: 'POSTPONED',
        postponedUntil: postponedUntil.toISOString(),
      });
    }

    if (action === 'NOT_HELD') {
      if (schema.academicV3) {
        await db
          .update(exams)
          .set({
            status: 'CANCELLED',
            gradePromptOutcome: 'NOT_HELD',
            gradePromptPostponedUntil: null,
            updatedAt: new Date(),
          })
          .where(and(eq(exams.id, exam.id), eq(exams.userId, userId)));
      }
      return res.json({ status: 'CANCELLED', outcome: 'NOT_HELD' });
    }

    // SUBMIT_GRADE
    const subjectId = req.body.subjectId ? String(req.body.subjectId) : exam.subjectId;
    if (!subjectId) {
      return res.status(400).json({ error: 'Selecciona una asignatura para guardar la nota del examen.' });
    }

    const gradeType = ['NUMERIC', 'PASS_FAIL', 'QUALITATIVE'].includes(req.body.gradeType)
      ? String(req.body.gradeType)
      : 'NUMERIC';
    const gradeLabel = String(req.body.gradeLabel || '').trim();
    const maxScore = Number(req.body.maxScore || 10);
    let score = Number(req.body.score);
    if (gradeType === 'PASS_FAIL' && (Number.isNaN(score) || req.body.score === undefined)) {
      const normalizedLbl = gradeLabel.toLowerCase();
      score = normalizedLbl.includes('no') ? 0 : 10;
    }
    if (
      gradeType === 'QUALITATIVE' &&
      (Number.isNaN(score) || req.body.score === undefined)
    ) {
      score = 0;
    }
    const countsTowardAverage =
      req.body.countsTowardAverage !== undefined
        ? Boolean(req.body.countsTowardAverage)
        : gradeType !== 'QUALITATIVE';

    if (Number.isNaN(score) || Number.isNaN(maxScore) || maxScore <= 0 || score < 0 || score > maxScore) {
      return res.status(400).json({ error: 'Revisa la nota y la nota máxima.' });
    }

    const term = Number(
      req.body.term !== undefined && [1, 2, 3].includes(Number(req.body.term))
        ? Number(req.body.term)
        : 'term' in exam && exam.term
        ? Number(exam.term)
        : inferTermFromDate(exam.examDate)
    );
    const categoryId = req.body.categoryId ? String(req.body.categoryId) : null;
    const comment = String(req.body.comment || '').trim();

    const [createdGrade] = schema.academicV3
      ? await db
          .insert(grades)
          .values({
            userId,
            subjectId,
            categoryId,
            examId: exam.id,
            term,
            gradeType,
            gradeLabel,
            countsTowardAverage,
            assessmentName: String(req.body.assessmentName || exam.title).trim(),
            score,
            maxScore,
            gradedAt: exam.examDate,
            comment,
          })
          .returning()
      : await db
          .insert(grades)
          .values({
            userId,
            subjectId,
            assessmentName: String(req.body.assessmentName || exam.title).trim(),
            score,
            maxScore,
            gradedAt: exam.examDate,
            comment,
          })
          .returning();

    if (schema.academicV3) {
      await db
        .update(exams)
        .set({
          linkedGradeId: createdGrade.id,
          status: 'GRADED',
          gradePromptOutcome: 'SUBMITTED',
          gradePromptPostponedUntil: null,
          updatedAt: new Date(),
        })
        .where(and(eq(exams.id, exam.id), eq(exams.userId, userId)));
    } else if (schema.academicV2) {
      await db
        .update(exams)
        .set({ linkedGradeId: createdGrade.id, updatedAt: new Date() })
        .where(and(eq(exams.id, exam.id), eq(exams.userId, userId)));
    }

    const reward = await awardXpAndEvaluate(userId, {
      amount: 10,
      sourceType: 'GRADE',
      sourceId: createdGrade.id,
      description: `Nota de examen: ${createdGrade.assessmentName}`,
      missionActionType: 'RECORD_GRADE',
    });

    res.status(201).json({
      grade: createdGrade,
      linkedGradeId: createdGrade.id,
      status: 'GRADED',
      outcome: 'SUBMITTED',
      reward,
    });
  } catch (error) {
    console.error('POST /exams/:id/grade-followup error:', error);
    res.status(500).json({ error: 'No se pudo procesar el seguimiento del examen.' });
  }
});

router.post('/exams/:id/record-grade', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    const [exam] = await db
      .select({
        id: exams.id,
        title: exams.title,
        subjectId: exams.subjectId,
        examDate: exams.examDate,
      })
      .from(exams)
      .where(and(eq(exams.id, req.params.id), eq(exams.userId, userId)))
      .limit(1);

    if (!exam) return res.status(404).json({ error: 'Examen no encontrado.' });

    const subjectId = req.body.subjectId ? String(req.body.subjectId) : exam.subjectId;
    if (!subjectId) {
      return res.status(400).json({ error: 'Selecciona una asignatura para vincular la calificación.' });
    }

    const score = Number(req.body.score);
    const maxScore = Number(req.body.maxScore || 10);
    const assessmentName = String(req.body.assessmentName || exam.title).trim();
    const comment = String(req.body.comment || '').trim();
    const gradedAt = req.body.gradedAt ? new Date(req.body.gradedAt) : exam.examDate;
    const term =
      req.body.term !== undefined && [1, 2, 3].includes(Number(req.body.term))
        ? Number(req.body.term)
        : inferTermFromDate(gradedAt);
    const categoryId = req.body.categoryId ? String(req.body.categoryId) : null;
    const gradeType = ['NUMERIC', 'PASS_FAIL', 'QUALITATIVE'].includes(req.body.gradeType)
      ? String(req.body.gradeType)
      : 'NUMERIC';
    const gradeLabel = String(req.body.gradeLabel || '').trim();
    const countsTowardAverage =
      req.body.countsTowardAverage !== undefined ? Boolean(req.body.countsTowardAverage) : true;

    if (isNaN(score) || isNaN(maxScore) || maxScore <= 0 || score < 0 || score > maxScore) {
      return res.status(400).json({ error: 'Revisa la nota y la nota máxima.' });
    }

    const [createdGrade] = schema.academicV3
      ? await db
          .insert(grades)
          .values({
            userId,
            subjectId,
            categoryId,
            examId: exam.id,
            term,
            gradeType,
            gradeLabel,
            countsTowardAverage,
            assessmentName,
            score,
            maxScore,
            gradedAt,
            comment,
          })
          .returning()
      : await db
          .insert(grades)
          .values({ userId, subjectId, assessmentName, score, maxScore, gradedAt, comment })
          .returning();

    if (schema.academicV3) {
      await db
        .update(exams)
        .set({
          linkedGradeId: createdGrade.id,
          status: 'GRADED',
          gradePromptOutcome: 'SUBMITTED',
          gradePromptPostponedUntil: null,
          prepStatus: 'READY',
          updatedAt: new Date(),
        })
        .where(and(eq(exams.id, exam.id), eq(exams.userId, userId)));
    } else if (schema.academicV2) {
      await db
        .update(exams)
        .set({ linkedGradeId: createdGrade.id, prepStatus: 'READY', updatedAt: new Date() })
        .where(and(eq(exams.id, exam.id), eq(exams.userId, userId)));
    }

    const reward = await awardXpAndEvaluate(userId, {
      amount: 10,
      sourceType: 'GRADE',
      sourceId: createdGrade.id,
      description: `Nota de examen: ${assessmentName}`,
      missionActionType: 'RECORD_GRADE',
    });

    res.status(201).json({
      grade: createdGrade,
      linkedGradeId: createdGrade.id,
      reward,
    });
  } catch (error) {
    console.error('POST /exams/:id/record-grade error:', error);
    res.status(500).json({ error: 'No se pudo registrar la calificación del examen.' });
  }
});

router.delete('/exams/:id', async (req: AuthRequest, res) => {
  try {
    const [deleted] = await db
      .delete(exams)
      .where(and(eq(exams.id, req.params.id), eq(exams.userId, req.profile!.id)))
      .returning({ id: exams.id });
    if (!deleted) return res.status(404).json({ error: 'Examen no encontrado.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /exams error:', error);
    res.status(500).json({ error: 'No se pudo eliminar el examen.' });
  }
});

// ==================== CALENDAR EVENTS ====================
router.get('/calendar', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [eventsRows, tasksRows, examsRows, subjectsRows, myParticipations] = await Promise.all([
      db.select().from(calendarEvents).where(eq(calendarEvents.userId, userId)),
      selectTasksSafe(userId),
      selectExamsSafe(userId),
      selectSubjectsSafe(userId),
      db
        .select({
          id: communityEvents.id,
          title: communityEvents.title,
          description: communityEvents.description,
          startsAt: communityEvents.startsAt,
          endsAt: communityEvents.endsAt,
          location: communityEvents.location,
          scopeType: communityEvents.scopeType,
          rsvpStatus: communityEventParticipants.status,
        })
        .from(communityEventParticipants)
        .innerJoin(communityEvents, eq(communityEventParticipants.eventId, communityEvents.id))
        .where(eq(communityEventParticipants.userId, userId))
        .catch(() => []),
    ]);

    res.json({
      events: eventsRows,
      tasks: tasksRows.filter((t) => t.dueDate !== null),
      exams: examsRows,
      subjects: subjectsRows,
      communityEvents: myParticipations.filter(
        (e) => e.rsvpStatus === 'GOING' || e.rsvpStatus === 'MAYBE'
      ),
    });
  } catch (error) {
    console.error('GET /calendar error:', error);
    res.status(500).json({ error: 'No se pudo cargar el calendario.' });
  }
});

router.get('/calendar-events', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const eventsRows = await db
      .select()
      .from(calendarEvents)
      .where(eq(calendarEvents.userId, userId));
    res.json({ events: eventsRows });
  } catch (error) {
    console.error('GET /calendar-events error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los eventos del calendario.' });
  }
});

router.post('/calendar-events', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const title = String(req.body.title || '').trim();
    const description = String(req.body.description || '').trim();
    const subjectId = req.body.subjectId ? String(req.body.subjectId) : null;
    const eventType = ['PERSONAL', 'STUDY', 'OTHER'].includes(req.body.eventType)
      ? req.body.eventType
      : 'PERSONAL';
    const startAt = req.body.startAt ? new Date(req.body.startAt) : null;
    const endAt = req.body.endAt ? new Date(req.body.endAt) : null;
    const allDay = Boolean(req.body.allDay);

    if (!title || !startAt || isNaN(startAt.getTime())) {
      return res.status(400).json({ error: 'El título y la fecha de inicio son obligatorios.' });
    }

    const [created] = await db
      .insert(calendarEvents)
      .values({ userId, subjectId, title, description, eventType, startAt, endAt, allDay })
      .returning();

    const reward = await awardXpAndEvaluate(userId, {
      amount: 10,
      sourceType: 'EVENT',
      sourceId: created.id,
      description: `Evento planificado: ${created.title}`,
      missionActionType: 'ORGANIZE_CALENDAR',
    });

    res.status(201).json({ event: created, reward });
  } catch (error) {
    console.error('POST /calendar-events error:', error);
    res.status(500).json({ error: 'No se pudo crear el evento.' });
  }
});

router.patch('/calendar-events/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const title = req.body.title !== undefined ? String(req.body.title).trim() : undefined;
    if (title !== undefined && !title) {
      return res.status(400).json({ error: 'El título del evento no puede estar vacío.' });
    }
    const startAt = req.body.startAt !== undefined ? new Date(req.body.startAt) : undefined;
    if (startAt && isNaN(startAt.getTime())) {
      return res.status(400).json({ error: 'Fecha de inicio inválida.' });
    }
    const endAt =
      req.body.endAt !== undefined ? (req.body.endAt ? new Date(req.body.endAt) : null) : undefined;

    const [updated] = await db
      .update(calendarEvents)
      .set({
        ...(title !== undefined ? { title } : {}),
        ...(req.body.description !== undefined
          ? { description: String(req.body.description).trim() }
          : {}),
        ...(req.body.subjectId !== undefined ? { subjectId: req.body.subjectId || null } : {}),
        ...(req.body.eventType !== undefined &&
        ['PERSONAL', 'STUDY', 'OTHER'].includes(req.body.eventType)
          ? { eventType: req.body.eventType }
          : {}),
        ...(startAt !== undefined ? { startAt } : {}),
        ...(endAt !== undefined ? { endAt } : {}),
        ...(req.body.allDay !== undefined ? { allDay: Boolean(req.body.allDay) } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(calendarEvents.id, req.params.id), eq(calendarEvents.userId, userId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Evento no encontrado.' });
    res.json({ event: updated });
  } catch (error) {
    console.error('PATCH /calendar-events/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el evento.' });
  }
});

router.delete('/calendar-events/:id', async (req: AuthRequest, res) => {
  try {
    const [deleted] = await db
      .delete(calendarEvents)
      .where(and(eq(calendarEvents.id, req.params.id), eq(calendarEvents.userId, req.profile!.id)))
      .returning();
    if (!deleted) return res.status(404).json({ error: 'Evento no encontrado.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /calendar-events error:', error);
    res.status(500).json({ error: 'No se pudo eliminar el evento.' });
  }
});

// ==================== NOTES & SHARING ====================
router.get('/notes', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [rows, shareRows] = await Promise.all([
      selectNotesSafe(userId),
      db.select({ noteId: noteShares.noteId }).from(noteShares).where(eq(noteShares.ownerId, userId)),
    ]);

    const shareCountMap = new Map<string, number>();
    for (const s of shareRows) {
      shareCountMap.set(s.noteId, (shareCountMap.get(s.noteId) || 0) + 1);
    }

    res.json({
      notes: rows.map((n) => ({
        ...n,
        attachmentUrl: signAttachmentUrlIfNeeded(n.attachmentUrl),
        shareCount: shareCountMap.get(n.id) || 0,
      })),
    });
  } catch (error) {
    console.error('GET /notes error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los apuntes.' });
  }
});

router.get('/notes/shared-with-me', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [myGroups, myClasses, blocks] = await Promise.all([
      db.select({ groupId: groupMembers.groupId }).from(groupMembers).where(eq(groupMembers.userId, userId)),
      db.select({ classId: classMembers.classId }).from(classMembers).where(eq(classMembers.userId, userId)),
      db.select().from(userBlocks).where(or(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, userId))),
    ]);

    const blockedIds = new Set(blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId)));
    const groupIds = myGroups.map((g) => g.groupId);
    const classIds = myClasses.map((c) => c.classId);

    const conditions = [and(eq(noteShares.shareTargetType, 'USER'), eq(noteShares.targetId, userId))];
    if (groupIds.length > 0) {
      conditions.push(and(eq(noteShares.shareTargetType, 'GROUP'), inArray(noteShares.targetId, groupIds)));
    }
    if (classIds.length > 0) {
      conditions.push(and(eq(noteShares.shareTargetType, 'CLASS'), inArray(noteShares.targetId, classIds)));
    }

    const matchingShares = await db
      .select()
      .from(noteShares)
      .where(or(...conditions));

    if (matchingShares.length === 0) {
      return res.json({ sharedNotes: [] });
    }

    const noteIds = Array.from(new Set(matchingShares.map((s) => s.noteId)));
    const noteRows = await db
      .select()
      .from(notes)
      .where(and(inArray(notes.id, noteIds), eq(notes.visibility, 'SHARED')))
      .orderBy(desc(notes.updatedAt));

    const visibleNotes = noteRows.filter((n) => n.userId !== userId && !blockedIds.has(n.userId));
    if (visibleNotes.length === 0) return res.json({ sharedNotes: [] });

    const ownerIds = Array.from(new Set(visibleNotes.map((n) => n.userId)));
    const subjectIds = Array.from(new Set(visibleNotes.map((n) => n.subjectId).filter(Boolean) as string[]));

    const [ownerRows, subjectRows] = await Promise.all([
      db
        .select({
          id: profiles.id,
          displayName: profiles.displayName,
          username: profiles.username,
          avatarUrl: profiles.avatarUrl,
        })
        .from(profiles)
        .where(inArray(profiles.id, ownerIds)),
      subjectIds.length > 0
        ? db.select({ id: subjects.id, name: subjects.name }).from(subjects).where(inArray(subjects.id, subjectIds))
        : [],
    ]);

    const ownerMap = new Map(ownerRows.map((o) => [o.id, o]));
    const subjectMap = new Map(subjectRows.map((s) => [s.id, s.name]));

    res.json({
      sharedNotes: visibleNotes.map((n) => {
        const sharesForNote = matchingShares.filter((s) => s.noteId === n.id);
        const allowDownload = sharesForNote.some((s) => s.permission === 'DOWNLOAD');
        return {
          id: n.id,
          title: n.title,
          content: n.content,
          category: n.category,
          subjectName: n.subjectId ? subjectMap.get(n.subjectId) || null : null,
          attachmentUrl: allowDownload ? signAttachmentUrlIfNeeded(n.attachmentUrl) : null,
          attachmentName: n.attachmentName,
          permission: allowDownload ? 'DOWNLOAD' : 'READ_ONLY',
          owner: ownerMap.get(n.userId) || null,
          updatedAt: n.updatedAt,
        };
      }),
    });
  } catch (error) {
    console.error('GET /notes/shared-with-me error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los apuntes compartidos.' });
  }
});

router.get('/notes/:id/shares', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [note] = await db
      .select()
      .from(notes)
      .where(and(eq(notes.id, req.params.id), eq(notes.userId, userId)))
      .limit(1);
    if (!note) return res.status(404).json({ error: 'Apunte no encontrado.' });

    const shares = await db.select().from(noteShares).where(eq(noteShares.noteId, note.id));
    const userTargets = shares.filter((s) => s.shareTargetType === 'USER').map((s) => s.targetId);
    const groupTargets = shares.filter((s) => s.shareTargetType === 'GROUP').map((s) => s.targetId);
    const classTargets = shares.filter((s) => s.shareTargetType === 'CLASS').map((s) => s.targetId);

    const [uRows, gRows, cRows] = await Promise.all([
      userTargets.length > 0
        ? db.select({ id: profiles.id, name: profiles.displayName }).from(profiles).where(inArray(profiles.id, userTargets))
        : [],
      groupTargets.length > 0
        ? db.select({ id: studyGroups.id, name: studyGroups.name }).from(studyGroups).where(inArray(studyGroups.id, groupTargets))
        : [],
      classTargets.length > 0
        ? db.select({ id: classes.id, name: classes.name }).from(classes).where(inArray(classes.id, classTargets))
        : [],
    ]);

    const nameMap = new Map<string, string>([
      ...uRows.map((r) => [r.id, r.name] as [string, string]),
      ...gRows.map((r) => [r.id, r.name] as [string, string]),
      ...cRows.map((r) => [r.id, r.name] as [string, string]),
    ]);

    res.json({
      visibility: note.visibility,
      shares: shares.map((s) => ({
        ...s,
        targetName: nameMap.get(s.targetId) || 'Destinatario',
      })),
    });
  } catch (error) {
    console.error('GET /notes/:id/shares error:', error);
    res.status(500).json({ error: 'No se pudieron obtener los permisos del apunte.' });
  }
});

router.post('/notes/:id/shares', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const shareTargetType = String(req.body.shareTargetType || '').toUpperCase();
    const targetId = String(req.body.targetId || '');
    const permission = req.body.permission === 'DOWNLOAD' ? 'DOWNLOAD' : 'READ_ONLY';

    if (!['USER', 'GROUP', 'CLASS'].includes(shareTargetType) || !targetId) {
      return res.status(400).json({ error: 'Destinatario de compartición inválido.' });
    }

    const [note] = await db
      .select()
      .from(notes)
      .where(and(eq(notes.id, req.params.id), eq(notes.userId, userId)))
      .limit(1);
    if (!note) return res.status(404).json({ error: 'Apunte no encontrado.' });

    let notifyIds: string[] = [];
    if (shareTargetType === 'USER') {
      if (targetId === userId) return res.status(400).json({ error: 'Ya eres el propietario.' });
      const [friend] = await db
        .select()
        .from(friendships)
        .where(
          and(
            eq(friendships.status, 'ACCEPTED'),
            or(
              and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, targetId)),
              and(eq(friendships.requesterId, targetId), eq(friendships.addresseeId, userId))
            )
          )
        )
        .limit(1);
      if (!friend) return res.status(403).json({ error: 'Solo puedes compartir directamente con amigos aceptados.' });
      notifyIds = [targetId];
    } else if (shareTargetType === 'GROUP') {
      const mems = await db
        .select({ userId: groupMembers.userId })
        .from(groupMembers)
        .where(eq(groupMembers.groupId, targetId));
      if (!mems.some((m) => m.userId === userId)) {
        return res.status(403).json({ error: 'No perteneces a este grupo.' });
      }
      notifyIds = mems.map((m) => m.userId).filter((id) => id !== userId);
    } else {
      const mems = await db
        .select({ userId: classMembers.userId })
        .from(classMembers)
        .where(eq(classMembers.classId, targetId));
      if (!mems.some((m) => m.userId === userId)) {
        return res.status(403).json({ error: 'No perteneces a esta clase.' });
      }
      notifyIds = mems.map((m) => m.userId).filter((id) => id !== userId);
    }

    const [share] = await db
      .insert(noteShares)
      .values({ noteId: note.id, ownerId: userId, shareTargetType, targetId, permission })
      .onConflictDoUpdate({
        target: [noteShares.noteId, noteShares.shareTargetType, noteShares.targetId],
        set: { permission },
      })
      .returning();

    await db
      .update(notes)
      .set({ visibility: 'SHARED', updatedAt: new Date() })
      .where(eq(notes.id, note.id));

    if (notifyIds.length > 0) {
      await db.insert(notifications).values(
        notifyIds.map((uid) => ({
          userId: uid,
          type: 'NOTE_SHARED',
          title: 'Apunte compartido contigo',
          body: `${req.profile!.displayName} compartió "${note.title}".`,
          linkPath: '/academic',
        }))
      );
      broadcastToUsers(notifyIds, { type: 'notification:new', payload: { refresh: true } });
    }

    res.status(201).json({ share });
  } catch (error) {
    console.error('POST /notes/:id/shares error:', error);
    res.status(500).json({ error: 'No se pudo compartir el apunte.' });
  }
});

router.delete('/notes/:id/shares/:shareId', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [deleted] = await db
      .delete(noteShares)
      .where(
        and(
          eq(noteShares.id, req.params.shareId),
          eq(noteShares.noteId, req.params.id),
          eq(noteShares.ownerId, userId)
        )
      )
      .returning();

    if (!deleted) return res.status(404).json({ error: 'Permiso no encontrado.' });

    const remaining = await db
      .select({ id: noteShares.id })
      .from(noteShares)
      .where(eq(noteShares.noteId, req.params.id))
      .limit(1);

    if (remaining.length === 0) {
      await db
        .update(notes)
        .set({ visibility: 'PRIVATE', updatedAt: new Date() })
        .where(and(eq(notes.id, req.params.id), eq(notes.userId, userId)));
    }

    res.json({ deletedId: deleted.id, visibility: remaining.length === 0 ? 'PRIVATE' : 'SHARED' });
  } catch (error) {
    console.error('DELETE /notes/:id/shares/:shareId error:', error);
    res.status(500).json({ error: 'No se pudo revocar el acceso.' });
  }
});

router.post('/notes', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const title = String(req.body.title || '').trim();
    const content = String(req.body.content || '');
    const summary = String(req.body.summary || '').trim().slice(0, 1200);
    const studyStatus = ['RAW', 'REVIEWED', 'MASTERED'].includes(String(req.body.studyStatus))
      ? String(req.body.studyStatus)
      : 'RAW';
    const category = String(req.body.category || 'General').trim() || 'General';
    const subjectId = req.body.subjectId ? String(req.body.subjectId) : null;
    const attachmentUrl = req.body.attachmentUrl ? String(req.body.attachmentUrl) : null;
    const attachmentName = req.body.attachmentName ? String(req.body.attachmentName) : null;
    const topicTags = sanitizeSubjectTopics(req.body.topicTags);

    if (!title) return res.status(400).json({ error: 'El título del apunte es obligatorio.' });

    const schema = await getSmartStudySchemaStatus();
    const [created] =
      schema.academicV2 && schema.notesExtended
        ? await db
            .insert(notes)
            .values({
              userId,
              subjectId,
              title,
              content,
              summary,
              studyStatus,
              category,
              attachmentUrl,
              attachmentName,
              topicTags,
            })
            .returning()
        : await db
            .insert(notes)
            .values({ userId, subjectId, title, content, category, attachmentUrl, attachmentName })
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

    const reward = await awardXpAndEvaluate(userId, {
      amount: 15,
      sourceType: 'NOTE',
      sourceId: created.id,
      description: `Apunte guardado: ${created.title}`,
      missionActionType: 'CREATE_NOTE',
    });

    res.status(201).json({
      note: { summary: '', studyStatus: 'RAW', topicTags: [], ...created },
      reward,
    });
  } catch (error) {
    console.error('POST /notes error:', error);
    res.status(500).json({ error: 'No se pudo guardar el apunte.' });
  }
});

router.patch('/notes/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    const updateValues = {
      ...(req.body.title !== undefined ? { title: String(req.body.title).trim() } : {}),
      ...(req.body.content !== undefined ? { content: String(req.body.content) } : {}),
      ...(req.body.category !== undefined ? { category: String(req.body.category).trim() } : {}),
      ...(req.body.subjectId !== undefined ? { subjectId: req.body.subjectId || null } : {}),
      ...(req.body.attachmentUrl !== undefined
        ? { attachmentUrl: req.body.attachmentUrl || null }
        : {}),
      ...(req.body.attachmentName !== undefined
        ? { attachmentName: req.body.attachmentName || null }
        : {}),
      ...(schema.academicV2 && req.body.summary !== undefined
        ? { summary: String(req.body.summary).trim().slice(0, 1200) }
        : {}),
      ...(schema.academicV2 &&
      req.body.studyStatus !== undefined &&
      ['RAW', 'REVIEWED', 'MASTERED'].includes(String(req.body.studyStatus))
        ? { studyStatus: String(req.body.studyStatus) }
        : {}),
      ...(schema.notesExtended && req.body.topicTags !== undefined
        ? { topicTags: sanitizeSubjectTopics(req.body.topicTags) }
        : {}),
      updatedAt: new Date(),
    };

    const [updated] =
      schema.academicV2 && schema.notesExtended
        ? await db
            .update(notes)
            .set(updateValues)
            .where(and(eq(notes.id, req.params.id), eq(notes.userId, userId)))
            .returning()
        : await db
            .update(notes)
            .set(updateValues)
            .where(and(eq(notes.id, req.params.id), eq(notes.userId, userId)))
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

    if (!updated) return res.status(404).json({ error: 'Apunte no encontrado.' });
    res.json({ note: { summary: '', studyStatus: 'RAW', topicTags: [], ...updated } });
  } catch (error) {
    console.error('PATCH /notes error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el apunte.' });
  }
});

router.delete('/notes/:id', async (req: AuthRequest, res) => {
  try {
    const [deleted] = await db
      .delete(notes)
      .where(and(eq(notes.id, req.params.id), eq(notes.userId, req.profile!.id)))
      .returning({ id: notes.id });
    if (!deleted) return res.status(404).json({ error: 'Apunte no encontrado.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /notes error:', error);
    res.status(500).json({ error: 'No se pudo eliminar el apunte.' });
  }
});

// ==================== GRADES & INTELLIGENT EVALUATIONS ====================
router.get('/grades', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [gradeRows, subjectRows] = await Promise.all([
      selectGradesSafe(userId),
      selectSubjectsSafe(userId),
    ]);

    const subjectMap = new Map(subjectRows.map((s) => [s.id, s]));

    // Real per-subject averages normalized to 10 (respecting countsTowardAverage)
    const bySubject = subjectRows.map((subj) => {
      const subGrades = gradeRows.filter(
        (g) => g.subjectId === subj.id && g.countsTowardAverage !== false
      );
      const avg =
        subGrades.length > 0
          ? Number(
              (
                subGrades.reduce((acc, g) => acc + (g.score / Math.max(0.01, g.maxScore)) * 10, 0) /
                subGrades.length
              ).toFixed(2)
            )
          : null;
      return {
        subject: subj,
        count: gradeRows.filter((g) => g.subjectId === subj.id).length,
        averageOnTen: avg,
      };
    });

    const countedGrades = gradeRows.filter((g) => g.countsTowardAverage !== false);
    const overallAverage =
      countedGrades.length > 0
        ? Number(
            (
              countedGrades.reduce((acc, g) => acc + (g.score / Math.max(0.01, g.maxScore)) * 10, 0) /
              countedGrades.length
            ).toFixed(2)
          )
        : null;

    res.json({
      grades: gradeRows.map((g) => ({
        ...g,
        subject: subjectMap.get(g.subjectId) || null,
      })),
      bySubject,
      overallAverage,
    });
  } catch (error) {
    console.error('GET /grades error:', error);
    res.status(500).json({ error: 'No se pudieron obtener las calificaciones.' });
  }
});

router.get('/grading/overview', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const requestedSubjectId = req.query.subjectId ? String(req.query.subjectId) : null;
    const schema = await getSmartStudySchemaStatus();

    const [subjectRows, gradeRows, categoryRows, configRows, historyRows] = await Promise.all([
      selectSubjectsSafe(userId),
      selectGradesSafe(userId),
      schema.academicV3
        ? db
            .select()
            .from(gradingCategories)
            .where(eq(gradingCategories.userId, userId))
            .orderBy(asc(gradingCategories.orderIndex))
        : Promise.resolve([]),
      schema.academicV3
        ? db.select().from(subjectTermConfigs).where(eq(subjectTermConfigs.userId, userId))
        : Promise.resolve([]),
      schema.academicV3
        ? db
            .select()
            .from(gradeHistory)
            .where(eq(gradeHistory.userId, userId))
            .orderBy(desc(gradeHistory.changedAt))
        : Promise.resolve([]),
    ]);

    const targetSubjects = requestedSubjectId
      ? subjectRows.filter((s) => s.id === requestedSubjectId)
      : subjectRows;

    const historyByGradeId = new Map<string, typeof historyRows>();
    for (const h of historyRows) {
      const list = historyByGradeId.get(h.gradeId) || [];
      list.push(h);
      historyByGradeId.set(h.gradeId, list);
    }

    const subjectsOverview = targetSubjects.map((subj) => {
      const subjGrades = gradeRows.filter((g) => g.subjectId === subj.id);
      const subjCats = categoryRows.filter((c) => c.subjectId === subj.id);
      const subjConfigs = configRows.filter((cfg) => cfg.subjectId === subj.id);
      const annual = computeAnnualEvaluation({
        grades: subjGrades,
        categories: subjCats,
        termConfigs: subjConfigs,
      });
      return {
        subject: subj,
        categories: subjCats,
        termConfigs: subjConfigs,
        annual,
      };
    });

    const termAverages = ([1, 2, 3] as const).map((t) => {
      const vals = subjectsOverview
        .map((so) => so.annual.terms[t - 1].calculatedAverage)
        .filter((v): v is number => v !== null);
      return {
        term: t,
        average:
          vals.length > 0 ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : null,
      };
    });

    const annualVals = subjectsOverview
      .map((so) => so.annual.calculatedAnnual)
      .filter((v): v is number => v !== null);

    res.json({
      schemaReady: schema.academicV3,
      subjectsOverview,
      globalSummary: {
        termAverages,
        annualAverage:
          annualVals.length > 0
            ? Math.round((annualVals.reduce((a, b) => a + b, 0) / annualVals.length) * 100) / 100
            : null,
      },
      historyByGrade: Object.fromEntries(historyByGradeId.entries()),
    });
  } catch (error) {
    console.error('GET /grading/overview error:', error);
    res.status(500).json({ error: 'No se pudo cargar el sistema de evaluaciones.' });
  }
});

router.post('/grading/categories/bulk', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    if (!schema.academicV3) {
      return res.status(503).json({ error: 'Las categorías ponderadas requieren la migración 0031.' });
    }

    const subjectId = String(req.body.subjectId || '');
    const term = Number(req.body.term || 1);
    const rawCats: Array<{ id?: string; name: string; weightPct: number }> = Array.isArray(req.body.categories)
      ? req.body.categories
      : [];

    if (!subjectId || ![1, 2, 3].includes(term)) {
      return res.status(400).json({ error: 'Asignatura o trimestre inválido.' });
    }

    const [subj] = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(and(eq(subjects.id, subjectId), eq(subjects.userId, userId)))
      .limit(1);
    if (!subj) return res.status(404).json({ error: 'Asignatura no encontrada.' });

    const cleanCats = rawCats
      .map((c, idx) => ({
        id: c.id && /^[0-9a-f-]{36}$/i.test(c.id) ? c.id : undefined,
        name: String(c.name || '').trim().slice(0, 80),
        weightPct: Number(c.weightPct),
        orderIndex: idx,
      }))
      .filter((c) => c.name.length > 0 && Number.isFinite(c.weightPct) && c.weightPct >= 0);

    if (cleanCats.length > 0) {
      const check = validateWeightsSum(cleanCats.map((c) => c.weightPct));
      if (!check.valid) {
        return res.status(400).json({
          error: `Los porcentajes deben sumar exactamente 100% (actualmente suman ${check.total}%).`,
        });
      }
    }

    const existing = await db
      .select()
      .from(gradingCategories)
      .where(
        and(
          eq(gradingCategories.userId, userId),
          eq(gradingCategories.subjectId, subjectId),
          eq(gradingCategories.term, term)
        )
      );

    const keepIds = new Set(cleanCats.map((c) => c.id).filter(Boolean) as string[]);
    const toDelete = existing.filter((e) => !keepIds.has(e.id)).map((e) => e.id);
    if (toDelete.length > 0) {
      await db
        .delete(gradingCategories)
        .where(and(eq(gradingCategories.userId, userId), inArray(gradingCategories.id, toDelete)));
    }

    const saved = [];
    for (const cat of cleanCats) {
      if (cat.id && existing.some((e) => e.id === cat.id)) {
        const [updated] = await db
          .update(gradingCategories)
          .set({
            name: cat.name,
            weightPct: cat.weightPct,
            orderIndex: cat.orderIndex,
            updatedAt: new Date(),
          })
          .where(and(eq(gradingCategories.id, cat.id), eq(gradingCategories.userId, userId)))
          .returning();
        if (updated) saved.push(updated);
      } else {
        const [inserted] = await db
          .insert(gradingCategories)
          .values({
            userId,
            subjectId,
            term,
            name: cat.name,
            weightPct: cat.weightPct,
            orderIndex: cat.orderIndex,
          })
          .returning();
        saved.push(inserted);
      }
    }

    res.json({ categories: saved });
  } catch (error) {
    console.error('POST /grading/categories/bulk error:', error);
    res.status(500).json({ error: 'No se pudieron guardar las categorías ponderadas.' });
  }
});

router.delete('/grading/categories/:id', async (req: AuthRequest, res) => {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.academicV3) {
      return res.status(503).json({ error: 'Migración pendiente.' });
    }
    const [deleted] = await db
      .delete(gradingCategories)
      .where(and(eq(gradingCategories.id, req.params.id), eq(gradingCategories.userId, req.profile!.id)))
      .returning({ id: gradingCategories.id });
    if (!deleted) return res.status(404).json({ error: 'Categoría no encontrada.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /grading/categories/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la categoría.' });
  }
});

router.put('/grading/term-config', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    if (!schema.academicV3) {
      return res.status(503).json({ error: 'La configuración de evaluación requiere la migración 0031.' });
    }

    const subjectId = String(req.body.subjectId || '');
    const term = Number(req.body.term);
    if (!subjectId || ![0, 1, 2, 3].includes(term)) {
      return res.status(400).json({ error: 'Asignatura o evaluación inválida.' });
    }

    const [subj] = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(and(eq(subjects.id, subjectId), eq(subjects.userId, userId)))
      .limit(1);
    if (!subj) return res.status(404).json({ error: 'Asignatura no encontrada.' });

    const roundingMode = normalizeRoundingMode(req.body.roundingMode);
    const hasOfficialScore =
      req.body.officialScore !== undefined && req.body.officialScore !== null && req.body.officialScore !== '';
    const officialScore = hasOfficialScore ? Number(req.body.officialScore) : null;
    const officialMaxScore = Number(req.body.officialMaxScore || 10);
    if (
      officialScore !== null &&
      (Number.isNaN(officialScore) ||
        Number.isNaN(officialMaxScore) ||
        officialMaxScore <= 0 ||
        officialScore < 0 ||
        officialScore > officialMaxScore)
    ) {
      return res.status(400).json({ error: 'Revisa la nota oficial introducida.' });
    }

    const officialLabel = String(req.body.officialLabel || '').trim().slice(0, 60);
    const officialComment = String(req.body.officialComment || '').trim().slice(0, 500);
    let annualWeightsJson = { t1: 33.34, t2: 33.33, t3: 33.33 };
    if (req.body.annualWeightsJson && typeof req.body.annualWeightsJson === 'object') {
      const t1 = Number(req.body.annualWeightsJson.t1 ?? 33.34);
      const t2 = Number(req.body.annualWeightsJson.t2 ?? 33.33);
      const t3 = Number(req.body.annualWeightsJson.t3 ?? 33.33);
      const check = validateWeightsSum([t1, t2, t3]);
      if (!check.valid) {
        return res.status(400).json({
          error: `Los pesos de los 3 trimestres deben sumar 100% (actualmente ${check.total}%).`,
        });
      }
      annualWeightsJson = { t1, t2, t3 };
    }

    const [saved] = await db
      .insert(subjectTermConfigs)
      .values({
        userId,
        subjectId,
        term,
        roundingMode,
        officialScore,
        officialMaxScore,
        officialLabel,
        officialComment,
        officialUpdatedAt: officialScore !== null || officialLabel ? new Date() : null,
        annualWeightsJson,
      })
      .onConflictDoUpdate({
        target: [subjectTermConfigs.userId, subjectTermConfigs.subjectId, subjectTermConfigs.term],
        set: {
          ...(req.body.roundingMode !== undefined ? { roundingMode } : {}),
          ...(req.body.officialScore !== undefined ? { officialScore } : {}),
          ...(req.body.officialMaxScore !== undefined ? { officialMaxScore } : {}),
          ...(req.body.officialLabel !== undefined ? { officialLabel } : {}),
          ...(req.body.officialComment !== undefined ? { officialComment } : {}),
          ...(req.body.officialScore !== undefined || req.body.officialLabel !== undefined
            ? { officialUpdatedAt: officialScore !== null || officialLabel ? new Date() : null }
            : {}),
          ...(req.body.annualWeightsJson !== undefined ? { annualWeightsJson } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({ config: saved });
  } catch (error) {
    console.error('PUT /grading/term-config error:', error);
    res.status(500).json({ error: 'No se pudo guardar la configuración de evaluación.' });
  }
});

router.post('/grades', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    const subjectId = String(req.body.subjectId || '');
    const assessmentName = String(req.body.assessmentName || '').trim();
    const score = Number(req.body.score);
    const maxScore = Number(req.body.maxScore || 10);
    const gradedAt = req.body.gradedAt ? new Date(req.body.gradedAt) : new Date();
    const comment = String(req.body.comment || '').trim();
    const categoryId = req.body.categoryId ? String(req.body.categoryId) : null;
    const examId = req.body.examId ? String(req.body.examId) : null;
    const term =
      req.body.term !== undefined && [1, 2, 3].includes(Number(req.body.term))
        ? Number(req.body.term)
        : inferTermFromDate(gradedAt);
    const gradeType = ['NUMERIC', 'PASS_FAIL', 'QUALITATIVE'].includes(req.body.gradeType)
      ? String(req.body.gradeType)
      : 'NUMERIC';
    const gradeLabel = String(req.body.gradeLabel || '').trim();
    const countsTowardAverage =
      req.body.countsTowardAverage !== undefined
        ? Boolean(req.body.countsTowardAverage)
        : gradeType !== 'QUALITATIVE';

    if (!subjectId || !assessmentName || isNaN(score) || isNaN(maxScore) || maxScore <= 0 || score < 0 || score > maxScore) {
      return res.status(400).json({ error: 'Revisa los datos de la calificación y la nota máxima.' });
    }

    const [subj] = await db
      .select()
      .from(subjects)
      .where(and(eq(subjects.id, subjectId), eq(subjects.userId, userId)))
      .limit(1);

    if (!subj) return res.status(404).json({ error: 'Asignatura no encontrada.' });

    const [created] = schema.academicV3
      ? await db
          .insert(grades)
          .values({
            userId,
            subjectId,
            categoryId,
            examId,
            term,
            gradeType,
            gradeLabel,
            countsTowardAverage,
            assessmentName,
            score,
            maxScore,
            gradedAt,
            comment,
          })
          .returning()
      : await db
          .insert(grades)
          .values({ userId, subjectId, assessmentName, score, maxScore, gradedAt, comment })
          .returning({
            id: grades.id,
            userId: grades.userId,
            subjectId: grades.subjectId,
            assessmentName: grades.assessmentName,
            score: grades.score,
            maxScore: grades.maxScore,
            gradedAt: grades.gradedAt,
            comment: grades.comment,
            createdAt: grades.createdAt,
            updatedAt: grades.updatedAt,
          });

    let publication = null;
    if (
      schema.familyV1 &&
      req.body.publication &&
      typeof req.body.publication === 'object' &&
      req.body.publication.publicationType
    ) {
      publication = await upsertGradePublication(userId, created.id, {
        publicationType: req.body.publication.publicationType,
        scheduledAt: req.body.publication.scheduledAt,
        timezone: req.body.publication.timezone,
      });
    }

    const reward = await awardXpAndEvaluate(userId, {
      amount: 10,
      sourceType: 'GRADE',
      sourceId: created.id,
      description: `Nota registrada: ${created.assessmentName}`,
      missionActionType: 'RECORD_GRADE',
    });

    res.status(201).json({ grade: created, publication, reward });
  } catch (error) {
    console.error('POST /grades error:', error);
    res.status(500).json({ error: 'No se pudo registrar la calificación.' });
  }
});

router.patch('/grades/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const schema = await getSmartStudySchemaStatus();
    const [existing] = schema.academicV3
      ? await db
          .select()
          .from(grades)
          .where(and(eq(grades.id, req.params.id), eq(grades.userId, userId)))
          .limit(1)
      : await db
          .select({
            id: grades.id,
            userId: grades.userId,
            subjectId: grades.subjectId,
            assessmentName: grades.assessmentName,
            score: grades.score,
            maxScore: grades.maxScore,
            gradedAt: grades.gradedAt,
            comment: grades.comment,
          })
          .from(grades)
          .where(and(eq(grades.id, req.params.id), eq(grades.userId, userId)))
          .limit(1);

    if (!existing) return res.status(404).json({ error: 'Calificación no encontrada.' });

    const nextScore = req.body.score !== undefined ? Number(req.body.score) : existing.score;
    const nextMaxScore = req.body.maxScore !== undefined ? Number(req.body.maxScore) : existing.maxScore;
    if (
      Number.isNaN(nextScore) ||
      Number.isNaN(nextMaxScore) ||
      nextMaxScore <= 0 ||
      nextScore < 0 ||
      nextScore > nextMaxScore
    ) {
      return res.status(400).json({ error: 'La nota o nota máxima no son válidas.' });
    }

    const existingLabel =
      'gradeLabel' in existing && typeof existing.gradeLabel === 'string'
        ? existing.gradeLabel
        : '';
    const nextLabel =
      req.body.gradeLabel !== undefined
        ? String(req.body.gradeLabel).trim()
        : existingLabel;

    const updateValues = {
      ...(req.body.assessmentName !== undefined
        ? { assessmentName: String(req.body.assessmentName).trim() }
        : {}),
      score: nextScore,
      maxScore: nextMaxScore,
      ...(req.body.gradedAt !== undefined ? { gradedAt: new Date(req.body.gradedAt) } : {}),
      ...(req.body.comment !== undefined ? { comment: String(req.body.comment).trim() } : {}),
      ...(schema.academicV3 && req.body.categoryId !== undefined
        ? { categoryId: req.body.categoryId ? String(req.body.categoryId) : null }
        : {}),
      ...(schema.academicV3 &&
      req.body.term !== undefined &&
      [1, 2, 3].includes(Number(req.body.term))
        ? { term: Number(req.body.term) }
        : {}),
      ...(schema.academicV3 &&
      req.body.gradeType !== undefined &&
      ['NUMERIC', 'PASS_FAIL', 'QUALITATIVE'].includes(req.body.gradeType)
        ? { gradeType: String(req.body.gradeType) }
        : {}),
      ...(schema.academicV3 && req.body.gradeLabel !== undefined ? { gradeLabel: nextLabel } : {}),
      ...(schema.academicV3 && req.body.countsTowardAverage !== undefined
        ? { countsTowardAverage: Boolean(req.body.countsTowardAverage) }
        : {}),
      updatedAt: new Date(),
    };

    const [updated] = await db
      .update(grades)
      .set(updateValues)
      .where(and(eq(grades.id, req.params.id), eq(grades.userId, userId)))
      .returning();

    if (
      schema.academicV3 &&
      (nextScore !== existing.score ||
        nextMaxScore !== existing.maxScore ||
        nextLabel !== existingLabel)
    ) {
      await db.insert(gradeHistory).values({
        userId,
        gradeId: existing.id,
        previousScore: existing.score,
        previousMaxScore: existing.maxScore,
        previousLabel: existingLabel,
        newScore: nextScore,
        newMaxScore: nextMaxScore,
        newLabel: nextLabel,
        reason: String(req.body.reason || 'Edición manual de nota').trim().slice(0, 200),
      });
    }

    let publication = null;
    if (
      schema.familyV1 &&
      req.body.publication &&
      typeof req.body.publication === 'object' &&
      req.body.publication.publicationType
    ) {
      publication = await upsertGradePublication(userId, updated.id, {
        publicationType: req.body.publication.publicationType,
        scheduledAt: req.body.publication.scheduledAt,
        timezone: req.body.publication.timezone,
      });
    }

    res.json({ grade: updated, publication });
  } catch (error) {
    console.error('PATCH /grades/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la calificación.' });
  }
});

router.get('/grades/:id/history', async (req: AuthRequest, res) => {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.academicV3) return res.json({ history: [] });
    const rows = await db
      .select()
      .from(gradeHistory)
      .where(and(eq(gradeHistory.gradeId, req.params.id), eq(gradeHistory.userId, req.profile!.id)))
      .orderBy(desc(gradeHistory.changedAt));
    res.json({ history: rows });
  } catch (error) {
    console.error('GET /grades/:id/history error:', error);
    res.status(500).json({ error: 'No se pudo obtener el historial de cambios.' });
  }
});

router.delete('/grades/:id', async (req: AuthRequest, res) => {
  try {
    const [deleted] = await db
      .delete(grades)
      .where(and(eq(grades.id, req.params.id), eq(grades.userId, req.profile!.id)))
      .returning();
    if (!deleted) return res.status(404).json({ error: 'Calificación no encontrada.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /grades error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la calificación.' });
  }
});

// ==================== ANALYTICS ====================
router.get('/analytics', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [taskRows, subjectRows, gradeRows, noteRows, examRows] = await Promise.all([
      selectTasksSafe(userId),
      selectSubjectsSafe(userId),
      selectGradesSafe(userId),
      selectNotesSafe(userId),
      selectExamsSafe(userId),
    ]);

    const completedTasks = taskRows.filter((t) => t.status === 'COMPLETED').length;
    const inProgressTasks = taskRows.filter((t) => t.status === 'IN_PROGRESS').length;
    const pendingTasks = taskRows.filter((t) => t.status === 'PENDING').length;
    const totalTasks = taskRows.length;
    const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    const subjectProgress = subjectRows.map((subj) => {
      const sTasks = taskRows.filter((t) => t.subjectId === subj.id);
      const sCompleted = sTasks.filter((t) => t.status === 'COMPLETED').length;
      const sNotes = noteRows.filter((n) => n.subjectId === subj.id).length;
      const sGrades = gradeRows.filter(
        (g) => g.subjectId === subj.id && g.countsTowardAverage !== false
      );
      const avg =
        sGrades.length > 0
          ? Number(
              (
                sGrades.reduce((acc, g) => acc + (g.score / Math.max(0.01, g.maxScore)) * 10, 0) /
                sGrades.length
              ).toFixed(2)
            )
          : null;

      return {
        id: subj.id,
        name: subj.name,
        color: subj.color,
        totalTasks: sTasks.length,
        completedTasks: sCompleted,
        notesCount: sNotes,
        averageOnTen: avg,
      };
    });

    const gradeEvolution = gradeRows
      .filter((g) => g.countsTowardAverage !== false)
      .map((g) => ({
        id: g.id,
        label: g.assessmentName,
        date: g.gradedAt,
        scoreOnTen: Number(((g.score / Math.max(0.01, g.maxScore)) * 10).toFixed(2)),
      }));

    res.json({
      tasks: {
        total: totalTasks,
        completed: completedTasks,
        inProgress: inProgressTasks,
        pending: pendingTasks,
        completionRate,
      },
      notesCount: noteRows.length,
      examsCount: examRows.length,
      subjectProgress,
      gradeEvolution,
    });
  } catch (error) {
    console.error('GET /analytics error:', error);
    res.status(500).json({ error: 'No se pudieron calcular las estadísticas académicas.' });
  }
});

export default router;
