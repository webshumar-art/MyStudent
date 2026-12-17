import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { qaQuizzes } from '../db/schema.ts';
import { isAdminRole, requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { getMergedPlatformSettings } from '../services/platformSettings.ts';
import {
  activatePowerup,
  buildRoomSnapshot,
  createRoom,
  duplicateQuiz,
  getQuizArenaCatalogMeta,
  getQuizArenaLeaderboard,
  getQuizArenaPlayerStatsAndHistory,
  getQuizDetail,
  inviteFriendToRoom,
  joinRoom,
  kickPlayer,
  leaveRoom,
  listPublicRooms,
  listQuizzes,
  rateQuiz,
  reportQuizContent,
  returnRoomToLobby,
  saveQuiz,
  sendRoomChat,
  startMatch,
  submitMatchAnswer,
  switchPlayerTeam,
  togglePlayerReady,
  toggleQuizFavorite,
  triggerManualEvent,
  updatePlayerNickname,
  updateRoomSettings,
} from '../services/quizArena/QuizArenaService.ts';
import type { QuizEventKey, QuizPowerupKey } from '../types/quizArena.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

router.use(async (_req, res, next) => {
  try {
    const cfg = await getMergedPlatformSettings();
    if (cfg.modulesEnabled.quizArena === false) {
      return res.status(403).json({ error: 'MyStudent Quiz Arena está deshabilitado temporalmente.' });
    }
    next();
  } catch {
    next();
  }
});

router.get('/meta', async (_req, res) => {
  try {
    const meta = await getQuizArenaCatalogMeta();
    res.json(meta);
  } catch (error) {
    console.error('GET /quiz-arena/meta error:', error);
    res.status(500).json({ error: 'No se pudo cargar el catálogo de Quiz Arena.' });
  }
});

router.get('/overview', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [meta, publicRooms, featuredQuizzes, statsData, leaderboard] = await Promise.all([
      getQuizArenaCatalogMeta(),
      listPublicRooms(),
      listQuizzes({ userId, scope: 'all', sort: 'popular' }),
      getQuizArenaPlayerStatsAndHistory(userId),
      getQuizArenaLeaderboard(),
    ]);
    res.json({
      categories: meta.categories,
      events: meta.events,
      nicknameRules: meta.nicknameRules,
      publicRooms,
      featuredQuizzes: featuredQuizzes.slice(0, 12),
      stats: statsData.stats,
      history: statsData.history,
      activeRoomId: statsData.activeRoomId,
      leaderboard: leaderboard.slice(0, 10),
    });
  } catch (error) {
    console.error('GET /quiz-arena/overview error:', error);
    res.status(500).json({ error: 'No se pudo cargar el centro de Quiz Arena.' });
  }
});

router.get('/quizzes', async (req: AuthRequest, res) => {
  try {
    const quizzes = await listQuizzes({
      userId: req.profile!.id,
      scope: typeof req.query.scope === 'string' ? req.query.scope : 'all',
      categoryId: typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined,
      subject: typeof req.query.subject === 'string' ? req.query.subject : undefined,
      language: typeof req.query.language === 'string' ? req.query.language : undefined,
      difficulty: typeof req.query.difficulty === 'string' ? req.query.difficulty : undefined,
      educationLevel: typeof req.query.educationLevel === 'string' ? req.query.educationLevel : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      sort: typeof req.query.sort === 'string' ? req.query.sort : 'popular',
    });
    res.json({ quizzes });
  } catch (error) {
    console.error('GET /quiz-arena/quizzes error:', error);
    res.status(500).json({ error: 'No se pudieron listar los quizzes.' });
  }
});

router.post('/quizzes/:id/submit-review', async (req: AuthRequest, res) => {
  try {
    const [existing] = await db.select().from(qaQuizzes).where(eq(qaQuizzes.id, req.params.id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Quiz no encontrado.' });
    if (existing.creatorId !== req.profile!.id && !isAdminRole(req.profile!.role)) {
      return res.status(403).json({ error: 'Sin permisos para enviar este quiz a revisión.' });
    }
    const [updated] = await db
      .update(qaQuizzes)
      .set({
        status: 'UNDER_REVIEW',
        visibility: existing.visibility === 'PRIVATE' ? 'PUBLIC' : existing.visibility,
        moderationReason: '',
        updatedAt: new Date(),
      })
      .where(eq(qaQuizzes.id, existing.id))
      .returning();
    res.json({ quiz: updated });
  } catch {
    res.status(400).json({ error: 'No se pudo enviar el quiz a revisión.' });
  }
});

router.get('/quizzes/:id', async (req: AuthRequest, res) => {
  try {
    const detail = await getQuizDetail(
      req.params.id,
      req.profile!.id,
      isAdminRole(req.profile!.role)
    );
    res.json(detail);
  } catch (error) {
    res.status(404).json({ error: error instanceof Error ? error.message : 'Quiz no encontrado.' });
  }
});

router.post('/quizzes', async (req: AuthRequest, res) => {
  try {
    const quiz = await saveQuiz(req.profile!.id, req.body, isAdminRole(req.profile!.role));
    res.status(201).json({ quiz });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo guardar el quiz.' });
  }
});

router.put('/quizzes/:id', async (req: AuthRequest, res) => {
  try {
    const quiz = await saveQuiz(
      req.profile!.id,
      { ...req.body, id: req.params.id },
      isAdminRole(req.profile!.role)
    );
    res.json({ quiz });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo actualizar el quiz.' });
  }
});

router.delete('/quizzes/:id', async (req: AuthRequest, res) => {
  try {
    const [existing] = await db.select().from(qaQuizzes).where(eq(qaQuizzes.id, req.params.id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Quiz no encontrado.' });
    if (existing.creatorId !== req.profile!.id && !isAdminRole(req.profile!.role)) {
      return res.status(403).json({ error: 'Sin permisos para eliminar este quiz.' });
    }
    await db.delete(qaQuizzes).where(eq(qaQuizzes.id, req.params.id));
    res.json({ deletedId: req.params.id });
  } catch (error) {
    res.status(500).json({ error: 'No se pudo eliminar el quiz.' });
  }
});

router.post('/quizzes/:id/duplicate', async (req: AuthRequest, res) => {
  try {
    const quiz = await duplicateQuiz(req.profile!.id, req.params.id);
    res.status(201).json({ quiz });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo duplicar el quiz.' });
  }
});

router.post('/quizzes/:id/favorite', async (req: AuthRequest, res) => {
  try {
    const result = await toggleQuizFavorite(req.profile!.id, req.params.id);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: 'No se pudo actualizar favoritos.' });
  }
});

router.post('/quizzes/:id/rate', async (req: AuthRequest, res) => {
  try {
    const result = await rateQuiz(
      req.profile!.id,
      req.params.id,
      Number(req.body.rating || 5),
      String(req.body.comment || '')
    );
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: 'No se pudo enviar la valoración.' });
  }
});

router.get('/rooms/public', async (_req, res) => {
  try {
    const rooms = await listPublicRooms();
    res.json({ rooms });
  } catch (error) {
    res.status(500).json({ error: 'No se pudieron obtener las salas públicas.' });
  }
});

router.post('/rooms', async (req: AuthRequest, res) => {
  try {
    const snapshot = await createRoom(req.profile!.id, req.body);
    res.status(201).json({ snapshot });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo crear la sala.' });
  }
});

router.post('/rooms/join', async (req: AuthRequest, res) => {
  try {
    const snapshot = await joinRoom(req.profile!.id, {
      roomId: req.body.roomId,
      code: req.body.code,
      avatarId: req.body.avatarId,
      avatarColor: req.body.avatarColor,
      customNickname: req.body.customNickname,
    });
    res.json({ snapshot });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo unir a la sala.' });
  }
});

router.get('/rooms/:id/snapshot', async (req: AuthRequest, res) => {
  try {
    const snapshot = await buildRoomSnapshot(req.params.id, req.profile!.id);
    res.json({ snapshot });
  } catch (error) {
    res.status(404).json({ error: error instanceof Error ? error.message : 'Sala no encontrada.' });
  }
});

router.post('/rooms/:id/reconnect', async (req: AuthRequest, res) => {
  try {
    const snapshot = await joinRoom(req.profile!.id, { roomId: req.params.id });
    res.json({ snapshot });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo reconectar a la sala.' });
  }
});

router.post('/rooms/:id/leave', async (req: AuthRequest, res) => {
  try {
    const out = await leaveRoom(req.profile!.id, req.params.id);
    res.json(out);
  } catch (error) {
    res.status(400).json({ error: 'No se pudo abandonar la sala.' });
  }
});

router.post('/rooms/:id/kick', async (req: AuthRequest, res) => {
  try {
    const snapshot = await kickPlayer(req.profile!.id, req.params.id, String(req.body.targetUserId || ''));
    res.json({ snapshot });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo expulsar.' });
  }
});

router.post('/rooms/:id/ready', async (req: AuthRequest, res) => {
  try {
    const snapshot = await togglePlayerReady(req.profile!.id, req.params.id, {
      ready: req.body.ready,
      avatarId: req.body.avatarId,
      avatarColor: req.body.avatarColor,
    });
    res.json({ snapshot });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo cambiar estado listo.' });
  }
});

router.post('/rooms/:id/team', async (req: AuthRequest, res) => {
  try {
    const teamKey = req.body.teamKey === 'TEAM_B' ? 'TEAM_B' : 'TEAM_A';
    const snapshot = await switchPlayerTeam(req.profile!.id, req.params.id, teamKey);
    res.json({ snapshot });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo cambiar de equipo.' });
  }
});

router.patch('/rooms/:id/settings', async (req: AuthRequest, res) => {
  try {
    const snapshot = await updateRoomSettings(req.profile!.id, req.params.id, req.body);
    res.json({ snapshot });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudieron actualizar ajustes.' });
  }
});

router.patch('/rooms/:id/nickname', async (req: AuthRequest, res) => {
  try {
    const snapshot = await updatePlayerNickname(req.profile!.id, req.params.id, req.body.nickname);
    res.json({ snapshot });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo actualizar el apodo.' });
  }
});

router.post('/rooms/:id/chat', async (req: AuthRequest, res) => {
  try {
    const message = await sendRoomChat(req.profile!.id, req.params.id, String(req.body.body || ''));
    res.status(201).json({ message });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo enviar mensaje.' });
  }
});

router.post('/rooms/:id/invite', async (req: AuthRequest, res) => {
  try {
    const out = await inviteFriendToRoom(req.profile!.id, req.params.id, String(req.body.friendUserId || ''));
    res.json(out);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo enviar la invitación.' });
  }
});

router.post('/rooms/:id/start', async (req: AuthRequest, res) => {
  try {
    const snapshot = await startMatch(req.profile!.id, req.params.id);
    res.json({ snapshot });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo iniciar la partida.' });
  }
});

router.post('/rooms/:id/answer', async (req: AuthRequest, res) => {
  try {
    const result = await submitMatchAnswer(
      req.profile!.id,
      req.params.id,
      Number(req.body.roundIndex ?? 0),
      (req.body.answer || {}) as Record<string, unknown>,
      Boolean(req.body.useSecondChance)
    );
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo registrar la respuesta.' });
  }
});

router.post('/rooms/:id/powerup', async (req: AuthRequest, res) => {
  try {
    const powerupKey = String(req.body.powerupKey || '').toUpperCase() as QuizPowerupKey;
    const out = await activatePowerup(req.profile!.id, req.params.id, powerupKey);
    res.json(out);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo usar el power-up.' });
  }
});

router.post('/rooms/:id/event', async (req: AuthRequest, res) => {
  try {
    const eventKey = String(req.body.eventKey || '').toUpperCase() as QuizEventKey;
    const out = await triggerManualEvent(req.profile!.id, req.params.id, eventKey);
    res.json(out);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo activar el evento.' });
  }
});

router.post('/rooms/:id/return-lobby', async (req: AuthRequest, res) => {
  try {
    const snapshot = await returnRoomToLobby(req.profile!.id, req.params.id);
    res.json({ snapshot });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo volver al lobby.' });
  }
});

router.get('/leaderboard', async (_req, res) => {
  try {
    const leaderboard = await getQuizArenaLeaderboard();
    res.json({ leaderboard });
  } catch (error) {
    res.status(500).json({ error: 'No se pudo cargar la clasificación.' });
  }
});

router.post('/reports', async (req: AuthRequest, res) => {
  try {
    const targetType = ['QUIZ', 'ROOM', 'MESSAGE'].includes(String(req.body.targetType || '').toUpperCase())
      ? (String(req.body.targetType).toUpperCase() as 'QUIZ' | 'ROOM' | 'MESSAGE')
      : 'QUIZ';
    const report = await reportQuizContent(
      req.profile!.id,
      targetType,
      String(req.body.targetId || ''),
      String(req.body.reason || ''),
      String(req.body.details || '')
    );
    res.status(201).json({ report });
  } catch (error) {
    res.status(400).json({ error: 'No se pudo enviar el reporte.' });
  }
});

export default router;
