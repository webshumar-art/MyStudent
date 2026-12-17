import { Router } from 'express';
import { requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { getMergedPlatformSettings } from '../services/platformSettings.ts';
import {
  claimSeasonReward,
  equipSeasonCosmetic,
  getSeasonsHubOverview,
  submitSeasonProposal,
  updateMySeasonProposal,
  withdrawMySeasonProposal,
} from '../services/seasons/SeasonsService.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

router.use(async (_req, res, next) => {
  try {
    const cfg = await getMergedPlatformSettings();
    if (cfg.modulesEnabled.seasons === false) {
      return res.status(403).json({ error: 'MyStudent Seasons está deshabilitado temporalmente.' });
    }
    next();
  } catch {
    next();
  }
});

router.get('/overview', async (req: AuthRequest, res) => {
  try {
    const overview = await getSeasonsHubOverview(req.profile!.id);
    res.json(overview);
  } catch (error) {
    console.error('GET /seasons/overview error:', error);
    res.status(500).json({ error: 'No se pudo cargar MyStudent Seasons.' });
  }
});

router.post('/rewards/:id/claim', async (req: AuthRequest, res) => {
  try {
    const result = await claimSeasonReward(req.profile!.id, req.params.id);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo reclamar la recompensa.' });
  }
});

router.post('/rewards/:id/equip', async (req: AuthRequest, res) => {
  try {
    const out = await equipSeasonCosmetic(req.profile!.id, req.params.id);
    res.json(out);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo equipar el cosmético.' });
  }
});

router.post('/proposals', async (req: AuthRequest, res) => {
  try {
    const proposal = await submitSeasonProposal(req.profile!.id, req.body || {});
    res.status(201).json({ proposal });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo enviar tu propuesta.' });
  }
});

router.put('/proposals/:id', async (req: AuthRequest, res) => {
  try {
    const proposal = await updateMySeasonProposal(req.profile!.id, req.params.id, req.body || {});
    res.json({ proposal });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo actualizar la propuesta.' });
  }
});

router.delete('/proposals/:id', async (req: AuthRequest, res) => {
  try {
    const out = await withdrawMySeasonProposal(req.profile!.id, req.params.id);
    res.json(out);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo retirar la propuesta.' });
  }
});

export default router;
