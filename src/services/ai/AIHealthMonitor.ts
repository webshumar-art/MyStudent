import { desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { aiProviderHealth, aiRouterEvents } from '../../db/schema.ts';
import { getSmartStudySchemaStatus } from '../smartStudySchema.ts';
import { ALL_AI_PROVIDER_KEYS, type AICircuitState, type AIProviderKey } from './types.ts';

export interface ProviderHealthSnapshot {
  providerKey: AIProviderKey;
  circuitState: AICircuitState;
  consecutiveFailures: number;
  totalRequests: number;
  totalFailures: number;
  totalFallbacks: number;
  avgLatencyMs: number;
  lastErrorCode: string;
  lastErrorMessage: string;
  lastFailureAt: string | null;
  lastSuccessAt: string | null;
  openedAt: string | null;
  cooldownUntil: string | null;
}

const FAILURE_THRESHOLD = Math.max(2, Number(process.env.AI_CIRCUIT_FAILURE_THRESHOLD || 3));
const COOLDOWN_MS = Math.max(15_000, Number(process.env.AI_CIRCUIT_COOLDOWN_MS || 60_000));

const memoryHealth = new Map<AIProviderKey, ProviderHealthSnapshot>();

function getDefaultSnapshot(providerKey: AIProviderKey): ProviderHealthSnapshot {
  return {
    providerKey,
    circuitState: 'CLOSED',
    consecutiveFailures: 0,
    totalRequests: 0,
    totalFailures: 0,
    totalFallbacks: 0,
    avgLatencyMs: 0,
    lastErrorCode: '',
    lastErrorMessage: '',
    lastFailureAt: null,
    lastSuccessAt: null,
    openedAt: null,
    cooldownUntil: null,
  };
}

function getMemHealth(providerKey: AIProviderKey): ProviderHealthSnapshot {
  let snap = memoryHealth.get(providerKey);
  if (!snap) {
    snap = getDefaultSnapshot(providerKey);
    memoryHealth.set(providerKey, snap);
  }
  return snap;
}

export async function getProviderHealthSnapshot(
  providerKey: AIProviderKey
): Promise<ProviderHealthSnapshot> {
  const mem = getMemHealth(providerKey);
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.aiInfraV2) return mem;

    const [row] = await db
      .select()
      .from(aiProviderHealth)
      .where(eq(aiProviderHealth.providerKey, providerKey))
      .limit(1);

    if (!row) {
      await db
        .insert(aiProviderHealth)
        .values({ providerKey, circuitState: 'CLOSED' })
        .onConflictDoNothing();
      return mem;
    }

    const snap: ProviderHealthSnapshot = {
      providerKey,
      circuitState: (row.circuitState as AICircuitState) || 'CLOSED',
      consecutiveFailures: Number(row.consecutiveFailures || 0),
      totalRequests: Number(row.totalRequests || 0),
      totalFailures: Number(row.totalFailures || 0),
      totalFallbacks: Number(row.totalFallbacks || 0),
      avgLatencyMs: Number(row.avgLatencyMs || 0),
      lastErrorCode: row.lastErrorCode || '',
      lastErrorMessage: row.lastErrorMessage || '',
      lastFailureAt: row.lastFailureAt ? new Date(row.lastFailureAt).toISOString() : null,
      lastSuccessAt: row.lastSuccessAt ? new Date(row.lastSuccessAt).toISOString() : null,
      openedAt: row.openedAt ? new Date(row.openedAt).toISOString() : null,
      cooldownUntil: row.cooldownUntil ? new Date(row.cooldownUntil).toISOString() : null,
    };
    memoryHealth.set(providerKey, snap);
    return snap;
  } catch {
    return mem;
  }
}

export async function getAllProviderHealthSnapshots(): Promise<ProviderHealthSnapshot[]> {
  return Promise.all(ALL_AI_PROVIDER_KEYS.map((k) => getProviderHealthSnapshot(k)));
}

export async function canUseProvider(
  providerKey: AIProviderKey
): Promise<{ allowed: boolean; circuitState: AICircuitState }> {
  const snap = await getProviderHealthSnapshot(providerKey);
  if (snap.circuitState === 'CLOSED') {
    return { allowed: true, circuitState: 'CLOSED' };
  }
  if (snap.circuitState === 'HALF_OPEN') {
    return { allowed: true, circuitState: 'HALF_OPEN' };
  }

  const now = Date.now();
  const cooldownMs = snap.cooldownUntil ? new Date(snap.cooldownUntil).getTime() : 0;
  if (cooldownMs <= now) {
    // Transition OPEN -> HALF_OPEN for probe
    snap.circuitState = 'HALF_OPEN';
    memoryHealth.set(providerKey, snap);
    try {
      const schema = await getSmartStudySchemaStatus();
      if (schema.aiInfraV2) {
        await db
          .update(aiProviderHealth)
          .set({ circuitState: 'HALF_OPEN', updatedAt: new Date() })
          .where(eq(aiProviderHealth.providerKey, providerKey));
      }
      await recordRouterEvent({
        operationKey: 'system',
        eventType: 'CIRCUIT_HALF_OPEN',
        fromProvider: providerKey,
        toProvider: providerKey,
        reason: 'Cooldown expirado: probando recuperación del proveedor.',
      });
    } catch {
      // non-fatal
    }
    return { allowed: true, circuitState: 'HALF_OPEN' };
  }

  return { allowed: false, circuitState: 'OPEN' };
}

export async function recordProviderSuccess(
  providerKey: AIProviderKey,
  latencyMs: number
): Promise<void> {
  const snap = await getProviderHealthSnapshot(providerKey);
  const wasNotClosed = snap.circuitState !== 'CLOSED';
  const prevReq = snap.totalRequests;
  const nextReq = prevReq + 1;
  const safeLatency = Math.max(0, Math.round(latencyMs));
  const nextAvg =
    prevReq <= 0 ? safeLatency : Math.round((snap.avgLatencyMs * prevReq + safeLatency) / nextReq);

  const now = new Date();
  snap.circuitState = 'CLOSED';
  snap.consecutiveFailures = 0;
  snap.totalRequests = nextReq;
  snap.avgLatencyMs = nextAvg;
  snap.lastSuccessAt = now.toISOString();
  snap.openedAt = null;
  snap.cooldownUntil = null;
  memoryHealth.set(providerKey, snap);

  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.aiInfraV2) return;

    await db
      .insert(aiProviderHealth)
      .values({
        providerKey,
        circuitState: 'CLOSED',
        consecutiveFailures: 0,
        totalRequests: nextReq,
        totalFailures: snap.totalFailures,
        totalFallbacks: snap.totalFallbacks,
        avgLatencyMs: nextAvg,
        lastSuccessAt: now,
        openedAt: null,
        cooldownUntil: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: aiProviderHealth.providerKey,
        set: {
          circuitState: 'CLOSED',
          consecutiveFailures: 0,
          totalRequests: nextReq,
          avgLatencyMs: nextAvg,
          lastSuccessAt: now,
          openedAt: null,
          cooldownUntil: null,
          updatedAt: now,
        },
      });

    if (wasNotClosed) {
      await recordRouterEvent({
        operationKey: 'system',
        eventType: 'CIRCUIT_CLOSE',
        fromProvider: providerKey,
        toProvider: providerKey,
        reason: 'Proveedor recuperado correctamente.',
        latencyMs: safeLatency,
      });
    }
  } catch {
    // non-fatal
  }
}

export async function recordProviderFailure(
  providerKey: AIProviderKey,
  errorCode: string,
  errorMessage: string,
  options: { openImmediately?: boolean } = {}
): Promise<{ openedNow: boolean; circuitState: AICircuitState }> {
  const snap = await getProviderHealthSnapshot(providerKey);
  const now = new Date();
  const prevState = snap.circuitState;

  snap.totalRequests += 1;
  snap.totalFailures += 1;
  snap.consecutiveFailures += 1;
  snap.lastErrorCode = errorCode.slice(0, 80);
  snap.lastErrorMessage = errorMessage.slice(0, 300);
  snap.lastFailureAt = now.toISOString();

  const shouldOpen =
    options.openImmediately ||
    prevState === 'HALF_OPEN' ||
    snap.consecutiveFailures >= FAILURE_THRESHOLD;

  let openedNow = false;
  let openedAtDate: Date | null = snap.openedAt ? new Date(snap.openedAt) : null;
  let cooldownDate: Date | null = snap.cooldownUntil ? new Date(snap.cooldownUntil) : null;

  if (shouldOpen) {
    if (prevState !== 'OPEN') openedNow = true;
    snap.circuitState = 'OPEN';
    openedAtDate = now;
    cooldownDate = new Date(now.getTime() + COOLDOWN_MS);
    snap.openedAt = openedAtDate.toISOString();
    snap.cooldownUntil = cooldownDate.toISOString();
  }

  memoryHealth.set(providerKey, snap);

  try {
    const schema = await getSmartStudySchemaStatus();
    if (schema.aiInfraV2) {
      await db
        .insert(aiProviderHealth)
        .values({
          providerKey,
          circuitState: snap.circuitState,
          consecutiveFailures: snap.consecutiveFailures,
          totalRequests: snap.totalRequests,
          totalFailures: snap.totalFailures,
          totalFallbacks: snap.totalFallbacks,
          avgLatencyMs: snap.avgLatencyMs,
          lastErrorCode: snap.lastErrorCode,
          lastErrorMessage: snap.lastErrorMessage,
          lastFailureAt: now,
          openedAt: openedAtDate,
          cooldownUntil: cooldownDate,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: aiProviderHealth.providerKey,
          set: {
            circuitState: snap.circuitState,
            consecutiveFailures: snap.consecutiveFailures,
            totalRequests: snap.totalRequests,
            totalFailures: snap.totalFailures,
            lastErrorCode: snap.lastErrorCode,
            lastErrorMessage: snap.lastErrorMessage,
            lastFailureAt: now,
            openedAt: openedAtDate,
            cooldownUntil: cooldownDate,
            updatedAt: now,
          },
        });

      if (openedNow) {
        await recordRouterEvent({
          operationKey: 'system',
          eventType: 'CIRCUIT_OPEN',
          fromProvider: providerKey,
          reason: `${errorCode}: ${errorMessage.slice(0, 140)}`,
        });
      }
    }
  } catch {
    // non-fatal
  }

  return { openedNow, circuitState: snap.circuitState };
}

export async function recordProviderFallbackCount(providerKey: AIProviderKey): Promise<void> {
  const snap = await getProviderHealthSnapshot(providerKey);
  snap.totalFallbacks += 1;
  memoryHealth.set(providerKey, snap);
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.aiInfraV2) return;
    await db
      .update(aiProviderHealth)
      .set({ totalFallbacks: snap.totalFallbacks, updatedAt: new Date() })
      .where(eq(aiProviderHealth.providerKey, providerKey));
  } catch {
    // non-fatal
  }
}

export async function resetProviderCircuit(providerKey: AIProviderKey): Promise<ProviderHealthSnapshot> {
  const snap = await getProviderHealthSnapshot(providerKey);
  const now = new Date();
  snap.circuitState = 'CLOSED';
  snap.consecutiveFailures = 0;
  snap.openedAt = null;
  snap.cooldownUntil = null;
  memoryHealth.set(providerKey, snap);

  try {
    const schema = await getSmartStudySchemaStatus();
    if (schema.aiInfraV2) {
      await db
        .insert(aiProviderHealth)
        .values({
          providerKey,
          circuitState: 'CLOSED',
          consecutiveFailures: 0,
          openedAt: null,
          cooldownUntil: null,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: aiProviderHealth.providerKey,
          set: {
            circuitState: 'CLOSED',
            consecutiveFailures: 0,
            openedAt: null,
            cooldownUntil: null,
            updatedAt: now,
          },
        });

      await recordRouterEvent({
        operationKey: 'system',
        eventType: 'CIRCUIT_CLOSE',
        fromProvider: providerKey,
        toProvider: providerKey,
        reason: 'Reinicio manual del circuit breaker por administración.',
      });
    }
  } catch {
    // non-fatal
  }
  return snap;
}

export async function recordRouterEvent(params: {
  queueJobId?: string | null;
  userId?: string | null;
  roomId?: string | null;
  operationKey: string;
  eventType:
    | 'SELECTED'
    | 'RETRY'
    | 'FALLBACK'
    | 'CIRCUIT_OPEN'
    | 'CIRCUIT_HALF_OPEN'
    | 'CIRCUIT_CLOSE'
    | 'MIDSTREAM_ABORT'
    | 'CANCELLED';
  fromProvider?: string;
  fromModel?: string;
  toProvider?: string;
  toModel?: string;
  attempt?: number;
  reason?: string;
  latencyMs?: number;
}): Promise<void> {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.aiInfraV2) return;
    await db.insert(aiRouterEvents).values({
      queueJobId: params.queueJobId || null,
      userId: params.userId || null,
      roomId: params.roomId || null,
      operationKey: params.operationKey,
      eventType: params.eventType,
      fromProvider: (params.fromProvider || '').slice(0, 40),
      fromModel: (params.fromModel || '').slice(0, 80),
      toProvider: (params.toProvider || '').slice(0, 40),
      toModel: (params.toModel || '').slice(0, 80),
      attempt: Math.max(1, Number(params.attempt || 1)),
      reason: (params.reason || '').slice(0, 260),
      latencyMs: Math.max(0, Math.round(params.latencyMs || 0)),
    });
  } catch {
    // non-fatal telemetry write
  }
}

export async function getRecentRouterEvents(limit = 50) {
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.aiInfraV2) return [];
    return await db
      .select({
        id: aiRouterEvents.id,
        queueJobId: aiRouterEvents.queueJobId,
        roomId: aiRouterEvents.roomId,
        operationKey: aiRouterEvents.operationKey,
        eventType: aiRouterEvents.eventType,
        fromProvider: aiRouterEvents.fromProvider,
        fromModel: aiRouterEvents.fromModel,
        toProvider: aiRouterEvents.toProvider,
        toModel: aiRouterEvents.toModel,
        attempt: aiRouterEvents.attempt,
        reason: aiRouterEvents.reason,
        latencyMs: aiRouterEvents.latencyMs,
        createdAt: aiRouterEvents.createdAt,
      })
      .from(aiRouterEvents)
      .orderBy(desc(aiRouterEvents.createdAt))
      .limit(Math.min(200, Math.max(1, limit)));
  } catch {
    return [];
  }
}
