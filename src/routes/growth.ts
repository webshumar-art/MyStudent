import { Router } from 'express';
import { and, count, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  classes,
  classMembers,
  communityEvents,
  friendships,
  groupMembers,
  invitations,
  notes,
  profiles,
  publicContactMessages,
  referrals,
  sharedLinks,
  studyGroups,
  subjects,
  userBlocks,
} from '../db/schema.ts';
import { requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rate-limit.ts';
import {
  acceptInvitationCodeOrToken,
  computeEffectiveInviteStatus,
  generateSecureCode,
  generateSecureToken,
  getOrCreatePersonalReferralInvite,
  resolvePublicInvitePreview,
  signAttachmentUrlIfNeeded,
} from '../services/growth.ts';

const router = Router();

const publicPreviewLimiter = createRateLimiter({
  name: 'growth-public-preview',
  windowMs: 60 * 1000,
  maxRequests: 40,
  keyBy: 'ip',
});

const contactLimiter = createRateLimiter({
  name: 'growth-public-contact',
  windowMs: 10 * 60 * 1000,
  maxRequests: 5,
  keyBy: 'ip',
  errorMessage: 'Has enviado varios mensajes recientemente. Espera unos minutos antes de enviar otro.',
});

const inviteActionLimiter = createRateLimiter({
  name: 'growth-invite-action',
  windowMs: 60 * 1000,
  maxRequests: 25,
  keyBy: 'userOrIp',
});

// ==================== PUBLIC ENDPOINTS (NO AUTH REQUIRED, ZERO PII) ====================

router.get('/public-preview', publicPreviewLimiter, async (req, res) => {
  try {
    const code = String(req.query.code || req.query.invite || req.query.ref || '').trim();
    const preview = await resolvePublicInvitePreview(code);
    res.json(preview);
  } catch (error) {
    console.error('GET /growth/public-preview error:', error);
    res.status(500).json({ valid: false, reason: 'No se pudo verificar la invitación.' });
  }
});

router.post('/contact', contactLimiter, async (req, res) => {
  try {
    const name = String(req.body.name || '').trim().slice(0, 120);
    const email = String(req.body.email || '').trim().toLowerCase().slice(0, 180);
    const topic = String(req.body.topic || 'GENERAL').trim().toUpperCase().slice(0, 40);
    const message = String(req.body.message || '').trim().slice(0, 2000);

    if (name.length < 2) {
      return res.status(400).json({ error: 'Introduce tu nombre completo.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Introduce un correo electrónico válido.' });
    }
    if (message.length < 8) {
      return res.status(400).json({ error: 'Escribe un mensaje de al menos 8 caracteres.' });
    }

    const [created] = await db
      .insert(publicContactMessages)
      .values({ name, email, topic, message })
      .returning({
        id: publicContactMessages.id,
        createdAt: publicContactMessages.createdAt,
      });

    res.status(201).json({
      ok: true,
      ticketId: created.id,
      message: 'Mensaje recibido. Nuestro equipo de soporte lo revisará pronto.',
    });
  } catch (error) {
    console.error('POST /growth/contact error:', error);
    res.status(500).json({ error: 'No se pudo enviar el mensaje de contacto.' });
  }
});

// ==================== AUTHENTICATED INVITE ACCEPTANCE (DURING OR AFTER ONBOARDING) ====================

router.post('/invitations/accept', requireAuth, inviteActionLimiter, async (req: AuthRequest, res) => {
  try {
    const code = String(req.body.code || req.body.token || '').trim();
    const result = await acceptInvitationCodeOrToken(req.profile!.id, code);
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    res.json(result);
  } catch (error) {
    console.error('POST /growth/invitations/accept error:', error);
    res.status(500).json({ error: 'No se pudo procesar la invitación.' });
  }
});

// ==================== ONBOARDED INVITATIONS, REFERRALS & CONTENT SHARING ====================

router.get('/invitations', requireAuth, requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const personal = await getOrCreatePersonalReferralInvite(userId);

    const rows = await db
      .select()
      .from(invitations)
      .where(eq(invitations.creatorId, userId))
      .orderBy(desc(invitations.createdAt));

    const classIds = rows.filter((r) => r.inviteType === 'CLASS' && r.targetId).map((r) => r.targetId!);
    const groupIds = rows.filter((r) => r.inviteType === 'GROUP' && r.targetId).map((r) => r.targetId!);

    const [classRows, groupRows, myClassMems, myGroupMems] = await Promise.all([
      classIds.length > 0
        ? db.select({ id: classes.id, name: classes.name }).from(classes).where(inArray(classes.id, classIds))
        : [],
      groupIds.length > 0
        ? db.select({ id: studyGroups.id, name: studyGroups.name }).from(studyGroups).where(inArray(studyGroups.id, groupIds))
        : [],
      db
        .select({ id: classes.id, name: classes.name, role: classMembers.role })
        .from(classMembers)
        .innerJoin(classes, eq(classMembers.classId, classes.id))
        .where(eq(classMembers.userId, userId)),
      db
        .select({ id: studyGroups.id, name: studyGroups.name, role: groupMembers.role })
        .from(groupMembers)
        .innerJoin(studyGroups, eq(groupMembers.groupId, studyGroups.id))
        .where(eq(groupMembers.userId, userId)),
    ]);

    const classMap = new Map(classRows.map((c) => [c.id, c.name]));
    const groupMap = new Map(groupRows.map((g) => [g.id, g.name]));

    res.json({
      personalReferral: {
        ...personal,
        status: computeEffectiveInviteStatus(personal),
        targetName: null,
      },
      invitations: rows.map((r) => ({
        ...r,
        status: computeEffectiveInviteStatus(r),
        targetName:
          r.inviteType === 'CLASS' && r.targetId
            ? classMap.get(r.targetId) || 'Clase'
            : r.inviteType === 'GROUP' && r.targetId
            ? groupMap.get(r.targetId) || 'Grupo'
            : null,
      })),
      manageableClasses: myClassMems.filter((c) => c.role === 'OWNER' || c.role === 'ADMIN'),
      manageableGroups: myGroupMems.filter((g) => g.role === 'OWNER' || g.role === 'ADMIN'),
    });
  } catch (error) {
    console.error('GET /growth/invitations error:', error);
    res.status(500).json({ error: 'No se pudieron cargar tus invitaciones.' });
  }
});

router.post(
  '/invitations',
  requireAuth,
  requireOnboarded,
  inviteActionLimiter,
  async (req: AuthRequest, res) => {
    try {
      const userId = req.profile!.id;
      const inviteType = String(req.body.inviteType || 'FRIEND').toUpperCase();
      const targetId = req.body.targetId ? String(req.body.targetId) : null;
      const note = String(req.body.note || '').trim().slice(0, 140);
      const expiresInDays = req.body.expiresInDays ? Number(req.body.expiresInDays) : null;
      const maxUsesRaw = req.body.maxUses ? Number(req.body.maxUses) : null;

      if (!['REFERRAL', 'FRIEND', 'CLASS', 'GROUP'].includes(inviteType)) {
        return res.status(400).json({ error: 'Tipo de invitación no válido.' });
      }

      let targetName: string | null = null;
      if (inviteType === 'CLASS') {
        if (!targetId) return res.status(400).json({ error: 'Selecciona una clase.' });
        const [mem] = await db
          .select({ role: classMembers.role, name: classes.name })
          .from(classMembers)
          .innerJoin(classes, eq(classMembers.classId, classes.id))
          .where(and(eq(classMembers.classId, targetId), eq(classMembers.userId, userId)))
          .limit(1);
        if (!mem || (mem.role !== 'OWNER' && mem.role !== 'ADMIN')) {
          return res.status(403).json({ error: 'Solo propietarios o admins pueden invitar a esta clase.' });
        }
        targetName = mem.name;
      } else if (inviteType === 'GROUP') {
        if (!targetId) return res.status(400).json({ error: 'Selecciona un grupo.' });
        const [mem] = await db
          .select({ role: groupMembers.role, name: studyGroups.name })
          .from(groupMembers)
          .innerJoin(studyGroups, eq(groupMembers.groupId, studyGroups.id))
          .where(and(eq(groupMembers.groupId, targetId), eq(groupMembers.userId, userId)))
          .limit(1);
        if (!mem || (mem.role !== 'OWNER' && mem.role !== 'ADMIN')) {
          return res.status(403).json({ error: 'Solo propietarios o admins pueden invitar a este grupo.' });
        }
        targetName = mem.name;
      }

      const prefix =
        inviteType === 'CLASS'
          ? 'CLS'
          : inviteType === 'GROUP'
          ? 'GRP'
          : inviteType === 'FRIEND'
          ? 'FRD'
          : 'REF';

      const expiresAt =
        expiresInDays && Number.isFinite(expiresInDays) && expiresInDays > 0
          ? new Date(Date.now() + Math.min(365, expiresInDays) * 86400000)
          : null;
      const maxUses =
        maxUsesRaw && Number.isFinite(maxUsesRaw) && maxUsesRaw > 0
          ? Math.min(500, Math.floor(maxUsesRaw))
          : null;

      const [created] = await db
        .insert(invitations)
        .values({
          creatorId: userId,
          inviteType,
          targetId: inviteType === 'CLASS' || inviteType === 'GROUP' ? targetId : null,
          code: generateSecureCode(prefix, 10),
          token: generateSecureToken(24),
          status: 'ACTIVE',
          maxUses,
          expiresAt,
          note,
        })
        .returning();

      res.status(201).json({
        invitation: {
          ...created,
          status: computeEffectiveInviteStatus(created),
          targetName,
        },
      });
    } catch (error) {
      console.error('POST /growth/invitations error:', error);
      res.status(500).json({ error: 'No se pudo crear la invitación.' });
    }
  }
);

router.patch('/invitations/:id/revoke', requireAuth, requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [updated] = await db
      .update(invitations)
      .set({ status: 'REVOKED', updatedAt: new Date() })
      .where(and(eq(invitations.id, req.params.id), eq(invitations.creatorId, userId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Invitación no encontrada.' });
    res.json({ invitation: updated });
  } catch (error) {
    console.error('PATCH /growth/invitations/:id/revoke error:', error);
    res.status(500).json({ error: 'No se pudo revocar la invitación.' });
  }
});

// Privacy-safe aggregate referral stats (NO personal info of invited users)
router.get('/referrals/stats', requireAuth, requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [myInvites, myReferrals] = await Promise.all([
      db.select({ useCount: invitations.useCount }).from(invitations).where(eq(invitations.creatorId, userId)),
      db
        .select({
          onboardingCompletedAt: referrals.onboardingCompletedAt,
        })
        .from(referrals)
        .where(eq(referrals.referrerId, userId)),
    ]);

    const invitationsSent = myInvites.length;
    const invitationsUsed = myInvites.reduce((acc, row) => acc + (row.useCount || 0), 0);
    const attributedSignups = myReferrals.length;
    const onboardingCompletedCount = myReferrals.filter((r) => Boolean(r.onboardingCompletedAt)).length;

    res.json({
      stats: {
        invitationsSent,
        invitationsUsed,
        attributedSignups,
        onboardingCompletedCount,
      },
    });
  } catch (error) {
    console.error('GET /growth/referrals/stats error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las estadísticas de referidos.' });
  }
});

// ==================== SECURE CONTENT SHARING ====================

router.get('/share-links', requireAuth, requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const rows = await db
      .select()
      .from(sharedLinks)
      .where(eq(sharedLinks.creatorId, userId))
      .orderBy(desc(sharedLinks.createdAt));

    res.json({ shareLinks: rows });
  } catch (error) {
    console.error('GET /growth/share-links error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los enlaces compartidos.' });
  }
});

router.post(
  '/share-links',
  requireAuth,
  requireOnboarded,
  inviteActionLimiter,
  async (req: AuthRequest, res) => {
    try {
      const userId = req.profile!.id;
      const resourceType = String(req.body.resourceType || '').toUpperCase();
      const resourceId = String(req.body.resourceId || '').trim();
      const permission = req.body.permission === 'DOWNLOAD' ? 'DOWNLOAD' : 'READ_ONLY';
      const accessMode = req.body.accessMode === 'INVITE_JOIN' ? 'INVITE_JOIN' : 'AUTHORIZED_ONLY';
      const expiresInDays = req.body.expiresInDays ? Number(req.body.expiresInDays) : 30;

      if (!['NOTE', 'CLASS', 'GROUP', 'EVENT', 'INVITATION'].includes(resourceType) || !resourceId) {
        return res.status(400).json({ error: 'Recurso a compartir no válido.' });
      }

      if (resourceType === 'NOTE') {
        const [note] = await db
          .select()
          .from(notes)
          .where(and(eq(notes.id, resourceId), eq(notes.userId, userId)))
          .limit(1);
        if (!note) return res.status(404).json({ error: 'Apunte no encontrado.' });
        if (note.visibility !== 'SHARED') {
          return res.status(403).json({
            error:
              'Este apunte es privado. Márcalo primero como Compartido para poder generar un enlace seguro.',
          });
        }
      } else if (resourceType === 'CLASS') {
        const [mem] = await db
          .select()
          .from(classMembers)
          .where(and(eq(classMembers.classId, resourceId), eq(classMembers.userId, userId)))
          .limit(1);
        if (!mem) return res.status(403).json({ error: 'No perteneces a esta clase.' });
      } else if (resourceType === 'GROUP') {
        const [mem] = await db
          .select()
          .from(groupMembers)
          .where(and(eq(groupMembers.groupId, resourceId), eq(groupMembers.userId, userId)))
          .limit(1);
        if (!mem) return res.status(403).json({ error: 'No perteneces a este grupo.' });
      } else if (resourceType === 'EVENT') {
        const [ev] = await db
          .select()
          .from(communityEvents)
          .where(eq(communityEvents.id, resourceId))
          .limit(1);
        if (!ev) return res.status(404).json({ error: 'Evento no encontrado.' });
        if (ev.creatorId !== userId) {
          return res.status(403).json({ error: 'Solo el creador puede compartir un enlace de este evento.' });
        }
      } else if (resourceType === 'INVITATION') {
        const [inv] = await db
          .select()
          .from(invitations)
          .where(and(eq(invitations.id, resourceId), eq(invitations.creatorId, userId)))
          .limit(1);
        if (!inv) return res.status(404).json({ error: 'Invitación no encontrada.' });
      }

      const expiresAt =
        expiresInDays && Number.isFinite(expiresInDays) && expiresInDays > 0
          ? new Date(Date.now() + Math.min(365, expiresInDays) * 86400000)
          : null;

      const [created] = await db
        .insert(sharedLinks)
        .values({
          creatorId: userId,
          resourceType,
          resourceId,
          token: generateSecureToken(24),
          accessMode,
          permission,
          expiresAt,
        })
        .returning();

      res.status(201).json({ shareLink: created });
    } catch (error) {
      console.error('POST /growth/share-links error:', error);
      res.status(500).json({ error: 'No se pudo generar el enlace compartido.' });
    }
  }
);

router.patch('/share-links/:id/revoke', requireAuth, requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [updated] = await db
      .update(sharedLinks)
      .set({ isRevoked: true })
      .where(and(eq(sharedLinks.id, req.params.id), eq(sharedLinks.creatorId, userId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Enlace compartido no encontrado.' });
    res.json({ shareLink: updated });
  } catch (error) {
    console.error('PATCH /growth/share-links/:id/revoke error:', error);
    res.status(500).json({ error: 'No se pudo revocar el enlace.' });
  }
});

// Resolve shared link safely (authenticated users only, strict visibility & permission check)
router.get('/share/:token', requireAuth, requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const token = String(req.params.token || '').trim();
    if (!token) return res.status(400).json({ error: 'Enlace inválido.' });

    const [link] = await db
      .select()
      .from(sharedLinks)
      .where(eq(sharedLinks.token, token))
      .limit(1);

    if (!link || link.isRevoked) {
      return res.status(404).json({ error: 'Este enlace compartido no existe o fue revocado.' });
    }
    if (link.expiresAt && new Date(link.expiresAt) <= new Date()) {
      return res.status(410).json({ error: 'Este enlace compartido ha caducado.' });
    }

    // Enforce user blocks
    const [block] = await db
      .select()
      .from(userBlocks)
      .where(
        or(
          and(eq(userBlocks.blockerId, link.creatorId), eq(userBlocks.blockedId, userId)),
          and(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, link.creatorId))
        )
      )
      .limit(1);
    if (block) {
      return res.status(403).json({ error: 'No tienes acceso a este contenido compartido.' });
    }

    if (link.resourceType === 'NOTE') {
      const [note] = await db.select().from(notes).where(eq(notes.id, link.resourceId)).limit(1);
      if (!note) return res.status(404).json({ error: 'Apunte no encontrado.' });
      // NEVER let a private note become accessible via URL
      if (note.userId !== userId && note.visibility !== 'SHARED') {
        return res.status(403).json({
          error: 'El propietario ha marcado este apunte como privado y ya no es accesible mediante enlace.',
        });
      }
      const [[owner], [subj]] = await Promise.all([
        db
          .select({
            id: profiles.id,
            displayName: profiles.displayName,
            username: profiles.username,
            avatarUrl: profiles.avatarUrl,
          })
          .from(profiles)
          .where(eq(profiles.id, note.userId))
          .limit(1),
        note.subjectId
          ? db.select({ name: subjects.name }).from(subjects).where(eq(subjects.id, note.subjectId)).limit(1)
          : Promise.resolve([]),
      ]);

      return res.json({
        resourceType: 'NOTE',
        permission: link.permission,
        resource: {
          id: note.id,
          title: note.title,
          content: note.content,
          category: note.category,
          subjectName: subj?.name || null,
          attachmentUrl:
            link.permission === 'DOWNLOAD' ? signAttachmentUrlIfNeeded(note.attachmentUrl) : null,
          attachmentName: note.attachmentName,
          owner: owner || null,
          updatedAt: note.updatedAt,
        },
      });
    }

    if (link.resourceType === 'EVENT') {
      const [ev] = await db
        .select()
        .from(communityEvents)
        .where(eq(communityEvents.id, link.resourceId))
        .limit(1);
      if (!ev) return res.status(404).json({ error: 'Evento no encontrado.' });

      // Enforce event scope privacy so private/group/class/friends events never leak to unauthorized strangers
      let authorized = ev.creatorId === userId;
      if (!authorized && ev.scopeType === 'FRIENDS') {
        const [fr] = await db
          .select()
          .from(friendships)
          .where(
            and(
              eq(friendships.status, 'ACCEPTED'),
              or(
                and(eq(friendships.requesterId, ev.creatorId), eq(friendships.addresseeId, userId)),
                and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, ev.creatorId))
              )
            )
          )
          .limit(1);
        authorized = Boolean(fr);
      } else if (!authorized && ev.scopeType === 'GROUP' && ev.groupId) {
        const [gm] = await db
          .select()
          .from(groupMembers)
          .where(and(eq(groupMembers.groupId, ev.groupId), eq(groupMembers.userId, userId)))
          .limit(1);
        authorized = Boolean(gm);
      } else if (!authorized && ev.scopeType === 'CLASS' && ev.classId) {
        const [cm] = await db
          .select()
          .from(classMembers)
          .where(and(eq(classMembers.classId, ev.classId), eq(classMembers.userId, userId)))
          .limit(1);
        authorized = Boolean(cm);
      }

      if (!authorized) {
        return res.status(403).json({
          error:
            'Este evento pertenece a un círculo privado (amigos, clase o grupo) al que no perteneces todavía.',
        });
      }

      const [creator] = await db
        .select({
          id: profiles.id,
          displayName: profiles.displayName,
          username: profiles.username,
        })
        .from(profiles)
        .where(eq(profiles.id, ev.creatorId))
        .limit(1);

      return res.json({
        resourceType: 'EVENT',
        permission: link.permission,
        resource: {
          id: ev.id,
          title: ev.title,
          description: ev.description,
          startsAt: ev.startsAt,
          endsAt: ev.endsAt,
          location: ev.location,
          scopeType: ev.scopeType,
          creator: creator || null,
        },
      });
    }

    if (link.resourceType === 'CLASS') {
      const [cls] = await db.select().from(classes).where(eq(classes.id, link.resourceId)).limit(1);
      if (!cls) return res.status(404).json({ error: 'Clase no encontrada.' });

      const [[memberRow], [countRow]] = await Promise.all([
        db
          .select()
          .from(classMembers)
          .where(and(eq(classMembers.classId, cls.id), eq(classMembers.userId, userId)))
          .limit(1),
        db.select({ value: count() }).from(classMembers).where(eq(classMembers.classId, cls.id)),
      ]);

      return res.json({
        resourceType: 'CLASS',
        permission: link.permission,
        resource: {
          id: cls.id,
          name: cls.name,
          description: memberRow ? cls.description : '',
          educationLevel: cls.educationLevel,
          course: cls.course,
          memberCount: Number(countRow?.value || 0),
          isMember: Boolean(memberRow),
        },
      });
    }

    if (link.resourceType === 'GROUP') {
      const [grp] = await db
        .select()
        .from(studyGroups)
        .where(eq(studyGroups.id, link.resourceId))
        .limit(1);
      if (!grp) return res.status(404).json({ error: 'Grupo no encontrado.' });

      const [[memberRow], [countRow]] = await Promise.all([
        db
          .select()
          .from(groupMembers)
          .where(and(eq(groupMembers.groupId, grp.id), eq(groupMembers.userId, userId)))
          .limit(1),
        db.select({ value: count() }).from(groupMembers).where(eq(groupMembers.groupId, grp.id)),
      ]);

      return res.json({
        resourceType: 'GROUP',
        permission: link.permission,
        resource: {
          id: grp.id,
          name: grp.name,
          description: memberRow ? grp.description : '',
          memberCount: Number(countRow?.value || 0),
          isMember: Boolean(memberRow),
        },
      });
    }

    if (link.resourceType === 'INVITATION') {
      const [inv] = await db
        .select()
        .from(invitations)
        .where(eq(invitations.id, link.resourceId))
        .limit(1);
      if (!inv) return res.status(404).json({ error: 'Invitación no encontrada.' });
      const preview = await resolvePublicInvitePreview(inv.token);
      return res.json({
        resourceType: 'INVITATION',
        permission: link.permission,
        resource: {
          ...preview,
          acceptToken: preview.valid ? inv.token : null,
        },
      });
    }

    return res.status(400).json({ error: 'Tipo de contenido compartido no soportado.' });
  } catch (error) {
    console.error('GET /growth/share/:token error:', error);
    res.status(500).json({ error: 'No se pudo abrir el enlace compartido.' });
  }
});

export default router;
