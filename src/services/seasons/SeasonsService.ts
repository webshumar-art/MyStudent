import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import {
  missions,
  notifications,
  profiles,
  qaQuizzes,
  seasonProposals,
  seasonRewardClaims,
  seasonRewards,
  seasons,
  seasonStandings,
  userMissions,
  xpTransactions,
} from '../../db/schema.ts';
import { sanitizeSafeHttpOrAppUrl } from '../../lib/urlSafety.ts';
import { ensureAdvancedCatalogsSeeded } from '../advancedSeed.ts';
import { awardCoinsIdempotent, calculateLevelInfo, finalizeSeasonById } from '../gamification.ts';
import { broadcastToUser } from '../realtime.ts';

function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

let lastLifecycleCheck = 0;

export async function syncSeasonLifecycles(force = false): Promise<void> {
  if (!isDatabaseConfigured()) return;
  const nowMs = Date.now();
  if (!force && nowMs - lastLifecycleCheck < 20_000) return;
  lastLifecycleCheck = nowMs;

  try {
    const now = new Date();
    const rows = await db
      .select()
      .from(seasons)
      .where(inArray(seasons.status, ['UPCOMING', 'ACTIVE']));

    // 1. Auto-finalize expired ACTIVE seasons
    for (const s of rows) {
      if (s.status === 'ACTIVE' && !s.isPaused && s.autoFinalize !== false && new Date(s.endsAt) < now) {
        await finalizeSeasonById(s.id).catch(async () => {
          await db
            .update(seasons)
            .set({ status: 'ENDED', finalizedAt: now, updatedAt: now })
            .where(eq(seasons.id, s.id));
        });
      }
    }

    // 2. Re-check if an active season exists before auto-activating an UPCOMING season
    const refreshed = await db
      .select()
      .from(seasons)
      .where(inArray(seasons.status, ['UPCOMING', 'ACTIVE']))
      .orderBy(asc(seasons.startsAt));

    const hasActive = refreshed.some((s) => s.status === 'ACTIVE' && !s.isPaused);
    if (!hasActive) {
      const candidate = refreshed.find(
        (s) =>
          s.status === 'UPCOMING' &&
          s.autoActivate !== false &&
          new Date(s.startsAt) <= now &&
          new Date(s.endsAt) >= now
      );
      if (candidate) {
        await db
          .update(seasons)
          .set({ status: 'ACTIVE', isPaused: false, updatedAt: now })
          .where(eq(seasons.id, candidate.id));
      }
    }
  } catch {
    // Non-fatal lifecycle sync
  }
}

export async function getSeasonsHubOverview(userId: string) {
  await ensureAdvancedCatalogsSeeded();
  await syncSeasonLifecycles();

  const allSeasons = await db
    .select()
    .from(seasons)
    .where(sql`${seasons.status} <> 'ARCHIVED' AND ${seasons.status} <> 'DRAFT'`)
    .orderBy(desc(seasons.startsAt));
  const now = new Date();

  const activeSeason =
    allSeasons.find((s) => s.status === 'ACTIVE' && new Date(s.startsAt) <= now && new Date(s.endsAt) >= now) ||
    allSeasons.find((s) => s.status === 'ACTIVE') ||
    allSeasons.find((s) => s.status === 'PAUSED') ||
    null;

  const upcomingSeasons = allSeasons.filter((s) => s.status === 'UPCOMING');
  const pastSeasons = allSeasons.filter((s) => s.status === 'ENDED');

  let activeDetails: Record<string, unknown> | null = null;

  if (activeSeason) {
    const linkedIds = Array.isArray(activeSeason.linkedQuizIdsJson)
      ? activeSeason.linkedQuizIdsJson.filter((id): id is string => typeof id === 'string' && id.length > 0)
      : [];

    const [rewards, claims, myStandingRows, leaderboardRows, seasonalMissions, linkedQuizzes, collectiveSumRows] =
      await Promise.all([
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
        linkedIds.length > 0
          ? db
              .select({
                id: qaQuizzes.id,
                title: qaQuizzes.title,
                subject: qaQuizzes.subject,
                playCount: qaQuizzes.playCount,
              })
              .from(qaQuizzes)
              .where(inArray(qaQuizzes.id, linkedIds))
          : Promise.resolve([]),
        db
          .select({
            totalPts: sql<number>`COALESCE(SUM(${seasonStandings.seasonPoints}), 0)`,
          })
          .from(seasonStandings)
          .where(eq(seasonStandings.seasonId, activeSeason.id)),
      ]);

    const myUserMissions = await db.select().from(userMissions).where(eq(userMissions.userId, userId));
    const umByMission = new Map(myUserMissions.map((u) => [u.missionId, u]));

    const claimedIds = new Set(claims.map((c) => c.rewardId));
    const standing = myStandingRows[0] || null;
    const currentPoints = standing?.seasonPoints || 0;
    const currentSeasonLevel = standing?.seasonLevel || Math.max(1, Math.floor(currentPoints / 250) + 1);
    const myRankIndex = leaderboardRows.findIndex((r) => r.standing.userId === userId);
    const collectiveComputed = Number(collectiveSumRows[0]?.totalPts || 0);
    const collectiveProgress = Math.max(activeSeason.collectiveGoalProgress || 0, collectiveComputed);

    activeDetails = {
      season: {
        ...activeSeason,
        collectiveGoalProgress: collectiveProgress,
      },
      linkedQuizzes,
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

  const pastIds = pastSeasons.map((s) => s.id);
  const myPastStandings =
    pastIds.length > 0
      ? await db
          .select()
          .from(seasonStandings)
          .where(and(eq(seasonStandings.userId, userId), inArray(seasonStandings.seasonId, pastIds)))
      : [];
  const pastMap = new Map(myPastStandings.map((ps) => [ps.seasonId, ps]));

  const [me, myProposals] = await Promise.all([
    db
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
      .limit(1),
    db
      .select()
      .from(seasonProposals)
      .where(eq(seasonProposals.authorId, userId))
      .orderBy(desc(seasonProposals.createdAt))
      .limit(30),
  ]);

  return {
    active: activeDetails,
    upcoming: upcomingSeasons,
    past: pastSeasons.map((s) => ({
      ...s,
      myResult: pastMap.get(s.id) || null,
    })),
    equipped: me[0] || null,
    myProposals: myProposals.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      themeKey: p.themeKey,
      generalIdea: p.generalIdea,
      suggestedActivities: p.suggestedActivities,
      suggestedMissionsJson: p.suggestedMissionsJson,
      suggestedQuizIdeas: p.suggestedQuizIdeas,
      suggestedEventsJson: p.suggestedEventsJson,
      suggestedRewardsJson: p.suggestedRewardsJson,
      referenceImageUrl: p.referenceImageUrl,
      rationale: p.rationale,
      status: p.status,
      adminPublicComment: p.adminPublicComment,
      rejectionReason: p.rejectionReason,
      reviewedAt: p.reviewedAt,
      convertedSeasonId: p.convertedSeasonId,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    })),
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

  const [updated] = await db
    .update(profiles)
    .set(patch)
    .where(eq(profiles.id, userId))
    .returning({
      equippedFrameId: profiles.equippedFrameId,
      equippedBadgeId: profiles.equippedBadgeId,
      equippedThemeId: profiles.equippedThemeId,
      equippedTitle: profiles.equippedTitle,
      equippedAvatarId: profiles.equippedAvatarId,
      equippedAccessoryId: profiles.equippedAccessoryId,
    });

  return { equipped: updated };
}

// ==================== USER SEASON PROPOSALS ====================

export interface SeasonProposalInput {
  title: string;
  description?: string;
  themeKey?: string;
  generalIdea?: string;
  suggestedActivities?: string;
  suggestedMissions?: Array<{ title: string; description?: string; targetCount?: number }>;
  suggestedQuizIdeas?: string;
  suggestedEvents?: Array<{ title: string; description?: string }>;
  suggestedRewards?: Array<{ title: string; rewardType?: string; tierLevel?: number }>;
  referenceImageUrl?: string | null;
  rationale?: string;
}

function normalizeProposalArrays(input: SeasonProposalInput) {
  const missionsArr = Array.isArray(input.suggestedMissions)
    ? input.suggestedMissions
        .slice(0, 8)
        .filter((m) => m && sanitizeText(m.title, 100))
        .map((m) => ({
          title: sanitizeText(m.title, 100),
          description: sanitizeText(m.description || '', 240),
          targetCount: Math.max(1, Math.min(100, Number(m.targetCount || 1))),
        }))
    : [];

  const eventsArr = Array.isArray(input.suggestedEvents)
    ? input.suggestedEvents
        .slice(0, 6)
        .filter((e) => e && sanitizeText(e.title, 100))
        .map((e) => ({
          title: sanitizeText(e.title, 100),
          description: sanitizeText(e.description || '', 240),
        }))
    : [];

  const rewardsArr = Array.isArray(input.suggestedRewards)
    ? input.suggestedRewards
        .slice(0, 8)
        .filter((r) => r && sanitizeText(r.title, 80))
        .map((r, idx) => ({
          title: sanitizeText(r.title, 80),
          rewardType: ['BADGE', 'FRAME', 'TITLE', 'AVATAR', 'CARD_BG', 'ACCESSORY'].includes(
            String(r.rewardType || 'BADGE').toUpperCase()
          )
            ? String(r.rewardType || 'BADGE').toUpperCase()
            : 'BADGE',
          tierLevel: Math.max(1, Math.min(20, Number(r.tierLevel || idx + 1))),
        }))
    : [];

  return { missionsArr, eventsArr, rewardsArr };
}

export async function submitSeasonProposal(userId: string, input: SeasonProposalInput) {
  const title = sanitizeText(input.title, 120);
  if (title.length < 4) {
    throw new Error('El título de la propuesta debe tener al menos 4 caracteres.');
  }
  const description = sanitizeText(input.description || '', 800);
  const generalIdea = sanitizeText(input.generalIdea || '', 1500);
  if (!description && !generalIdea) {
    throw new Error('Describe brevemente la temática o idea general de tu temporada.');
  }

  // Rate limit: max 5 proposals in the last 24 hours
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recentMine = await db
    .select({ id: seasonProposals.id, title: seasonProposals.title, status: seasonProposals.status })
    .from(seasonProposals)
    .where(and(eq(seasonProposals.authorId, userId), gte(seasonProposals.createdAt, yesterday)));

  if (recentMine.length >= 5) {
    throw new Error('Has alcanzado el límite diario de 5 propuestas de temporada. Inténtalo mañana.');
  }

  const allExistingMine = await db
    .select({ id: seasonProposals.id, title: seasonProposals.title, status: seasonProposals.status })
    .from(seasonProposals)
    .where(eq(seasonProposals.authorId, userId));

  const titleLower = title.toLowerCase();
  const hasActiveDuplicate = allExistingMine.some(
    (p) =>
      p.title.toLowerCase() === titleLower &&
      ['PENDING', 'IN_REVIEW', 'NEEDS_CHANGES', 'APPROVED'].includes(p.status)
  );
  if (hasActiveDuplicate) {
    throw new Error('Ya tienes una propuesta activa con ese mismo título.');
  }

  const { missionsArr, eventsArr, rewardsArr } = normalizeProposalArrays(input);
  const refImg = sanitizeSafeHttpOrAppUrl(input.referenceImageUrl, 500);

  const [created] = await db
    .insert(seasonProposals)
    .values({
      authorId: userId,
      title,
      description,
      themeKey: sanitizeText(input.themeKey || 'aurora', 40) || 'aurora',
      generalIdea,
      suggestedActivities: sanitizeText(input.suggestedActivities || '', 1000),
      suggestedMissionsJson: missionsArr,
      suggestedQuizIdeas: sanitizeText(input.suggestedQuizIdeas || '', 1000),
      suggestedEventsJson: eventsArr,
      suggestedRewardsJson: rewardsArr,
      referenceImageUrl: refImg,
      rationale: sanitizeText(input.rationale || '', 800),
      status: 'PENDING',
    })
    .returning();

  return created;
}

export async function updateMySeasonProposal(userId: string, proposalId: string, input: SeasonProposalInput) {
  const [existing] = await db
    .select()
    .from(seasonProposals)
    .where(and(eq(seasonProposals.id, proposalId), eq(seasonProposals.authorId, userId)))
    .limit(1);

  if (!existing) throw new Error('Propuesta no encontrada.');
  if (!['PENDING', 'NEEDS_CHANGES'].includes(existing.status)) {
    throw new Error('Solo puedes editar propuestas pendientes o con solicitud de cambios.');
  }

  const title = sanitizeText(input.title || existing.title, 120);
  if (title.length < 4) throw new Error('El título debe tener al menos 4 caracteres.');

  const { missionsArr, eventsArr, rewardsArr } = normalizeProposalArrays(input);
  const refImg =
    input.referenceImageUrl !== undefined
      ? sanitizeSafeHttpOrAppUrl(input.referenceImageUrl, 500)
      : existing.referenceImageUrl;

  const [updated] = await db
    .update(seasonProposals)
    .set({
      title,
      description: input.description !== undefined ? sanitizeText(input.description, 800) : existing.description,
      themeKey: input.themeKey !== undefined ? sanitizeText(input.themeKey, 40) || 'aurora' : existing.themeKey,
      generalIdea: input.generalIdea !== undefined ? sanitizeText(input.generalIdea, 1500) : existing.generalIdea,
      suggestedActivities:
        input.suggestedActivities !== undefined
          ? sanitizeText(input.suggestedActivities, 1000)
          : existing.suggestedActivities,
      suggestedMissionsJson: input.suggestedMissions !== undefined ? missionsArr : existing.suggestedMissionsJson,
      suggestedQuizIdeas:
        input.suggestedQuizIdeas !== undefined
          ? sanitizeText(input.suggestedQuizIdeas, 1000)
          : existing.suggestedQuizIdeas,
      suggestedEventsJson: input.suggestedEvents !== undefined ? eventsArr : existing.suggestedEventsJson,
      suggestedRewardsJson: input.suggestedRewards !== undefined ? rewardsArr : existing.suggestedRewardsJson,
      referenceImageUrl: refImg,
      rationale: input.rationale !== undefined ? sanitizeText(input.rationale, 800) : existing.rationale,
      status: 'PENDING', // resubmitted back to review queue
      updatedAt: new Date(),
    })
    .where(eq(seasonProposals.id, existing.id))
    .returning();

  return updated;
}

export async function withdrawMySeasonProposal(userId: string, proposalId: string) {
  const [existing] = await db
    .select()
    .from(seasonProposals)
    .where(and(eq(seasonProposals.id, proposalId), eq(seasonProposals.authorId, userId)))
    .limit(1);

  if (!existing) throw new Error('Propuesta no encontrada.');
  if (!['PENDING', 'NEEDS_CHANGES'].includes(existing.status)) {
    throw new Error('No puedes retirar una propuesta ya procesada o convertida.');
  }

  await db.delete(seasonProposals).where(eq(seasonProposals.id, existing.id));
  return { deletedId: existing.id };
}
