import crypto from 'crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import {
  notes,
  reminders,
  studyRoomMembers,
  studyRooms,
  subjects,
  tasks,
  voiceMessages,
} from '../../db/schema.ts';
import { getSafeAcademicContext } from '../ai/MyStudentAIEngine.ts';
import {
  MUTATING_VOICE_ACTIONS,
  type VoiceActionName,
  type VoiceContextInput,
  type VoiceToolProposal,
} from './types.ts';

export async function verifyStudyRoomVoiceAccess(params: {
  userId: string;
  roomId: string;
  roomSubMode?: 'PRIVATE' | 'SHARED';
  allowSharedGlobally: boolean;
}): Promise<{
  allowed: boolean;
  reason?: string;
  roomName?: string;
  subjectLabel?: string;
  role?: string;
  allowVoice?: boolean;
}> {
  if (!isDatabaseConfigured()) {
    return { allowed: false, reason: 'Base de datos no disponible para salas de estudio.' };
  }

  const [roomRows, memberRows] = await Promise.all([
    db
      .select({
        id: studyRooms.id,
        name: studyRooms.name,
        subjectLabel: studyRooms.subjectLabel,
        allowVoice: studyRooms.allowVoice,
        status: studyRooms.status,
      })
      .from(studyRooms)
      .where(eq(studyRooms.id, params.roomId))
      .limit(1),
    db
      .select({
        role: studyRoomMembers.role,
        status: studyRoomMembers.status,
        voiceMutedByMod: studyRoomMembers.voiceMutedByMod,
      })
      .from(studyRoomMembers)
      .where(
        and(
          eq(studyRoomMembers.roomId, params.roomId),
          eq(studyRoomMembers.userId, params.userId),
          eq(studyRoomMembers.status, 'ACTIVE')
        )
      )
      .limit(1),
  ]);

  const room = roomRows[0];
  const member = memberRows[0];

  if (!room || room.status === 'DISABLED') {
    return { allowed: false, reason: 'La sala de estudio no existe o no está activa.' };
  }
  if (!member) {
    return { allowed: false, reason: 'No perteneces a esta sala de estudio.' };
  }

  if (params.roomSubMode === 'SHARED') {
    if (!params.allowSharedGlobally) {
      return { allowed: false, reason: 'La administración desactivó la IA de voz compartida en salas.' };
    }
    if (!room.allowVoice) {
      return { allowed: false, reason: 'El audio está desactivado en esta sala.' };
    }
    const isHostOrMod = member.role === 'OWNER' || member.role === 'MODERATOR';
    if (!isHostOrMod) {
      return {
        allowed: false,
        reason: 'Solo el anfitrión o moderadores pueden iniciar la IA de voz compartida para toda la sala.',
      };
    }
  }

  return {
    allowed: true,
    roomName: room.name,
    subjectLabel: room.subjectLabel,
    role: member.role,
    allowVoice: room.allowVoice,
  };
}

export async function buildVoiceContextAndPrompt(params: {
  userId: string;
  context: VoiceContextInput;
  language?: string;
}): Promise<{
  systemInstruction: string;
  contextSummary: string;
  validatedSubjectId: string | null;
}> {
  const lang = (params.language || params.context.language || 'es').slice(0, 12);
  let validatedSubjectId: string | null = null;
  let academicSummary = '';
  let noteSnippet = '';
  let roomSnippet = '';

  if (isDatabaseConfigured()) {
    try {
      const snap = await getSafeAcademicContext(params.userId, params.context.subjectId || null);
      if (params.context.subjectId) {
        const ownedSubj = snap.subjects.find((s) => s.id === params.context.subjectId);
        if (ownedSubj) validatedSubjectId = ownedSubj.id;
      }

      const subjNames = snap.subjects.slice(0, 10).map((s) => s.name).join(', ') || 'Sin asignaturas aún';
      const pendingList = snap.pendingTasks
        .slice(0, 6)
        .map((t) => `- ${t.title} (${t.subjectName}${t.dueDate ? `, vence ${t.dueDate}` : ''})`)
        .join('\n');
      const examList = snap.upcomingExams
        .slice(0, 5)
        .map((e) => `- ${e.title} (${e.subjectName}, ${e.examDate})`)
        .join('\n');

      academicSummary = [
        `Nivel educativo: ${snap.educationLevel}${snap.course ? ` · ${snap.course}` : ''}`,
        `Asignaturas del alumno: ${subjNames}`,
        pendingList ? `Tareas pendientes:\n${pendingList}` : 'Sin tareas pendientes inmediatas.',
        examList ? `Próximos exámenes:\n${examList}` : 'Sin exámenes próximos registrados.',
      ].join('\n');
    } catch {
      academicSummary = 'Contexto académico básico del estudiante.';
    }

    if (params.context.noteId) {
      try {
        const [ownedNote] = await db
          .select({ id: notes.id, title: notes.title, content: notes.content })
          .from(notes)
          .where(and(eq(notes.id, params.context.noteId), eq(notes.userId, params.userId)))
          .limit(1);
        if (ownedNote) {
          noteSnippet = `Apunte abierto actualmente ("${ownedNote.title}"):\n${ownedNote.content.slice(0, 1200)}`;
        }
      } catch {
        // ignore
      }
    }

    if (params.context.roomId) {
      const roomAccess = await verifyStudyRoomVoiceAccess({
        userId: params.userId,
        roomId: params.context.roomId,
        roomSubMode: params.context.roomScope,
        allowSharedGlobally: true,
      });
      if (roomAccess.allowed) {
        roomSnippet = `Sala de estudio activa: "${roomAccess.roomName}" (${roomAccess.subjectLabel || 'Estudio'}). Modo: ${
          params.context.roomScope === 'SHARED' ? 'Asistente compartido de sala' : 'Tutor privado del alumno dentro de la sala'
        }.`;
      }
    }
  }

  const routeLabel = params.context.route
    ? `Sección activa en MyStudent: ${params.context.route}${params.context.subTab ? ` / ${params.context.subTab}` : ''}.`
    : 'Navegación general de MyStudent.';

  const practiceGuidance = params.context.practiceMode
    ? `Modo práctica de idioma ACTIVO (${params.context.learningLanguage || lang}): habla prioritariamente en ese idioma con ritmo claro, corrige errores brevemente con amabilidad y propón réplicas cortas para practicar pronunciación.`
    : `Idioma principal de respuesta: ${lang}. Adapta expresiones naturales al estudiante.`;

  const contextSummary = [routeLabel, roomSnippet, academicSummary, noteSnippet]
    .filter(Boolean)
    .join('\n\n');

  const systemInstruction = [
    'Eres MyStudent Voice, el tutor personal por voz en tiempo real integrado en la plataforma educativa MyStudent.',
    'REGLAS DE CONVERSACIÓN ORAL:',
    '1. Responde de forma natural, clara, cálida y concisa (idealmente 2 a 5 frases cortas salvo que el alumno pida una explicación paso a paso más profunda).',
    '2. No uses formato markdown pesado (ni asteriscos, ni tablas, ni bloques de código largos) cuando hables en voz alta; usa lenguaje natural y ejemplos claros.',
    '3. Si el estudiante te interrumpe o cambia de tema, detente y responde inmediatamente al nuevo hilo sin repetir lo anterior.',
    '4. NUNCA inventes notas, exámenes ni tareas que no figuren en el contexto verificado del alumno.',
    '5. Si el alumno pide crear una tarea, un recordatorio o un apunte en su agenda, explica claramente qué vas a crear y pide su confirmación explícita antes de guardarlo.',
    practiceGuidance,
    '',
    'CONTEXTO VERIFICADO DEL ESTUDIANTE:',
    contextSummary,
  ].join('\n');

  return {
    systemInstruction,
    contextSummary,
    validatedSubjectId,
  };
}

export function isMutatingVoiceAction(actionName: string): boolean {
  return MUTATING_VOICE_ACTIONS.has(actionName);
}

export async function resolveVoiceToolProposal(params: {
  userId: string;
  actionName: VoiceActionName;
  args: Record<string, unknown>;
}): Promise<{
  requiresConfirmation: boolean;
  proposal?: VoiceToolProposal;
  result?: unknown;
}> {
  if (isMutatingVoiceAction(params.actionName)) {
    const title = String(params.args.title || params.args.name || 'Nuevo elemento').trim().slice(0, 140);
    const summaryMap: Record<string, string> = {
      create_task: `Crear tarea "${title}"${params.args.dueDate ? ` para el ${String(params.args.dueDate).slice(0, 10)}` : ''}`,
      create_reminder: `Programar recordatorio "${title}"`,
      create_note: `Guardar apunte "${title}"`,
    };
    return {
      requiresConfirmation: true,
      proposal: {
        proposalId: crypto.randomUUID(),
        actionName: params.actionName,
        requiresConfirmation: true,
        summary: summaryMap[params.actionName] || `Confirmar acción: ${params.actionName}`,
        payload: {
          ...params.args,
          title,
        },
      },
    };
  }

  // Read-only actions (strictly scoped to userId)
  if (!isDatabaseConfigured()) {
    return { requiresConfirmation: false, result: { ok: true, items: [] } };
  }

  if (params.actionName === 'get_pending_tasks') {
    const rows = await db
      .select({
        id: tasks.id,
        title: tasks.title,
        dueDate: tasks.dueDate,
        priority: tasks.priority,
        status: tasks.status,
      })
      .from(tasks)
      .where(eq(tasks.userId, params.userId))
      .orderBy(desc(tasks.createdAt))
      .limit(10);
    return {
      requiresConfirmation: false,
      result: { tasks: rows.filter((r) => r.status !== 'COMPLETED') },
    };
  }

  if (params.actionName === 'get_upcoming_exams' || params.actionName === 'get_academic_summary') {
    const snap = await getSafeAcademicContext(
      params.userId,
      typeof params.args.subjectId === 'string' ? params.args.subjectId : null
    );
    return {
      requiresConfirmation: false,
      result:
        params.actionName === 'get_upcoming_exams'
          ? { upcomingExams: snap.upcomingExams }
          : snap,
    };
  }

  if (params.actionName === 'navigate_to_section') {
    const allowedRoutes = new Set([
      'dashboard',
      'study',
      'ai',
      'community',
      'calendar',
      'profile',
      'party',
      'games',
    ]);
    const route = String(params.args.route || 'dashboard');
    return {
      requiresConfirmation: false,
      result: {
        navigate: allowedRoutes.has(route) ? route : 'dashboard',
        subTab: typeof params.args.subTab === 'string' ? params.args.subTab : undefined,
      },
    };
  }

  return { requiresConfirmation: false, result: { ok: true } };
}

export async function executeConfirmedVoiceAction(params: {
  userId: string;
  sessionId?: string;
  messageId?: string;
  actionName: VoiceActionName;
  payload: Record<string, unknown>;
  confirmed: boolean;
}): Promise<{
  ok: boolean;
  actionName: VoiceActionName;
  createdId?: string;
  record?: Record<string, unknown>;
  message: string;
}> {
  if (isMutatingVoiceAction(params.actionName) && params.confirmed !== true) {
    const err = new Error(
      'Esta acción modifica tu agenda o apuntes y requiere confirmación explícita del estudiante.'
    ) as Error & { code?: string; statusCode?: number };
    err.code = 'CONFIRMATION_REQUIRED';
    err.statusCode = 400;
    throw err;
  }

  if (!isMutatingVoiceAction(params.actionName)) {
    const resolved = await resolveVoiceToolProposal({
      userId: params.userId,
      actionName: params.actionName,
      args: params.payload,
    });
    return {
      ok: true,
      actionName: params.actionName,
      record: (resolved.result as Record<string, unknown>) || {},
      message: 'Consulta ejecutada correctamente.',
    };
  }

  if (!isDatabaseConfigured()) {
    const err = new Error('Base de datos no disponible para guardar esta acción.') as Error & {
      code?: string;
      statusCode?: number;
    };
    err.code = 'DATABASE_UNAVAILABLE';
    err.statusCode = 503;
    throw err;
  }

  let validSubjectId: string | null = null;
  if (typeof params.payload.subjectId === 'string' && params.payload.subjectId.trim()) {
    const [subj] = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(and(eq(subjects.id, params.payload.subjectId.trim()), eq(subjects.userId, params.userId)))
      .limit(1);
    if (subj) validSubjectId = subj.id;
  }

  const title = String(params.payload.title || '').trim().slice(0, 140);
  if (!title) {
    const err = new Error('El título es obligatorio.') as Error & { code?: string; statusCode?: number };
    err.code = 'INVALID_PAYLOAD';
    err.statusCode = 400;
    throw err;
  }

  let createdId = '';
  let createdRecord: Record<string, unknown> = {};

  if (params.actionName === 'create_task') {
    const dueRaw = typeof params.payload.dueDate === 'string' ? params.payload.dueDate.trim() : '';
    const dueDate = dueRaw && !Number.isNaN(Date.parse(dueRaw)) ? new Date(dueRaw) : null;
    const priority = ['LOW', 'MEDIUM', 'HIGH'].includes(String(params.payload.priority).toUpperCase())
      ? String(params.payload.priority).toUpperCase()
      : 'MEDIUM';
    const [row] = await db
      .insert(tasks)
      .values({
        userId: params.userId,
        subjectId: validSubjectId,
        title,
        description: String(params.payload.description || 'Creada desde MyStudent Voice').slice(0, 600),
        dueDate,
        priority,
        status: 'PENDING',
      })
      .returning();
    createdId = row.id;
    createdRecord = { id: row.id, title: row.title, dueDate: row.dueDate, priority: row.priority };
  } else if (params.actionName === 'create_reminder') {
    const triggerRaw =
      typeof params.payload.remindAt === 'string' ? params.payload.remindAt.trim() : '';
    const nextTriggerAt =
      triggerRaw && !Number.isNaN(Date.parse(triggerRaw))
        ? new Date(triggerRaw)
        : new Date(Date.now() + 60 * 60_000);
    const [row] = await db
      .insert(reminders)
      .values({
        userId: params.userId,
        subjectId: validSubjectId,
        reminderType: 'STUDY',
        title,
        message: String(params.payload.message || 'Recordatorio por voz de MyStudent').slice(0, 400),
        targetAt: nextTriggerAt,
        frequency: 'ONCE',
        nextTriggerAt,
        isActive: true,
      })
      .returning();
    createdId = row.id;
    createdRecord = { id: row.id, title: row.title, nextTriggerAt: row.nextTriggerAt };
  } else if (params.actionName === 'create_note') {
    const [row] = await db
      .insert(notes)
      .values({
        userId: params.userId,
        subjectId: validSubjectId,
        title,
        category: String(params.payload.category || 'Resumen voz').slice(0, 40),
        content: String(params.payload.content || params.payload.summary || title).slice(0, 12000),
      })
      .returning();
    createdId = row.id;
    createdRecord = { id: row.id, title: row.title, category: row.category };
  }

  if (params.messageId) {
    try {
      await db
        .update(voiceMessages)
        .set({ actionStatus: 'EXECUTED' })
        .where(and(eq(voiceMessages.id, params.messageId), eq(voiceMessages.userId, params.userId)));
    } catch {
      // ignore if schema pending
    }
  }

  return {
    ok: true,
    actionName: params.actionName,
    createdId,
    record: createdRecord,
    message: `Acción "${title}" guardada correctamente.`,
  };
}
