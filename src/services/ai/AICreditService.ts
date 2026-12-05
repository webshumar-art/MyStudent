import crypto from 'crypto';
import { and, count, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiBudgetConfig,
  aiCreditBalances,
  aiCreditTransactions,
  aiOperationConfig,
  aiPlanLimits,
  aiUsageLogs,
  profiles,
} from '../../db/schema.ts';
import type { AIOperationKey, AIProviderKey } from './types.ts';
import {
  assertAIOperationAllowed,
  getUserEntitlements,
} from '../billing/PlanEntitlementService.ts';
import { getSmartStudySchemaStatus } from '../smartStudySchema.ts';

export interface CreditReservation {
  userId: string;
  operationKey: AIOperationKey;
  creditCost: number;
  creditsAfterDebit: number;
  planKey: string;
  txId: string;
  idempotencyKey: string;
  roomId?: string;
  cycleRenewsAt: string;
}

function nextMonthlyRenewalDate(from = new Date()): Date {
  const next = new Date(from);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return next;
}

export async function ensureCreditBalance(userId: string) {
  const [entitlements, existingRows] = await Promise.all([
    getUserEntitlements(userId),
    db
      .select()
      .from(aiCreditBalances)
      .where(eq(aiCreditBalances.userId, userId))
      .limit(1),
  ]);

  const existing = existingRows[0];
  const targetPlanKey = entitlements.effectivePlanKey;
  const targetAllowance = Number(entitlements.limits.monthlyCredits || 100);

  if (existing) {
    const now = new Date();
    const cycleExpired = new Date(existing.cycleRenewsAt).getTime() <= now.getTime();
    const planChanged = existing.planKey !== targetPlanKey;
    const allowanceChanged = existing.monthlyAllowance !== targetAllowance;

    if (cycleExpired) {
      const nextRenew = nextMonthlyRenewalDate(now);
      const [renewed] = await db
        .update(aiCreditBalances)
        .set({
          planKey: targetPlanKey,
          monthlyAllowance: targetAllowance,
          creditsRemaining: targetAllowance,
          creditsUsedCycle: 0,
          cycleStartAt: now,
          cycleRenewsAt: nextRenew,
          updatedAt: now,
        })
        .where(eq(aiCreditBalances.userId, userId))
        .returning();

      await db.insert(aiCreditTransactions).values({
        userId,
        delta: targetAllowance,
        balanceAfter: targetAllowance,
        txType: 'CYCLE_RESET',
        operationKey: 'system',
        reason: `Renovación mensual automática del plan ${targetPlanKey}`,
      });

      return renewed;
    }

    if (planChanged || allowanceChanged) {
      const nextCredits =
        targetPlanKey === 'FREE'
          ? Math.min(existing.creditsRemaining, targetAllowance)
          : targetAllowance > existing.monthlyAllowance
          ? Math.max(
              targetAllowance,
              existing.creditsRemaining + (targetAllowance - existing.monthlyAllowance)
            )
          : existing.creditsRemaining;

      const [synced] = await db
        .update(aiCreditBalances)
        .set({
          planKey: targetPlanKey,
          monthlyAllowance: targetAllowance,
          creditsRemaining: nextCredits,
          updatedAt: now,
        })
        .where(eq(aiCreditBalances.userId, userId))
        .returning();

      return synced;
    }

    return existing;
  }

  const now = new Date();
  const renewsAt = nextMonthlyRenewalDate(now);

  await db
    .insert(aiCreditBalances)
    .values({
      userId,
      planKey: targetPlanKey,
      monthlyAllowance: targetAllowance,
      creditsRemaining: targetAllowance,
      creditsUsedCycle: 0,
      activeRequests: 0,
      cycleStartAt: now,
      cycleRenewsAt: renewsAt,
    })
    .onConflictDoNothing({ target: aiCreditBalances.userId });

  const [created] = await db
    .select()
    .from(aiCreditBalances)
    .where(eq(aiCreditBalances.userId, userId))
    .limit(1);

  return created;
}

export async function getUserCreditsSummary(userId: string) {
  const [balance, entitlements] = await Promise.all([
    ensureCreditBalance(userId),
    getUserEntitlements(userId),
  ]);
  const [plan, transactions] = await Promise.all([
    db.select().from(aiPlanLimits).where(eq(aiPlanLimits.planKey, balance.planKey)).limit(1),
    db
      .select({
        id: aiCreditTransactions.id,
        delta: aiCreditTransactions.delta,
        balanceAfter: aiCreditTransactions.balanceAfter,
        txType: aiCreditTransactions.txType,
        operationKey: aiCreditTransactions.operationKey,
        reason: aiCreditTransactions.reason,
        createdAt: aiCreditTransactions.createdAt,
      })
      .from(aiCreditTransactions)
      .where(eq(aiCreditTransactions.userId, userId))
      .orderBy(desc(aiCreditTransactions.createdAt))
      .limit(20),
  ]);

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const [{ value: requestsToday }] = await db
    .select({ value: count() })
    .from(aiUsageLogs)
    .where(and(eq(aiUsageLogs.userId, userId), gte(aiUsageLogs.createdAt, startOfDay)));

  return {
    balance,
    planLimits: plan[0] || entitlements.limits,
    requestsToday: Number(requestsToday || 0),
    recentTransactions: transactions,
  };
}

export async function reserveCreditsForOperation(
  userId: string,
  operationKey: AIOperationKey,
  options: {
    idempotencyKey?: string;
    roomId?: string;
    providerKey?: AIProviderKey;
    checkConcurrency?: boolean;
    skipCreditCharge?: boolean;
  } = {}
): Promise<CreditReservation> {
  const entitlements = await assertAIOperationAllowed(userId, operationKey);
  await ensureCreditBalance(userId);
  const schema = await getSmartStudySchemaStatus();
  const idempotencyKey = options.idempotencyKey?.trim() || crypto.randomUUID();

  return db.transaction(async (tx) => {
    // Check idempotent existing active reservation first
    if (schema.aiInfraV2 && options.idempotencyKey?.trim()) {
      const [existingTx] = await tx
        .select()
        .from(aiCreditTransactions)
        .where(
          and(
            eq(aiCreditTransactions.userId, userId),
            eq(aiCreditTransactions.idempotencyKey, idempotencyKey),
            eq(aiCreditTransactions.txType, 'RESERVE')
          )
        )
        .limit(1);

      if (existingTx && existingTx.reservationStatus === 'RESERVED') {
        const [balRow] = await tx
          .select()
          .from(aiCreditBalances)
          .where(eq(aiCreditBalances.userId, userId))
          .limit(1);
        return {
          userId,
          operationKey,
          creditCost: Math.abs(existingTx.delta),
          creditsAfterDebit: balRow?.creditsRemaining ?? existingTx.balanceAfter,
          planKey: balRow?.planKey || entitlements.effectivePlanKey,
          txId: existingTx.id,
          idempotencyKey,
          roomId: options.roomId,
          cycleRenewsAt: balRow?.cycleRenewsAt
            ? new Date(balRow.cycleRenewsAt).toISOString()
            : nextMonthlyRenewalDate().toISOString(),
        };
      }
    }

    const budgetRows = schema.aiInfraV2
      ? await tx.select().from(aiBudgetConfig).where(eq(aiBudgetConfig.id, 'default')).limit(1)
      : await tx
          .select({
            id: aiBudgetConfig.id,
            dailyBudgetUsd: aiBudgetConfig.dailyBudgetUsd,
            monthlyBudgetUsd: aiBudgetConfig.monthlyBudgetUsd,
            autoBlockOnExceed: aiBudgetConfig.autoBlockOnExceed,
            emergencyStop: aiBudgetConfig.emergencyStop,
            retentionDays: aiBudgetConfig.retentionDays,
          })
          .from(aiBudgetConfig)
          .where(eq(aiBudgetConfig.id, 'default'))
          .limit(1);

    const budget = budgetRows[0] as
      | (typeof aiBudgetConfig.$inferSelect & {
          providerBudgetsJson?: Record<string, { dailyUsd?: number; monthlyUsd?: number; enabled?: boolean }>;
          operationBudgetsJson?: Record<string, { dailyUsd?: number; maxCreditsPerDay?: number; enabled?: boolean }>;
        })
      | undefined;

    if (budget?.emergencyStop) {
      const err = new Error(
        'MyStudent AI está pausado temporalmente por mantenimiento o control administrativo.'
      ) as Error & { code?: string };
      err.code = 'AI_EMERGENCY_STOP';
      throw err;
    }

    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const startOfMonth = new Date(
      Date.UTC(startOfDay.getUTCFullYear(), startOfDay.getUTCMonth(), 1)
    );

    // Global & granular budget checks
    if (budget?.autoBlockOnExceed) {
      const [[dailyUsdRow], [monthlyUsdRow]] = await Promise.all([
        tx
          .select({ total: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)` })
          .from(aiUsageLogs)
          .where(gte(aiUsageLogs.createdAt, startOfDay)),
        tx
          .select({ total: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)` })
          .from(aiUsageLogs)
          .where(gte(aiUsageLogs.createdAt, startOfMonth)),
      ]);

      if (
        Number(dailyUsdRow?.total || 0) >= budget.dailyBudgetUsd ||
        Number(monthlyUsdRow?.total || 0) >= budget.monthlyBudgetUsd
      ) {
        const err = new Error(
          'El presupuesto operativo diario/mensual de IA se ha alcanzado temporalmente. Inténtalo más tarde.'
        ) as Error & { code?: string };
        err.code = 'AI_BUDGET_EXCEEDED';
        throw err;
      }

      // Per-provider budget check
      if (options.providerKey && budget.providerBudgetsJson?.[options.providerKey]) {
        const pb = budget.providerBudgetsJson[options.providerKey];
        if (pb.enabled !== false && (pb.dailyUsd || pb.monthlyUsd)) {
          const [[pDay], [pMonth]] = await Promise.all([
            tx
              .select({ total: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)` })
              .from(aiUsageLogs)
              .where(
                and(
                  eq(aiUsageLogs.providerKey, options.providerKey),
                  gte(aiUsageLogs.createdAt, startOfDay)
                )
              ),
            tx
              .select({ total: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)` })
              .from(aiUsageLogs)
              .where(
                and(
                  eq(aiUsageLogs.providerKey, options.providerKey),
                  gte(aiUsageLogs.createdAt, startOfMonth)
                )
              ),
          ]);
          if (
            (pb.dailyUsd && Number(pDay?.total || 0) >= pb.dailyUsd) ||
            (pb.monthlyUsd && Number(pMonth?.total || 0) >= pb.monthlyUsd)
          ) {
            const err = new Error(
              `Se ha alcanzado el presupuesto asignado al proveedor ${options.providerKey}.`
            ) as Error & { code?: string };
            err.code = 'PROVIDER_BUDGET_EXCEEDED';
            throw err;
          }
        }
      }

      // Per-operation budget check
      const ob = budget.operationBudgetsJson?.[operationKey];
      if (ob && ob.enabled !== false && (ob.dailyUsd || ob.maxCreditsPerDay)) {
        const [opDay] = await tx
          .select({
            usd: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)`,
            credits: sql<number>`COALESCE(SUM(${aiUsageLogs.creditsCharged}), 0)`,
          })
          .from(aiUsageLogs)
          .where(
            and(
              eq(aiUsageLogs.operationKey, operationKey),
              gte(aiUsageLogs.createdAt, startOfDay)
            )
          );
        if (
          (ob.dailyUsd && Number(opDay?.usd || 0) >= ob.dailyUsd) ||
          (ob.maxCreditsPerDay && Number(opDay?.credits || 0) >= ob.maxCreditsPerDay)
        ) {
          const err = new Error(
            `El cupo diario operativo de la herramienta "${operationKey}" se ha alcanzado temporalmente.`
          ) as Error & { code?: string };
          err.code = 'OPERATION_BUDGET_EXCEEDED';
          throw err;
        }
      }
    }

    const [op] = await tx
      .select()
      .from(aiOperationConfig)
      .where(eq(aiOperationConfig.operationKey, operationKey))
      .limit(1);

    if (!op || !op.enabled) {
      const err = new Error('Esta herramienta de IA está deshabilitada temporalmente.') as Error & {
        code?: string;
      };
      err.code = 'OPERATION_DISABLED';
      throw err;
    }

    const lockedRows = await tx
      .select()
      .from(aiCreditBalances)
      .where(eq(aiCreditBalances.userId, userId))
      .for('update');

    const bal = lockedRows[0];
    if (!bal) {
      throw new Error('No se encontró el saldo de créditos del usuario.');
    }

    const now = new Date();
    if (bal.temporaryLockUntil && new Date(bal.temporaryLockUntil).getTime() > now.getTime()) {
      const err = new Error(
        bal.lockReason || 'Tu acceso a MyStudent AI está limitado temporalmente.'
      ) as Error & { code?: string };
      err.code = 'USER_AI_LOCKED';
      throw err;
    }

    const [plan] = await tx
      .select()
      .from(aiPlanLimits)
      .where(eq(aiPlanLimits.planKey, bal.planKey))
      .limit(1);

    if (options.checkConcurrency !== false) {
      const maxConcurrent = Number(
        plan?.maxConcurrentRequests ?? entitlements.limits.maxConcurrentRequests ?? 2
      );
      if (bal.activeRequests >= maxConcurrent) {
        const err = new Error(
          'Ya tienes peticiones de IA en curso. Espera unos segundos antes de iniciar otra.'
        ) as Error & { code?: string };
        err.code = 'CONCURRENT_LIMIT';
        throw err;
      }
    }

    const oneMinuteAgo = new Date(now.getTime() - 60_000);

    const [[todayReqRow], [minReqRow]] = await Promise.all([
      tx
        .select({ value: count() })
        .from(aiUsageLogs)
        .where(and(eq(aiUsageLogs.userId, userId), gte(aiUsageLogs.createdAt, startOfDay))),
      tx
        .select({ value: count() })
        .from(aiUsageLogs)
        .where(and(eq(aiUsageLogs.userId, userId), gte(aiUsageLogs.createdAt, oneMinuteAgo))),
    ]);

    const dailyLimit = Number(
      plan?.dailyRequestLimit ?? entitlements.limits.dailyRequestLimit ?? 40
    );
    if (Number(todayReqRow?.value || 0) >= dailyLimit) {
      const err = new Error(
        `Has alcanzado tu límite diario de ${dailyLimit} consultas en el plan ${bal.planKey}.`
      ) as Error & { code?: string };
      err.code = 'DAILY_LIMIT_EXCEEDED';
      throw err;
    }

    const perMinuteLimit = Math.min(
      Number(plan?.perMinuteLimit ?? entitlements.limits.perMinuteLimit ?? 10),
      Number(op.rateLimitPerMin || 12)
    );
    if (Number(minReqRow?.value || 0) >= perMinuteLimit) {
      const err = new Error(
        'Demasiadas consultas seguidas. Espera un momento antes de volver a intentarlo.'
      ) as Error & { code?: string };
      err.code = 'RATE_LIMIT_MINUTE';
      throw err;
    }

    const creditCost = options.skipCreditCharge ? 0 : Math.max(0, Number(op.creditCost || 1));
    const renewsAtIso = new Date(bal.cycleRenewsAt).toISOString();
    const renewsAtFormatted = new Date(bal.cycleRenewsAt).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    if (creditCost > 0 && bal.creditsRemaining < creditCost) {
      const err = new Error(
        `Has agotado tus créditos disponibles (${bal.creditsRemaining} restantes, necesitas ${creditCost}). Se renovarán el ${renewsAtFormatted} con tu ciclo del plan ${bal.planKey}.`
      ) as Error & { code?: string; cycleRenewsAt?: string; creditsRemaining?: number };
      err.code = 'INSUFFICIENT_CREDITS';
      err.cycleRenewsAt = renewsAtIso;
      err.creditsRemaining = bal.creditsRemaining;
      throw err;
    }

    const nextCredits = bal.creditsRemaining - creditCost;
    await tx
      .update(aiCreditBalances)
      .set({
        creditsRemaining: nextCredits,
        creditsUsedCycle: bal.creditsUsedCycle + creditCost,
        activeRequests: bal.activeRequests + 1,
        updatedAt: now,
      })
      .where(eq(aiCreditBalances.userId, userId));

    const insertValues = schema.aiInfraV2
      ? {
          userId,
          delta: -creditCost,
          balanceAfter: nextCredits,
          txType: 'RESERVE',
          operationKey,
          idempotencyKey,
          roomId: options.roomId || null,
          reservationStatus: 'RESERVED',
          reason: options.roomId
            ? `Reserva en sala para ${op.displayName}`
            : `Reserva para ${op.displayName}`,
        }
      : {
          userId,
          delta: -creditCost,
          balanceAfter: nextCredits,
          txType: 'CONSUME',
          operationKey,
          reason: `Uso de ${op.displayName}`,
        };

    const [ledger] = await tx
      .insert(aiCreditTransactions)
      .values(insertValues)
      .returning({ id: aiCreditTransactions.id });

    return {
      userId,
      operationKey,
      creditCost,
      creditsAfterDebit: nextCredits,
      planKey: bal.planKey,
      txId: ledger.id,
      idempotencyKey,
      roomId: options.roomId,
      cycleRenewsAt: renewsAtIso,
    };
  });
}

export async function settleCreditReservation(
  reservation: CreditReservation,
  options: { actualCostUsd?: number; note?: string } = {}
) {
  const schema = await getSmartStudySchemaStatus();
  await db.transaction(async (tx) => {
    const [bal] = await tx
      .select()
      .from(aiCreditBalances)
      .where(eq(aiCreditBalances.userId, reservation.userId))
      .for('update');

    if (!bal) return;
    const now = new Date();

    if (schema.aiInfraV2) {
      const [origTx] = await tx
        .select()
        .from(aiCreditTransactions)
        .where(eq(aiCreditTransactions.id, reservation.txId))
        .for('update');

      if (origTx && origTx.reservationStatus !== 'RESERVED') {
        // Already settled/released idempotently
        return;
      }

      if (origTx) {
        await tx
          .update(aiCreditTransactions)
          .set({
            reservationStatus: 'SETTLED',
            txType: 'SETTLE',
            reason: options.note || origTx.reason,
          })
          .where(eq(aiCreditTransactions.id, reservation.txId));
      }
    }

    await tx
      .update(aiCreditBalances)
      .set({
        activeRequests: Math.max(0, bal.activeRequests - 1),
        updatedAt: now,
      })
      .where(eq(aiCreditBalances.userId, reservation.userId));
  });
}

export async function releaseOrRefundReservation(
  reservation: CreditReservation,
  options: { reason?: string; status?: 'RELEASED' | 'REFUNDED' } = {}
) {
  const schema = await getSmartStudySchemaStatus();
  const targetStatus = options.status || 'REFUNDED';

  await db.transaction(async (tx) => {
    const [bal] = await tx
      .select()
      .from(aiCreditBalances)
      .where(eq(aiCreditBalances.userId, reservation.userId))
      .for('update');

    if (!bal) return;
    const now = new Date();

    if (schema.aiInfraV2) {
      const [origTx] = await tx
        .select()
        .from(aiCreditTransactions)
        .where(eq(aiCreditTransactions.id, reservation.txId))
        .for('update');

      if (origTx && origTx.reservationStatus !== 'RESERVED') {
        // Already released/refunded/settled — prevent duplicate refund
        return;
      }

      if (origTx) {
        await tx
          .update(aiCreditTransactions)
          .set({ reservationStatus: targetStatus })
          .where(eq(aiCreditTransactions.id, reservation.txId));
      }
    }

    if (reservation.creditCost > 0) {
      const nextCredits = bal.creditsRemaining + reservation.creditCost;
      await tx
        .update(aiCreditBalances)
        .set({
          creditsRemaining: nextCredits,
          creditsUsedCycle: Math.max(0, bal.creditsUsedCycle - reservation.creditCost),
          activeRequests: Math.max(0, bal.activeRequests - 1),
          updatedAt: now,
        })
        .where(eq(aiCreditBalances.userId, reservation.userId));

      await tx.insert(aiCreditTransactions).values(
        schema.aiInfraV2
          ? {
              userId: reservation.userId,
              delta: reservation.creditCost,
              balanceAfter: nextCredits,
              txType: targetStatus === 'RELEASED' ? 'RELEASE' : 'REFUND',
              operationKey: reservation.operationKey,
              referenceId: reservation.txId,
              roomId: reservation.roomId || null,
              reservationStatus: targetStatus,
              reason:
                options.reason ||
                'Liberación automática de reserva por error o cancelación previa a la respuesta',
            }
          : {
              userId: reservation.userId,
              delta: reservation.creditCost,
              balanceAfter: nextCredits,
              txType: 'REFUND',
              operationKey: reservation.operationKey,
              referenceId: reservation.txId,
              reason:
                options.reason || 'Reembolso automático por error o cancelación temprana',
            }
      );
    } else {
      await tx
        .update(aiCreditBalances)
        .set({
          activeRequests: Math.max(0, bal.activeRequests - 1),
          updatedAt: now,
        })
        .where(eq(aiCreditBalances.userId, reservation.userId));
    }
  });
}

// Backward-compatible wrapper
export async function finalizeReservation(
  reservation: CreditReservation,
  options: { refund: boolean; reason?: string }
) {
  if (options.refund) {
    await releaseOrRefundReservation(reservation, {
      reason: options.reason,
      status: 'REFUNDED',
    });
  } else {
    await settleCreditReservation(reservation, { note: options.reason });
  }
}

export async function reconcileStaleReservations(maxAgeMinutes = 15): Promise<number> {
  const schema = await getSmartStudySchemaStatus();
  if (!schema.aiInfraV2) return 0;

  const cutoff = new Date(Date.now() - Math.max(2, maxAgeMinutes) * 60_000);
  const stale = await db
    .select()
    .from(aiCreditTransactions)
    .where(
      and(
        eq(aiCreditTransactions.txType, 'RESERVE'),
        eq(aiCreditTransactions.reservationStatus, 'RESERVED'),
        lt(aiCreditTransactions.createdAt, cutoff)
      )
    )
    .limit(50);

  let released = 0;
  for (const row of stale) {
    try {
      await releaseOrRefundReservation(
        {
          userId: row.userId,
          operationKey: (row.operationKey || 'chat') as AIOperationKey,
          creditCost: Math.abs(row.delta),
          creditsAfterDebit: row.balanceAfter,
          planKey: 'FREE',
          txId: row.id,
          idempotencyKey: row.idempotencyKey || row.id,
          roomId: row.roomId || undefined,
          cycleRenewsAt: new Date().toISOString(),
        },
        {
          reason: 'Reconciliación automática: reserva huérfana liberada tras expiración.',
          status: 'RELEASED',
        }
      );
      released += 1;
    } catch {
      // continue next
    }
  }
  return released;
}

export async function getAdminCreditLedger(limit = 60, userId?: string) {
  const rows = userId
    ? await db
        .select({
          id: aiCreditTransactions.id,
          userId: aiCreditTransactions.userId,
          delta: aiCreditTransactions.delta,
          balanceAfter: aiCreditTransactions.balanceAfter,
          txType: aiCreditTransactions.txType,
          operationKey: aiCreditTransactions.operationKey,
          referenceId: aiCreditTransactions.referenceId,
          reason: aiCreditTransactions.reason,
          createdAt: aiCreditTransactions.createdAt,
          displayName: profiles.displayName,
          username: profiles.username,
        })
        .from(aiCreditTransactions)
        .leftJoin(profiles, eq(aiCreditTransactions.userId, profiles.id))
        .where(eq(aiCreditTransactions.userId, userId))
        .orderBy(desc(aiCreditTransactions.createdAt))
        .limit(Math.min(150, Math.max(1, limit)))
    : await db
        .select({
          id: aiCreditTransactions.id,
          userId: aiCreditTransactions.userId,
          delta: aiCreditTransactions.delta,
          balanceAfter: aiCreditTransactions.balanceAfter,
          txType: aiCreditTransactions.txType,
          operationKey: aiCreditTransactions.operationKey,
          referenceId: aiCreditTransactions.referenceId,
          reason: aiCreditTransactions.reason,
          createdAt: aiCreditTransactions.createdAt,
          displayName: profiles.displayName,
          username: profiles.username,
        })
        .from(aiCreditTransactions)
        .leftJoin(profiles, eq(aiCreditTransactions.userId, profiles.id))
        .orderBy(desc(aiCreditTransactions.createdAt))
        .limit(Math.min(150, Math.max(1, limit)));

  return rows.map((r) => ({
    ...r,
    displayName: r.displayName || 'Estudiante',
  }));
}
