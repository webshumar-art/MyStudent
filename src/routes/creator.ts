import { Router, type Response, type NextFunction } from 'express';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  creatorApplications,
  creatorEvents,
  creatorFeaturedPosts,
  creatorInvitations,
  creatorMemberships,
  creatorSuggestions,
  posts,
  profiles,
} from '../db/schema.ts';
import { requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rate-limit.ts';
import {
  buildCreatorHubPayload,
  getFeaturedCommunityHighlights,
  notifyAdminTeam,
  notifyCreatorUsers,
  recordCreatorAudit,
  recordCreatorPromoVisit,
  sanitizeSocialLinks,
  sanitizeText,
} from '../services/creator/CreatorService.ts';
import {
  CREATOR_PROGRAM_TERMS_SUMMARY,
  CREATOR_RANK_LIST,
  CREATOR_TERMS_VERSION,
  getCreatorRankDefinition,
} from '../services/creator/ranks.ts';

const router = Router();

const promoVisitLimiter = createRateLimiter({
  name: 'creator-promo-visit',
  windowMs: 60 * 1000,
  maxRequests: 40,
});

const applyLimiter = createRateLimiter({
  name: 'creator-apply',
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
});

function getClientIp(req: AuthRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  const raw =
    (Array.isArray(forwarded) ? forwarded[0] : String(forwarded || '').split(',')[0]) ||
    req.socket?.remoteAddress ||
    'unknown';
  return raw.trim();
}

// ==================== PUBLIC / SAFE ENDPOINTS ====================
router.get('/program-info', (_req, res) => {
  res.json({
    ranks: CREATOR_RANK_LIST,
    termsVersion: CREATOR_TERMS_VERSION,
    termsSummary: CREATOR_PROGRAM_TERMS_SUMMARY,
  });
});

router.post('/promo/visit', promoVisitLimiter, async (req, res) => {
  try {
    if (!isDatabaseConfigured()) return res.json({ matched: false });
    const codeOrToken = sanitizeText(req.body?.code || req.body?.token, 120);
    const sourcePath = sanitizeText(req.body?.sourcePath || '/', 160);
    if (!codeOrToken) return res.json({ matched: false });

    const ip = getClientIp(req as AuthRequest);
    const ua = String(req.headers['user-agent'] || '');
    const result = await recordCreatorPromoVisit({
      codeOrToken,
      ip,
      userAgent: ua,
      sourcePath,
    });
    res.json(result);
  } catch (err) {
    console.error('POST /creator/promo/visit error:', err);
    res.json({ matched: false });
  }
});

router.get('/invitations/preview/:token', async (req, res) => {
  try {
    if (!isDatabaseConfigured()) {
      return res.status(404).json({ valid: false, reason: 'Base de datos no configurada.' });
    }
    const token = sanitizeText(req.params.token, 120);
    if (!token) return res.status(400).json({ valid: false, reason: 'Invitación no válida.' });

    const [inv] = await db
      .select()
      .from(creatorInvitations)
      .where(or(eq(creatorInvitations.token, token), sql`upper(${creatorInvitations.code}) = ${token.toUpperCase()}`))
      .limit(1);

    if (!inv) {
      return res.status(404).json({ valid: false, reason: 'Invitación de creador no encontrada.' });
    }
    if (inv.status === 'REVOKED') {
      return res.json({ valid: false, reason: 'Esta invitación ha sido revocada por administración.' });
    }
    if (inv.status === 'ACCEPTED') {
      return res.json({ valid: false, reason: 'Esta invitación ya fue utilizada.' });
    }
    if (inv.expiresAt && new Date(inv.expiresAt) <= new Date()) {
      return res.json({ valid: false, reason: 'Esta invitación ha caducado.' });
    }

    // Never leak internal notes, invited emails, or grant privileges prior to auth + approval
    res.json({
      valid: true,
      inviteTargetType: inv.inviteTargetType,
      invitedName: inv.invitedName || null,
      note: inv.note || '',
      requiresAuthAndApproval: true,
    });
  } catch (err) {
    console.error('GET /creator/invitations/preview error:', err);
    res.status(500).json({ valid: false, reason: 'No se pudo comprobar la invitación.' });
  }
});

// ==================== AUTHENTICATED USER ENDPOINTS ====================
router.use(requireAuth, requireOnboarded);

router.get('/featured-feed', async (_req: AuthRequest, res) => {
  try {
    const items = await getFeaturedCommunityHighlights(6);
    res.json({ featuredPosts: items });
  } catch (err) {
    console.error('GET /creator/featured-feed error:', err);
    res.status(500).json({ error: 'No se pudo cargar el contenido destacado.' });
  }
});

router.get('/me', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [apps, memRows, pendingInvites] = await Promise.all([
      db
        .select({
          id: creatorApplications.id,
          invitationId: creatorApplications.invitationId,
          creatorName: creatorApplications.creatorName,
          applicantUsername: creatorApplications.applicantUsername,
          contactEmail: creatorApplications.contactEmail,
          socialLinksJson: creatorApplications.socialLinksJson,
          contentTopic: creatorApplications.contentTopic,
          bio: creatorApplications.bio,
          approxAudience: creatorApplications.approxAudience,
          collaborationProposal: creatorApplications.collaborationProposal,
          termsAccepted: creatorApplications.termsAccepted,
          termsVersion: creatorApplications.termsVersion,
          status: creatorApplications.status,
          publicFeedback: creatorApplications.publicFeedback,
          submittedAt: creatorApplications.submittedAt,
          reviewedAt: creatorApplications.reviewedAt,
          createdAt: creatorApplications.createdAt,
        })
        .from(creatorApplications)
        .where(eq(creatorApplications.userId, userId))
        .orderBy(desc(creatorApplications.createdAt))
        .limit(10),
      db
        .select()
        .from(creatorMemberships)
        .where(eq(creatorMemberships.userId, userId))
        .limit(1),
      db
        .select({
          id: creatorInvitations.id,
          code: creatorInvitations.code,
          token: creatorInvitations.token,
          inviteTargetType: creatorInvitations.inviteTargetType,
          invitedName: creatorInvitations.invitedName,
          note: creatorInvitations.note,
          status: creatorInvitations.status,
          expiresAt: creatorInvitations.expiresAt,
          createdAt: creatorInvitations.createdAt,
        })
        .from(creatorInvitations)
        .where(
          and(
            eq(creatorInvitations.invitedUserId, userId),
            eq(creatorInvitations.status, 'PENDING')
          )
        )
        .orderBy(desc(creatorInvitations.createdAt)),
    ]);

    const mem = memRows[0] || null;
    const safeMembership = mem
      ? {
          userId: mem.userId,
          rank: mem.rank,
          status: mem.status,
          promoCode: mem.promoCode,
          shareToken: mem.shareToken,
          termsAcceptedAt: mem.termsAcceptedAt,
          termsVersion: mem.termsVersion,
          acceptedTermsSummary: mem.acceptedTermsSummary,
          joinedAt: mem.joinedAt,
          suspendedAt: mem.suspendedAt,
          endedAt: mem.endedAt,
          suspensionReason: mem.suspensionReason,
        }
      : null;

    res.json({
      ranks: CREATOR_RANK_LIST,
      termsVersion: CREATOR_TERMS_VERSION,
      termsSummary: CREATOR_PROGRAM_TERMS_SUMMARY,
      membership: safeMembership,
      rankDefinition: mem ? getCreatorRankDefinition(mem.rank) : null,
      applications: apps,
      activeApplication:
        apps.find((a) => a.status === 'PENDING' || a.status === 'IN_REVIEW') || null,
      pendingInvitations: pendingInvites.filter(
        (i) => !i.expiresAt || new Date(i.expiresAt) > new Date()
      ),
    });
  } catch (err) {
    console.error('GET /creator/me error:', err);
    res.status(500).json({ error: 'No se pudo cargar tu estado en el Creator Program.' });
  }
});

router.post('/applications', applyLimiter, async (req: AuthRequest, res) => {
  try {
    const p = req.profile!;
    if (p.under14AccessLocked) {
      return res.status(403).json({
        error: 'Las cuentas protegidas para menores de 14 años no pueden solicitar acceso comercial/creador.',
      });
    }

    const [activeMem] = await db
      .select()
      .from(creatorMemberships)
      .where(eq(creatorMemberships.userId, p.id))
      .limit(1);

    if (activeMem?.status === 'ACTIVE') {
      return res.status(409).json({ error: 'Ya formas parte activa del MyStudent Creator Program.' });
    }
    if (activeMem?.status === 'SUSPENDED') {
      return res.status(403).json({
        error: 'Tu colaboración está actualmente suspendida. Contacta con administración o soporte.',
      });
    }

    const existingActive = await db
      .select({ id: creatorApplications.id })
      .from(creatorApplications)
      .where(
        and(
          eq(creatorApplications.userId, p.id),
          inArray(creatorApplications.status, ['PENDING', 'IN_REVIEW'])
        )
      )
      .limit(1);

    if (existingActive.length > 0) {
      return res.status(409).json({
        error: 'Ya tienes una solicitud activa en curso. Puedes consultarla o retirarla antes de enviar otra.',
      });
    }

    const creatorName = sanitizeText(req.body?.creatorName || p.displayName, 100);
    const contactEmail = sanitizeText(req.body?.contactEmail || p.email, 140);
    const contentTopic = sanitizeText(req.body?.contentTopic, 140);
    const bio = sanitizeText(req.body?.bio, 1000);
    const approxAudience = sanitizeText(req.body?.approxAudience, 100);
    const collaborationProposal = sanitizeText(req.body?.collaborationProposal, 1600);
    const termsAccepted = Boolean(req.body?.termsAccepted);
    const socialLinks = sanitizeSocialLinks(req.body?.socialLinks);

    if (!creatorName || creatorName.length < 2) {
      return res.status(400).json({ error: 'Indica tu nombre de creador (mínimo 2 caracteres).' });
    }
    if (!contentTopic || contentTopic.length < 3) {
      return res.status(400).json({ error: 'Indica la temática principal de tu contenido.' });
    }
    if (!bio || bio.length < 15) {
      return res.status(400).json({ error: 'Describe brevemente tu perfil como creador (mínimo 15 caracteres).' });
    }
    if (!collaborationProposal || collaborationProposal.length < 15) {
      return res.status(400).json({ error: 'Explica tu propuesta de colaboración con MyStudent.' });
    }
    if (!termsAccepted) {
      return res.status(400).json({ error: 'Debes aceptar las condiciones del MyStudent Creator Program.' });
    }

    const [created] = await db
      .insert(creatorApplications)
      .values({
        userId: p.id,
        creatorName,
        applicantUsername: p.username || '',
        contactEmail: p.ageTier === 'TEEN_14_17' ? '' : contactEmail,
        socialLinksJson: socialLinks,
        contentTopic,
        bio,
        approxAudience,
        collaborationProposal,
        termsAccepted: true,
        termsVersion: CREATOR_TERMS_VERSION,
        status: 'PENDING',
      })
      .returning();

    await Promise.all([
      recordCreatorAudit({
        actorId: p.id,
        actorRole: p.role,
        actionType: 'APPLICATION_SUBMITTED',
        targetCreatorId: p.id,
        entityType: 'CREATOR_APPLICATION',
        entityId: created.id,
        summary: `Nueva solicitud al Creator Program enviada por @${p.username || p.displayName}`,
      }),
      notifyAdminTeam({
        type: 'CREATOR_APPLICATION_NEW',
        title: 'Nueva solicitud al Creator Program',
        body: `${creatorName} (@${p.username || 'estudiante'}) ha enviado una solicitud para revisión.`,
        linkPath: '/admin',
      }),
    ]);

    res.status(201).json({
      application: {
        id: created.id,
        creatorName: created.creatorName,
        contentTopic: created.contentTopic,
        status: created.status,
        submittedAt: created.submittedAt,
      },
    });
  } catch (err) {
    console.error('POST /creator/applications error:', err);
    res.status(500).json({ error: 'No se pudo enviar la solicitud.' });
  }
});

router.delete('/applications/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [app] = await db
      .select()
      .from(creatorApplications)
      .where(eq(creatorApplications.id, req.params.id))
      .limit(1);

    if (!app) return res.status(404).json({ error: 'Solicitud no encontrada.' });
    if (app.userId !== userId) {
      return res.status(403).json({ error: 'No puedes retirar una solicitud ajena.' });
    }
    if (app.status !== 'PENDING' && app.status !== 'IN_REVIEW') {
      return res.status(400).json({ error: 'Solo puedes retirar solicitudes pendientes o en revisión.' });
    }

    const [updated] = await db
      .update(creatorApplications)
      .set({ status: 'WITHDRAWN', updatedAt: new Date() })
      .where(eq(creatorApplications.id, app.id))
      .returning();

    await recordCreatorAudit({
      actorId: userId,
      actorRole: req.profile!.role,
      actionType: 'APPLICATION_WITHDRAWN',
      targetCreatorId: userId,
      entityType: 'CREATOR_APPLICATION',
      entityId: app.id,
      summary: 'Solicitud retirada por el propio estudiante',
    });

    res.json({ application: { id: updated.id, status: updated.status } });
  } catch (err) {
    console.error('DELETE /creator/applications/:id error:', err);
    res.status(500).json({ error: 'No se pudo retirar la solicitud.' });
  }
});

router.post('/invitations/accept', applyLimiter, async (req: AuthRequest, res) => {
  try {
    const p = req.profile!;
    if (p.under14AccessLocked) {
      return res.status(403).json({ error: 'Las cuentas menores de 14 años no pueden aceptar invitaciones de creador.' });
    }

    const codeOrToken = sanitizeText(req.body?.codeOrToken, 120);
    const termsAccepted = Boolean(req.body?.termsAccepted);
    if (!codeOrToken) {
      return res.status(400).json({ error: 'Introduce un código o enlace de invitación.' });
    }
    if (!termsAccepted) {
      return res.status(400).json({ error: 'Debes aceptar las condiciones del Creator Program para continuar.' });
    }

    const [inv] = await db
      .select()
      .from(creatorInvitations)
      .where(
        or(
          eq(creatorInvitations.token, codeOrToken),
          sql`upper(${creatorInvitations.code}) = ${codeOrToken.toUpperCase()}`
        )
      )
      .limit(1);

    if (!inv) return res.status(404).json({ error: 'Invitación de creador no encontrada.' });
    if (inv.status === 'REVOKED') {
      return res.status(400).json({ error: 'Esta invitación ha sido revocada.' });
    }
    if (inv.status === 'ACCEPTED') {
      return res.status(400).json({ error: 'Esta invitación ya fue aceptada previamente.' });
    }
    if (inv.expiresAt && new Date(inv.expiresAt) <= new Date()) {
      return res.status(400).json({ error: 'Esta invitación ha caducado.' });
    }
    if (inv.invitedUserId && inv.invitedUserId !== p.id) {
      return res.status(403).json({ error: 'Esta invitación está asignada a otra cuenta de MyStudent.' });
    }
    if (
      inv.inviteTargetType === 'EXTERNAL' &&
      inv.invitedEmail &&
      inv.invitedEmail.toLowerCase() !== p.email.toLowerCase()
    ) {
      return res.status(403).json({
        error: 'El correo electrónico de tu cuenta no coincide con el de la invitación externa.',
      });
    }

    const activeApp = await db
      .select({ id: creatorApplications.id })
      .from(creatorApplications)
      .where(
        and(
          eq(creatorApplications.userId, p.id),
          inArray(creatorApplications.status, ['PENDING', 'IN_REVIEW'])
        )
      )
      .limit(1);

    if (activeApp.length > 0) {
      return res.status(409).json({
        error: 'Ya tienes una solicitud activa en revisión. Administración la vinculará contigo.',
      });
    }

    const now = new Date();
    const creatorName = sanitizeText(req.body?.creatorName || inv.invitedName || p.displayName, 100);
    const contentTopic = sanitizeText(req.body?.contentTopic || 'Educación y estudio', 140);
    const bio = sanitizeText(req.body?.bio || p.bio || 'Creador invitado por el equipo de MyStudent.', 1000);
    const collaborationProposal = sanitizeText(
      req.body?.collaborationProposal || 'Aceptación de invitación oficial del equipo administrativo.',
      1600
    );
    const socialLinks = sanitizeSocialLinks(req.body?.socialLinks);

    // Security requirement: an external/admin invitation NEVER grants creator privileges
    // before completing authentication AND explicit admin approval!
    const createdApp = await db.transaction(async (tx) => {
      await tx
        .update(creatorInvitations)
        .set({
          status: 'ACCEPTED',
          acceptedByUserId: p.id,
          acceptedAt: now,
          updatedAt: now,
        })
        .where(eq(creatorInvitations.id, inv.id));

      const [app] = await tx
        .insert(creatorApplications)
        .values({
          userId: p.id,
          invitationId: inv.id,
          creatorName,
          applicantUsername: p.username || '',
          contactEmail: p.ageTier === 'TEEN_14_17' ? '' : p.email,
          socialLinksJson: socialLinks,
          contentTopic,
          bio,
          approxAudience: sanitizeText(req.body?.approxAudience, 100),
          collaborationProposal,
          termsAccepted: true,
          termsVersion: CREATOR_TERMS_VERSION,
          status: 'IN_REVIEW',
        })
        .returning();

      return app;
    });

    await Promise.all([
      recordCreatorAudit({
        actorId: p.id,
        actorRole: p.role,
        actionType: 'INVITATION_ACCEPTED_PENDING_APPROVAL',
        targetCreatorId: p.id,
        entityType: 'CREATOR_INVITATION',
        entityId: inv.id,
        summary: `Invitación ${inv.code} validada tras autenticación; solicitud en revisión final`,
      }),
      notifyAdminTeam({
        type: 'CREATOR_INVITE_ACCEPTED',
        title: 'Invitación Creator completada',
        body: `${creatorName} (@${p.username || 'usuario'}) completó la invitación ${inv.code} y espera aprobación final.`,
        linkPath: '/admin',
      }),
    ]);

    res.json({
      ok: true,
      applicationId: createdApp.id,
      status: createdApp.status,
      message:
        'Invitación verificada. Tu acceso ha pasado a revisión final del equipo administrativo antes de activarse.',
    });
  } catch (err) {
    console.error('POST /creator/invitations/accept error:', err);
    res.status(500).json({ error: 'No se pudo procesar la invitación.' });
  }
});

// ==================== CREATOR HUB (ACTIVE CREATORS ONLY) ====================
async function requireActiveCreator(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const userId = req.profile!.id;
    const [mem] = await db
      .select()
      .from(creatorMemberships)
      .where(eq(creatorMemberships.userId, userId))
      .limit(1);

    if (!mem) {
      return res.status(403).json({
        error: 'Necesitas pertenecer al MyStudent Creator Program para acceder al Creator Hub.',
      });
    }
    if (mem.status === 'SUSPENDED') {
      return res.status(403).json({
        error: mem.suspensionReason
          ? `Colaboración suspendida: ${mem.suspensionReason}`
          : 'Tu colaboración en el Creator Program está suspendida temporalmente.',
      });
    }
    if (mem.status !== 'ACTIVE') {
      return res.status(403).json({
        error: 'Tu colaboración en el Creator Program no está activa.',
      });
    }
    next();
  } catch (err) {
    console.error('requireActiveCreator error:', err);
    res.status(500).json({ error: 'No se pudieron verificar tus permisos de creador.' });
  }
}

router.get('/hub', requireActiveCreator, async (req: AuthRequest, res) => {
  try {
    const payload = await buildCreatorHubPayload(req.profile!.id);
    if (!payload) return res.status(404).json({ error: 'Perfil de creador no encontrado.' });
    res.json(payload);
  } catch (err) {
    console.error('GET /creator/hub error:', err);
    res.status(500).json({ error: 'No se pudo cargar el Creator Hub.' });
  }
});

router.post('/hub/events', requireActiveCreator, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [mem] = await db
      .select()
      .from(creatorMemberships)
      .where(eq(creatorMemberships.userId, userId))
      .limit(1);
    const rankDef = getCreatorRankDefinition(mem?.rank);

    const activeCountRows = await db
      .select({ id: creatorEvents.id })
      .from(creatorEvents)
      .where(
        and(
          eq(creatorEvents.creatorUserId, userId),
          inArray(creatorEvents.status, ['PENDING_APPROVAL', 'APPROVED'])
        )
      );
    if (activeCountRows.length >= rankDef.capabilities.maxActiveEvents) {
      return res.status(400).json({
        error: `Tu rango ${rankDef.name} permite un máximo de ${rankDef.capabilities.maxActiveEvents} eventos activos o pendientes simultáneos.`,
      });
    }

    const title = sanitizeText(req.body?.title, 120);
    const description = sanitizeText(req.body?.description, 1500);
    const eventType = sanitizeText(req.body?.eventType || 'STUDY_LIVE', 40).toUpperCase();
    const category = sanitizeText(req.body?.category || 'Comunidad', 60);
    const location = sanitizeText(req.body?.location || 'Online en MyStudent', 140);
    const startsAt = req.body?.startsAt ? new Date(req.body.startsAt) : null;
    const endsAt = req.body?.endsAt ? new Date(req.body.endsAt) : null;
    const maxParticipants =
      req.body?.maxParticipants && Number.isFinite(Number(req.body.maxParticipants))
        ? Math.max(5, Math.min(5000, Math.round(Number(req.body.maxParticipants))))
        : null;

    if (!title || title.length < 4) {
      return res.status(400).json({ error: 'El título del evento debe tener al menos 4 caracteres.' });
    }
    if (!startsAt || isNaN(startsAt.getTime())) {
      return res.status(400).json({ error: 'Indica una fecha de inicio válida.' });
    }
    if (endsAt && (isNaN(endsAt.getTime()) || endsAt <= startsAt)) {
      return res.status(400).json({ error: 'La fecha de cierre debe ser posterior a la de inicio.' });
    }

    const [created] = await db
      .insert(creatorEvents)
      .values({
        creatorUserId: userId,
        title,
        description,
        eventType: ['STUDY_LIVE', 'WORKSHOP', 'CHALLENGE', 'MEETUP', 'SPECIAL'].includes(eventType)
          ? eventType
          : 'STUDY_LIVE',
        category,
        location,
        startsAt,
        endsAt,
        maxParticipants,
        status: 'PENDING_APPROVAL',
      })
      .returning();

    await Promise.all([
      recordCreatorAudit({
        actorId: userId,
        actorRole: req.profile!.role,
        actionType: 'EVENT_PROPOSED',
        targetCreatorId: userId,
        entityType: 'CREATOR_EVENT',
        entityId: created.id,
        summary: `Propuesta de evento enviada: "${created.title}"`,
      }),
      notifyAdminTeam({
        type: 'CREATOR_EVENT_PENDING',
        title: 'Nueva propuesta de evento Creator',
        body: `${req.profile!.displayName} propone el evento "${created.title}".`,
        linkPath: '/admin',
      }),
    ]);

    res.status(201).json({ event: created });
  } catch (err) {
    console.error('POST /creator/hub/events error:', err);
    res.status(500).json({ error: 'No se pudo enviar la propuesta de evento.' });
  }
});

router.patch('/hub/events/:id', requireActiveCreator, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [existing] = await db
      .select()
      .from(creatorEvents)
      .where(and(eq(creatorEvents.id, req.params.id), eq(creatorEvents.creatorUserId, userId)))
      .limit(1);

    if (!existing) return res.status(404).json({ error: 'Evento no encontrado.' });
    if (existing.status === 'CANCELLED') {
      return res.status(400).json({ error: 'No se puede editar un evento cancelado.' });
    }

    const title = req.body?.title !== undefined ? sanitizeText(req.body.title, 120) : existing.title;
    const description =
      req.body?.description !== undefined
        ? sanitizeText(req.body.description, 1500)
        : existing.description;
    const location =
      req.body?.location !== undefined ? sanitizeText(req.body.location, 140) : existing.location;
    const startsAt =
      req.body?.startsAt !== undefined ? new Date(req.body.startsAt) : existing.startsAt;
    const endsAt =
      req.body?.endsAt !== undefined
        ? req.body.endsAt
          ? new Date(req.body.endsAt)
          : null
        : existing.endsAt;

    if (!title || isNaN(startsAt.getTime())) {
      return res.status(400).json({ error: 'Título o fecha de inicio inválidos.' });
    }

    const [updated] = await db
      .update(creatorEvents)
      .set({
        title,
        description,
        location,
        startsAt,
        endsAt,
        updatedAt: new Date(),
      })
      .where(eq(creatorEvents.id, existing.id))
      .returning();

    res.json({ event: updated });
  } catch (err) {
    console.error('PATCH /creator/hub/events/:id error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el evento.' });
  }
});

router.post('/hub/events/:id/cancel', requireActiveCreator, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [existing] = await db
      .select()
      .from(creatorEvents)
      .where(and(eq(creatorEvents.id, req.params.id), eq(creatorEvents.creatorUserId, userId)))
      .limit(1);

    if (!existing) return res.status(404).json({ error: 'Evento no encontrado.' });

    const [updated] = await db
      .update(creatorEvents)
      .set({ status: 'CANCELLED', updatedAt: new Date() })
      .where(eq(creatorEvents.id, existing.id))
      .returning();

    res.json({ event: updated });
  } catch (err) {
    console.error('POST /creator/hub/events/:id/cancel error:', err);
    res.status(500).json({ error: 'No se pudo cancelar el evento.' });
  }
});

router.post('/hub/featured-posts', requireActiveCreator, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const postId = sanitizeText(req.body?.postId, 80);
    const pitchNote = sanitizeText(req.body?.pitchNote, 500);

    if (!postId) return res.status(400).json({ error: 'Selecciona una publicación válida.' });

    const [post] = await db
      .select()
      .from(posts)
      .where(
        and(
          eq(posts.id, postId),
          eq(posts.authorId, userId),
          eq(posts.isDeleted, false)
        )
      )
      .limit(1);

    if (!post) {
      return res.status(404).json({ error: 'Publicación no encontrada o no te pertenece.' });
    }
    if (post.scopeType !== 'GLOBAL') {
      return res.status(400).json({
        error: 'Solo las publicaciones con visibilidad Global pueden solicitarse como destacadas.',
      });
    }

    const [mem] = await db
      .select()
      .from(creatorMemberships)
      .where(eq(creatorMemberships.userId, userId))
      .limit(1);
    const rankDef = getCreatorRankDefinition(mem?.rank);

    const existingActive = await db
      .select({ id: creatorFeaturedPosts.id })
      .from(creatorFeaturedPosts)
      .where(
        and(
          eq(creatorFeaturedPosts.postId, postId),
          inArray(creatorFeaturedPosts.status, ['PENDING', 'APPROVED'])
        )
      )
      .limit(1);

    if (existingActive.length > 0) {
      return res.status(409).json({
        error: 'Esta publicación ya tiene una solicitud activa o ya está destacada.',
      });
    }

    const monthStart = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const recentRequests = await db
      .select({ id: creatorFeaturedPosts.id })
      .from(creatorFeaturedPosts)
      .where(
        and(
          eq(creatorFeaturedPosts.creatorUserId, userId),
          sql`${creatorFeaturedPosts.createdAt} >= ${monthStart}`
        )
      );

    if (recentRequests.length >= rankDef.capabilities.maxFeaturedPerMonth) {
      return res.status(400).json({
        error: `Has alcanzado el límite de ${rankDef.capabilities.maxFeaturedPerMonth} solicitudes mensuales de tu rango ${rankDef.name}.`,
      });
    }

    const [created] = await db
      .insert(creatorFeaturedPosts)
      .values({
        creatorUserId: userId,
        postId: post.id,
        pitchNote,
        status: 'PENDING',
        priorityBoost: rankDef.capabilities.featuredPriorityBoost,
      })
      .returning();

    await Promise.all([
      recordCreatorAudit({
        actorId: userId,
        actorRole: req.profile!.role,
        actionType: 'FEATURED_POST_REQUESTED',
        targetCreatorId: userId,
        entityType: 'CREATOR_FEATURED_POST',
        entityId: created.id,
        summary: 'Solicitud de publicación destacada enviada a revisión',
        changes: { postId: post.id },
      }),
      notifyAdminTeam({
        type: 'CREATOR_FEATURED_PENDING',
        title: 'Nueva solicitud de publicación destacada',
        body: `${req.profile!.displayName} solicita destacar una publicación del muro.`,
        linkPath: '/admin',
      }),
    ]);

    res.status(201).json({ featuredRequest: created });
  } catch (err) {
    console.error('POST /creator/hub/featured-posts error:', err);
    res.status(500).json({ error: 'No se pudo enviar la solicitud de destacado.' });
  }
});

router.delete('/hub/featured-posts/:id', requireActiveCreator, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [existing] = await db
      .select()
      .from(creatorFeaturedPosts)
      .where(
        and(
          eq(creatorFeaturedPosts.id, req.params.id),
          eq(creatorFeaturedPosts.creatorUserId, userId)
        )
      )
      .limit(1);

    if (!existing) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    const [updated] = await db
      .update(creatorFeaturedPosts)
      .set({ status: 'WITHDRAWN', updatedAt: new Date() })
      .where(eq(creatorFeaturedPosts.id, existing.id))
      .returning();

    res.json({ featuredRequest: updated });
  } catch (err) {
    console.error('DELETE /creator/hub/featured-posts/:id error:', err);
    res.status(500).json({ error: 'No se pudo retirar la solicitud.' });
  }
});

router.post('/hub/suggestions', requireActiveCreator, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const subject = sanitizeText(req.body?.subject, 140);
    const message = sanitizeText(req.body?.message, 1500);

    if (!subject || subject.length < 3 || !message || message.length < 10) {
      return res.status(400).json({
        error: 'Completa el asunto y el mensaje (mínimo 10 caracteres).',
      });
    }

    const [created] = await db
      .insert(creatorSuggestions)
      .values({
        creatorUserId: userId,
        subject,
        message,
        status: 'OPEN',
      })
      .returning();

    await notifyAdminTeam({
      type: 'CREATOR_SUGGESTION_NEW',
      title: 'Mensaje de creador al equipo',
      body: `${req.profile!.displayName}: ${subject}`,
      linkPath: '/admin',
    });

    res.status(201).json({ suggestion: created });
  } catch (err) {
    console.error('POST /creator/hub/suggestions error:', err);
    res.status(500).json({ error: 'No se pudo enviar el mensaje al equipo.' });
  }
});

// Keep notifyCreatorUsers imported usage for future inline notifications cleanly
void notifyCreatorUsers;
void profiles;

export default router;
