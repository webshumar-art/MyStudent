import crypto from 'crypto';
import { Router } from 'express';
import { requireAuth, requireOnboarded, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { executeGatewayText } from '../services/ai/AIGateway.ts';
import {
  synthesizeSpeechWithProvider,
  transcribeAudioWithProvider,
} from '../services/voice/GeminiLiveVoiceBridge.ts';
import {
  buildVoiceContextAndPrompt,
  executeConfirmedVoiceAction,
} from '../services/voice/VoiceContextResolver.ts';
import {
  appendVoiceTranscriptMessage,
  closeVoiceSession,
  createVoiceSession,
  deleteVoiceSession,
  getRuntimeVoiceSession,
  getUserVoicePreferences,
  getVoiceSessionMessages,
  listUserVoiceSessions,
  updateUserVoicePreferences,
} from '../services/voice/VoiceSessionManager.ts';
import {
  getAvailableVoiceCapabilities,
  getVoiceAdminOverview,
  getVoiceSystemConfig,
  precheckVoiceCredits,
  recordAndChargeVoiceTurn,
  updateVoiceSystemConfig,
} from '../services/voice/VoiceUsageManager.ts';
import {
  VOICE_PREBUILT_VOICES,
  type VoiceActionName,
  type VoiceContextInput,
  type VoiceInputMode,
} from '../services/voice/types.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

// 1. Non-secret Voice Mode runtime config & capabilities (zero credits charged)
router.get('/config', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [systemConfig, preferences, creditCheck] = await Promise.all([
      getVoiceSystemConfig(),
      getUserVoicePreferences(userId),
      precheckVoiceCredits(userId),
    ]);
    const capabilities = getAvailableVoiceCapabilities();

    res.json({
      enabled: systemConfig.enabled,
      systemConfig: {
        enabled: systemConfig.enabled,
        defaultProvider: systemConfig.defaultProvider,
        allowedProviders: systemConfig.allowedProviders,
        maxSessionMinutes: systemConfig.maxSessionMinutes,
        creditCostPerTurn: systemConfig.creditCostPerTurn,
        allowStudyRoomShared: systemConfig.allowStudyRoomShared,
        saveTranscriptsByDefault: systemConfig.saveTranscriptsByDefault,
      },
      capabilities,
      voices: VOICE_PREBUILT_VOICES,
      preferences,
      credits: {
        allowed: creditCheck.allowed,
        creditsRemaining: creditCheck.creditsRemaining,
        planKey: creditCheck.planKey,
        creditCostPerTurn: creditCheck.creditCostPerTurn,
        reason: creditCheck.reason,
      },
    });
  } catch (error) {
    console.error('GET /api/voice/config error:', error);
    res.status(500).json({ error: 'No se pudo cargar la configuración de Voice Mode.' });
  }
});

// 2. User voice preferences
router.get('/preferences', async (req: AuthRequest, res) => {
  try {
    const preferences = await getUserVoicePreferences(req.profile!.id);
    res.json({ preferences });
  } catch (error) {
    console.error('GET /api/voice/preferences error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las preferencias de voz.' });
  }
});

router.put('/preferences', async (req: AuthRequest, res) => {
  try {
    const preferences = await updateUserVoicePreferences(req.profile!.id, req.body || {});
    res.json({ preferences });
  } catch (error) {
    console.error('PUT /api/voice/preferences error:', error);
    res.status(500).json({ error: 'No se pudieron guardar las preferencias de voz.' });
  }
});

// 3. Create voice session (ephemeral OpenAI secret if OpenAI Realtime, or WS ticket for Gemini Live / fallback)
router.post('/sessions', async (req: AuthRequest, res) => {
  try {
    const body = (req.body || {}) as {
      provider?: string;
      mode?: VoiceInputMode;
      language?: string;
      voiceName?: string;
      context?: VoiceContextInput;
    };
    const result = await createVoiceSession({
      userId: req.profile!.id,
      requestedProvider: body.provider,
      mode: body.mode,
      language: body.language,
      voiceName: body.voiceName,
      context: body.context,
    });
    res.status(201).json(result);
  } catch (error) {
    const status = Number((error as { statusCode?: number })?.statusCode || 500);
    if (status < 500) {
      return res.status(status).json({
        error: error instanceof Error ? error.message : 'No se pudo iniciar la sesión de voz.',
        code: (error as { code?: string })?.code || 'VOICE_SESSION_REJECTED',
      });
    }
    console.error('POST /api/voice/sessions error:', error);
    res.status(500).json({ error: 'No se pudo iniciar la sesión de voz.' });
  }
});

// 4. Close voice session
router.post('/sessions/:sessionId/close', async (req: AuthRequest, res) => {
  try {
    const result = await closeVoiceSession(
      req.profile!.id,
      req.params.sessionId,
      req.body?.durationSeconds
    );
    res.json(result);
  } catch (error) {
    const status = Number((error as { statusCode?: number })?.statusCode || 500);
    res.status(status).json({
      error: error instanceof Error ? error.message : 'No se pudo cerrar la sesión de voz.',
    });
  }
});

// 5. Voice session history & transcript messages
router.get('/sessions', async (req: AuthRequest, res) => {
  try {
    const limit = Number(req.query.limit || 25);
    const sessions = await listUserVoiceSessions(req.profile!.id, limit);
    res.json({ sessions });
  } catch (error) {
    console.error('GET /api/voice/sessions error:', error);
    res.status(500).json({ error: 'No se pudo cargar el historial de sesiones de voz.' });
  }
});

router.get('/sessions/:sessionId/messages', async (req: AuthRequest, res) => {
  try {
    const data = await getVoiceSessionMessages(req.profile!.id, req.params.sessionId);
    if (!data) return res.status(404).json({ error: 'Sesión de voz no encontrada.' });
    res.json(data);
  } catch (error) {
    console.error('GET /api/voice/sessions/:id/messages error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los mensajes de la sesión.' });
  }
});

router.delete('/sessions/:sessionId', async (req: AuthRequest, res) => {
  try {
    const ok = await deleteVoiceSession(req.profile!.id, req.params.sessionId);
    res.json({ ok });
  } catch (error) {
    console.error('DELETE /api/voice/sessions/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la sesión de voz.' });
  }
});

// 6. Settle a completed realtime turn (used by OpenAI WebRTC client after response.done)
router.post('/sessions/:sessionId/turns', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const { sessionId } = req.params;
    const runtime = getRuntimeVoiceSession(sessionId);
    if (runtime && runtime.session.userId !== userId) {
      return res.status(403).json({ error: 'No autorizado.' });
    }
    const body = (req.body || {}) as {
      turnId?: string;
      userTranscript?: string;
      assistantTranscript?: string;
      inputAudioSeconds?: number;
      outputAudioSeconds?: number;
      inputTokens?: number;
      outputTokens?: number;
      interrupted?: boolean;
    };

    const turnId = String(body.turnId || crypto.randomUUID());
    if (body.userTranscript?.trim()) {
      await appendVoiceTranscriptMessage({
        sessionId,
        userId,
        role: 'user',
        transcript: body.userTranscript.trim(),
      });
    }
    if (body.assistantTranscript?.trim()) {
      await appendVoiceTranscriptMessage({
        sessionId,
        userId,
        role: 'assistant',
        transcript: body.assistantTranscript.trim(),
        interrupted: Boolean(body.interrupted),
      });
    }

    const hadOutput = Boolean(body.assistantTranscript?.trim()) && !body.interrupted;
    const settled = hadOutput
      ? await recordAndChargeVoiceTurn({
          userId,
          sessionId,
          roomId: runtime?.session.roomId || null,
          providerKey: runtime?.session.providerKey || 'openai_realtime',
          modelKey: runtime?.session.modelKey || 'gpt-realtime',
          turnId,
          inputAudioSeconds: body.inputAudioSeconds,
          outputAudioSeconds: body.outputAudioSeconds,
          inputTokens: body.inputTokens,
          outputTokens: body.outputTokens,
        })
      : { creditsCharged: 0, deduplicated: false };

    res.json({ ok: true, turnId, ...settled });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'INSUFFICIENT_CREDITS') {
      return res.status(402).json({
        error: error instanceof Error ? error.message : 'Créditos insuficientes.',
        code,
      });
    }
    console.error('POST /api/voice/sessions/:id/turns error:', error);
    res.status(500).json({ error: 'No se pudo registrar el turno de voz.' });
  }
});

// 7. HTTP STT endpoint
router.post('/stt', async (req: AuthRequest, res) => {
  try {
    const { audioBase64, mimeType, language } = (req.body || {}) as {
      audioBase64?: string;
      mimeType?: string;
      language?: string;
    };
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      return res.status(400).json({ error: 'Audio requerido.' });
    }
    const result = await transcribeAudioWithProvider({ audioBase64, mimeType, language });
    res.json(result);
  } catch (error) {
    console.error('POST /api/voice/stt error:', error);
    res.status(502).json({
      error: error instanceof Error ? error.message : 'No se pudo transcribir el audio.',
    });
  }
});

// 8. HTTP TTS endpoint
router.post('/tts', async (req: AuthRequest, res) => {
  try {
    const { text, voiceName } = (req.body || {}) as { text?: string; voiceName?: string };
    if (!text || !String(text).trim()) {
      return res.status(400).json({ error: 'Texto requerido.' });
    }
    const result = await synthesizeSpeechWithProvider({ text: String(text), voiceName });
    res.json(result);
  } catch (error) {
    console.error('POST /api/voice/tts error:', error);
    res.status(502).json({ error: 'No se pudo sintetizar la voz.' });
  }
});

// 9. Complete HTTP fallback turn (optional audioBase64 OR text -> AI Gateway -> optional TTS audio)
router.post('/turn', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const body = (req.body || {}) as {
      sessionId?: string;
      turnId?: string;
      text?: string;
      audioBase64?: string;
      mimeType?: string;
      language?: string;
      voiceName?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      context?: VoiceContextInput;
    };

    const pre = await precheckVoiceCredits(userId);
    if (!pre.allowed) {
      return res.status(403).json({
        error: pre.reason || 'Sin créditos suficientes para turno de voz.',
        code: 'VOICE_NOT_ALLOWED',
      });
    }

    let spokenText = String(body.text || '').trim();
    if (!spokenText && body.audioBase64) {
      const stt = await transcribeAudioWithProvider({
        audioBase64: body.audioBase64,
        mimeType: body.mimeType,
        language: body.language,
      });
      spokenText = stt.text;
    }

    if (!spokenText) {
      return res.status(400).json({ error: 'No se detectó voz o texto en el turno.' });
    }

    const runtime = body.sessionId ? getRuntimeVoiceSession(body.sessionId) : undefined;
    if (runtime && runtime.session.userId !== userId) {
      return res.status(403).json({ error: 'Sesión no autorizada.' });
    }

    const { systemInstruction } = runtime
      ? { systemInstruction: runtime.systemInstruction }
      : await buildVoiceContextAndPrompt({
          userId,
          context: body.context || {},
          language: body.language || 'es',
        });

    const turnId = body.turnId || crypto.randomUUID();
    const gwResult = await executeGatewayText({
      meta: {
        userId,
        roomId: runtime?.session.roomId || body.context?.roomId || undefined,
        scope: runtime?.session.scope || 'PERSONAL',
        operationKey: 'voice_turn',
        idempotencyKey: `voice-http:${body.sessionId || userId}:${turnId}`,
        skipCreditCharge: true,
      },
      systemInstruction,
      prompt: spokenText,
      history: (body.history || []).slice(-8),
      maxOutputTokens: 520,
    });

    const answer = gwResult.text.trim();
    const tts = await synthesizeSpeechWithProvider({
      text: answer,
      voiceName: body.voiceName || runtime?.session.voiceName || 'Zephyr',
    });

    if (body.sessionId) {
      await appendVoiceTranscriptMessage({
        sessionId: body.sessionId,
        userId,
        role: 'user',
        transcript: spokenText,
      });
      await appendVoiceTranscriptMessage({
        sessionId: body.sessionId,
        userId,
        role: 'assistant',
        transcript: answer,
        tokensIn: gwResult.inputTokens,
        tokensOut: gwResult.outputTokens,
      });
    }

    const settled = await recordAndChargeVoiceTurn({
      userId,
      sessionId: body.sessionId || `ephemeral-${turnId}`,
      roomId: runtime?.session.roomId || null,
      providerKey: 'stt_tts_fallback',
      modelKey: gwResult.modelKey,
      turnId,
      inputTokens: gwResult.inputTokens,
      outputTokens: gwResult.outputTokens,
      fallbackUsed: true,
    });

    res.json({
      turnId,
      userTranscript: spokenText,
      assistantTranscript: answer,
      modelUsed: gwResult.modelKey,
      providerUsed: gwResult.providerKey,
      audioBase64: tts.audioBase64 || null,
      audioMimeType: tts.mimeType || null,
      ttsProvider: tts.provider,
      creditsCharged: settled.creditsCharged,
      creditsRemaining: settled.creditsRemaining,
    });
  } catch (error) {
    console.error('POST /api/voice/turn error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Error procesando el turno de voz.',
    });
  }
});

// 10. Server-verified action execution (requires explicit confirmed=true for mutating actions)
router.post('/actions/execute', async (req: AuthRequest, res) => {
  try {
    const body = (req.body || {}) as {
      sessionId?: string;
      messageId?: string;
      actionName?: VoiceActionName;
      payload?: Record<string, unknown>;
      confirmed?: boolean;
    };
    if (!body.actionName) {
      return res.status(400).json({ error: 'actionName requerido.' });
    }
    const result = await executeConfirmedVoiceAction({
      userId: req.profile!.id,
      sessionId: body.sessionId,
      messageId: body.messageId,
      actionName: body.actionName,
      payload: body.payload || {},
      confirmed: Boolean(body.confirmed),
    });
    res.json(result);
  } catch (error) {
    const status = Number((error as { statusCode?: number })?.statusCode || 500);
    res.status(status).json({
      error: error instanceof Error ? error.message : 'No se pudo ejecutar la acción por voz.',
      code: (error as { code?: string })?.code || 'VOICE_ACTION_ERROR',
    });
  }
});

// ==================== ADMIN VOICE MODE ENDPOINTS ====================

router.get('/admin/overview', requireRole(['ADMIN', 'SUPERADMIN']), async (_req, res) => {
  try {
    const overview = await getVoiceAdminOverview();
    res.json(overview);
  } catch (error) {
    console.error('GET /api/voice/admin/overview error:', error);
    res.status(500).json({ error: 'No se pudo cargar el panel de Voice Mode.' });
  }
});

router.patch('/admin/config', requireRole(['ADMIN', 'SUPERADMIN']), async (req: AuthRequest, res) => {
  try {
    const updated = await updateVoiceSystemConfig(req.body || {});
    res.json({ config: updated });
  } catch (error) {
    console.error('PATCH /api/voice/admin/config error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la configuración de Voice Mode.' });
  }
});

export default router;
