import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  missions,
  notifications,
  profiles,
  seasonRewardClaims,
  seasonRewards,
  seasons,
  seasonStandings,
  userMissions,
  xpTransactions,
} from '../../db/schema.ts';
import { ensureAdvancedCatalogsSeeded } from '../advancedSeed.ts';
import { awardCoinsIdempotent, calculateLevelInfo } from '../gamification.ts';
import { broadcastToUser } from '../realtime.ts';

export async function getSeasonsHubOverview(userId: string) {
  await ensureAdvancedCatalogsSeeded();

  const allSeasons = await db.select().from(seasons).orderBy(desc(seasons.startsAt));
  const now = new Date();

  const activeSeason =
    allSeasons.find((s) => s.status === 'ACTIVE' && new Date(s.startsAt) <= now && new Date(s.endsAt) >= now) ||
    allSeasons.find((s) => s.status === 'ACTIVE') ||
    null;

  const upcomingSeasons = allSeasons.filter((s) => s.status === 'UPCOMING');
  const pastSeasons = allSeasons.filter((s) => s.status === 'ENDED');

  let activeDetails: Record<string, unknown> | null = null;

  if (activeSeason) {
    const [rewards, claims, myStandingRows, leaderboardRows, seasonalMissions] = await Promise.all([
      db
        .select()
        .from(seasonRewards)
        .where(eq(seasonRewards.seasonId, activeSeason.id))
        .orderBy(asc(seasonRewards.tierLevel)),
      db
        .select()
        .from(seasonRewardClaims)
        .where(and(eq(seasonRewardClaims.seasonId, activeSeason.id), eq(seasonRewardClaims.userId, userId))),
      db
        .select()
        .from(seasonStandings)
        .where(and(eq(seasonStandings.seasonId, activeSeason.id), eq(seasonStandings.userId, userId)))
        .limit(1),
      db
        .select({
          standing: seasonStandings,
          displayName: profiles.displayName,
          avatarUrl: profiles.avatarUrl,
          level: profiles.level,
          equippedFrameId: profiles.equippedFrameId,
          equippedBadgeId: profiles.equippedBadgeId,
          equippedTitle: profiles.equippedTitle,
        })
        .from(seasonStandings)
        .innerJoin(profiles, eq(seasonStandings.userId, profiles.id))
        .where(eq(seasonStandings.seasonId, activeSeason.id))
        .orderBy(desc(seasonStandings.seasonPoints), desc(seasonStandings.xpEarned))
        .limit(30),
      db
        .select()
        .from(missions)
        .where(and(eq(missions.isActive, true), eq(missions.frequency, 'SEASONAL'))),
    ]);

    const myUserMissions = await db
      .select()
      .from(userMissions)
      .where(eq(userMissions.userId, userId));
    const umByMission = new Map(myUserMissions.map((u) => [u.missionId, u]));

    const claimedIds = new Set(claims.map((c) => c.rewardId));
    const standing = myStandingRows[0] || null;
    const currentPoints = standing?.seasonPoints || 0;
    const currentSeasonLevel = standing?.seasonLevel || Math.max(1, Math.floor(currentPoints / 250) + 1);

    const myRankIndex = leaderboardRows.findIndex((r) => r.standing.userId === userId);

    activeDetails = {
      season: activeSeason,
      myStanding: {
        xpEarned: standing?.xpEarned || 0,
        seasonPoints: currentPoints,
        seasonLevel: currentSeasonLevel,
        studyMinutes: standing?.studyMinutes || 0,
        tasksCompleted: standing?.tasksCompleted || 0,
        quizzesPlayed: standing?.quizzesPlayed || 0,
        missionsCompleted: standing?.missionsCompleted || 0,
        resourcesShared: standing?.resourcesShared || 0,
        rankPosition: myRankIndex >= 0 ? myRankIndex + 1 : null,
      },
      rewards: rewards.map((rw) => ({
        ...rw,
        unlocked: !rw.isLocked && currentPoints >= rw.requiredPoints,
        claimed: claimedIds.has(rw.id),
      })),
      standings: leaderboardRows.map((row, idx) => ({
        rank: idx + 1,
        userId: row.standing.userId,
        displayName: row.displayName || 'Estudiante',
        avatarUrl: row.avatarUrl,
        level: row.level,
        equippedFrameId: row.equippedFrameId,
        equippedBadgeId: row.equippedBadgeId,
        equippedTitle: row.equippedTitle,
        seasonPoints: row.standing.seasonPoints,
        seasonLevel: row.standing.seasonLevel,
        xpEarned: row.standing.xpEarned,
        quizzesPlayed: row.standing.quizzesPlayed,
        missionsCompleted: row.standing.missionsCompleted,
      })),
      seasonalMissions: seasonalMissions
        .filter((m) => !m.seasonId || m.seasonId === activeSeason.id)
        .map((m) => {
          const um = umByMission.get(m.id);
          return {
            ...m,
            progress: um?.progress || 0,
            completed: Boolean(um?.completedAt),
            claimed: Boolean(um?.claimedAt),
          };
        }),
    };
  }

  // History results for past seasons
  const pastIds = pastSeasons.map((s) => s.id);
  const myPastStandings =
    pastIds.length > 0
      ? await db
          .select()
          .from(seasonStandings)
          .where(and(eq(seasonStandings.userId, userId), inArray(seasonStandings.seasonId, pastIds)))
      : [];
  const pastMap = new Map(myPastStandings.map((ps) => [ps.seasonId, ps]));

  const [me] = await db
    .select({
      equippedFrameId: profiles.equippedFrameId,
      equippedBadgeId: profiles.equippedBadgeId,
      equippedThemeId: profiles.equippedThemeId,
      equippedTitle: profiles.equippedTitle,
      equippedAvatarId: profiles.equippedAvatarId,
      equippedAccessoryId: profiles.equippedAccessoryId,
    })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);

  return {
    active: activeDetails,
    upcoming: upcomingSeasons,
    past: pastSeasons.map((s) => ({
      ...s,
      myResult: pastMap.get(s.id) || null,
    })),
    equipped: me || null,
  };
}

export async function claimSeasonReward(userId: string, rewardId: string) {
  const result = await db.transaction(async (tx) => {
    const [reward] = await tx.select().from(seasonRewards).where(eq(seasonRewards.id, rewardId)).limit(1);
    if (!reward) throw new Error('Recompensa de temporada no encontrada.');
    if (reward.isLocked) throw new Error('Esta recompensa está bloqueada.');

    const [season] = await tx.select().from(seasons).where(eq(seasons.id, reward.seasonId)).limit(1);
    if (!season) throw new Error('Temporada no encontrada.');

    const [standing] = await tx
      .select()
      .from(seasonStandings)
      .where(and(eq(seasonStandings.seasonId, season.id), eq(seasonStandings.userId, userId)))
      .limit(1);

    const points = standing?.seasonPoints || 0;
    if (points < reward.requiredPoints) {
      throw new Error(`Necesitas ${reward.requiredPoints} puntos de temporada para desbloquearla.`);
    }

    const inserted = await tx
      .insert(seasonRewardClaims)
      .values({
        seasonId: season.id,
        rewardId: reward.id,
        userId,
      })
      .onConflictDoNothing({
        target: [seasonRewardClaims.userId, seasonRewardClaims.rewardId],
      })
      .returning();

    if (inserted.length === 0) {
      throw new Error('Ya reclamaste esta recompensa de temporada.');
    }

    let xpGranted = 0;
    if (reward.xpAmount > 0) {
      const xpIns = await tx
        .insert(xpTransactions)
        .values({
          userId,
          amount: reward.xpAmount,
          sourceType: 'SEASON_LEVEL',
          sourceId: `season-rw:${reward.id}`,
          description: `Recompensa "${reward.title}" (${season.name})`,
        })
        .onConflictDoNothing({
          target: [xpTransactions.userId, xpTransactions.sourceType, xpTransactions.sourceId],
        })
        .returning();
      if (xpIns.length > 0) {
        xpGranted = reward.xpAmount;
        const [pr] = await tx.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
        if (pr) {
          const nextXp = pr.xp + xpGranted;
          const lvl = calculateLevelInfo(nextXp);
          await tx
            .update(profiles)
            .set({ xp: nextXp, level: lvl.level, rankTitle: lvl.rankTitle, updatedAt: new Date() })
            .where(eq(profiles.id, userId));
        }
      }
    }

    const coinsGranted =
      reward.coinAmount > 0
        ? await awardCoinsIdempotent(
            tx,
            userId,
            reward.coinAmount,
            'SEASON_LEVEL',
            `season-rw:${reward.id}`,
            `Recompensa "${reward.title}" (${season.name})`,
            'SEASON_REWARD'
          )
        : 0;

    await tx.insert(notifications).values({
      userId,
      type: 'ACHIEVEMENT',
      title: 'Recompensa de temporada desbloqueada',
      body: `Has obtenido "${reward.title}" en ${season.name}.`,
      linkPath: '/temporadas',
    });

    return { reward, xpGranted, coinsGranted };
  });

  broadcastToUser(userId, { type: 'gamification:updated', payload: result });
  return result;
}

export async function equipSeasonCosmetic(userId: string, rewardId: string) {
  const [claim] = await db
    .select({ reward: seasonRewards })
    .from(seasonRewardClaims)
    .innerJoin(seasonRewards, eq(seasonRewardClaims.rewardId, seasonRewards.id))
    .where(and(eq(seasonRewardClaims.userId, userId), eq(seasonRewardClaims.rewardId, rewardId)))
    .limit(1);

  if (!claim) throw new Error('Debes reclamar esta recompensa antes de equiparla.');
  const r = claim.reward;
  const patch: Record<string, unknown> = { updatedAt: new Date() };

  if (r.rewardType === 'FRAME') patch.equippedFrameId = r.rewardSlug;
  else if (r.rewardType === 'BADGE') patch.equippedBadgeId = r.rewardSlug;
  else if (r.rewardType === 'TITLE') {
    patch.equippedTitle = String((r.previewData as Record<string, unknown>)?.titleText || r.title);
  } else if (r.rewardType === 'CARD_BG') patch.equippedThemeId = r.rewardSlug;
  else if (r.rewardType === 'AVATAR') patch.equippedAvatarId = r.rewardSlug;
  else if (r.rewardType === 'ACCESSORY') patch.equippedAccessoryId = r.rewardSlug;
  else throw new Error('Esta recompensa no es equipable.');

  const [updated] = await db.update(profiles).set(patch).where(eq(profiles.id, userId)).returning({
    equippedFrameId: profiles.equippedFrameId,
    equippedBadgeId: profiles.equippedBadgeId,
    equippedThemeId: profiles.equippedThemeId,
    equippedTitle: profiles.equippedTitle,
    equippedAvatarId: profiles.equippedAvatarId,
    equippedAccessoryId: profiles.equippedAccessoryId,
  });

  return { equipped: updated };
}
