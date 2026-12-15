import { Router } from 'express';
import { desc, eq, ilike, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  achievements,
  challenges,
  exams,
  missions,
  notes,
  profiles,
  storeItems,
  subjects,
  tasks,
} from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { recordAdminAudit } from '../services/audit.ts';
import { getLivePresenceSnapshot } from '../services/realtime.ts';
import { getUserActivityHistory } from '../services/activityHistory.ts';
import {
  adminCloseHideAndSeekRoom,
  adminKickHideAndSeekPlayer,
  getHideAndSeekAdminRooms,
} from '../services/games/hideAndSeek/websocket.ts';

const router = Router();
router.use(requireAuth);

// 1. Live Presence Radar (Online users + route + activity + offline users with lastSeenAt)
router.get(
  '/presence',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (_req: AuthRequest, res) => {
    try {
      const liveList = getLivePresenceSnapshot();
      const liveMap = new Map(liveList.map((entry) => [entry.profileId, entry]));

      const allProfiles = await db
        .select({
          id: profiles.id,
          displayName: profiles.displayName,
          username: profiles.username,
          email: profiles.email,
          role: profiles.role,
          status: profiles.status,
          avatarUrl: profiles.avatarUrl,
          lastActiveAt: profiles.lastActiveAt,
          lastSeenAt: profiles.lastSeenAt,
          lastRoute: profiles.lastRoute,
          lastSubTab: profiles.lastSubTab,
          currentActivity: profiles.currentActivity,
        })
        .from(profiles)
        .orderBy(desc(profiles.lastActiveAt))
        .limit(200);

      const users = allProfiles.map((p) => {
        const live = liveMap.get(p.id);
        return {
          id: p.id,
          displayName: p.displayName || p.username || 'Estudiante',
          username: p.username,
          email: p.email,
          role: p.role,
          status: p.status,
          avatarUrl: p.avatarUrl,
          isOnline: Boolean(live),
          lastSeenAt: (p.lastSeenAt || p.lastActiveAt)?.toISOString() || null,
          route: live?.route || p.lastRoute || 'dashboard',
          subTab: live?.subTab ?? p.lastSubTab ?? '',
          activity: live?.activity || p.currentActivity || (live ? 'Conectado en MyStudent' : 'Desconectado'),
          roomContext: live?.roomContext || '',
          viewportWidth: live?.viewportWidth || 0,
          viewportHeight: live?.viewportHeight || 0,
          connectedAt: live?.connectedAt || null,
          lastPingAt: live?.lastPingAt || null,
          activeTabCount: live?.activeTabCount || 0,
        };
      });

      // Online users first, then most recently seen
      users.sort((a, b) => {
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        const ta = a.lastSeenAt ? new Date(a.lastSeenAt).getTime() : 0;
        const tb = b.lastSeenAt ? new Date(b.lastSeenAt).getTime() : 0;
        return tb - ta;
      });

      res.json({
        onlineCount: liveList.length,
        totalUsers: users.length,
        users,
      });
    } catch (error) {
      console.error('GET /admin/presence error:', error);
      res.status(500).json({ error: 'No se pudo cargar la presencia en vivo.' });
    }
  }
);

// 1b. User Activity & Location History (Última semana por defecto, máximo último mes = 30 días)
router.get(
  '/users/:id/history',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const targetId = String(req.params.id || '').trim();
      if (!targetId) {
        return res.status(400).json({ error: 'ID de usuario requerido.' });
      }

      const days = req.query.days ? Number(req.query.days) : 7;
      const route = req.query.route ? String(req.query.route) : '';
      const q = req.query.q ? String(req.query.q) : '';
      const limit = req.query.limit ? Number(req.query.limit) : 300;

      const history = await getUserActivityHistory(targetId, { days, route, q, limit });
      if (!history) {
        return res.status(404).json({ error: 'Usuario no encontrado.' });
      }

      res.json(history);
    } catch (error) {
      console.error('GET /admin/users/:id/history error:', error);
      res.status(500).json({ error: 'No se pudo cargar el historial de actividad del usuario.' });
    }
  }
);

// 2. Gamification Store, Missions, Achievements & Challenges CRUD (100% app coverage)
router.get(
  '/gamification/catalog',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (_req: AuthRequest, res) => {
    try {
      const [items, missionRows, achievementRows, challengeRows] = await Promise.all([
        db.select().from(storeItems).orderBy(desc(storeItems.createdAt)),
        db.select().from(missions).orderBy(desc(missions.createdAt)),
        db.select().from(achievements).orderBy(desc(achievements.createdAt)),
        db
          .select({
            id: challenges.id,
            title: challenges.title,
            description: challenges.description,
            metricType: challenges.metricType,
            targetValue: challenges.targetValue,
            rewardXp: challenges.rewardXp,
            rewardCoins: challenges.rewardCoins,
            startsAt: challenges.startsAt,
            endsAt: challenges.endsAt,
            status: challenges.status,
            creatorId: challenges.creatorId,
            creatorName: profiles.displayName,
            createdAt: challenges.createdAt,
          })
          .from(challenges)
          .leftJoin(profiles, eq(challenges.creatorId, profiles.id))
          .orderBy(desc(challenges.createdAt))
          .limit(60),
      ]);

      res.json({
        storeItems: items,
        missions: missionRows,
        achievements: achievementRows,
        challenges: challengeRows,
      });
    } catch (error) {
      console.error('GET /admin/gamification/catalog error:', error);
      res.status(500).json({ error: 'No se pudo cargar el catálogo de gamificación.' });
    }
  }
);

router.post(
  '/gamification/store',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const name = String(req.body.name || '').trim();
      const description = String(req.body.description || '').trim();
      const category = String(req.body.category || 'BADGE').toUpperCase();
      const priceCoins = Math.max(0, Math.round(Number(req.body.priceCoins || 0)));
      const slug =
        String(req.body.slug || '')
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '-') || `item-${Date.now()}`;
      const previewData =
        req.body.previewData && typeof req.body.previewData === 'object' ? req.body.previewData : {};

      if (!name || !['FRAME', 'BADGE', 'THEME', 'DECORATION'].includes(category)) {
        return res.status(400).json({ error: 'Nombre y categoría válida son obligatorios.' });
      }

      const [created] = await db
        .insert(storeItems)
        .values({
          slug,
          name,
          description: description || name,
          category,
          priceCoins,
          previewData,
          isActive: req.body.isActive !== false,
        })
        .returning();

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'ADMIN_STORE_ITEM_CREATED',
        targetType: 'STORE_ITEM',
        targetId: created.id,
        metadata: { slug: created.slug, priceCoins },
        req,
      });

      res.status(201).json({ item: created });
    } catch (error) {
      console.error('POST /admin/gamification/store error:', error);
      res.status(500).json({ error: 'No se pudo crear el artículo de tienda.' });
    }
  }
);

router.patch(
  '/gamification/store/:id',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const patch: Partial<typeof storeItems.$inferInsert> = {};
      if (typeof req.body.name === 'string' && req.body.name.trim()) patch.name = req.body.name.trim();
      if (typeof req.body.description === 'string') patch.description = req.body.description.trim();
      if (
        typeof req.body.category === 'string' &&
        ['FRAME', 'BADGE', 'THEME', 'DECORATION'].includes(req.body.category.toUpperCase())
      ) {
        patch.category = req.body.category.toUpperCase();
      }
      if (req.body.priceCoins !== undefined) {
        patch.priceCoins = Math.max(0, Math.round(Number(req.body.priceCoins || 0)));
      }
      if (typeof req.body.isActive === 'boolean') patch.isActive = req.body.isActive;

      const [updated] = await db
        .update(storeItems)
        .set(patch)
        .where(eq(storeItems.id, req.params.id))
        .returning();

      if (!updated) return res.status(404).json({ error: 'Artículo no encontrado.' });
      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'ADMIN_STORE_ITEM_UPDATED',
        targetType: 'STORE_ITEM',
        targetId: updated.id,
        metadata: patch as Record<string, unknown>,
        req,
      });
      res.json({ item: updated });
    } catch (error) {
      console.error('PATCH /admin/gamification/store/:id error:', error);
      res.status(500).json({ error: 'No se pudo actualizar el artículo.' });
    }
  }
);

router.delete(
  '/gamification/store/:id',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const [deleted] = await db
        .delete(storeItems)
        .where(eq(storeItems.id, req.params.id))
        .returning({ id: storeItems.id });
      if (!deleted) return res.status(404).json({ error: 'Artículo no encontrado.' });
      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'ADMIN_STORE_ITEM_DELETED',
        targetType: 'STORE_ITEM',
        targetId: deleted.id,
        req,
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /admin/gamification/store/:id error:', error);
      res.status(500).json({ error: 'No se pudo eliminar el artículo.' });
    }
  }
);

router.post(
  '/gamification/missions',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const title = String(req.body.title || '').trim();
      const description = String(req.body.description || '').trim();
      const frequency = String(req.body.frequency || 'DAILY').toUpperCase();
      const actionType = String(req.body.actionType || 'COMPLETE_TASK').toUpperCase();
      const targetCount = Math.max(1, Math.round(Number(req.body.targetCount || 1)));
      const xpReward = Math.max(5, Math.round(Number(req.body.xpReward || 30)));
      const slug =
        String(req.body.slug || '')
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '-') || `mission-${Date.now()}`;

      if (!title) return res.status(400).json({ error: 'El título de la misión es obligatorio.' });

      const [created] = await db
        .insert(missions)
        .values({
          slug,
          title,
          description: description || title,
          frequency: ['DAILY', 'WEEKLY', 'SPECIAL'].includes(frequency) ? frequency : 'DAILY',
          actionType,
          targetCount,
          xpReward,
          isActive: req.body.isActive !== false,
        })
        .returning();

      res.status(201).json({ mission: created });
    } catch (error) {
      console.error('POST /admin/gamification/missions error:', error);
      res.status(500).json({ error: 'No se pudo crear la misión.' });
    }
  }
);

router.patch(
  '/gamification/missions/:id',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const patch: Partial<typeof missions.$inferInsert> = {};
      if (typeof req.body.title === 'string' && req.body.title.trim()) patch.title = req.body.title.trim();
      if (typeof req.body.description === 'string') patch.description = req.body.description.trim();
      if (req.body.targetCount !== undefined) patch.targetCount = Math.max(1, Number(req.body.targetCount));
      if (req.body.xpReward !== undefined) patch.xpReward = Math.max(5, Number(req.body.xpReward));
      if (typeof req.body.isActive === 'boolean') patch.isActive = req.body.isActive;

      const [updated] = await db
        .update(missions)
        .set(patch)
        .where(eq(missions.id, req.params.id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Misión no encontrada.' });
      res.json({ mission: updated });
    } catch (error) {
      console.error('PATCH /admin/gamification/missions/:id error:', error);
      res.status(500).json({ error: 'No se pudo actualizar la misión.' });
    }
  }
);

router.delete(
  '/gamification/missions/:id',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const [deleted] = await db
        .delete(missions)
        .where(eq(missions.id, req.params.id))
        .returning({ id: missions.id });
      if (!deleted) return res.status(404).json({ error: 'Misión no encontrada.' });
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /admin/gamification/missions/:id error:', error);
      res.status(500).json({ error: 'No se pudo eliminar la misión.' });
    }
  }
);

router.post(
  '/gamification/achievements',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const name = String(req.body.name || '').trim();
      const description = String(req.body.description || '').trim();
      const icon = String(req.body.icon || 'Award').trim();
      const conditionType = String(req.body.conditionType || 'TASKS_COMPLETED').toUpperCase();
      const conditionTarget = Math.max(1, Math.round(Number(req.body.conditionTarget || 1)));
      const xpReward = Math.max(10, Math.round(Number(req.body.xpReward || 50)));
      const slug =
        String(req.body.slug || '')
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '-') || `ach-${Date.now()}`;

      if (!name) return res.status(400).json({ error: 'El nombre del logro es obligatorio.' });

      const [created] = await db
        .insert(achievements)
        .values({
          slug,
          name,
          description: description || name,
          icon,
          conditionType,
          conditionTarget,
          xpReward,
        })
        .returning();

      res.status(201).json({ achievement: created });
    } catch (error) {
      console.error('POST /admin/gamification/achievements error:', error);
      res.status(500).json({ error: 'No se pudo crear el logro.' });
    }
  }
);

router.delete(
  '/gamification/achievements/:id',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const [deleted] = await db
        .delete(achievements)
        .where(eq(achievements.id, req.params.id))
        .returning({ id: achievements.id });
      if (!deleted) return res.status(404).json({ error: 'Logro no encontrado.' });
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /admin/gamification/achievements/:id error:', error);
      res.status(500).json({ error: 'No se pudo eliminar el logro.' });
    }
  }
);

router.patch(
  '/gamification/challenges/:id',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const status = String(req.body.status || '').toUpperCase();
      if (!['ACTIVE', 'COMPLETED', 'CANCELLED'].includes(status)) {
        return res.status(400).json({ error: 'Estado de reto inválido.' });
      }
      const [updated] = await db
        .update(challenges)
        .set({ status })
        .where(eq(challenges.id, req.params.id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Reto no encontrado.' });
      res.json({ challenge: updated });
    } catch (error) {
      console.error('PATCH /admin/gamification/challenges/:id error:', error);
      res.status(500).json({ error: 'No se pudo actualizar el reto.' });
    }
  }
);

router.delete(
  '/gamification/challenges/:id',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const [deleted] = await db
        .delete(challenges)
        .where(eq(challenges.id, req.params.id))
        .returning({ id: challenges.id });
      if (!deleted) return res.status(404).json({ error: 'Reto no encontrado.' });
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /admin/gamification/challenges/:id error:', error);
      res.status(500).json({ error: 'No se pudo eliminar el reto.' });
    }
  }
);

// 3. Hide & Seek 3D Admin Control
router.get(
  '/hide-and-seek/rooms',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (_req: AuthRequest, res) => {
    res.json({ rooms: getHideAndSeekAdminRooms() });
  }
);

router.post(
  '/hide-and-seek/rooms/:roomId/kick',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    const targetUserId = String(req.body.targetUserId || '');
    if (!targetUserId) return res.status(400).json({ error: 'targetUserId requerido.' });
    const ok = adminKickHideAndSeekPlayer(req.params.roomId, targetUserId);
    if (!ok) return res.status(404).json({ error: 'Sala o jugador no encontrado en Hide & Seek.' });
    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'ADMIN_HIDESEEK_KICK_PLAYER',
      targetType: 'HIDESEEK_ROOM',
      targetId: req.params.roomId,
      metadata: { targetUserId },
      req,
    });
    res.json({ ok: true });
  }
);

router.delete(
  '/hide-and-seek/rooms/:roomId',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    const affected = adminCloseHideAndSeekRoom(req.params.roomId);
    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'ADMIN_HIDESEEK_CLOSE_ROOM',
      targetType: 'HIDESEEK_ROOM',
      targetId: req.params.roomId,
      metadata: { affectedPlayers: affected },
      req,
    });
    res.json({ ok: true, affected });
  }
);

// 4. Direct Academic Oversight (Subjects, Tasks, Exams, Notes across platform)
router.get(
  '/academic/records',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const userId = String(req.query.userId || '').trim();

      const [subjectRows, taskRows, examRows, noteRows] = await Promise.all([
        db
          .select({
            id: subjects.id,
            userId: subjects.userId,
            ownerName: profiles.displayName,
            name: subjects.name,
            teacher: subjects.teacher,
            classroom: subjects.classroom,
            color: subjects.color,
            createdAt: subjects.createdAt,
          })
          .from(subjects)
          .leftJoin(profiles, eq(subjects.userId, profiles.id))
          .where(
            userId
              ? eq(subjects.userId, userId)
              : q
              ? or(ilike(subjects.name, `%${q}%`), ilike(profiles.displayName, `%${q}%`))
              : undefined
          )
          .orderBy(desc(subjects.createdAt))
          .limit(60),
        db
          .select({
            id: tasks.id,
            userId: tasks.userId,
            ownerName: profiles.displayName,
            title: tasks.title,
            priority: tasks.priority,
            status: tasks.status,
            dueDate: tasks.dueDate,
            createdAt: tasks.createdAt,
          })
          .from(tasks)
          .leftJoin(profiles, eq(tasks.userId, profiles.id))
          .where(
            userId
              ? eq(tasks.userId, userId)
              : q
              ? or(ilike(tasks.title, `%${q}%`), ilike(profiles.displayName, `%${q}%`))
              : undefined
          )
          .orderBy(desc(tasks.createdAt))
          .limit(60),
        db
          .select({
            id: exams.id,
            userId: exams.userId,
            ownerName: profiles.displayName,
            title: exams.title,
            examDate: exams.examDate,
            prepStatus: exams.prepStatus,
            createdAt: exams.createdAt,
          })
          .from(exams)
          .leftJoin(profiles, eq(exams.userId, profiles.id))
          .where(
            userId
              ? eq(exams.userId, userId)
              : q
              ? or(ilike(exams.title, `%${q}%`), ilike(profiles.displayName, `%${q}%`))
              : undefined
          )
          .orderBy(desc(exams.examDate))
          .limit(60),
        db
          .select({
            id: notes.id,
            userId: notes.userId,
            ownerName: profiles.displayName,
            title: notes.title,
            category: notes.category,
            visibility: notes.visibility,
            studyStatus: notes.studyStatus,
            createdAt: notes.createdAt,
          })
          .from(notes)
          .leftJoin(profiles, eq(notes.userId, profiles.id))
          .where(
            userId
              ? eq(notes.userId, userId)
              : q
              ? or(ilike(notes.title, `%${q}%`), ilike(profiles.displayName, `%${q}%`))
              : undefined
          )
          .orderBy(desc(notes.createdAt))
          .limit(60),
      ]);

      res.json({
        subjects: subjectRows,
        tasks: taskRows,
        exams: examRows,
        notes: noteRows,
      });
    } catch (error) {
      console.error('GET /admin/academic/records error:', error);
      res.status(500).json({ error: 'No se pudieron cargar los registros académicos.' });
    }
  }
);

router.delete(
  '/academic/tasks/:id',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const [deleted] = await db
        .delete(tasks)
        .where(eq(tasks.id, req.params.id))
        .returning({ id: tasks.id, title: tasks.title });
      if (!deleted) return res.status(404).json({ error: 'Tarea no encontrada.' });
      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'ADMIN_TASK_DELETED',
        targetType: 'TASK',
        targetId: deleted.id,
        metadata: { title: deleted.title },
        req,
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /admin/academic/tasks/:id error:', error);
      res.status(500).json({ error: 'No se pudo eliminar la tarea.' });
    }
  }
);

router.delete(
  '/academic/notes/:id',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const [deleted] = await db
        .delete(notes)
        .where(eq(notes.id, req.params.id))
        .returning({ id: notes.id, title: notes.title });
      if (!deleted) return res.status(404).json({ error: 'Apunte no encontrado.' });
      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'ADMIN_NOTE_DELETED',
        targetType: 'NOTE',
        targetId: deleted.id,
        metadata: { title: deleted.title },
        req,
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /admin/academic/notes/:id error:', error);
      res.status(500).json({ error: 'No se pudo eliminar el apunte.' });
    }
  }
);

router.delete(
  '/academic/exams/:id',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const [deleted] = await db
        .delete(exams)
        .where(eq(exams.id, req.params.id))
        .returning({ id: exams.id, title: exams.title });
      if (!deleted) return res.status(404).json({ error: 'Examen no encontrado.' });
      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'ADMIN_EXAM_DELETED',
        targetType: 'EXAM',
        targetId: deleted.id,
        metadata: { title: deleted.title },
        req,
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /admin/academic/exams/:id error:', error);
      res.status(500).json({ error: 'No se pudo eliminar el examen.' });
    }
  }
);

export default router;
