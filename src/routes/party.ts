import { Router, type NextFunction, type Response } from 'express';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  PARTY_GAMES_CATALOG,
  TRUTH_OR_LIE_PROMPTS,
} from '../services/party/partyDatasets.ts';
import { isPartySchemaReady } from '../services/party/partySchema.ts';
import {
  getPublicPartyRuntimeConfig,
  getUserActivePartySanctions,
} from '../services/party/partyRuntime.ts';
import {
  createPartyReport,
  createPartyRoom,
  getPartyProfileAndRankings,
  getPartyRoomState,
  joinPartyRoom,
  kickPartyPlayer,
  leavePartyRoom,
  listPublicPartyRooms,
  matchmakePublicParty,
  returnPartyRoomToLobby,
  sendPartyChatMessage,
  startPartyMatch,
  submitPartyGameAction,
  togglePartyPlayerVoiceMute,
  togglePlayerReady,
  unlockPartyCosmetic,
  updatePartyAvatar,
  updatePartyRoomSettings,
} from '../services/party/PartyService.ts';
import type { PartyGameType } from '../types/party.ts';

const router = Router();
router.use(requireAuth);

async function requirePartySchema(_req: AuthRequest, res: Response, next: NextFunction) {
  const ready = await isPartySchemaReady();
  if (!ready) {
    return res.status(503).json({
      error:
        'El módulo MyStudent Party requiere aplicar la migración SQL 202601010023_mystudent_party.sql.',
      code: 'PARTY_MIGRATION_REQUIRED',
    });
  }
  return next();
}

router.use(requirePartySchema);

function assertAllowedAccess(req: AuthRequest, res: Response): boolean {
  if (req.profile?.under14AccessLocked) {
    res.status(403).json({
      error:
        'Tu cuenta requiere verificación de padre, madre o tutor legal antes de participar en salas multijugador.',
      code: 'UNDER14_ACCESS_LOCKED',
    });
    return false;
  }
  return true;
}

router.get('/bootstrap', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.profile!.id;
    const [profileStats, rooms, runtimeConfig, sanctions] = await Promise.all([
      getPartyProfileAndRankings(userId),
      listPublicPartyRooms(userId),
      getPublicPartyRuntimeConfig(),
      getUserActivePartySanctions(userId),
    ]);
    return res.json({
      games: PARTY_GAMES_CATALOG,
      profileStats,
      publicRooms: rooms.publicRooms,
      myRooms: rooms.myRooms,
      runtimeConfig,
      mySanctions: sanctions.map((s) => ({
        id: s.id,
        sanctionType: s.sanctionType,
        reason: s.reason,
        expiresAt: s.expiresAt ? s.expiresAt.toISOString() : null,
      })),
    });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudo cargar MyStudent Party.',
    });
  }
});

router.get('/profile', async (req: AuthRequest, res: Response) => {
  try {
    const profileStats = await getPartyProfileAndRankings(req.profile!.id);
    return res.json(profileStats);
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudo cargar tu perfil Party.',
    });
  }
});

router.post('/profile/avatar', async (req: AuthRequest, res: Response) => {
  try {
    const avatarConfig = await updatePartyAvatar(req.profile!.id, req.body || {});
    return res.json({ ok: true, avatarConfig });
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo guardar el avatar.',
    });
  }
});

router.post('/profile/cosmetics/unlock', async (req: AuthRequest, res: Response) => {
  try {
    const slug = String(req.body?.slug || '');
    if (!slug) return res.status(400).json({ error: 'Falta el cosmético a desbloquear.' });
    const result = await unlockPartyCosmetic(req.profile!.id, slug);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo desbloquear el cosmético.',
    });
  }
});

router.get('/rooms', async (req: AuthRequest, res: Response) => {
  try {
    const rooms = await listPublicPartyRooms(req.profile!.id);
    return res.json(rooms);
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudieron listar las salas.',
    });
  }
});

router.post('/rooms', async (req: AuthRequest, res: Response) => {
  if (!assertAllowedAccess(req, res)) return;
  try {
    const state = await createPartyRoom(req.profile!.id, req.body || {});
    return res.status(201).json(state);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo crear la sala.',
    });
  }
});

router.post('/matchmake', async (req: AuthRequest, res: Response) => {
  if (!assertAllowedAccess(req, res)) return;
  try {
    const preferredGame = req.body?.preferredGame as PartyGameType | undefined;
    const autoCreate = req.body?.autoCreate !== false;
    const result = await matchmakePublicParty(req.profile!.id, preferredGame, autoCreate);
    return res.json(result);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'No se encontró partida pública disponible.',
    });
  }
});

router.post('/rooms/join', async (req: AuthRequest, res: Response) => {
  if (!assertAllowedAccess(req, res)) return;
  try {
    const state = await joinPartyRoom(req.profile!.id, {
      roomId: req.body?.roomId,
      code: req.body?.code,
      asSpectator: Boolean(req.body?.asSpectator),
    });
    return res.json(state);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'No te pudiste unir a la sala.',
    });
  }
});

router.get('/rooms/:roomId', async (req: AuthRequest, res: Response) => {
  if (!assertAllowedAccess(req, res)) return;
  try {
    const state = await getPartyRoomState(req.params.roomId, req.profile!.id);
    return res.json(state);
  } catch (err) {
    return res.status(403).json({
      error: err instanceof Error ? err.message : 'No tienes acceso a esta sala.',
    });
  }
});

router.patch('/rooms/:roomId/settings', async (req: AuthRequest, res: Response) => {
  try {
    const state = await updatePartyRoomSettings(req.profile!.id, req.params.roomId, req.body || {});
    return res.json(state);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo actualizar la configuración.',
    });
  }
});

router.post('/rooms/:roomId/ready', async (req: AuthRequest, res: Response) => {
  try {
    const ready = typeof req.body?.ready === 'boolean' ? req.body.ready : undefined;
    const state = await togglePlayerReady(req.profile!.id, req.params.roomId, ready);
    return res.json(state);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo cambiar tu estado de preparación.',
    });
  }
});

router.post('/rooms/:roomId/start', async (req: AuthRequest, res: Response) => {
  try {
    const state = await startPartyMatch(req.profile!.id, req.params.roomId);
    return res.json(state);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo iniciar la partida.',
    });
  }
});

router.post('/rooms/:roomId/rematch', async (req: AuthRequest, res: Response) => {
  try {
    const state = await returnPartyRoomToLobby(req.profile!.id, req.params.roomId);
    return res.json(state);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo reiniciar la sala.',
    });
  }
});

router.post('/rooms/:roomId/leave', async (req: AuthRequest, res: Response) => {
  try {
    const result = await leavePartyRoom(req.profile!.id, req.params.roomId);
    return res.json(result);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Error al salir de la sala.',
    });
  }
});

router.post('/rooms/:roomId/kick', async (req: AuthRequest, res: Response) => {
  try {
    const targetUserId = String(req.body?.targetUserId || '');
    if (!targetUserId) return res.status(400).json({ error: 'Falta el usuario a expulsar.' });
    const result = await kickPartyPlayer(req.profile!.id, req.params.roomId, targetUserId);
    return res.json(result);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo expulsar al jugador.',
    });
  }
});

router.post('/rooms/:roomId/mute', async (req: AuthRequest, res: Response) => {
  try {
    const targetUserId = String(req.body?.targetUserId || '');
    if (!targetUserId) return res.status(400).json({ error: 'Falta el usuario.' });
    const result = await togglePartyPlayerVoiceMute(
      req.profile!.id,
      req.params.roomId,
      targetUserId,
      Boolean(req.body?.muted)
    );
    return res.json(result);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo cambiar el silencio de voz.',
    });
  }
});

router.post('/rooms/:roomId/action', async (req: AuthRequest, res: Response) => {
  try {
    const state = await submitPartyGameAction(req.profile!.id, req.params.roomId, req.body || {});
    return res.json(state);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo procesar la acción del juego.',
    });
  }
});

router.post('/rooms/:roomId/chat', async (req: AuthRequest, res: Response) => {
  try {
    const content = String(req.body?.content || '');
    const result = await sendPartyChatMessage(req.profile!.id, req.params.roomId, content);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo enviar el mensaje.',
    });
  }
});

router.post('/reports', async (req: AuthRequest, res: Response) => {
  try {
    const report = await createPartyReport(req.profile!.id, {
      roomId: req.body?.roomId,
      targetUserId: req.body?.targetUserId,
      targetType: req.body?.targetType || 'PROMPT',
      promptRef: req.body?.promptRef,
      reason: String(req.body?.reason || 'Contenido inapropiado'),
      details: req.body?.details,
    });
    return res.status(201).json({ ok: true, reportId: report.id });
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo registrar el reporte.',
    });
  }
});

router.get('/truth-or-lie/prompts', (_req: AuthRequest, res: Response) => {
  return res.json({
    prompts: TRUTH_OR_LIE_PROMPTS.map((p) => ({
      id: p.id,
      mode: p.mode,
      statement: p.statement,
      isTrue: p.isTrue,
    })),
  });
});

export default router;
