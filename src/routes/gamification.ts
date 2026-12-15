import { Router } from 'express';
import { and, asc, desc, eq, gte, inArray, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  achievements,
  challengeParticipants,
  challenges,
  classMembers,
  classes,
  coinTransactions,
  friendships,
  gamePlayerLoadouts,
  missions,
  notifications,
  profiles,
  seasons,
  seasonStandings,
  storeItems,
  userAchievements,
  userActivityDays,
  userBlocks,
  userInventory,
  userMissions,
  xpTransactions,
} from '../db/schema.ts';
import { isAdminRole, requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import {
  awardXpAndEvaluate,
  calculateLevelInfo,
  ensureStructuralCatalogs,
  getPeriodKeys,
  recomputeChallengeById,
} from '../services/gamification.ts';
import { broadcastToUser, broadcastToUsers } from '../services/realtime.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

router.get('/overview', async (req: AuthRequest, res) => {
  try {
    await ensureStructuralCatalogs();
    const userId = req.profile!.id;
    const now = new Date();
    const periodKeys = getPeriodKeys(now);
    const fortyTwoDaysAgo = new Date(now.getTime() - 42 * 86400000);
    const startKey = getPeriodKeys(fortyTwoDaysAgo).DAILY;

    const [
      allAchievements,
      myAchievements,
      activeMissions,
      myMissions,
      xpHistory,
      activityCalendar,
      coinHistory,
    ] = await Promise.all([
      db.select().from(achievements),
      db.select().from(userAchievements).where(eq(userAchievements.userId, userId)),
      db.select().from(missions).where(eq(missions.isActive, true)),
      db.select().from(userMissions).where(eq(userMissions.userId, userId)),
      db
        .select()
        .from(xpTransactions)
        .where(eq(xpTransactions.userId, userId))
        .orderBy(desc(xpTransactions.createdAt))
        .limit(30),
      db
        .select()
        .from(userActivityDays)
        .where(and(eq(userActivityDays.userId, userId), gte(userActivityDays.activityDate, startKey)))
        .orderBy(asc(userActivityDays.activityDate)),
      db
        .select()
        .from(coinTransactions)
        .where(eq(coinTransactions.userId, userId))
        .orderBy(desc(coinTransactions.createdAt))
        .limit(30),
    ]);

    const unlockedMap = new Map(myAchievements.map((ua) => [ua.achievementId, ua.unlockedAt]));
    const umMap = new Map(myMissions.map((um) => [`${um.missionId}:${um.periodKey}`, um]));

    res.json({
      levelInfo: calculateLevelInfo(req.profile!.xp),
      xp: req.profile!.xp,
      streakDays: req.profile!.streakDays,
      bestStreakDays: req.profile!.bestStreakDays,
      lastActivityDate: req.profile!.lastActivityDate,
      studyCoins: req.profile!.studyCoins,
      equipped: {
        frame: req.profile!.equippedFrameId,
        badge: req.profile!.equippedBadgeId,
        theme: req.profile!.equippedThemeId,
        decoration: req.profile!.equippedDecorationId,
      },
      achievements: allAchievements.map((a) => ({
        ...a,
        unlocked: unlockedMap.has(a.id),
        unlockedAt: unlockedMap.get(a.id) || null,
      })),
      missions: activeMissions.map((m) => {
        const pKey = periodKeys[m.frequency as keyof typeof periodKeys] || 'SPECIAL';
        const um = umMap.get(`${m.id}:${pKey}`);
        return {
          ...m,
          progress: um?.progress || 0,
          completedAt: um?.completedAt || null,
        };
      }),
      xpHistory,
      activityCalendar,
      coinHistory,
    });
  } catch (error) {
    console.error('GET /gamification/overview error:', error);
    res.status(500).json({ error: 'No se pudo cargar tu progreso.' });
  }
});

// Verified Focus Session completion reward (rate-limited to avoid spam)
router.post('/focus-complete', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const minutes = Math.min(120, Math.max(10, Number(req.body.minutes || 25)));
    const now = new Date();
    const slotKey = `${now.getUTCFullYear()}-${now.getUTCMonth()}-${now.getUTCDate()}-${now.getUTCHours()}-${Math.floor(now.getUTCMinutes() / 10)}`;

    const reward = await awardXpAndEvaluate(userId, {
      amount: Math.min(40, Math.round(minutes * 0.8)),
      sourceType: 'FOCUS',
      sourceId: `focus:${slotKey}`,
      description: `Sesión de concentración (${minutes} min)`,
      activityMetrics: { studyMinutes: minutes },
    });

    res.json({ reward });
  } catch (error) {
    console.error('POST /gamification/focus-complete error:', error);
    res.status(500).json({ error: 'No se pudo registrar la sesión de estudio.' });
  }
});

// Global & Class Rankings (strictly real users, zero private fields)
router.get('/rankings', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const scope = String(req.query.scope || 'global');
    const metric = String(req.query.metric || 'xp');
    const classId = req.query.classId ? String(req.query.classId) : null;

    let filterUserIds: string[] | null = null;

    if (scope === 'class' && classId) {
      const [memberCheck] = await db
        .select()
        .from(classMembers)
        .where(and(eq(classMembers.classId, classId), eq(classMembers.userId, userId)))
        .limit(1);

      if (!memberCheck && !isAdminRole(req.profile!.role)) {
        return res.status(403).json({ error: 'No perteneces a esta clase.' });
      }

      const members = await db
        .select({ userId: classMembers.userId })
        .from(classMembers)
        .where(eq(classMembers.classId, classId));
      filterUserIds = members.map((m) => m.userId);
    }

    const baseWhere = and(
      eq(profiles.onboardingCompleted, true),
      eq(profiles.status, 'ACTIVE'),
      filterUserIds && filterUserIds.length > 0 ? inArray(profiles.id, filterUserIds) : undefined
    );

    if (filterUserIds && filterUserIds.length === 0) {
      return res.json({ rankings: [], myClasses: [] });
    }

    const userRows = await db
      .select({
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        course: profiles.course,
        educationLevel: profiles.educationLevel,
        xp: profiles.xp,
        level: profiles.level,
        rankTitle: profiles.rankTitle,
        streakDays: profiles.streakDays,
        equippedFrameId: profiles.equippedFrameId,
        equippedBadgeId: profiles.equippedBadgeId,
      })
      .from(profiles)
      .where(baseWhere)
      .limit(100);

    const userIds = userRows.map((u) => u.id);
    const achCounts = new Map<string, number>();
    const weeklyXpMap = new Map<string, number>();

    if (userIds.length > 0) {
      const uaRows = await db
        .select({ userId: userAchievements.userId })
        .from(userAchievements)
        .where(inArray(userAchievements.userId, userIds));
      for (const r of uaRows) {
        achCounts.set(r.userId, (achCounts.get(r.userId) || 0) + 1);
      }

      const sevenDaysAgo = new Date(Date.now() - 7 * 86400000);
      const txRows = await db
        .select({ userId: xpTransactions.userId, amount: xpTransactions.amount })
        .from(xpTransactions)
        .where(
          and(
            inArray(xpTransactions.userId, userIds),
            gte(xpTransactions.createdAt, sevenDaysAgo)
          )
        );
      for (const t of txRows) {
        weeklyXpMap.set(t.userId, (weeklyXpMap.get(t.userId) || 0) + t.amount);
      }
    }

    const combined = userRows.map((u) => ({
      ...u,
      achievementsCount: achCounts.get(u.id) || 0,
      weeklyXp: weeklyXpMap.get(u.id) || 0,
    }));

    combined.sort((a, b) => {
      if (metric === 'level') return b.level - a.level || b.xp - a.xp;
      if (metric === 'achievements') return b.achievementsCount - a.achievementsCount || b.xp - a.xp;
      if (metric === 'weekly') return b.weeklyXp - a.weeklyXp || b.xp - a.xp;
      return b.xp - a.xp;
    });

    const myClassMemberships = await db
      .select({ id: classes.id, name: classes.name })
      .from(classMembers)
      .innerJoin(classes, eq(classMembers.classId, classes.id))
      .where(eq(classMembers.userId, userId));

    res.json({
      rankings: combined.slice(0, 50),
      myClasses: myClassMemberships,
    });
  } catch (error) {
    console.error('GET /gamification/rankings error:', error);
    res.status(500).json({ error: 'No se pudo cargar el ranking.' });
  }
});

// ==================== TIENDA COSMÉTICA E INVENTARIO ====================
router.get('/store', async (req: AuthRequest, res) => {
  try {
    await ensureStructuralCatalogs();
    const userId = req.profile!.id;

    const [items, inventoryRows, [freshProfile]] = await Promise.all([
      db.select().from(storeItems).where(eq(storeItems.isActive, true)).orderBy(asc(storeItems.priceCoins)),
      db.select().from(userInventory).where(eq(userInventory.userId, userId)),
      db
        .select({
          studyCoins: profiles.studyCoins,
          equippedFrameId: profiles.equippedFrameId,
          equippedBadgeId: profiles.equippedBadgeId,
          equippedThemeId: profiles.equippedThemeId,
          equippedDecorationId: profiles.equippedDecorationId,
        })
        .from(profiles)
        .where(eq(profiles.id, userId))
        .limit(1),
    ]);

    res.json({
      items,
      ownedItemIds: inventoryRows.map((i) => i.itemId),
      balance: freshProfile?.studyCoins ?? req.profile!.studyCoins,
      equipped: {
        frame: freshProfile?.equippedFrameId || null,
        badge: freshProfile?.equippedBadgeId || null,
        theme: freshProfile?.equippedThemeId || null,
        decoration: freshProfile?.equippedDecorationId || null,
      },
    });
  } catch (error) {
    console.error('GET /gamification/store error:', error);
    res.status(500).json({ error: 'No se pudo cargar la tienda cosmética.' });
  }
});

router.post('/store/:itemId/purchase', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const itemId = req.params.itemId;

    const execRes = await db.execute(
      sql`SELECT public.purchase_store_item(${userId}::uuid, ${itemId}::uuid) AS result`
    );
    const row = (execRes.rows?.[0] || {}) as { result?: Record<string, unknown> };
    const payload = row.result || { ok: true };

    broadcastToUser(userId, { type: 'gamification:updated', payload: { storePurchased: true } });
    res.json(payload);
  } catch (error: unknown) {
    const msg =
      error instanceof Error
        ? error.message
        : (error as { cause?: { message?: string } })?.cause?.message || 'No se pudo completar la compra.';
    const cleanMsg = msg.replace(/^error:\s*/i, '');
    if (
      /insuficientes|Ya posees|no disponible|no encontrado/i.test(cleanMsg)
    ) {
      return res.status(400).json({ error: cleanMsg });
    }
    console.error('POST /gamification/store/:itemId/purchase error:', error);
    res.status(500).json({ error: 'No se pudo completar la compra.' });
  }
});

router.post('/store/:itemId/equip', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const itemId = req.params.itemId;
    const unequip = Boolean(req.body.unequip);

    const [item] = await db.select().from(storeItems).where(eq(storeItems.id, itemId)).limit(1);
    if (!item) return res.status(404).json({ error: 'Artículo no encontrado.' });

    const [owned] = await db
      .select()
      .from(userInventory)
      .where(and(eq(userInventory.userId, userId), eq(userInventory.itemId, item.id)))
      .limit(1);

    if (!owned) {
      return res.status(403).json({ error: 'Debes adquirir este cosmético antes de equiparlo.' });
    }

    const nextSlug = unequip ? null : item.slug;

    if (item.category === 'GAME_COSMETIC') {
      const slot = (item.previewData as { slot?: string } | null)?.slot;
      const colPatch: Partial<typeof gamePlayerLoadouts.$inferInsert> = { updatedAt: new Date() };
      if (slot === 'hat') colPatch.hatSlug = nextSlug;
      else if (slot === 'accessory') colPatch.accessorySlug = nextSlug;
      else if (slot === 'trail') colPatch.trailSlug = nextSlug;
      else if (slot === 'celebration') colPatch.celebrationSlug = nextSlug;

      await db
        .insert(gamePlayerLoadouts)
        .values({ userId, ...colPatch })
        .onConflictDoUpdate({
          target: gamePlayerLoadouts.userId,
          set: colPatch,
        });

      broadcastToUser(userId, { type: 'gamification:updated', payload: { gameEquipped: colPatch } });
      return res.json({ gameEquipped: colPatch });
    }

    const patch: Partial<typeof profiles.$inferInsert> = { updatedAt: new Date() };
    if (item.category === 'FRAME') patch.equippedFrameId = nextSlug;
    else if (item.category === 'BADGE') patch.equippedBadgeId = nextSlug;
    else if (item.category === 'THEME') patch.equippedThemeId = nextSlug;
    else if (item.category === 'DECORATION') patch.equippedDecorationId = nextSlug;

    const [updated] = await db
      .update(profiles)
      .set(patch)
      .where(eq(profiles.id, userId))
      .returning({
        equippedFrameId: profiles.equippedFrameId,
        equippedBadgeId: profiles.equippedBadgeId,
        equippedThemeId: profiles.equippedThemeId,
        equippedDecorationId: profiles.equippedDecorationId,
      });

    broadcastToUser(userId, { type: 'gamification:updated', payload: { equipped: updated } });
    res.json({
      equipped: {
        frame: updated?.equippedFrameId || null,
        badge: updated?.equippedBadgeId || null,
        theme: updated?.equippedThemeId || null,
        decoration: updated?.equippedDecorationId || null,
      },
    });
  } catch (error) {
    console.error('POST /gamification/store/:itemId/equip error:', error);
    res.status(500).json({ error: 'No se pudo equipar el artículo.' });
  }
});

// ==================== RETOS ENTRE AMIGOS ====================
router.get('/challenges', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [myParts, friendRows, blockRows] = await Promise.all([
      db
        .select()
        .from(challengeParticipants)
        .where(eq(challengeParticipants.userId, userId)),
      db
        .select()
        .from(friendships)
        .where(
          and(
            eq(friendships.status, 'ACCEPTED'),
            or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId))
          )
        ),
      db.select().from(userBlocks).where(or(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, userId))),
    ]);

    const blockedSet = new Set(blockRows.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId)));
    const friendIds = friendRows
      .map((f) => (f.requesterId === userId ? f.addresseeId : f.requesterId))
      .filter((id) => !blockedSet.has(id));

    const friendProfiles =
      friendIds.length > 0
        ? await db
            .select({
              id: profiles.id,
              displayName: profiles.displayName,
              username: profiles.username,
              avatarUrl: profiles.avatarUrl,
              equippedFrameId: profiles.equippedFrameId,
            })
            .from(profiles)
            .where(inArray(profiles.id, friendIds))
        : [];

    const challengeIds = Array.from(
      new Set(myParts.filter((p) => p.inviteStatus !== 'DECLINED').map((p) => p.challengeId))
    );

    if (challengeIds.length === 0) {
      return res.json({ challenges: [], friends: friendProfiles });
    }

    const activeRows = await db
      .select({ id: challenges.id })
      .from(challenges)
      .where(and(inArray(challenges.id, challengeIds), eq(challenges.status, 'ACTIVE')));

    for (const c of activeRows) {
      await recomputeChallengeById(c.id);
    }

    const [challengeRows, allParticipants] = await Promise.all([
      db
        .select()
        .from(challenges)
        .where(inArray(challenges.id, challengeIds))
        .orderBy(desc(challenges.createdAt)),
      db
        .select()
        .from(challengeParticipants)
        .where(inArray(challengeParticipants.challengeId, challengeIds)),
    ]);

    const userIds = Array.from(new Set(allParticipants.map((p) => p.userId)));
    const pRows =
      userIds.length > 0
        ? await db
            .select({
              id: profiles.id,
              displayName: profiles.displayName,
              username: profiles.username,
              avatarUrl: profiles.avatarUrl,
              equippedFrameId: profiles.equippedFrameId,
            })
            .from(profiles)
            .where(inArray(profiles.id, userIds))
        : [];
    const pMap = new Map(pRows.map((p) => [p.id, p]));

    const enriched = challengeRows.map((c) => {
      const parts = allParticipants
        .filter((p) => p.challengeId === c.id)
        .map((p) => ({
          ...p,
          user: pMap.get(p.userId) || null,
        }))
        .sort((a, b) => b.progressValue - a.progressValue);
      const myPart = parts.find((p) => p.userId === userId) || null;
      return {
        ...c,
        myInviteStatus: myPart?.inviteStatus || null,
        myProgress: myPart?.progressValue || 0,
        participants: parts,
      };
    });

    res.json({ challenges: enriched, friends: friendProfiles });
  } catch (error) {
    console.error('GET /gamification/challenges error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los retos.' });
  }
});

router.post('/challenges', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const title = String(req.body.title || '').trim();
    const description = String(req.body.description || '').trim().slice(0, 300);
    const metricType = String(req.body.metricType || 'STUDY_MINUTES').toUpperCase();
    const targetValue = Math.round(Number(req.body.targetValue || 0));
    const endsAt = req.body.endsAt ? new Date(req.body.endsAt) : null;
    const rawFriendIds: string[] = Array.isArray(req.body.friendIds)
      ? Array.from(new Set(req.body.friendIds.map(String).filter((id: string) => Boolean(id) && id !== userId)))
      : [];

    if (!title) return res.status(400).json({ error: 'El título del reto es obligatorio.' });
    if (!['STUDY_MINUTES', 'TASKS_COMPLETED', 'ACTIVE_DAYS'].includes(metricType)) {
      return res.status(400).json({ error: 'Tipo de métrica no válido.' });
    }
    if (!Number.isFinite(targetValue) || targetValue < 1 || targetValue > 10000) {
      return res.status(400).json({ error: 'El objetivo debe ser un número mayor que 0.' });
    }
    if (!endsAt || isNaN(endsAt.getTime()) || endsAt.getTime() <= Date.now()) {
      return res.status(400).json({ error: 'La fecha límite debe ser futura.' });
    }
    if (endsAt.getTime() > Date.now() + 90 * 86400000) {
      return res.status(400).json({ error: 'Un reto puede durar como máximo 90 días.' });
    }
    if (rawFriendIds.length === 0) {
      return res.status(400).json({ error: 'Selecciona al menos un amigo para desafiar.' });
    }

    // Verify all invited IDs are accepted friends and not blocked
    const [friendRows, blockRows] = await Promise.all([
      db
        .select()
        .from(friendships)
        .where(
          and(
            eq(friendships.status, 'ACCEPTED'),
            or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId))
          )
        ),
      db.select().from(userBlocks).where(or(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, userId))),
    ]);
    const blockedSet = new Set(blockRows.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId)));
    const validFriendSet = new Set(
      friendRows
        .map((f) => (f.requesterId === userId ? f.addresseeId : f.requesterId))
        .filter((id) => !blockedSet.has(id))
    );

    const invitedIds = rawFriendIds.filter((id) => validFriendSet.has(id)).slice(0, 10);
    if (invitedIds.length === 0) {
      return res.status(403).json({ error: 'Solo puedes invitar a amigos aceptados.' });
    }

    const rewardXp = metricType === 'STUDY_MINUTES' ? 80 : metricType === 'TASKS_COMPLETED' ? 70 : 90;
    const rewardCoins = 30;

    const created = await db.transaction(async (tx) => {
      const [c] = await tx
        .insert(challenges)
        .values({
          creatorId: userId,
          title,
          description,
          metricType,
          targetValue,
          rewardXp,
          rewardCoins,
          startsAt: new Date(),
          endsAt,
          status: 'ACTIVE',
        })
        .returning();

      await tx.insert(challengeParticipants).values([
        { challengeId: c.id, userId, inviteStatus: 'ACCEPTED', progressValue: 0 },
        ...invitedIds.map((fid) => ({
          challengeId: c.id,
          userId: fid,
          inviteStatus: 'INVITED' as const,
          progressValue: 0,
        })),
      ]);

      await tx.insert(notifications).values(
        invitedIds.map((fid) => ({
          userId: fid,
          type: 'CHALLENGE_INVITE',
          title: 'Nuevo reto de estudio',
          body: `${req.profile!.displayName} te ha retado a "${title}".`,
          linkPath: '/gamification',
        }))
      );

      return c;
    });

    broadcastToUsers(invitedIds, { type: 'notification:new', payload: { refresh: true } });
    broadcastToUsers([userId, ...invitedIds], {
      type: 'gamification:updated',
      payload: { challengeCreated: created.id },
    });

    res.status(201).json({ challenge: created });
  } catch (error) {
    console.error('POST /gamification/challenges error:', error);
    res.status(500).json({ error: 'No se pudo crear el reto.' });
  }
});

router.post('/challenges/:id/respond', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const action = String(req.body.action || '').toUpperCase();
    if (!['ACCEPT', 'DECLINE'].includes(action)) {
      return res.status(400).json({ error: 'Acción inválida.' });
    }

    const [part] = await db
      .select()
      .from(challengeParticipants)
      .where(
        and(eq(challengeParticipants.challengeId, req.params.id), eq(challengeParticipants.userId, userId))
      )
      .limit(1);

    if (!part) return res.status(404).json({ error: 'Invitación de reto no encontrada.' });

    const nextStatus = action === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED';
    await db
      .update(challengeParticipants)
      .set({ inviteStatus: nextStatus, updatedAt: new Date() })
      .where(eq(challengeParticipants.id, part.id));

    if (nextStatus === 'ACCEPTED') {
      await recomputeChallengeById(req.params.id);
    }

    res.json({ inviteStatus: nextStatus });
  } catch (error) {
    console.error('POST /gamification/challenges/:id/respond error:', error);
    res.status(500).json({ error: 'No se pudo responder al reto.' });
  }
});

router.post('/challenges/:id/sync', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [part] = await db
      .select()
      .from(challengeParticipants)
      .where(
        and(eq(challengeParticipants.challengeId, req.params.id), eq(challengeParticipants.userId, userId))
      )
      .limit(1);
    if (!part) return res.status(403).json({ error: 'No participas en este reto.' });

    await recomputeChallengeById(req.params.id);
    res.json({ ok: true });
  } catch (error) {
    console.error('POST /gamification/challenges/:id/sync error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el progreso del reto.' });
  }
});

// ==================== TEMPORADAS Y COMPETICIONES ====================
router.get('/seasons', async (req: AuthRequest, res) => {
  try {
    const metric = String(req.query.metric || 'xp');
    const [activeRows, endedRows] = await Promise.all([
      db.select().from(seasons).where(eq(seasons.status, 'ACTIVE')).orderBy(desc(seasons.startsAt)).limit(1),
      db.select().from(seasons).where(eq(seasons.status, 'ENDED')).orderBy(desc(seasons.endsAt)).limit(6),
    ]);

    const activeSeason = activeRows[0] || null;
    const seasonIdsToFetch = [
      ...(activeSeason ? [activeSeason.id] : []),
      ...endedRows.map((s) => s.id),
    ];

    if (seasonIdsToFetch.length === 0) {
      return res.json({ activeSeason: null, activeStandings: [], archivedSeasons: [] });
    }

    const standingRows = await db
      .select()
      .from(seasonStandings)
      .where(inArray(seasonStandings.seasonId, seasonIdsToFetch));

    const userIds = Array.from(new Set(standingRows.map((s) => s.userId)));
    const pRows =
      userIds.length > 0
        ? await db
            .select({
              id: profiles.id,
              displayName: profiles.displayName,
              username: profiles.username,
              avatarUrl: profiles.avatarUrl,
              level: profiles.level,
              rankTitle: profiles.rankTitle,
              equippedFrameId: profiles.equippedFrameId,
              equippedBadgeId: profiles.equippedBadgeId,
            })
            .from(profiles)
            .where(inArray(profiles.id, userIds))
        : [];
    const pMap = new Map(pRows.map((p) => [p.id, p]));

    const sortStandings = (list: typeof standingRows) => {
      return [...list].sort((a, b) => {
        if (metric === 'study') return b.studyMinutes - a.studyMinutes || b.xpEarned - a.xpEarned;
        if (metric === 'tasks') return b.tasksCompleted - a.tasksCompleted || b.xpEarned - a.xpEarned;
        if (metric === 'challenges')
          return b.challengesCompleted - a.challengesCompleted || b.xpEarned - a.xpEarned;
        return b.xpEarned - a.xpEarned || b.studyMinutes - a.studyMinutes;
      });
    };

    const activeStandings = activeSeason
      ? sortStandings(standingRows.filter((s) => s.seasonId === activeSeason.id))
          .slice(0, 50)
          .map((s) => ({ ...s, user: pMap.get(s.userId) || null }))
      : [];

    const archivedSeasons = endedRows.map((s) => ({
      ...s,
      topStandings: standingRows
        .filter((st) => st.seasonId === s.id)
        .sort((a, b) => (a.rankPosition || 999) - (b.rankPosition || 999) || b.xpEarned - a.xpEarned)
        .slice(0, 5)
        .map((st) => ({ ...st, user: pMap.get(st.userId) || null })),
    }));

    res.json({ activeSeason, activeStandings, archivedSeasons });
  } catch (error) {
    console.error('GET /gamification/seasons error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las temporadas.' });
  }
});

export default router;
