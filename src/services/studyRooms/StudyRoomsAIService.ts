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
import { executeGatewayStream, executeGatewayText } from '../ai/AIGateway.ts';
import {
  parseJsonSafe,
  validateAndNormalizeSingleBlock,
  validateAndNormalizeWhiteboardLesson,
  VALID_DISCIPLINES,
} from '../ai/MyStudentAIEngine.ts';
import type {
  AIChatHistoryItem,
  AIGatewayResult,
  AIGatewayStatusUpdate,
  AIOperationKey,
  ResolvedDocumentInput,
  WhiteboardBlock,
  WhiteboardDiscipline,
  WhiteboardLesson,
} from '../ai/types.ts';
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

  const schemaStatus = await getSmartStudySchemaStatus();
  let sharedConvId = room.sharedAiConversationId;
  if (!sharedConvId) {
    const convValues: Record<string, unknown> = {
      userId: room.creatorId,
      subjectId: null,
      title: `Sala: ${room.name}`,
      mode: 'TUTOR',
      educationLevel: room.educationLevel || '',
      course: '',
    };
    if (schemaStatus.aiConvScoped) {
      convValues.scope = 'STUDY_ROOM';
      convValues.roomId = roomId;
    }
    const [createdConv] = await db
      .insert(aiConversations)
      .values(convValues as typeof aiConversations.$inferInsert)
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
  idempotencyKey?: string;
  signal: AbortSignal;
  onStatus?: (update: AIGatewayStatusUpdate) => void;
  onMeta: (meta: {
    conversationId: string;
    userMessageId: string;
    mode: RoomAIMode;
    modelUsed: string;
    providerKey?: string;
    jobId?: string | null;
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

  const [roomCtx, { docs, matTitles }, schemaStatus] = await Promise.all([
    getRoomIsolatedAIContext(params.roomId),
    resolveRoomMaterialsForAI(params.roomId, matIds),
    getSmartStudySchemaStatus(),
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

  const streamId = `ai-${Date.now()}`;
  let userMsg: typeof aiMessages.$inferSelect | null = null;
  let metaSent = false;
  let lastModelKey = '';
  let lastProviderKey = '';
  let lastJobId: string | null = null;

  const ensureUserMessageAndMeta = async (modelKey = lastModelKey, providerKey = lastProviderKey, jobId = lastJobId) => {
    if (!userMsg) {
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

      const [created] = await db
        .insert(aiMessages)
        .values(insertUserValues as typeof aiMessages.$inferInsert)
        .returning();
      userMsg = created;

      broadcastToRoom(params.roomId, {
        type: 'room:ai:user_message',
        payload: {
          roomId: params.roomId,
          streamId,
          message: {
            id: created.id,
            conversationId: roomCtx.sharedConvId,
            userId: params.requesterUserId,
            authorName: params.requesterDisplayName,
            role: 'user',
            content: created.content,
            attachmentNames: matTitles,
            modelUsed: '',
            intent: aiMode,
            structuredPayload: {},
            creditsCharged: 0,
            status: 'COMPLETED',
            createdAt: created.createdAt.toISOString(),
          },
        },
      });
    }

    if (!metaSent && userMsg) {
      metaSent = true;
      params.onMeta({
        conversationId: roomCtx.sharedConvId,
        userMessageId: userMsg.id,
        mode: aiMode,
        modelUsed: modelKey || 'auto',
        providerKey: providerKey || undefined,
        jobId,
        creditsCharged: 0,
        creditsRemaining: 0,
      });
    }
  };

  let initPromise: Promise<void> | null = null;
  const pendingRoomDeltas: string[] = [];
  let initCompleted = false;

  const ensureInitializedOnce = (modelKey?: string, providerKey?: string, jobId?: string | null) => {
    if (!initPromise) {
      initPromise = ensureUserMessageAndMeta(modelKey, providerKey, jobId).then(() => {
        initCompleted = true;
        if (pendingRoomDeltas.length > 0) {
          const flushed = pendingRoomDeltas.splice(0).join('');
          if (flushed) {
            broadcastToRoom(params.roomId, {
              type: 'room:ai:delta',
              payload: { roomId: params.roomId, streamId, delta: flushed },
            });
          }
        }
      });
    }
    return initPromise;
  };

  const emitRoomDelta = (delta: string) => {
    if (!delta) return;
    if (!initCompleted) {
      pendingRoomDeltas.push(delta);
      return;
    }
    broadcastToRoom(params.roomId, {
      type: 'room:ai:delta',
      payload: { roomId: params.roomId, streamId, delta },
    });
  };

  const handleStatus = (update: AIGatewayStatusUpdate) => {
    if (update.modelKey) lastModelKey = update.modelKey;
    if (update.providerKey) lastProviderKey = update.providerKey;
    if (update.jobId) lastJobId = update.jobId;
    params.onStatus?.(update);

    if (update.status === 'PROCESSING') {
      void ensureInitializedOnce(update.modelKey, update.providerKey, update.jobId);
    }

    if (['VALIDATING', 'QUEUED', 'PROCESSING', 'RECOVERING'].includes(update.status)) {
      broadcastToRoom(params.roomId, {
        type: 'room:ai:status',
        payload: {
          roomId: params.roomId,
          streamId,
          status: update.status,
          detail: update.detail || '',
          providerKey: update.providerKey,
          modelKey: update.modelKey,
          requesterUserId: params.requesterUserId,
          requesterName: params.requesterDisplayName,
        },
      });
    }
  };

  let fullReply = '';
  let inputTokens = 0;
  let outputTokens = 0;
  let aborted = false;
  let streamStatus: 'SUCCESS' | 'ERROR' | 'ABORTED' = 'SUCCESS';
  let errorCode = '';
  let errorMsg = '';
  let structuredPayload: Record<string, unknown> | undefined;
  let gwResult: AIGatewayResult | null = null;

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
            emitRoomDelta(chunk);
          }
        } catch {
          // handled at end fallback
        }
      };

      gwResult = await executeGatewayStream(
        {
          meta: {
            userId: params.requesterUserId,
            initiatorUserId: params.requesterUserId,
            roomId: params.roomId,
            scope: 'STUDY_ROOM',
            operationKey,
            idempotencyKey: params.idempotencyKey,
            signal: params.signal,
            onStatus: handleStatus,
          },
          systemInstruction: wbSystemInstruction,
          prompt: wbPrompt,
          history,
          documents: docs,
          maxOutputTokens: 4096,
          thinkingEffort: 'medium',
        },
        (delta) => {
          void ensureInitializedOnce();
          rawStreamText += delta;
          ndjsonBuffer += delta;
          const lines = ndjsonBuffer.split('\n');
          ndjsonBuffer = lines.pop() || '';
          for (const l of lines) processLine(l);
        }
      );

      await ensureInitializedOnce(gwResult.modelKey, gwResult.providerKey, gwResult.jobId);

      if (!rawStreamText && gwResult.text) {
        rawStreamText = gwResult.text;
        ndjsonBuffer = gwResult.text;
      }
      if (ndjsonBuffer.trim()) processLine(ndjsonBuffer);

      inputTokens = gwResult.inputTokens;
      outputTokens = gwResult.outputTokens;
      lastModelKey = gwResult.modelKey;
      lastProviderKey = gwResult.providerKey;
      lastJobId = gwResult.jobId;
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
        const wbElements = updatedWb?.elementsJson || [];
        const wbViewport = (updatedWb?.viewportJson as { x: number; y: number; zoom: number } | null) || {
          x: 0,
          y: 0,
          zoom: 1,
        };
        const wbUpdatedAt = updatedWb?.updatedAt
          ? updatedWb.updatedAt.toISOString()
          : new Date().toISOString();
        params.onWhiteboardLesson?.(finalLesson, nextVersion);
        broadcastToRoom(params.roomId, {
          type: 'room:wb:update',
          payload: {
            roomId: params.roomId,
            version: nextVersion,
            elementsJson: wbElements,
            aiBlocksJson: finalLesson,
            viewportJson: wbViewport,
            updatedBy: params.requesterUserId,
            updatedByName: 'MyStudent AI',
            updatedAt: wbUpdatedAt,
            state: {
              roomId: params.roomId,
              version: nextVersion,
              elementsJson: wbElements,
              aiBlocksJson: finalLesson,
              viewportJson: wbViewport,
              updatedBy: params.requesterUserId,
              updatedAt: wbUpdatedAt,
            },
          },
        });
      }

      structuredPayload = {
        type: 'WHITEBOARD',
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

      gwResult = await executeGatewayText({
        meta: {
          userId: params.requesterUserId,
          initiatorUserId: params.requesterUserId,
          roomId: params.roomId,
          scope: 'STUDY_ROOM',
          operationKey,
          idempotencyKey: params.idempotencyKey,
          signal: params.signal,
          onStatus: handleStatus,
        },
        systemInstruction: `${systemHeader}\nGenera entre 4 y 6 preguntas equilibradas adaptadas exclusivamente al contexto de la sala. Devuelve solo JSON válido.`,
        prompt: challengePrompt,
        documents: docs,
        maxOutputTokens: 3200,
        thinkingEffort: 'low',
        jsonMode: true,
      });

      await ensureInitializedOnce(gwResult.modelKey, gwResult.providerKey, gwResult.jobId);

      inputTokens = gwResult.inputTokens;
      outputTokens = gwResult.outputTokens;
      lastModelKey = gwResult.modelKey;
      lastProviderKey = gwResult.providerKey;
      lastJobId = gwResult.jobId;

      const parsed = parseJsonSafe<Record<string, unknown>>(gwResult.text);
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
      structuredPayload = {
        type: 'CHALLENGE_PROPOSAL',
        kind: 'CHALLENGE_PROPOSAL',
        proposal: draft,
        draft,
      };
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

      gwResult = await executeGatewayText({
        meta: {
          userId: params.requesterUserId,
          initiatorUserId: params.requesterUserId,
          roomId: params.roomId,
          scope: 'STUDY_ROOM',
          operationKey,
          idempotencyKey: params.idempotencyKey,
          signal: params.signal,
          onStatus: handleStatus,
        },
        systemInstruction: `${systemHeader}\nSugiere entre 3 y 5 tareas concretas y accionables para avanzar en grupo. Devuelve solo JSON válido.`,
        prompt: tasksPrompt,
        documents: docs,
        maxOutputTokens: 2400,
        thinkingEffort: 'low',
        jsonMode: true,
      });

      await ensureInitializedOnce(gwResult.modelKey, gwResult.providerKey, gwResult.jobId);

      inputTokens = gwResult.inputTokens;
      outputTokens = gwResult.outputTokens;
      lastModelKey = gwResult.modelKey;
      lastProviderKey = gwResult.providerKey;
      lastJobId = gwResult.jobId;

      const parsed = parseJsonSafe<{
        summaryNote?: string;
        tasks?: Array<{ title?: string; description?: string; priority?: string }>;
      }>(gwResult.text);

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
      structuredPayload = {
        type: 'TASKS_PROPOSAL',
        kind: 'TASKS_PROPOSAL',
        tasks: tasksDraft,
      };
      params.onDelta(fullReply);
      params.onStructuredPayload?.(structuredPayload);
    } else {
      const modePrefix =
        aiMode === 'SUMMARY'
          ? 'Elabora un resumen estructurado claro de lo trabajado en la sala (chat, pizarra y materiales compartidos en esta sala) respondiendo a:'
          : `Consulta grupal de ${params.requesterDisplayName}:`;

      const fullPrompt = `${roomCtx.contextSummaryText}\n\n${modePrefix}\n${effectivePrompt}`;

      gwResult = await executeGatewayStream(
        {
          meta: {
            userId: params.requesterUserId,
            initiatorUserId: params.requesterUserId,
            roomId: params.roomId,
            scope: 'STUDY_ROOM',
            operationKey,
            idempotencyKey: params.idempotencyKey,
            signal: params.signal,
            onStatus: handleStatus,
          },
          systemInstruction: systemHeader,
          prompt: fullPrompt,
          history,
          documents: docs,
          maxOutputTokens: 3500,
          thinkingEffort: 'low',
        },
        (delta) => {
          void ensureInitializedOnce();
          fullReply += delta;
          params.onDelta(delta);
          emitRoomDelta(delta);
        }
      );

      await ensureInitializedOnce(gwResult.modelKey, gwResult.providerKey, gwResult.jobId);

      if (!fullReply && gwResult.text) fullReply = gwResult.text;
      if (!fullReply.trim() && !params.signal.aborted) {
        fullReply = 'No he recibido contenido suficiente del proveedor para esta consulta. Intenta reformularla o añadir más contexto.';
        params.onDelta(fullReply);
        emitRoomDelta(fullReply);
      }
      inputTokens = gwResult.inputTokens;
      outputTokens = gwResult.outputTokens;
      lastModelKey = gwResult.modelKey;
      lastProviderKey = gwResult.providerKey;
      lastJobId = gwResult.jobId;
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
  }

  if (initPromise) {
    try {
      await initPromise;
    } catch {
      // ignore init race error if pre-flight failed
    }
  }

  // If failure or immediate abort happened before userMsg/response existed, avoid inserting invisible ghost bubbles
  if ((streamStatus === 'ERROR' || (streamStatus === 'ABORTED' && !fullReply.trim())) && !userMsg) {
    const e = new Error(errorMsg || 'No se pudo completar la consulta en la sala.') as Error & { code?: string };
    e.code = errorCode || (streamStatus === 'ABORTED' ? 'ABORTED' : 'PROVIDER_ERROR');
    throw e;
  }

  if (streamStatus === 'ABORTED' && !fullReply.trim()) {
    fullReply = '_Generación detenida antes de completarse._';
  }
  if (streamStatus === 'ERROR' && !fullReply.trim()) {
    fullReply = `No se pudo completar la respuesta de MyStudent AI: ${errorMsg || 'Error temporal del proveedor.'}`;
  }

  const finalCreditsCharged = gwResult ? gwResult.creditsCharged : 0;

  const insertAssistantValues: Record<string, unknown> = {
    conversationId: roomCtx.sharedConvId,
    userId: params.requesterUserId,
    role: 'assistant',
    content: fullReply,
    modelUsed: gwResult?.modelKey || lastModelKey || 'unavailable',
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

  if (streamStatus === 'ERROR') {
    broadcastToRoom(params.roomId, {
      type: 'room:ai:error',
      payload: {
        roomId: params.roomId,
        streamId,
        error: errorMsg,
        code: errorCode,
      },
    });
  } else {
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
  }

  if (streamStatus === 'ERROR') {
    const e = new Error(errorMsg) as Error & { code?: string };
    e.code = errorCode;
    throw e;
  }

  return {
    conversationId: roomCtx.sharedConvId,
    assistantMessageId: assistantMsg.id,
    mode: aiMode,
    modelUsed: gwResult?.modelKey || lastModelKey,
    providerKey: gwResult?.providerKey || lastProviderKey,
    jobId: gwResult?.jobId || lastJobId,
    attempts: gwResult?.attempts || 1,
    fallbackUsed: gwResult?.fallbackUsed || false,
    creditsCharged: finalCreditsCharged,
    creditsRemaining: gwResult?.creditsRemaining,
    aborted,
  };
}

export async function gradeRoomChallengeAttempt(params: {
  roomId?: string;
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

  // Evaluate SHORT_ANSWER questions with central AIGateway when present (zero extra credit charge)
  if (shortAnswerIndices.length > 0) {
    try {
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

      const res = await executeGatewayText({
        meta: {
          userId: params.requesterUserId,
          initiatorUserId: params.requesterUserId,
          roomId: params.roomId,
          scope: 'STUDY_ROOM',
          operationKey: 'homework',
          skipCreditCharge: true,
        },
        systemInstruction:
          'Evalúa respuestas cortas académicas de estudiantes en español de forma justa y pedagógica. Devuelve exclusivamente JSON válido.',
        prompt: [
          `Reto: ${params.challengeTitle}`,
          `Preguntas y respuestas:\n${JSON.stringify(itemsForAI)}`,
          'Devuelve JSON exacto: {"grades":[{"index":0,"isCorrect":true,"score":0-100,"feedback":"explicación breve y clara del acierto o error","correctAnswer":"respuesta modelo"}],"summary":"resumen constructivo de 1-2 frases"}',
        ].join('\n\n'),
        maxOutputTokens: 1400,
        thinkingEffort: 'low',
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
