import { and, count, desc, eq, gte, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import {
  profiles,
  voiceProviderLogs,
  voiceSessions,
  voiceSystemConfig,
  voiceUsage,
} from '../../db/schema.ts';
import {
  getUserCreditsSummary,
  releaseOrRefundReservation,
  reserveCreditsForOperation,
  settleCreditReservation,
  type CreditReservation,
} from '../ai/AICreditService.ts';
import { getSmartStudySchemaStatus } from '../smartStudySchema.ts';
import {
  VOICE_PROVIDER_MODES,
  type VoiceProviderMode,
  type VoiceProviderPreference,
  type VoiceSystemConfigState,
} from './types.ts';

const DEFAULT_SYSTEM_CONFIG: VoiceSystemConfigState = {
  schemaReady: false,
  enabled: true,
  defaultProvider: 'auto',
  allowedProviders: ['openai_realtime', 'gemini_live', 'stt_tts_fallback'],
  maxSessionMinutes: 30,
  creditCostPerTurn: 1,
  creditCostPerMinute: 1,
  allowStudyRoomShared: true,
  saveTranscriptsByDefault: true,
  retentionDays: 30,
  updatedAt: new Date().toISOString(),
};

let memorySystemConfig: VoiceSystemConfigState = { ...DEFAULT_SYSTEM_CONFIG };

function normalizeAllowedProviders(raw: unknown): VoiceProviderMode[] {
  if (!Array.isArray(raw)) return [...VOICE_PROVIDER_MODES];
  const filtered = raw
    .map((v) => String(v) as VoiceProviderMode)
    .filter((v) => VOICE_PROVIDER_MODES.includes(v));
  return filtered.length > 0 ? Array.from(new Set(filtered)) : ['stt_tts_fallback'];
}

export function getAvailableVoiceCapabilities(): {
  openaiRealtime: boolean;
  geminiLive: boolean;
  groqStt: boolean;
  sttTtsFallback: boolean;
} {
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  return {
    openaiRealtime: Boolean(openaiKey),
    geminiLive: Boolean(geminiKey),
    groqStt: Boolean(groqKey),
    // STT/TTS fallback always supports at least browser Web Speech or AI Gateway text when any AI provider is configured
    sttTtsFallback: true,
  };
}

export function selectVoiceProvider(params: {
  requestedProvider?: string;
  userPreferredProvider?: string;
  sysConfig: VoiceSystemConfigState;
  capabilities?: ReturnType<typeof getAvailableVoiceCapabilities>;
}): {
  providerKey: VoiceProviderMode;
  modelKey: string;
  fallbackUsed: boolean;
} {
  const caps = params.capabilities || getAvailableVoiceCapabilities();
  const allowed = new Set(params.sysConfig.allowedProviders);

  const isProviderReady = (mode: VoiceProviderMode): boolean => {
    if (!allowed.has(mode)) return false;
    if (mode === 'openai_realtime') return caps.openaiRealtime;
    if (mode === 'gemini_live') return caps.geminiLive;
    return true;
  };

  const modelFor = (mode: VoiceProviderMode): string => {
    if (mode === 'openai_realtime') return 'gpt-realtime';
    if (mode === 'gemini_live') return 'gemini-4-live';
    return caps.geminiLive ? 'gemini-4-hydrogen' : 'openai/gpt-oss-20b';
  };

  const candidates: VoiceProviderMode[] = [];
  const pushUnique = (m?: string) => {
    if (m && VOICE_PROVIDER_MODES.includes(m as VoiceProviderMode)) {
      const typed = m as VoiceProviderMode;
      if (!candidates.includes(typed)) candidates.push(typed);
    }
  };

  if (params.requestedProvider && params.requestedProvider !== 'auto') {
    pushUnique(params.requestedProvider);
  }
  if (params.userPreferredProvider && params.userPreferredProvider !== 'auto') {
    pushUnique(params.userPreferredProvider);
  }
  if (params.sysConfig.defaultProvider && params.sysConfig.defaultProvider !== 'auto') {
    pushUnique(params.sysConfig.defaultProvider);
  }

  // Canonical cascade: Gemini Live (low-latency included key) or OpenAI Realtime -> fallback STT/TTS
  pushUnique('openai_realtime');
  pushUnique('gemini_live');
  pushUnique('stt_tts_fallback');

  const chosen = candidates.find(isProviderReady) || 'stt_tts_fallback';
  const primaryRequested =
    params.requestedProvider && params.requestedProvider !== 'auto'
      ? (params.requestedProvider as VoiceProviderMode)
      : null;

  return {
    providerKey: chosen,
    modelKey: modelFor(chosen),
    fallbackUsed: Boolean(primaryRequested && primaryRequested !== chosen),
  };
}

export async function getVoiceSystemConfig(): Promise<VoiceSystemConfigState> {
  if (!isDatabaseConfigured()) {
    return { ...memorySystemConfig, schemaReady: false };
  }
  const schema = await getSmartStudySchemaStatus();
  if (!schema.voiceMode) {
    return { ...memorySystemConfig, schemaReady: false };
  }

  try {
    let [row] = await db
      .select()
      .from(voiceSystemConfig)
      .where(eq(voiceSystemConfig.id, 'default'))
      .limit(1);
    if (!row) {
      await db.insert(voiceSystemConfig).values({ id: 'default' }).onConflictDoNothing();
      [row] = await db
        .select()
        .from(voiceSystemConfig)
        .where(eq(voiceSystemConfig.id, 'default'))
        .limit(1);
    }
    if (!row) return { ...memorySystemConfig, schemaReady: true };

    const cfg: VoiceSystemConfigState = {
      schemaReady: true,
      enabled: Boolean(row.enabled),
      defaultProvider: (['auto', ...VOICE_PROVIDER_MODES].includes(row.defaultProvider)
        ? row.defaultProvider
        : 'auto') as VoiceProviderPreference,
      allowedProviders: normalizeAllowedProviders(row.allowedProvidersJson),
      maxSessionMinutes: Math.max(1, Math.min(120, Number(row.maxSessionMinutes || 30))),
      creditCostPerTurn: Math.max(0, Math.min(20, Number(row.creditCostPerTurn ?? 1))),
      creditCostPerMinute: Math.max(0, Math.min(20, Number(row.creditCostPerMinute ?? 1))),
      allowStudyRoomShared: Boolean(row.allowStudyRoomShared),
      saveTranscriptsByDefault: Boolean(row.saveTranscriptsByDefault),
      retentionDays: Math.max(1, Math.min(365, Number(row.retentionDays || 30))),
      updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
    };
    memorySystemConfig = cfg;
    return cfg;
  } catch {
    return { ...memorySystemConfig, schemaReady: false };
  }
}

export async function updateVoiceSystemConfig(
  patch: Partial<{
    enabled: boolean;
    defaultProvider: VoiceProviderPreference;
    allowedProviders: VoiceProviderMode[];
    maxSessionMinutes: number;
    creditCostPerTurn: number;
    creditCostPerMinute: number;
    allowStudyRoomShared: boolean;
    saveTranscriptsByDefault: boolean;
    retentionDays: number;
  }>
): Promise<VoiceSystemConfigState> {
  const current = await getVoiceSystemConfig();
  const next: VoiceSystemConfigState = {
    ...current,
    ...(patch.enabled !== undefined ? { enabled: Boolean(patch.enabled) } : {}),
    ...(patch.defaultProvider && ['auto', ...VOICE_PROVIDER_MODES].includes(patch.defaultProvider)
      ? { defaultProvider: patch.defaultProvider }
      : {}),
    ...(patch.allowedProviders
      ? { allowedProviders: normalizeAllowedProviders(patch.allowedProviders) }
      : {}),
    ...(patch.maxSessionMinutes !== undefined
      ? { maxSessionMinutes: Math.max(1, Math.min(120, Math.round(Number(patch.maxSessionMinutes)))) }
      : {}),
    ...(patch.creditCostPerTurn !== undefined
      ? { creditCostPerTurn: Math.max(0, Math.min(20, Math.round(Number(patch.creditCostPerTurn)))) }
      : {}),
    ...(patch.creditCostPerMinute !== undefined
      ? { creditCostPerMinute: Math.max(0, Math.min(20, Math.round(Number(patch.creditCostPerMinute)))) }
      : {}),
    ...(patch.allowStudyRoomShared !== undefined
      ? { allowStudyRoomShared: Boolean(patch.allowStudyRoomShared) }
      : {}),
    ...(patch.saveTranscriptsByDefault !== undefined
      ? { saveTranscriptsByDefault: Boolean(patch.saveTranscriptsByDefault) }
      : {}),
    ...(patch.retentionDays !== undefined
      ? { retentionDays: Math.max(1, Math.min(365, Math.round(Number(patch.retentionDays)))) }
      : {}),
    updatedAt: new Date().toISOString(),
  };

  memorySystemConfig = next;

  if (isDatabaseConfigured()) {
    const schema = await getSmartStudySchemaStatus();
    if (schema.voiceMode) {
      await db
        .insert(voiceSystemConfig)
        .values({
          id: 'default',
          enabled: next.enabled,
          defaultProvider: next.defaultProvider,
          allowedProvidersJson: next.allowedProviders,
          maxSessionMinutes: next.maxSessionMinutes,
          creditCostPerTurn: next.creditCostPerTurn,
          creditCostPerMinute: next.creditCostPerMinute,
          allowStudyRoomShared: next.allowStudyRoomShared,
          saveTranscriptsByDefault: next.saveTranscriptsByDefault,
          retentionDays: next.retentionDays,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: voiceSystemConfig.id,
          set: {
            enabled: next.enabled,
            defaultProvider: next.defaultProvider,
            allowedProvidersJson: next.allowedProviders,
            maxSessionMinutes: next.maxSessionMinutes,
            creditCostPerTurn: next.creditCostPerTurn,
            creditCostPerMinute: next.creditCostPerMinute,
            allowStudyRoomShared: next.allowStudyRoomShared,
            saveTranscriptsByDefault: next.saveTranscriptsByDefault,
            retentionDays: next.retentionDays,
            updatedAt: new Date(),
          },
        });
    }
  }

  return next;
}

export async function precheckVoiceCredits(userId: string): Promise<{
  allowed: boolean;
  creditsRemaining: number;
  planKey: string;
  creditCostPerTurn: number;
  reason?: string;
}> {
  const sysConfig = await getVoiceSystemConfig();
  if (!sysConfig.enabled) {
    return {
      allowed: false,
      creditsRemaining: 0,
      planKey: 'FREE',
      creditCostPerTurn: sysConfig.creditCostPerTurn,
      reason: 'El modo de voz está desactivado temporalmente por administración.',
    };
  }

  if (!isDatabaseConfigured()) {
    return {
      allowed: true,
      creditsRemaining: 100,
      planKey: 'FREE',
      creditCostPerTurn: sysConfig.creditCostPerTurn,
    };
  }

  try {
    const summary = await getUserCreditsSummary(userId);
    const remaining = Number(summary.balance?.creditsRemaining ?? 0);
    const locked =
      summary.balance?.temporaryLockUntil &&
      new Date(summary.balance.temporaryLockUntil).getTime() > Date.now();
    if (locked) {
      return {
        allowed: false,
        creditsRemaining: remaining,
        planKey: summary.balance?.planKey || 'FREE',
        creditCostPerTurn: sysConfig.creditCostPerTurn,
        reason: summary.balance?.lockReason || 'Tu acceso a MyStudent AI está bloqueado temporalmente.',
      };
    }
    if (sysConfig.creditCostPerTurn > 0 && remaining < sysConfig.creditCostPerTurn) {
      return {
        allowed: false,
        creditsRemaining: remaining,
        planKey: summary.balance?.planKey || 'FREE',
        creditCostPerTurn: sysConfig.creditCostPerTurn,
        reason: 'No te quedan suficientes créditos de IA para iniciar un turno por voz.',
      };
    }
    return {
      allowed: true,
      creditsRemaining: remaining,
      planKey: summary.balance?.planKey || 'FREE',
      creditCostPerTurn: sysConfig.creditCostPerTurn,
    };
  } catch (err) {
    return {
      allowed: false,
      creditsRemaining: 0,
      planKey: 'FREE',
      creditCostPerTurn: sysConfig.creditCostPerTurn,
      reason: err instanceof Error ? err.message : 'No se pudo verificar el saldo de créditos.',
    };
  }
}

const settledTurnKeys = new Set<string>();

export async function recordAndChargeVoiceTurn(params: {
  userId: string;
  sessionId: string;
  roomId?: string | null;
  providerKey: VoiceProviderMode;
  modelKey: string;
  turnId: string;
  inputAudioSeconds?: number;
  outputAudioSeconds?: number;
  inputTokens?: number;
  outputTokens?: number;
  fallbackUsed?: boolean;
  skipCreditCharge?: boolean;
}): Promise<{ creditsCharged: number; creditsRemaining?: number; deduplicated: boolean }> {
  const idempotencyKey = `voice-turn:${params.sessionId}:${params.turnId}`;
  if (settledTurnKeys.has(idempotencyKey)) {
    return { creditsCharged: 0, deduplicated: true };
  }
  settledTurnKeys.add(idempotencyKey);
  if (settledTurnKeys.size > 4000) {
    const first = settledTurnKeys.values().next().value;
    if (first) settledTurnKeys.delete(first);
  }

  const sysConfig = await getVoiceSystemConfig();
  const shouldCharge = !params.skipCreditCharge && sysConfig.creditCostPerTurn > 0;
  let creditsCharged = 0;
  let creditsRemaining: number | undefined;

  if (isDatabaseConfigured()) {
    let reservation: CreditReservation | null = null;
    try {
      if (shouldCharge) {
        reservation = await reserveCreditsForOperation(params.userId, 'voice_turn', {
          idempotencyKey,
          roomId: params.roomId || undefined,
          checkConcurrency: false,
          skipCreditCharge: false,
        });
        await settleCreditReservation(reservation);
        creditsCharged = reservation.creditCost;
        creditsRemaining = reservation.creditsAfterDebit;
      }
    } catch (err) {
      if (reservation) {
        await releaseOrRefundReservation(reservation, {
          reason: 'Fallback/rollback de turno de voz',
        }).catch(() => {});
      }
      if ((err as { code?: string })?.code === 'INSUFFICIENT_CREDITS') {
        throw err;
      }
    }

    const schema = await getSmartStudySchemaStatus();
    if (schema.voiceMode) {
      const estCost = Number(
        (
          ((params.inputTokens || 0) / 1_000_000) * 0.35 +
          ((params.outputTokens || 0) / 1_000_000) * 1.4
        ).toFixed(6)
      );
      try {
        await db.insert(voiceUsage).values({
          sessionId: params.sessionId,
          userId: params.userId,
          roomId: params.roomId || null,
          providerKey: params.providerKey,
          modelKey: params.modelKey,
          inputAudioSeconds: Math.max(0, Number(params.inputAudioSeconds || 0)),
          outputAudioSeconds: Math.max(0, Number(params.outputAudioSeconds || 0)),
          inputTokens: Math.max(0, Math.round(Number(params.inputTokens || 0))),
          outputTokens: Math.max(0, Math.round(Number(params.outputTokens || 0))),
          estimatedCostUsd: estCost,
          creditsCharged,
          fallbackUsed: Boolean(params.fallbackUsed),
        });
        await db
          .update(voiceSessions)
          .set({
            turnsCount: sql`${voiceSessions.turnsCount} + 1`,
            creditsCharged: sql`${voiceSessions.creditsCharged} + ${creditsCharged}`,
          })
          .where(eq(voiceSessions.id, params.sessionId));
      } catch {
        // ignore if test/synthetic session id
      }
    }
  }

  return { creditsCharged, creditsRemaining, deduplicated: false };
}

export async function logVoiceProviderEvent(params: {
  sessionId?: string | null;
  userId?: string | null;
  providerKey: string;
  eventType: string;
  latencyMs?: number;
  errorCode?: string;
  errorMessage?: string;
}): Promise<void> {
  if (!isDatabaseConfigured()) return;
  const schema = await getSmartStudySchemaStatus();
  if (!schema.voiceMode) return;
  try {
    await db.insert(voiceProviderLogs).values({
      sessionId: params.sessionId || null,
      userId: params.userId || null,
      providerKey: params.providerKey.slice(0, 40),
      eventType: params.eventType.slice(0, 40),
      latencyMs: Math.max(0, Math.round(Number(params.latencyMs || 0))),
      errorCode: (params.errorCode || '').slice(0, 60),
      errorMessage: (params.errorMessage || '').slice(0, 400),
    });
  } catch {
    // non-fatal telemetry write
  }
}

export async function getVoiceAdminOverview() {
  const config = await getVoiceSystemConfig();
  const capabilities = getAvailableVoiceCapabilities();

  if (!isDatabaseConfigured() || !config.schemaReady) {
    return {
      config,
      capabilities,
      today: { sessions: 0, turns: 0, creditsCharged: 0, estimatedCostUsd: 0 },
      byProvider: [],
      recentLogs: [],
    };
  }

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const [todaySessionsRows, todayUsageRows, byProviderRows, logRows] = await Promise.all([
    db
      .select({ total: count() })
      .from(voiceSessions)
      .where(gte(voiceSessions.startedAt, startOfDay)),
    db
      .select({
        turns: count(),
        creditsCharged: sql<number>`COALESCE(SUM(${voiceUsage.creditsCharged}), 0)`,
        estimatedCostUsd: sql<number>`COALESCE(SUM(${voiceUsage.estimatedCostUsd}), 0)`,
      })
      .from(voiceUsage)
      .where(gte(voiceUsage.createdAt, startOfDay)),
    db
      .select({
        providerKey: voiceUsage.providerKey,
        turns: count(),
        creditsCharged: sql<number>`COALESCE(SUM(${voiceUsage.creditsCharged}), 0)`,
        inputTokens: sql<number>`COALESCE(SUM(${voiceUsage.inputTokens}), 0)`,
        outputTokens: sql<number>`COALESCE(SUM(${voiceUsage.outputTokens}), 0)`,
        estimatedCostUsd: sql<number>`COALESCE(SUM(${voiceUsage.estimatedCostUsd}), 0)`,
      })
      .from(voiceUsage)
      .groupBy(voiceUsage.providerKey),
    db
      .select({
        id: voiceProviderLogs.id,
        sessionId: voiceProviderLogs.sessionId,
        userId: voiceProviderLogs.userId,
        displayName: profiles.displayName,
        providerKey: voiceProviderLogs.providerKey,
        eventType: voiceProviderLogs.eventType,
        latencyMs: voiceProviderLogs.latencyMs,
        errorCode: voiceProviderLogs.errorCode,
        errorMessage: voiceProviderLogs.errorMessage,
        createdAt: voiceProviderLogs.createdAt,
      })
      .from(voiceProviderLogs)
      .leftJoin(profiles, eq(profiles.id, voiceProviderLogs.userId))
      .orderBy(desc(voiceProviderLogs.createdAt))
      .limit(40),
  ]);

  return {
    config,
    capabilities,
    today: {
      sessions: Number(todaySessionsRows[0]?.total || 0),
      turns: Number(todayUsageRows[0]?.turns || 0),
      creditsCharged: Number(todayUsageRows[0]?.creditsCharged || 0),
      estimatedCostUsd: Number(todayUsageRows[0]?.estimatedCostUsd || 0),
    },
    byProvider: byProviderRows.map((r) => ({
      providerKey: r.providerKey,
      turns: Number(r.turns || 0),
      creditsCharged: Number(r.creditsCharged || 0),
      inputTokens: Number(r.inputTokens || 0),
      outputTokens: Number(r.outputTokens || 0),
      estimatedCostUsd: Number(r.estimatedCostUsd || 0),
    })),
    recentLogs: logRows,
  };
}
