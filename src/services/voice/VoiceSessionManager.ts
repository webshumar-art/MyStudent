import crypto from 'crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { voiceMessages, voicePreferences, voiceSessions } from '../../db/schema.ts';
import { getSmartStudySchemaStatus } from '../smartStudySchema.ts';
import {
  buildVoiceContextAndPrompt,
  verifyStudyRoomVoiceAccess,
} from './VoiceContextResolver.ts';
import {
  getAvailableVoiceCapabilities,
  getVoiceSystemConfig,
  logVoiceProviderEvent,
  precheckVoiceCredits,
  selectVoiceProvider,
} from './VoiceUsageManager.ts';
import {
  VOICE_PREBUILT_VOICES,
  type VoiceContextInput,
  type VoiceInputMode,
  type VoicePreferencesState,
  type VoiceProviderMode,
  type VoiceProviderPreference,
  type VoiceScope,
  type VoiceSessionRecord,
  type VoiceStudyRoomSubMode,
} from './types.ts';

export interface ActiveRuntimeVoiceSession {
  session: VoiceSessionRecord;
  systemInstruction: string;
  contextSummary: string;
  context: VoiceContextInput;
  saveTranscripts: boolean;
  lastActivityAt: number;
}

const activeRuntimeSessions = new Map<string, ActiveRuntimeVoiceSession>();

const DEFAULT_USER_PREFERENCES: VoicePreferencesState = {
  enabled: true,
  preferredProvider: 'auto',
  preferredVoice: 'Zephyr',
  speechRate: 1.0,
  vadSensitivity: 0.55,
  inputMode: 'VAD',
  autoPlayAudio: true,
  saveTranscripts: true,
  noiseSuppression: true,
  languageOverride: 'auto',
};

export function mapVoiceToOpenAI(voiceName: string): string {
  const found = VOICE_PREBUILT_VOICES.find(
    (v) => v.id.toLowerCase() === String(voiceName || '').toLowerCase()
  );
  return found?.openaiVoice || 'alloy';
}

export function sanitizeVoiceName(voiceName?: string): string {
  const found = VOICE_PREBUILT_VOICES.find(
    (v) => v.id.toLowerCase() === String(voiceName || '').toLowerCase()
  );
  return found?.id || 'Zephyr';
}

export async function getUserVoicePreferences(userId: string): Promise<VoicePreferencesState> {
  if (!isDatabaseConfigured()) return { ...DEFAULT_USER_PREFERENCES };
  const schema = await getSmartStudySchemaStatus();
  if (!schema.voiceMode) return { ...DEFAULT_USER_PREFERENCES };

  try {
    const [row] = await db
      .select()
      .from(voicePreferences)
      .where(eq(voicePreferences.userId, userId))
      .limit(1);
    if (!row) return { ...DEFAULT_USER_PREFERENCES };
    return {
      enabled: Boolean(row.enabled),
      preferredProvider: (['auto', 'openai_realtime', 'gemini_live', 'stt_tts_fallback'].includes(
        row.preferredProvider
      )
        ? row.preferredProvider
        : 'auto') as VoiceProviderPreference,
      preferredVoice: sanitizeVoiceName(row.preferredVoice),
      speechRate: Math.max(0.75, Math.min(1.4, Number(row.speechRate || 1.0))),
      vadSensitivity: Math.max(0.1, Math.min(0.95, Number(row.vadSensitivity || 0.55))),
      inputMode: (['VAD', 'PUSH_TO_TALK', 'CONTINUOUS'].includes(row.inputMode)
        ? row.inputMode
        : 'VAD') as VoiceInputMode,
      autoPlayAudio: Boolean(row.autoPlayAudio),
      saveTranscripts: Boolean(row.saveTranscripts),
      noiseSuppression: Boolean(row.noiseSuppression),
      languageOverride: String(row.languageOverride || 'auto').slice(0, 12),
    };
  } catch {
    return { ...DEFAULT_USER_PREFERENCES };
  }
}

export async function updateUserVoicePreferences(
  userId: string,
  patch: Partial<VoicePreferencesState>
): Promise<VoicePreferencesState> {
  const current = await getUserVoicePreferences(userId);
  const next: VoicePreferencesState = {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : current.enabled,
    preferredProvider:
      patch.preferredProvider &&
      ['auto', 'openai_realtime', 'gemini_live', 'stt_tts_fallback'].includes(patch.preferredProvider)
        ? patch.preferredProvider
        : current.preferredProvider,
    preferredVoice:
      patch.preferredVoice !== undefined
        ? sanitizeVoiceName(patch.preferredVoice)
        : current.preferredVoice,
    speechRate:
      patch.speechRate !== undefined
        ? Math.max(0.75, Math.min(1.4, Number(patch.speechRate)))
        : current.speechRate,
    vadSensitivity:
      patch.vadSensitivity !== undefined
        ? Math.max(0.1, Math.min(0.95, Number(patch.vadSensitivity)))
        : current.vadSensitivity,
    inputMode:
      patch.inputMode && ['VAD', 'PUSH_TO_TALK', 'CONTINUOUS'].includes(patch.inputMode)
        ? patch.inputMode
        : current.inputMode,
    autoPlayAudio:
      patch.autoPlayAudio !== undefined ? Boolean(patch.autoPlayAudio) : current.autoPlayAudio,
    saveTranscripts:
      patch.saveTranscripts !== undefined ? Boolean(patch.saveTranscripts) : current.saveTranscripts,
    noiseSuppression:
      patch.noiseSuppression !== undefined
        ? Boolean(patch.noiseSuppression)
        : current.noiseSuppression,
    languageOverride:
      patch.languageOverride !== undefined
        ? String(patch.languageOverride || 'auto').slice(0, 12)
        : current.languageOverride,
  };

  if (isDatabaseConfigured()) {
    const schema = await getSmartStudySchemaStatus();
    if (schema.voiceMode) {
      await db
        .insert(voicePreferences)
        .values({
          userId,
          enabled: next.enabled,
          preferredProvider: next.preferredProvider,
          preferredVoice: next.preferredVoice,
          speechRate: next.speechRate,
          vadSensitivity: next.vadSensitivity,
          inputMode: next.inputMode,
          autoPlayAudio: next.autoPlayAudio,
          saveTranscripts: next.saveTranscripts,
          noiseSuppression: next.noiseSuppression,
          languageOverride: next.languageOverride,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: voicePreferences.userId,
          set: {
            enabled: next.enabled,
            preferredProvider: next.preferredProvider,
            preferredVoice: next.preferredVoice,
            speechRate: next.speechRate,
            vadSensitivity: next.vadSensitivity,
            inputMode: next.inputMode,
            autoPlayAudio: next.autoPlayAudio,
            saveTranscripts: next.saveTranscripts,
            noiseSuppression: next.noiseSuppression,
            languageOverride: next.languageOverride,
            updatedAt: new Date(),
          },
        });
    }
  }

  return next;
}

export async function mintOpenAIRealtimeEphemeralSecret(params: {
  model?: string;
  voice?: string;
  instructions: string;
  fetchImpl?: typeof fetch;
}): Promise<{ clientSecret: string; expiresAt: number | null; model: string }> {
  const apiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('OPENAI_API_KEY no configurada en el servidor.') as Error & {
      code?: string;
      statusCode?: number;
    };
    err.code = 'PROVIDER_NOT_CONFIGURED';
    err.statusCode = 503;
    throw err;
  }

  const model = params.model || 'gpt-realtime';
  const fetcher = params.fetchImpl || fetch;
  const response = await fetcher('https://api.openai.com/v1/realtime/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      voice: mapVoiceToOpenAI(params.voice || 'Zephyr'),
      instructions: params.instructions.slice(0, 8000),
      modalities: ['audio', 'text'],
      input_audio_transcription: { model: 'gpt-4o-mini-transcribe' },
      turn_detection: { type: 'server_vad' },
    }),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    const err = new Error(
      `No se pudo crear la sesión efímera OpenAI Realtime (${response.status}).`
    ) as Error & { code?: string; statusCode?: number; detail?: string };
    err.code = response.status === 401 ? 'PROVIDER_AUTH_ERROR' : 'PROVIDER_UNAVAILABLE';
    err.statusCode = 502;
    err.detail = text.slice(0, 240);
    throw err;
  }

  const data = (await response.json()) as {
    client_secret?: { value?: string; expires_at?: number };
    model?: string;
  };
  const secretValue = data?.client_secret?.value;
  if (!secretValue) {
    throw new Error('Respuesta inválida de OpenAI Realtime (falta client_secret).');
  }

  return {
    clientSecret: secretValue,
    expiresAt: data.client_secret?.expires_at ?? null,
    model: data.model || model,
  };
}

export async function createVoiceSession(params: {
  userId: string;
  requestedProvider?: string;
  mode?: VoiceInputMode;
  language?: string;
  voiceName?: string;
  context?: VoiceContextInput;
}): Promise<{
  session: VoiceSessionRecord;
  systemInstruction: string;
  ephemeralRealtime?: { clientSecret: string; expiresAt: number | null; model: string };
  wsPath: string;
  creditsRemaining: number;
  creditCostPerTurn: number;
  fallbackNotice?: string;
}> {
  const [sysConfig, userPrefs, creditCheck] = await Promise.all([
    getVoiceSystemConfig(),
    getUserVoicePreferences(params.userId),
    precheckVoiceCredits(params.userId),
  ]);

  if (!creditCheck.allowed) {
    const err = new Error(creditCheck.reason || 'Créditos o permisos insuficientes.') as Error & {
      code?: string;
      statusCode?: number;
    };
    err.code = 'VOICE_NOT_ALLOWED';
    err.statusCode = 403;
    throw err;
  }

  if (!userPrefs.enabled) {
    const err = new Error('Has desactivado el modo de voz en tus preferencias.') as Error & {
      code?: string;
      statusCode?: number;
    };
    err.code = 'USER_VOICE_DISABLED';
    err.statusCode = 403;
    throw err;
  }

  const context: VoiceContextInput = params.context || {};
  let scope: VoiceScope = 'PERSONAL';
  let roomSubMode: VoiceStudyRoomSubMode = 'PRIVATE';
  let verifiedRoomId: string | null = null;

  if (context.roomId) {
    roomSubMode = context.roomScope === 'SHARED' ? 'SHARED' : 'PRIVATE';
    const roomCheck = await verifyStudyRoomVoiceAccess({
      userId: params.userId,
      roomId: context.roomId,
      roomSubMode,
      allowSharedGlobally: sysConfig.allowStudyRoomShared,
    });
    if (!roomCheck.allowed) {
      const err = new Error(roomCheck.reason || 'Sin permiso de voz en la sala.') as Error & {
        code?: string;
        statusCode?: number;
      };
      err.code = 'STUDY_ROOM_VOICE_FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }
    verifiedRoomId = context.roomId;
    scope = roomSubMode === 'SHARED' ? 'STUDY_ROOM' : 'PERSONAL';
  }

  const effectiveLang =
    params.language ||
    (userPrefs.languageOverride !== 'auto' ? userPrefs.languageOverride : 'es');
  const voiceName = sanitizeVoiceName(params.voiceName || userPrefs.preferredVoice);
  const inputMode: VoiceInputMode = params.mode || userPrefs.inputMode || 'VAD';

  const { systemInstruction, validatedSubjectId } = await buildVoiceContextAndPrompt({
    userId: params.userId,
    context: { ...context, roomId: verifiedRoomId, roomScope: roomSubMode },
    language: effectiveLang,
  });

  const caps = getAvailableVoiceCapabilities();
  let selection = selectVoiceProvider({
    requestedProvider: params.requestedProvider,
    userPreferredProvider: userPrefs.preferredProvider,
    sysConfig,
    capabilities: caps,
  });

  let ephemeralRealtime: { clientSecret: string; expiresAt: number | null; model: string } | undefined;
  let fallbackNotice: string | undefined;

  if (selection.providerKey === 'openai_realtime') {
    try {
      ephemeralRealtime = await mintOpenAIRealtimeEphemeralSecret({
        model: selection.modelKey,
        voice: voiceName,
        instructions: systemInstruction,
      });
      await logVoiceProviderEvent({
        userId: params.userId,
        providerKey: 'openai_realtime',
        eventType: 'TOKEN_MINT',
      });
    } catch (err) {
      const next = selectVoiceProvider({
        requestedProvider: caps.geminiLive ? 'gemini_live' : 'stt_tts_fallback',
        sysConfig,
        capabilities: { ...caps, openaiRealtime: false },
      });
      fallbackNotice = `OpenAI Realtime no disponible; conmutado a ${next.providerKey}.`;
      await logVoiceProviderEvent({
        userId: params.userId,
        providerKey: 'openai_realtime',
        eventType: 'FALLBACK',
        errorCode: (err as { code?: string })?.code || 'REALTIME_TOKEN_ERROR',
        errorMessage: err instanceof Error ? err.message : 'Ephemeral session failed',
      });
      selection = { ...next, fallbackUsed: true };
    }
  }

  const sessionId = crypto.randomUUID();
  const startedAt = new Date();
  const sessionRecord: VoiceSessionRecord = {
    id: sessionId,
    userId: params.userId,
    roomId: verifiedRoomId,
    scope,
    roomSubMode,
    providerKey: selection.providerKey,
    modelKey: selection.modelKey,
    mode: inputMode,
    language: effectiveLang,
    voiceName,
    status: 'ACTIVE',
    contextRoute: String(context.route || '').slice(0, 120),
    contextSubjectId: validatedSubjectId,
    startedAt: startedAt.toISOString(),
    endedAt: null,
    durationSeconds: 0,
    turnsCount: 0,
    creditsCharged: 0,
    metadataJson: {
      roomSubMode,
      practiceMode: Boolean(context.practiceMode),
      learningLanguage: context.learningLanguage || null,
      fallbackUsed: selection.fallbackUsed,
    },
  };

  if (isDatabaseConfigured()) {
    const schema = await getSmartStudySchemaStatus();
    if (schema.voiceMode) {
      await db.insert(voiceSessions).values({
        id: sessionId,
        userId: params.userId,
        roomId: verifiedRoomId,
        scope,
        providerKey: selection.providerKey,
        modelKey: selection.modelKey,
        mode: inputMode,
        language: effectiveLang,
        voiceName,
        status: 'ACTIVE',
        contextRoute: sessionRecord.contextRoute,
        contextSubjectId: validatedSubjectId,
        startedAt,
        metadataJson: sessionRecord.metadataJson,
      });
    }
  }

  activeRuntimeSessions.set(sessionId, {
    session: sessionRecord,
    systemInstruction,
    contextSummary: '',
    context: { ...context, roomId: verifiedRoomId, roomScope: roomSubMode },
    saveTranscripts: userPrefs.saveTranscripts && sysConfig.saveTranscriptsByDefault,
    lastActivityAt: Date.now(),
  });

  await logVoiceProviderEvent({
    sessionId,
    userId: params.userId,
    providerKey: selection.providerKey,
    eventType: 'SESSION_START',
  });

  return {
    session: sessionRecord,
    systemInstruction,
    ephemeralRealtime,
    wsPath: '/ws/voice',
    creditsRemaining: creditCheck.creditsRemaining,
    creditCostPerTurn: creditCheck.creditCostPerTurn,
    fallbackNotice,
  };
}

export function getRuntimeVoiceSession(sessionId: string): ActiveRuntimeVoiceSession | undefined {
  return activeRuntimeSessions.get(sessionId);
}

export function touchRuntimeVoiceSession(sessionId: string): void {
  const entry = activeRuntimeSessions.get(sessionId);
  if (entry) entry.lastActivityAt = Date.now();
}

export function updateRuntimeSessionProvider(
  sessionId: string,
  providerKey: VoiceProviderMode,
  modelKey: string
) {
  const entry = activeRuntimeSessions.get(sessionId);
  if (entry) {
    entry.session.providerKey = providerKey;
    entry.session.modelKey = modelKey;
  }
}

export async function appendVoiceTranscriptMessage(params: {
  sessionId: string;
  userId: string;
  role: 'user' | 'assistant' | 'system';
  transcript: string;
  intent?: string;
  actionName?: string;
  actionStatus?: string;
  tokensIn?: number;
  tokensOut?: number;
  interrupted?: boolean;
}): Promise<string | null> {
  const clean = params.transcript.trim().slice(0, 8000);
  if (!clean) return null;

  const runtime = activeRuntimeSessions.get(params.sessionId);
  if (runtime && !runtime.saveTranscripts) {
    return null;
  }

  if (!isDatabaseConfigured()) return null;
  const schema = await getSmartStudySchemaStatus();
  if (!schema.voiceMode) return null;

  try {
    const [row] = await db
      .insert(voiceMessages)
      .values({
        sessionId: params.sessionId,
        userId: params.userId,
        role: params.role,
        transcript: clean,
        intent: (params.intent || 'TUTOR').slice(0, 40),
        actionName: (params.actionName || '').slice(0, 60),
        actionStatus: (params.actionStatus || '').slice(0, 40),
        tokensIn: Math.max(0, Number(params.tokensIn || 0)),
        tokensOut: Math.max(0, Number(params.tokensOut || 0)),
        interrupted: Boolean(params.interrupted),
      })
      .returning({ id: voiceMessages.id });
    return row?.id || null;
  } catch {
    return null;
  }
}

export async function closeVoiceSession(
  userId: string,
  sessionId: string,
  durationSeconds?: number
): Promise<{ ok: boolean; durationSeconds: number }> {
  const runtime = activeRuntimeSessions.get(sessionId);
  if (runtime && runtime.session.userId !== userId) {
    const err = new Error('No autorizado para cerrar esta sesión.') as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }

  const computedDuration =
    durationSeconds !== undefined
      ? Math.max(0, Math.round(durationSeconds))
      : runtime
      ? Math.max(0, Math.round((Date.now() - new Date(runtime.session.startedAt).getTime()) / 1000))
      : 0;

  activeRuntimeSessions.delete(sessionId);

  if (isDatabaseConfigured()) {
    const schema = await getSmartStudySchemaStatus();
    if (schema.voiceMode) {
      await db
        .update(voiceSessions)
        .set({
          status: 'CLOSED',
          endedAt: new Date(),
          durationSeconds: computedDuration,
        })
        .where(and(eq(voiceSessions.id, sessionId), eq(voiceSessions.userId, userId)));
    }
  }

  await logVoiceProviderEvent({
    sessionId,
    userId,
    providerKey: runtime?.session.providerKey || 'unknown',
    eventType: 'SESSION_CLOSE',
  });

  return { ok: true, durationSeconds: computedDuration };
}

export async function listUserVoiceSessions(userId: string, limit = 25) {
  if (!isDatabaseConfigured()) return [];
  const schema = await getSmartStudySchemaStatus();
  if (!schema.voiceMode) return [];

  return db
    .select()
    .from(voiceSessions)
    .where(eq(voiceSessions.userId, userId))
    .orderBy(desc(voiceSessions.startedAt))
    .limit(Math.min(60, Math.max(1, limit)));
}

export async function getVoiceSessionMessages(userId: string, sessionId: string) {
  if (!isDatabaseConfigured()) return [];
  const schema = await getSmartStudySchemaStatus();
  if (!schema.voiceMode) return [];

  const [session] = await db
    .select()
    .from(voiceSessions)
    .where(and(eq(voiceSessions.id, sessionId), eq(voiceSessions.userId, userId)))
    .limit(1);

  if (!session) return null;

  const messages = await db
    .select()
    .from(voiceMessages)
    .where(eq(voiceMessages.sessionId, sessionId))
    .orderBy(voiceMessages.createdAt);

  return { session, messages };
}

export async function deleteVoiceSession(userId: string, sessionId: string): Promise<boolean> {
  activeRuntimeSessions.delete(sessionId);
  if (!isDatabaseConfigured()) return true;
  const schema = await getSmartStudySchemaStatus();
  if (!schema.voiceMode) return true;

  const deleted = await db
    .delete(voiceSessions)
    .where(and(eq(voiceSessions.id, sessionId), eq(voiceSessions.userId, userId)))
    .returning({ id: voiceSessions.id });
  return deleted.length > 0;
}
