import { Router } from 'express';
import { requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { getMergedPlatformSettings } from '../services/platformSettings.ts';
import { claimMissionReward, getDynamicMissionsOverview } from '../services/missions/MissionsService.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

router.use(async (_req, res, next) => {
  try {
    const cfg = await getMergedPlatformSettings();
    if (cfg.modulesEnabled.missions === false) {
      return res.status(403).json({ error: 'El módulo de Misiones está deshabilitado temporalmente.' });
    }
    next();
  } catch {
    next();
  }
});

router.get('/overview', async (req: AuthRequest, res) => {
  try {
    const data = await getDynamicMissionsOverview(req.profile!.id);
    res.json(data);
  } catch (error) {
    console.error('GET /missions/overview error:', error);
    res.status(500).json({ error: 'No se pudieron cargar tus misiones dinámicas.' });
  }
});

router.post('/:id/claim', async (req: AuthRequest, res) => {
  try {
    const periodKey = typeof req.body.periodKey === 'string' ? req.body.periodKey : undefined;
    const result = await claimMissionReward(req.profile!.id, req.params.id, periodKey);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo reclamar la recompensa.' });
  }
});

export default router;
