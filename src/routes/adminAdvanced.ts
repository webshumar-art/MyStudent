import { Router } from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  achievements,
  exchangeCategories,
  exchangeModerationLogs,
  exchangeReports,
  exchangeResources,
  missions,
  notifications,
  portfolioReports,
  portfolios,
  profiles,
  qaEvents,
  qaMatchHistory,
  qaQuizCategories,
  qaQuizModerationLogs,
  qaQuizzes,
  qaReports,
  qaRooms,
  seasonProposals,
  seasonRewardClaims,
  seasonRewards,
  seasons,
  seasonStandings,
  userAchievements,
  userMissions,
  xpTransactions,
} from '../db/schema.ts';
import { sanitizeSafeHttpOrAppUrl } from '../lib/urlSafety.ts';
import { isAdminRole, requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { ensureAdvancedCatalogsSeeded } from '../services/advancedSeed.ts';
import { recordAdminAudit } from '../services/audit.ts';
import {
  awardCoinsIdempotent,
  calculateLevelInfo,
  ensureStructuralCatalogs,
  finalizeSeasonById,
} from '../services/gamification.ts';
import { getQuizDetail, saveQuiz } from '../services/quizArena/QuizArenaService.ts';
import { broadcastToUser } from '../services/realtime.ts';
import { syncSeasonLifecycles } from '../services/seasons/SeasonsService.ts';

const router = Router();
router.use(requireAuth, requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']));

function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

router.get('/overview', async (_req: AuthRequest, res) => {
  try {
    await ensureAdvancedCatalogsSeeded();
    await syncSeasonLifecycles();

    const [
      activeRooms,
      recentMatches,
      allQuizzes,
      qaCategoriesList,
      eventsList,
      qaReportsList,
      qaModLogs,
      allSeasons,
      allSeasonRewards,
      allProposals,
      allMissions,
      missionCompletions,
      portReports,
      exResources,
      exCategories,
      exReports,
      exLogs,
    ] = await Promise.all([
      db
        .select({
          room: qaRooms,
          quizTitle: qaQuizzes.title,
          hostName: profiles.displayName,
        })
        .from(qaRooms)
        .innerJoin(qaQuizzes, eq(qaRooms.quizId, qaQuizzes.id))
        .innerJoin(profiles, eq(qaRooms.hostId, profiles.id))
        .where(inArray(qaRooms.status, ['LOBBY', 'ACTIVE']))
        .orderBy(desc(qaRooms.createdAt))
        .limit(30),
      db.select().from(qaMatchHistory).orderBy(desc(qaMatchHistory.createdAt)).limit(30),
      db
        .select({
          quiz: qaQuizzes,
          creatorName: profiles.displayName,
        })
        .from(qaQuizzes)
        .innerJoin(profiles, eq(qaQuizzes.creatorId, profiles.id))
        .orderBy(desc(qaQuizzes.createdAt))
        .limit(120),
      db.select().from(qaQuizCategories).orderBy(qaQuizCategories.sortOrder),
      db.select().from(qaEvents),
      db.select().from(qaReports).orderBy(desc(qaReports.createdAt)).limit(50),
      db.select().from(qaQuizModerationLogs).orderBy(desc(qaQuizModerationLogs.createdAt)).limit(40),
      db.select().from(seasons).orderBy(desc(seasons.startsAt)).limit(30),
      db.select().from(seasonRewards).orderBy(seasonRewards.tierLevel),
      db
        .select({
          proposal: seasonProposals,
          authorName: profiles.displayName,
          authorLevel: profiles.level,
          authorUsername: profiles.username,
        })
        .from(seasonProposals)
        .innerJoin(profiles, eq(seasonProposals.authorId, profiles.id))
        .orderBy(desc(seasonProposals.createdAt))
        .limit(80),
      db.select().from(missions).orderBy(desc(missions.createdAt)).limit(80),
      db
        .select({ missionId: userMissions.missionId, cnt: sql<number>`count(*)` })
        .from(userMissions)
        .groupBy(userMissions.missionId),
      db
        .select({
          report: portfolioReports,
          alias: portfolios.displayAlias,
          visibility: portfolios.visibility,
          restricted: portfolios.publicRestrictions,
        })
        .from(portfolioReports)
        .innerJoin(portfolios, eq(portfolioReports.portfolioId, portfolios.id))
        .orderBy(desc(portfolioReports.createdAt))
        .limit(50),
      db
        .select({
          resource: exchangeResources,
          authorName: profiles.displayName,
        })
        .from(exchangeResources)
        .innerJoin(profiles, eq(exchangeResources.authorId, profiles.id))
        .orderBy(desc(exchangeResources.createdAt))
        .limit(100),
      db.select().from(exchangeCategories).orderBy(exchangeCategories.sortOrder),
      db.select().from(exchangeReports).orderBy(desc(exchangeReports.createdAt)).limit(50),
      db.select().from(exchangeModerationLogs).orderBy(desc(exchangeModerationLogs.createdAt)).limit(40),
    ]);

    const missionCountMap = new Map(missionCompletions.map((m) => [m.missionId, Number(m.cnt || 0)]));
    const standingCounts = await db
      .select({ seasonId: seasonStandings.seasonId, cnt: sql<number>`count(*)` })
      .from(seasonStandings)
      .groupBy(seasonStandings.seasonId);
    const sCountMap = new Map(standingCounts.map((s) => [s.seasonId, Number(s.cnt || 0)]));

    const rewardsBySeason = new Map<string, typeof allSeasonRewards>();
    for (const rw of allSeasonRewards) {
      if (!rewardsBySeason.has(rw.seasonId)) rewardsBySeason.set(rw.seasonId, []);
      rewardsBySeason.get(rw.seasonId)!.push(rw);
    }

    const authorProposalCounts = new Map<string, number>();
    for (const row of allProposals) {
      authorProposalCounts.set(row.proposal.authorId, (authorProposalCounts.get(row.proposal.authorId) || 0) + 1);
    }

    res.json({
      quizArena: {
        activeRooms: activeRooms.map((r) => ({ ...r.room, quizTitle: r.quizTitle, hostName: r.hostName })),
        recentMatchesCount: recentMatches.length,
        quizzes: allQuizzes.map((q) => ({ ...q.quiz, creatorName: q.creatorName })),
        categories: qaCategoriesList,
        events: eventsList.map((e) => ({ ...e, multiplier: Number(e.multiplier) })),
        reports: qaReportsList,
        moderationLogs: qaModLogs,
      },
      seasons: allSeasons.map((s) => ({
        ...s,
        participantCount: sCountMap.get(s.id) || 0,
        rewards: rewardsBySeason.get(s.id) || [],
      })),
      seasonProposals: allProposals.map((p) => ({
        ...p.proposal,
        authorName: p.authorName || 'Estudiante',
        authorLevel: p.authorLevel || 1,
        authorUsername: p.authorUsername || '',
        authorTotalProposals: authorProposalCounts.get(p.proposal.authorId) || 1,
      })),
      missions: allMissions.map((m) => ({
        ...m,
        participantsCount: missionCountMap.get(m.id) || 0,
      })),
      portfolios: {
        reports: portReports.map((p) => ({
          ...p.report,
          portfolioAlias: p.alias,
          portfolioVisibility: p.visibility,
          publicRestrictions: p.restricted,
        })),
      },
      resourceExchange: {
        resources: exResources.map((r) => ({ ...r.resource, authorName: r.authorName })),
        categories: exCategories,
        reports: exReports,
        logs: exLogs,
      },
    });
  } catch (error) {
    console.error('GET /admin/advanced/overview error:', error);
    res.status(500).json({ error: 'No se pudo cargar la consola avanzada.' });
  }
});

// ==================== QUIZ ARENA ADMIN ====================

router.get('/quiz-arena/quizzes/:id', async (req: AuthRequest, res) => {
  try {
    const detail = await getQuizDetail(req.params.id, req.profile!.id, true);
    res.json(detail);
  } catch (error) {
    res.status(404).json({ error: error instanceof Error ? error.message : 'Quiz no encontrado.' });
  }
});

router.post('/quiz-arena/quizzes', async (req: AuthRequest, res) => {
  try {
    const quiz = await saveQuiz(req.profile!.id, { ...(req.body || {}), isOfficial: req.body?.isOfficial ?? true }, true);
    await db.insert(qaQuizModerationLogs).values({
      quizId: quiz.id,
      moderatorId: req.profile!.id,
      action: 'ADMIN_CREATED',
      reason: 'Quiz creado desde consola de administración',
    });
    res.status(201).json({ quiz });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo crear el quiz.' });
  }
});

router.put('/quiz-arena/quizzes/:id', async (req: AuthRequest, res) => {
  try {
    const quiz = await saveQuiz(req.profile!.id, { ...(req.body || {}), id: req.params.id }, true);
    await db.insert(qaQuizModerationLogs).values({
      quizId: quiz.id,
      moderatorId: req.profile!.id,
      action: 'ADMIN_EDITED',
      reason: 'Quiz actualizado desde consola de administración',
    });
    res.json({ quiz });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo actualizar el quiz.' });
  }
});

router.patch('/quiz-arena/quizzes/:id', async (req: AuthRequest, res) => {
  try {
    const [existing] = await db.select().from(qaQuizzes).where(eq(qaQuizzes.id, req.params.id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Quiz no encontrado.' });

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof req.body.isOfficial === 'boolean') patch.isOfficial = req.body.isOfficial;
    if (['DRAFT', 'PUBLISHED', 'UNDER_REVIEW', 'REJECTED', 'ARCHIVED', 'REMOVED'].includes(req.body.status)) {
      patch.status = req.body.status;
      patch.moderatedBy = req.profile!.id;
      patch.moderatedAt = new Date();
      if (req.body.status === 'ARCHIVED') patch.archivedAt = new Date();
      if (req.body.status === 'PUBLISHED') patch.moderationReason = '';
    }
    const reason = sanitizeText(req.body.moderationReason || req.body.reason || '', 300);
    if (reason) patch.moderationReason = reason;

    const [updated] = await db.update(qaQuizzes).set(patch).where(eq(qaQuizzes.id, req.params.id)).returning();

    await db.insert(qaQuizModerationLogs).values({
      quizId: updated.id,
      moderatorId: req.profile!.id,
      action: req.body.status ? `STATUS_${req.body.status}` : 'QA_QUIZ_UPDATED',
      reason,
      metadata: patch,
    });

    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'QA_QUIZ_UPDATED',
      targetType: 'QA_QUIZ',
      targetId: updated.id,
      metadata: patch,
      req,
    });

    if (
      existing.creatorId !== req.profile!.id &&
      req.body.status &&
      ['PUBLISHED', 'REJECTED', 'REMOVED'].includes(req.body.status)
    ) {
      const msgTitle =
        req.body.status === 'PUBLISHED'
          ? 'Tu quiz fue aprobado y publicado'
          : req.body.status === 'REJECTED'
          ? 'Tu quiz necesita revisión'
          : 'Tu quiz fue retirado por moderación';
      const msgBody =
        req.body.status === 'PUBLISHED'
          ? `"${updated.title}" ya está publicado en MyStudent Quiz Arena.`
          : `"${updated.title}": ${reason || 'Revisa el contenido y vuelve a enviarlo desde Quiz Arena.'}`;
      await db.insert(notifications).values({
        userId: existing.creatorId,
        type: 'SYSTEM',
        title: msgTitle,
        body: msgBody,
        linkPath: '/quiz-arena',
      });
      broadcastToUser(existing.creatorId, { type: 'notification:new', payload: { refresh: true } });
    }

    res.json({ quiz: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo actualizar el quiz.' });
  }
});

router.delete('/quiz-arena/quizzes/:id', async (req: AuthRequest, res) => {
  try {
    const [existing] = await db.select().from(qaQuizzes).where(eq(qaQuizzes.id, req.params.id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Quiz no encontrado.' });
    const [usedRoom] = await db
      .select({ id: qaRooms.id })
      .from(qaRooms)
      .where(eq(qaRooms.quizId, existing.id))
      .limit(1);

    if (usedRoom) {
      const [archived] = await db
        .update(qaQuizzes)
        .set({ status: 'ARCHIVED', archivedAt: new Date(), updatedAt: new Date() })
        .where(eq(qaQuizzes.id, existing.id))
        .returning();
      return res.json({ archived: true, quiz: archived });
    }

    await db.delete(qaQuizzes).where(eq(qaQuizzes.id, existing.id));
    res.json({ deletedId: existing.id });
  } catch {
    res.status(400).json({ error: 'No se pudo eliminar o archivar el quiz.' });
  }
});

router.post('/quiz-arena/categories', async (req: AuthRequest, res) => {
  try {
    const name = sanitizeText(req.body.name, 60);
    if (!name) return res.status(400).json({ error: 'Nombre obligatorio.' });
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${Date.now().toString(36)}`;
    const [cat] = await db
      .insert(qaQuizCategories)
      .values({
        slug,
        name,
        description: sanitizeText(req.body.description || '', 160),
        icon: sanitizeText(req.body.icon || 'BookOpen', 40) || 'BookOpen',
        color: String(req.body.color || '#2563EB').slice(0, 20),
        sortOrder: Number(req.body.sortOrder || 50),
        isActive: req.body.isActive !== undefined ? Boolean(req.body.isActive) : true,
      })
      .returning();
    res.status(201).json({ category: cat });
  } catch {
    res.status(400).json({ error: 'No se pudo crear la categoría.' });
  }
});

router.patch('/quiz-arena/categories/:id', async (req: AuthRequest, res) => {
  try {
    const patch: Record<string, unknown> = {};
    if (req.body.name !== undefined) patch.name = sanitizeText(req.body.name, 60);
    if (req.body.description !== undefined) patch.description = sanitizeText(req.body.description, 160);
    if (req.body.color !== undefined) patch.color = String(req.body.color).slice(0, 20);
    if (typeof req.body.isActive === 'boolean') patch.isActive = req.body.isActive;
    const [updated] = await db
      .update(qaQuizCategories)
      .set(patch)
      .where(eq(qaQuizCategories.id, req.params.id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Categoría no encontrada.' });
    res.json({ category: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo actualizar la categoría.' });
  }
});

router.post('/quiz-arena/rooms/:id/close', async (req: AuthRequest, res) => {
  try {
    const [updated] = await db
      .update(qaRooms)
      .set({ status: 'CANCELLED', endedAt: new Date(), updatedAt: new Date() })
      .where(eq(qaRooms.id, req.params.id))
      .returning();
    res.json({ room: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo cerrar la sala.' });
  }
});

router.patch('/quiz-arena/events/:id', async (req: AuthRequest, res) => {
  try {
    const patch: Record<string, unknown> = {};
    if (typeof req.body.isActive === 'boolean') patch.isActive = req.body.isActive;
    if (req.body.multiplier !== undefined) patch.multiplier = String(Number(req.body.multiplier || 1).toFixed(2));
    const [updated] = await db.update(qaEvents).set(patch).where(eq(qaEvents.id, req.params.id)).returning();
    res.json({ event: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo actualizar el evento.' });
  }
});

router.patch('/quiz-arena/reports/:id', async (req: AuthRequest, res) => {
  try {
    const status = ['RESOLVED', 'DISMISSED', 'IN_REVIEW'].includes(req.body.status) ? req.body.status : 'RESOLVED';
    const [updated] = await db
      .update(qaReports)
      .set({
        status,
        resolvedBy: req.profile!.id,
        resolutionNote: sanitizeText(req.body.resolutionNote || '', 300),
        updatedAt: new Date(),
      })
      .where(eq(qaReports.id, req.params.id))
      .returning();
    res.json({ report: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo resolver el reporte.' });
  }
});

// ==================== SEASONS ADMIN ====================

router.post('/seasons', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const name = sanitizeText(req.body.name, 100);
    if (!name) return res.status(400).json({ error: 'Nombre obligatorio.' });
    const startsAt = req.body.startsAt ? new Date(req.body.startsAt) : new Date();
    const endsAt = req.body.endsAt ? new Date(req.body.endsAt) : new Date(Date.now() + 45 * 86400000);
    if (endsAt <= startsAt) {
      return res.status(400).json({ error: 'La fecha de cierre debe ser posterior a la fecha de inicio.' });
    }
    const requestedStatus = String(req.body.status || (req.body.activateNow ? 'ACTIVE' : 'UPCOMING')).toUpperCase();
    const status = ['DRAFT', 'UPCOMING', 'ACTIVE'].includes(requestedStatus) ? requestedStatus : 'UPCOMING';
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${Date.now().toString(36)}`;

    const linkedQuizIdsJson = Array.isArray(req.body.linkedQuizIds)
      ? req.body.linkedQuizIds.filter((x: unknown): x is string => typeof x === 'string' && x.length > 0).slice(0, 20)
      : [];

    const [created] = await db
      .insert(seasons)
      .values({
        slug,
        name,
        description: sanitizeText(req.body.description || '', 800),
        themeKey: sanitizeText(req.body.themeKey || 'aurora', 40) || 'aurora',
        coverImageUrl: sanitizeSafeHttpOrAppUrl(req.body.coverImageUrl, 500),
        bannerUrl: sanitizeSafeHttpOrAppUrl(req.body.bannerUrl, 500),
        iconKey: sanitizeText(req.body.iconKey || 'Trophy', 40) || 'Trophy',
        colorAccent: String(req.body.colorAccent || '#2563EB').slice(0, 20),
        startsAt,
        endsAt,
        status,
        collectiveGoalTarget: Math.max(0, Number(req.body.collectiveGoalTarget || 0)),
        linkedQuizIdsJson,
        autoActivate: req.body.autoActivate !== undefined ? Boolean(req.body.autoActivate) : true,
        autoFinalize: req.body.autoFinalize !== undefined ? Boolean(req.body.autoFinalize) : true,
        proposalId: typeof req.body.proposalId === 'string' && req.body.proposalId ? req.body.proposalId : null,
      })
      .returning();

    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'SEASON_CREATED',
      targetType: 'SEASON',
      targetId: created.id,
      metadata: { name, status },
      req,
    });

    res.status(201).json({ season: created });
  } catch (error) {
    console.error('POST /admin/advanced/seasons error:', error);
    res.status(400).json({ error: 'No se pudo crear la temporada.' });
  }
});

async function handleSeasonUpdate(req: AuthRequest, res: import('express').Response) {
  try {
    const [existing] = await db.select().from(seasons).where(eq(seasons.id, req.params.id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Temporada no encontrada.' });

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (req.body.name !== undefined) {
      const cleanName = sanitizeText(req.body.name, 100);
      if (cleanName) patch.name = cleanName;
    }
    if (req.body.description !== undefined) patch.description = sanitizeText(req.body.description, 800);
    if (req.body.themeKey !== undefined) patch.themeKey = sanitizeText(req.body.themeKey, 40) || 'aurora';
    if (req.body.coverImageUrl !== undefined) {
      patch.coverImageUrl = sanitizeSafeHttpOrAppUrl(req.body.coverImageUrl, 500);
    }
    if (req.body.bannerUrl !== undefined) {
      patch.bannerUrl = sanitizeSafeHttpOrAppUrl(req.body.bannerUrl, 500);
    }
    if (req.body.iconKey !== undefined) patch.iconKey = sanitizeText(req.body.iconKey, 40) || 'Trophy';
    if (req.body.colorAccent !== undefined) patch.colorAccent = String(req.body.colorAccent).slice(0, 20);
    if (req.body.startsAt) patch.startsAt = new Date(req.body.startsAt);
    if (req.body.endsAt) patch.endsAt = new Date(req.body.endsAt);
    if (req.body.collectiveGoalTarget !== undefined) {
      patch.collectiveGoalTarget = Math.max(0, Number(req.body.collectiveGoalTarget || 0));
    }
    if (Array.isArray(req.body.linkedQuizIds)) {
      patch.linkedQuizIdsJson = req.body.linkedQuizIds
        .filter((x: unknown): x is string => typeof x === 'string' && x.length > 0)
        .slice(0, 20);
    }
    if (typeof req.body.autoActivate === 'boolean') patch.autoActivate = req.body.autoActivate;
    if (typeof req.body.autoFinalize === 'boolean') patch.autoFinalize = req.body.autoFinalize;

    if (typeof req.body.isPaused === 'boolean') {
      patch.isPaused = req.body.isPaused;
      if (req.body.isPaused && existing.status === 'ACTIVE') patch.status = 'PAUSED';
      if (!req.body.isPaused && existing.status === 'PAUSED') patch.status = 'ACTIVE';
    }

    if (['DRAFT', 'UPCOMING', 'ACTIVE', 'PAUSED', 'ARCHIVED'].includes(req.body.status)) {
      patch.status = req.body.status;
      if (req.body.status === 'PAUSED') patch.isPaused = true;
      if (req.body.status === 'ACTIVE') patch.isPaused = false;
      if (req.body.status === 'ARCHIVED') patch.archivedAt = new Date();
    }

    const [updated] = await db.update(seasons).set(patch).where(eq(seasons.id, req.params.id)).returning();
    res.json({ season: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo actualizar la temporada.' });
  }
}

router.patch('/seasons/:id', requireRole(['SUPERADMIN', 'ADMIN']), handleSeasonUpdate);
router.put('/seasons/:id', requireRole(['SUPERADMIN', 'ADMIN']), handleSeasonUpdate);

router.post('/seasons/:id/duplicate', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const [orig] = await db.select().from(seasons).where(eq(seasons.id, req.params.id)).limit(1);
    if (!orig) return res.status(404).json({ error: 'Temporada no encontrada.' });

    const durationMs = Math.max(7 * 86400000, new Date(orig.endsAt).getTime() - new Date(orig.startsAt).getTime());
    const startsAt = new Date(Date.now() + 86400000);
    const endsAt = new Date(startsAt.getTime() + durationMs);
    const slug = `${orig.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-copy-${Date.now().toString(36)}`;

    const [cloned] = await db
      .insert(seasons)
      .values({
        slug,
        name: `${orig.name} (Edición nueva)`.slice(0, 100),
        description: orig.description,
        themeKey: orig.themeKey,
        coverImageUrl: orig.coverImageUrl,
        bannerUrl: orig.bannerUrl,
        iconKey: orig.iconKey,
        colorAccent: orig.colorAccent,
        startsAt,
        endsAt,
        status: 'DRAFT',
        collectiveGoalTarget: orig.collectiveGoalTarget,
        linkedQuizIdsJson: orig.linkedQuizIdsJson,
        autoActivate: orig.autoActivate,
        autoFinalize: orig.autoFinalize,
      })
      .returning();

    const origRewards = await db.select().from(seasonRewards).where(eq(seasonRewards.seasonId, orig.id));
    for (const rw of origRewards) {
      await db.insert(seasonRewards).values({
        seasonId: cloned.id,
        tierLevel: rw.tierLevel,
        requiredPoints: rw.requiredPoints,
        title: rw.title,
        description: rw.description,
        rewardType: rw.rewardType,
        rewardSlug: `${rw.rewardSlug}-${Date.now().toString(36)}`,
        coinAmount: rw.coinAmount,
        xpAmount: rw.xpAmount,
        previewData: rw.previewData,
      });
    }

    res.status(201).json({ season: cloned });
  } catch {
    res.status(400).json({ error: 'No se pudo duplicar la temporada.' });
  }
});

router.post('/seasons/:id/archive', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const [updated] = await db
      .update(seasons)
      .set({ status: 'ARCHIVED', archivedAt: new Date(), updatedAt: new Date() })
      .where(eq(seasons.id, req.params.id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Temporada no encontrada.' });
    res.json({ season: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo archivar la temporada.' });
  }
});

router.get('/seasons/:id/rewards', async (req: AuthRequest, res) => {
  try {
    const rewards = await db
      .select()
      .from(seasonRewards)
      .where(eq(seasonRewards.seasonId, req.params.id))
      .orderBy(seasonRewards.tierLevel);
    res.json({ rewards });
  } catch {
    res.status(500).json({ error: 'No se pudieron cargar las recompensas.' });
  }
});

router.post('/seasons/:id/rewards', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const [existing] = await db.select().from(seasons).where(eq(seasons.id, req.params.id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Temporada no encontrada.' });
    if (existing.status === 'ENDED') {
      return res.status(400).json({ error: 'Las temporadas finalizadas son inmutables.' });
    }
    const [rw] = await db
      .insert(seasonRewards)
      .values({
        seasonId: existing.id,
        tierLevel: Math.max(1, Number(req.body.tierLevel || 1)),
        requiredPoints: Math.max(50, Number(req.body.requiredPoints || 150)),
        title: sanitizeText(req.body.title || 'Recompensa de Temporada', 80) || 'Recompensa de Temporada',
        description: sanitizeText(req.body.description || '', 200),
        rewardType: String(req.body.rewardType || 'BADGE').toUpperCase(),
        rewardSlug: sanitizeText(req.body.rewardSlug || `rw-${Date.now().toString(36)}`, 60),
        coinAmount: Math.max(0, Number(req.body.coinAmount || 25)),
        xpAmount: Math.max(0, Number(req.body.xpAmount || 40)),
      })
      .returning();
    res.status(201).json({ reward: rw });
  } catch {
    res.status(400).json({ error: 'No se pudo añadir la recompensa.' });
  }
});

router.delete(
  '/seasons/:id/rewards/:rewardId',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const [claim] = await db
        .select({ id: seasonRewardClaims.id })
        .from(seasonRewardClaims)
        .where(eq(seasonRewardClaims.rewardId, req.params.rewardId))
        .limit(1);
      if (claim) {
        return res.status(400).json({ error: 'No puedes eliminar una recompensa ya reclamada por estudiantes.' });
      }
      await db
        .delete(seasonRewards)
        .where(and(eq(seasonRewards.id, req.params.rewardId), eq(seasonRewards.seasonId, req.params.id)));
      res.json({ deletedId: req.params.rewardId });
    } catch {
      res.status(400).json({ error: 'No se pudo eliminar la recompensa.' });
    }
  }
);

router.post('/seasons/:id/finalize', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const result = await finalizeSeasonById(req.params.id, req.profile!.id);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Error al finalizar temporada.' });
  }
});

// ==================== SEASON PROPOSALS ADMIN ====================

router.get('/season-proposals', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        proposal: seasonProposals,
        authorName: profiles.displayName,
        authorLevel: profiles.level,
        authorUsername: profiles.username,
      })
      .from(seasonProposals)
      .innerJoin(profiles, eq(seasonProposals.authorId, profiles.id))
      .orderBy(desc(seasonProposals.createdAt))
      .limit(100);

    const statusFilter = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : '';
    const filtered =
      statusFilter && statusFilter !== 'ALL' ? rows.filter((r) => r.proposal.status === statusFilter) : rows;

    res.json({
      proposals: filtered.map((r) => ({
        ...r.proposal,
        authorName: r.authorName || 'Estudiante',
        authorLevel: r.authorLevel || 1,
        authorUsername: r.authorUsername || '',
      })),
    });
  } catch {
    res.status(500).json({ error: 'No se pudieron cargar las propuestas.' });
  }
});

router.patch('/season-proposals/:id', async (req: AuthRequest, res) => {
  try {
    const [existing] = await db
      .select()
      .from(seasonProposals)
      .where(eq(seasonProposals.id, req.params.id))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Propuesta no encontrada.' });

    const allowedStatuses = new Set([
      'PENDING',
      'IN_REVIEW',
      'NEEDS_CHANGES',
      'APPROVED',
      'REJECTED',
      'ARCHIVED',
    ]);
    const nextStatus =
      req.body.status && allowedStatuses.has(String(req.body.status).toUpperCase())
        ? String(req.body.status).toUpperCase()
        : existing.status;

    const publicComment = sanitizeText(req.body.adminPublicComment ?? existing.adminPublicComment, 600);
    const rejectionReason = sanitizeText(req.body.rejectionReason ?? existing.rejectionReason, 500);
    const internalNotes = sanitizeText(req.body.adminInternalNotes ?? existing.adminInternalNotes, 800);

    const [updated] = await db
      .update(seasonProposals)
      .set({
        status: nextStatus,
        adminPublicComment: publicComment,
        rejectionReason,
        adminInternalNotes: internalNotes,
        reviewedBy: req.profile!.id,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(seasonProposals.id, existing.id))
      .returning();

    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: `SEASON_PROPOSAL_${nextStatus}`,
      targetType: 'SEASON_PROPOSAL',
      targetId: existing.id,
      metadata: { nextStatus, publicComment },
      req,
    });

    if (nextStatus !== existing.status && ['NEEDS_CHANGES', 'APPROVED', 'REJECTED'].includes(nextStatus)) {
      const title =
        nextStatus === 'APPROVED'
          ? '¡Tu propuesta de temporada fue aprobada!'
          : nextStatus === 'NEEDS_CHANGES'
          ? 'Tu propuesta de temporada requiere ajustes'
          : 'Actualización sobre tu propuesta de temporada';
      const body =
        nextStatus === 'APPROVED'
          ? `"${existing.title}" ha sido aprobada por el equipo. ${publicComment}`
          : nextStatus === 'NEEDS_CHANGES'
          ? `"${existing.title}": ${publicComment || rejectionReason || 'Revisa los comentarios y vuelve a enviarla.'}`
          : `"${existing.title}": ${rejectionReason || publicComment || 'No seleccionada en esta edición.'}`;

      await db.insert(notifications).values({
        userId: existing.authorId,
        type: 'SYSTEM',
        title,
        body: body.slice(0, 280),
        linkPath: '/temporadas',
      });
      broadcastToUser(existing.authorId, { type: 'notification:new', payload: { refresh: true } });
    }

    res.json({ proposal: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo actualizar la propuesta.' });
  }
});

router.post(
  '/season-proposals/:id/convert',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      await ensureStructuralCatalogs();

      const [proposal] = await db
        .select()
        .from(seasonProposals)
        .where(eq(seasonProposals.id, req.params.id))
        .limit(1);
      if (!proposal) return res.status(404).json({ error: 'Propuesta no encontrada.' });
      if (proposal.status === 'CONVERTED' && proposal.convertedSeasonId) {
        return res.status(400).json({ error: 'Esta propuesta ya fue convertida en temporada.' });
      }

      const name = sanitizeText(req.body.name || proposal.title, 100) || proposal.title;
      const description =
        sanitizeText(req.body.description || proposal.description || proposal.generalIdea, 800) || proposal.title;
      const startsAt = req.body.startsAt ? new Date(req.body.startsAt) : new Date(Date.now() + 86400000);
      const endsAt = req.body.endsAt ? new Date(req.body.endsAt) : new Date(startsAt.getTime() + 45 * 86400000);
      if (endsAt <= startsAt) {
        return res.status(400).json({ error: 'La fecha de cierre debe ser posterior a la de inicio.' });
      }

      const status = req.body.activateNow ? 'ACTIVE' : req.body.status === 'DRAFT' ? 'DRAFT' : 'UPCOMING';
      const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36)}-${Date.now().toString(36)}`;

      const outcome = await db.transaction(async (tx) => {
        const [createdSeason] = await tx
          .insert(seasons)
          .values({
            slug,
            name,
            description,
            themeKey: sanitizeText(req.body.themeKey || proposal.themeKey || 'aurora', 40) || 'aurora',
            bannerUrl: sanitizeSafeHttpOrAppUrl(req.body.bannerUrl || proposal.referenceImageUrl, 500),
            iconKey: sanitizeText(req.body.iconKey || 'Crown', 40) || 'Crown',
            colorAccent: String(req.body.colorAccent || '#7C3AED').slice(0, 20),
            startsAt,
            endsAt,
            status,
            collectiveGoalTarget: Math.max(0, Number(req.body.collectiveGoalTarget || 15000)),
            linkedQuizIdsJson: Array.isArray(req.body.linkedQuizIds) ? req.body.linkedQuizIds.slice(0, 20) : [],
            autoActivate: req.body.autoActivate !== undefined ? Boolean(req.body.autoActivate) : true,
            autoFinalize: req.body.autoFinalize !== undefined ? Boolean(req.body.autoFinalize) : true,
            proposalId: proposal.id,
          })
          .returning();

        // Create default or suggested rewards if provided on the proposal
        const suggestedRewards = Array.isArray(proposal.suggestedRewardsJson) ? proposal.suggestedRewardsJson : [];
        if (suggestedRewards.length > 0) {
          for (let i = 0; i < Math.min(5, suggestedRewards.length); i++) {
            const sr = suggestedRewards[i];
            const tier = sr.tierLevel || i + 1;
            await tx.insert(seasonRewards).values({
              seasonId: createdSeason.id,
              tierLevel: tier,
              requiredPoints: tier * 250,
              title: sanitizeText(sr.title, 80) || `Recompensa Nivel ${tier}`,
              description: `Inspirada en la propuesta de la comunidad "${proposal.title}".`,
              rewardType: ['BADGE', 'FRAME', 'TITLE', 'AVATAR', 'CARD_BG', 'ACCESSORY'].includes(
                String(sr.rewardType || 'BADGE').toUpperCase()
              )
                ? String(sr.rewardType || 'BADGE').toUpperCase()
                : 'BADGE',
              rewardSlug: `prop-${createdSeason.slug}-t${tier}`,
              coinAmount: 30 + tier * 15,
              xpAmount: 50 + tier * 25,
            });
          }
        }

        const [updatedProposal] = await tx
          .update(seasonProposals)
          .set({
            status: 'CONVERTED',
            convertedSeasonId: createdSeason.id,
            reviewedBy: req.profile!.id,
            reviewedAt: new Date(),
            adminPublicComment:
              sanitizeText(req.body.adminPublicComment || '', 600) ||
              `¡Convertida en temporada oficial "${createdSeason.name}"!`,
            updatedAt: new Date(),
          })
          .where(eq(seasonProposals.id, proposal.id))
          .returning();

        // Award author +150 XP & +60 Study Coins (idempotent) + achievement 'season-architect'
        const xpSrc = `season-proposal-conv:${proposal.id}`;
        let xpAwarded = 0;
        const xpIns = await tx
          .insert(xpTransactions)
          .values({
            userId: proposal.authorId,
            amount: 150,
            sourceType: 'ACHIEVEMENT',
            sourceId: xpSrc,
            description: `Propuesta convertida en temporada oficial: ${createdSeason.name}`,
          })
          .onConflictDoNothing({
            target: [xpTransactions.userId, xpTransactions.sourceType, xpTransactions.sourceId],
          })
          .returning();

        if (xpIns.length > 0) {
          xpAwarded = 150;
          const [pr] = await tx.select().from(profiles).where(eq(profiles.id, proposal.authorId)).limit(1);
          if (pr) {
            const nextXp = pr.xp + 150;
            const lvl = calculateLevelInfo(nextXp);
            await tx
              .update(profiles)
              .set({ xp: nextXp, level: lvl.level, rankTitle: lvl.rankTitle, updatedAt: new Date() })
              .where(eq(profiles.id, proposal.authorId));
          }
        }

        const coinsAwarded = await awardCoinsIdempotent(
          tx,
          proposal.authorId,
          60,
          'ACHIEVEMENT',
          xpSrc,
          `Propuesta de temporada convertida: ${createdSeason.name}`
        );

        const [archAch] = await tx
          .select()
          .from(achievements)
          .where(eq(achievements.slug, 'season-architect'))
          .limit(1);
        if (archAch) {
          await tx
            .insert(userAchievements)
            .values({ userId: proposal.authorId, achievementId: archAch.id })
            .onConflictDoNothing({ target: [userAchievements.userId, userAchievements.achievementId] });
        }

        await tx.insert(notifications).values({
          userId: proposal.authorId,
          type: 'ACHIEVEMENT',
          title: '¡Tu propuesta es ahora una Temporada Oficial!',
          body: `"${createdSeason.name}" ha sido creada a partir de tu propuesta (+${xpAwarded} XP, +${coinsAwarded} Coins y logro Arquitecto de Temporada).`,
          linkPath: '/temporadas',
        });

        return { season: createdSeason, proposal: updatedProposal, xpAwarded, coinsAwarded };
      });

      broadcastToUser(proposal.authorId, { type: 'gamification:updated', payload: outcome });
      broadcastToUser(proposal.authorId, { type: 'notification:new', payload: { refresh: true } });

      res.status(201).json(outcome);
    } catch (error) {
      console.error('Convert proposal error:', error);
      res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo convertir la propuesta.' });
    }
  }
);

// ==================== DYNAMIC MISSIONS ADMIN ====================

router.post('/missions', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const title = sanitizeText(req.body.title, 100);
    if (!title) return res.status(400).json({ error: 'Título obligatorio.' });
    const slug = `custom-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${Date.now().toString(36)}`;
    const [created] = await db
      .insert(missions)
      .values({
        slug,
        title,
        description: sanitizeText(req.body.description || '', 240),
        frequency: String(req.body.frequency || 'WEEKLY').toUpperCase(),
        actionType: String(req.body.actionType || 'PLAY_QUIZ_ARENA').toUpperCase(),
        targetCount: Math.max(1, Number(req.body.targetCount || 1)),
        xpReward: Math.max(10, Number(req.body.xpReward || 50)),
        coinReward: Math.max(0, Number(req.body.coinReward || 15)),
        seasonPointsReward: Math.max(0, Number(req.body.seasonPointsReward || 0)),
        category: String(req.body.category || 'GENERAL').toUpperCase(),
        seasonId: req.body.seasonId || null,
        startsAt: req.body.startsAt ? new Date(req.body.startsAt) : null,
        endsAt: req.body.endsAt ? new Date(req.body.endsAt) : null,
        isTemplate: Boolean(req.body.isTemplate),
        isActive: req.body.isActive !== undefined ? Boolean(req.body.isActive) : true,
      })
      .returning();
    res.status(201).json({ mission: created });
  } catch {
    res.status(400).json({ error: 'No se pudo crear la misión.' });
  }
});

async function handleMissionUpdate(req: AuthRequest, res: import('express').Response) {
  try {
    const patch: Record<string, unknown> = {};
    if (req.body.title !== undefined) patch.title = sanitizeText(req.body.title, 100);
    if (req.body.description !== undefined) patch.description = sanitizeText(req.body.description, 240);
    if (req.body.frequency !== undefined) patch.frequency = String(req.body.frequency).toUpperCase();
    if (req.body.actionType !== undefined) patch.actionType = String(req.body.actionType).toUpperCase();
    if (req.body.category !== undefined) patch.category = String(req.body.category).toUpperCase();
    if (req.body.targetCount !== undefined) patch.targetCount = Math.max(1, Number(req.body.targetCount));
    if (typeof req.body.isActive === 'boolean') patch.isActive = req.body.isActive;
    if (req.body.xpReward !== undefined) patch.xpReward = Math.max(10, Number(req.body.xpReward));
    if (req.body.coinReward !== undefined) patch.coinReward = Math.max(0, Number(req.body.coinReward));
    if (req.body.seasonPointsReward !== undefined) {
      patch.seasonPointsReward = Math.max(0, Number(req.body.seasonPointsReward));
    }
    if (req.body.seasonId !== undefined) patch.seasonId = req.body.seasonId || null;
    if (req.body.startsAt !== undefined) patch.startsAt = req.body.startsAt ? new Date(req.body.startsAt) : null;
    if (req.body.endsAt !== undefined) patch.endsAt = req.body.endsAt ? new Date(req.body.endsAt) : null;

    const [updated] = await db.update(missions).set(patch).where(eq(missions.id, req.params.id)).returning();
    if (!updated) return res.status(404).json({ error: 'Misión no encontrada.' });
    res.json({ mission: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo actualizar la misión.' });
  }
}

router.patch('/missions/:id', requireRole(['SUPERADMIN', 'ADMIN']), handleMissionUpdate);
router.put('/missions/:id', requireRole(['SUPERADMIN', 'ADMIN']), handleMissionUpdate);

router.delete('/missions/:id', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const [used] = await db
      .select({ id: userMissions.id })
      .from(userMissions)
      .where(eq(userMissions.missionId, req.params.id))
      .limit(1);
    if (used) {
      const [deactivated] = await db
        .update(missions)
        .set({ isActive: false })
        .where(eq(missions.id, req.params.id))
        .returning();
      return res.json({ deactivated: true, mission: deactivated });
    }
    await db.delete(missions).where(eq(missions.id, req.params.id));
    res.json({ deletedId: req.params.id });
  } catch {
    res.status(400).json({ error: 'No se pudo eliminar la misión.' });
  }
});

// ==================== PORTFOLIO MODERATION ====================

router.patch('/portfolios/:id/restriction', async (req: AuthRequest, res) => {
  try {
    const restricted = Boolean(req.body.restricted);
    const [updated] = await db
      .update(portfolios)
      .set({
        publicRestrictions: restricted,
        ...(restricted ? { visibility: 'PRIVATE' } : {}),
        updatedAt: new Date(),
      })
      .where(eq(portfolios.id, req.params.id))
      .returning();
    res.json({ portfolio: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo actualizar la restricción.' });
  }
});

router.patch('/portfolio-reports/:id', async (req: AuthRequest, res) => {
  try {
    const status = ['RESOLVED', 'DISMISSED', 'IN_REVIEW'].includes(req.body.status) ? req.body.status : 'RESOLVED';
    const [updated] = await db
      .update(portfolioReports)
      .set({
        status,
        resolvedBy: req.profile!.id,
        resolutionNote: sanitizeText(req.body.resolutionNote || '', 300),
        updatedAt: new Date(),
      })
      .where(eq(portfolioReports.id, req.params.id))
      .returning();
    res.json({ report: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo resolver el reporte.' });
  }
});

// ==================== RESOURCE EXCHANGE MODERATION ====================

router.post('/resource-exchange/categories', async (req: AuthRequest, res) => {
  try {
    const name = sanitizeText(req.body.name, 60);
    if (!name) return res.status(400).json({ error: 'Nombre obligatorio.' });
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${Date.now().toString(36)}`;
    const [created] = await db
      .insert(exchangeCategories)
      .values({
        slug,
        name,
        description: sanitizeText(req.body.description || '', 160),
        icon: sanitizeText(req.body.icon || 'FolderOpen', 40) || 'FolderOpen',
        color: String(req.body.color || '#2563EB').slice(0, 20),
        sortOrder: Number(req.body.sortOrder || 50),
        isActive: req.body.isActive !== undefined ? Boolean(req.body.isActive) : true,
      })
      .returning();
    res.status(201).json({ category: created });
  } catch {
    res.status(400).json({ error: 'No se pudo crear la categoría.' });
  }
});

router.patch('/resource-exchange/categories/:id', async (req: AuthRequest, res) => {
  try {
    const patch: Record<string, unknown> = {};
    if (req.body.name !== undefined) patch.name = sanitizeText(req.body.name, 60);
    if (req.body.description !== undefined) patch.description = sanitizeText(req.body.description, 160);
    if (req.body.color !== undefined) patch.color = String(req.body.color).slice(0, 20);
    if (typeof req.body.isActive === 'boolean') patch.isActive = req.body.isActive;
    const [updated] = await db
      .update(exchangeCategories)
      .set(patch)
      .where(eq(exchangeCategories.id, req.params.id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Categoría no encontrada.' });
    res.json({ category: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo actualizar la categoría.' });
  }
});

router.patch('/resource-exchange/resources/:id/flags', async (req: AuthRequest, res) => {
  try {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof req.body.isFeatured === 'boolean') patch.isFeatured = req.body.isFeatured;
    if (typeof req.body.isOfficial === 'boolean') patch.isOfficial = req.body.isOfficial;
    const [updated] = await db
      .update(exchangeResources)
      .set(patch)
      .where(eq(exchangeResources.id, req.params.id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Recurso no encontrado.' });
    await db.insert(exchangeModerationLogs).values({
      resourceId: updated.id,
      moderatorId: req.profile!.id,
      action: 'FLAGS_UPDATED',
      reason: `Featured=${updated.isFeatured}, Official=${updated.isOfficial}`,
    });
    res.json({ resource: updated });
  } catch {
    res.status(400).json({ error: 'No se pudieron actualizar los distintivos.' });
  }
});

router.patch('/resource-exchange/resources/:id/status', async (req: AuthRequest, res) => {
  try {
    const status = ['PUBLISHED', 'UNDER_REVIEW', 'REJECTED', 'REMOVED'].includes(req.body.status)
      ? req.body.status
      : 'REMOVED';
    const reason = sanitizeText(req.body.reason || '', 300);
    const [updated] = await db
      .update(exchangeResources)
      .set({ status, updatedAt: new Date() })
      .where(eq(exchangeResources.id, req.params.id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Recurso no encontrado.' });
    await db.insert(exchangeModerationLogs).values({
      resourceId: updated.id,
      moderatorId: req.profile!.id,
      action: `STATUS_${status}`,
      reason,
    });
    res.json({ resource: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo moderar el recurso.' });
  }
});

router.patch('/resource-exchange/reports/:id', async (req: AuthRequest, res) => {
  try {
    const status = ['RESOLVED', 'DISMISSED', 'IN_REVIEW'].includes(req.body.status) ? req.body.status : 'RESOLVED';
    const [updated] = await db
      .update(exchangeReports)
      .set({
        status,
        resolvedBy: req.profile!.id,
        resolutionNote: sanitizeText(req.body.resolutionNote || '', 300),
        updatedAt: new Date(),
      })
      .where(eq(exchangeReports.id, req.params.id))
      .returning();
    res.json({ report: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo resolver el reporte.' });
  }
});

export default router;
