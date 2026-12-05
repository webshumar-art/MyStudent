import crypto from 'crypto';
import { and, count, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { aiCreditBalances, aiQueueJobs } from '../../db/schema.ts';
import { getSmartStudySchemaStatus } from '../smartStudySchema.ts';
import { reconcileStaleReservations } from './AICreditService.ts';
import type { AIJobScope, AIOperationKey, AIProviderKey, AIQueueStatus } from './types.ts';

const ACTIVE_QUEUE_STATUSES: AIQueueStatus[] = [
  'RECEIVED',
  'VALIDATING',
  'QUEUED',
  'PROCESSING',
  'RECOVERING',
];

const DEFAULT_ROOM_CONCURRENCY = Math.max(1, Number(process.env.AI_MAX_CONCURRENT_PER_ROOM || 2));
const DEFAULT_PROVIDER_CONCURRENCY = Math.max(
  2,
  Number(process.env.AI_MAX_CONCURRENT_PER_PROVIDER || 12)
);
const DEFAULT_QUEUE_WAIT_TIMEOUT_MS = Math.max(
  5_000,
  Number(process.env.AI_QUEUE_WAIT_TIMEOUT_MS || 25_000)
);

const activeControllers = new Map<string, AbortController>();
const activeMemoryJobs = new Map<
  string,
  {
    id: string;
    userId: string;
    roomId?: string;
    providerKey?: string;
    status: AIQueueStatus;
    idempotencyKey: string;
    createdAt: number;
  }
>();

export interface EnqueuedJobHandle {
  jobId: string;
  idempotencyKey: string;
  controller: AbortController;
  persistent: boolean;
}

function makeQueueError(message: string, code: string) {
  const err = new Error(message) as Error & { code?: string };
  err.code = code;
  return err;
}

export async function enqueueAIJob(params: {
  userId: string;
  initiatorUserId: string;
  roomId?: string;
  scope: AIJobScope;
  operationKey: AIOperationKey;
  idempotencyKey?: string;
  priority?: number;
  maxAttempts?: number;
  signal?: AbortSignal;
}): Promise<EnqueuedJobHandle> {
  const schema = await getSmartStudySchemaStatus();
  const idempotencyKey = params.idempotencyKey?.trim() || crypto.randomUUID();
  const controller = new AbortController();

  if (params.signal) {
    if (params.signal.aborted) controller.abort();
    else params.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  if (schema.aiInfraV2) {
    // Check deduplication on (userId, idempotencyKey)
    const [existing] = await db
      .select()
      .from(aiQueueJobs)
      .where(
        and(
          eq(aiQueueJobs.userId, params.userId),
          eq(aiQueueJobs.idempotencyKey, idempotencyKey)
        )
      )
      .limit(1);

    if (existing) {
      if (ACTIVE_QUEUE_STATUSES.includes(existing.status as AIQueueStatus)) {
        throw makeQueueError(
          'Esta solicitud ya se está procesando en la cola de IA.',
          'DUPLICATE_IN_FLIGHT'
        );
      }
      // Fresh retry idempotency key for completed/failed historical keys
      const retryKey = `${idempotencyKey}:retry:${Date.now()}`;
      const [inserted] = await db
        .insert(aiQueueJobs)
        .values({
          userId: params.userId,
          initiatorUserId: params.initiatorUserId,
          roomId: params.roomId || null,
          operationKey: params.operationKey,
          scope: params.scope,
          idempotencyKey: retryKey,
          status: 'RECEIVED',
          priority: params.priority ?? 50,
          maxAttempts: params.maxAttempts ?? 3,
          expiresAt: new Date(Date.now() + 180_000),
          heartbeatAt: new Date(),
        })
        .returning({ id: aiQueueJobs.id });

      activeControllers.set(inserted.id, controller);
      return { jobId: inserted.id, idempotencyKey: retryKey, controller, persistent: true };
    }

    const [inserted] = await db
      .insert(aiQueueJobs)
      .values({
        userId: params.userId,
        initiatorUserId: params.initiatorUserId,
        roomId: params.roomId || null,
        operationKey: params.operationKey,
        scope: params.scope,
        idempotencyKey,
        status: 'RECEIVED',
        priority: params.priority ?? 50,
        maxAttempts: params.maxAttempts ?? 3,
        expiresAt: new Date(Date.now() + 180_000),
        heartbeatAt: new Date(),
      })
      .returning({ id: aiQueueJobs.id });

    activeControllers.set(inserted.id, controller);
    return { jobId: inserted.id, idempotencyKey, controller, persistent: true };
  }

  // Fallback in-memory queue tracking when 0020 migration isn't yet applied
  for (const job of activeMemoryJobs.values()) {
    if (
      job.userId === params.userId &&
      job.idempotencyKey === idempotencyKey &&
      ACTIVE_QUEUE_STATUSES.includes(job.status)
    ) {
      throw makeQueueError(
        'Esta solicitud ya se está procesando en la cola de IA.',
        'DUPLICATE_IN_FLIGHT'
      );
    }
  }
  const jobId = crypto.randomUUID();
  activeControllers.set(jobId, controller);
  activeMemoryJobs.set(jobId, {
    id: jobId,
    userId: params.userId,
    roomId: params.roomId,
    status: 'RECEIVED',
    idempotencyKey,
    createdAt: Date.now(),
  });
  return { jobId, idempotencyKey, controller, persistent: false };
}

export async function updateQueueJobStatus(
  handle: EnqueuedJobHandle,
  status: AIQueueStatus,
  patch: {
    providerKey?: string;
    modelKey?: string;
    attempts?: number;
    errorCode?: string;
    errorMessage?: string;
  } = {}
): Promise<void> {
  const mem = activeMemoryJobs.get(handle.jobId);
  if (mem) {
    mem.status = status;
    if (patch.providerKey) mem.providerKey = patch.providerKey;
  }

  if (!handle.persistent) {
    if (['COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED'].includes(status)) {
      activeControllers.delete(handle.jobId);
      activeMemoryJobs.delete(handle.jobId);
    }
    return;
  }

  const now = new Date();
  const updates: Record<string, unknown> = {
    status,
    heartbeatAt: now,
    updatedAt: now,
  };
  if (status === 'PROCESSING' || status === 'RECOVERING') {
    updates.startedAt = now;
  }
  if (['COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED'].includes(status)) {
    updates.completedAt = now;
    activeControllers.delete(handle.jobId);
  }
  if (patch.providerKey !== undefined) updates.providerKey = patch.providerKey;
  if (patch.modelKey !== undefined) updates.modelKey = patch.modelKey;
  if (patch.attempts !== undefined) updates.attempts = patch.attempts;
  if (patch.errorCode !== undefined) updates.errorCode = patch.errorCode.slice(0, 80);
  if (patch.errorMessage !== undefined) updates.errorMessage = patch.errorMessage.slice(0, 300);

  try {
    await db.update(aiQueueJobs).set(updates).where(eq(aiQueueJobs.id, handle.jobId));
  } catch {
    // non-fatal
  }
}

export async function waitForQueueExecutionSlot(params: {
  handle: EnqueuedJobHandle;
  userId: string;
  roomId?: string;
  userConcurrencyLimit: number;
  onQueuedWait?: () => void;
}): Promise<void> {
  const deadline = Date.now() + DEFAULT_QUEUE_WAIT_TIMEOUT_MS;
  let notifiedQueued = false;

  while (true) {
    if (params.handle.controller.signal.aborted) {
      await updateQueueJobStatus(params.handle, 'CANCELLED', { errorCode: 'ABORTED' });
      throw makeQueueError('Solicitud cancelada.', 'ABORTED');
    }

    let userActive = 0;
    let roomActive = 0;

    if (params.handle.persistent) {
      const [userRow] = await db
        .select({ value: count() })
        .from(aiQueueJobs)
        .where(
          and(
            eq(aiQueueJobs.userId, params.userId),
            inArray(aiQueueJobs.status, ['PROCESSING', 'RECOVERING'])
          )
        );
      userActive = Number(userRow?.value || 0);

      if (params.roomId) {
        const [roomRow] = await db
          .select({ value: count() })
          .from(aiQueueJobs)
          .where(
            and(
              eq(aiQueueJobs.roomId, params.roomId),
              inArray(aiQueueJobs.status, ['PROCESSING', 'RECOVERING'])
            )
          );
        roomActive = Number(roomRow?.value || 0);
      }
    } else {
      for (const j of activeMemoryJobs.values()) {
        if (j.id === params.handle.jobId) continue;
        if (j.status !== 'PROCESSING' && j.status !== 'RECOVERING') continue;
        if (j.userId === params.userId) userActive += 1;
        if (params.roomId && j.roomId === params.roomId) roomActive += 1;
      }
    }

    const userLimit = Math.max(1, params.userConcurrencyLimit);
    if (userActive < userLimit && (!params.roomId || roomActive < DEFAULT_ROOM_CONCURRENCY)) {
      return;
    }

    if (!notifiedQueued) {
      notifiedQueued = true;
      await updateQueueJobStatus(params.handle, 'QUEUED');
      params.onQueuedWait?.();
    }

    if (Date.now() >= deadline) {
      await updateQueueJobStatus(params.handle, 'EXPIRED', {
        errorCode: 'QUEUE_WAIT_TIMEOUT',
        errorMessage: 'Tiempo máximo de espera en cola agotado.',
      });
      throw makeQueueError(
        'La cola de procesamiento tiene alta demanda en este momento. Inténtalo de nuevo en unos segundos.',
        'QUEUE_TIMEOUT'
      );
    }

    await new Promise((resolve) => setTimeout(resolve, 450));
  }
}

export async function isProviderSlotAvailable(
  providerKey: AIProviderKey,
  persistent: boolean
): Promise<boolean> {
  if (!persistent) {
    let active = 0;
    for (const j of activeMemoryJobs.values()) {
      if (j.providerKey === providerKey && (j.status === 'PROCESSING' || j.status === 'RECOVERING')) {
        active += 1;
      }
    }
    return active < DEFAULT_PROVIDER_CONCURRENCY;
  }
  try {
    const [row] = await db
      .select({ value: count() })
      .from(aiQueueJobs)
      .where(
        and(
          eq(aiQueueJobs.providerKey, providerKey),
          inArray(aiQueueJobs.status, ['PROCESSING', 'RECOVERING'])
        )
      );
    return Number(row?.value || 0) < DEFAULT_PROVIDER_CONCURRENCY;
  } catch {
    return true;
  }
}

export async function cancelQueueJob(jobId: string, actorUserId: string, isAdmin = false) {
  const controller = activeControllers.get(jobId);
  if (controller) {
    controller.abort();
  }
  const mem = activeMemoryJobs.get(jobId);
  if (mem && (isAdmin || mem.userId === actorUserId)) {
    mem.status = 'CANCELLED';
    activeControllers.delete(jobId);
    activeMemoryJobs.delete(jobId);
  }

  const schema = await getSmartStudySchemaStatus();
  if (!schema.aiInfraV2) return { cancelled: Boolean(controller || mem) };

  const [job] = await db.select().from(aiQueueJobs).where(eq(aiQueueJobs.id, jobId)).limit(1);
  if (!job) return { cancelled: false };
  if (!isAdmin && job.userId !== actorUserId && job.initiatorUserId !== actorUserId) {
    throw makeQueueError('No tienes permiso para cancelar este trabajo.', 'FORBIDDEN');
  }
  if (!ACTIVE_QUEUE_STATUSES.includes(job.status as AIQueueStatus)) {
    return { cancelled: false, status: job.status };
  }

  await db
    .update(aiQueueJobs)
    .set({
      status: 'CANCELLED',
      errorCode: 'CANCELLED',
      errorMessage: isAdmin ? 'Cancelado por administración' : 'Cancelado por el usuario',
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(aiQueueJobs.id, jobId));

  return { cancelled: true, status: 'CANCELLED' };
}

export async function recoverStaleJobs(staleSeconds = 120): Promise<{
  expiredJobs: number;
  releasedReservations: number;
}> {
  const schema = await getSmartStudySchemaStatus();
  let expiredJobs = 0;

  if (schema.aiInfraV2) {
    try {
      const cutoff = new Date(Date.now() - Math.max(30, staleSeconds) * 1000);
      const staleRows = await db
        .update(aiQueueJobs)
        .set({
          status: 'EXPIRED',
          errorCode: 'STALE_JOB_RECOVERED',
          errorMessage: 'Trabajo expirado automáticamente tras reinicio o inactividad.',
          completedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(
          and(
            inArray(aiQueueJobs.status, ACTIVE_QUEUE_STATUSES),
            lt(aiQueueJobs.updatedAt, cutoff)
          )
        )
        .returning({ id: aiQueueJobs.id });

      expiredJobs = staleRows.length;

      // Keep active_requests coherent if no processing jobs remain
      if (expiredJobs > 0) {
        await db.execute(sql`
          UPDATE public.ai_credit_balances b
          SET active_requests = COALESCE((
            SELECT COUNT(*)::int FROM public.ai_queue_jobs j
            WHERE j.user_id = b.user_id AND j.status IN ('PROCESSING', 'RECOVERING')
          ), 0)
          WHERE b.active_requests > 0
        `);
      }
    } catch {
      // non-fatal
    }
  }

  const releasedReservations = await reconcileStaleReservations(15);
  return { expiredJobs, releasedReservations };
}

export async function getAdminQueueOverview() {
  const schema = await getSmartStudySchemaStatus();
  if (!schema.aiInfraV2) {
    return {
      schemaReady: false,
      countsByStatus: {},
      recentJobs: Array.from(activeMemoryJobs.values()),
    };
  }

  const [statusRows, recentJobs] = await Promise.all([
    db
      .select({
        status: aiQueueJobs.status,
        total: count(),
      })
      .from(aiQueueJobs)
      .groupBy(aiQueueJobs.status),
    db
      .select({
        id: aiQueueJobs.id,
        userId: aiQueueJobs.userId,
        roomId: aiQueueJobs.roomId,
        operationKey: aiQueueJobs.operationKey,
        scope: aiQueueJobs.scope,
        status: aiQueueJobs.status,
        priority: aiQueueJobs.priority,
        providerKey: aiQueueJobs.providerKey,
        modelKey: aiQueueJobs.modelKey,
        attempts: aiQueueJobs.attempts,
        errorCode: aiQueueJobs.errorCode,
        queuedAt: aiQueueJobs.queuedAt,
        startedAt: aiQueueJobs.startedAt,
        completedAt: aiQueueJobs.completedAt,
      })
      .from(aiQueueJobs)
      .orderBy(desc(aiQueueJobs.createdAt))
      .limit(50),
  ]);

  const countsByStatus: Record<string, number> = {};
  for (const r of statusRows) {
    countsByStatus[r.status] = Number(r.total || 0);
  }

  return {
    schemaReady: true,
    countsByStatus,
    recentJobs,
  };
}
