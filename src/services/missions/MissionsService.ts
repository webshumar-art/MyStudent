import { and, desc, eq, inArray, isNull, lte, gte, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  missionRewardClaims,
  missions,
  notifications,
  profiles,
  seasons,
  seasonStandings,
  userMissions,
  xpTransactions,
} from '../../db/schema.ts';
import { ensureAdvancedCatalogsSeeded } from '../advancedSeed.ts';
import { awardCoinsIdempotent, calculateLevelInfo, ensureStructuralCatalogs, getPeriodKeys } from '../gamification.ts';
import { broadcastToUser } from '../realtime.ts';

function resolvePeriodKeyForMission(m: {
  id: string;
  frequency: string;
  seasonId: string | null;
  startsAt: Date | null;
}, activeSeasonId?: string | null): string {
  const keys = getPeriodKeys();
  const freq = String(m.frequency || 'SPECIAL').toUpperCase();
  if (freq === 'DAILY') return keys.DAILY;
  if (freq === 'WEEKLY') return keys.WEEKLY;
  if (freq === 'SEASONAL') return `SEASON:${m.seasonId || activeSeasonId || 'CURRENT'}`;
  if (freq === 'EVENT') return `EVENT:${m.startsAt ? m.startsAt.toISOString().slice(0, 10) : 'ACTIVE'}`;
  return 'SPECIAL';
}

export async function getDynamicMissionsOverview(userId: string) {
  await ensureStructuralCatalogs();
  await ensureAdvancedCatalogsSeeded();

  const now = new Date();
  const [activeSeason] = await db
    .select()
    .from(seasons)
    .where(and(eq(seasons.status, 'ACTIVE'), lte(seasons.startsAt, now), gte(seasons.endsAt, now)))
    .limit(1);

  const activeMissions = await db
    .select()
    .from(missions)
    .where(and(eq(missions.isActive, true), eq(missions.isTemplate, false)))
    .orderBy(missions.frequency, missions.createdAt);

  const visibleMissions = activeMissions.filter((m) => {
    if (m.startsAt && new Date(m.startsAt) > now) return false;
    if (m.endsAt && new Date(m.endsAt) < now) return false;
    if (m.frequency === 'SEASONAL' && m.seasonId && activeSeason && m.seasonId !== activeSeason.id) {
      return false;
    }
    return true;
  });

  const userRows = await db
    .select()
    .from(userMissions)
    .where(eq(userMissions.userId, userId));

  const claimsRows = await db
    .select({
      id: missionRewardClaims.id,
      missionId: missionRewardClaims.missionId,
      periodKey: missionRewardClaims.periodKey,
      xpAwarded: missionRewardClaims.xpAwarded,
      coinsAwarded: missionRewardClaims.coinsAwarded,
      claimedAt: missionRewardClaims.claimedAt,
      missionTitle: missions.title,
      missionCategory: missions.category,
      missionFrequency: missions.frequency,
    })
    .from(missionRewardClaims)
    .innerJoin(missions, eq(missionRewardClaims.missionId, missions.id))
    .where(eq(missionRewardClaims.userId, userId))
    .orderBy(desc(missionRewardClaims.claimedAt))
    .limit(40);

  const umMap = new Map(userRows.map((um) => [`${um.missionId}:${um.periodKey}`, um]));
  const claimedSet = new Set(claimsRows.map((c) => `${c.missionId}:${c.periodKey}`));

  const items = visibleMissions.map((m) => {
    const periodKey = resolvePeriodKeyForMission(m, activeSeason?.id || null);
    const um = umMap.get(`${m.id}:${periodKey}`);
    const target = Math.max(1, um?.targetOverride || m.targetCount);
    const progress = Math.min(target, um?.progress || 0);
    const completed = Boolean(um?.completedAt) || progress >= target;
    const claimed = Boolean(um?.claimedAt) || claimedSet.has(`${m.id}:${periodKey}`);

    let windowEndsAt: string | null = m.endsAt ? m.endsAt.toISOString() : null;
    if (!windowEndsAt) {
      if (m.frequency === 'DAILY') {
        const endOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0));
        windowEndsAt = endOfDay.toISOString();
      } else if (m.frequency === 'WEEKLY') {
        const daysUntilSunday = (7 - now.getUTCDay()) % 7 || 7;
        const endOfWeek = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysUntilSunday));
        windowEndsAt = endOfWeek.toISOString();
      } else if (m.frequency === 'SEASONAL' && activeSeason) {
        windowEndsAt = activeSeason.endsAt.toISOString();
      }
    }

    return {
      id: m.id,
      slug: m.slug,
      title: m.title,
      description: m.description,
      frequency: m.frequency,
      category: m.category,
      icon: m.icon,
      actionType: m.actionType,
      targetCount: target,
      xpReward: m.xpReward,
      coinReward: m.coinReward,
      seasonPointsReward: m.seasonPointsReward || (m.frequency === 'SEASONAL' ? 120 : m.frequency === 'WEEKLY' ? 75 : 40),
      seasonId: m.seasonId,
      periodKey,
      progress,
      completed,
      claimed,
      canClaim: completed && !claimed,
      completedAt: um?.completedAt?.toISOString() || null,
      claimedAt: um?.claimedAt?.toISOString() || null,
      endsAt: windowEndsAt,
    };
  });

  const dailyResetAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0)).toISOString();
  const daysUntilSunday = (7 - now.getUTCDay()) % 7 || 7;
  const weeklyResetAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysUntilSunday)).toISOString();

  return {
    missions: items,
    history: claimsRows,
    activeSeasonId: activeSeason?.id || null,
    activeSeasonName: activeSeason?.name || null,
    dailyResetAt,
    weeklyResetAt,
  };
}

export async function recordMissionProgress(
  userId: string,
  actionType: string,
  increment = 1
): Promise<{ completedMissionTitles: string[] }> {
  if (!userId || !actionType || increment <= 0) return { completedMissionTitles: [] };
  await ensureStructuralCatalogs();
  await ensureAdvancedCatalogsSeeded();

  const now = new Date();
  const [activeSeason] = await db
    .select()
    .from(seasons)
    .where(and(eq(seasons.status, 'ACTIVE'), lte(seasons.startsAt, now), gte(seasons.endsAt, now)))
    .limit(1);

  const matchingMissions = await db
    .select()
    .from(missions)
    .where(
      and(
        eq(missions.isActive, true),
        eq(missions.isTemplate, false),
        eq(missions.actionType, actionType),
        or(isNull(missions.startsAt), lte(missions.startsAt, now)),
        or(isNull(missions.endsAt), gte(missions.endsAt, now))
      )
    );

  const completedMissionTitles: string[] = [];

  for (const m of matchingMissions) {
    if (m.frequency === 'SEASONAL' && m.seasonId && activeSeason && m.seasonId !== activeSeason.id) {
      continue;
    }
    const periodKey = resolvePeriodKeyForMission(m, activeSeason?.id || null);

    const becameCompleted = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(userMissions)
        .where(
          and(
            eq(userMissions.userId, userId),
            eq(userMissions.missionId, m.id),
            eq(userMissions.periodKey, periodKey)
          )
        )
        .limit(1);

      const target = Math.max(1, existing?.targetOverride || m.targetCount);
      if (existing?.completedAt) return false;

      const nextProgress = Math.min(target, (existing?.progress || 0) + increment);
      const isNowDone = nextProgress >= target;

      if (!existing) {
        await tx
          .insert(userMissions)
          .values({
            userId,
            missionId: m.id,
            periodKey,
            progress: nextProgress,
            completedAt: isNowDone ? now : null,
            updatedAt: now,
          })
          .onConflictDoNothing({
            target: [userMissions.userId, userMissions.missionId, userMissions.periodKey],
          });
      } else {
        await tx
          .update(userMissions)
          .set({
            progress: nextProgress,
            completedAt: isNowDone ? now : null,
            updatedAt: now,
          })
          .where(eq(userMissions.id, existing.id));
      }

      if (isNowDone) {
        await tx.insert(notifications).values({
          userId,
          type: 'ACHIEVEMENT',
          title: 'Misión lista para reclamar',
          body: `Has completado "${m.title}". Reclama +${m.xpReward} XP y +${m.coinReward} Study Coins en Misiones.`,
          linkPath: '/misiones',
        });
      }
      return isNowDone;
    });

    if (becameCompleted) {
      completedMissionTitles.push(m.title);
      if (m.autoClaim) {
        await claimMissionReward(userId, m.id, periodKey).catch(() => undefined);
      }
    }
  }

  if (completedMissionTitles.length > 0) {
    broadcastToUser(userId, { type: 'missions:updated', payload: { completedMissionTitles } });
    broadcastToUser(userId, { type: 'notification:new', payload: { refresh: true } });
  }

  return { completedMissionTitles };
}

export async function claimMissionReward(userId: string, missionId: string, explicitPeriodKey?: string) {
  await ensureStructuralCatalogs();
  await ensureAdvancedCatalogsSeeded();

  const now = new Date();
  const [activeSeason] = await db
    .select()
    .from(seasons)
    .where(and(eq(seasons.status, 'ACTIVE'), lte(seasons.startsAt, now), gte(seasons.endsAt, now)))
    .limit(1);

  const result = await db.transaction(async (tx) => {
    const [m] = await tx.select().from(missions).where(eq(missions.id, missionId)).limit(1);
    if (!m) throw new Error('Misión no encontrada.');

    const periodKey = explicitPeriodKey || resolvePeriodKeyForMission(m, activeSeason?.id || null);

    const [um] = await tx
      .select()
      .from(userMissions)
      .where(
        and(
          eq(userMissions.userId, userId),
          eq(userMissions.missionId, m.id),
          eq(userMissions.periodKey, periodKey)
        )
      )
      .limit(1);

    const target = Math.max(1, um?.targetOverride || m.targetCount);
    if (!um || (!um.completedAt && um.progress < target)) {
      throw new Error('Aún no has completado los objetivos de esta misión.');
    }
    if (um.claimedAt) {
      throw new Error('La recompensa de esta misión ya fue reclamada.');
    }

    const claimInsert = await tx
      .insert(missionRewardClaims)
      .values({
        userId,
        missionId: m.id,
        periodKey,
        xpAwarded: m.xpReward,
        coinsAwarded: m.coinReward,
      })
      .onConflictDoNothing({
        target: [missionRewardClaims.userId, missionRewardClaims.missionId, missionRewardClaims.periodKey],
      })
      .returning();

    if (claimInsert.length === 0) {
      throw new Error('La recompensa de esta misión ya fue reclamada.');
    }

    const sourceId = `mission:${m.id}:${periodKey}`;
    let xpGranted = 0;
    if (m.xpReward > 0) {
      const xpIns = await tx
        .insert(xpTransactions)
        .values({
          userId,
          amount: m.xpReward,
          sourceType: 'MISSION',
          sourceId,
          description: `Misión completada: ${m.title}`,
        })
        .onConflictDoNothing({
          target: [xpTransactions.userId, xpTransactions.sourceType, xpTransactions.sourceId],
        })
        .returning();
      if (xpIns.length > 0) {
        xpGranted = m.xpReward;
      }
    }

    const coinsGranted =
      m.coinReward > 0
        ? await awardCoinsIdempotent(
            tx,
            userId,
            m.coinReward,
            'MISSION',
            sourceId,
            `Misión completada: ${m.title}`
          )
        : 0;

    await tx
      .update(userMissions)
      .set({
        completedAt: um.completedAt || now,
        claimedAt: now,
        xpClaimed: xpGranted,
        coinsClaimed: coinsGranted,
        updatedAt: now,
      })
      .where(eq(userMissions.id, um.id));

    if (xpGranted > 0) {
      const [pr] = await tx.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
      if (pr) {
        const nextXp = pr.xp + xpGranted;
        const lvl = calculateLevelInfo(nextXp);
        await tx
          .update(profiles)
          .set({ xp: nextXp, level: lvl.level, rankTitle: lvl.rankTitle, updatedAt: now })
          .where(eq(profiles.id, userId));
      }
    }

    if (activeSeason && !activeSeason.isPaused) {
      const bonusSeasonPts =
        m.seasonPointsReward > 0
          ? m.seasonPointsReward
          : m.frequency === 'SEASONAL'
          ? 120
          : m.frequency === 'WEEKLY'
          ? 75
          : 40;
      const [st] = await tx
        .select()
        .from(seasonStandings)
        .where(and(eq(seasonStandings.seasonId, activeSeason.id), eq(seasonStandings.userId, userId)))
        .limit(1);
      const nextPts = (st?.seasonPoints || 0) + bonusSeasonPts;
      const nextLvl = Math.max(1, Math.floor(nextPts / 250) + 1);
      await tx
        .insert(seasonStandings)
        .values({
          seasonId: activeSeason.id,
          userId,
          xpEarned: xpGranted,
          seasonPoints: nextPts,
          seasonLevel: nextLvl,
          missionsCompleted: 1,
        })
        .onConflictDoUpdate({
          target: [seasonStandings.seasonId, seasonStandings.userId],
          set: {
            xpEarned: sql`${seasonStandings.xpEarned} + ${xpGranted}`,
            seasonPoints: nextPts,
            seasonLevel: nextLvl,
            missionsCompleted: sql`${seasonStandings.missionsCompleted} + 1`,
            updatedAt: now,
          },
        });
    }

    return {
      missionId: m.id,
      periodKey,
      xpAwarded: xpGranted,
      coinsAwarded: coinsGranted,
    };
  });

  broadcastToUser(userId, { type: 'gamification:updated', payload: result });
  broadcastToUser(userId, { type: 'missions:updated', payload: { claimedMissionId: missionId } });
  return result;
}
