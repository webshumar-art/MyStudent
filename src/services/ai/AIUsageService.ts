import { and, count, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { aiBudgetConfig, aiUsageLogs, profiles } from '../../db/schema.ts';
import type { AIOperationKey, AIProviderKey } from './types.ts';

export async function recordUsageAndEvaluateBudget(params: {
  userId: string;
  operationKey: AIOperationKey;
  providerKey: AIProviderKey;
  modelKey: string;
  inputCostPer1mUsd: number;
  outputCostPer1mUsd: number;
  inputTokens: number;
  outputTokens: number;
  creditsCharged: number;
  latencyMs: number;
  status: 'SUCCESS' | 'ERROR' | 'ABORTED';
  errorCode?: string;
}) {
  const estimatedCostUsd = Number(
    (
      (Math.max(0, params.inputTokens) / 1_000_000) * params.inputCostPer1mUsd +
      (Math.max(0, params.outputTokens) / 1_000_000) * params.outputCostPer1mUsd
    ).toFixed(6)
  );

  await db.insert(aiUsageLogs).values({
    userId: params.userId,
    operationKey: params.operationKey,
    providerKey: params.providerKey,
    modelKey: params.modelKey,
    inputTokens: Math.max(0, params.inputTokens),
    outputTokens: Math.max(0, params.outputTokens),
    estimatedCostUsd,
    creditsCharged: Math.max(0, params.creditsCharged),
    latencyMs: Math.max(0, params.latencyMs),
    status: params.status,
    errorCode: (params.errorCode || '').slice(0, 80),
  });

  // Update budget alerts if monthly threshold crossed
  const [budget] = await db
    .select()
    .from(aiBudgetConfig)
    .where(eq(aiBudgetConfig.id, 'default'))
    .limit(1);
  if (!budget || budget.monthlyBudgetUsd <= 0) return;

  const now = new Date();
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [monthRow] = await db
    .select({ total: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)` })
    .from(aiUsageLogs)
    .where(gte(aiUsageLogs.createdAt, startOfMonth));

  const pct = (Number(monthRow?.total || 0) / budget.monthlyBudgetUsd) * 100;
  const updates: Record<string, unknown> = {};
  if (pct >= 50 && !budget.alert50TriggeredAt) updates.alert50TriggeredAt = now;
  if (pct >= 75 && !budget.alert75TriggeredAt) updates.alert75TriggeredAt = now;
  if (pct >= 90 && !budget.alert90TriggeredAt) updates.alert90TriggeredAt = now;

  if (Object.keys(updates).length > 0) {
    updates.updatedAt = now;
    await db.update(aiBudgetConfig).set(updates).where(eq(aiBudgetConfig.id, 'default'));
  }
}

export async function getUserUsageMetrics(userId: string) {
  const now = new Date();
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const [totalsRow, byOp] = await Promise.all([
    db
      .select({
        requests: count(),
        inputTokens: sql<number>`COALESCE(SUM(${aiUsageLogs.inputTokens}), 0)`,
        outputTokens: sql<number>`COALESCE(SUM(${aiUsageLogs.outputTokens}), 0)`,
        creditsUsed: sql<number>`COALESCE(SUM(${aiUsageLogs.creditsCharged}), 0)`,
      })
      .from(aiUsageLogs)
      .where(and(eq(aiUsageLogs.userId, userId), gte(aiUsageLogs.createdAt, startOfMonth))),
    db
      .select({
        operationKey: aiUsageLogs.operationKey,
        requests: count(),
        creditsUsed: sql<number>`COALESCE(SUM(${aiUsageLogs.creditsCharged}), 0)`,
      })
      .from(aiUsageLogs)
      .where(and(eq(aiUsageLogs.userId, userId), gte(aiUsageLogs.createdAt, startOfMonth)))
      .groupBy(aiUsageLogs.operationKey),
  ]);

  return {
    monthTotals: totalsRow[0] || { requests: 0, inputTokens: 0, outputTokens: 0, creditsUsed: 0 },
    byOperation: byOp,
  };
}

export async function getAdminAIAnalytics() {
  const now = new Date();
  const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 86400 * 1000);

  const [
    [budget],
    [dayTotals],
    [monthTotals],
    [errorTotals],
    byModel,
    byOperation,
    topUsersRaw,
    dailyTrendRaw,
  ] = await Promise.all([
    db.select().from(aiBudgetConfig).where(eq(aiBudgetConfig.id, 'default')).limit(1),
    db
      .select({
        requests: count(),
        inputTokens: sql<number>`COALESCE(SUM(${aiUsageLogs.inputTokens}), 0)`,
        outputTokens: sql<number>`COALESCE(SUM(${aiUsageLogs.outputTokens}), 0)`,
        estimatedCostUsd: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)`,
        creditsCharged: sql<number>`COALESCE(SUM(${aiUsageLogs.creditsCharged}), 0)`,
      })
      .from(aiUsageLogs)
      .where(gte(aiUsageLogs.createdAt, startOfDay)),
    db
      .select({
        requests: count(),
        inputTokens: sql<number>`COALESCE(SUM(${aiUsageLogs.inputTokens}), 0)`,
        outputTokens: sql<number>`COALESCE(SUM(${aiUsageLogs.outputTokens}), 0)`,
        estimatedCostUsd: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)`,
        creditsCharged: sql<number>`COALESCE(SUM(${aiUsageLogs.creditsCharged}), 0)`,
      })
      .from(aiUsageLogs)
      .where(gte(aiUsageLogs.createdAt, startOfMonth)),
    db
      .select({
        errors: count(),
      })
      .from(aiUsageLogs)
      .where(and(gte(aiUsageLogs.createdAt, startOfMonth), eq(aiUsageLogs.status, 'ERROR'))),
    db
      .select({
        modelKey: aiUsageLogs.modelKey,
        providerKey: aiUsageLogs.providerKey,
        requests: count(),
        inputTokens: sql<number>`COALESCE(SUM(${aiUsageLogs.inputTokens}), 0)`,
        outputTokens: sql<number>`COALESCE(SUM(${aiUsageLogs.outputTokens}), 0)`,
        estimatedCostUsd: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)`,
      })
      .from(aiUsageLogs)
      .where(gte(aiUsageLogs.createdAt, startOfMonth))
      .groupBy(aiUsageLogs.modelKey, aiUsageLogs.providerKey)
      .orderBy(desc(count())),
    db
      .select({
        operationKey: aiUsageLogs.operationKey,
        requests: count(),
        creditsCharged: sql<number>`COALESCE(SUM(${aiUsageLogs.creditsCharged}), 0)`,
        estimatedCostUsd: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)`,
        avgLatencyMs: sql<number>`COALESCE(AVG(${aiUsageLogs.latencyMs}), 0)`,
      })
      .from(aiUsageLogs)
      .where(gte(aiUsageLogs.createdAt, startOfMonth))
      .groupBy(aiUsageLogs.operationKey)
      .orderBy(desc(count())),
    db
      .select({
        userId: aiUsageLogs.userId,
        requests: count(),
        creditsCharged: sql<number>`COALESCE(SUM(${aiUsageLogs.creditsCharged}), 0)`,
        estimatedCostUsd: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)`,
      })
      .from(aiUsageLogs)
      .where(gte(aiUsageLogs.createdAt, startOfMonth))
      .groupBy(aiUsageLogs.userId)
      .orderBy(desc(sql`COALESCE(SUM(${aiUsageLogs.creditsCharged}), 0)`))
      .limit(10),
    db
      .select({
        day: sql<string>`TO_CHAR(${aiUsageLogs.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
        requests: count(),
        estimatedCostUsd: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)`,
        creditsCharged: sql<number>`COALESCE(SUM(${aiUsageLogs.creditsCharged}), 0)`,
      })
      .from(aiUsageLogs)
      .where(gte(aiUsageLogs.createdAt, fourteenDaysAgo))
      .groupBy(sql`TO_CHAR(${aiUsageLogs.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`)
      .orderBy(sql`TO_CHAR(${aiUsageLogs.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`),
  ]);

  const userIds = topUsersRaw.map((u) => u.userId);
  const profileRows =
    userIds.length > 0
      ? await db
          .select({
            id: profiles.id,
            displayName: profiles.displayName,
            username: profiles.username,
          })
          .from(profiles)
          .where(inArray(profiles.id, userIds))
      : [];
  const profMap = new Map(profileRows.map((p) => [p.id, p]));

  const monthReq = Number(monthTotals?.requests || 0);
  const monthErr = Number(errorTotals?.errors || 0);

  return {
    budget: budget || null,
    today: {
      requests: Number(dayTotals?.requests || 0),
      inputTokens: Number(dayTotals?.inputTokens || 0),
      outputTokens: Number(dayTotals?.outputTokens || 0),
      estimatedCostUsd: Number(dayTotals?.estimatedCostUsd || 0),
      creditsCharged: Number(dayTotals?.creditsCharged || 0),
    },
    month: {
      requests: monthReq,
      errors: monthErr,
      errorRatePercent: monthReq > 0 ? Number(((monthErr / monthReq) * 100).toFixed(2)) : 0,
      inputTokens: Number(monthTotals?.inputTokens || 0),
      outputTokens: Number(monthTotals?.outputTokens || 0),
      estimatedCostUsd: Number(monthTotals?.estimatedCostUsd || 0),
      creditsCharged: Number(monthTotals?.creditsCharged || 0),
    },
    byModel,
    byOperation,
    topUsers: topUsersRaw.map((u) => {
      const p = profMap.get(u.userId);
      return {
        userId: u.userId,
        displayName: p?.displayName || 'Estudiante',
        username: p?.username || null,
        requests: Number(u.requests || 0),
        creditsCharged: Number(u.creditsCharged || 0),
        estimatedCostUsd: Number(u.estimatedCostUsd || 0),
      };
    }),
    dailyTrend: dailyTrendRaw,
  };
}
