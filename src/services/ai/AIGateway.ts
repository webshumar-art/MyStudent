import { getUserEntitlements } from '../billing/PlanEntitlementService.ts';
import {
  releaseOrRefundReservation,
  reserveCreditsForOperation,
  settleCreditReservation,
  type CreditReservation,
} from './AICreditService.ts';
import {
  recordProviderFailure,
  recordProviderFallbackCount,
  recordProviderSuccess,
  recordRouterEvent,
} from './AIHealthMonitor.ts';
import { resolveModelCandidates, type RoutedModelSelection } from './AIModelRouter.ts';
import {
  enqueueAIJob,
  isProviderSlotAvailable,
  updateQueueJobStatus,
  waitForQueueExecutionSlot,
  type EnqueuedJobHandle,
} from './AIQueueService.ts';
import { recordUsageAndEvaluateBudget } from './AIUsageService.ts';
import type {
  AIChatHistoryItem,
  AIGatewayExecutionMeta,
  AIGatewayResult,
  AIProviderError,
  AIProviderGenerateInput,
  AIProviderResult,
  ResolvedDocumentInput,
  ThinkingEffort,
} from './types.ts';

export interface AIGatewayRequestInput {
  meta: AIGatewayExecutionMeta;
  systemInstruction: string;
  prompt: string;
  history?: AIChatHistoryItem[];
  documents?: ResolvedDocumentInput[];
  maxOutputTokens?: number;
  thinkingEffort?: ThinkingEffort;
  responseSchema?: unknown;
  jsonMode?: boolean;
}

function getPriorityForPlan(planKey: string, operationKey: string): number {
  let base = planKey === 'PRO' ? 30 : planKey === 'PLUS' ? 40 : 50;
  if (operationKey === 'study_plan' || operationKey === 'summarize_full') {
    base += 10;
  }
  return base;
}

function jitterBackoffMs(attemptIndex: number): number {
  const base = 350 * Math.pow(2, attemptIndex);
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(2500, base + jitter);
}

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (err && typeof err === 'object') {
    const code = (err as AIProviderError).code;
    if (code === 'ABORTED' || (err as Error).name === 'AbortError') return true;
  }
  return false;
}

function isHardNonRetryableProviderError(err: unknown): boolean {
  const code = (err as AIProviderError)?.code || '';
  return (
    code === 'PROVIDER_AUTH_ERROR' ||
    code === 'MODEL_REQUIRES_BILLING' ||
    code === 'PROVIDER_NOT_CONFIGURED'
  );
}

function isTransientRetryableError(err: unknown): boolean {
  const e = err as AIProviderError | undefined;
  if (!e) return false;
  if (e.retryable) return true;
  return (
    e.code === 'PROVIDER_RATE_LIMIT' ||
    e.code === 'PROVIDER_TIMEOUT' ||
    e.code === 'PROVIDER_UNAVAILABLE'
  );
}

async function runWithGatewayCore(
  req: AIGatewayRequestInput,
  mode: 'text' | 'stream',
  onDelta?: (delta: string) => void
): Promise<AIGatewayResult> {
  const initiatorUserId = req.meta.initiatorUserId || req.meta.userId;
  const scope = req.meta.scope || (req.meta.roomId ? 'STUDY_ROOM' : 'PERSONAL');
  const startedAllAt = Date.now();

  const entitlements = await getUserEntitlements(initiatorUserId);
  const allowedModelTiers =
    req.meta.allowedModelTiers && req.meta.allowedModelTiers.length > 0
      ? req.meta.allowedModelTiers
      : entitlements.features.allowedModelTiers;

  const jobHandle: EnqueuedJobHandle = await enqueueAIJob({
    userId: initiatorUserId,
    initiatorUserId,
    roomId: req.meta.roomId,
    scope,
    operationKey: req.meta.operationKey,
    idempotencyKey: req.meta.idempotencyKey,
    priority: req.meta.priority ?? getPriorityForPlan(entitlements.effectivePlanKey, req.meta.operationKey),
    maxAttempts: 3,
    signal: req.meta.signal,
  });

  req.meta.onStatus?.({
    status: 'VALIDATING',
    jobId: jobHandle.jobId,
    detail: 'Validando contexto y permisos...',
  });
  await updateQueueJobStatus(jobHandle, 'VALIDATING');

  let reservation: CreditReservation | null = null;
  let heartbeatTimer: NodeJS.Timeout | null = null;
  let totalAttempts = 0;
  let fallbackUsed = false;
  let firstChunkEmitted = false;
  let chosenCandidate: RoutedModelSelection | null = null;

  try {
    await waitForQueueExecutionSlot({
      handle: jobHandle,
      userId: initiatorUserId,
      roomId: req.meta.roomId,
      userConcurrencyLimit: entitlements.limits.maxConcurrentRequests || 2,
      onQueuedWait: () => {
        req.meta.onStatus?.({
          status: 'QUEUED',
          jobId: jobHandle.jobId,
          detail: 'En cola esperando turno de procesamiento...',
        });
      },
    });

    const { operation, candidates } = await resolveModelCandidates({
      operationKey: req.meta.operationKey,
      documents: req.documents,
      allowedModelTiers,
    });

    reservation = await reserveCreditsForOperation(initiatorUserId, req.meta.operationKey, {
      idempotencyKey: jobHandle.idempotencyKey,
      roomId: req.meta.roomId,
      providerKey: candidates[0].providerKey,
      checkConcurrency: false,
      skipCreditCharge: req.meta.skipCreditCharge,
    });

    heartbeatTimer = setInterval(() => {
      void updateQueueJobStatus(jobHandle, firstChunkEmitted ? 'PROCESSING' : 'PROCESSING');
    }, 10_000);

    let lastError: unknown = null;
    let previousCandidate: RoutedModelSelection | null = null;

    for (let idx = 0; idx < candidates.length; idx++) {
      const candidate = candidates[idx];
      const slotFree = await isProviderSlotAvailable(candidate.providerKey, jobHandle.persistent);
      if (!slotFree && idx < candidates.length - 1) {
        continue;
      }

      if (previousCandidate && previousCandidate.providerKey !== candidate.providerKey) {
        fallbackUsed = true;
        await recordProviderFallbackCount(previousCandidate.providerKey);
        await recordRouterEvent({
          queueJobId: jobHandle.jobId,
          userId: initiatorUserId,
          roomId: req.meta.roomId,
          operationKey: req.meta.operationKey,
          eventType: 'FALLBACK',
          fromProvider: previousCandidate.providerKey,
          fromModel: previousCandidate.model.modelKey,
          toProvider: candidate.providerKey,
          toModel: candidate.model.modelKey,
          attempt: totalAttempts + 1,
          reason:
            (lastError as Error | undefined)?.message ||
            'Cambio automático de proveedor previo al primer chunk',
        });
      }

      const maxPerCandidateRetries = 2; // 1 initial attempt + 1 backoff retry before moving to fallback
      for (let retry = 0; retry < maxPerCandidateRetries; retry++) {
        if (jobHandle.controller.signal.aborted) {
          const abortErr = new Error('Generación cancelada.') as AIProviderError;
          abortErr.code = 'ABORTED';
          throw abortErr;
        }

        totalAttempts += 1;
        chosenCandidate = candidate;
        const attemptStart = Date.now();
        const isRecovering = totalAttempts > 1;

        req.meta.onStatus?.({
          status: isRecovering ? 'RECOVERING' : 'PROCESSING',
          jobId: jobHandle.jobId,
          providerKey: candidate.providerKey,
          modelKey: candidate.model.modelKey,
          attempt: totalAttempts,
          detail: isRecovering
            ? `Reintentando con ${candidate.model.displayName}...`
            : `Generando con ${candidate.model.displayName}...`,
        });

        await updateQueueJobStatus(jobHandle, isRecovering ? 'RECOVERING' : 'PROCESSING', {
          providerKey: candidate.providerKey,
          modelKey: candidate.model.modelKey,
          attempts: totalAttempts,
        });

        await recordRouterEvent({
          queueJobId: jobHandle.jobId,
          userId: initiatorUserId,
          roomId: req.meta.roomId,
          operationKey: req.meta.operationKey,
          eventType: retry > 0 ? 'RETRY' : 'SELECTED',
          fromProvider: candidate.providerKey,
          fromModel: candidate.model.modelKey,
          toProvider: candidate.providerKey,
          toModel: candidate.model.modelKey,
          attempt: totalAttempts,
          reason: candidate.matchReason || 'PRIMARY_CAPABILITY_MATCH',
        });

        const providerInput: AIProviderGenerateInput = {
          modelKey: candidate.model.modelKey,
          systemInstruction: req.systemInstruction,
          prompt: req.prompt,
          history: req.history,
          documents: req.documents,
          maxOutputTokens: Math.min(
            Number(candidate.model.maxOutputTokens || 4096),
            Number(req.maxOutputTokens || operation.maxOutputTokens || 4096)
          ),
          thinkingEffort: req.thinkingEffort,
          supportsThinking: candidate.model.supportsThinking,
          responseSchema: req.responseSchema,
          jsonMode: req.jsonMode,
          signal: jobHandle.controller.signal,
        };

        try {
          let result: AIProviderResult;
          if (mode === 'stream') {
            result = await candidate.adapter.generateStream(providerInput, (delta) => {
              if (!delta) return;
              if (!firstChunkEmitted) {
                firstChunkEmitted = true;
              }
              onDelta?.(delta);
            });
          } else {
            result = await candidate.adapter.generateText(providerInput);
          }

          const attemptLatency = Date.now() - attemptStart;
          await recordProviderSuccess(candidate.providerKey, attemptLatency);

          await settleCreditReservation(reservation, {
            note: `Completado con ${candidate.model.modelKey}`,
          });

          await updateQueueJobStatus(jobHandle, 'COMPLETED', {
            providerKey: candidate.providerKey,
            modelKey: candidate.model.modelKey,
            attempts: totalAttempts,
          });

          await recordUsageAndEvaluateBudget({
            userId: initiatorUserId,
            initiatorUserId,
            roomId: req.meta.roomId || null,
            queueJobId: jobHandle.jobId,
            operationKey: req.meta.operationKey,
            providerKey: candidate.providerKey,
            modelKey: candidate.model.modelKey,
            inputCostPer1mUsd: candidate.model.inputCostPer1mUsd,
            outputCostPer1mUsd: candidate.model.outputCostPer1mUsd,
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            creditsCharged: reservation.creditCost,
            latencyMs: Date.now() - startedAllAt,
            attempts: totalAttempts,
            fallbackUsed,
            finishReason: result.finishReason || 'stop',
            status: 'SUCCESS',
          });

          return {
            ...result,
            jobId: jobHandle.jobId,
            providerKey: candidate.providerKey,
            modelKey: candidate.model.modelKey,
            creditsCharged: reservation.creditCost,
            creditsRemaining: reservation.creditsAfterDebit,
            attempts: totalAttempts,
            fallbackUsed,
            latencyMs: Date.now() - startedAllAt,
          };
        } catch (err) {
          lastError = err;
          const aborted = isAbortError(err, jobHandle.controller.signal);

          // CRITICAL STREAMING INVARIANT:
          // Never switch providers or retry once the first chunk has been emitted to the stream!
          if (firstChunkEmitted) {
            await recordRouterEvent({
              queueJobId: jobHandle.jobId,
              userId: initiatorUserId,
              roomId: req.meta.roomId,
              operationKey: req.meta.operationKey,
              eventType: aborted ? 'CANCELLED' : 'MIDSTREAM_ABORT',
              fromProvider: candidate.providerKey,
              fromModel: candidate.model.modelKey,
              attempt: totalAttempts,
              reason: (err as Error)?.message || 'Interrupción tras primer chunk emitido',
              latencyMs: Date.now() - attemptStart,
            });

            if (!aborted) {
              await recordProviderFailure(
                candidate.providerKey,
                (err as AIProviderError)?.code || 'MIDSTREAM_ERROR',
                (err as Error)?.message || 'Fallo en mitad del stream'
              );
            }
            throw err;
          }

          if (aborted) {
            throw err;
          }

          const code = (err as AIProviderError)?.code || 'PROVIDER_ERROR';
          const msg = (err as Error)?.message || 'Error en proveedor IA';
          const hardFail = isHardNonRetryableProviderError(err);

          await recordProviderFailure(candidate.providerKey, code, msg, {
            openImmediately: hardFail,
          });

          // Decide whether to retry same candidate with backoff or break to next candidate
          const canRetrySame =
            !hardFail && isTransientRetryableError(err) && retry + 1 < maxPerCandidateRetries;
          if (canRetrySame) {
            const suggested = (err as AIProviderError)?.retryAfterMs;
            const delayMs =
              typeof suggested === 'number' && suggested > 0
                ? Math.min(4500, Math.max(350, suggested))
                : jitterBackoffMs(retry);
            await new Promise((r) => setTimeout(r, delayMs));
            continue;
          }

          // Move on to next candidate (model or cross-provider fallback)
          previousCandidate = candidate;
          break;
        }
      }
    }

    throw lastError || new Error('Todos los modelos de IA fallaron al procesar la solicitud.');
  } catch (err) {
    const aborted = isAbortError(err, jobHandle.controller.signal);
    const errCode = aborted
      ? 'ABORTED'
      : (err as AIProviderError)?.code || 'AI_GATEWAY_ERROR';
    const errMsg = (err as Error)?.message || 'Error procesando solicitud en AIGateway.';

    if (reservation) {
      try {
        if (aborted && firstChunkEmitted) {
          await settleCreditReservation(reservation, {
            note: 'Detenido por el usuario tras recibir respuesta parcial',
          });
        } else {
          await releaseOrRefundReservation(reservation, {
            reason: aborted
              ? 'Cancelado antes de completar la respuesta'
              : `Reembolso automático: ${errMsg.slice(0, 140)}`,
            status: firstChunkEmitted ? 'REFUNDED' : 'RELEASED',
          });
        }
      } catch {
        // non-fatal
      }
    }

    await updateQueueJobStatus(jobHandle, aborted ? 'CANCELLED' : 'FAILED', {
      providerKey: chosenCandidate?.providerKey || '',
      modelKey: chosenCandidate?.model.modelKey || '',
      attempts: totalAttempts,
      errorCode: errCode,
      errorMessage: errMsg,
    });

    if (chosenCandidate) {
      try {
        await recordUsageAndEvaluateBudget({
          userId: initiatorUserId,
          initiatorUserId,
          roomId: req.meta.roomId || null,
          queueJobId: jobHandle.jobId,
          operationKey: req.meta.operationKey,
          providerKey: chosenCandidate.providerKey,
          modelKey: chosenCandidate.model.modelKey,
          inputCostPer1mUsd: chosenCandidate.model.inputCostPer1mUsd,
          outputCostPer1mUsd: chosenCandidate.model.outputCostPer1mUsd,
          inputTokens: 0,
          outputTokens: 0,
          creditsCharged: 0,
          latencyMs: Date.now() - startedAllAt,
          attempts: Math.max(1, totalAttempts),
          fallbackUsed,
          status: aborted ? 'ABORTED' : 'ERROR',
          errorCode: errCode,
        });
      } catch {
        // non-fatal
      }
    }

    throw err;
  } finally {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }
}

export async function executeGatewayText(req: AIGatewayRequestInput): Promise<AIGatewayResult> {
  return runWithGatewayCore(req, 'text');
}

export async function executeGatewayStream(
  req: AIGatewayRequestInput,
  onDelta: (delta: string) => void
): Promise<AIGatewayResult> {
  return runWithGatewayCore(req, 'stream', onDelta);
}
