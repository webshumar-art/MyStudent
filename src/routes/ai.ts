import { Router } from 'express';
import { and, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminLogs,
  aiAssessments,
  aiBudgetConfig,
  aiConversations,
  aiCreditBalances,
  aiCreditTransactions,
  aiDocuments,
  aiFlashcardProgress,
  aiGeneratedMaterials,
  aiMessages,
  aiModelConfig,
  aiOperationConfig,
  aiPlanLimits,
  aiProviderConfig,
  aiStudyPlans,
  calendarEvents,
  exams,
  notes,
  profiles,
  subjects,
  uploadedFiles,
} from '../db/schema.ts';
import {
  requireAuth,
  requireOnboarded,
  requireRole,
  type AuthRequest,
} from '../middleware/auth.ts';
import { awardXpAndEvaluate } from '../services/gamification.ts';
import {
  ensureCreditBalance,
  getUserCreditsSummary,
} from '../services/ai/AICreditService.ts';
import {
  cleanupExpiredTempDocuments,
  cleanupTempBatch,
  deleteUserAIDocument,
  listUserAIDocuments,
  processAndStoreAIDocument,
} from '../services/ai/AIFileProcessor.ts';
import { getAllAIOperationsAndModels } from '../services/ai/AIModelRouter.ts';
import {
  getAdminAIAnalytics,
  getUserUsageMetrics,
} from '../services/ai/AIUsageService.ts';
import {
  generateAssessment,
  generateFlashcards,
  generateStudyPlan,
  generateSummary,
  generateWhiteboardLesson,
  helpWithHomework,
  sanitizeAssessmentForClient,
  streamTutorChat,
  submitAndGradeAssessment,
  type StudyPlanSessionItem,
} from '../services/ai/MyStudentAIEngine.ts';
import { getUserEntitlements } from '../services/billing/PlanEntitlementService.ts';
import { getSmartStudySchemaStatus } from '../services/smartStudySchema.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

// ==================== USER OVERVIEW, CREDITS & TOOLS ====================
router.get('/overview', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    await cleanupExpiredTempDocuments(userId);
    const [credits, entitlements, usage, catalog, subjRows, notesRows, examsRows, docsRows] = await Promise.all([
      getUserCreditsSummary(userId),
      getUserEntitlements(userId),
      getUserUsageMetrics(userId),
      getAllAIOperationsAndModels(),
      db
        .select({ id: subjects.id, name: subjects.name, color: subjects.color })
        .from(subjects)
        .where(eq(subjects.userId, userId))
        .orderBy(subjects.name),
      db
        .select({ id: notes.id, title: notes.title, category: notes.category, subjectId: notes.subjectId })
        .from(notes)
        .where(eq(notes.userId, userId))
        .orderBy(desc(notes.updatedAt))
        .limit(40),
      db
        .select({ id: exams.id, title: exams.title, examDate: exams.examDate, subjectId: exams.subjectId })
        .from(exams)
        .where(eq(exams.userId, userId))
        .orderBy(exams.examDate)
        .limit(20),
      listUserAIDocuments(userId, 40),
    ]);

    const [budget] = await db
      .select({
        emergencyStop: aiBudgetConfig.emergencyStop,
        retentionDays: aiBudgetConfig.retentionDays,
      })
      .from(aiBudgetConfig)
      .where(eq(aiBudgetConfig.id, 'default'))
      .limit(1);

    res.json({
      credits,
      entitlements,
      usage,
      operations: catalog.operations,
      providersReady: catalog.providers.some((p) => p.enabled && p.keyConfigured),
      emergencyStop: Boolean(budget?.emergencyStop),
      retentionDays: budget?.retentionDays || 90,
      subjects: subjRows,
      notes: notesRows,
      exams: examsRows,
      documents: docsRows,
    });
  } catch (error) {
    console.error('GET /api/ai/overview error:', error);
    res.status(500).json({ error: 'No se pudo cargar MyStudent AI.' });
  }
});

router.get('/tools', async (_req: AuthRequest, res) => {
  try {
    const ops = await db.select().from(aiOperationConfig);
    res.json({ tools: ops });
  } catch (error) {
    console.error('GET /api/ai/tools error:', error);
    res.status(500).json({ error: 'No se pudieron obtener las herramientas de IA.' });
  }
});

router.get('/credits', async (req: AuthRequest, res) => {
  try {
    const summary = await getUserCreditsSummary(req.profile!.id);
    res.json(summary);
  } catch (error) {
    console.error('GET /api/ai/credits error:', error);
    res.status(500).json({ error: 'No se pudo consultar tu saldo de créditos.' });
  }
});

router.get('/usage', async (req: AuthRequest, res) => {
  try {
    const usage = await getUserUsageMetrics(req.profile!.id);
    res.json(usage);
  } catch (error) {
    console.error('GET /api/ai/usage error:', error);
    res.status(500).json({ error: 'No se pudo consultar tu consumo de IA.' });
  }
});

// ==================== AI DOCUMENTS ====================
router.get('/documents', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    await cleanupExpiredTempDocuments(userId);
    const rows = await listUserAIDocuments(userId, 50);
    res.json({ documents: rows });
  } catch (error) {
    console.error('GET /api/ai/documents error:', error);
    res.status(500).json({ error: 'No se pudieron listar los documentos.' });
  }
});

router.post('/documents', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    await cleanupExpiredTempDocuments(userId);
    const storageMode = req.body.storageMode === 'TEMPORARY' ? 'TEMPORARY' : 'PERMANENT';

    const [entitlements, existingDocs] = await Promise.all([
      getUserEntitlements(userId),
      listUserAIDocuments(userId, 120),
    ]);

    const permanentCount = existingDocs.filter((d) => d.storageMode !== 'TEMPORARY').length;
    const tempCount = existingDocs.filter((d) => d.storageMode === 'TEMPORARY').length;

    if (storageMode === 'PERMANENT' && permanentCount >= entitlements.features.maxSavedDocuments) {
      return res.status(403).json({
        error: `Has alcanzado el límite de ${entitlements.features.maxSavedDocuments} documentos permanentes en tu plan ${entitlements.effectivePlanKey}. Puedes subirlo como archivo temporal o liberar espacio.`,
        code: 'PLAN_DOCUMENT_LIMIT',
      });
    }

    const tempSafetyCap = Math.max(20, entitlements.features.maxSavedDocuments * 3);
    if (storageMode === 'TEMPORARY' && tempCount >= tempSafetyCap) {
      return res.status(429).json({
        error: `Tienes ${tempCount} archivos temporales activos. Limpia los temporales anteriores antes de subir más.`,
        code: 'TEMP_DOCUMENT_LIMIT',
      });
    }

    const doc = await processAndStoreAIDocument({
      userId,
      subjectId: req.body.subjectId ? String(req.body.subjectId) : null,
      fileName: String(req.body.fileName || 'documento'),
      mimeType: String(req.body.mimeType || ''),
      dataBase64: String(req.body.dataBase64 || ''),
      maxFileBytes: Number(entitlements.limits.maxFileBytes || 2097152),
      maxFilesPerDay: Number(entitlements.limits.maxFilesPerDay || 10),
      storageMode,
      expiresInMinutes: req.body.expiresInMinutes ? Number(req.body.expiresInMinutes) : undefined,
      batchId: req.body.batchId ? String(req.body.batchId) : null,
    });

    res.status(201).json({ document: doc });
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : 'No se pudo procesar el documento.',
    });
  }
});

router.post('/documents/cleanup', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const removedCount = await cleanupTempBatch(userId, {
      batchId: req.body.batchId ? String(req.body.batchId) : null,
      allTemporary: req.body.allTemporary === true,
    });
    res.json({ removedCount });
  } catch (error) {
    console.error('POST /api/ai/documents/cleanup error:', error);
    res.status(500).json({ error: 'No se pudieron limpiar los archivos temporales.' });
  }
});

router.delete('/documents/:id', async (req: AuthRequest, res) => {
  try {
    const ok = await deleteUserAIDocument(req.profile!.id, req.params.id);
    if (!ok) {
      return res.status(404).json({ error: 'Documento no encontrado.' });
    }
    res.json({ deletedId: req.params.id });
  } catch (error) {
    console.error('DELETE /api/ai/documents/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar el documento.' });
  }
});

// ==================== CONVERSATIONS & STREAMING TUTOR CHAT ====================
router.get('/conversations', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(aiConversations)
      .where(eq(aiConversations.userId, req.profile!.id))
      .orderBy(desc(aiConversations.lastMessageAt))
      .limit(60);

    res.json({ conversations: rows });
  } catch (error) {
    console.error('GET /api/ai/conversations error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las conversaciones.' });
  }
});

router.get('/conversations/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [conv] = await db
      .select()
      .from(aiConversations)
      .where(and(eq(aiConversations.id, req.params.id), eq(aiConversations.userId, userId)))
      .limit(1);

    if (!conv) return res.status(404).json({ error: 'Conversación no encontrada.' });

    const schemaStatus = await getSmartStudySchemaStatus();
    const messages = schemaStatus.aiMessagesExtended
      ? await db
          .select()
          .from(aiMessages)
          .where(eq(aiMessages.conversationId, conv.id))
          .orderBy(aiMessages.createdAt)
      : (
          await db
            .select({
              id: aiMessages.id,
              conversationId: aiMessages.conversationId,
              userId: aiMessages.userId,
              role: aiMessages.role,
              content: aiMessages.content,
              attachmentIds: aiMessages.attachmentIds,
              attachmentNames: aiMessages.attachmentNames,
              modelUsed: aiMessages.modelUsed,
              operationKey: aiMessages.operationKey,
              inputTokens: aiMessages.inputTokens,
              outputTokens: aiMessages.outputTokens,
              creditsCharged: aiMessages.creditsCharged,
              status: aiMessages.status,
              errorMessage: aiMessages.errorMessage,
              createdAt: aiMessages.createdAt,
            })
            .from(aiMessages)
            .where(eq(aiMessages.conversationId, conv.id))
            .orderBy(aiMessages.createdAt)
        ).map((m) => ({
          ...m,
          intent: 'TUTOR',
          structuredPayload: {},
        }));

    res.json({ conversation: conv, messages });
  } catch (error) {
    console.error('GET /api/ai/conversations/:id error:', error);
    res.status(500).json({ error: 'No se pudo cargar la conversación.' });
  }
});

router.patch('/conversations/:id', async (req: AuthRequest, res) => {
  try {
    const title = req.body.title !== undefined ? String(req.body.title).trim().slice(0, 120) : undefined;
    const subjectId = req.body.subjectId !== undefined ? (req.body.subjectId || null) : undefined;
    if (title !== undefined && !title) {
      return res.status(400).json({ error: 'El título no puede estar vacío.' });
    }

    const [updated] = await db
      .update(aiConversations)
      .set({
        ...(title !== undefined ? { title } : {}),
        ...(subjectId !== undefined ? { subjectId } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(aiConversations.id, req.params.id), eq(aiConversations.userId, req.profile!.id)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Conversación no encontrada.' });
    res.json({ conversation: updated });
  } catch (error) {
    console.error('PATCH /api/ai/conversations/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la conversación.' });
  }
});

router.delete('/conversations/:id', async (req: AuthRequest, res) => {
  try {
    const [deleted] = await db
      .delete(aiConversations)
      .where(and(eq(aiConversations.id, req.params.id), eq(aiConversations.userId, req.profile!.id)))
      .returning({ id: aiConversations.id });

    if (!deleted) return res.status(404).json({ error: 'Conversación no encontrada.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /api/ai/conversations/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la conversación.' });
  }
});

router.post('/chat', async (req: AuthRequest, res) => {
  const abortController = new AbortController();
  let sseStarted = false;

  const onClose = () => {
    abortController.abort();
  };
  req.on('close', onClose);
  res.on('close', onClose);

  try {
    const writeEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const result = await streamTutorChat({
      userId: req.profile!.id,
      conversationId: req.body.conversationId ? String(req.body.conversationId) : undefined,
      subjectId: req.body.subjectId ? String(req.body.subjectId) : null,
      message: String(req.body.message || ''),
      mode: ['TUTOR', 'EXPLAIN', 'HOMEWORK'].includes(req.body.mode) ? req.body.mode : 'TUTOR',
      requestedIntent: req.body.requestedIntent ? String(req.body.requestedIntent) : undefined,
      documentIds: Array.isArray(req.body.documentIds) ? req.body.documentIds.map(String) : [],
      noteIds: Array.isArray(req.body.noteIds) ? req.body.noteIds.map(String) : [],
      signal: abortController.signal,
      onMeta: (meta) => {
        if (!sseStarted) {
          res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
          res.flushHeaders?.();
          sseStarted = true;
        }
        writeEvent('meta', meta);
      },
      onIntent: (info) => {
        writeEvent('intent', info);
      },
      onDelta: (delta) => {
        writeEvent('delta', { delta });
      },
      onWhiteboardMeta: (wbMeta) => {
        writeEvent('whiteboard_meta', wbMeta);
      },
      onWhiteboardBlock: (block) => {
        writeEvent('whiteboard_block', block);
      },
      onWhiteboardDone: (payload) => {
        writeEvent('whiteboard_done', payload);
      },
      onStructuredPayload: (payload) => {
        writeEvent('structured_payload', payload);
      },
    });

    writeEvent('done', result);
    if (!res.writableEnded) res.end();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error en MyStudent AI.';
    const code = (error as { code?: string })?.code || 'AI_ERROR';
    if (!sseStarted && !res.headersSent) {
      const status =
        code === 'PLAN_FEATURE_LOCKED'
          ? 403
          : code === 'INSUFFICIENT_CREDITS' ||
            code === 'DAILY_LIMIT_EXCEEDED' ||
            code === 'RATE_LIMIT_MINUTE' ||
            code === 'CONCURRENT_LIMIT'
          ? 429
          : code === 'AI_EMERGENCY_STOP' || code === 'AI_BUDGET_EXCEEDED' || code === 'OPERATION_DISABLED'
          ? 503
          : 400;
      res.status(status).json({ error: message, code });
    } else if (!res.writableEnded) {
      res.write(`event: error\ndata: ${JSON.stringify({ error: message, code })}\n\n`);
      res.end();
    }
  } finally {
    req.off('close', onClose);
    res.off('close', onClose);
  }
});

// ==================== SUMMARIES, FLASHCARDS, HOMEWORK & SAVED MATERIALS ====================
router.get('/materials', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const typeFilter = typeof req.query.type === 'string' ? req.query.type.toUpperCase() : '';
    const rows = await db
      .select()
      .from(aiGeneratedMaterials)
      .where(
        typeFilter && ['SUMMARY', 'FLASHCARDS', 'HOMEWORK', 'WHITEBOARD'].includes(typeFilter)
          ? and(eq(aiGeneratedMaterials.userId, userId), eq(aiGeneratedMaterials.materialType, typeFilter))
          : eq(aiGeneratedMaterials.userId, userId)
      )
      .orderBy(desc(aiGeneratedMaterials.createdAt))
      .limit(50);

    const deckIds = rows.filter((r) => r.materialType === 'FLASHCARDS').map((r) => r.id);
    const progressRows =
      deckIds.length > 0
        ? await db
            .select()
            .from(aiFlashcardProgress)
            .where(and(eq(aiFlashcardProgress.userId, userId), inArray(aiFlashcardProgress.materialId, deckIds)))
        : [];

    res.json({ materials: rows, flashcardProgress: progressRows });
  } catch (error) {
    console.error('GET /api/ai/materials error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los materiales generados.' });
  }
});

router.delete('/materials/:id', async (req: AuthRequest, res) => {
  try {
    const [deleted] = await db
      .delete(aiGeneratedMaterials)
      .where(and(eq(aiGeneratedMaterials.id, req.params.id), eq(aiGeneratedMaterials.userId, req.profile!.id)))
      .returning({ id: aiGeneratedMaterials.id });

    if (!deleted) return res.status(404).json({ error: 'Material no encontrado.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /api/ai/materials/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar el material.' });
  }
});

router.post('/materials/:id/save-note', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [mat] = await db
      .select()
      .from(aiGeneratedMaterials)
      .where(and(eq(aiGeneratedMaterials.id, req.params.id), eq(aiGeneratedMaterials.userId, userId)))
      .limit(1);

    if (!mat) return res.status(404).json({ error: 'Material no encontrado.' });

    if (mat.linkedNoteId) {
      const [existingNote] = await db
        .select()
        .from(notes)
        .where(and(eq(notes.id, mat.linkedNoteId), eq(notes.userId, userId)))
        .limit(1);
      if (existingNote) {
        return res.json({ note: existingNote, alreadySaved: true });
      }
    }

    const payload = (mat.payload || {}) as Record<string, unknown>;
    let content = '';
    if (mat.materialType === 'SUMMARY') {
      content = String(payload.summaryMarkdown || '');
      const highlights = Array.isArray(payload.highlights) ? payload.highlights : [];
      if (highlights.length > 0) {
        content += `\n\nPuntos clave:\n${highlights.map((h) => `- ${h}`).join('\n')}`;
      }
    } else if (mat.materialType === 'HOMEWORK') {
      content = String(payload.stepsMarkdown || '');
      if (payload.keyTakeaway) {
        content += `\n\nClave para recordar: ${String(payload.keyTakeaway)}`;
      }
    } else if (mat.materialType === 'FLASHCARDS') {
      const cards = Array.isArray(payload.cards) ? (payload.cards as Array<{ front: string; back: string }>) : [];
      content = cards.map((c, idx) => `${idx + 1}. ${c.front}\n   → ${c.back}`).join('\n\n');
    } else if (mat.materialType === 'WHITEBOARD') {
      const lesson = (payload.lesson || {}) as {
        summary?: string;
        blocks?: Array<Record<string, unknown>>;
      };
      const lines: string[] = [];
      if (lesson.summary) lines.push(lesson.summary);
      for (const b of lesson.blocks || []) {
        if (b.type === 'text' && b.content) lines.push(`## ${b.title || 'Concepto'}\n${b.content}`);
        else if (b.type === 'formula' && b.latex) lines.push(`## ${b.title || 'Fórmula'}\n$$${b.latex}$$\n${b.caption || ''}`);
        else if (b.type === 'step') lines.push(`### Paso ${b.stepNumber}: ${b.title || ''}\n${b.explanation || ''}${b.latex ? `\n$$${b.latex}$$` : ''}`);
        else if (b.type === 'conclusion') lines.push(`## Conclusión\n${b.result || ''}${b.keyRule ? `\nRegla clave: ${b.keyRule}` : ''}`);
      }
      content = lines.join('\n\n');
    }

    const [createdNote] = await db
      .insert(notes)
      .values({
        userId,
        subjectId: mat.subjectId,
        title: mat.title,
        category:
          mat.materialType === 'SUMMARY'
            ? 'Resumen IA'
            : mat.materialType === 'HOMEWORK'
            ? 'Deberes IA'
            : mat.materialType === 'WHITEBOARD'
            ? 'Pizarra IA'
            : 'Flashcards IA',
        content: content.trim() || mat.title,
      })
      .returning();

    await db
      .update(aiGeneratedMaterials)
      .set({ linkedNoteId: createdNote.id, updatedAt: new Date() })
      .where(eq(aiGeneratedMaterials.id, mat.id));

    await awardXpAndEvaluate(userId, {
      amount: 15,
      sourceType: 'NOTE',
      sourceId: createdNote.id,
      description: `Apunte guardado desde MyStudent AI: ${createdNote.title}`,
      missionActionType: 'CREATE_NOTE',
    });

    res.status(201).json({ note: createdNote });
  } catch (error) {
    console.error('POST /api/ai/materials/:id/save-note error:', error);
    res.status(500).json({ error: 'No se pudo guardar en Mis apuntes.' });
  }
});

router.post('/summarize', async (req: AuthRequest, res) => {
  try {
    const validModes = new Set([
      'BRIEF',
      'COMPLETE',
      'SECTIONS',
      'OUTLINE',
      'CONCEPTS',
      'DEFINITIONS',
      'DATES',
      'FORMULAS',
      'KEYWORDS',
      'REVIEW_QUESTIONS',
    ]);
    const summaryMode = validModes.has(String(req.body.summaryMode))
      ? (req.body.summaryMode as Parameters<typeof generateSummary>[0]['summaryMode'])
      : 'BRIEF';

    const result = await generateSummary({
      userId: req.profile!.id,
      subjectId: req.body.subjectId ? String(req.body.subjectId) : null,
      documentIds: Array.isArray(req.body.documentIds) ? req.body.documentIds.map(String) : [],
      noteIds: Array.isArray(req.body.noteIds) ? req.body.noteIds.map(String) : [],
      sourceText: String(req.body.sourceText || ''),
      title: req.body.title ? String(req.body.title) : undefined,
      summaryMode,
    });
    res.status(201).json(result);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    res.status(code === 'PLAN_FEATURE_LOCKED' ? 403 : code === 'INSUFFICIENT_CREDITS' ? 429 : 400).json({
      error: error instanceof Error ? error.message : 'No se pudo generar el resumen.',
      code,
    });
  }
});

router.post('/flashcards', async (req: AuthRequest, res) => {
  try {
    const result = await generateFlashcards({
      userId: req.profile!.id,
      subjectId: req.body.subjectId ? String(req.body.subjectId) : null,
      documentIds: Array.isArray(req.body.documentIds) ? req.body.documentIds.map(String) : [],
      noteIds: Array.isArray(req.body.noteIds) ? req.body.noteIds.map(String) : [],
      topicOrText: String(req.body.topicOrText || ''),
      count: Number(req.body.count || 10),
      title: req.body.title ? String(req.body.title) : undefined,
    });
    res.status(201).json(result);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    res.status(code === 'PLAN_FEATURE_LOCKED' ? 403 : code === 'INSUFFICIENT_CREDITS' ? 429 : 400).json({
      error: error instanceof Error ? error.message : 'No se pudieron generar las flashcards.',
      code,
    });
  }
});

router.post('/flashcards/:materialId/progress', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const cardIndex = Number(req.body.cardIndex);
    const ease = ['EASY', 'NORMAL', 'HARD'].includes(String(req.body.ease))
      ? String(req.body.ease)
      : 'NORMAL';

    if (!Number.isInteger(cardIndex) || cardIndex < 0) {
      return res.status(400).json({ error: 'Índice de tarjeta inválido.' });
    }

    const [deck] = await db
      .select({ id: aiGeneratedMaterials.id })
      .from(aiGeneratedMaterials)
      .where(
        and(
          eq(aiGeneratedMaterials.id, req.params.materialId),
          eq(aiGeneratedMaterials.userId, userId),
          eq(aiGeneratedMaterials.materialType, 'FLASHCARDS')
        )
      )
      .limit(1);

    if (!deck) return res.status(404).json({ error: 'Mazo de flashcards no encontrado.' });

    const [existing] = await db
      .select()
      .from(aiFlashcardProgress)
      .where(
        and(
          eq(aiFlashcardProgress.userId, userId),
          eq(aiFlashcardProgress.materialId, deck.id),
          eq(aiFlashcardProgress.cardIndex, cardIndex)
        )
      )
      .limit(1);

    const prevReps = existing?.repetitions || 0;
    const nextReps = ease === 'HARD' ? 0 : prevReps + 1;
    const daysDelay = ease === 'EASY' ? Math.max(3, nextReps * 3) : ease === 'NORMAL' ? 1 : 0;
    const nextReviewAt = new Date(Date.now() + daysDelay * 86400_000);
    const mastered = ease === 'EASY' && nextReps >= 1;
    const now = new Date();

    const [saved] = await db
      .insert(aiFlashcardProgress)
      .values({
        userId,
        materialId: deck.id,
        cardIndex,
        ease,
        mastered,
        repetitions: nextReps,
        nextReviewAt,
        lastReviewedAt: now,
      })
      .onConflictDoUpdate({
        target: [aiFlashcardProgress.userId, aiFlashcardProgress.materialId, aiFlashcardProgress.cardIndex],
        set: {
          ease,
          mastered,
          repetitions: nextReps,
          nextReviewAt,
          lastReviewedAt: now,
        },
      })
      .returning();

    res.json({ progress: saved });
  } catch (error) {
    console.error('POST /api/ai/flashcards/:id/progress error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el progreso de la tarjeta.' });
  }
});

// ==================== TESTS & DIAGNOSTICS ====================
router.get('/assessments', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(aiAssessments)
      .where(eq(aiAssessments.userId, req.profile!.id))
      .orderBy(desc(aiAssessments.createdAt))
      .limit(40);

    res.json({ assessments: rows.map(sanitizeAssessmentForClient) });
  } catch (error) {
    console.error('GET /api/ai/assessments error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los tests y diagnósticos.' });
  }
});

router.get('/assessments/:id', async (req: AuthRequest, res) => {
  try {
    const [row] = await db
      .select()
      .from(aiAssessments)
      .where(and(eq(aiAssessments.id, req.params.id), eq(aiAssessments.userId, req.profile!.id)))
      .limit(1);

    if (!row) return res.status(404).json({ error: 'Evaluación no encontrada.' });
    res.json({ assessment: sanitizeAssessmentForClient(row) });
  } catch (error) {
    console.error('GET /api/ai/assessments/:id error:', error);
    res.status(500).json({ error: 'No se pudo cargar la evaluación.' });
  }
});

router.post('/tests', async (req: AuthRequest, res) => {
  try {
    const result = await generateAssessment({
      userId: req.profile!.id,
      kind: 'TEST',
      subjectId: req.body.subjectId ? String(req.body.subjectId) : null,
      documentIds: Array.isArray(req.body.documentIds) ? req.body.documentIds.map(String) : [],
      noteIds: Array.isArray(req.body.noteIds) ? req.body.noteIds.map(String) : [],
      topic: String(req.body.topic || ''),
      questionCount: Number(req.body.questionCount || 10) as 5 | 10 | 15 | 20,
      difficulty: req.body.difficulty || 'MEDIUM',
      questionTypes: Array.isArray(req.body.questionTypes) ? req.body.questionTypes : undefined,
      practiceWithSolutions: Boolean(req.body.practiceWithSolutions),
    });
    res.status(201).json(result);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    res.status(code === 'PLAN_FEATURE_LOCKED' ? 403 : code === 'INSUFFICIENT_CREDITS' ? 429 : 400).json({
      error: error instanceof Error ? error.message : 'No se pudo generar el test.',
      code,
    });
  }
});

router.post('/diagnostic', async (req: AuthRequest, res) => {
  try {
    const result = await generateAssessment({
      userId: req.profile!.id,
      kind: 'DIAGNOSTIC',
      subjectId: req.body.subjectId ? String(req.body.subjectId) : null,
      documentIds: Array.isArray(req.body.documentIds) ? req.body.documentIds.map(String) : [],
      noteIds: Array.isArray(req.body.noteIds) ? req.body.noteIds.map(String) : [],
      topic: String(req.body.topic || 'Evaluación diagnóstica de la asignatura'),
      questionCount: Number(req.body.questionCount || 10) as 5 | 10 | 15 | 20,
      difficulty: req.body.difficulty || 'MEDIUM',
      questionTypes: Array.isArray(req.body.questionTypes) ? req.body.questionTypes : undefined,
      practiceWithSolutions: false,
    });
    res.status(201).json(result);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    res.status(code === 'PLAN_FEATURE_LOCKED' ? 403 : code === 'INSUFFICIENT_CREDITS' ? 429 : 400).json({
      error: error instanceof Error ? error.message : 'No se pudo generar el diagnóstico.',
      code,
    });
  }
});

router.post('/assessments/:id/submit', async (req: AuthRequest, res) => {
  try {
    const answers =
      req.body.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const result = await submitAndGradeAssessment({
      userId: req.profile!.id,
      assessmentId: req.params.id,
      answers,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : 'No se pudo corregir la evaluación.',
    });
  }
});

// ==================== HOMEWORK HELPER & INTERACTIVE WHITEBOARD ====================
router.post('/homework', async (req: AuthRequest, res) => {
  try {
    const result = await helpWithHomework({
      userId: req.profile!.id,
      subjectId: req.body.subjectId ? String(req.body.subjectId) : null,
      documentIds: Array.isArray(req.body.documentIds) ? req.body.documentIds.map(String) : [],
      noteIds: Array.isArray(req.body.noteIds) ? req.body.noteIds.map(String) : [],
      prompt: String(req.body.prompt || ''),
      helpMode: ['STEP_BY_STEP', 'CHECK_WORK', 'HINT_ONLY'].includes(req.body.helpMode)
        ? req.body.helpMode
        : 'STEP_BY_STEP',
    });
    res.status(201).json(result);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    res.status(code === 'PLAN_FEATURE_LOCKED' ? 403 : code === 'INSUFFICIENT_CREDITS' ? 429 : 400).json({
      error: error instanceof Error ? error.message : 'No se pudo procesar tu ejercicio.',
      code,
    });
  }
});

router.post('/whiteboard', async (req: AuthRequest, res) => {
  try {
    const result = await generateWhiteboardLesson({
      userId: req.profile!.id,
      subjectId: req.body.subjectId ? String(req.body.subjectId) : null,
      documentIds: Array.isArray(req.body.documentIds) ? req.body.documentIds.map(String) : [],
      noteIds: Array.isArray(req.body.noteIds) ? req.body.noteIds.map(String) : [],
      prompt: String(req.body.prompt || ''),
      title: req.body.title ? String(req.body.title) : undefined,
    });
    res.status(201).json(result);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    res.status(code === 'PLAN_FEATURE_LOCKED' ? 403 : code === 'INSUFFICIENT_CREDITS' ? 429 : 400).json({
      error: error instanceof Error ? error.message : 'No se pudo generar la pizarra interactiva.',
      code,
    });
  }
});

// ==================== SMART STUDY PLANNER ====================
router.get('/study-plans', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(aiStudyPlans)
      .where(eq(aiStudyPlans.userId, req.profile!.id))
      .orderBy(desc(aiStudyPlans.createdAt))
      .limit(20);
    res.json({ plans: rows });
  } catch (error) {
    console.error('GET /api/ai/study-plans error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los planes de estudio.' });
  }
});

router.post('/study-plan', async (req: AuthRequest, res) => {
  try {
    const horizon = ['DAILY', 'WEEKLY', 'EXAM_PREP'].includes(req.body.horizon)
      ? req.body.horizon
      : 'WEEKLY';
    const result = await generateStudyPlan({
      userId: req.profile!.id,
      subjectId: req.body.subjectId ? String(req.body.subjectId) : null,
      horizon,
      hoursPerDay: Number(req.body.hoursPerDay || 2),
      preferredWindow: req.body.preferredWindow ? String(req.body.preferredWindow) : undefined,
      examDate: req.body.examDate ? String(req.body.examDate) : null,
      goal: req.body.goal ? String(req.body.goal) : undefined,
    });
    res.status(201).json(result);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    res.status(code === 'PLAN_FEATURE_LOCKED' ? 403 : code === 'INSUFFICIENT_CREDITS' ? 429 : 400).json({
      error: error instanceof Error ? error.message : 'No se pudo generar el plan de estudio.',
      code,
    });
  }
});

router.patch('/study-plans/:id/toggle-session', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const sessionId = String(req.body.sessionId || '');
    const [plan] = await db
      .select()
      .from(aiStudyPlans)
      .where(and(eq(aiStudyPlans.id, req.params.id), eq(aiStudyPlans.userId, userId)))
      .limit(1);

    if (!plan) return res.status(404).json({ error: 'Plan no encontrado.' });

    const sessions = ((plan.sessionsJson || []) as unknown as StudyPlanSessionItem[]).map((s) =>
      s.id === sessionId ? { ...s, completed: !s.completed } : s
    );
    const doneCount = sessions.filter((s) => s.completed).length;
    const progressPercent = sessions.length > 0 ? Math.round((doneCount / sessions.length) * 100) : 0;

    const [updated] = await db
      .update(aiStudyPlans)
      .set({
        sessionsJson: sessions as unknown as Array<Record<string, unknown>>,
        progressPercent,
        updatedAt: new Date(),
      })
      .where(eq(aiStudyPlans.id, plan.id))
      .returning();

    res.json({ plan: updated });
  } catch (error) {
    console.error('PATCH /api/ai/study-plans/:id/toggle-session error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la sesión.' });
  }
});

router.post('/study-plans/:id/sync-calendar', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [plan] = await db
      .select()
      .from(aiStudyPlans)
      .where(and(eq(aiStudyPlans.id, req.params.id), eq(aiStudyPlans.userId, userId)))
      .limit(1);

    if (!plan) return res.status(404).json({ error: 'Plan no encontrado.' });

    const existingEvents = await db
      .select({
        id: calendarEvents.id,
        title: calendarEvents.title,
        startAt: calendarEvents.startAt,
      })
      .from(calendarEvents)
      .where(eq(calendarEvents.userId, userId));

    const existingKeys = new Set(
      existingEvents.map((e) => `${e.title.toLowerCase()}__${new Date(e.startAt).toISOString().slice(0, 16)}`)
    );

    const sessions = (plan.sessionsJson || []) as unknown as StudyPlanSessionItem[];
    let createdCount = 0;
    let skippedDuplicates = 0;
    const updatedSessions: StudyPlanSessionItem[] = [];

    for (const s of sessions) {
      if (s.syncedEventId) {
        skippedDuplicates++;
        updatedSessions.push(s);
        continue;
      }

      const startAt = new Date(`${s.date}T${s.startTime}:00`);
      if (isNaN(startAt.getTime())) {
        updatedSessions.push(s);
        continue;
      }
      const endAt = new Date(startAt.getTime() + (s.durationMinutes || 45) * 60_000);
      const eventTitle = `Estudio IA: ${s.subjectName} — ${s.topic}`.slice(0, 120);
      const key = `${eventTitle.toLowerCase()}__${startAt.toISOString().slice(0, 16)}`;

      if (existingKeys.has(key)) {
        skippedDuplicates++;
        updatedSessions.push(s);
        continue;
      }

      const [ev] = await db
        .insert(calendarEvents)
        .values({
          userId,
          subjectId: plan.subjectId,
          title: eventTitle,
          description: `Técnica sugerida: ${s.technique}`,
          eventType: 'STUDY',
          startAt,
          endAt,
          allDay: false,
        })
        .returning({ id: calendarEvents.id });

      existingKeys.add(key);
      createdCount++;
      updatedSessions.push({ ...s, syncedEventId: ev.id });
    }

    const [updatedPlan] = await db
      .update(aiStudyPlans)
      .set({
        sessionsJson: updatedSessions as unknown as Array<Record<string, unknown>>,
        updatedAt: new Date(),
      })
      .where(eq(aiStudyPlans.id, plan.id))
      .returning();

    res.json({ plan: updatedPlan, createdCount, skippedDuplicates });
  } catch (error) {
    console.error('POST /api/ai/study-plans/:id/sync-calendar error:', error);
    res.status(500).json({ error: 'No se pudo sincronizar el plan con el calendario.' });
  }
});

// ==================== ADMIN AI CONTROL PANEL ROUTES ====================
router.get('/admin/config', requireRole(['ADMIN', 'SUPERADMIN']), async (_req, res) => {
  try {
    const [catalog, plans, budgetRows] = await Promise.all([
      getAllAIOperationsAndModels(),
      db.select().from(aiPlanLimits),
      db.select().from(aiBudgetConfig).where(eq(aiBudgetConfig.id, 'default')).limit(1),
    ]);
    res.json({
      providers: catalog.providers,
      models: catalog.models,
      operations: catalog.operations,
      plans,
      budget: budgetRows[0] || null,
    });
  } catch (error) {
    console.error('GET /api/ai/admin/config error:', error);
    res.status(500).json({ error: 'No se pudo cargar la configuración de IA.' });
  }
});

router.patch('/admin/providers/:providerKey', requireRole(['ADMIN', 'SUPERADMIN']), async (req: AuthRequest, res) => {
  try {
    const { providerKey } = req.params;
    const [updated] = await db
      .update(aiProviderConfig)
      .set({
        ...(req.body.enabled !== undefined ? { enabled: Boolean(req.body.enabled) } : {}),
        ...(req.body.priority !== undefined ? { priority: Number(req.body.priority) } : {}),
        ...(req.body.privacyNotice !== undefined ? { privacyNotice: String(req.body.privacyNotice) } : {}),
        updatedAt: new Date(),
      })
      .where(eq(aiProviderConfig.providerKey, providerKey))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Proveedor no encontrado.' });
    await db.insert(adminLogs).values({
      actorId: req.profile!.id,
      action: 'AI_PROVIDER_UPDATED',
      targetType: 'AI_PROVIDER',
      targetId: providerKey,
      metadata: { enabled: updated.enabled },
    });
    res.json({ provider: updated });
  } catch (error) {
    console.error('PATCH /api/ai/admin/providers/:key error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el proveedor.' });
  }
});

router.patch('/admin/models/:modelKey', requireRole(['ADMIN', 'SUPERADMIN']), async (req: AuthRequest, res) => {
  try {
    const { modelKey } = req.params;
    const makeDefault = req.body.isDefault === true;
    if (makeDefault) {
      await db.update(aiModelConfig).set({ isDefault: false, updatedAt: new Date() });
    }
    const [updated] = await db
      .update(aiModelConfig)
      .set({
        ...(req.body.enabled !== undefined ? { enabled: Boolean(req.body.enabled) } : {}),
        ...(req.body.isDefault !== undefined ? { isDefault: Boolean(req.body.isDefault) } : {}),
        ...(req.body.tier !== undefined ? { tier: String(req.body.tier) } : {}),
        ...(req.body.inputCostPer1mUsd !== undefined
          ? { inputCostPer1mUsd: Math.max(0, Number(req.body.inputCostPer1mUsd)) }
          : {}),
        ...(req.body.outputCostPer1mUsd !== undefined
          ? { outputCostPer1mUsd: Math.max(0, Number(req.body.outputCostPer1mUsd)) }
          : {}),
        ...(req.body.notes !== undefined ? { notes: String(req.body.notes) } : {}),
        updatedAt: new Date(),
      })
      .where(eq(aiModelConfig.modelKey, modelKey))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Modelo no encontrado.' });
    res.json({ model: updated });
  } catch (error) {
    console.error('PATCH /api/ai/admin/models/:key error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el modelo.' });
  }
});

router.patch('/admin/operations/:operationKey', requireRole(['ADMIN', 'SUPERADMIN']), async (req: AuthRequest, res) => {
  try {
    const { operationKey } = req.params;
    const [updated] = await db
      .update(aiOperationConfig)
      .set({
        ...(req.body.enabled !== undefined ? { enabled: Boolean(req.body.enabled) } : {}),
        ...(req.body.creditCost !== undefined ? { creditCost: Math.max(0, Math.round(Number(req.body.creditCost))) } : {}),
        ...(req.body.recommendedModelKey !== undefined
          ? { recommendedModelKey: String(req.body.recommendedModelKey) }
          : {}),
        ...(req.body.fallbackModelKey !== undefined
          ? { fallbackModelKey: String(req.body.fallbackModelKey) }
          : {}),
        ...(req.body.maxInputTokens !== undefined
          ? { maxInputTokens: Math.max(512, Number(req.body.maxInputTokens)) }
          : {}),
        ...(req.body.maxOutputTokens !== undefined
          ? { maxOutputTokens: Math.max(256, Number(req.body.maxOutputTokens)) }
          : {}),
        ...(req.body.rateLimitPerMin !== undefined
          ? { rateLimitPerMin: Math.max(1, Number(req.body.rateLimitPerMin)) }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(aiOperationConfig.operationKey, operationKey))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Operación no encontrada.' });
    res.json({ operation: updated });
  } catch (error) {
    console.error('PATCH /api/ai/admin/operations/:key error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la operación.' });
  }
});

router.patch('/admin/plans/:planKey', requireRole(['ADMIN', 'SUPERADMIN']), async (req: AuthRequest, res) => {
  try {
    const { planKey } = req.params;
    const [updated] = await db
      .update(aiPlanLimits)
      .set({
        ...(req.body.monthlyCredits !== undefined
          ? { monthlyCredits: Math.max(0, Math.round(Number(req.body.monthlyCredits))) }
          : {}),
        ...(req.body.dailyRequestLimit !== undefined
          ? { dailyRequestLimit: Math.max(1, Math.round(Number(req.body.dailyRequestLimit))) }
          : {}),
        ...(req.body.perMinuteLimit !== undefined
          ? { perMinuteLimit: Math.max(1, Math.round(Number(req.body.perMinuteLimit))) }
          : {}),
        ...(req.body.maxConcurrentRequests !== undefined
          ? { maxConcurrentRequests: Math.max(1, Math.round(Number(req.body.maxConcurrentRequests))) }
          : {}),
        ...(req.body.maxFileBytes !== undefined
          ? { maxFileBytes: Math.max(256_000, Math.round(Number(req.body.maxFileBytes))) }
          : {}),
        ...(req.body.maxFilesPerDay !== undefined
          ? { maxFilesPerDay: Math.max(1, Math.round(Number(req.body.maxFilesPerDay))) }
          : {}),
        ...(req.body.enabled !== undefined ? { enabled: Boolean(req.body.enabled) } : {}),
        updatedAt: new Date(),
      })
      .where(eq(aiPlanLimits.planKey, planKey))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Plan no encontrado.' });
    res.json({ plan: updated });
  } catch (error) {
    console.error('PATCH /api/ai/admin/plans/:key error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el plan.' });
  }
});

router.patch('/admin/budget', requireRole(['ADMIN', 'SUPERADMIN']), async (req: AuthRequest, res) => {
  try {
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (req.body.dailyBudgetUsd !== undefined) {
      updates.dailyBudgetUsd = Math.max(0.1, Number(req.body.dailyBudgetUsd));
    }
    if (req.body.monthlyBudgetUsd !== undefined) {
      updates.monthlyBudgetUsd = Math.max(0.5, Number(req.body.monthlyBudgetUsd));
    }
    if (req.body.autoBlockOnExceed !== undefined) {
      updates.autoBlockOnExceed = Boolean(req.body.autoBlockOnExceed);
    }
    if (req.body.emergencyStop !== undefined) {
      updates.emergencyStop = Boolean(req.body.emergencyStop);
    }
    if (req.body.retentionDays !== undefined) {
      updates.retentionDays = Math.min(365, Math.max(7, Math.round(Number(req.body.retentionDays))));
    }
    if (req.body.resetAlerts) {
      updates.alert50TriggeredAt = null;
      updates.alert75TriggeredAt = null;
      updates.alert90TriggeredAt = null;
    }

    const [updated] = await db
      .update(aiBudgetConfig)
      .set(updates)
      .where(eq(aiBudgetConfig.id, 'default'))
      .returning();

    await db.insert(adminLogs).values({
      actorId: req.profile!.id,
      action: 'AI_BUDGET_UPDATED',
      targetType: 'AI_BUDGET',
      targetId: 'default',
      metadata: {
        emergencyStop: updated.emergencyStop,
        dailyBudgetUsd: updated.dailyBudgetUsd,
        monthlyBudgetUsd: updated.monthlyBudgetUsd,
      },
    });

    res.json({ budget: updated });
  } catch (error) {
    console.error('PATCH /api/ai/admin/budget error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el presupuesto.' });
  }
});

router.get('/admin/analytics', requireRole(['ADMIN', 'SUPERADMIN']), async (_req, res) => {
  try {
    const analytics = await getAdminAIAnalytics();
    res.json(analytics);
  } catch (error) {
    console.error('GET /api/ai/admin/analytics error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las métricas de uso de IA.' });
  }
});

router.get('/admin/users', requireRole(['ADMIN', 'SUPERADMIN']), async (req: AuthRequest, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const userRows = await db
      .select({
        id: profiles.id,
        displayName: profiles.displayName,
        username: profiles.username,
        email: profiles.email,
        role: profiles.role,
      })
      .from(profiles)
      .where(
        q
          ? or(
              ilike(profiles.displayName, `%${q}%`),
              ilike(profiles.username, `%${q}%`),
              ilike(profiles.email, `%${q}%`)
            )
          : undefined
      )
      .orderBy(desc(profiles.lastActiveAt))
      .limit(30);

    const ids = userRows.map((u) => u.id);
    const balances =
      ids.length > 0
        ? await db.select().from(aiCreditBalances).where(inArray(aiCreditBalances.userId, ids))
        : [];
    const balMap = new Map(balances.map((b) => [b.userId, b]));

    res.json({
      users: userRows.map((u) => ({
        ...u,
        aiBalance: balMap.get(u.id) || null,
      })),
    });
  } catch (error) {
    console.error('GET /api/ai/admin/users error:', error);
    res.status(500).json({ error: 'No se pudieron listar los saldos de IA de usuarios.' });
  }
});

router.post('/admin/users/:userId/credits', requireRole(['ADMIN', 'SUPERADMIN']), async (req: AuthRequest, res) => {
  try {
    const targetUserId = req.params.userId;
    const current = await ensureCreditBalance(targetUserId);
    const nextPlan = ['FREE', 'PLUS', 'PRO'].includes(String(req.body.planKey))
      ? String(req.body.planKey)
      : current.planKey;
    const creditDelta = Math.round(Number(req.body.creditDelta || 0));
    const reason = String(req.body.reason || 'Ajuste administrativo de MyStudent AI').trim();

    let nextCredits = Math.max(0, current.creditsRemaining + creditDelta);
    let nextAllowance = current.monthlyAllowance;
    if (nextPlan !== current.planKey) {
      const [planRow] = await db
        .select()
        .from(aiPlanLimits)
        .where(eq(aiPlanLimits.planKey, nextPlan))
        .limit(1);
      if (planRow) {
        nextAllowance = planRow.monthlyCredits;
        if (creditDelta === 0 && nextCredits < planRow.monthlyCredits) {
          nextCredits = planRow.monthlyCredits;
        }
      }
    }

    const lockHours = req.body.lockHours !== undefined ? Number(req.body.lockHours) : undefined;
    const temporaryLockUntil =
      lockHours === 0
        ? null
        : lockHours && lockHours > 0
        ? new Date(Date.now() + lockHours * 3600_000)
        : current.temporaryLockUntil;

    const [updated] = await db
      .update(aiCreditBalances)
      .set({
        planKey: nextPlan,
        monthlyAllowance: nextAllowance,
        creditsRemaining: nextCredits,
        temporaryLockUntil,
        lockReason: lockHours === 0 ? '' : req.body.lockReason !== undefined ? String(req.body.lockReason) : current.lockReason,
        updatedAt: new Date(),
      })
      .where(eq(aiCreditBalances.userId, targetUserId))
      .returning();

    if (creditDelta !== 0 || nextPlan !== current.planKey) {
      await db.insert(aiCreditTransactions).values({
        userId: targetUserId,
        delta: updated.creditsRemaining - current.creditsRemaining,
        balanceAfter: updated.creditsRemaining,
        txType: 'ADMIN_ADJUST',
        operationKey: 'admin',
        reason,
      });
    }

    await db.insert(adminLogs).values({
      actorId: req.profile!.id,
      action: 'AI_USER_CREDITS_ADJUSTED',
      targetType: 'USER',
      targetId: targetUserId,
      metadata: {
        planKey: updated.planKey,
        creditsRemaining: updated.creditsRemaining,
        reason,
      },
    });

    res.json({ balance: updated });
  } catch (error) {
    console.error('POST /api/ai/admin/users/:id/credits error:', error);
    res.status(500).json({ error: 'No se pudo ajustar el plan o créditos del usuario.' });
  }
});

export default router;
