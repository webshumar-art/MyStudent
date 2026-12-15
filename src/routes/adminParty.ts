import { Router, type Response } from 'express';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import {
  forceClosePartyRoom,
  forceFinishPartyMatch,
  getPartyAdminDashboard,
  getPartyAdminEconomy,
  getPartyAdminGlobalConfig,
  getPartyAdminPlayerDetail,
  getPartyAdminRoomDetail,
  grantManualPartyEconomyAdjustment,
  issuePartySanction,
  listPartyAdminGames,
  listPartyAdminLogs,
  listPartyAdminModeration,
  listPartyAdminRooms,
  resolvePartyReport,
  revokePartySanction,
  searchPartyAdminPlayers,
  updatePartyAdminGame,
  updatePartyAdminGlobalConfig,
  updatePartyCosmeticItem,
  upsertPartyRewardRule,
} from '../services/party/PartyAdminService.ts';
import type { PartySanctionType } from '../types/party.ts';

const router = Router();

// Strictly protect EVERY endpoint under /api/admin/party with verified auth + staff RBAC
router.use(requireAuth, requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']));

// 3.1 Dashboard general
router.get('/dashboard', async (req: AuthRequest, res: Response) => {
  try {
    const periodDays = Number(req.query.days || 30);
    const data = await getPartyAdminDashboard(periodDays);
    return res.json(data);
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudo cargar el dashboard de Party.',
    });
  }
});

// 3.2 Gestión de minijuegos
router.get('/games', async (_req: AuthRequest, res: Response) => {
  try {
    const games = await listPartyAdminGames();
    return res.json({ games });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudieron cargar los minijuegos.',
    });
  }
});

router.patch(
  '/games/:gameType',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res: Response) => {
    try {
      const updated = await updatePartyAdminGame(
        { id: req.profile!.id, role: req.profile!.role },
        req.params.gameType,
        req.body || {},
        req
      );
      return res.json({ game: updated });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo actualizar el minijuego.',
      });
    }
  }
);

// 3.3 Gestión de salas y partidas
router.get('/rooms', async (req: AuthRequest, res: Response) => {
  try {
    const rooms = await listPartyAdminRooms({
      status: String(req.query.status || 'ALL'),
      visibility: String(req.query.visibility || 'ALL'),
      q: String(req.query.q || ''),
    });
    return res.json({ rooms });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudieron listar las salas de Party.',
    });
  }
});

router.get('/rooms/:roomId', async (req: AuthRequest, res: Response) => {
  try {
    const detail = await getPartyAdminRoomDetail(req.params.roomId);
    return res.json(detail);
  } catch (err) {
    return res.status(404).json({
      error: err instanceof Error ? err.message : 'Sala Party no encontrada.',
    });
  }
});

router.post(
  '/rooms/:roomId/close',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await forceClosePartyRoom(
        { id: req.profile!.id, role: req.profile!.role },
        req.params.roomId,
        String(req.body?.reason || ''),
        req
      );
      return res.json(result);
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo cerrar la sala.',
      });
    }
  }
);

router.post(
  '/rooms/:roomId/finish',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await forceFinishPartyMatch(
        { id: req.profile!.id, role: req.profile!.role },
        req.params.roomId,
        String(req.body?.reason || ''),
        req
      );
      return res.json(result);
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo finalizar la partida.',
      });
    }
  }
);

// 3.4 Gestión de jugadores y sanciones
router.get('/players', async (req: AuthRequest, res: Response) => {
  try {
    const players = await searchPartyAdminPlayers(String(req.query.q || ''));
    return res.json({ players });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudieron buscar jugadores.',
    });
  }
});

router.get('/players/:userId', async (req: AuthRequest, res: Response) => {
  try {
    const detail = await getPartyAdminPlayerDetail(req.params.userId);
    return res.json(detail);
  } catch (err) {
    return res.status(404).json({
      error: err instanceof Error ? err.message : 'Jugador no encontrado.',
    });
  }
});

router.post(
  '/players/:userId/sanctions',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res: Response) => {
    try {
      const sanctionType = String(req.body?.sanctionType || '') as PartySanctionType;
      if (sanctionType === 'PARTY_SUSPENSION' && req.profile!.role === 'MODERATOR') {
        return res.status(403).json({
          error: 'Solo ADMIN o SUPERADMIN pueden aplicar suspensiones completas de Party.',
        });
      }
      const created = await issuePartySanction(
        { id: req.profile!.id, role: req.profile!.role },
        {
          userId: req.params.userId,
          sanctionType,
          reason: String(req.body?.reason || ''),
          details: req.body?.details,
          durationHours: req.body?.durationHours ? Number(req.body.durationHours) : null,
        },
        req
      );
      return res.status(201).json({ sanction: created });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo aplicar la sanción.',
      });
    }
  }
);

router.post(
  '/sanctions/:sanctionId/revoke',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res: Response) => {
    try {
      const updated = await revokePartySanction(
        { id: req.profile!.id, role: req.profile!.role },
        req.params.sanctionId,
        String(req.body?.reason || ''),
        req
      );
      return res.json({ sanction: updated });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo revocar la sanción.',
      });
    }
  }
);

// 3.5 Moderación y seguridad
router.get('/moderation', async (req: AuthRequest, res: Response) => {
  try {
    const status = String(req.query.status || 'ALL').toUpperCase();
    const data = await listPartyAdminModeration(status);
    return res.json(data);
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudo cargar moderación de Party.',
    });
  }
});

router.patch(
  '/reports/:reportId',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res: Response) => {
    try {
      const status = String(req.body?.status || '').toUpperCase() as
        | 'IN_REVIEW'
        | 'RESOLVED'
        | 'DISMISSED';
      if (!['IN_REVIEW', 'RESOLVED', 'DISMISSED'].includes(status)) {
        return res.status(400).json({ error: 'Estado de reporte inválido.' });
      }
      if (req.body?.sanctionType === 'PARTY_SUSPENSION' && req.profile!.role === 'MODERATOR') {
        return res.status(403).json({
          error: 'Solo ADMIN o SUPERADMIN pueden aplicar suspensiones completas de Party.',
        });
      }
      const updated = await resolvePartyReport(
        { id: req.profile!.id, role: req.profile!.role },
        req.params.reportId,
        {
          status,
          resolutionNote: req.body?.resolutionNote,
          sanctionType: req.body?.sanctionType,
          sanctionDurationHours: req.body?.sanctionDurationHours
            ? Number(req.body.sanctionDurationHours)
            : undefined,
          closeRoom: Boolean(req.body?.closeRoom),
        },
        req
      );
      return res.json({ report: updated });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo actualizar el reporte.',
      });
    }
  }
);

// 3.6 Recompensas y progresión
router.get('/economy', async (_req: AuthRequest, res: Response) => {
  try {
    const data = await getPartyAdminEconomy();
    return res.json(data);
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudo cargar economía de Party.',
    });
  }
});

router.post(
  '/economy/rules',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res: Response) => {
    try {
      const rule = await upsertPartyRewardRule(
        { id: req.profile!.id, role: req.profile!.role },
        req.body || {},
        req
      );
      return res.json({ rule });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo guardar la regla de recompensa.',
      });
    }
  }
);

router.patch(
  '/economy/cosmetics/:idOrSlug',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res: Response) => {
    try {
      const cosmetic = await updatePartyCosmeticItem(
        { id: req.profile!.id, role: req.profile!.role },
        req.params.idOrSlug,
        req.body || {},
        req
      );
      return res.json({ cosmetic });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo actualizar el cosmético.',
      });
    }
  }
);

router.post(
  '/economy/adjust',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await grantManualPartyEconomyAdjustment(
        { id: req.profile!.id, role: req.profile!.role },
        {
          userId: String(req.body?.userId || ''),
          coinsDelta: Number(req.body?.coinsDelta || 0),
          xpDelta: Number(req.body?.xpDelta || 0),
          reason: String(req.body?.reason || ''),
        },
        req
      );
      return res.json(result);
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo registrar el ajuste económico.',
      });
    }
  }
);

// 3.7 Configuración global
router.get('/config', async (_req: AuthRequest, res: Response) => {
  try {
    const config = await getPartyAdminGlobalConfig();
    return res.json({ config });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudo cargar la configuración de Party.',
    });
  }
});

router.patch(
  '/config',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res: Response) => {
    try {
      const config = await updatePartyAdminGlobalConfig(
        { id: req.profile!.id, role: req.profile!.role },
        req.body || {},
        req
      );
      return res.json({ config });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'No se pudo guardar la configuración global.',
      });
    }
  }
);

// 3.8 Registros y auditoría (solo lectura, inmutable)
router.get('/logs', async (req: AuthRequest, res: Response) => {
  try {
    const data = await listPartyAdminLogs({
      category: String(req.query.category || 'ALL'),
      severity: String(req.query.severity || 'ALL'),
      gameType: String(req.query.gameType || 'ALL'),
      q: String(req.query.q || ''),
    });
    return res.json(data);
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudieron cargar los registros de Party.',
    });
  }
});

export default router;
