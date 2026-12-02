import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiConversations,
  aiMessages,
  profiles,
  studyRoomChallenges,
  studyRoomMaterials,
  studyRoomMessages,
  studyRoomTasks,
  studyRoomWhiteboardStates,
  studyRooms,
  uploadedFiles,
} from '../../db/schema.ts';
import {
  finalizeReservation,
  reserveCreditsForOperation,
} from '../ai/AICreditService.ts';
import { resolveModelForOperation } from '../ai/AIModelRouter.ts';
import { recordUsageAndEvaluateBudget } from '../ai/AIUsageService.ts';
import {
  parseJsonSafe,
  validateAndNormalizeSingleBlock,
  validateAndNormalizeWhiteboardLesson,
  VALID_DISCIPLINES,
} from '../ai/MyStudentAIEngine.ts';
import type {
  AIChatHistoryItem,
  AIOperationKey,
  ResolvedDocumentInput,
  WhiteboardBlock,
  WhiteboardDiscipline,
  WhiteboardLesson,
} from '../ai/types.ts';
import { getUserEntitlements } from '../billing/PlanEntitlementService.ts';
import { broadcastToRoom } from '../realtime.ts';
import { getSmartStudySchemaStatus } from '../smartStudySchema.ts';
import { getSupabaseAdminClient } from '../supabase-admin.ts';
import type { RoomChallengeQuestion } from '../../types/studyRooms.ts';

export type RoomAIMode =
  | 'TUTOR'
  | 'WHITEBOARD'
  | 'SUMMARY'
  | 'PROPOSE_CHALLENGE'
  | 'PROPOSE_TASKS';

const ROOM_STORAGE_BUCKET = 'mystudent-room-materials';

async function downloadRoomMaterialFromSupabase(storagePath: string): Promise<string | undefined> {
  const admin = getSupabaseAdminClient();
  if (!admin || !storagePath) return undefined;
  try {
    const { data, error } = await admin.storage.from(ROOM_STORAGE_BUCKET).download(storagePath);
    if (error || !data) return undefined;
    const arrBuf = await data.arrayBuffer();
    return Buffer.from(arrBuf).toString('base64');
  } catch {
    return undefined;
  }
}

/**
 * Strictly isolated document loader for Study Rooms.
 * ONLY reads materials belonging to `roomId` — never accesses private personal files or notes.
 */
export async function resolveRoomMaterialsForAI(
  roomId: string,
  materialIds: string[]
): Promise<{ docs: ResolvedDocumentInput[]; matTitles: string[] }> {
  const cleanIds = Array.from(new Set(materialIds.filter(Boolean))).slice(0, 5);
  if (cleanIds.length === 0) {
    return { docs: [], matTitles: [] };
  }

  const mats = await db
    .select()
    .from(studyRoomMaterials)
    .where(and(eq(studyRoomMaterials.roomId, roomId), inArray(studyRoomMaterials.id, cleanIds)));

  const fileIds = mats.map((m) => m.uploadedFileId).filter((id): id is string => Boolean(id));
  const fileMap = new Map<string, string>();
  if (fileIds.length > 0) {
    const fRows = await db
      .select({ id: uploadedFiles.id, dataBase64: uploadedFiles.dataBase64 })
      .from(uploadedFiles)
      .where(inArray(uploadedFiles.id, fileIds));
    for (const f of fRows) {
      fileMap.set(f.id, f.dataBase64);
    }
  }

  const docs: ResolvedDocumentInput[] = [];
  const matTitles: string[] = [];

  for (const m of mats) {
    matTitles.push(m.title || m.fileName);
    let dataBase64 = m.uploadedFileId ? fileMap.get(m.uploadedFileId) : undefined;
    if (!dataBase64 && m.storagePath) {
      dataBase64 = await downloadRoomMaterialFromSupabase(m.storagePath);
    }
    docs.push({
      id: m.id,
      fileName: m.fileName,
      mimeType: m.mimeType,
      extractedText: m.extractedText || '',
      dataBase64,
    });
  }

  return { docs, matTitles };
}

/**
 * Strictly isolated room context builder.
 * ZERO access to personal user notes, personal exams, grades, personal files, or private DMs.
 */
export async function getRoomIsolatedAIContext(roomId: string) {
  const [roomRows, materialsRows, recentChatRows, wbRows, challengeRows, taskRows] =
    await Promise.all([
      db.select().from(studyRooms).where(eq(studyRooms.id, roomId)).limit(1),
      db
        .select({
          id: studyRoomMaterials.id,
          title: studyRoomMaterials.title,
          fileName: studyRoomMaterials.fileName,
          sourceType: studyRoomMaterials.sourceType,
          extractedText: studyRoomMaterials.extractedText,
        })
        .from(studyRoomMaterials)
        .where(eq(studyRoomMaterials.roomId, roomId))
        .orderBy(desc(studyRoomMaterials.createdAt))
        .limit(8),
      db
        .select({
          id: studyRoomMessages.id,
          senderType: studyRoomMessages.senderType,
          content: studyRoomMessages.content,
          createdAt: studyRoomMessages.createdAt,
          senderName: profiles.displayName,
        })
        .from(studyRoomMessages)
        .leftJoin(profiles, eq(studyRoomMessages.senderId, profiles.id))
        .where(and(eq(studyRoomMessages.roomId, roomId), eq(studyRoomMessages.isDeleted, false)))
        .orderBy(desc(studyRoomMessages.createdAt))
        .limit(18),
      db
        .select()
        .from(studyRoomWhiteboardStates)
        .where(eq(studyRoomWhiteboardStates.roomId, roomId))
        .limit(1),
      db
        .select({
          id: studyRoomChallenges.id,
          title: studyRoomChallenges.title,
          mode: studyRoomChallenges.mode,
          status: studyRoomChallenges.status,
        })
        .from(studyRoomChallenges)
        .where(eq(studyRoomChallenges.roomId, roomId))
        .orderBy(desc(studyRoomChallenges.createdAt))
        .limit(5),
      db
        .select({
          id: studyRoomTasks.id,
          title: studyRoomTasks.title,
          status: studyRoomTasks.status,
          priority: studyRoomTasks.priority,
        })
        .from(studyRoomTasks)
        .where(eq(studyRoomTasks.roomId, roomId))
        .orderBy(desc(studyRoomTasks.createdAt))
        .limit(8),
    ]);

  const room = roomRows[0];
  if (!room) {
    throw new Error('Sala de estudio no encontrada.');
  }

  let sharedConvId = room.sharedAiConversationId;
  if (!sharedConvId) {
    const [createdConv] = await db
      .insert(aiConversations)
      .values({
        userId: room.creatorId,
        subjectId: null,
        title: `Sala: ${room.name}`,
        mode: 'TUTOR',
        educationLevel: room.educationLevel || '',
        course: '',
      })
      .returning();
    sharedConvId = createdConv.id;
    await db
      .update(studyRooms)
      .set({ sharedAiConversationId: sharedConvId, updatedAt: new Date() })
      .where(eq(studyRooms.id, roomId));
  }

  const wb = wbRows[0] || null;
  const wbElements = (wb?.elementsJson || []) as Array<Record<string, unknown>>;
  const wbTextItems = wbElements
    .map((el) => {
      const t = String(el.type || '');
      if (t === 'text' || t === 'sticky') return `[${t}] ${String(el.text || '').slice(0, 220)}`;
      if (t === 'formula') return `[formula] $$${String(el.latex || '').slice(0, 220)}$$`;
      return '';
    })
    .filter(Boolean)
    .slice(0, 25);

  const aiLesson = wb?.aiBlocksJson as WhiteboardLesson | null;
  const wbAiSummary = aiLesson?.title
    ? `Lección actual en Pizarra IA: "${aiLesson.title}" (${aiLesson.blocks?.length || 0} bloques). ${aiLesson.summary || ''}`
    : '';

  const materialsSnippet = materialsRows
    .map((m) => {
      const excerpt = (m.extractedText || '').trim().slice(0, 1400);
      return `- [${m.sourceType}] ${m.title} (${m.fileName})${excerpt ? `\n  Extracto: ${excerpt}` : ''}`;
    })
    .join('\n')
    .slice(0, 9000);

  const chatSnippet = recentChatRows
    .slice()
    .reverse()
    .map((m) => `${m.senderType === 'SYSTEM' ? 'Sistema' : m.senderName || 'Estudiante'}: ${m.content.slice(0, 280)}`)
    .join('\n')
    .slice(0, 4500);

  return {
    room,
    sharedConvId,
    wbVersion: wb?.version || 1,
    contextSummaryText: [
      `Sala colaborativa: "${room.name}"`,
      `Asignatura / tema de la sala: ${room.subjectLabel || 'General'}${room.topic ? ` · ${room.topic}` : ''}`,
      room.educationLevel ? `Nivel educativo de referencia: ${room.educationLevel}` : '',
      `Idioma preferido: ${room.language || 'es'}`,
      materialsSnippet ? `Materiales compartidos en esta sala:\n${materialsSnippet}` : '',
      wbAiSummary,
      wbTextItems.length > 0 ? `Notas/fórmulas escritas en la pizarra compartida:\n${wbTextItems.join('\n')}` : '',
      challengeRows.length > 0
        ? `Retos recientes en la sala: ${challengeRows.map((c) => `${c.title} (${c.status})`).join('; ')}`
        : '',
      taskRows.length > 0
        ? `Tareas compartidas en la sala: ${taskRows.map((t) => `${t.title} [${t.status}]`).join('; ')}`
        : '',
      chatSnippet ? `Mensajes recientes del chat de sala:\n${chatSnippet}` : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
  };
}

function buildRoomSystemHeader(roomName: string, subjectLabel: string, topic: string, language: string) {
  return [
    'Eres MyStudent AI trabajando en modo GRUPAL dentro de una Sala de Estudio colaborativa de MyStudent.',
    `Sala actual: "${roomName}" · Materia: ${subjectLabel || 'General'}${topic ? ` · Tema: ${topic}` : ''}.`,
    `Idioma principal: ${language || 'es'}.`,
    'Reglas obligatorias de privacidad, seguridad y pedagogía:',
    '- Usa ÚNICAMENTE los materiales compartidos voluntariamente en esta sala, la pizarra de esta sala y el historial de esta sala.',
    '- Nunca reveles ni inventes datos personales privados, calificaciones, correos o apuntes externos de ningún participante.',
    '- No resuelvas trabajos para copiar sin explicar: guía al grupo paso a paso para que todos comprendan.',
    '- Para fórmulas matemáticas usa sintaxis KaTeX limpia ($...$ inline o $$...$$ en bloque).',
    '- No generes HTML ni código ejecutable en el texto.',
  ].join('\n');
}

function inferRoomAIMode(message: string, requestedMode?: string): RoomAIMode {
  const req = String(requestedMode || '').toUpperCase();
  if (
    req === 'TUTOR' ||
    req === 'WHITEBOARD' ||
    req === 'SUMMARY' ||
    req === 'PROPOSE_CHALLENGE' ||
    req === 'PROPOSE_TASKS'
  ) {
    return req as RoomAIMode;
  }
  const text = message.toLowerCase();
  if (/\b(prop[oó]n|crea|genera).*(reto|quiz|cuestionario|ejercicio\s+grupal|desaf[ií]o)\b/i.test(text)) {
    return 'PROPOSE_CHALLENGE';
  }
  if (/\b(sugiere|prop[oó]n|organiza|crea).*(tareas?|objetivos?|plan\s+de\s+sala)\b/i.test(text)) {
    return 'PROPOSE_TASKS';
  }
  if (/\b(res[uú]me|resumen|s[ií]ntesis|sintetiza|conclusiones\s+de\s+la\s+sala)\b/i.test(text)) {
    return 'SUMMARY';
  }
  if (
    /\b(pizarra|explica\s+en\s+pizarra|paso\s+a\s+paso|resuelve|ecuaci[oó]n|integral|derivada|gr[aá]fico|diagrama|esquema|f[oó]rmula)\b/i.test(
      text
    )
  ) {
    return 'WHITEBOARD';
  }
  return 'TUTOR';
}

export async function listRoomAIMessages(roomId: string, limit = 60) {
  const { sharedConvId } = await getRoomIsolatedAIContext(roomId);
  const rows = await db
    .select({
      id: aiMessages.id,
      conversationId: aiMessages.conversationId,
      userId: aiMessages.userId,
      authorName: profiles.displayName,
      role: aiMessages.role,
      content: aiMessages.content,
      attachmentNames: aiMessages.attachmentNames,
      modelUsed: aiMessages.modelUsed,
      intent: aiMessages.intent,
      structuredPayload: aiMessages.structuredPayload,
      creditsCharged: aiMessages.creditsCharged,
      status: aiMessages.status,
      errorMessage: aiMessages.errorMessage,
      createdAt: aiMessages.createdAt,
    })
    .from(aiMessages)
    .leftJoin(profiles, eq(aiMessages.userId, profiles.id))
    .where(eq(aiMessages.conversationId, sharedConvId))
    .orderBy(asc(aiMessages.createdAt))
    .limit(limit);

  return rows.map((r) => ({
    ...r,
    authorName: r.role === 'assistant' ? 'MyStudent AI' : r.authorName || 'Estudiante',
  }));
}

export async function streamRoomAIChat(params: {
  roomId: string;
  requesterUserId: string;
  requesterDisplayName: string;
  message: string;
  mode?: string;
  materialIds?: string[];
  signal: AbortSignal;
  onMeta: (meta: {
    conversationId: string;
    userMessageId: string;
    mode: RoomAIMode;
    modelUsed: string;
    creditsCharged: number;
    creditsRemaining: number;
  }) => void;
  onDelta: (delta: string) => void;
  onWhiteboardLesson?: (lesson: WhiteboardLesson, wbVersion: number) => void;
  onStructuredPayload?: (payload: Record<string, unknown>) => void;
}) {
  const promptText = params.message.trim();
  const matIds = Array.isArray(params.materialIds) ? params.materialIds : [];
  if (!promptText && matIds.length === 0) {
    throw new Error('Escribe una consulta o selecciona un material de la sala.');
  }

  const effectivePrompt = promptText || 'Analiza el material compartido y explícalo al grupo.';
  const aiMode = inferRoomAIMode(effectivePrompt, params.mode);

  const [roomCtx, { docs, matTitles }, schemaStatus, entitlements] = await Promise.all([
    getRoomIsolatedAIContext(params.roomId),
    resolveRoomMaterialsForAI(params.roomId, matIds),
    getSmartStudySchemaStatus(),
    getUserEntitlements(params.requesterUserId),
  ]);

  const operationKey: AIOperationKey =
    aiMode === 'WHITEBOARD'
      ? 'explain'
      : aiMode === 'SUMMARY'
      ? 'summarize_short'
      : aiMode === 'PROPOSE_CHALLENGE'
      ? 'test'
      : aiMode === 'PROPOSE_TASKS'
      ? 'study_plan'
      : 'chat';

  const routed = await resolveModelForOperation({
    operationKey,
    documents: docs,
    allowedModelTiers: entitlements.features.allowedModelTiers,
  });

  const reservation = await reserveCreditsForOperation(params.requesterUserId, operationKey);
  const startedAt = Date.now();

  const insertUserValues: Record<string, unknown> = {
    conversationId: roomCtx.sharedConvId,
    userId: params.requesterUserId,
    role: 'user',
    content: effectivePrompt,
    attachmentIds: docs.map((d) => d.id),
    attachmentNames: matTitles,
    operationKey,
  };
  if (schemaStatus.aiMessagesExtended) {
    insertUserValues.intent = aiMode;
  }

  const [userMsg] = await db
    .insert(aiMessages)
    .values(insertUserValues as typeof aiMessages.$inferInsert)
    .returning();

  broadcastToRoom(params.roomId, {
    type: 'room:ai:user_message',
    payload: {
      roomId: params.roomId,
      message: {
        id: userMsg.id,
        conversationId: roomCtx.sharedConvId,
        userId: params.requesterUserId,
        authorName: params.requesterDisplayName,
        role: 'user',
        content: userMsg.content,
        attachmentNames: matTitles,
        modelUsed: '',
        intent: aiMode,
        structuredPayload: {},
        creditsCharged: 0,
        status: 'COMPLETED',
        createdAt: userMsg.createdAt.toISOString(),
      },
    },
  });

  params.onMeta({
    conversationId: roomCtx.sharedConvId,
    userMessageId: userMsg.id,
    mode: aiMode,
    modelUsed: routed.model.modelKey,
    creditsCharged: reservation.creditCost,
    creditsRemaining: reservation.creditsAfterDebit,
  });

  const previousRows = await db
    .select({ role: aiMessages.role, content: aiMessages.content, status: aiMessages.status })
    .from(aiMessages)
    .where(eq(aiMessages.conversationId, roomCtx.sharedConvId))
    .orderBy(desc(aiMessages.createdAt))
    .limit(12);

  const history: AIChatHistoryItem[] = previousRows
    .reverse()
    .filter((m) => m.status === 'COMPLETED' && m.content.trim().length > 0)
    .map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    }));

  const systemHeader = buildRoomSystemHeader(
    roomCtx.room.name,
    roomCtx.room.subjectLabel,
    roomCtx.room.topic,
    roomCtx.room.language
  );

  let fullReply = '';
  let inputTokens = 0;
  let outputTokens = 0;
  let aborted = false;
  let streamStatus: 'SUCCESS' | 'ERROR' | 'ABORTED' = 'SUCCESS';
  let errorCode = '';
  let errorMsg = '';
  let structuredPayload: Record<string, unknown> | undefined;

  const streamId = `ai-${Date.now()}`;

  try {
    if (aiMode === 'WHITEBOARD') {
      const wbSystemInstruction = [
        systemHeader,
        'Modo Pizarra Colaborativa en streaming (NDJSON).',
        'DEBES emitir ÚNICAMENTE líneas JSON válidas (NDJSON), una por línea, sin ```json ni texto fuera:',
        '1) {"kind":"meta","title":"Título","subjectHint":"Materia","discipline":"MATH|SCIENCE|HUMANITIES|LANGUAGE|PROGRAMMING|GENERAL","summary":"Resumen 1 frase","needsRetake":false,"retakeReason":""}',
        '2) Entre 4 y 8 líneas {"kind":"block","block":{...}} usando tipos: text, formula, step, operation, chart, diagram, code, conclusion.',
        '3) {"kind":"summary","text":"Explicación breve para el chat grupal indicando lo que se ha escrito en la pizarra."}',
      ].join('\n');

      const wbPrompt = [
        roomCtx.contextSummaryText,
        `Petición de ${params.requesterDisplayName} para la pizarra compartida:\n${effectivePrompt}`,
      ].join('\n\n');

      let ndjsonBuffer = '';
      let rawStreamText = '';
      let wbMeta: Omit<WhiteboardLesson, 'blocks'> = {
        title: effectivePrompt.slice(0, 80) || 'Explicación en pizarra de sala',
        subjectHint: roomCtx.room.subjectLabel || 'General',
        discipline: 'GENERAL',
        summary: '',
        needsRetake: false,
        retakeReason: '',
      };
      const streamedBlocks: WhiteboardBlock[] = [];
      const stepCounter = { current: 1 };

      const processLine = (rawLine: string) => {
        const trimmed = rawLine.trim();
        if (!trimmed || trimmed.startsWith('```')) return;
        try {
          const obj = JSON.parse(trimmed.replace(/,\s*$/, '')) as Record<string, unknown>;
          const kind = String(obj.kind || '').toLowerCase();
          if (kind === 'meta') {
            const disc = String(obj.discipline || 'GENERAL').toUpperCase() as WhiteboardDiscipline;
            wbMeta = {
              title: String(obj.title || wbMeta.title).slice(0, 140),
              subjectHint: String(obj.subjectHint || wbMeta.subjectHint).slice(0, 80),
              discipline: VALID_DISCIPLINES.has(disc) ? disc : 'GENERAL',
              summary: String(obj.summary || '').trim(),
              needsRetake: Boolean(obj.needsRetake),
              retakeReason: obj.retakeReason ? String(obj.retakeReason).trim() : '',
            };
          } else if (kind === 'block' || (typeof obj.type === 'string' && !kind)) {
            const rawBlock = kind === 'block' ? obj.block : obj;
            const norm = validateAndNormalizeSingleBlock(rawBlock, streamedBlocks.length, stepCounter);
            if (norm) streamedBlocks.push(norm);
          } else if (kind === 'summary' && typeof obj.text === 'string' && obj.text.trim()) {
            const chunk = String(obj.text);
            fullReply += (fullReply ? '\n' : '') + chunk;
            params.onDelta(chunk);
            broadcastToRoom(params.roomId, {
              type: 'room:ai:delta',
              payload: { roomId: params.roomId, streamId, delta: chunk },
            });
          }
        } catch {
          // handled at end fallback
        }
      };

      const result = await routed.adapter.generateStream(
        {
          modelKey: routed.model.modelKey,
          systemInstruction: wbSystemInstruction,
          prompt: wbPrompt,
          history,
          documents: docs,
          maxOutputTokens: Math.min(Math.max(routed.operation.maxOutputTokens, 3000), routed.model.maxOutputTokens),
          thinkingEffort: routed.model.tier === 'ADVANCED' ? 'medium' : 'low',
          supportsThinking: routed.model.supportsThinking,
          signal: params.signal,
        },
        (delta) => {
          rawStreamText += delta;
          ndjsonBuffer += delta;
          const lines = ndjsonBuffer.split('\n');
          ndjsonBuffer = lines.pop() || '';
          for (const l of lines) processLine(l);
        }
      );

      if (!rawStreamText && result.text) {
        rawStreamText = result.text;
        ndjsonBuffer = result.text;
      }
      if (ndjsonBuffer.trim()) processLine(ndjsonBuffer);

      inputTokens = result.inputTokens;
      outputTokens = result.outputTokens;
      if (params.signal.aborted) {
        aborted = true;
        streamStatus = 'ABORTED';
      }

      if (streamedBlocks.length === 0 && rawStreamText.trim()) {
        try {
          const parsedMonolithic = parseJsonSafe<Record<string, unknown>>(rawStreamText);
          const normLesson = validateAndNormalizeWhiteboardLesson(
            parsedMonolithic,
            wbMeta.title,
            wbMeta.subjectHint
          );
          wbMeta = {
            title: normLesson.title,
            subjectHint: normLesson.subjectHint,
            discipline: normLesson.discipline,
            summary: normLesson.summary,
            needsRetake: normLesson.needsRetake,
            retakeReason: normLesson.retakeReason,
          };
          streamedBlocks.push(...normLesson.blocks);
        } catch {
          streamedBlocks.push({
            id: `wb-room-${Date.now()}`,
            type: 'text',
            title: wbMeta.title,
            content: rawStreamText.trim().slice(0, 3500),
          });
        }
      }

      const finalLesson: WhiteboardLesson = { ...wbMeta, blocks: streamedBlocks };
      if (!fullReply.trim()) {
        fullReply = `He escrito en la pizarra colaborativa: **${finalLesson.title}**${
          finalLesson.summary ? `\n\n${finalLesson.summary}` : ''
        }`;
        params.onDelta(fullReply);
      }

      let nextVersion = roomCtx.wbVersion;
      if (finalLesson.blocks.length > 0 && !finalLesson.needsRetake) {
        const [updatedWb] = await db
          .update(studyRoomWhiteboardStates)
          .set({
            aiBlocksJson: finalLesson as unknown as Record<string, unknown>,
            version: roomCtx.wbVersion + 1,
            updatedBy: params.requesterUserId,
            updatedAt: new Date(),
          })
          .where(eq(studyRoomWhiteboardStates.roomId, params.roomId))
          .returning();

        nextVersion = updatedWb?.version || roomCtx.wbVersion + 1;
        params.onWhiteboardLesson?.(finalLesson, nextVersion);
        broadcastToRoom(params.roomId, {
          type: 'room:wb:update',
          payload: {
            roomId: params.roomId,
            version: nextVersion,
            aiBlocksJson: finalLesson,
            updatedBy: params.requesterUserId,
            updatedByName: 'MyStudent AI',
          },
        });
      }

      structuredPayload = {
        kind: 'WHITEBOARD',
        lesson: finalLesson,
        whiteboardVersion: nextVersion,
      };
      params.onStructuredPayload?.(structuredPayload);
    } else if (aiMode === 'PROPOSE_CHALLENGE') {
      const challengePrompt = [
        roomCtx.contextSummaryText,
        `El estudiante ${params.requesterDisplayName} solicita proponer un reto grupal sobre: ${effectivePrompt}`,
        'Devuelve exclusivamente JSON válido con esta estructura exacta (sin markdown):',
        JSON.stringify({
          title: 'string (título del reto)',
          mode: 'COLLABORATIVE | INDIVIDUAL | TEAM',
          subjectTopic: 'string',
          prompt: 'string (objetivo breve para el grupo)',
          questionsJson: [
            {
              index: 0,
              type: 'MULTIPLE_CHOICE | SHORT_ANSWER',
              prompt: 'string',
              options: ['A', 'B', 'C', 'D'],
              expectedAnswer: 'string (respuesta exacta esperada)',
              concept: 'string',
            },
          ],
        }),
      ].join('\n\n');

      const res = await routed.adapter.generateText({
        modelKey: routed.model.modelKey,
        systemInstruction: `${systemHeader}\nGenera entre 4 y 6 preguntas equilibradas adaptadas exclusivamente al contexto de la sala. Devuelve solo JSON válido.`,
        prompt: challengePrompt,
        documents: docs,
        maxOutputTokens: Math.min(routed.operation.maxOutputTokens, routed.model.maxOutputTokens),
        thinkingEffort: 'low',
        supportsThinking: routed.model.supportsThinking,
        jsonMode: true,
      });

      inputTokens = res.inputTokens;
      outputTokens = res.outputTokens;
      const parsed = parseJsonSafe<Record<string, unknown>>(res.text);
      const rawQs = Array.isArray(parsed.questionsJson) ? parsed.questionsJson : [];
      const normalizedQs: RoomChallengeQuestion[] = rawQs.slice(0, 8).map((q, idx) => {
        const item = q as Record<string, unknown>;
        const qType = item.type === 'SHORT_ANSWER' ? 'SHORT_ANSWER' : 'MULTIPLE_CHOICE';
        return {
          index: idx,
          type: qType,
          prompt: String(item.prompt || `Pregunta ${idx + 1}`).slice(0, 500),
          options:
            qType === 'MULTIPLE_CHOICE' && Array.isArray(item.options)
              ? item.options.map((o) => String(o)).slice(0, 5)
              : [],
          expectedAnswer: String(item.expectedAnswer || '').slice(0, 300),
          concept: String(item.concept || 'Concepto clave').slice(0, 80),
        };
      });

      const draft = {
        title: String(parsed.title || 'Reto colaborativo de sala').slice(0, 120),
        mode: ['COLLABORATIVE', 'INDIVIDUAL', 'TEAM'].includes(String(parsed.mode).toUpperCase())
          ? (String(parsed.mode).toUpperCase() as 'COLLABORATIVE' | 'INDIVIDUAL' | 'TEAM')
          : 'COLLABORATIVE',
        subjectTopic: String(parsed.subjectTopic || roomCtx.room.subjectLabel || 'General').slice(0, 80),
        prompt: String(parsed.prompt || 'Completen las preguntas para consolidar el tema.').slice(0, 400),
        questionsJson: normalizedQs,
      };

      fullReply = `He preparado la propuesta de reto **${draft.title}** (${draft.questionsJson.length} preguntas). Confirma abajo si quieres publicarlo en la sala para todos.`;
      structuredPayload = { kind: 'CHALLENGE_PROPOSAL', draft };
      params.onDelta(fullReply);
      params.onStructuredPayload?.(structuredPayload);
    } else if (aiMode === 'PROPOSE_TASKS') {
      const tasksPrompt = [
        roomCtx.contextSummaryText,
        `El estudiante ${params.requesterDisplayName} pide sugerir tareas u objetivos compartidos: ${effectivePrompt}`,
        'Devuelve exclusivamente JSON válido con esta estructura:',
        JSON.stringify({
          summaryNote: 'string',
          tasks: [
            {
              title: 'string',
              description: 'string',
              priority: 'LOW | MEDIUM | HIGH',
            },
          ],
        }),
      ].join('\n\n');

      const res = await routed.adapter.generateText({
        modelKey: routed.model.modelKey,
        systemInstruction: `${systemHeader}\nSugiere entre 3 y 5 tareas concretas y accionables para avanzar en grupo. Devuelve solo JSON válido.`,
        prompt: tasksPrompt,
        documents: docs,
        maxOutputTokens: Math.min(routed.operation.maxOutputTokens, routed.model.maxOutputTokens),
        thinkingEffort: 'low',
        supportsThinking: routed.model.supportsThinking,
        jsonMode: true,
      });

      inputTokens = res.inputTokens;
      outputTokens = res.outputTokens;
      const parsed = parseJsonSafe<{
        summaryNote?: string;
        tasks?: Array<{ title?: string; description?: string; priority?: string }>;
      }>(res.text);

      const tasksDraft = (Array.isArray(parsed.tasks) ? parsed.tasks : []).slice(0, 6).map((t) => ({
        title: String(t.title || 'Objetivo de estudio').slice(0, 140),
        description: String(t.description || '').slice(0, 400),
        priority: ['LOW', 'MEDIUM', 'HIGH'].includes(String(t.priority || '').toUpperCase())
          ? String(t.priority).toUpperCase()
          : 'MEDIUM',
      }));

      fullReply =
        parsed.summaryNote ||
        `He preparado ${tasksDraft.length} objetivos propuestos para la sala. Revisa y confirma cuáles quieres añadir a las tareas compartidas.`;
      structuredPayload = { kind: 'TASKS_PROPOSAL', tasks: tasksDraft };
      params.onDelta(fullReply);
      params.onStructuredPayload?.(structuredPayload);
    } else {
      const modePrefix =
        aiMode === 'SUMMARY'
          ? 'Elabora un resumen estructurado claro de lo trabajado en la sala (chat, pizarra y materiales compartidos en esta sala) respondiendo a:'
          : `Consulta grupal de ${params.requesterDisplayName}:`;

      const fullPrompt = `${roomCtx.contextSummaryText}\n\n${modePrefix}\n${effectivePrompt}`;

      const result = await routed.adapter.generateStream(
        {
          modelKey: routed.model.modelKey,
          systemInstruction: systemHeader,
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
          broadcastToRoom(params.roomId, {
            type: 'room:ai:delta',
            payload: { roomId: params.roomId, streamId, delta },
          });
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
      errorMsg = err instanceof Error ? err.message : 'Error al generar respuesta grupal de IA.';
    }
  } finally {
    const hasContent = fullReply.trim().length > 0;
    const shouldRefund = streamStatus === 'ERROR' || (streamStatus === 'ABORTED' && !hasContent);
    await finalizeReservation(reservation, {
      refund: shouldRefund,
      reason:
        streamStatus === 'ERROR'
          ? `Reembolso IA sala (${errorCode})`
          : 'Reembolso por cancelación antes de respuesta en sala',
    });

    await recordUsageAndEvaluateBudget({
      userId: params.requesterUserId,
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
    streamStatus === 'ERROR' || (streamStatus === 'ABORTED' && !fullReply.trim())
      ? 0
      : reservation.creditCost;

  const insertAssistantValues: Record<string, unknown> = {
    conversationId: roomCtx.sharedConvId,
    userId: params.requesterUserId,
    role: 'assistant',
    content: fullReply,
    modelUsed: routed.model.modelKey,
    operationKey,
    creditsCharged: finalCreditsCharged,
    inputTokens,
    outputTokens,
    status:
      streamStatus === 'ERROR' ? 'ERROR' : streamStatus === 'ABORTED' ? 'STOPPED' : 'COMPLETED',
    errorMessage: errorMsg,
  };
  if (schemaStatus.aiMessagesExtended) {
    insertAssistantValues.intent = aiMode;
    insertAssistantValues.structuredPayload = structuredPayload || {};
  }

  const [assistantMsg] = await db
    .insert(aiMessages)
    .values(insertAssistantValues as typeof aiMessages.$inferInsert)
    .returning();

  await db
    .update(aiConversations)
    .set({ lastMessageAt: new Date(), updatedAt: new Date() })
    .where(eq(aiConversations.id, roomCtx.sharedConvId));

  broadcastToRoom(params.roomId, {
    type: 'room:ai:done',
    payload: {
      roomId: params.roomId,
      streamId,
      message: {
        id: assistantMsg.id,
        conversationId: roomCtx.sharedConvId,
        userId: params.requesterUserId,
        authorName: 'MyStudent AI',
        role: 'assistant',
        content: assistantMsg.content,
        attachmentNames: [],
        modelUsed: assistantMsg.modelUsed,
        intent: aiMode,
        structuredPayload: structuredPayload || {},
        creditsCharged: finalCreditsCharged,
        status: assistantMsg.status,
        errorMessage: assistantMsg.errorMessage,
        createdAt: assistantMsg.createdAt.toISOString(),
      },
    },
  });

  if (streamStatus === 'ERROR') {
    const e = new Error(errorMsg) as Error & { code?: string };
    e.code = errorCode;
    throw e;
  }

  return {
    conversationId: roomCtx.sharedConvId,
    assistantMessageId: assistantMsg.id,
    mode: aiMode,
    modelUsed: routed.model.modelKey,
    creditsCharged: finalCreditsCharged,
    aborted,
  };
}

export async function gradeRoomChallengeAttempt(params: {
  requesterUserId: string;
  challengeTitle: string;
  questions: RoomChallengeQuestion[];
  answers: Record<string, string>;
}): Promise<{
  scorePercent: number;
  feedbackByIndex: Record<
    string,
    { isCorrect: boolean; score: number; feedback: string; correctAnswer: string }
  >;
  aiSummary: string;
}> {
  const qs = params.questions || [];
  if (qs.length === 0) {
    return { scorePercent: 100, feedbackByIndex: {}, aiSummary: 'Reto completado.' };
  }

  const feedbackByIndex: Record<
    string,
    { isCorrect: boolean; score: number; feedback: string; correctAnswer: string }
  > = {};

  const shortAnswerIndices: number[] = [];

  for (const q of qs) {
    const key = String(q.index);
    const userAns = String(params.answers[key] || '').trim();
    const expected = String(q.expectedAnswer || '').trim();

    if (q.type === 'MULTIPLE_CHOICE') {
      const isCorrect =
        expected.length > 0 &&
        userAns.toLowerCase() === expected.toLowerCase();
      feedbackByIndex[key] = {
        isCorrect,
        score: isCorrect ? 100 : 0,
        feedback: isCorrect
          ? '¡Correcto! Respuesta exacta.'
          : expected
          ? `La opción correcta era "${expected}". Revisa el concepto: ${q.concept || 'general'}.`
          : 'Respuesta registrada.',
        correctAnswer: expected,
      };
    } else {
      shortAnswerIndices.push(q.index);
    }
  }

  // Evaluate SHORT_ANSWER questions with AI when present
  if (shortAnswerIndices.length > 0) {
    try {
      const entitlements = await getUserEntitlements(params.requesterUserId);
      const routed = await resolveModelForOperation({
        operationKey: 'homework',
        allowedModelTiers: entitlements.features.allowedModelTiers,
      });

      const itemsForAI = shortAnswerIndices.map((idx) => {
        const q = qs.find((x) => x.index === idx)!;
        return {
          index: idx,
          question: q.prompt,
          expectedAnswer: q.expectedAnswer || '',
          concept: q.concept || '',
          studentAnswer: String(params.answers[String(idx)] || '').trim(),
        };
      });

      const res = await routed.adapter.generateText({
        modelKey: routed.model.modelKey,
        systemInstruction:
          'Evalúa respuestas cortas académicas de estudiantes en español de forma justa y pedagógica. Devuelve exclusivamente JSON válido.',
        prompt: [
          `Reto: ${params.challengeTitle}`,
          `Preguntas y respuestas:\n${JSON.stringify(itemsForAI)}`,
          'Devuelve JSON exacto: {"grades":[{"index":0,"isCorrect":true,"score":0-100,"feedback":"explicación breve y clara del acierto o error","correctAnswer":"respuesta modelo"}],"summary":"resumen constructivo de 1-2 frases"}',
        ].join('\n\n'),
        maxOutputTokens: 1400,
        thinkingEffort: 'low',
        supportsThinking: routed.model.supportsThinking,
        jsonMode: true,
      });

      const parsed = parseJsonSafe<{
        grades?: Array<{
          index: number;
          isCorrect: boolean;
          score: number;
          feedback: string;
          correctAnswer: string;
        }>;
        summary?: string;
      }>(res.text);

      for (const g of parsed.grades || []) {
        const k = String(g.index);
        feedbackByIndex[k] = {
          isCorrect: Boolean(g.isCorrect),
          score: Math.max(0, Math.min(100, Math.round(Number(g.score || 0)))),
          feedback: String(g.feedback || '').slice(0, 400),
          correctAnswer: String(g.correctAnswer || '').slice(0, 300),
        };
      }

      const values = Object.values(feedbackByIndex);
      const avg =
        values.length > 0
          ? Math.round(values.reduce((acc, v) => acc + v.score, 0) / values.length)
          : 0;
      return {
        scorePercent: avg,
        feedbackByIndex,
        aiSummary: String(parsed.summary || 'Revisa el detalle por pregunta para consolidar tus puntos débiles.'),
      };
    } catch {
      // Deterministic safe comparison fallback if AI provider key/quota unavailable
      for (const idx of shortAnswerIndices) {
        const q = qs.find((x) => x.index === idx)!;
        const k = String(idx);
        const ans = String(params.answers[k] || '').trim().toLowerCase();
        const exp = String(q.expectedAnswer || '').trim().toLowerCase();
        const isMatch = Boolean(exp && ans && (ans === exp || ans.includes(exp) || exp.includes(ans)));
        feedbackByIndex[k] = {
          isCorrect: isMatch,
          score: isMatch ? 100 : ans ? 40 : 0,
          feedback: isMatch
            ? 'Respuesta alineada con el concepto esperado.'
            : q.expectedAnswer
            ? `Respuesta esperada aproximada: ${q.expectedAnswer}`
            : 'Respuesta registrada.',
          correctAnswer: q.expectedAnswer || '',
        };
      }
    }
  }

  const allValues = Object.values(feedbackByIndex);
  const avgScore =
    allValues.length > 0
      ? Math.round(allValues.reduce((acc, v) => acc + v.score, 0) / allValues.length)
      : 0;

  return {
    scorePercent: avgScore,
    feedbackByIndex,
    aiSummary:
      avgScore >= 80
        ? 'Excelente trabajo. Habéis dominado la mayor parte de los conceptos del reto.'
        : avgScore >= 50
        ? 'Buen avance. Repasad en la pizarra las preguntas marcadas para afianzar el tema.'
        : 'Conviene repasar este tema con MyStudent AI en la pizarra antes de intentar otro reto.',
  };
}
