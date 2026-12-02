import { and, count, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiBudgetConfig,
  aiCreditBalances,
  aiCreditTransactions,
  aiOperationConfig,
  aiPlanLimits,
  aiUsageLogs,
} from '../../db/schema.ts';
import type { AIOperationKey } from './types.ts';
import {
  assertAIOperationAllowed,
  getUserEntitlements,
} from '../billing/PlanEntitlementService.ts';

export interface CreditReservation {
  userId: string;
  operationKey: AIOperationKey;
  creditCost: number;
  creditsAfterDebit: number;
  planKey: string;
  txId: string;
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
          ? Math.max(targetAllowance, existing.creditsRemaining + (targetAllowance - existing.monthlyAllowance))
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
      .select()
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
  operationKey: AIOperationKey
): Promise<CreditReservation> {
  const entitlements = await assertAIOperationAllowed(userId, operationKey);
  await ensureCreditBalance(userId);

  return db.transaction(async (tx) => {
    const [budget] = await tx
      .select()
      .from(aiBudgetConfig)
      .where(eq(aiBudgetConfig.id, 'default'))
      .limit(1);

    if (budget?.emergencyStop) {
      const err = new Error(
        'MyStudent AI está pausado temporalmente por mantenimiento o control administrativo.'
      ) as Error & { code?: string };
      err.code = 'AI_EMERGENCY_STOP';
      throw err;
    }

    // Check daily/monthly budget exceed if autoBlockOnExceed is enabled
    if (budget?.autoBlockOnExceed) {
      const startOfDay = new Date();
      startOfDay.setUTCHours(0, 0, 0, 0);
      const startOfMonth = new Date(
        Date.UTC(startOfDay.getUTCFullYear(), startOfDay.getUTCMonth(), 1)
      );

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

    // Row-level lock on user's credit balance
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

    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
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

    const creditCost = Math.max(0, Number(op.creditCost || 1));
    if (bal.creditsRemaining < creditCost) {
      const err = new Error(
        `No te quedan créditos suficientes para esta operación (necesitas ${creditCost}, tienes ${bal.creditsRemaining}). Se renovarán automáticamente en el próximo ciclo.`
      ) as Error & { code?: string };
      err.code = 'INSUFFICIENT_CREDITS';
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

    const [ledger] = await tx
      .insert(aiCreditTransactions)
      .values({
        userId,
        delta: -creditCost,
        balanceAfter: nextCredits,
        txType: 'CONSUME',
        operationKey,
        reason: `Uso de ${op.displayName}`,
      })
      .returning({ id: aiCreditTransactions.id });

    return {
      userId,
      operationKey,
      creditCost,
      creditsAfterDebit: nextCredits,
      planKey: bal.planKey,
      txId: ledger.id,
    };
  });
}

export async function finalizeReservation(
  reservation: CreditReservation,
  options: { refund: boolean; reason?: string }
) {
  await db.transaction(async (tx) => {
    const [bal] = await tx
      .select()
      .from(aiCreditBalances)
      .where(eq(aiCreditBalances.userId, reservation.userId))
      .for('update');

    if (!bal) return;
    const now = new Date();

    if (options.refund && reservation.creditCost > 0) {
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

      await tx.insert(aiCreditTransactions).values({
        userId: reservation.userId,
        delta: reservation.creditCost,
        balanceAfter: nextCredits,
        txType: 'REFUND',
        operationKey: reservation.operationKey,
        referenceId: reservation.txId,
        reason: options.reason || 'Reembolso automático por error o cancelación temprana',
      });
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
