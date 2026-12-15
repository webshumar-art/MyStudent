import { Router } from 'express';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  communityEvents,
  creatorApplications,
  creatorAuditLogs,
  creatorCommunications,
  creatorEvents,
  creatorFeaturedPosts,
  creatorInvitations,
  creatorMemberships,
  creatorPromoVisits,
  creatorRankHistory,
  creatorReferrals,
  creatorSuggestions,
  posts,
  profiles,
} from '../db/schema.ts';
import { isAdminRole, requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { generateSecureCode, generateSecureToken } from '../services/growth.ts';
import {
  approveCreatorApplicationTx,
  getCreatorOverviewStatsForAdmin,
  getCreatorPromoTimeseriesAndTotals,
  normalizePromoCode,
  notifyCreatorUsers,
  recordCreatorAudit,
  sanitizeText,
  syncCreatorEventToCommunity,
} from '../services/creator/CreatorService.ts';
import {
  CREATOR_RANK_LIST,
  getCreatorRankDefinition,
  isValidCreatorRank,
  type CreatorRankKey,
} from '../services/creator/ranks.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

router.use((req: AuthRequest, res, next) => {
  if (!req.profile || !isAdminRole(req.profile.role)) {
    return res.status(403).json({
      error: 'Acceso restringido a administración para gestionar el MyStudent Creator Program.',
    });
  }
  next();
});

// ==================== A. DASHBOARD & OVERVIEW ====================
router.get('/overview', async (req: AuthRequest, res) => {
  try {
    const daysRaw = Number(req.query.days || 30);
    const days = [7, 14, 30, 90].includes(daysRaw) ? daysRaw : 30;
    const overview = await getCreatorOverviewStatsForAdmin(days);
    res.json({
      ...overview,
      ranks: CREATOR_RANK_LIST,
    });
  } catch (err) {
    console.error('GET /admin/creator/overview error:', err);
    res.status(500).json({ error: 'No se pudo cargar el resumen del Creator Program.' });
  }
});

// ==================== B. APPLICATIONS & INVITATIONS ====================
router.get('/applications', async (req: AuthRequest, res) => {
  try {
    const statusFilter = sanitizeText(req.query.status, 30).toUpperCase();
    const queryFilter = sanitizeText(req.query.q, 80).toLowerCase();

    const rows = await db
      .select({
        app: creatorApplications,
        userDisplayName: profiles.displayName,
        userUsername: profiles.username,
        userAvatarUrl: profiles.avatarUrl,
        userEducationLevel: profiles.educationLevel,
        userAgeTier: profiles.ageTier,
      })
      .from(creatorApplications)
      .innerJoin(profiles, eq(creatorApplications.userId, profiles.id))
      .orderBy(desc(creatorApplications.submittedAt))
      .limit(200);

    const filtered = rows
      .filter((r) => {
        if (statusFilter && statusFilter !== 'ALL' && r.app.status !== statusFilter) return false;
        if (queryFilter) {
          const hay =
            `${r.app.creatorName} ${r.userUsername || ''} ${r.userDisplayName} ${r.app.contentTopic}`.toLowerCase();
          return hay.includes(queryFilter);
        }
        return true;
      })
      .map((r) => ({
        ...r.app,
        user: {
          id: r.app.userId,
          displayName: r.userDisplayName,
          username: r.userUsername,
          avatarUrl: r.userAvatarUrl,
          educationLevel: r.userEducationLevel,
          ageTier: r.userAgeTier,
        },
      }));

    res.json({ applications: filtered });
  } catch (err) {
    console.error('GET /admin/creator/applications error:', err);
    res.status(500).json({ error: 'No se pudieron cargar las solicitudes.' });
  }
});

router.patch('/applications/:id/review', async (req: AuthRequest, res) => {
  try {
    const [existing] = await db
      .select()
      .from(creatorApplications)
      .where(eq(creatorApplications.id, req.params.id))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    const nextStatus = req.body?.status
      ? sanitizeText(req.body.status, 30).toUpperCase()
      : existing.status;
    if (!['PENDING', 'IN_REVIEW'].includes(nextStatus) && nextStatus !== existing.status) {
      return res.status(400).json({ error: 'Usa aprobar o rechazar para resolver la solicitud.' });
    }

    const internalNotes =
      req.body?.internalNotes !== undefined
        ? sanitizeText(req.body.internalNotes, 1000)
        : existing.internalNotes;
    const publicFeedback =
      req.body?.publicFeedback !== undefined
        ? sanitizeText(req.body.publicFeedback, 600)
        : existing.publicFeedback;

    const [updated] = await db
      .update(creatorApplications)
      .set({
        status: nextStatus,
        internalNotes,
        publicFeedback,
        reviewedBy: req.profile!.id,
        updatedAt: new Date(),
      })
      .where(eq(creatorApplications.id, existing.id))
      .returning();

    await recordCreatorAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      actionType: 'APPLICATION_REVIEW_UPDATED',
      targetCreatorId: existing.userId,
      entityType: 'CREATOR_APPLICATION',
      entityId: existing.id,
      summary: `Solicitud marcada como ${nextStatus} / notas actualizadas`,
    });

    res.json({ application: updated });
  } catch (err) {
    console.error('PATCH /admin/creator/applications/:id/review error:', err);
    res.status(500).json({ error: 'No se pudo actualizar la revisión.' });
  }
});

router.post('/applications/:id/approve', async (req: AuthRequest, res) => {
  try {
    const assignedRank: CreatorRankKey = isValidCreatorRank(req.body?.rank)
      ? req.body.rank
      : 'CREATOR';
    const result = await approveCreatorApplicationTx({
      applicationId: req.params.id,
      adminId: req.profile!.id,
      adminRole: req.profile!.role,
      assignedRank,
      publicFeedback:
        req.body?.publicFeedback !== undefined ? String(req.body.publicFeedback) : undefined,
      internalNotes:
        req.body?.internalNotes !== undefined ? String(req.body.internalNotes) : undefined,
    });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    res.json({ application: result.application, membership: result.membership });
  } catch (err) {
    console.error('POST /admin/creator/applications/:id/approve error:', err);
    res.status(500).json({ error: 'No se pudo aprobar la solicitud.' });
  }
});

router.post('/applications/:id/reject', async (req: AuthRequest, res) => {
  try {
    const [existing] = await db
      .select()
      .from(creatorApplications)
      .where(eq(creatorApplications.id, req.params.id))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    const publicFeedback = sanitizeText(
      req.body?.publicFeedback || 'Tu solicitud no ha sido aprobada en esta revisión.',
      600
    );
    const internalNotes =
      req.body?.internalNotes !== undefined
        ? sanitizeText(req.body.internalNotes, 1000)
        : existing.internalNotes;

    const [updated] = await db
      .update(creatorApplications)
      .set({
        status: 'REJECTED',
        publicFeedback,
        internalNotes,
        reviewedBy: req.profile!.id,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(creatorApplications.id, existing.id))
      .returning();

    await Promise.all([
      recordCreatorAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        actionType: 'APPLICATION_REJECTED',
        targetCreatorId: existing.userId,
        entityType: 'CREATOR_APPLICATION',
        entityId: existing.id,
        summary: `Solicitud rechazada para ${existing.creatorName}`,
      }),
      notifyCreatorUsers({
        userIds: [existing.userId],
        type: 'CREATOR_REJECTED',
        title: 'Actualización de tu solicitud al Creator Program',
        body: publicFeedback,
        linkPath: '/creator',
      }),
    ]);

    res.json({ application: updated });
  } catch (err) {
    console.error('POST /admin/creator/applications/:id/reject error:', err);
    res.status(500).json({ error: 'No se pudo rechazar la solicitud.' });
  }
});

// Invitations
router.get('/invitations', async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        inv: creatorInvitations,
        invitedUsername: profiles.username,
        invitedDisplayName: profiles.displayName,
      })
      .from(creatorInvitations)
      .leftJoin(profiles, eq(creatorInvitations.invitedUserId, profiles.id))
      .orderBy(desc(creatorInvitations.createdAt))
      .limit(150);

    res.json({
      invitations: rows.map((r) => ({
        ...r.inv,
        invitedUser: r.invitedUsername || r.invitedDisplayName
          ? {
              id: r.inv.invitedUserId,
              username: r.invitedUsername,
              displayName: r.invitedDisplayName,
            }
          : null,
      })),
    });
  } catch (err) {
    console.error('GET /admin/creator/invitations error:', err);
    res.status(500).json({ error: 'No se pudieron cargar las invitaciones.' });
  }
});

router.post('/invitations', async (req: AuthRequest, res) => {
  try {
    const targetType =
      String(req.body?.inviteTargetType || 'EXISTING_USER').toUpperCase() === 'EXTERNAL'
        ? 'EXTERNAL'
        : 'EXISTING_USER';
    const initialRank: CreatorRankKey = isValidCreatorRank(req.body?.initialRank)
      ? req.body.initialRank
      : 'CREATOR';
    const invitedUsernameOrId = sanitizeText(req.body?.invitedUser || '', 120);
    const invitedEmail = sanitizeText(req.body?.invitedEmail || '', 140).toLowerCase();
    const invitedName = sanitizeText(req.body?.invitedName || '', 100);
    const note = sanitizeText(req.body?.note || '', 400);
    const internalNotes = sanitizeText(req.body?.internalNotes || '', 600);
    const expiresInDays = Number(req.body?.expiresInDays || 14);
    const expiresAt =
      Number.isFinite(expiresInDays) && expiresInDays > 0
        ? new Date(Date.now() + Math.min(180, expiresInDays) * 24 * 60 * 60 * 1000)
        : null;

    let invitedUserId: string | null = null;
    if (targetType === 'EXISTING_USER') {
      if (!invitedUsernameOrId) {
        return res.status(400).json({ error: 'Indica el @usuario o ID de MyStudent a invitar.' });
      }
      const cleanU = invitedUsernameOrId.replace(/^@/, '').toLowerCase();
      const [targetUser] = await db
        .select()
        .from(profiles)
        .where(
          or(
            sql`lower(${profiles.username}) = ${cleanU}`,
            sql`${profiles.id}::text = ${invitedUsernameOrId}`
          )
        )
        .limit(1);
      if (!targetUser) {
        return res.status(404).json({ error: 'Usuario de MyStudent no encontrado.' });
      }
      if (targetUser.under14AccessLocked) {
        return res.status(403).json({
          error: 'No se pueden emitir invitaciones de creador a cuentas menores de 14 años.',
        });
      }
      invitedUserId = targetUser.id;
    } else if (!invitedName && !invitedEmail) {
      return res.status(400).json({
        error: 'Para invitaciones externas indica al menos el nombre o el correo del creador.',
      });
    }

    const code = generateSecureCode('CR', 8);
    const token = generateSecureToken(24);

    const [created] = await db
      .insert(creatorInvitations)
      .values({
        code,
        token,
        inviteTargetType: targetType,
        invitedUserId,
        invitedEmail,
        invitedName,
        initialRank,
        status: 'PENDING',
        note,
        internalNotes,
        createdBy: req.profile!.id,
        expiresAt,
      })
      .returning();

    await recordCreatorAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      actionType: 'INVITATION_CREATED',
      targetCreatorId: invitedUserId,
      entityType: 'CREATOR_INVITATION',
      entityId: created.id,
      summary: `Invitación ${targetType} creada (${created.code})`,
      changes: { inviteTargetType: targetType, initialRank },
    });

    if (invitedUserId) {
      await notifyCreatorUsers({
        userIds: [invitedUserId],
        type: 'CREATOR_INVITE_RECEIVED',
        title: 'Has recibido una invitación al Creator Program',
        body: 'El equipo de MyStudent te ha invitado a unirte al Creator Program. Revísala desde tu apartado Creator.',
        linkPath: '/creator',
      });
    }

    res.status(201).json({ invitation: created });
  } catch (err) {
    console.error('POST /admin/creator/invitations error:', err);
    res.status(500).json({ error: 'No se pudo generar la invitación.' });
  }
});

router.patch('/invitations/:id/revoke', async (req: AuthRequest, res) => {
  try {
    const [inv] = await db
      .select()
      .from(creatorInvitations)
      .where(eq(creatorInvitations.id, req.params.id))
      .limit(1);
    if (!inv) return res.status(404).json({ error: 'Invitación no encontrada.' });

    const [updated] = await db
      .update(creatorInvitations)
      .set({ status: 'REVOKED', updatedAt: new Date() })
      .where(eq(creatorInvitations.id, inv.id))
      .returning();

    await recordCreatorAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      actionType: 'INVITATION_REVOKED',
      targetCreatorId: inv.invitedUserId,
      entityType: 'CREATOR_INVITATION',
      entityId: inv.id,
      summary: `Invitación ${inv.code} revocada`,
    });

    res.json({ invitation: updated });
  } catch (err) {
    console.error('PATCH /admin/creator/invitations/:id/revoke error:', err);
    res.status(500).json({ error: 'No se pudo revocar la invitación.' });
  }
});

// ==================== C. CREATORS DIRECTORY & DOSSIER ====================
router.get('/creators', async (req: AuthRequest, res) => {
  try {
    const rankFilter = sanitizeText(req.query.rank, 30).toUpperCase();
    const statusFilter = sanitizeText(req.query.status, 30).toUpperCase();
    const q = sanitizeText(req.query.q, 80).toLowerCase();

    const [mems, visitsRows, refsRows, appsRows] = await Promise.all([
      db
        .select({
          mem: creatorMemberships,
          displayName: profiles.displayName,
          username: profiles.username,
          avatarUrl: profiles.avatarUrl,
          email: profiles.email,
          educationLevel: profiles.educationLevel,
        })
        .from(creatorMemberships)
        .innerJoin(profiles, eq(creatorMemberships.userId, profiles.id))
        .orderBy(desc(creatorMemberships.joinedAt)),
      db.select({ creatorUserId: creatorPromoVisits.creatorUserId }).from(creatorPromoVisits),
      db.select({ creatorUserId: creatorReferrals.creatorUserId }).from(creatorReferrals),
      db
        .select()
        .from(creatorApplications)
        .where(eq(creatorApplications.status, 'APPROVED'))
        .orderBy(desc(creatorApplications.reviewedAt)),
    ]);

    const visitsCount = new Map<string, number>();
    for (const v of visitsRows) {
      visitsCount.set(v.creatorUserId, (visitsCount.get(v.creatorUserId) || 0) + 1);
    }
    const refsCount = new Map<string, number>();
    for (const r of refsRows) {
      refsCount.set(r.creatorUserId, (refsCount.get(r.creatorUserId) || 0) + 1);
    }
    const appByUser = new Map<string, typeof appsRows[number]>();
    for (const a of appsRows) {
      if (!appByUser.has(a.userId)) appByUser.set(a.userId, a);
    }

    const list = mems
      .filter((row) => {
        if (rankFilter && rankFilter !== 'ALL' && row.mem.rank !== rankFilter) return false;
        if (statusFilter && statusFilter !== 'ALL' && row.mem.status !== statusFilter) return false;
        if (q) {
          const hay =
            `${row.displayName} ${row.username || ''} ${row.mem.promoCode} ${row.email}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      })
      .map((row) => {
        const app = appByUser.get(row.mem.userId);
        return {
          ...row.mem,
          user: {
            id: row.mem.userId,
            displayName: row.displayName,
            username: row.username,
            avatarUrl: row.avatarUrl,
            email: row.email,
            educationLevel: row.educationLevel,
          },
          socialLinks: app?.socialLinksJson || [],
          contentTopic: app?.contentTopic || '',
          uniqueVisits: visitsCount.get(row.mem.userId) || 0,
          attributedSignups: refsCount.get(row.mem.userId) || 0,
        };
      });

    res.json({ creators: list });
  } catch (err) {
    console.error('GET /admin/creator/creators error:', err);
    res.status(500).json({ error: 'No se pudo cargar el listado de creadores.' });
  }
});

router.get('/creators/:userId', async (req: AuthRequest, res) => {
  try {
    const userId = req.params.userId;
    const [mem] = await db
      .select()
      .from(creatorMemberships)
      .where(eq(creatorMemberships.userId, userId))
      .limit(1);
    if (!mem) return res.status(404).json({ error: 'Creador no encontrado.' });

    const [profileRow] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1);

    const [promoStats, rankHistory, applications, events, featured, audit] = await Promise.all([
      getCreatorPromoTimeseriesAndTotals(userId, 30),
      db
        .select()
        .from(creatorRankHistory)
        .where(eq(creatorRankHistory.creatorUserId, userId))
        .orderBy(desc(creatorRankHistory.createdAt)),
      db
        .select()
        .from(creatorApplications)
        .where(eq(creatorApplications.userId, userId))
        .orderBy(desc(creatorApplications.createdAt)),
      db
        .select()
        .from(creatorEvents)
        .where(eq(creatorEvents.creatorUserId, userId))
        .orderBy(desc(creatorEvents.startsAt)),
      db
        .select({
          featured: creatorFeaturedPosts,
          postContent: posts.content,
        })
        .from(creatorFeaturedPosts)
        .innerJoin(posts, eq(creatorFeaturedPosts.postId, posts.id))
        .where(eq(creatorFeaturedPosts.creatorUserId, userId))
        .orderBy(desc(creatorFeaturedPosts.createdAt)),
      db
        .select()
        .from(creatorAuditLogs)
        .where(eq(creatorAuditLogs.targetCreatorId, userId))
        .orderBy(desc(creatorAuditLogs.createdAt))
        .limit(40),
    ]);

    res.json({
      membership: mem,
      rankDefinition: getCreatorRankDefinition(mem.rank),
      profile: profileRow
        ? {
            id: profileRow.id,
            displayName: profileRow.displayName,
            username: profileRow.username,
            email: profileRow.email,
            avatarUrl: profileRow.avatarUrl,
            educationLevel: profileRow.educationLevel,
            course: profileRow.course,
            ageTier: profileRow.ageTier,
          }
        : null,
      promoStats,
      rankHistory,
      applications,
      events,
      featuredPosts: featured.map((f) => ({ ...f.featured, postContent: f.postContent })),
      auditLogs: audit,
    });
  } catch (err) {
    console.error('GET /admin/creator/creators/:userId error:', err);
    res.status(500).json({ error: 'No se pudo cargar la ficha del creador.' });
  }
});

router.patch('/creators/:userId/rank', async (req: AuthRequest, res) => {
  try {
    const newRank = req.body?.rank;
    const reason = sanitizeText(req.body?.reason || 'Actualización administrativa de rango', 300);
    if (!isValidCreatorRank(newRank)) {
      return res.status(400).json({ error: 'Rango Creator no válido.' });
    }

    const [existing] = await db
      .select()
      .from(creatorMemberships)
      .where(eq(creatorMemberships.userId, req.params.userId))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Creador no encontrado.' });

    const [updated] = await db
      .update(creatorMemberships)
      .set({ rank: newRank, updatedAt: new Date() })
      .where(eq(creatorMemberships.userId, existing.userId))
      .returning();

    await db.insert(creatorRankHistory).values({
      creatorUserId: existing.userId,
      previousRank: existing.rank,
      newRank,
      previousStatus: existing.status,
      newStatus: existing.status,
      changedBy: req.profile!.id,
      reason,
    });

    const newRankLabel = getCreatorRankDefinition(newRank).name;
    await Promise.all([
      recordCreatorAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        actionType: 'RANK_CHANGED',
        targetCreatorId: existing.userId,
        entityType: 'CREATOR_MEMBERSHIP',
        entityId: existing.userId,
        summary: `Rango cambiado de ${existing.rank} a ${newRankLabel}`,
        changes: { previousRank: existing.rank, newRank, reason },
      }),
      notifyCreatorUsers({
        userIds: [existing.userId],
        type: 'CREATOR_RANK_CHANGED',
        title: `Tu rango ahora es ${newRankLabel}`,
        body: reason || `El equipo administrativo ha actualizado tu rango en MyStudent Creator Program a ${newRankLabel}.`,
        linkPath: '/creator',
      }),
    ]);

    res.json({ membership: updated });
  } catch (err) {
    console.error('PATCH /admin/creator/creators/:userId/rank error:', err);
    res.status(500).json({ error: 'No se pudo cambiar el rango.' });
  }
});

router.patch('/creators/:userId/status', async (req: AuthRequest, res) => {
  try {
    const nextStatus = sanitizeText(req.body?.status, 30).toUpperCase();
    const reason = sanitizeText(req.body?.reason || '', 400);
    if (!['ACTIVE', 'SUSPENDED', 'ENDED'].includes(nextStatus)) {
      return res.status(400).json({ error: 'Estado de colaboración no válido.' });
    }

    const [existing] = await db
      .select()
      .from(creatorMemberships)
      .where(eq(creatorMemberships.userId, req.params.userId))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Creador no encontrado.' });

    const now = new Date();
    const [updated] = await db
      .update(creatorMemberships)
      .set({
        status: nextStatus,
        suspendedAt: nextStatus === 'SUSPENDED' ? now : nextStatus === 'ACTIVE' ? null : existing.suspendedAt,
        endedAt: nextStatus === 'ENDED' ? now : nextStatus === 'ACTIVE' ? null : existing.endedAt,
        suspensionReason: nextStatus === 'ACTIVE' ? '' : reason,
        updatedAt: now,
      })
      .where(eq(creatorMemberships.userId, existing.userId))
      .returning();

    await db.insert(creatorRankHistory).values({
      creatorUserId: existing.userId,
      previousRank: existing.rank,
      newRank: existing.rank,
      previousStatus: existing.status,
      newStatus: nextStatus,
      changedBy: req.profile!.id,
      reason: reason || `Cambio de estado a ${nextStatus}`,
    });

    const notifTitle =
      nextStatus === 'SUSPENDED'
        ? 'Tu colaboración Creator ha sido suspendida'
        : nextStatus === 'ENDED'
        ? 'Colaboración Creator finalizada'
        : 'Tu colaboración Creator ha sido reactivada';

    await Promise.all([
      recordCreatorAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        actionType: `MEMBERSHIP_${nextStatus}`,
        targetCreatorId: existing.userId,
        entityType: 'CREATOR_MEMBERSHIP',
        entityId: existing.userId,
        summary: `Estado cambiado de ${existing.status} a ${nextStatus}`,
        changes: { previousStatus: existing.status, nextStatus, reason },
      }),
      notifyCreatorUsers({
        userIds: [existing.userId],
        type: `CREATOR_STATUS_${nextStatus}`,
        title: notifTitle,
        body: reason || notifTitle,
        linkPath: '/creator',
      }),
    ]);

    res.json({ membership: updated });
  } catch (err) {
    console.error('PATCH /admin/creator/creators/:userId/status error:', err);
    res.status(500).json({ error: 'No se pudo cambiar el estado del creador.' });
  }
});

router.patch('/creators/:userId/code', async (req: AuthRequest, res) => {
  try {
    const [existing] = await db
      .select()
      .from(creatorMemberships)
      .where(eq(creatorMemberships.userId, req.params.userId))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Creador no encontrado.' });

    const rotateToken = Boolean(req.body?.rotateToken);
    const nextCode =
      req.body?.promoCode !== undefined
        ? normalizePromoCode(String(req.body.promoCode))
        : existing.promoCode;

    if (!nextCode || nextCode.length < 4) {
      return res.status(400).json({ error: 'El código promocional debe tener al menos 4 caracteres.' });
    }

    if (nextCode !== existing.promoCode) {
      const collision = await db
        .select({ userId: creatorMemberships.userId })
        .from(creatorMemberships)
        .where(
          and(
            sql`upper(${creatorMemberships.promoCode}) = ${nextCode.toUpperCase()}`,
            sql`${creatorMemberships.userId} <> ${existing.userId}`
          )
        )
        .limit(1);
      if (collision.length > 0) {
        return res.status(409).json({ error: 'Ese código ya está asignado a otro creador.' });
      }
    }

    const nextToken = rotateToken ? generateSecureToken(20) : existing.shareToken;
    const [updated] = await db
      .update(creatorMemberships)
      .set({
        promoCode: nextCode,
        shareToken: nextToken,
        updatedAt: new Date(),
      })
      .where(eq(creatorMemberships.userId, existing.userId))
      .returning();

    await recordCreatorAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      actionType: rotateToken ? 'LINK_REVOKED_AND_ROTATED' : 'PROMO_CODE_UPDATED',
      targetCreatorId: existing.userId,
      entityType: 'CREATOR_MEMBERSHIP',
      entityId: existing.userId,
      summary: rotateToken
        ? 'Enlace anterior revocado y código/token regenerado'
        : `Código actualizado a ${nextCode}`,
      changes: { previousCode: existing.promoCode, nextCode, rotateToken },
    });

    res.json({ membership: updated });
  } catch (err) {
    console.error('PATCH /admin/creator/creators/:userId/code error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el código o enlace.' });
  }
});

router.patch('/creators/:userId/notes', async (req: AuthRequest, res) => {
  try {
    const internalNotes = sanitizeText(req.body?.internalNotes ?? '', 2000);
    const [updated] = await db
      .update(creatorMemberships)
      .set({ internalNotes, updatedAt: new Date() })
      .where(eq(creatorMemberships.userId, req.params.userId))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Creador no encontrado.' });
    res.json({ membership: updated });
  } catch (err) {
    console.error('PATCH /admin/creator/creators/:userId/notes error:', err);
    res.status(500).json({ error: 'No se pudieron guardar las notas internas.' });
  }
});

// ==================== D. CREATOR EVENTS MODERATION ====================
router.get('/events', async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        ev: creatorEvents,
        creatorName: profiles.displayName,
        creatorUsername: profiles.username,
        creatorRank: creatorMemberships.rank,
      })
      .from(creatorEvents)
      .innerJoin(profiles, eq(creatorEvents.creatorUserId, profiles.id))
      .leftJoin(creatorMemberships, eq(creatorEvents.creatorUserId, creatorMemberships.userId))
      .orderBy(desc(creatorEvents.createdAt))
      .limit(150);

    res.json({
      events: rows.map((r) => ({
        ...r.ev,
        creator: {
          id: r.ev.creatorUserId,
          displayName: r.creatorName,
          username: r.creatorUsername,
          creatorRank: r.creatorRank || 'CREATOR',
        },
      })),
    });
  } catch (err) {
    console.error('GET /admin/creator/events error:', err);
    res.status(500).json({ error: 'No se pudieron cargar los eventos de creadores.' });
  }
});

router.post('/events/:id/approve', async (req: AuthRequest, res) => {
  try {
    const [ev] = await db
      .select()
      .from(creatorEvents)
      .where(eq(creatorEvents.id, req.params.id))
      .limit(1);
    if (!ev) return res.status(404).json({ error: 'Evento no encontrado.' });

    const reviewNote = sanitizeText(req.body?.reviewNote || '', 500);
    const [updated] = await db
      .update(creatorEvents)
      .set({
        status: 'APPROVED',
        reviewNote,
        approvedBy: req.profile!.id,
        approvedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(creatorEvents.id, ev.id))
      .returning();

    await syncCreatorEventToCommunity({
      creatorEventId: ev.id,
      adminId: req.profile!.id,
    });

    await Promise.all([
      recordCreatorAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        actionType: 'EVENT_APPROVED',
        targetCreatorId: ev.creatorUserId,
        entityType: 'CREATOR_EVENT',
        entityId: ev.id,
        summary: `Evento aprobado y publicado: "${ev.title}"`,
      }),
      notifyCreatorUsers({
        userIds: [ev.creatorUserId],
        type: 'CREATOR_EVENT_APPROVED',
        title: 'Tu evento ha sido aprobado',
        body: `El evento "${ev.title}" ya está publicado en la comunidad de MyStudent.`,
        linkPath: '/creator',
      }),
    ]);

    res.json({ event: updated });
  } catch (err) {
    console.error('POST /admin/creator/events/:id/approve error:', err);
    res.status(500).json({ error: 'No se pudo aprobar el evento.' });
  }
});

router.post('/events/:id/reject', async (req: AuthRequest, res) => {
  try {
    const [ev] = await db
      .select()
      .from(creatorEvents)
      .where(eq(creatorEvents.id, req.params.id))
      .limit(1);
    if (!ev) return res.status(404).json({ error: 'Evento no encontrado.' });

    const reviewNote = sanitizeText(
      req.body?.reviewNote || 'El evento no cumple los requisitos actuales de programación.',
      500
    );
    const [updated] = await db
      .update(creatorEvents)
      .set({
        status: 'REJECTED',
        reviewNote,
        updatedAt: new Date(),
      })
      .where(eq(creatorEvents.id, ev.id))
      .returning();

    await Promise.all([
      recordCreatorAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        actionType: 'EVENT_REJECTED',
        targetCreatorId: ev.creatorUserId,
        entityType: 'CREATOR_EVENT',
        entityId: ev.id,
        summary: `Evento rechazado: "${ev.title}"`,
      }),
      notifyCreatorUsers({
        userIds: [ev.creatorUserId],
        type: 'CREATOR_EVENT_REJECTED',
        title: 'Tu propuesta de evento no fue aprobada',
        body: reviewNote,
        linkPath: '/creator',
      }),
    ]);

    res.json({ event: updated });
  } catch (err) {
    console.error('POST /admin/creator/events/:id/reject error:', err);
    res.status(500).json({ error: 'No se pudo rechazar el evento.' });
  }
});

router.post('/events/:id/cancel', async (req: AuthRequest, res) => {
  try {
    const [ev] = await db
      .select()
      .from(creatorEvents)
      .where(eq(creatorEvents.id, req.params.id))
      .limit(1);
    if (!ev) return res.status(404).json({ error: 'Evento no encontrado.' });

    const reviewNote = sanitizeText(req.body?.reviewNote || 'Evento cancelado por administración.', 500);
    const [updated] = await db
      .update(creatorEvents)
      .set({ status: 'CANCELLED', reviewNote, updatedAt: new Date() })
      .where(eq(creatorEvents.id, ev.id))
      .returning();

    if (ev.linkedCommunityEventId) {
      await db.delete(communityEvents).where(eq(communityEvents.id, ev.linkedCommunityEventId));
    }

    await recordCreatorAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      actionType: 'EVENT_CANCELLED',
      targetCreatorId: ev.creatorUserId,
      entityType: 'CREATOR_EVENT',
      entityId: ev.id,
      summary: `Evento cancelado: "${ev.title}"`,
    });

    res.json({ event: updated });
  } catch (err) {
    console.error('POST /admin/creator/events/:id/cancel error:', err);
    res.status(500).json({ error: 'No se pudo cancelar el evento.' });
  }
});

// ==================== E. FEATURED POSTS MODERATION ====================
router.get('/featured-posts', async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        featured: creatorFeaturedPosts,
        postContent: posts.content,
        postImageUrl: posts.imageUrl,
        postScopeType: posts.scopeType,
        postCreatedAt: posts.createdAt,
        creatorName: profiles.displayName,
        creatorUsername: profiles.username,
        creatorRank: creatorMemberships.rank,
      })
      .from(creatorFeaturedPosts)
      .innerJoin(posts, eq(creatorFeaturedPosts.postId, posts.id))
      .innerJoin(profiles, eq(creatorFeaturedPosts.creatorUserId, profiles.id))
      .leftJoin(creatorMemberships, eq(creatorFeaturedPosts.creatorUserId, creatorMemberships.userId))
      .orderBy(desc(creatorFeaturedPosts.createdAt))
      .limit(150);

    res.json({
      featuredPosts: rows.map((r) => ({
        ...r.featured,
        postContent: r.postContent,
        postImageUrl: r.postImageUrl,
        postScopeType: r.postScopeType,
        postCreatedAt: r.postCreatedAt,
        creator: {
          id: r.featured.creatorUserId,
          displayName: r.creatorName,
          username: r.creatorUsername,
          creatorRank: r.creatorRank || 'CREATOR',
        },
      })),
    });
  } catch (err) {
    console.error('GET /admin/creator/featured-posts error:', err);
    res.status(500).json({ error: 'No se pudieron cargar las solicitudes de contenido destacado.' });
  }
});

router.post('/featured-posts/:id/approve', async (req: AuthRequest, res) => {
  try {
    const [row] = await db
      .select()
      .from(creatorFeaturedPosts)
      .where(eq(creatorFeaturedPosts.id, req.params.id))
      .limit(1);
    if (!row) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    const durationDays = Math.max(1, Math.min(90, Number(req.body?.durationDays || 7)));
    const featuredUntil = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);
    const reviewNote = sanitizeText(req.body?.reviewNote || '', 400);

    const [updated] = await db
      .update(creatorFeaturedPosts)
      .set({
        status: 'APPROVED',
        featuredUntil,
        reviewedBy: req.profile!.id,
        reviewNote,
        updatedAt: new Date(),
      })
      .where(eq(creatorFeaturedPosts.id, row.id))
      .returning();

    await Promise.all([
      recordCreatorAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        actionType: 'FEATURED_POST_APPROVED',
        targetCreatorId: row.creatorUserId,
        entityType: 'CREATOR_FEATURED_POST',
        entityId: row.id,
        summary: `Publicación destacada aprobada por ${durationDays} días`,
      }),
      notifyCreatorUsers({
        userIds: [row.creatorUserId],
        type: 'CREATOR_POST_FEATURED',
        title: 'Tu publicación ha sido destacada',
        body: `Tu publicación ya aparece en el escaparate destacado de Comunidad durante ${durationDays} días.`,
        linkPath: '/community',
      }),
    ]);

    res.json({ featuredPost: updated });
  } catch (err) {
    console.error('POST /admin/creator/featured-posts/:id/approve error:', err);
    res.status(500).json({ error: 'No se pudo aprobar la publicación destacada.' });
  }
});

router.post('/featured-posts/:id/reject', async (req: AuthRequest, res) => {
  try {
    const [row] = await db
      .select()
      .from(creatorFeaturedPosts)
      .where(eq(creatorFeaturedPosts.id, req.params.id))
      .limit(1);
    if (!row) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    const reviewNote = sanitizeText(
      req.body?.reviewNote || 'Publicación no seleccionada como destacada en esta ocasión.',
      400
    );
    const [updated] = await db
      .update(creatorFeaturedPosts)
      .set({
        status: 'REJECTED',
        reviewedBy: req.profile!.id,
        reviewNote,
        updatedAt: new Date(),
      })
      .where(eq(creatorFeaturedPosts.id, row.id))
      .returning();

    await recordCreatorAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      actionType: 'FEATURED_POST_REJECTED',
      targetCreatorId: row.creatorUserId,
      entityType: 'CREATOR_FEATURED_POST',
      entityId: row.id,
      summary: 'Solicitud de publicación destacada rechazada',
    });

    res.json({ featuredPost: updated });
  } catch (err) {
    console.error('POST /admin/creator/featured-posts/:id/reject error:', err);
    res.status(500).json({ error: 'No se pudo rechazar la solicitud.' });
  }
});

router.post('/featured-posts/:id/remove', async (req: AuthRequest, res) => {
  try {
    const [row] = await db
      .select()
      .from(creatorFeaturedPosts)
      .where(eq(creatorFeaturedPosts.id, req.params.id))
      .limit(1);
    if (!row) return res.status(404).json({ error: 'Elemento no encontrado.' });

    const [updated] = await db
      .update(creatorFeaturedPosts)
      .set({ status: 'REMOVED', reviewedBy: req.profile!.id, updatedAt: new Date() })
      .where(eq(creatorFeaturedPosts.id, row.id))
      .returning();

    await recordCreatorAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      actionType: 'FEATURED_POST_REMOVED',
      targetCreatorId: row.creatorUserId,
      entityType: 'CREATOR_FEATURED_POST',
      entityId: row.id,
      summary: 'Publicación destacada retirada del escaparate',
    });

    res.json({ featuredPost: updated });
  } catch (err) {
    console.error('POST /admin/creator/featured-posts/:id/remove error:', err);
    res.status(500).json({ error: 'No se pudo retirar de destacados.' });
  }
});

// ==================== F. COMMUNICATIONS & SUGGESTIONS ====================
router.get('/communications', async (_req: AuthRequest, res) => {
  try {
    const [comms, suggs] = await Promise.all([
      db.select().from(creatorCommunications).orderBy(desc(creatorCommunications.createdAt)).limit(80),
      db
        .select({
          s: creatorSuggestions,
          creatorName: profiles.displayName,
          creatorUsername: profiles.username,
        })
        .from(creatorSuggestions)
        .innerJoin(profiles, eq(creatorSuggestions.creatorUserId, profiles.id))
        .orderBy(desc(creatorSuggestions.createdAt))
        .limit(80),
    ]);

    res.json({
      communications: comms,
      suggestions: suggs.map((row) => ({
        ...row.s,
        creator: {
          id: row.s.creatorUserId,
          displayName: row.creatorName,
          username: row.creatorUsername,
        },
      })),
    });
  } catch (err) {
    console.error('GET /admin/creator/communications error:', err);
    res.status(500).json({ error: 'No se pudieron cargar las comunicaciones.' });
  }
});

router.post('/communications', async (req: AuthRequest, res) => {
  try {
    const targetAudience = sanitizeText(req.body?.targetAudience || 'ALL', 40).toUpperCase();
    if (!['ALL', 'CREATOR', 'CREATOR_PLUS', 'CREATOR_PARTNER', 'SELECTED'].includes(targetAudience)) {
      return res.status(400).json({ error: 'Audiencia no válida.' });
    }

    const targetUserIds = Array.isArray(req.body?.targetUserIds)
      ? req.body.targetUserIds.map(String).filter(Boolean).slice(0, 100)
      : [];
    if (targetAudience === 'SELECTED' && targetUserIds.length === 0) {
      return res.status(400).json({ error: 'Selecciona al menos un creador destinatario.' });
    }

    const subject = sanitizeText(req.body?.subject, 160);
    const body = sanitizeText(req.body?.body, 2000);
    const commType = sanitizeText(req.body?.commType || 'ANNOUNCEMENT', 40).toUpperCase();
    const linkPath = sanitizeText(req.body?.linkPath || '/creator', 120);

    if (!subject || !body) {
      return res.status(400).json({ error: 'El asunto y el mensaje son obligatorios.' });
    }

    const [created] = await db
      .insert(creatorCommunications)
      .values({
        targetAudience,
        targetUserIdsJson: targetAudience === 'SELECTED' ? targetUserIds : [],
        senderId: req.profile!.id,
        subject,
        body,
        commType: ['ANNOUNCEMENT', 'TEAM_MESSAGE', 'COLLAB_NOTICE', 'PROGRAM_NEWS'].includes(commType)
          ? commType
          : 'ANNOUNCEMENT',
        linkPath,
      })
      .returning();

    const activeMembers = await db
      .select({ userId: creatorMemberships.userId, rank: creatorMemberships.rank })
      .from(creatorMemberships)
      .where(eq(creatorMemberships.status, 'ACTIVE'));

    const recipients = activeMembers
      .filter((m) => {
        if (targetAudience === 'ALL') return true;
        if (targetAudience === 'SELECTED') return targetUserIds.includes(m.userId);
        return m.rank === targetAudience;
      })
      .map((m) => m.userId);

    await Promise.all([
      notifyCreatorUsers({
        userIds: recipients,
        type: 'CREATOR_COMMUNICATION',
        title: subject,
        body: body.slice(0, 220),
        linkPath,
      }),
      recordCreatorAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        actionType: 'COMMUNICATION_SENT',
        entityType: 'CREATOR_COMMUNICATION',
        entityId: created.id,
        summary: `Comunicado enviado a ${targetAudience} (${recipients.length} destinatarios)`,
        changes: { targetAudience, recipientsCount: recipients.length },
      }),
    ]);

    res.status(201).json({ communication: created, recipientsCount: recipients.length });
  } catch (err) {
    console.error('POST /admin/creator/communications error:', err);
    res.status(500).json({ error: 'No se pudo enviar el comunicado.' });
  }
});

router.post('/suggestions/:id/reply', async (req: AuthRequest, res) => {
  try {
    const [existing] = await db
      .select()
      .from(creatorSuggestions)
      .where(eq(creatorSuggestions.id, req.params.id))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Sugerencia no encontrada.' });

    const adminReply = sanitizeText(req.body?.adminReply, 1500);
    if (!adminReply) return res.status(400).json({ error: 'Escribe una respuesta.' });

    const [updated] = await db
      .update(creatorSuggestions)
      .set({
        adminReply,
        status: 'REPLIED',
        repliedBy: req.profile!.id,
        repliedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(creatorSuggestions.id, existing.id))
      .returning();

    await notifyCreatorUsers({
      userIds: [existing.creatorUserId],
      type: 'CREATOR_SUGGESTION_REPLY',
      title: `Respuesta del equipo: ${existing.subject}`,
      body: adminReply.slice(0, 220),
      linkPath: '/creator',
    });

    res.json({ suggestion: updated });
  } catch (err) {
    console.error('POST /admin/creator/suggestions/:id/reply error:', err);
    res.status(500).json({ error: 'No se pudo responder la sugerencia.' });
  }
});

// ==================== G. AUDIT LOGS ====================
router.get('/audit', async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        log: creatorAuditLogs,
        actorName: profiles.displayName,
        actorUsername: profiles.username,
      })
      .from(creatorAuditLogs)
      .leftJoin(profiles, eq(creatorAuditLogs.actorId, profiles.id))
      .orderBy(desc(creatorAuditLogs.createdAt))
      .limit(200);

    const targetIds = Array.from(
      new Set(rows.map((r) => r.log.targetCreatorId).filter(Boolean) as string[])
    );
    const targetProfiles =
      targetIds.length > 0
        ? await db
            .select({ id: profiles.id, displayName: profiles.displayName, username: profiles.username })
            .from(profiles)
            .where(inArray(profiles.id, targetIds))
        : [];
    const targetMap = new Map(targetProfiles.map((t) => [t.id, t]));

    res.json({
      logs: rows.map((r) => ({
        ...r.log,
        actorName: r.actorName || 'Sistema',
        actorUsername: r.actorUsername || null,
        targetCreator: r.log.targetCreatorId ? targetMap.get(r.log.targetCreatorId) || null : null,
      })),
    });
  } catch (err) {
    console.error('GET /admin/creator/audit error:', err);
    res.status(500).json({ error: 'No se pudo cargar el registro de auditoría Creator.' });
  }
});

export default router;
