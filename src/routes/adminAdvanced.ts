import { Router } from 'express';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  exchangeCategories,
  exchangeModerationLogs,
  exchangeReports,
  exchangeResources,
  missions,
  portfolioReports,
  portfolios,
  profiles,
  qaEvents,
  qaMatchHistory,
  qaQuizzes,
  qaReports,
  qaRooms,
  seasonRewards,
  seasons,
  seasonStandings,
  userMissions,
} from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { ensureAdvancedCatalogsSeeded } from '../services/advancedSeed.ts';
import { recordAdminAudit } from '../services/audit.ts';
import { finalizeSeasonById } from '../services/gamification.ts';

const router = Router();
router.use(requireAuth, requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']));

router.get('/overview', async (_req: AuthRequest, res) => {
  try {
    await ensureAdvancedCatalogsSeeded();

    const [
      activeRooms,
      recentMatches,
      allQuizzes,
      eventsList,
      qaReportsList,
      allSeasons,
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
      db
        .select()
        .from(qaMatchHistory)
        .orderBy(desc(qaMatchHistory.createdAt))
        .limit(30),
      db
        .select({
          quiz: qaQuizzes,
          creatorName: profiles.displayName,
        })
        .from(qaQuizzes)
        .innerJoin(profiles, eq(qaQuizzes.creatorId, profiles.id))
        .orderBy(desc(qaQuizzes.createdAt))
        .limit(60),
      db.select().from(qaEvents),
      db.select().from(qaReports).orderBy(desc(qaReports.createdAt)).limit(40),
      db.select().from(seasons).orderBy(desc(seasons.startsAt)).limit(20),
      db.select().from(missions).orderBy(desc(missions.createdAt)).limit(60),
      db.select({ missionId: userMissions.missionId, cnt: sql<number>`count(*)` }).from(userMissions).groupBy(userMissions.missionId),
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
        .limit(40),
      db
        .select({
          resource: exchangeResources,
          authorName: profiles.displayName,
        })
        .from(exchangeResources)
        .innerJoin(profiles, eq(exchangeResources.authorId, profiles.id))
        .orderBy(desc(exchangeResources.createdAt))
        .limit(60),
      db.select().from(exchangeCategories).orderBy(exchangeCategories.sortOrder),
      db.select().from(exchangeReports).orderBy(desc(exchangeReports.createdAt)).limit(40),
      db.select().from(exchangeModerationLogs).orderBy(desc(exchangeModerationLogs.createdAt)).limit(30),
    ]);

    const missionCountMap = new Map(missionCompletions.map((m) => [m.missionId, Number(m.cnt || 0)]));
    const standingCounts = await db
      .select({ seasonId: seasonStandings.seasonId, cnt: sql<number>`count(*)` })
      .from(seasonStandings)
      .groupBy(seasonStandings.seasonId);
    const sCountMap = new Map(standingCounts.map((s) => [s.seasonId, Number(s.cnt || 0)]));

    res.json({
      quizArena: {
        activeRooms: activeRooms.map((r) => ({ ...r.room, quizTitle: r.quizTitle, hostName: r.hostName })),
        recentMatchesCount: recentMatches.length,
        quizzes: allQuizzes.map((q) => ({ ...q.quiz, creatorName: q.creatorName })),
        events: eventsList.map((e) => ({ ...e, multiplier: Number(e.multiplier) })),
        reports: qaReportsList,
      },
      seasons: allSeasons.map((s) => ({
        ...s,
        participantCount: sCountMap.get(s.id) || 0,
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

// Quiz Arena Admin
router.patch('/quiz-arena/quizzes/:id', async (req: AuthRequest, res) => {
  try {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof req.body.isOfficial === 'boolean') patch.isOfficial = req.body.isOfficial;
    if (['DRAFT', 'PUBLISHED', 'UNDER_REVIEW', 'REMOVED'].includes(req.body.status)) {
      patch.status = req.body.status;
    }
    const [updated] = await db.update(qaQuizzes).set(patch).where(eq(qaQuizzes.id, req.params.id)).returning();
    if (!updated) return res.status(404).json({ error: 'Quiz no encontrado.' });
    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'QA_QUIZ_UPDATED',
      targetType: 'QA_QUIZ',
      targetId: updated.id,
      metadata: patch,
      req,
    });
    res.json({ quiz: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo actualizar el quiz.' });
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
        resolutionNote: String(req.body.resolutionNote || '').slice(0, 300),
        updatedAt: new Date(),
      })
      .where(eq(qaReports.id, req.params.id))
      .returning();
    res.json({ report: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo resolver el reporte.' });
  }
});

// Seasons Admin (create, pause/resume, finalize, add reward before start)
router.post('/seasons', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Nombre obligatorio.' });
    const startsAt = req.body.startsAt ? new Date(req.body.startsAt) : new Date();
    const endsAt = req.body.endsAt ? new Date(req.body.endsAt) : new Date(Date.now() + 45 * 86400000);
    const status = req.body.activateNow ? 'ACTIVE' : 'UPCOMING';
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${Date.now().toString(36)}`;
    const [created] = await db
      .insert(seasons)
      .values({
        slug,
        name,
        description: String(req.body.description || '').slice(0, 500),
        themeKey: String(req.body.themeKey || 'cobalt-aurora'),
        startsAt,
        endsAt,
        status,
      })
      .returning();
    res.status(201).json({ season: created });
  } catch {
    res.status(400).json({ error: 'No se pudo crear la temporada.' });
  }
});

router.patch('/seasons/:id', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const [existing] = await db.select().from(seasons).where(eq(seasons.id, req.params.id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Temporada no encontrada.' });
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof req.body.isPaused === 'boolean') patch.isPaused = req.body.isPaused;
    if (req.body.status === 'ACTIVE' && existing.status === 'UPCOMING') patch.status = 'ACTIVE';
    if (req.body.name && existing.status === 'UPCOMING') patch.name = String(req.body.name).slice(0, 100);
    const [updated] = await db.update(seasons).set(patch).where(eq(seasons.id, req.params.id)).returning();
    res.json({ season: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo actualizar la temporada.' });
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
        title: String(req.body.title || 'Recompensa de Temporada').slice(0, 80),
        description: String(req.body.description || '').slice(0, 200),
        rewardType: String(req.body.rewardType || 'BADGE'),
        rewardSlug: String(req.body.rewardSlug || `rw-${Date.now().toString(36)}`),
        coinAmount: Math.max(0, Number(req.body.coinAmount || 25)),
        xpAmount: Math.max(0, Number(req.body.xpAmount || 40)),
      })
      .returning();
    res.status(201).json({ reward: rw });
  } catch {
    res.status(400).json({ error: 'No se pudo añadir la recompensa.' });
  }
});

router.post('/seasons/:id/finalize', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const result = await finalizeSeasonById(req.params.id, req.profile!.id);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Error al finalizar temporada.' });
  }
});

// Dynamic Missions Admin
router.post('/missions', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const title = String(req.body.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Título obligatorio.' });
    const slug = `custom-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${Date.now().toString(36)}`;
    const [created] = await db
      .insert(missions)
      .values({
        slug,
        title: title.slice(0, 100),
        description: String(req.body.description || '').slice(0, 240),
        frequency: String(req.body.frequency || 'WEEKLY').toUpperCase(),
        actionType: String(req.body.actionType || 'PLAY_QUIZ_ARENA').toUpperCase(),
        targetCount: Math.max(1, Number(req.body.targetCount || 1)),
        xpReward: Math.max(10, Number(req.body.xpReward || 50)),
        coinReward: Math.max(0, Number(req.body.coinReward || 15)),
        category: String(req.body.category || 'GENERAL').toUpperCase(),
        seasonId: req.body.seasonId || null,
        isTemplate: Boolean(req.body.isTemplate),
        isActive: req.body.isActive !== undefined ? Boolean(req.body.isActive) : true,
      })
      .returning();
    res.status(201).json({ mission: created });
  } catch {
    res.status(400).json({ error: 'No se pudo crear la misión.' });
  }
});

router.patch('/missions/:id', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const patch: Record<string, unknown> = {};
    if (typeof req.body.isActive === 'boolean') patch.isActive = req.body.isActive;
    if (req.body.xpReward !== undefined) patch.xpReward = Math.max(10, Number(req.body.xpReward));
    if (req.body.coinReward !== undefined) patch.coinReward = Math.max(0, Number(req.body.coinReward));
    const [updated] = await db.update(missions).set(patch).where(eq(missions.id, req.params.id)).returning();
    res.json({ mission: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo actualizar la misión.' });
  }
});

// Portfolio Moderation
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
        resolutionNote: String(req.body.resolutionNote || '').slice(0, 300),
        updatedAt: new Date(),
      })
      .where(eq(portfolioReports.id, req.params.id))
      .returning();
    res.json({ report: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo resolver el reporte.' });
  }
});

// Resource Exchange Moderation
router.patch('/resource-exchange/resources/:id/status', async (req: AuthRequest, res) => {
  try {
    const status = ['PUBLISHED', 'UNDER_REVIEW', 'REJECTED', 'REMOVED'].includes(req.body.status)
      ? req.body.status
      : 'REMOVED';
    const reason = String(req.body.reason || '').slice(0, 300);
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
        resolutionNote: String(req.body.resolutionNote || '').slice(0, 300),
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
