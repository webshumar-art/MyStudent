import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { exchangeResources } from '../db/schema.ts';
import { isAdminRole, requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { getMergedPlatformSettings } from '../services/platformSettings.ts';
import {
  addExchangeComment,
  createExchangeCollection,
  createExchangeResource,
  deleteExchangeCollection,
  getExchangeExplorer,
  getExchangeResourceDetail,
  rateExchangeResource,
  recordResourceDownload,
  reportExchangeResource,
  toggleExchangeFavorite,
  toggleResourceInCollection,
  updateExchangeResource,
} from '../services/resourceExchange/ResourceExchangeService.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

router.use(async (_req, res, next) => {
  try {
    const cfg = await getMergedPlatformSettings();
    if (cfg.modulesEnabled.resourceExchange === false) {
      return res.status(403).json({ error: 'Resource Exchange está deshabilitado temporalmente.' });
    }
    next();
  } catch {
    next();
  }
});

router.get('/explorer', async (req: AuthRequest, res) => {
  try {
    const data = await getExchangeExplorer({
      userId: req.profile!.id,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      categoryId: typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined,
      resourceType: typeof req.query.resourceType === 'string' ? req.query.resourceType : undefined,
      subject: typeof req.query.subject === 'string' ? req.query.subject : undefined,
      educationLevel: typeof req.query.educationLevel === 'string' ? req.query.educationLevel : undefined,
      sort: typeof req.query.sort === 'string' ? req.query.sort : 'recent',
      scope: typeof req.query.scope === 'string' ? req.query.scope : 'all',
    });
    res.json(data);
  } catch (error) {
    console.error('GET /resource-exchange/explorer error:', error);
    res.status(500).json({ error: 'No se pudo cargar la biblioteca compartida.' });
  }
});

router.post('/resources', async (req: AuthRequest, res) => {
  try {
    const resource = await createExchangeResource(req.profile!.id, req.body);
    res.status(201).json({ resource });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo publicar el recurso.' });
  }
});

router.get('/resources/:id', async (req: AuthRequest, res) => {
  try {
    const detail = await getExchangeResourceDetail(req.params.id, req.profile!.id);
    res.json(detail);
  } catch (error) {
    res.status(404).json({ error: error instanceof Error ? error.message : 'Recurso no encontrado.' });
  }
});

router.put('/resources/:id', async (req: AuthRequest, res) => {
  try {
    const resource = await updateExchangeResource(
      req.profile!.id,
      req.params.id,
      req.body || {},
      isAdminRole(req.profile!.role)
    );
    res.json({ resource });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo actualizar el recurso.' });
  }
});

router.delete('/resources/:id', async (req: AuthRequest, res) => {
  try {
    const isAdmin = isAdminRole(req.profile!.role);
    const [deleted] = await db
      .delete(exchangeResources)
      .where(
        isAdmin
          ? eq(exchangeResources.id, req.params.id)
          : and(eq(exchangeResources.id, req.params.id), eq(exchangeResources.authorId, req.profile!.id))
      )
      .returning({ id: exchangeResources.id });
    if (!deleted) return res.status(404).json({ error: 'Recurso no encontrado o sin permisos.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    res.status(500).json({ error: 'No se pudo eliminar el recurso.' });
  }
});

router.post('/resources/:id/download', async (req, res) => {
  try {
    const out = await recordResourceDownload(req.params.id);
    res.json(out || { ok: true });
  } catch (error) {
    res.status(400).json({ error: 'No se pudo registrar la descarga.' });
  }
});

router.post('/resources/:id/favorite', async (req: AuthRequest, res) => {
  try {
    const out = await toggleExchangeFavorite(req.profile!.id, req.params.id);
    res.json(out);
  } catch (error) {
    res.status(400).json({ error: 'No se pudo actualizar favorito.' });
  }
});

router.post('/resources/:id/rate', async (req: AuthRequest, res) => {
  try {
    const out = await rateExchangeResource(req.profile!.id, req.params.id, Number(req.body.rating || 5));
    res.json(out);
  } catch (error) {
    res.status(400).json({ error: 'No se pudo valorar el recurso.' });
  }
});

router.post('/resources/:id/comments', async (req: AuthRequest, res) => {
  try {
    const comment = await addExchangeComment(req.profile!.id, req.params.id, String(req.body.body || ''));
    res.status(201).json({ comment });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo comentar.' });
  }
});

router.post('/collections', async (req: AuthRequest, res) => {
  try {
    const collection = await createExchangeCollection(
      req.profile!.id,
      String(req.body.name || ''),
      String(req.body.description || ''),
      String(req.body.color || '#2563EB')
    );
    res.status(201).json({ collection });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo crear la colección.' });
  }
});

router.post('/collections/:id/toggle', async (req: AuthRequest, res) => {
  try {
    const out = await toggleResourceInCollection(
      req.profile!.id,
      req.params.id,
      String(req.body.resourceId || '')
    );
    res.json(out);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo guardar en colección.' });
  }
});

router.delete('/collections/:id', async (req: AuthRequest, res) => {
  try {
    const out = await deleteExchangeCollection(req.profile!.id, req.params.id);
    res.json(out);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'No se pudo eliminar la colección.' });
  }
});

router.post('/reports', async (req: AuthRequest, res) => {
  try {
    const report = await reportExchangeResource(
      req.profile!.id,
      String(req.body.resourceId || ''),
      String(req.body.reason || ''),
      String(req.body.details || '')
    );
    res.status(201).json({ report });
  } catch (error) {
    res.status(400).json({ error: 'No se pudo enviar el reporte.' });
  }
});

export default router;
