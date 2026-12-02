import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiAssessments,
  aiConversations,
  aiGeneratedMaterials,
  aiMessages,
  aiStudyPlans,
  classScheduleEntries,
  exams,
  notes,
  profiles,
  subjects,
  tasks,
} from '../../db/schema.ts';
import {
  finalizeReservation,
  reserveCreditsForOperation,
} from './AICreditService.ts';
import { resolveOwnedDocuments } from './AIFileProcessor.ts';
import { resolveModelForOperation } from './AIModelRouter.ts';
import { recordUsageAndEvaluateBudget } from './AIUsageService.ts';
import { getUserEntitlements } from '../billing/PlanEntitlementService.ts';
import { getSmartStudySchemaStatus } from '../smartStudySchema.ts';
import type {
  AcademicContextSnapshot,
  AIChatHistoryItem,
  AIOperationKey,
  AIStructuredPayload,
  ResolvedDocumentInput,
  UnifiedAIIntent,
  WhiteboardBlock,
  WhiteboardDiscipline,
  WhiteboardLesson,
} from './types.ts';

export function parseJsonSafe<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

export async function getSafeAcademicContext(
  userId: string,
  subjectId?: string | null
): Promise<AcademicContextSnapshot> {
  const [profRows, subjRows, taskRows, examRows, schedRows] = await Promise.all([
    db
      .select({
        educationLevel: profiles.educationLevel,
        course: profiles.course,
      })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1),
    db
      .select({ id: subjects.id, name: subjects.name, teacher: subjects.teacher })
      .from(subjects)
      .where(eq(subjects.userId, userId))
      .orderBy(subjects.name),
    db
      .select({
        id: tasks.id,
        title: tasks.title,
        dueDate: tasks.dueDate,
        priority: tasks.priority,
        subjectId: tasks.subjectId,
      })
      .from(tasks)
      .where(and(eq(tasks.userId, userId), ne(tasks.status, 'COMPLETED')))
      .orderBy(asc(tasks.dueDate))
      .limit(20),
    db
      .select({
        id: exams.id,
        title: exams.title,
        examDate: exams.examDate,
        syllabus: exams.syllabus,
        subjectId: exams.subjectId,
      })
      .from(exams)
      .where(eq(exams.userId, userId))
      .orderBy(asc(exams.examDate))
      .limit(15),
    db
      .select({
        dayOfWeek: classScheduleEntries.dayOfWeek,
        startTime: classScheduleEntries.startTime,
        endTime: classScheduleEntries.endTime,
        subjectName: classScheduleEntries.subjectName,
      })
      .from(classScheduleEntries)
      .where(eq(classScheduleEntries.userId, userId)),
  ]);

  const subjMap = new Map(subjRows.map((s) => [s.id, s.name]));
  const profileInfo = profRows[0] || { educationLevel: 'ESO', course: '' };

  const filterSubj = <T extends { subjectId: string | null }>(rows: T[]) =>
    subjectId ? rows.filter((r) => r.subjectId === subjectId) : rows;

  const nowMs = Date.now() - 86400_000;
  const upcomingExams = filterSubj(examRows)
    .filter((e) => new Date(e.examDate).getTime() >= nowMs)
    .slice(0, 10)
    .map((e) => ({
      id: e.id,
      title: e.title,
      examDate: new Date(e.examDate).toISOString().slice(0, 10),
      syllabus: e.syllabus || '',
      subjectName: e.subjectId ? subjMap.get(e.subjectId) || 'General' : 'General',
    }));

  const pendingTasks = filterSubj(taskRows)
    .slice(0, 12)
    .map((t) => ({
      id: t.id,
      title: t.title,
      dueDate: t.dueDate ? new Date(t.dueDate).toISOString().slice(0, 10) : null,
      priority: t.priority,
      subjectName: t.subjectId ? subjMap.get(t.subjectId) || 'General' : 'General',
    }));

  return {
    educationLevel: profileInfo.educationLevel || 'ESO',
    course: profileInfo.course || '',
    subjects: subjRows,
    pendingTasks,
    upcomingExams,
    weeklySchedule: schedRows,
  };
}

async function resolveSelectedNotesText(userId: string, noteIds?: string[]): Promise<string> {
  if (!noteIds || noteIds.length === 0) return '';
  const uniqueIds = Array.from(new Set(noteIds.filter(Boolean))).slice(0, 6);
  const rows = await db
    .select({ id: notes.id, title: notes.title, category: notes.category, content: notes.content })
    .from(notes)
    .where(and(eq(notes.userId, userId), inArray(notes.id, uniqueIds)));

  if (rows.length === 0) return '';
  return rows
    .map((n) => `### Apunte: ${n.title} (${n.category})\n${n.content}`)
    .join('\n\n')
    .slice(0, 40000);
}

/**
 * Automatically gathers the student's own subject notes and "Diario de Aprendizaje" logs
 * so Tutor IA, Tests, Resúmenes, Flashcards, Planes de Estudio and Pizarra IA reuse what they learned in class.
 */
async function getOwnedSubjectNotesContext(
  userId: string,
  subjectId?: string | null,
  topicHint?: string
): Promise<string> {
  if (!subjectId && !topicHint?.trim()) return '';
  const schema = await getSmartStudySchemaStatus();
  const baseRows = schema.notesExtended
    ? await db
        .select({
          id: notes.id,
          title: notes.title,
          category: notes.category,
          content: notes.content,
          topicTags: notes.topicTags,
          learnedDate: notes.learnedDate,
          updatedAt: notes.updatedAt,
        })
        .from(notes)
        .where(
          subjectId
            ? and(eq(notes.userId, userId), eq(notes.subjectId, subjectId))
            : and(eq(notes.userId, userId), eq(notes.category, 'Diario de Aprendizaje'))
        )
        .orderBy(desc(notes.updatedAt))
        .limit(14)
    : await db
        .select({
          id: notes.id,
          title: notes.title,
          category: notes.category,
          content: notes.content,
          updatedAt: notes.updatedAt,
        })
        .from(notes)
        .where(
          subjectId
            ? and(eq(notes.userId, userId), eq(notes.subjectId, subjectId))
            : and(eq(notes.userId, userId), eq(notes.category, 'Diario de Aprendizaje'))
        )
        .orderBy(desc(notes.updatedAt))
        .limit(14);

  if (baseRows.length === 0) return '';

  const tokens = (topicHint || '')
    .toLowerCase()
    .split(/[^a-z0-9áéíóúñü]+/i)
    .filter((w) => w.length >= 3)
    .slice(0, 8);

  const scored = baseRows
    .map((n) => {
      const ext = n as { topicTags?: string[]; learnedDate?: string | null };
      const haystack = `${n.title} ${n.content} ${(ext.topicTags || []).join(' ')}`.toLowerCase();
      let score = n.category === 'Diario de Aprendizaje' ? 2 : 1;
      for (const t of tokens) {
        if (haystack.includes(t)) score += 3;
      }
      return { row: n, ext, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  return scored
    .map(({ row, ext }) => {
      const tagsStr = ext.topicTags && ext.topicTags.length > 0 ? ` · Temas: ${ext.topicTags.join(', ')}` : '';
      const dateStr = ext.learnedDate ? ` (${ext.learnedDate})` : '';
      return `- [${row.category}${dateStr}] ${row.title}${tagsStr}\n${row.content.slice(0, 1200)}`;
    })
    .join('\n\n')
    .slice(0, 14000);
}

export function buildAcademicSystemHeader(ctx: AcademicContextSnapshot, subjectName?: string): string {
  const subjList = ctx.subjects.map((s) => s.name).join(', ') || 'Sin asignaturas configuradas';
  return [
    'Eres MyStudent AI, el tutor académico integrado dentro de la plataforma educativa MyStudent.',
    'Reglas pedagógicas y de seguridad obligatorias:',
    '- Responde siempre en español claro, estructurado, preciso y adaptado al nivel educativo del estudiante (salvo que practique otro idioma).',
    `- Nivel educativo del estudiante: ${ctx.educationLevel}${ctx.course ? ` · ${ctx.course}` : ''}.`,
    `- Asignaturas del estudiante: ${subjList}.`,
    subjectName ? `- Asignatura enfocada en esta consulta: ${subjectName}.` : '',
    '- Nunca inventes citas, artículos legales ni fórmulas falsas; si un enunciado es ambiguo o falta un dato del documento, indícalo claramente.',
    '- No hagas los trabajos por el estudiante para copiar sin aprender: enseña el razonamiento paso a paso.',
    '- Cuando el estudiante pida resolver un ejercicio o problema, estructura la explicación en 6 pasos claros cuando aplique: 1) Qué pide el problema, 2) Concepto o regla necesaria, 3) Datos conocidos, 4) Resolución paso a paso, 5) Resultado final claro, 6) Comprobación o truco para evitar errores.',
  ]
    .filter(Boolean)
    .join('\n');
}

const VALID_UNIFIED_INTENTS = new Set<UnifiedAIIntent>([
  'TUTOR',
  'WHITEBOARD',
  'SUMMARY',
  'FLASHCARDS',
  'TEST_EXAM_PREP',
  'STUDY_PLAN',
]);

export function detectUserAIIntent(
  message: string,
  opts?: {
    requestedIntent?: string | null;
    mode?: string;
    hasImages?: boolean;
    hasDocuments?: boolean;
  }
): UnifiedAIIntent {
  const req = String(opts?.requestedIntent || '').toUpperCase() as UnifiedAIIntent;
  if (VALID_UNIFIED_INTENTS.has(req)) {
    return req;
  }

  const text = message.trim();

  if (/\b(flashcards?|tarjetas?\s+de\s+(estudio|repaso|memoria)|mazos?\s+de\s+tarjetas)\b/i.test(text)) {
    return 'FLASHCARDS';
  }
  if (
    /\b((haz(me)?|crea(r|me)?|genera(r|me)?|prepara(r|me)?|dame|quiero)\s+(un|el|este)?\s*(test|cuestionario|quiz|examen|simulacro|diagn[oó]stico|autoevaluaci[oó]n)|simulacro(\s+de\s+examen)?|preguntas\s+(tipo\s+test|de\s+examen)|diagn[oó]stico(\s+de\s+nivel)?|eval[uú]a\s+mi\s+nivel)\b/i.test(
      text
    )
  ) {
    return 'TEST_EXAM_PREP';
  }
  if (
    /\b(plan\s+de\s+estudio|planifica(r|me)?\s+(el|mi)\s+(estudio|repaso|semana)|calendario\s+de\s+(repaso|estudio)|organiza(r|me)?\s+(mi|mis)\s+(plan|d[ií]as|sesiones)(\s+de\s+estudio)?)\b/i.test(
      text
    )
  ) {
    return 'STUDY_PLAN';
  }
  if (
    /\b(res[uú]me(me|lo)?|(haz(me)?|crea(r|me)?|genera(r|me)?|dame|quiero)\s+un\s+(resumen|esquema)|resumen\s+(breve|completo|de|del|sobre)|sintetiza(r|me)?|esquema\s+(del\s+tema|de\s+estudio)|definiciones\s+del\s+tema|palabras\s+clave\s+del\s+tema)\b/i.test(
      text
    )
  ) {
    return 'SUMMARY';
  }

  if (
    opts?.mode === 'EXPLAIN' ||
    opts?.mode === 'HOMEWORK' ||
    opts?.hasImages ||
    /\b(pizarra|paso\s+a\s+paso|resuelve(\s+este|\s+el|\s+esto)?|ecuaci[oó]n|ecuaciones|integral(es)?|derivada(s)?|gr[aá]fico|par[aá]bola|representa\s+gr[aá]ficamente|f[oó]rmula|teorema|ejercicio|problema|explica(r|me)?\s+(visualmente|con\s+gr[aá]fico|en\s+pizarra)|diagrama|corr[ií]ge(me)?|revisa\s+mi\s+(ejercicio|tarea)|ayuda\s+con\s+(este\s+ejercicio|deberes))\b/i.test(
      text
    )
  ) {
    return 'WHITEBOARD';
  }

  return 'TUTOR';
}

function inferSummaryModeFromPrompt(text: string) {
  if (/\b(esquema|outline|jer[aá]rquico)\b/i.test(text)) return 'OUTLINE' as const;
  if (/\b(f[oó]rmulas?|teoremas?)\b/i.test(text)) return 'FORMULAS' as const;
  if (/\b(definiciones?|glosario)\b/i.test(text)) return 'DEFINITIONS' as const;
  if (/\b(fechas?|cronolog[ií]a|hitos?)\b/i.test(text)) return 'DATES' as const;
  if (/\b(palabras\s+clave|keywords?)\b/i.test(text)) return 'KEYWORDS' as const;
  if (/\b(conceptos\s+clave)\b/i.test(text)) return 'CONCEPTS' as const;
  if (/\b(breve|corto|ejecutivo|r[aá]pido)\b/i.test(text)) return 'BRIEF' as const;
  if (/\b(secciones|ep[ií]grafes)\b/i.test(text)) return 'SECTIONS' as const;
  return 'COMPLETE' as const;
}

export async function streamTutorChat(params: {
  userId: string;
  conversationId?: string;
  subjectId?: string | null;
  message: string;
  mode?: 'TUTOR' | 'EXPLAIN' | 'HOMEWORK';
  requestedIntent?: UnifiedAIIntent | string | null;
  documentIds?: string[];
  noteIds?: string[];
  signal: AbortSignal;
  onMeta: (meta: {
    conversationId: string;
    userMessageId: string;
    modelUsed: string;
    creditsCharged: number;
    creditsRemaining: number;
    intent?: UnifiedAIIntent;
  }) => void;
  onIntent?: (info: { intent: UnifiedAIIntent }) => void;
  onDelta: (delta: string) => void;
  onWhiteboardMeta?: (meta: Omit<WhiteboardLesson, 'blocks'>) => void;
  onWhiteboardBlock?: (block: WhiteboardBlock) => void;
  onWhiteboardDone?: (payload: { lesson: WhiteboardLesson; materialId?: string }) => void;
  onStructuredPayload?: (payload: AIStructuredPayload) => void;
}): Promise<{
  conversationId: string;
  assistantMessageId: string;
  intent: UnifiedAIIntent;
  modelUsed: string;
  creditsCharged: number;
  inputTokens: number;
  outputTokens: number;
  aborted: boolean;
}> {
  const promptText = params.message.trim();
  if (!promptText && (!params.documentIds || params.documentIds.length === 0)) {
    throw new Error('Escribe un mensaje o adjunta un archivo antes de enviar.');
  }

  const effectivePrompt = promptText || 'Analiza y explica el documento o imagen adjunta.';

  const [ctx, docs, notesText, autoSubjectContext, schemaStatus] = await Promise.all([
    getSafeAcademicContext(params.userId, params.subjectId),
    resolveOwnedDocuments(params.userId, params.documentIds || []),
    resolveSelectedNotesText(params.userId, params.noteIds),
    getOwnedSubjectNotesContext(params.userId, params.subjectId, effectivePrompt),
    getSmartStudySchemaStatus(),
  ]);

  const hasImages = docs.some((d) => d.mimeType.startsWith('image/'));
  const intent = detectUserAIIntent(effectivePrompt, {
    requestedIntent: params.requestedIntent,
    mode: params.mode,
    hasImages,
    hasDocuments: docs.length > 0,
  });

  // Verify or create conversation
  let convId = params.conversationId;
  if (convId) {
    const [existingConv] = await db
      .select()
      .from(aiConversations)
      .where(and(eq(aiConversations.id, convId), eq(aiConversations.userId, params.userId)))
      .limit(1);
    if (!existingConv) {
      throw new Error('Conversación no encontrada.');
    }
  } else {
    const autoTitle =
      effectivePrompt.replace(/\s+/g, ' ').slice(0, 56) +
      (effectivePrompt.length > 56 ? '...' : '');
    const [createdConv] = await db
      .insert(aiConversations)
      .values({
        userId: params.userId,
        subjectId: params.subjectId || null,
        title: autoTitle || 'Nueva conversación',
        mode: intent === 'WHITEBOARD' ? 'HOMEWORK' : 'TUTOR',
        educationLevel: ctx.educationLevel,
        course: ctx.course,
      })
      .returning();
    convId = createdConv.id;
  }

  const operationKey: AIOperationKey =
    intent === 'WHITEBOARD'
      ? 'explain'
      : intent === 'SUMMARY'
      ? 'summarize_short'
      : intent === 'FLASHCARDS'
      ? 'flashcards'
      : intent === 'TEST_EXAM_PREP'
      ? 'test'
      : intent === 'STUDY_PLAN'
      ? 'study_plan'
      : params.mode === 'EXPLAIN'
      ? 'explain'
      : params.mode === 'HOMEWORK'
      ? 'homework'
      : 'chat';

  const insertUserValues: Record<string, unknown> = {
    conversationId: convId,
    userId: params.userId,
    role: 'user',
    content: effectivePrompt,
    attachmentIds: docs.map((d) => d.id),
    attachmentNames: docs.map((d) => d.fileName),
    operationKey,
  };
  if (schemaStatus.aiMessagesExtended) {
    insertUserValues.intent = intent;
  }

  const [userMsg] = await db
    .insert(aiMessages)
    .values(insertUserValues as typeof aiMessages.$inferInsert)
    .returning();

  const persistAssistantMessage = async (args: {
    content: string;
    modelUsed: string;
    creditsCharged: number;
    inputTokens: number;
    outputTokens: number;
    status: 'COMPLETED' | 'STOPPED' | 'ERROR';
    errorMessage?: string;
    structuredPayload?: AIStructuredPayload;
  }) => {
    const values: Record<string, unknown> = {
      conversationId: convId,
      userId: params.userId,
      role: 'assistant',
      content: args.content,
      modelUsed: args.modelUsed,
      operationKey,
      creditsCharged: args.creditsCharged,
      inputTokens: args.inputTokens,
      outputTokens: args.outputTokens,
      status: args.status,
      errorMessage: args.errorMessage || '',
    };
    if (schemaStatus.aiMessagesExtended) {
      values.intent = intent;
      values.structuredPayload = args.structuredPayload || {};
    }

    const [assistantMsg] = await db
      .insert(aiMessages)
      .values(values as typeof aiMessages.$inferInsert)
      .returning();

    await db
      .update(aiConversations)
      .set({
        lastMessageAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(aiConversations.id, convId));

    return assistantMsg;
  };

  // Delegate multimodal study intents (SUMMARY, FLASHCARDS, TEST_EXAM_PREP, STUDY_PLAN)
  if (
    intent === 'SUMMARY' ||
    intent === 'FLASHCARDS' ||
    intent === 'TEST_EXAM_PREP' ||
    intent === 'STUDY_PLAN'
  ) {
    const entitlements = await getUserEntitlements(params.userId);
    const routedPreview = await resolveModelForOperation({
      operationKey,
      documents: docs,
      allowedModelTiers: entitlements.features.allowedModelTiers,
    });

    params.onMeta({
      conversationId: convId,
      userMessageId: userMsg.id,
      modelUsed: routedPreview.model.modelKey,
      creditsCharged: routedPreview.operation.creditCost,
      creditsRemaining: 0,
      intent,
    });
    params.onIntent?.({ intent });

    let replyText = '';
    let modelUsed = routedPreview.model.modelKey;
    let creditsCharged = 0;
    let structuredPayload: AIStructuredPayload | undefined;

    try {
      if (intent === 'SUMMARY') {
        const res = await generateSummary({
          userId: params.userId,
          subjectId: params.subjectId || null,
          documentIds: docs.map((d) => d.id),
          noteIds: params.noteIds,
          sourceText: effectivePrompt,
          summaryMode: inferSummaryModeFromPrompt(effectivePrompt),
        });
        modelUsed = res.modelUsed;
        creditsCharged = res.creditsCharged;
        structuredPayload = {
          kind: 'SUMMARY',
          material: res.material as unknown as Record<string, unknown>,
        };
        replyText = `He preparado el resumen **${res.material.title}** con los puntos clave. Puedes guardarlo directamente en Mis apuntes desde la tarjeta inferior.`;
      } else if (intent === 'FLASHCARDS') {
        const countMatch = effectivePrompt.match(/\b(\d{1,2})\b/);
        const requestedCount = countMatch ? Math.min(20, Math.max(4, Number(countMatch[1]))) : 8;
        const res = await generateFlashcards({
          userId: params.userId,
          subjectId: params.subjectId || null,
          documentIds: docs.map((d) => d.id),
          noteIds: params.noteIds,
          topicOrText: effectivePrompt,
          count: requestedCount,
        });
        modelUsed = res.modelUsed;
        creditsCharged = res.creditsCharged;
        structuredPayload = {
          kind: 'FLASHCARDS',
          material: res.material as unknown as Record<string, unknown>,
        };
        const cardsCount = Array.isArray((res.material.payload as { cards?: unknown[] })?.cards)
          ? (res.material.payload as { cards: unknown[] }).cards.length
          : requestedCount;
        replyText = `He creado el mazo **${res.material.title}** con ${cardsCount} tarjetas interactivas de repaso activo.`;
      } else if (intent === 'TEST_EXAM_PREP') {
        const isDiagnostic = /\b(diagn[oó]stico|nivel)\b/i.test(effectivePrompt);
        const countMatch = effectivePrompt.match(/\b(5|10|15|20)\b/);
        const qCount = (countMatch ? Number(countMatch[1]) : 5) as 5 | 10 | 15 | 20;
        const res = await generateAssessment({
          userId: params.userId,
          kind: isDiagnostic ? 'DIAGNOSTIC' : 'TEST',
          subjectId: params.subjectId || null,
          documentIds: docs.map((d) => d.id),
          noteIds: params.noteIds,
          topic: effectivePrompt,
          questionCount: qCount,
          difficulty: /\b(dif[ií]cil|avanzad|duro)\b/i.test(effectivePrompt)
            ? 'HARD'
            : /\b(f[aá]cil|b[aá]sic)\b/i.test(effectivePrompt)
            ? 'EASY'
            : 'MEDIUM',
          practiceWithSolutions: /\b(con soluciones|pr[aá]ctica)\b/i.test(effectivePrompt),
        });
        modelUsed = res.modelUsed;
        creditsCharged = res.creditsCharged;
        structuredPayload = {
          kind: 'ASSESSMENT',
          assessment: res.assessment as unknown as Record<string, unknown>,
        };
        replyText = `He generado tu ${
          isDiagnostic ? 'diagnóstico de nivel' : 'test interactivo'
        } **${res.assessment.title}** (${res.assessment.questionsJson.length} preguntas). Puedes responderlo y corregirlo aquí mismo.`;
      } else {
        const horizon = /\b(hoy|diario|d[ií]a)\b/i.test(effectivePrompt)
          ? 'DAILY'
          : /\b(examen|prueba|selectividad|evau)\b/i.test(effectivePrompt)
          ? 'EXAM_PREP'
          : 'WEEKLY';
        const res = await generateStudyPlan({
          userId: params.userId,
          subjectId: params.subjectId || null,
          horizon,
          hoursPerDay: 2,
          goal: effectivePrompt,
        });
        modelUsed = res.modelUsed;
        creditsCharged = res.creditsCharged;
        structuredPayload = {
          kind: 'STUDY_PLAN',
          plan: res.plan as unknown as Record<string, unknown>,
        };
        replyText = `He organizado tu plan de estudio **${res.plan.title}** adaptado a tu horario, entregas y exámenes. Puedes marcar sesiones o sincronizarlas con tu calendario.`;
      }

      if (structuredPayload) {
        params.onStructuredPayload?.(structuredPayload);
      }
      params.onDelta(replyText);

      const assistantMsg = await persistAssistantMessage({
        content: replyText,
        modelUsed,
        creditsCharged,
        inputTokens: 0,
        outputTokens: 0,
        status: 'COMPLETED',
        structuredPayload,
      });

      return {
        conversationId: convId,
        assistantMessageId: assistantMsg.id,
        intent,
        modelUsed,
        creditsCharged,
        inputTokens: 0,
        outputTokens: 0,
        aborted: false,
      };
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'No se pudo generar el material.';
      await persistAssistantMessage({
        content: '',
        modelUsed,
        creditsCharged: 0,
        inputTokens: 0,
        outputTokens: 0,
        status: 'ERROR',
        errorMessage: errorMsg,
      });
      throw err;
    }
  }

  // Conversational TUTOR or streaming WHITEBOARD
  const entitlements = await getUserEntitlements(params.userId);
  const routed = await resolveModelForOperation({
    operationKey,
    documents: docs,
    allowedModelTiers: entitlements.features.allowedModelTiers,
  });

  const reservation = await reserveCreditsForOperation(params.userId, operationKey);
  const startedAt = Date.now();
  let fullReply = '';
  let inputTokens = 0;
  let outputTokens = 0;
  let aborted = false;

  // Fetch recent history prior to appending new user message
  const previousRows = await db
    .select({ role: aiMessages.role, content: aiMessages.content, status: aiMessages.status })
    .from(aiMessages)
    .where(eq(aiMessages.conversationId, convId))
    .orderBy(desc(aiMessages.createdAt))
    .limit(12);

  const history: AIChatHistoryItem[] = previousRows
    .reverse()
    .filter((m) => m.status === 'COMPLETED' && m.content.trim().length > 0)
    .map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    }));

  params.onMeta({
    conversationId: convId,
    userMessageId: userMsg.id,
    modelUsed: routed.model.modelKey,
    creditsCharged: reservation.creditCost,
    creditsRemaining: reservation.creditsAfterDebit,
    intent,
  });
  params.onIntent?.({ intent });

  const activeSubject = params.subjectId
    ? ctx.subjects.find((s) => s.id === params.subjectId)?.name
    : undefined;

  const extraContextParts: string[] = [];
  if (notesText) {
    extraContextParts.push(`Apuntes seleccionados por el estudiante:\n${notesText}`);
  } else if (autoSubjectContext) {
    extraContextParts.push(
      `Diario de clase y apuntes recientes del estudiante en esta asignatura:\n${autoSubjectContext}`
    );
  }
  if (ctx.upcomingExams.length > 0) {
    extraContextParts.push(
      `Próximos exámenes relevantes:\n${ctx.upcomingExams
        .slice(0, 4)
        .map((e) => `- ${e.subjectName}: ${e.title} (${e.examDate})`)
        .join('\n')}`
    );
  }

  let streamStatus: 'SUCCESS' | 'ERROR' | 'ABORTED' = 'SUCCESS';
  let errorCode = '';
  let errorMsg = '';

  // Whiteboard streaming state
  let ndjsonBuffer = '';
  let rawStreamText = '';
  let wbMetaEmitted = false;
  let wbMeta: Omit<WhiteboardLesson, 'blocks'> = {
    title: effectivePrompt.slice(0, 80) || 'Explicación en Pizarra IA',
    subjectHint: activeSubject || 'General',
    discipline: 'GENERAL',
    summary: '',
    needsRetake: false,
    retakeReason: '',
  };
  const streamedBlocks: WhiteboardBlock[] = [];
  const blockStepCounter = { current: 1 };

  const processNdjsonLine = (rawLine: string) => {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('```')) return;
    try {
      const obj = JSON.parse(trimmed.replace(/,\s*$/, '')) as Record<string, unknown>;
      const kind = String(obj.kind || '').toLowerCase();
      if (kind === 'meta') {
        const discRaw = String(obj.discipline || 'GENERAL').toUpperCase() as WhiteboardDiscipline;
        wbMeta = {
          title: String(obj.title || wbMeta.title).slice(0, 140),
          subjectHint: String(obj.subjectHint || wbMeta.subjectHint).slice(0, 80),
          discipline: VALID_DISCIPLINES.has(discRaw) ? discRaw : 'GENERAL',
          summary: String(obj.summary || '').trim(),
          needsRetake: Boolean(obj.needsRetake),
          retakeReason: obj.retakeReason ? String(obj.retakeReason).trim() : '',
        };
        wbMetaEmitted = true;
        params.onWhiteboardMeta?.(wbMeta);
      } else if (kind === 'block' || (typeof obj.type === 'string' && !kind)) {
        const rawBlock = kind === 'block' ? obj.block : obj;
        const normalized = validateAndNormalizeSingleBlock(
          rawBlock,
          streamedBlocks.length,
          blockStepCounter
        );
        if (normalized) {
          if (!wbMetaEmitted) {
            wbMetaEmitted = true;
            params.onWhiteboardMeta?.(wbMeta);
          }
          streamedBlocks.push(normalized);
          params.onWhiteboardBlock?.(normalized);
        }
      } else if (kind === 'summary' && typeof obj.text === 'string' && obj.text.trim()) {
        const textChunk = String(obj.text);
        fullReply += (fullReply ? '\n' : '') + textChunk;
        params.onDelta(textChunk);
      }
    } catch {
      // Incomplete or non-JSON line handled in finalization fallback
    }
  };

  let savedWhiteboardMaterialId: string | undefined;
  let finalStructuredPayload: AIStructuredPayload | undefined;

  try {
    if (intent === 'WHITEBOARD') {
      const wbSystemInstruction = [
        buildAcademicSystemHeader(ctx, activeSubject),
        'Modo Pizarra Interactiva en streaming (NDJSON).',
        'DEBES responder ÚNICAMENTE líneas JSON válidas (formato NDJSON, UNA línea JSON completa por línea, SIN bloques ```json ni texto fuera de las líneas JSON).',
        'Orden obligatorio de líneas:',
        '1) Primera línea: {"kind":"meta","title":"Título claro","subjectHint":"Asignatura","discipline":"MATH|SCIENCE|HUMANITIES|LANGUAGE|PROGRAMMING|GENERAL","summary":"Resumen breve de 1 frase","needsRetake":false,"retakeReason":""}',
        '2) Entre 4 y 9 líneas de bloques progresivos: {"kind":"block","block":{...}} con tipos permitidos:',
        '   - {"id":"b1","type":"text","title":"Planteamiento","content":"Texto claro con $fórmula$ inline si aplica"}',
        '   - {"id":"b2","type":"formula","title":"Fórmula clave","latex":"x = \\\\frac{-b \\\\pm \\\\sqrt{b^2-4ac}}{2a}","displayMode":true,"caption":"Significado"}',
        '   - {"id":"b3","type":"step","stepNumber":1,"title":"Paso 1","explanation":"Explicación","latex":"...","tip":"Consejo opcional"}',
        '   - {"id":"b4","type":"operation","title":"Cálculo","steps":[{"label":"Simplificar","latex":"..."}],"resultLatex":"..."}',
        '   - {"id":"b5","type":"chart","chartType":"function","title":"Gráfica","xLabel":"x","yLabel":"f(x)","points":[{"x":0,"y":0},{"x":2,"y":4}],"caption":"..."}',
        '   - {"id":"b6","type":"diagram","title":"Esquema","nodes":[{"id":"n1","label":"A","detail":"..."},{"id":"n2","label":"B","detail":"..."}],"edges":[{"from":"n1","to":"n2","label":"implica"}]}',
        '   - {"id":"b7","type":"code","title":"Código","language":"python","snippet":"...","caption":"..."}',
        '   - {"id":"b8","type":"conclusion","title":"Resultado final","result":"Solución clara","resultLatex":"...","verification":"Comprobación","keyRule":"Regla para recordar"}',
        '3) Última línea: {"kind":"summary","text":"Explicación breve y amigable en español resumiendo la pizarra para el chat."}',
        'Si el estudiante adjuntó una fotografía borrosa o ilegible donde no se distinguen los datos con seguridad, NO inventes nada: emite meta con "needsRetake":true y "retakeReason" explicando qué falta, y luego la línea summary pidiendo repetir la foto.',
      ].join('\n');

      const wbPrompt = [
        ...extraContextParts,
        `Solicitud del estudiante para explicar en la pizarra:\n${effectivePrompt}`,
      ].join('\n\n');

      const result = await routed.adapter.generateStream(
        {
          modelKey: routed.model.modelKey,
          systemInstruction: wbSystemInstruction,
          prompt: wbPrompt,
          history,
          documents: docs,
          maxOutputTokens: Math.min(Math.max(routed.operation.maxOutputTokens, 3200), routed.model.maxOutputTokens),
          thinkingEffort: routed.model.tier === 'ADVANCED' ? 'medium' : 'low',
          supportsThinking: routed.model.supportsThinking,
          signal: params.signal,
        },
        (delta) => {
          rawStreamText += delta;
          ndjsonBuffer += delta;
          const lines = ndjsonBuffer.split('\n');
          ndjsonBuffer = lines.pop() || '';
          for (const line of lines) {
            processNdjsonLine(line);
          }
        }
      );

      if (!rawStreamText && result.text) {
        rawStreamText = result.text;
        ndjsonBuffer = result.text;
      }
      if (ndjsonBuffer.trim()) {
        processNdjsonLine(ndjsonBuffer);
        ndjsonBuffer = '';
      }

      inputTokens = result.inputTokens;
      outputTokens = result.outputTokens;
      if (params.signal.aborted) {
        aborted = true;
        streamStatus = 'ABORTED';
      }

      // Fallback if model returned monolithic JSON or raw prose instead of NDJSON lines
      if (streamedBlocks.length === 0 && !wbMeta.needsRetake && rawStreamText.trim()) {
        try {
          const parsedMonolithic = parseJsonSafe<Record<string, unknown>>(rawStreamText);
          const normalizedMonolithic = validateAndNormalizeWhiteboardLesson(
            parsedMonolithic,
            wbMeta.title,
            wbMeta.subjectHint
          );
          wbMeta = {
            title: normalizedMonolithic.title,
            subjectHint: normalizedMonolithic.subjectHint,
            discipline: normalizedMonolithic.discipline,
            summary: normalizedMonolithic.summary,
            needsRetake: normalizedMonolithic.needsRetake,
            retakeReason: normalizedMonolithic.retakeReason,
          };
          if (!wbMetaEmitted) {
            wbMetaEmitted = true;
            params.onWhiteboardMeta?.(wbMeta);
          }
          for (const blk of normalizedMonolithic.blocks) {
            streamedBlocks.push(blk);
            params.onWhiteboardBlock?.(blk);
          }
        } catch {
          if (!wbMetaEmitted) {
            wbMetaEmitted = true;
            params.onWhiteboardMeta?.(wbMeta);
          }
          const fallbackBlock: WhiteboardBlock = {
            id: 'wb-fallback-1',
            type: 'text',
            title: wbMeta.title,
            content: rawStreamText.trim().slice(0, 3500),
          };
          streamedBlocks.push(fallbackBlock);
          params.onWhiteboardBlock?.(fallbackBlock);
        }
      }

      const finalLesson: WhiteboardLesson = {
        ...wbMeta,
        blocks: streamedBlocks,
      };

      if (!finalLesson.needsRetake && finalLesson.blocks.length > 0) {
        const [savedMat] = await db
          .insert(aiGeneratedMaterials)
          .values({
            userId: params.userId,
            subjectId: params.subjectId || null,
            sourceDocumentId: docs[0]?.id || null,
            materialType: 'WHITEBOARD',
            title: finalLesson.title,
            payload: {
              lesson: finalLesson,
              modelUsed: routed.model.modelKey,
            },
          })
          .returning({ id: aiGeneratedMaterials.id });
        savedWhiteboardMaterialId = savedMat?.id;
      }

      if (!fullReply.trim()) {
        fullReply = finalLesson.needsRetake
          ? finalLesson.retakeReason ||
            'La imagen no se distingue con suficiente claridad. Repite la fotografía con mejor iluminación.'
          : `He preparado la explicación paso a paso en la **Pizarra IA**: **${finalLesson.title}**${
              finalLesson.summary ? `\n\n${finalLesson.summary}` : ''
            }`;
        params.onDelta(fullReply);
      }

      finalStructuredPayload = finalLesson.needsRetake
        ? {
            kind: 'WHITEBOARD',
            materialId: savedWhiteboardMaterialId,
            lesson: finalLesson,
            modelUsed: routed.model.modelKey,
          }
        : {
            kind: 'WHITEBOARD',
            materialId: savedWhiteboardMaterialId,
            lesson: finalLesson,
            modelUsed: routed.model.modelKey,
          };

      params.onWhiteboardDone?.({
        lesson: finalLesson,
        materialId: savedWhiteboardMaterialId,
      });
      params.onStructuredPayload?.(finalStructuredPayload);
    } else {
      const fullPrompt =
        extraContextParts.length > 0
          ? `${extraContextParts.join('\n\n')}\n\nConsulta del estudiante:\n${effectivePrompt}`
          : effectivePrompt;

      const result = await routed.adapter.generateStream(
        {
          modelKey: routed.model.modelKey,
          systemInstruction: `${buildAcademicSystemHeader(ctx, activeSubject)}\nCuando escribas fórmulas matemáticas o científicas usa delimitadores $...$ inline o $$...$$ en bloque para renderizado KaTeX limpio.`,
          prompt: fullPrompt,
          history,
          documents: docs,
          maxOutputTokens: Math.min(routed.operation.maxOutputTokens, routed.model.maxOutputTokens),
          thinkingEffort: routed.model.tier === 'ADVANCED' ? 'medium' : 'low',
          supportsThinking: routed.model.supportsThinking,
          signal: params.signal,
        },
        (delta) => {
          fullReply += delta;
          params.onDelta(delta);
        }
      );

      if (!fullReply && result.text) fullReply = result.text;
      inputTokens = result.inputTokens;
      outputTokens = result.outputTokens;
      if (params.signal.aborted) {
        aborted = true;
        streamStatus = 'ABORTED';
      }
    }
  } catch (err) {
    const code = (err as { code?: string })?.code || 'PROVIDER_ERROR';
    if (code === 'ABORTED' || params.signal.aborted) {
      aborted = true;
      streamStatus = 'ABORTED';
    } else {
      streamStatus = 'ERROR';
      errorCode = code;
      errorMsg = err instanceof Error ? err.message : 'Error al generar respuesta de IA.';
    }
  } finally {
    const hasContent = fullReply.trim().length > 0 || streamedBlocks.length > 0;
    const shouldRefund = streamStatus === 'ERROR' || (streamStatus === 'ABORTED' && !hasContent);
    await finalizeReservation(reservation, {
      refund: shouldRefund,
      reason:
        streamStatus === 'ERROR'
          ? `Reembolso por error (${errorCode})`
          : 'Reembolso por cancelación antes de recibir respuesta',
    });

    await recordUsageAndEvaluateBudget({
      userId: params.userId,
      operationKey,
      providerKey: routed.providerKey,
      modelKey: routed.model.modelKey,
      inputCostPer1mUsd: routed.model.inputCostPer1mUsd,
      outputCostPer1mUsd: routed.model.outputCostPer1mUsd,
      inputTokens,
      outputTokens,
      creditsCharged: shouldRefund ? 0 : reservation.creditCost,
      latencyMs: Date.now() - startedAt,
      status: streamStatus,
      errorCode,
    });
  }

  const finalCreditsCharged =
    streamStatus === 'ERROR' ||
    (streamStatus === 'ABORTED' && !fullReply.trim() && streamedBlocks.length === 0)
      ? 0
      : reservation.creditCost;

  const assistantMsg = await persistAssistantMessage({
    content: fullReply,
    modelUsed: routed.model.modelKey,
    creditsCharged: finalCreditsCharged,
    inputTokens,
    outputTokens,
    status:
      streamStatus === 'ERROR' ? 'ERROR' : streamStatus === 'ABORTED' ? 'STOPPED' : 'COMPLETED',
    errorMessage: errorMsg,
    structuredPayload: finalStructuredPayload,
  });

  if (streamStatus === 'ERROR') {
    const e = new Error(errorMsg) as Error & { code?: string };
    e.code = errorCode;
    throw e;
  }

  return {
    conversationId: convId,
    assistantMessageId: assistantMsg.id,
    intent,
    modelUsed: routed.model.modelKey,
    creditsCharged: assistantMsg.creditsCharged,
    inputTokens,
    outputTokens,
    aborted,
  };
}

export async function generateSummary(params: {
  userId: string;
  subjectId?: string | null;
  documentIds?: string[];
  noteIds?: string[];
  sourceText?: string;
  title?: string;
  summaryMode:
    | 'BRIEF'
    | 'COMPLETE'
    | 'SECTIONS'
    | 'OUTLINE'
    | 'CONCEPTS'
    | 'DEFINITIONS'
    | 'DATES'
    | 'FORMULAS'
    | 'KEYWORDS'
    | 'REVIEW_QUESTIONS';
}) {
  const operationKey: AIOperationKey =
    params.summaryMode === 'COMPLETE' || params.summaryMode === 'SECTIONS'
      ? 'summarize_full'
      : 'summarize_short';

  const [ctx, docs, notesText, autoSubjectContext] = await Promise.all([
    getSafeAcademicContext(params.userId, params.subjectId),
    resolveOwnedDocuments(params.userId, params.documentIds || []),
    resolveSelectedNotesText(params.userId, params.noteIds),
    getOwnedSubjectNotesContext(params.userId, params.subjectId, params.title || params.sourceText),
  ]);

  const rawText = (params.sourceText || '').trim();
  if (!rawText && docs.length === 0 && !notesText && !autoSubjectContext) {
    throw new Error('Pega texto o selecciona al menos un apunte o documento para resumir.');
  }

  const entitlements = await getUserEntitlements(params.userId);
  const routed = await resolveModelForOperation({
    operationKey,
    documents: docs,
    allowedModelTiers: entitlements.features.allowedModelTiers,
  });
  const reservation = await reserveCreditsForOperation(params.userId, operationKey);
  const startedAt = Date.now();
  const activeSubject = params.subjectId
    ? ctx.subjects.find((s) => s.id === params.subjectId)?.name
    : undefined;

  const modeInstructions: Record<typeof params.summaryMode, string> = {
    BRIEF: 'Resumen breve y ejecutivo con los puntos esenciales en 4-7 viñetas y síntesis clara.',
    COMPLETE: 'Resumen completo y estructurado cubriendo todos los epígrafes importantes del material.',
    SECTIONS: 'Resumen organizado explícitamente por secciones y subtemas numerados.',
    OUTLINE: 'Esquema jerárquico de estudio con niveles claros (I, A, 1...) fácil de memorizar.',
    CONCEPTS: 'Extracción y explicación clara de los conceptos clave del tema.',
    DEFINITIONS: 'Glosario de definiciones precisas listas para estudiar.',
    DATES: 'Cronología ordenada con fechas, hitos y acontecimientos clave del material.',
    FORMULAS: 'Recopilación de fórmulas, teoremas o reglas técnicas indicando qué significa cada variable y cuándo se usa.',
    KEYWORDS: 'Listado de palabras clave y términos examinables con breve descriptor.',
    REVIEW_QUESTIONS: 'Preguntas de repaso activo con sus respuestas clave para autoevaluarse.',
  };

  const prompt = [
    `Modo de resumen solicitado: ${params.summaryMode} -> ${modeInstructions[params.summaryMode]}`,
    params.title ? `Título sugerido: ${params.title}` : '',
    notesText ? `Apuntes del estudiante:\n${notesText}` : '',
    !notesText && autoSubjectContext ? `Registro de clase y apuntes de la asignatura:\n${autoSubjectContext}` : '',
    rawText ? `Texto proporcionado:\n${rawText.slice(0, 45000)}` : '',
    '',
    'Devuelve exclusivamente un JSON válido con esta estructura exacta:',
    JSON.stringify({
      title: 'string (título claro del material)',
      summaryMarkdown: 'string (contenido principal formateado con subtítulos ## y listas)',
      highlights: ['string'],
      items: [{ label: 'string', detail: 'string' }],
    }),
  ]
    .filter(Boolean)
    .join('\n\n');

  let status: 'SUCCESS' | 'ERROR' = 'SUCCESS';
  let errorCode = '';
  let inputTokens = 0;
  let outputTokens = 0;

  try {
    const res = await routed.adapter.generateText({
      modelKey: routed.model.modelKey,
      systemInstruction: `${buildAcademicSystemHeader(ctx, activeSubject)}\nDevuelve únicamente JSON válido y útil para estudiar.`,
      prompt,
      documents: docs,
      maxOutputTokens: Math.min(routed.operation.maxOutputTokens, routed.model.maxOutputTokens),
      thinkingEffort: 'low',
      supportsThinking: routed.model.supportsThinking,
      jsonMode: true,
    });

    inputTokens = res.inputTokens;
    outputTokens = res.outputTokens;

    const parsed = parseJsonSafe<{
      title?: string;
      summaryMarkdown?: string;
      highlights?: string[];
      items?: Array<{ label: string; detail: string }>;
    }>(res.text);

    const finalTitle = String(params.title || parsed.title || 'Resumen de estudio').slice(0, 140);
    const payload = {
      summaryMode: params.summaryMode,
      summaryMarkdown: String(parsed.summaryMarkdown || res.text),
      highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
      items: Array.isArray(parsed.items) ? parsed.items : [],
      modelUsed: routed.model.modelKey,
    };

    const [created] = await db
      .insert(aiGeneratedMaterials)
      .values({
        userId: params.userId,
        subjectId: params.subjectId || null,
        sourceDocumentId: docs[0]?.id || null,
        materialType: 'SUMMARY',
        title: finalTitle,
        payload,
      })
      .returning();

    return {
      material: created,
      creditsCharged: reservation.creditCost,
      creditsRemaining: reservation.creditsAfterDebit,
      modelUsed: routed.model.modelKey,
    };
  } catch (err) {
    status = 'ERROR';
    errorCode = (err as { code?: string })?.code || 'SUMMARY_ERROR';
    throw err;
  } finally {
    await finalizeReservation(reservation, {
      refund: status === 'ERROR',
      reason: status === 'ERROR' ? `Error en resumen (${errorCode})` : undefined,
    });
    await recordUsageAndEvaluateBudget({
      userId: params.userId,
      operationKey,
      providerKey: routed.providerKey,
      modelKey: routed.model.modelKey,
      inputCostPer1mUsd: routed.model.inputCostPer1mUsd,
      outputCostPer1mUsd: routed.model.outputCostPer1mUsd,
      inputTokens,
      outputTokens,
      creditsCharged: status === 'ERROR' ? 0 : reservation.creditCost,
      latencyMs: Date.now() - startedAt,
      status,
      errorCode,
    });
  }
}

export async function generateFlashcards(params: {
  userId: string;
  subjectId?: string | null;
  documentIds?: string[];
  noteIds?: string[];
  topicOrText: string;
  count?: number;
  title?: string;
}) {
  const [entitlements, ctx, docs, notesText, autoSubjectContext] = await Promise.all([
    getUserEntitlements(params.userId),
    getSafeAcademicContext(params.userId, params.subjectId),
    resolveOwnedDocuments(params.userId, params.documentIds || []),
    resolveSelectedNotesText(params.userId, params.noteIds),
    getOwnedSubjectNotesContext(params.userId, params.subjectId, params.topicOrText),
  ]);
  const maxDeck = Math.max(4, entitlements.features.maxFlashcardsPerDeck || 12);
  const cardCount = Math.min(maxDeck, Math.max(4, Number(params.count || 10)));

  if (!params.topicOrText.trim() && docs.length === 0 && !notesText && !autoSubjectContext) {
    throw new Error('Indica un tema o adjunta apuntes/documentos para generar flashcards.');
  }

  const routed = await resolveModelForOperation({
    operationKey: 'flashcards',
    documents: docs,
    allowedModelTiers: entitlements.features.allowedModelTiers,
  });
  const reservation = await reserveCreditsForOperation(params.userId, 'flashcards');
  const startedAt = Date.now();
  const activeSubject = params.subjectId
    ? ctx.subjects.find((s) => s.id === params.subjectId)?.name
    : undefined;

  const prompt = [
    `Genera exactamente ${cardCount} flashcards de estudio activo (anverso pregunta/concepto conciso, reverso respuesta clara y memorable, pista breve y concepto clave).`,
    notesText ? `Apuntes base:\n${notesText}` : '',
    !notesText && autoSubjectContext ? `Registro de clase y apuntes del alumno:\n${autoSubjectContext}` : '',
    params.topicOrText.trim() ? `Tema o contenido:\n${params.topicOrText.trim().slice(0, 35000)}` : '',
    '',
    'Devuelve exclusivamente JSON válido con este formato:',
    JSON.stringify({
      title: 'string',
      cards: [
        {
          front: 'string (pregunta o término en anverso)',
          back: 'string (respuesta clara en reverso)',
          hint: 'string (pista corta opcional)',
          concept: 'string (etiqueta de concepto)',
        },
      ],
    }),
  ]
    .filter(Boolean)
    .join('\n\n');

  let status: 'SUCCESS' | 'ERROR' = 'SUCCESS';
  let errorCode = '';
  let inputTokens = 0;
  let outputTokens = 0;

  try {
    const res = await routed.adapter.generateText({
      modelKey: routed.model.modelKey,
      systemInstruction: `${buildAcademicSystemHeader(ctx, activeSubject)}\nDevuelve exclusivamente JSON válido.`,
      prompt,
      documents: docs,
      maxOutputTokens: Math.min(routed.operation.maxOutputTokens, routed.model.maxOutputTokens),
      thinkingEffort: 'low',
      supportsThinking: routed.model.supportsThinking,
      jsonMode: true,
    });

    inputTokens = res.inputTokens;
    outputTokens = res.outputTokens;

    const parsed = parseJsonSafe<{
      title?: string;
      cards?: Array<{ front: string; back: string; hint?: string; concept?: string }>;
    }>(res.text);

    const cards = Array.isArray(parsed.cards)
      ? parsed.cards.filter((c) => c && c.front && c.back).slice(0, maxDeck)
      : [];
    if (cards.length === 0) {
      throw new Error('No se pudieron estructurar flashcards válidas. Inténtalo de nuevo.');
    }

    const finalTitle = String(
      params.title || parsed.title || `Mazo de ${activeSubject || 'Estudio'}`
    ).slice(0, 140);

    const [created] = await db
      .insert(aiGeneratedMaterials)
      .values({
        userId: params.userId,
        subjectId: params.subjectId || null,
        sourceDocumentId: docs[0]?.id || null,
        materialType: 'FLASHCARDS',
        title: finalTitle,
        payload: {
          cards,
          modelUsed: routed.model.modelKey,
        },
      })
      .returning();

    return {
      material: created,
      creditsCharged: reservation.creditCost,
      creditsRemaining: reservation.creditsAfterDebit,
      modelUsed: routed.model.modelKey,
    };
  } catch (err) {
    status = 'ERROR';
    errorCode = (err as { code?: string })?.code || 'FLASHCARDS_ERROR';
    throw err;
  } finally {
    await finalizeReservation(reservation, {
      refund: status === 'ERROR',
      reason: status === 'ERROR' ? `Error generando flashcards (${errorCode})` : undefined,
    });
    await recordUsageAndEvaluateBudget({
      userId: params.userId,
      operationKey: 'flashcards',
      providerKey: routed.providerKey,
      modelKey: routed.model.modelKey,
      inputCostPer1mUsd: routed.model.inputCostPer1mUsd,
      outputCostPer1mUsd: routed.model.outputCostPer1mUsd,
      inputTokens,
      outputTokens,
      creditsCharged: status === 'ERROR' ? 0 : reservation.creditCost,
      latencyMs: Date.now() - startedAt,
      status,
      errorCode,
    });
  }
}

export interface GeneratedQuestion {
  index: number;
  type: 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'FILL_BLANK' | 'ESSAY' | 'PRACTICAL';
  prompt: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  concept: string;
}

export function sanitizeAssessmentForClient(row: typeof aiAssessments.$inferSelect) {
  const showSolutions = row.status === 'SUBMITTED' || row.practiceWithSolutions;
  const rawQuestions = (row.questionsJson || []) as unknown as GeneratedQuestion[];
  const safeQuestions = rawQuestions.map((q) => ({
    index: q.index,
    type: q.type,
    prompt: q.prompt,
    options: q.options || [],
    concept: q.concept || '',
    ...(showSolutions ? { correctAnswer: q.correctAnswer, explanation: q.explanation } : {}),
  }));

  return {
    ...row,
    questionsJson: safeQuestions,
  };
}

export async function generateAssessment(params: {
  userId: string;
  kind: 'TEST' | 'DIAGNOSTIC';
  subjectId?: string | null;
  documentIds?: string[];
  noteIds?: string[];
  topic: string;
  questionCount?: 5 | 10 | 15 | 20;
  difficulty?: 'EASY' | 'MEDIUM' | 'HARD';
  questionTypes?: Array<GeneratedQuestion['type']>;
  practiceWithSolutions?: boolean;
}) {
  const operationKey: AIOperationKey = params.kind === 'DIAGNOSTIC' ? 'diagnostic' : 'test';
  const [entitlements, ctx, docs, notesText, autoSubjectContext] = await Promise.all([
    getUserEntitlements(params.userId),
    getSafeAcademicContext(params.userId, params.subjectId),
    resolveOwnedDocuments(params.userId, params.documentIds || []),
    resolveSelectedNotesText(params.userId, params.noteIds),
    getOwnedSubjectNotesContext(params.userId, params.subjectId, params.topic),
  ]);
  const maxQ = Math.max(5, entitlements.features.maxAssessmentQuestions || 10);
  const requestedCount = [5, 10, 15, 20, 25, 30].includes(Number(params.questionCount))
    ? Number(params.questionCount)
    : 10;
  const count = Math.min(maxQ, requestedCount);
  const difficulty = ['EASY', 'MEDIUM', 'HARD'].includes(String(params.difficulty))
    ? String(params.difficulty)
    : 'MEDIUM';
  const allowedTypes =
    params.questionTypes && params.questionTypes.length > 0
      ? params.questionTypes
      : (['MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER'] as GeneratedQuestion['type'][]);

  if (!params.topic.trim() && docs.length === 0 && !notesText && !autoSubjectContext) {
    throw new Error('Indica un tema o selecciona apuntes/documentos para generar el test.');
  }

  const routed = await resolveModelForOperation({
    operationKey,
    documents: docs,
    allowedModelTiers: entitlements.features.allowedModelTiers,
  });
  const reservation = await reserveCreditsForOperation(params.userId, operationKey);
  const startedAt = Date.now();
  const activeSubject = params.subjectId
    ? ctx.subjects.find((s) => s.id === params.subjectId)?.name
    : undefined;

  const prompt = [
    params.kind === 'DIAGNOSTIC'
      ? `Crea una evaluación diagnóstica de ${count} preguntas para detectar exactamente qué conceptos domina el estudiante y qué debe reforzar.`
      : `Crea un test práctico de ${count} preguntas.`,
    `Dificultad: ${difficulty}. Tipos de pregunta permitidos: ${allowedTypes.join(', ')}.`,
    `Reglas estrictas para cada tipo:`,
    `- MULTIPLE_CHOICE: 4 opciones claras en "options", "correctAnswer" debe coincidir exactamente con el texto de una opción.`,
    `- TRUE_FALSE: "options" = ["Verdadero", "Falso"], "correctAnswer" = "Verdadero" o "Falso".`,
    `- SHORT_ANSWER / FILL_BLANK / ESSAY / PRACTICAL: "options" = [], "correctAnswer" contiene la respuesta esperada o criterios clave de corrección.`,
    notesText ? `Apuntes del estudiante:\n${notesText}` : '',
    !notesText && autoSubjectContext ? `Registro de lo visto en clase y apuntes de la asignatura:\n${autoSubjectContext}` : '',
    params.topic.trim() ? `Tema / temario:\n${params.topic.trim().slice(0, 25000)}` : '',
    '',
    'Devuelve exclusivamente JSON válido con este formato:',
    JSON.stringify({
      title: 'string',
      questions: [
        {
          index: 1,
          type: 'MULTIPLE_CHOICE',
          prompt: 'string',
          options: ['A', 'B', 'C', 'D'],
          correctAnswer: 'A',
          explanation: 'string',
          concept: 'string (subtema o concepto evaluado)',
        },
      ],
    }),
  ]
    .filter(Boolean)
    .join('\n\n');

  let status: 'SUCCESS' | 'ERROR' = 'SUCCESS';
  let errorCode = '';
  let inputTokens = 0;
  let outputTokens = 0;

  try {
    const res = await routed.adapter.generateText({
      modelKey: routed.model.modelKey,
      systemInstruction: `${buildAcademicSystemHeader(ctx, activeSubject)}\nDevuelve exclusivamente JSON válido.`,
      prompt,
      documents: docs,
      maxOutputTokens: Math.min(routed.operation.maxOutputTokens, routed.model.maxOutputTokens),
      thinkingEffort: params.kind === 'DIAGNOSTIC' ? 'medium' : 'low',
      supportsThinking: routed.model.supportsThinking,
      jsonMode: true,
    });

    inputTokens = res.inputTokens;
    outputTokens = res.outputTokens;

    const parsed = parseJsonSafe<{
      title?: string;
      questions?: GeneratedQuestion[];
    }>(res.text);

    const questions = Array.isArray(parsed.questions)
      ? parsed.questions
          .filter((q) => q && q.prompt && q.correctAnswer)
          .slice(0, count)
          .map((q, idx) => ({
            index: idx + 1,
            type: q.type || 'MULTIPLE_CHOICE',
            prompt: String(q.prompt),
            options: Array.isArray(q.options) ? q.options.map(String) : [],
            correctAnswer: String(q.correctAnswer),
            explanation: String(q.explanation || ''),
            concept: String(q.concept || 'General'),
          }))
      : [];

    if (questions.length === 0) {
      throw new Error('No se pudieron generar preguntas válidas.');
    }

    const finalTitle = String(
      parsed.title ||
        `${params.kind === 'DIAGNOSTIC' ? 'Diagnóstico' : 'Test'}: ${activeSubject || params.topic.slice(0, 60)}`
    ).slice(0, 140);

    const [created] = await db
      .insert(aiAssessments)
      .values({
        userId: params.userId,
        subjectId: params.subjectId || null,
        sourceDocumentId: docs[0]?.id || null,
        kind: params.kind,
        title: finalTitle,
        topic: params.topic.slice(0, 300),
        difficulty,
        practiceWithSolutions: Boolean(params.practiceWithSolutions),
        questionsJson: questions as unknown as Array<Record<string, unknown>>,
        status: 'IN_PROGRESS',
      })
      .returning();

    return {
      assessment: sanitizeAssessmentForClient(created),
      creditsCharged: reservation.creditCost,
      creditsRemaining: reservation.creditsAfterDebit,
      modelUsed: routed.model.modelKey,
    };
  } catch (err) {
    status = 'ERROR';
    errorCode = (err as { code?: string })?.code || 'ASSESSMENT_ERROR';
    throw err;
  } finally {
    await finalizeReservation(reservation, {
      refund: status === 'ERROR',
      reason: status === 'ERROR' ? `Error generando evaluación (${errorCode})` : undefined,
    });
    await recordUsageAndEvaluateBudget({
      userId: params.userId,
      operationKey,
      providerKey: routed.providerKey,
      modelKey: routed.model.modelKey,
      inputCostPer1mUsd: routed.model.inputCostPer1mUsd,
      outputCostPer1mUsd: routed.model.outputCostPer1mUsd,
      inputTokens,
      outputTokens,
      creditsCharged: status === 'ERROR' ? 0 : reservation.creditCost,
      latencyMs: Date.now() - startedAt,
      status,
      errorCode,
    });
  }
}

export async function submitAndGradeAssessment(params: {
  userId: string;
  assessmentId: string;
  answers: Record<string, string>;
}) {
  const [assessment] = await db
    .select()
    .from(aiAssessments)
    .where(and(eq(aiAssessments.id, params.assessmentId), eq(aiAssessments.userId, params.userId)))
    .limit(1);

  if (!assessment) {
    throw new Error('Evaluación no encontrada.');
  }

  const questions = (assessment.questionsJson || []) as unknown as GeneratedQuestion[];
  if (questions.length === 0) {
    throw new Error('La evaluación no contiene preguntas.');
  }

  const perQuestionFeedback: Record<
    string,
    { isCorrect: boolean; score: number; feedback: string; correctAnswer: string; explanation: string }
  > = {};
  const openQuestionsToGrade: Array<{
    index: number;
    prompt: string;
    expected: string;
    studentAnswer: string;
    concept: string;
  }> = [];

  for (const q of questions) {
    const key = String(q.index);
    const studentAns = String(params.answers[key] || '').trim();
    if (q.type === 'MULTIPLE_CHOICE' || q.type === 'TRUE_FALSE') {
      const ok = studentAns.toLowerCase() === q.correctAnswer.trim().toLowerCase();
      perQuestionFeedback[key] = {
        isCorrect: ok,
        score: ok ? 1 : 0,
        feedback: ok ? 'Respuesta correcta.' : `Respuesta incorrecta. Correcta: ${q.correctAnswer}.`,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
      };
    } else if (!studentAns) {
      perQuestionFeedback[key] = {
        isCorrect: false,
        score: 0,
        feedback: 'Pregunta sin responder.',
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
      };
    } else {
      openQuestionsToGrade.push({
        index: q.index,
        prompt: q.prompt,
        expected: q.correctAnswer,
        studentAnswer: studentAns,
        concept: q.concept,
      });
    }
  }

  let aiSummaryRecommendations = '';

  // Grade open responses with fast AI evaluation (no extra credit charge)
  if (openQuestionsToGrade.length > 0) {
    try {
      const routed = await resolveModelForOperation({ operationKey: 'test' });
      const startedAt = Date.now();
      const gradePrompt = [
        'Evalúa de forma justa y pedagógica las respuestas abiertas del estudiante frente a la respuesta esperada.',
        JSON.stringify(openQuestionsToGrade),
        'Devuelve JSON válido: { "results": [{ "index": 1, "score": 0.0_to_1.0, "isCorrect": boolean, "feedback": "string breve y constructivo" }], "recommendations": "string con consejos concretos" }',
      ].join('\n\n');

      const res = await routed.adapter.generateText({
        modelKey: routed.model.modelKey,
        systemInstruction:
          'Eres un profesor corrector riguroso pero cercano de MyStudent. Evalúa con precisión y devuelve JSON.',
        prompt: gradePrompt,
        maxOutputTokens: 2048,
        thinkingEffort: 'low',
        supportsThinking: routed.model.supportsThinking,
        jsonMode: true,
      });

      await recordUsageAndEvaluateBudget({
        userId: params.userId,
        operationKey: assessment.kind === 'DIAGNOSTIC' ? 'diagnostic' : 'test',
        providerKey: routed.providerKey,
        modelKey: routed.model.modelKey,
        inputCostPer1mUsd: routed.model.inputCostPer1mUsd,
        outputCostPer1mUsd: routed.model.outputCostPer1mUsd,
        inputTokens: res.inputTokens,
        outputTokens: res.outputTokens,
        creditsCharged: 0,
        latencyMs: Date.now() - startedAt,
        status: 'SUCCESS',
      });

      const parsed = parseJsonSafe<{
        results?: Array<{ index: number; score: number; isCorrect: boolean; feedback: string }>;
        recommendations?: string;
      }>(res.text);

      for (const item of parsed.results || []) {
        const orig = questions.find((q) => q.index === item.index);
        if (!orig) continue;
        const clampedScore = Math.min(1, Math.max(0, Number(item.score || 0)));
        perQuestionFeedback[String(item.index)] = {
          isCorrect: Boolean(item.isCorrect || clampedScore >= 0.65),
          score: clampedScore,
          feedback: String(item.feedback || ''),
          correctAnswer: orig.correctAnswer,
          explanation: orig.explanation,
        };
      }
      if (parsed.recommendations) {
        aiSummaryRecommendations = String(parsed.recommendations);
      }
    } catch {
      // Fallback exact/keyword match if AI grading call unavailable
      for (const oq of openQuestionsToGrade) {
        const orig = questions.find((q) => q.index === oq.index)!;
        const ok =
          oq.studentAnswer.toLowerCase().includes(oq.expected.toLowerCase().slice(0, 20)) ||
          oq.expected.toLowerCase().includes(oq.studentAnswer.toLowerCase());
        perQuestionFeedback[String(oq.index)] = {
          isCorrect: ok,
          score: ok ? 1 : 0.3,
          feedback: ok
            ? 'Respuesta alineada con el criterio esperado.'
            : `Revisa la respuesta modelo: ${orig.correctAnswer}`,
          correctAnswer: orig.correctAnswer,
          explanation: orig.explanation,
        };
      }
    }
  }

  let totalEarned = 0;
  const weakConceptCounts = new Map<string, number>();

  for (const q of questions) {
    const fb = perQuestionFeedback[String(q.index)];
    totalEarned += fb ? fb.score : 0;
    if (!fb || !fb.isCorrect) {
      const c = q.concept || 'Conceptos generales';
      weakConceptCounts.set(c, (weakConceptCounts.get(c) || 0) + 1);
    }
  }

  const scorePercent = Math.round((totalEarned / questions.length) * 100);
  const weakConcepts = Array.from(weakConceptCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([concept]) => concept);

  const recommendations =
    aiSummaryRecommendations ||
    (weakConcepts.length === 0
      ? 'Excelente dominio del tema. Puedes pasar al siguiente nivel de dificultad o generar flashcards de repaso.'
      : `Te recomendamos repasar específicamente: ${weakConcepts.join(', ')}. Puedes pedir al Tutor IA una explicación paso a paso o crear flashcards de estos puntos.`);

  const [updated] = await db
    .update(aiAssessments)
    .set({
      answersJson: params.answers,
      feedbackJson: perQuestionFeedback,
      scorePercent,
      weakConcepts,
      recommendations,
      status: 'SUBMITTED',
      completedAt: new Date(),
    })
    .where(eq(aiAssessments.id, assessment.id))
    .returning();

  return {
    assessment: sanitizeAssessmentForClient(updated),
  };
}

export async function helpWithHomework(params: {
  userId: string;
  subjectId?: string | null;
  documentIds?: string[];
  noteIds?: string[];
  prompt: string;
  helpMode?: 'STEP_BY_STEP' | 'CHECK_WORK' | 'HINT_ONLY';
}) {
  if (!params.prompt.trim() && (!params.documentIds || params.documentIds.length === 0)) {
    throw new Error('Describe el ejercicio o adjunta una foto/documento de tus deberes.');
  }

  const [entitlements, ctx, docs, notesText] = await Promise.all([
    getUserEntitlements(params.userId),
    getSafeAcademicContext(params.userId, params.subjectId),
    resolveOwnedDocuments(params.userId, params.documentIds || []),
    resolveSelectedNotesText(params.userId, params.noteIds),
  ]);

  const routed = await resolveModelForOperation({
    operationKey: 'homework',
    documents: docs,
    allowedModelTiers: entitlements.features.allowedModelTiers,
  });
  const reservation = await reserveCreditsForOperation(params.userId, 'homework');
  const startedAt = Date.now();
  const activeSubject = params.subjectId
    ? ctx.subjects.find((s) => s.id === params.subjectId)?.name
    : undefined;

  const modePrompt =
    params.helpMode === 'CHECK_WORK'
      ? 'El estudiante quiere que revises su intento: señala aciertos, detecta dónde está el error exacto si lo hay y corrige paso a paso.'
      : params.helpMode === 'HINT_ONLY'
      ? 'Da solo pistas progresivas y orientadoras para que el estudiante resuelva el ejercicio por sí mismo sin revelarle el resultado final completo.'
      : 'Resuelve de forma didáctica en 6 pasos: 1) Qué pide el ejercicio, 2) Concepto/regla clave, 3) Datos de partida, 4) Desarrollo paso a paso, 5) Resultado final, 6) Verificación.';

  const fullPrompt = [
    modePrompt,
    'Si el estudiante adjuntó una fotografía borrosa, recortada o ilegible donde no se distinga con claridad el enunciado o los números, NO inventes el ejercicio: marca "needsRetake": true y explica en "retakeReason" qué parte falta o se ve borrosa.',
    notesText ? `Apuntes de apoyo:\n${notesText}` : '',
    params.prompt.trim() ? `Enunciado / pregunta del estudiante:\n${params.prompt.trim()}` : '',
    '',
    'Devuelve JSON válido con esta estructura:',
    JSON.stringify({
      title: 'string (título descriptivo corto del ejercicio)',
      needsRetake: false,
      retakeReason: 'string opcional si la imagen es ilegible',
      stepsMarkdown: 'string (explicación estructurada paso a paso)',
      keyTakeaway: 'string (regla o consejo breve para recordar)',
      whiteboardBlocks: [
        { type: 'formula', title: 'Fórmula principal', latex: 'x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}' },
        { type: 'step', stepNumber: 1, title: 'Identificar datos', explanation: '...', latex: '...' },
        { type: 'conclusion', result: 'Resultado final', keyRule: '...' },
      ],
    }),
  ]
    .filter(Boolean)
    .join('\n\n');

  let status: 'SUCCESS' | 'ERROR' = 'SUCCESS';
  let errorCode = '';
  let inputTokens = 0;
  let outputTokens = 0;

  try {
    const res = await routed.adapter.generateText({
      modelKey: routed.model.modelKey,
      systemInstruction: `${buildAcademicSystemHeader(ctx, activeSubject)}\nAdapta el rigor a la asignatura (matemáticas/física/química con notación KaTeX/LaTeX clara paso a paso, idiomas con gramática y ejemplos, humanidades con estructura argumentada).`,
      prompt: fullPrompt,
      documents: docs,
      maxOutputTokens: Math.min(routed.operation.maxOutputTokens, routed.model.maxOutputTokens),
      thinkingEffort: 'medium',
      supportsThinking: routed.model.supportsThinking,
      jsonMode: true,
    });

    inputTokens = res.inputTokens;
    outputTokens = res.outputTokens;

    const parsed = parseJsonSafe<{
      title?: string;
      needsRetake?: boolean;
      retakeReason?: string;
      stepsMarkdown?: string;
      keyTakeaway?: string;
      whiteboardBlocks?: unknown[];
    }>(res.text);

    const normalizedLesson = validateAndNormalizeWhiteboardLesson(
      {
        title: parsed.title || `Pizarra: ${activeSubject || 'Ejercicio'}`,
        subjectHint: activeSubject || 'General',
        discipline: 'GENERAL',
        summary: parsed.keyTakeaway || 'Resolución paso a paso',
        needsRetake: Boolean(parsed.needsRetake),
        retakeReason: parsed.retakeReason,
        blocks: Array.isArray(parsed.whiteboardBlocks) ? parsed.whiteboardBlocks : [],
      },
      String(parsed.title || `Ayuda: ${activeSubject || 'Deberes'}`),
      activeSubject || 'General'
    );

    const [created] = await db
      .insert(aiGeneratedMaterials)
      .values({
        userId: params.userId,
        subjectId: params.subjectId || null,
        sourceDocumentId: docs[0]?.id || null,
        materialType: 'HOMEWORK',
        title: String(parsed.title || `Ayuda: ${activeSubject || 'Deberes'}`).slice(0, 140),
        payload: {
          helpMode: params.helpMode || 'STEP_BY_STEP',
          needsRetake: Boolean(parsed.needsRetake),
          retakeReason: parsed.retakeReason ? String(parsed.retakeReason) : '',
          stepsMarkdown: String(parsed.stepsMarkdown || parsed.retakeReason || res.text),
          keyTakeaway: String(parsed.keyTakeaway || ''),
          whiteboardLesson: normalizedLesson.blocks.length > 0 ? normalizedLesson : null,
          modelUsed: routed.model.modelKey,
        },
      })
      .returning();

    return {
      material: created,
      creditsCharged: reservation.creditCost,
      creditsRemaining: reservation.creditsAfterDebit,
      modelUsed: routed.model.modelKey,
    };
  } catch (err) {
    status = 'ERROR';
    errorCode = (err as { code?: string })?.code || 'HOMEWORK_ERROR';
    throw err;
  } finally {
    await finalizeReservation(reservation, {
      refund: status === 'ERROR',
      reason: status === 'ERROR' ? `Error en ayuda con deberes (${errorCode})` : undefined,
    });
    await recordUsageAndEvaluateBudget({
      userId: params.userId,
      operationKey: 'homework',
      providerKey: routed.providerKey,
      modelKey: routed.model.modelKey,
      inputCostPer1mUsd: routed.model.inputCostPer1mUsd,
      outputCostPer1mUsd: routed.model.outputCostPer1mUsd,
      inputTokens,
      outputTokens,
      creditsCharged: status === 'ERROR' ? 0 : reservation.creditCost,
      latencyMs: Date.now() - startedAt,
      status,
      errorCode,
    });
  }
}

export interface StudyPlanSessionItem {
  id: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  durationMinutes: number;
  subjectName: string;
  topic: string;
  technique: string;
  completed: boolean;
  syncedEventId?: string | null;
}

export async function generateStudyPlan(params: {
  userId: string;
  subjectId?: string | null;
  horizon: 'DAILY' | 'WEEKLY' | 'EXAM_PREP';
  hoursPerDay: number;
  preferredWindow?: string;
  examDate?: string | null;
  goal?: string;
}) {
  const hours = Math.min(8, Math.max(0.5, Number(params.hoursPerDay || 2)));
  const [entitlements, ctx, autoSubjectContext] = await Promise.all([
    getUserEntitlements(params.userId),
    getSafeAcademicContext(params.userId, params.subjectId),
    getOwnedSubjectNotesContext(params.userId, params.subjectId, params.goal),
  ]);
  const routed = await resolveModelForOperation({
    operationKey: 'study_plan',
    allowedModelTiers: entitlements.features.allowedModelTiers,
  });
  const reservation = await reserveCreditsForOperation(params.userId, 'study_plan');
  const startedAt = Date.now();
  const activeSubject = params.subjectId
    ? ctx.subjects.find((s) => s.id === params.subjectId)?.name
    : undefined;

  const todayIso = new Date().toISOString().slice(0, 10);

  const prompt = [
    `Fecha actual: ${todayIso}. Horizonte del plan: ${params.horizon}. Disponibilidad: ${hours} horas/día. Franja preferida: ${params.preferredWindow || 'Tarde (16:30-20:30)'}.`,
    params.examDate ? `Fecha objetivo / examen: ${params.examDate}` : '',
    params.goal ? `Objetivo del estudiante: ${params.goal}` : '',
    autoSubjectContext ? `Apuntes y diario de clase recientes del alumno:\n${autoSubjectContext}` : '',
    `Contexto real del estudiante en MyStudent:`,
    `- Asignaturas: ${JSON.stringify(ctx.subjects)}`,
    `- Tareas pendientes: ${JSON.stringify(ctx.pendingTasks)}`,
    `- Próximos exámenes: ${JSON.stringify(ctx.upcomingExams)}`,
    `- Horario de clases (0=Dom..6=Sáb, evita solapar sesiones con estas horas): ${JSON.stringify(ctx.weeklySchedule)}`,
    '',
    'Genera un plan realista y accionable (entre 3 y 14 bloques de estudio) en JSON válido:',
    JSON.stringify({
      title: 'string',
      summary: 'string (estrategia de reparto)',
      sessions: [
        {
          id: 's1',
          date: todayIso,
          startTime: '17:00',
          durationMinutes: 50,
          subjectName: 'string',
          topic: 'string concreto',
          technique: 'Active Recall / Pomodoros / Práctica de ejercicios',
        },
      ],
    }),
  ]
    .filter(Boolean)
    .join('\n\n');

  let status: 'SUCCESS' | 'ERROR' = 'SUCCESS';
  let errorCode = '';
  let inputTokens = 0;
  let outputTokens = 0;

  try {
    const res = await routed.adapter.generateText({
      modelKey: routed.model.modelKey,
      systemInstruction: `${buildAcademicSystemHeader(ctx, activeSubject)}\nPrioriza exámenes cercanos y tareas de alta prioridad, evitando solapamientos con el horario de clases.`,
      prompt,
      maxOutputTokens: Math.min(routed.operation.maxOutputTokens, routed.model.maxOutputTokens),
      thinkingEffort: 'medium',
      supportsThinking: routed.model.supportsThinking,
      jsonMode: true,
    });

    inputTokens = res.inputTokens;
    outputTokens = res.outputTokens;

    const parsed = parseJsonSafe<{
      title?: string;
      summary?: string;
      sessions?: Array<Omit<StudyPlanSessionItem, 'completed'>>;
    }>(res.text);

    const sessions: StudyPlanSessionItem[] = Array.isArray(parsed.sessions)
      ? parsed.sessions.slice(0, 21).map((s, idx) => ({
          id: String(s.id || `s-${idx + 1}`),
          date: /^\d{4}-\d{2}-\d{2}$/.test(String(s.date || '')) ? String(s.date) : todayIso,
          startTime: /^\d{2}:\d{2}$/.test(String(s.startTime || '')) ? String(s.startTime) : '17:00',
          durationMinutes: Math.min(180, Math.max(15, Number(s.durationMinutes || 45))),
          subjectName: String(s.subjectName || activeSubject || 'Estudio general'),
          topic: String(s.topic || 'Repaso del temario'),
          technique: String(s.technique || 'Sesión enfocada'),
          completed: false,
          syncedEventId: null,
        }))
      : [];

    if (sessions.length === 0) {
      throw new Error('No se pudieron generar sesiones válidas para el plan.');
    }

    const [created] = await db
      .insert(aiStudyPlans)
      .values({
        userId: params.userId,
        subjectId: params.subjectId || null,
        title: String(parsed.title || 'Plan de estudio personalizado').slice(0, 140),
        goal: String(parsed.summary || params.goal || ''),
        horizon: params.horizon,
        examDate: params.examDate || null,
        hoursPerDay: hours,
        sessionsJson: sessions as unknown as Array<Record<string, unknown>>,
        progressPercent: 0,
      })
      .returning();

    return {
      plan: created,
      creditsCharged: reservation.creditCost,
      creditsRemaining: reservation.creditsAfterDebit,
      modelUsed: routed.model.modelKey,
    };
  } catch (err) {
    status = 'ERROR';
    errorCode = (err as { code?: string })?.code || 'STUDY_PLAN_ERROR';
    throw err;
  } finally {
    await finalizeReservation(reservation, {
      refund: status === 'ERROR',
      reason: status === 'ERROR' ? `Error generando plan (${errorCode})` : undefined,
    });
    await recordUsageAndEvaluateBudget({
      userId: params.userId,
      operationKey: 'study_plan',
      providerKey: routed.providerKey,
      modelKey: routed.model.modelKey,
      inputCostPer1mUsd: routed.model.inputCostPer1mUsd,
      outputCostPer1mUsd: routed.model.outputCostPer1mUsd,
      inputTokens,
      outputTokens,
      creditsCharged: status === 'ERROR' ? 0 : reservation.creditCost,
      latencyMs: Date.now() - startedAt,
      status,
      errorCode,
    });
  }
}

// ==================== INTERACTIVE WHITEBOARD ("AIPizarra") & PHOTO ANALYSIS ====================
export const VALID_DISCIPLINES = new Set<WhiteboardDiscipline>([
  'MATH',
  'SCIENCE',
  'HUMANITIES',
  'LANGUAGE',
  'PROGRAMMING',
  'GENERAL',
]);

export function validateAndNormalizeSingleBlock(
  rawBlock: unknown,
  index = 0,
  stepNumRef: { current: number } = { current: 1 }
): WhiteboardBlock | null {
  const b = rawBlock as Record<string, unknown> | null;
  if (!b || typeof b !== 'object') return null;
  const type = String(b.type || '').toLowerCase();
  const id = String(b.id || `wb-${index + 1}`);

  if (type === 'text' && String(b.content || '').trim()) {
    return {
      id,
      type: 'text',
      title: b.title ? String(b.title).slice(0, 120) : undefined,
      content: String(b.content).trim(),
    };
  }
  if (type === 'formula' && String(b.latex || '').trim()) {
    return {
      id,
      type: 'formula',
      title: b.title ? String(b.title).slice(0, 120) : undefined,
      latex: String(b.latex).trim(),
      displayMode: b.displayMode !== false,
      caption: b.caption ? String(b.caption).trim() : undefined,
    };
  }
  if (type === 'operation' && Array.isArray(b.steps) && b.steps.length > 0) {
    const steps = b.steps
      .map((s) => {
        const item = s as Record<string, unknown>;
        const latex = String(item?.latex || '').trim();
        if (!latex) return null;
        return {
          label: item.label ? String(item.label) : undefined,
          latex,
          note: item.note ? String(item.note) : undefined,
        };
      })
      .filter(Boolean) as Array<{ label?: string; latex: string; note?: string }>;
    if (steps.length > 0) {
      return {
        id,
        type: 'operation',
        title: String(b.title || 'Desarrollo algebraico').slice(0, 120),
        steps,
        resultLatex: b.resultLatex ? String(b.resultLatex).trim() : undefined,
      };
    }
  }
  if (type === 'step' && String(b.explanation || b.title || '').trim()) {
    const num = Number.isFinite(Number(b.stepNumber)) ? Number(b.stepNumber) : stepNumRef.current;
    stepNumRef.current = Math.max(stepNumRef.current + 1, num + 1);
    return {
      id,
      type: 'step',
      stepNumber: num,
      title: String(b.title || `Paso ${num}`).slice(0, 120),
      explanation: String(b.explanation || b.title || '').trim(),
      latex: b.latex ? String(b.latex).trim() : undefined,
      tip: b.tip ? String(b.tip).trim() : undefined,
    };
  }
  if (type === 'chart' && Array.isArray(b.points) && b.points.length >= 2) {
    const chartTypeRaw = String(b.chartType || 'line').toLowerCase();
    const chartType = ['line', 'bar', 'scatter', 'function'].includes(chartTypeRaw)
      ? (chartTypeRaw as 'line' | 'bar' | 'scatter' | 'function')
      : 'line';
    const points = b.points
      .map((p) => {
        const pt = p as Record<string, unknown>;
        const yVal = Number(pt?.y);
        if (!Number.isFinite(yVal)) return null;
        const xVal =
          typeof pt?.x === 'number' || (!isNaN(Number(pt?.x)) && String(pt?.x).trim() !== '')
            ? Number(pt.x)
            : String(pt?.x ?? '');
        return {
          x: xVal,
          y: yVal,
          label: pt?.label ? String(pt.label) : undefined,
        };
      })
      .filter(Boolean) as Array<{ x: number | string; y: number; label?: string }>;
    if (points.length >= 2) {
      return {
        id,
        type: 'chart',
        chartType,
        title: String(b.title || 'Gráfico explicativo').slice(0, 120),
        xLabel: String(b.xLabel || 'x'),
        yLabel: String(b.yLabel || 'y'),
        points,
        caption: b.caption ? String(b.caption).trim() : undefined,
      };
    }
  }
  if (type === 'diagram' && Array.isArray(b.nodes) && b.nodes.length > 0) {
    const nodes = b.nodes
      .map((n, idx) => {
        const node = n as Record<string, unknown>;
        const label = String(node?.label || '').trim();
        if (!label) return null;
        return {
          id: String(node.id || `n${idx + 1}`),
          label: label.slice(0, 80),
          detail: node.detail ? String(node.detail).slice(0, 160) : undefined,
        };
      })
      .filter(Boolean) as Array<{ id: string; label: string; detail?: string }>;
    const nodeIds = new Set(nodes.map((n) => n.id));
    const edges = Array.isArray(b.edges)
      ? (b.edges
          .map((e) => {
            const edge = e as Record<string, unknown>;
            const from = String(edge?.from || '');
            const to = String(edge?.to || '');
            if (!nodeIds.has(from) || !nodeIds.has(to)) return null;
            return { from, to, label: edge?.label ? String(edge.label).slice(0, 40) : undefined };
          })
          .filter(Boolean) as Array<{ from: string; to: string; label?: string }>)
      : [];
    if (nodes.length > 0) {
      return {
        id,
        type: 'diagram',
        title: String(b.title || 'Esquema conceptual').slice(0, 120),
        nodes,
        edges,
      };
    }
  }
  if (type === 'code' && String(b.snippet || '').trim()) {
    return {
      id,
      type: 'code',
      title: b.title ? String(b.title).slice(0, 120) : undefined,
      language: String(b.language || 'text').slice(0, 30),
      snippet: String(b.snippet).trim(),
      caption: b.caption ? String(b.caption).trim() : undefined,
    };
  }
  if (type === 'conclusion' && String(b.result || '').trim()) {
    return {
      id,
      type: 'conclusion',
      title: b.title ? String(b.title).slice(0, 120) : 'Conclusión final',
      result: String(b.result).trim(),
      resultLatex: b.resultLatex ? String(b.resultLatex).trim() : undefined,
      verification: b.verification ? String(b.verification).trim() : undefined,
      keyRule: b.keyRule ? String(b.keyRule).trim() : undefined,
    };
  }
  return null;
}

export function validateAndNormalizeWhiteboardLesson(
  raw: Record<string, unknown>,
  fallbackTitle = 'Explicación en Pizarra IA',
  fallbackSubject = 'General'
): WhiteboardLesson {
  const disciplineRaw = String(raw.discipline || 'GENERAL').toUpperCase() as WhiteboardDiscipline;
  const discipline: WhiteboardDiscipline = VALID_DISCIPLINES.has(disciplineRaw)
    ? disciplineRaw
    : 'GENERAL';

  const rawBlocks = Array.isArray(raw.blocks) ? raw.blocks : [];
  const blocks: WhiteboardBlock[] = [];
  const stepCounter = { current: 1 };

  for (let i = 0; i < rawBlocks.length && blocks.length < 24; i++) {
    const normalized = validateAndNormalizeSingleBlock(rawBlocks[i], i, stepCounter);
    if (normalized) blocks.push(normalized);
  }

  return {
    title: String(raw.title || fallbackTitle).slice(0, 140),
    subjectHint: String(raw.subjectHint || fallbackSubject).slice(0, 80),
    discipline,
    summary: String(raw.summary || '').trim(),
    needsRetake: Boolean(raw.needsRetake),
    retakeReason: raw.retakeReason ? String(raw.retakeReason).trim() : undefined,
    blocks,
  };
}

export async function generateWhiteboardLesson(params: {
  userId: string;
  subjectId?: string | null;
  documentIds?: string[];
  noteIds?: string[];
  prompt: string;
  title?: string;
}) {
  const promptText = params.prompt.trim();
  if (!promptText && (!params.documentIds || params.documentIds.length === 0) && (!params.noteIds || params.noteIds.length === 0)) {
    throw new Error('Describe el tema, problema o adjunta un archivo/foto para explicar en la Pizarra IA.');
  }

  const [entitlements, ctx, docs, notesText, autoSubjectContext] = await Promise.all([
    getUserEntitlements(params.userId),
    getSafeAcademicContext(params.userId, params.subjectId),
    resolveOwnedDocuments(params.userId, params.documentIds || []),
    resolveSelectedNotesText(params.userId, params.noteIds),
    getOwnedSubjectNotesContext(params.userId, params.subjectId, promptText),
  ]);

  const routed = await resolveModelForOperation({
    operationKey: 'explain',
    documents: docs,
    allowedModelTiers: entitlements.features.allowedModelTiers,
  });
  const reservation = await reserveCreditsForOperation(params.userId, 'explain');
  const startedAt = Date.now();
  const activeSubject = params.subjectId
    ? ctx.subjects.find((s) => s.id === params.subjectId)?.name
    : undefined;

  const schemaExample = {
    title: 'Título claro de la explicación',
    subjectHint: activeSubject || 'Matemáticas / Ciencias / General',
    discipline: 'MATH | SCIENCE | HUMANITIES | LANGUAGE | PROGRAMMING | GENERAL',
    summary: 'Síntesis breve de 1-2 frases de lo que aprenderá en la pizarra',
    needsRetake: false,
    retakeReason: '',
    blocks: [
      { id: 'b1', type: 'text', title: 'Planteamiento', content: 'Explicación inicial con notación $a x^2 + b x + c = 0$ si procede.' },
      { id: 'b2', type: 'formula', title: 'Fórmula clave', latex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', displayMode: true, caption: 'Qué representa cada variable' },
      { id: 'b3', type: 'step', stepNumber: 1, title: 'Sustituir datos', explanation: 'Reemplazamos los valores conocidos.', latex: 'x = \\frac{-(-5) \\pm \\sqrt{25 - 24}}{2}', tip: 'Cuidado con el signo menos delante de b.' },
      { id: 'b4', type: 'operation', title: 'Operaciones intermedias', steps: [{ label: 'Simplificar raíz', latex: 'x = \\frac{5 \\pm 1}{2}' }], resultLatex: 'x_1 = 3,\\quad x_2 = 2' },
      { id: 'b5', type: 'chart', chartType: 'function', title: 'Representación gráfica', xLabel: 'x', yLabel: 'f(x)', points: [{ x: 0, y: 6 }, { x: 1, y: 2 }, { x: 2, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 2 }], caption: 'Cortes con el eje X en 2 y 3' },
      { id: 'b6', type: 'diagram', title: 'Mapa de relaciones', nodes: [{ id: 'n1', label: 'Concepto A', detail: 'Base' }, { id: 'n2', label: 'Resultado B', detail: 'Consecuencia' }], edges: [{ from: 'n1', to: 'n2', label: 'implica' }] },
      { id: 'b7', type: 'conclusion', title: 'Solución final', result: 'Las soluciones reales son x = 3 y x = 2.', resultLatex: 'S = \\{2, 3\\}', verification: 'Al sustituir x=2: 2^2 - 5(2) + 6 = 0.', keyRule: 'Comprueba siempre sustituyendo en la ecuación original.' },
    ],
  };

  const fullPrompt = [
    'Actúa como un profesor excelente escribiendo progresivamente en una pizarra interactiva de clase.',
    'Adapta los bloques a la materia real: usa "formula", "operation", "step" y "chart" para matemáticas/física/química/economía; usa "diagram", "text", "step" y "conclusion" para historia/biología/lengua/filosofía; usa "code" si es programación.',
    'REGLAS ESTRICTAS DE LATEX Y CALIDAD:',
    '- Usa LaTeX válido y limpio para KaTeX (por ejemplo \\frac{a}{b}, \\sqrt{x}, \\int_a^b, \\sum_{i=1}^n). NO incluyas delimitadores $$ dentro del campo "latex" (en "text", "explanation" o "content" sí puedes usar $...$ inline).',
    '- Si el estudiante adjuntó una fotografía borrosa, oscura o cortada que impide leer con fiabilidad el enunciado, devuelve "needsRetake": true y explica en "retakeReason" exactamente qué falta o qué foto repetir, SIN inventar datos.',
    '- Incluye entre 4 y 10 bloques ordenados pedagógicamente de lo más básico al resultado final.',
    notesText ? `Apuntes seleccionados:\n${notesText}` : '',
    !notesText && autoSubjectContext ? `Apuntes y diario de aprendizaje del estudiante:\n${autoSubjectContext}` : '',
    promptText ? `Petición o enunciado:\n${promptText.slice(0, 30000)}` : '',
    '',
    'Devuelve EXCLUSIVAMENTE JSON válido siguiendo exactamente este esquema de ejemplo:',
    JSON.stringify(schemaExample),
  ]
    .filter(Boolean)
    .join('\n\n');

  let status: 'SUCCESS' | 'ERROR' = 'SUCCESS';
  let errorCode = '';
  let inputTokens = 0;
  let outputTokens = 0;

  try {
    const res = await routed.adapter.generateText({
      modelKey: routed.model.modelKey,
      systemInstruction: `${buildAcademicSystemHeader(ctx, activeSubject)}\nDevuelve únicamente JSON válido estructurado para renderizar en AIPizarra con KaTeX.`,
      prompt: fullPrompt,
      documents: docs,
      maxOutputTokens: Math.min(Math.max(routed.operation.maxOutputTokens, 3000), routed.model.maxOutputTokens),
      thinkingEffort: 'medium',
      supportsThinking: routed.model.supportsThinking,
      jsonMode: true,
    });

    inputTokens = res.inputTokens;
    outputTokens = res.outputTokens;

    const parsed = parseJsonSafe<Record<string, unknown>>(res.text);
    const lesson = validateAndNormalizeWhiteboardLesson(
      parsed,
      params.title || (promptText ? promptText.slice(0, 80) : 'Pizarra IA'),
      activeSubject || 'General'
    );

    if (!lesson.needsRetake && lesson.blocks.length === 0) {
      lesson.blocks.push({
        id: 'wb-fallback-1',
        type: 'text',
        title: 'Explicación',
        content: lesson.summary || res.text.slice(0, 2000),
      });
    }

    const [created] = await db
      .insert(aiGeneratedMaterials)
      .values({
        userId: params.userId,
        subjectId: params.subjectId || null,
        sourceDocumentId: docs[0]?.id || null,
        materialType: 'WHITEBOARD',
        title: lesson.title,
        payload: {
          lesson,
          modelUsed: routed.model.modelKey,
        },
      })
      .returning();

    return {
      material: created,
      lesson,
      creditsCharged: reservation.creditCost,
      creditsRemaining: reservation.creditsAfterDebit,
      modelUsed: routed.model.modelKey,
    };
  } catch (err) {
    status = 'ERROR';
    errorCode = (err as { code?: string })?.code || 'WHITEBOARD_ERROR';
    throw err;
  } finally {
    await finalizeReservation(reservation, {
      refund: status === 'ERROR',
      reason: status === 'ERROR' ? `Error generando pizarra (${errorCode})` : undefined,
    });
    await recordUsageAndEvaluateBudget({
      userId: params.userId,
      operationKey: 'explain',
      providerKey: routed.providerKey,
      modelKey: routed.model.modelKey,
      inputCostPer1mUsd: routed.model.inputCostPer1mUsd,
      outputCostPer1mUsd: routed.model.outputCostPer1mUsd,
      inputTokens,
      outputTokens,
      creditsCharged: status === 'ERROR' ? 0 : reservation.creditCost,
      latencyMs: Date.now() - startedAt,
      status,
      errorCode,
    });
  }
}

export async function analyzeDailyLogPhoto(params: {
  userId: string;
  subjectId?: string | null;
  documentIds?: string[];
  draftText?: string;
}) {
  const docs = await resolveOwnedDocuments(params.userId, params.documentIds || []);
  const draftText = String(params.draftText || '').trim();
  if (docs.length === 0 && !draftText) {
    throw new Error('Adjunta al menos una foto/documento o escribe un borrador para analizar.');
  }

  const [entitlements, ctx] = await Promise.all([
    getUserEntitlements(params.userId),
    getSafeAcademicContext(params.userId, params.subjectId),
  ]);

  const routed = await resolveModelForOperation({
    operationKey: 'explain',
    documents: docs,
    allowedModelTiers: entitlements.features.allowedModelTiers,
  });
  const reservation = await reserveCreditsForOperation(params.userId, 'explain');
  const startedAt = Date.now();
  const activeSubject = params.subjectId
    ? ctx.subjects.find((s) => s.id === params.subjectId)?.name
    : undefined;

  const prompt = [
    'Analiza las fotos o documentos de clase del estudiante (apuntes, pizarra, ficha, ejercicios) y su borrador.',
    'Si alguna foto está demasiado borrosa o ilegible para transcribirla con seguridad, indica needsRetake=true y retakeReason sin inventar contenido.',
    draftText ? `Borrador del estudiante:\n${draftText}` : '',
    'Devuelve exclusivamente JSON válido con este formato:',
    JSON.stringify({
      needsRetake: false,
      retakeReason: '',
      suggestedTitle: 'Título conciso del tema visto hoy en clase',
      extractedExplanation: 'Resumen estructurado y editable de lo trabajado hoy en clase, conservando definiciones, ejemplos y fórmulas clave ($...$).',
      suggestedTopics: ['Tema 1', 'Concepto 2', 'Fórmula 3'],
    }),
  ]
    .filter(Boolean)
    .join('\n\n');

  let status: 'SUCCESS' | 'ERROR' = 'SUCCESS';
  let errorCode = '';
  let inputTokens = 0;
  let outputTokens = 0;

  try {
    const res = await routed.adapter.generateText({
      modelKey: routed.model.modelKey,
      systemInstruction: `${buildAcademicSystemHeader(ctx, activeSubject)}\nTranscribe y organiza apuntes reales de clase de forma fiel, clara y editable en español.`,
      prompt,
      documents: docs,
      maxOutputTokens: Math.min(routed.operation.maxOutputTokens, routed.model.maxOutputTokens),
      thinkingEffort: 'low',
      supportsThinking: routed.model.supportsThinking,
      jsonMode: true,
    });

    inputTokens = res.inputTokens;
    outputTokens = res.outputTokens;

    const parsed = parseJsonSafe<{
      needsRetake?: boolean;
      retakeReason?: string;
      suggestedTitle?: string;
      extractedExplanation?: string;
      suggestedTopics?: string[];
    }>(res.text);

    return {
      needsRetake: Boolean(parsed.needsRetake),
      retakeReason: String(parsed.retakeReason || ''),
      suggestedTitle: String(parsed.suggestedTitle || '').slice(0, 120),
      extractedExplanation: String(parsed.extractedExplanation || '').trim(),
      suggestedTopics: Array.isArray(parsed.suggestedTopics)
        ? parsed.suggestedTopics.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
        : [],
      creditsCharged: reservation.creditCost,
      creditsRemaining: reservation.creditsAfterDebit,
      modelUsed: routed.model.modelKey,
    };
  } catch (err) {
    status = 'ERROR';
    errorCode = (err as { code?: string })?.code || 'DAILY_LOG_OCR_ERROR';
    throw err;
  } finally {
    await finalizeReservation(reservation, {
      refund: status === 'ERROR',
      reason: status === 'ERROR' ? `Error analizando apuntes (${errorCode})` : undefined,
    });
    await recordUsageAndEvaluateBudget({
      userId: params.userId,
      operationKey: 'explain',
      providerKey: routed.providerKey,
      modelKey: routed.model.modelKey,
      inputCostPer1mUsd: routed.model.inputCostPer1mUsd,
      outputCostPer1mUsd: routed.model.outputCostPer1mUsd,
      inputTokens,
      outputTokens,
      creditsCharged: status === 'ERROR' ? 0 : reservation.creditCost,
      latencyMs: Date.now() - startedAt,
      status,
      errorCode,
    });
  }
}
