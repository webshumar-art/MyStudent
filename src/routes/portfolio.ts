import { Router } from 'express';
import { isAdminRole, requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { getMergedPlatformSettings } from '../services/platformSettings.ts';
import {
  addPortfolioItem,
  addVerifiedPortfolioSkill,
  createPortfolioShareLink,
  deletePortfolioItem,
  deletePortfolioProject,
  deletePortfolioSkill,
  getMyPortfolio,
  listDiscoverablePublicPortfolios,
  reportPortfolio,
  resolveSharedOrPublicPortfolio,
  revokePortfolioShareLink,
  savePortfolioProject,
  updatePortfolioSettings,
} from '../services/portfolio/PortfolioService.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

router.use(async (_req, res, next) => {
  try {
    const cfg = await getMergedPlatformSettings();
    if (cfg.modulesEnabled.portfolio === false) {
      return res.status(403).json({ error: 'MyStudent Portfolio está deshabilitado temporalmente.' });
    }
    next();
  } catch {
    next();
  }
});

router.get('/me', async (req: AuthRequest, res) => {
  try {
    const data = await getMyPortfolio(req.profile!.id);
    res.json(data);
  } catch (error) {
    console.error('GET /portfolio/me error:', error);
    res.status(500).json({ error: 'No se pudo cargar tu portfolio.' });
  }
});

router.get('/discover', async (req, res) => {
  try {
    const q = typeof req.query.search === 'string' ? req.query.search : '';
    const portfolios = await listDiscoverablePublicPortfolios(q);
    res.json({ portfolios });
  } catch (error) {
    res.status(500).json({ error: 'No se pudieron explorar los portfolios públicos.' });
  }
});

router.get('/view/:userId', async (req: AuthRequest, res) => {
  try {
    const data = await resolveSharedOrPublicPortfolio({
      targetUserId: req.params.userId,
      requesterId: req.profile!.id,
      isAdmin: isAdminRole(req.profile!.role),
    });
    res.json(data);
  } catch (error) {
    res.status(403).json({ error: error instanceof Error ? error.message : 'Acceso denegado.' });
  }
});

router.get('/shared/:token', async (req: AuthRequest, res) => {
  try {
    const data = await resolveSharedOrPublicPortfolio({
      token: req.params.token,
      requesterId: req.profile!.id,
      isAdmin: isAdminRole(req.profile!.role),
    });
    res.json(data);
  } catch (error) {
    res.status(404).json({ error: error instanceof Error ? error.message : 'Enlace inválido o expirado.' });
  }
});

router.put('/me', async (req: AuthRequest, res) => {
  try {
    const portfolio = await updatePortfolioSettings(req.profile!.id, req.body);
    res.json({ portfolio });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo actualizar el portfolio.' });
  }
});

router.post('/projects', async (req: AuthRequest, res) => {
  try {
    const project = await savePortfolioProject(req.profile!.id, req.body);
    res.status(201).json({ project });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo guardar el proyecto.' });
  }
});

router.put('/projects/:id', async (req: AuthRequest, res) => {
  try {
    const project = await savePortfolioProject(req.profile!.id, { ...req.body, id: req.params.id });
    res.json({ project });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo actualizar el proyecto.' });
  }
});

router.delete('/projects/:id', async (req: AuthRequest, res) => {
  try {
    const out = await deletePortfolioProject(req.profile!.id, req.params.id);
    res.json(out);
  } catch (error) {
    res.status(404).json({ error: 'Proyecto no encontrado.' });
  }
});

router.post('/items', async (req: AuthRequest, res) => {
  try {
    const item = await addPortfolioItem(req.profile!.id, req.body);
    res.status(201).json({ item });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo añadir el trabajo.' });
  }
});

router.delete('/items/:id', async (req: AuthRequest, res) => {
  try {
    const out = await deletePortfolioItem(req.profile!.id, req.params.id);
    res.json(out);
  } catch (error) {
    res.status(404).json({ error: 'Elemento no encontrado.' });
  }
});

router.post('/skills', async (req: AuthRequest, res) => {
  try {
    const skill = await addVerifiedPortfolioSkill(req.profile!.id, req.body);
    res.status(201).json({ skill });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo registrar la habilidad.' });
  }
});

router.delete('/skills/:id', async (req: AuthRequest, res) => {
  try {
    const out = await deletePortfolioSkill(req.profile!.id, req.params.id);
    res.json(out);
  } catch (error) {
    res.status(400).json({ error: 'No se pudo eliminar.' });
  }
});

router.post('/links', async (req: AuthRequest, res) => {
  try {
    const link = await createPortfolioShareLink(
      req.profile!.id,
      String(req.body.label || 'Enlace compartido'),
      req.body.expiresInDays ? Number(req.body.expiresInDays) : undefined
    );
    res.status(201).json({ link });
  } catch (error) {
    res.status(400).json({ error: 'No se pudo crear el enlace.' });
  }
});

router.post('/links/:id/revoke', async (req: AuthRequest, res) => {
  try {
    const link = await revokePortfolioShareLink(req.profile!.id, req.params.id);
    res.json({ link });
  } catch (error) {
    res.status(404).json({ error: 'Enlace no encontrado.' });
  }
});

router.post('/reports', async (req: AuthRequest, res) => {
  try {
    const report = await reportPortfolio(
      req.profile!.id,
      String(req.body.portfolioId || ''),
      String(req.body.reason || ''),
      String(req.body.details || '')
    );
    res.status(201).json({ report });
  } catch (error) {
    res.status(400).json({ error: 'No se pudo enviar el reporte.' });
  }
});

export default router;
