import { Router, type NextFunction, type Response } from 'express';
import { requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rate-limit.ts';
import {
  FAMILY_PERMISSION_LABELS,
  FamilyAccessError,
  isFamilyRole,
} from '../services/family/FamilySecurityService.ts';
import {
  createFamilyInvitation,
  getFamilyNotificationPreferences,
  getFamilyOverview,
  getStudentCalendarForFamily,
  getStudentGradesForFamily,
  getStudentPortalDashboard,
  getStudentProgressForFamily,
  getStudentSubjectsAndTopicsForFamily,
  listStudentFamilyInvitations,
  listStudentFamilyLinksAndLogs,
  previewFamilyInvitation,
  redeemFamilyInvitation,
  respondToFamilyLinkRequest,
  revokeFamilyInvitation,
  revokeFamilyLink,
  updateFamilyLinkPermissions,
  updateFamilyNotificationPreferences,
} from '../services/family/FamilyService.ts';
import {
  cancelGradePublication,
  createPublicationGroup,
  getStudentPublicationsOverview,
  updatePublicationGroup,
  upsertGradePublication,
} from '../services/family/GradePublicationService.ts';

const router = Router();

const previewLimiter = createRateLimiter({
  name: 'family-invite-preview',
  windowMs: 60 * 1000,
  maxRequests: 30,
});

const redeemLimiter = createRateLimiter({
  name: 'family-invite-redeem',
  windowMs: 15 * 60 * 1000,
  maxRequests: 12,
});

function handleFamilyError(res: Response, error: unknown, fallback: string) {
  if (error instanceof FamilyAccessError) {
    return res.status(error.status).json({ error: error.message, code: error.code });
  }
  console.error(fallback, error);
  return res.status(500).json({ error: fallback });
}

function requireStudentSide(req: AuthRequest, res: Response, next: NextFunction) {
  if (isFamilyRole(req.profile?.role)) {
    return res.status(403).json({
      error: 'Las cuentas familiares son de solo lectura y no pueden gestionar datos del estudiante.',
      code: 'FAMILY_READ_ONLY',
    });
  }
  return next();
}

// Public safe preview of a family invitation token/code (zero student PII or academic data)
router.get('/invitations/preview', previewLimiter, async (req, res) => {
  try {
    const codeOrToken = String(req.query.code || req.query.token || '').trim();
    const preview = await previewFamilyInvitation(codeOrToken);
    res.json(preview);
  } catch (error) {
    handleFamilyError(res, error, 'No se pudo comprobar la invitación familiar.');
  }
});

// All remaining Family endpoints require authenticated session
router.use(requireAuth);

// Metadata dictionary for permission UI
router.get('/permissions/catalog', (_req, res) => {
  res.json({ permissions: FAMILY_PERMISSION_LABELS });
});

// ==================== STUDENT FAMILY SETTINGS & LINK MANAGEMENT ====================

router.get('/invitations', requireOnboarded, requireStudentSide, async (req: AuthRequest, res) => {
  try {
    const invitations = await listStudentFamilyInvitations(req.profile!.id);
    res.json({ invitations });
  } catch (error) {
    handleFamilyError(res, error, 'No se pudieron obtener las invitaciones familiares.');
  }
});

router.post('/invitations', requireOnboarded, requireStudentSide, async (req: AuthRequest, res) => {
  try {
    const result = await createFamilyInvitation(req.profile!.id, {
      inviteKind: req.body?.inviteKind === 'LINK' ? 'LINK' : 'CODE',
      expiresInHours: req.body?.expiresInHours ? Number(req.body.expiresInHours) : 72,
      relationshipHint: req.body?.relationshipHint,
    });
    res.status(201).json(result);
  } catch (error) {
    handleFamilyError(res, error, 'No se pudo crear la invitación familiar.');
  }
});

router.delete(
  '/invitations/:id',
  requireOnboarded,
  requireStudentSide,
  async (req: AuthRequest, res) => {
    try {
      const updated = await revokeFamilyInvitation(req.profile!.id, req.params.id);
      res.json({ invitation: updated });
    } catch (error) {
      handleFamilyError(res, error, 'No se pudo revocar la invitación.');
    }
  }
);

router.get(
  '/student/overview',
  requireOnboarded,
  requireStudentSide,
  async (req: AuthRequest, res) => {
    try {
      const data = await listStudentFamilyLinksAndLogs(req.profile!.id);
      res.json(data);
    } catch (error) {
      handleFamilyError(res, error, 'No se pudo cargar la configuración de familia.');
    }
  }
);

router.post(
  '/links/:linkId/respond',
  requireOnboarded,
  requireStudentSide,
  async (req: AuthRequest, res) => {
    try {
      const decision = req.body?.decision === 'reject' ? 'reject' : 'accept';
      const result = await respondToFamilyLinkRequest(
        req.profile!.id,
        req.params.linkId,
        decision,
        req.body?.permissions
      );
      res.json(result);
    } catch (error) {
      handleFamilyError(res, error, 'No se pudo responder a la solicitud familiar.');
    }
  }
);

router.patch(
  '/links/:linkId/permissions',
  requireOnboarded,
  requireStudentSide,
  async (req: AuthRequest, res) => {
    try {
      const permissions = await updateFamilyLinkPermissions(
        req.profile!.id,
        req.params.linkId,
        req.body?.permissions || req.body || {}
      );
      res.json({ permissions });
    } catch (error) {
      handleFamilyError(res, error, 'No se pudieron actualizar los permisos del familiar.');
    }
  }
);

// ==================== GRADE PUBLICATIONS (STUDENT CONTROLLED) ====================

router.get('/publications', requireOnboarded, requireStudentSide, async (req: AuthRequest, res) => {
  try {
    const overview = await getStudentPublicationsOverview(req.profile!.id);
    res.json(overview);
  } catch (error) {
    handleFamilyError(res, error, 'No se pudo cargar la gestión de publicaciones.');
  }
});

router.put(
  '/publications/grades/:gradeId',
  requireOnboarded,
  requireStudentSide,
  async (req: AuthRequest, res) => {
    try {
      const publication = await upsertGradePublication(req.profile!.id, req.params.gradeId, {
        publicationType: req.body?.publicationType,
        scheduledAt: req.body?.scheduledAt,
        timezone: req.body?.timezone,
        groupId: req.body?.groupId,
      });
      res.json({ publication });
    } catch (error) {
      handleFamilyError(res, error, 'No se pudo actualizar la publicación de la calificación.');
    }
  }
);

router.post(
  '/publications/grades/:gradeId/cancel',
  requireOnboarded,
  requireStudentSide,
  async (req: AuthRequest, res) => {
    try {
      const publication = await cancelGradePublication(req.profile!.id, req.params.gradeId);
      res.json({ publication });
    } catch (error) {
      handleFamilyError(res, error, 'No se pudo cancelar la publicación.');
    }
  }
);

router.post(
  '/publications/groups',
  requireOnboarded,
  requireStudentSide,
  async (req: AuthRequest, res) => {
    try {
      const result = await createPublicationGroup(req.profile!.id, {
        title: req.body?.title,
        description: req.body?.description,
        publicationType: req.body?.publicationType,
        scheduledAt: req.body?.scheduledAt,
        timezone: req.body?.timezone,
        gradeIds: Array.isArray(req.body?.gradeIds) ? req.body.gradeIds : undefined,
        term: req.body?.term ? Number(req.body.term) : undefined,
        subjectId: req.body?.subjectId || undefined,
      });
      res.status(201).json(result);
    } catch (error) {
      handleFamilyError(res, error, 'No se pudo crear el lote de publicación.');
    }
  }
);

router.patch(
  '/publications/groups/:groupId',
  requireOnboarded,
  requireStudentSide,
  async (req: AuthRequest, res) => {
    try {
      const group = await updatePublicationGroup(req.profile!.id, req.params.groupId, {
        title: req.body?.title,
        description: req.body?.description,
        publicationType: req.body?.publicationType,
        scheduledAt: req.body?.scheduledAt,
        timezone: req.body?.timezone,
        action: req.body?.action,
      });
      res.json({ group });
    } catch (error) {
      handleFamilyError(res, error, 'No se pudo actualizar el grupo de publicación.');
    }
  }
);

// ==================== INVITATION REDEMPTION & SHARED LINK REVOKE ====================

// Allowed during onboarding too (so a new parent can redeem invite right as they enter)
router.post('/invitations/redeem', redeemLimiter, async (req: AuthRequest, res) => {
  try {
    const result = await redeemFamilyInvitation(req.profile!.id, {
      codeOrToken: String(req.body?.code || req.body?.token || req.body?.codeOrToken || ''),
      relationshipType: req.body?.relationshipType,
      minorConsentAcknowledged: Boolean(req.body?.minorConsentAcknowledged),
      consentLegalBasis: req.body?.consentLegalBasis,
    });
    res.status(201).json(result);
  } catch (error) {
    handleFamilyError(res, error, 'No se pudo procesar la invitación familiar.');
  }
});

router.delete('/links/:linkId', requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const updated = await revokeFamilyLink(req.profile!.id, req.params.linkId);
    res.json({ link: updated });
  } catch (error) {
    handleFamilyError(res, error, 'No se pudo desvincular el acceso familiar.');
  }
});

// ==================== FAMILY PORTAL (STRICT READ-ONLY) ====================

router.get('/portal/overview', requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const overview = await getFamilyOverview(req.profile!.id);
    res.json(overview);
  } catch (error) {
    handleFamilyError(res, error, 'No se pudo cargar el portal familiar.');
  }
});

router.get('/portal/students/:studentId/dashboard', requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const data = await getStudentPortalDashboard(req.profile!.id, req.params.studentId);
    res.json(data);
  } catch (error) {
    handleFamilyError(res, error, 'No se pudo cargar el resumen del estudiante.');
  }
});

router.get('/portal/students/:studentId/grades', requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const data = await getStudentGradesForFamily(req.profile!.id, req.params.studentId);
    res.json(data);
  } catch (error) {
    handleFamilyError(res, error, 'No se pudieron consultar las calificaciones autorizadas.');
  }
});

router.get('/portal/students/:studentId/subjects', requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const data = await getStudentSubjectsAndTopicsForFamily(req.profile!.id, req.params.studentId);
    res.json(data);
  } catch (error) {
    handleFamilyError(res, error, 'No se pudieron consultar las asignaturas y temas.');
  }
});

router.get('/portal/students/:studentId/progress', requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const data = await getStudentProgressForFamily(req.profile!.id, req.params.studentId);
    res.json(data);
  } catch (error) {
    handleFamilyError(res, error, 'No se pudo consultar el progreso académico.');
  }
});

router.get('/portal/students/:studentId/calendar', requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const data = await getStudentCalendarForFamily(req.profile!.id, req.params.studentId);
    res.json(data);
  } catch (error) {
    handleFamilyError(res, error, 'No se pudo consultar el calendario académico.');
  }
});

// ==================== FAMILY NOTIFICATION PREFERENCES ====================

router.get('/notification-preferences', async (req: AuthRequest, res) => {
  try {
    const preferences = await getFamilyNotificationPreferences(req.profile!.id);
    res.json({ preferences });
  } catch (error) {
    handleFamilyError(res, error, 'No se pudieron cargar las preferencias de notificación.');
  }
});

router.put('/notification-preferences', async (req: AuthRequest, res) => {
  try {
    const preferences = await updateFamilyNotificationPreferences(req.profile!.id, req.body || {});
    res.json({ preferences });
  } catch (error) {
    handleFamilyError(res, error, 'No se pudieron guardar las preferencias de notificación.');
  }
});

export default router;
