import crypto from 'crypto';
import { and, asc, desc, eq, gte, inArray, or, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import {
  communityEventParticipants,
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
  notifications,
  posts,
  profiles,
  type CreatorSocialLinkItem,
} from '../../db/schema.ts';
import { generateSecureCode, generateSecureToken } from '../growth.ts';
import { recordAdminAudit } from '../audit.ts';
import { broadcastToUsers } from '../realtime.ts';
import {
  CREATOR_PROGRAM_TERMS_SUMMARY,
  CREATOR_RANK_CATALOG,
  CREATOR_TERMS_VERSION,
  getCreatorRankDefinition,
  isValidCreatorRank,
  type CreatorRankKey,
} from './ranks.ts';

export interface CreatorAuditInput {
  actorId: string;
  actorRole: string;
  actionType: string;
  targetCreatorId?: string | null;
  entityType: string;
  entityId?: string | null;
  summary: string;
  changes?: Record<string, unknown>;
}

export function sanitizeText(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function normalizePromoCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 28);
}

export function isValidSafeUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeSocialLinks(input: unknown): CreatorSocialLinkItem[] {
  if (!Array.isArray(input)) return [];
  const clean: CreatorSocialLinkItem[] = [];
  for (const item of input.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const platform = sanitizeText(rec.platform, 40);
    const url = sanitizeText(rec.url, 300);
    const handle = sanitizeText(rec.handle, 80);
    if (!platform && !url && !handle) continue;
    if (url && !isValidSafeUrl(url)) continue;
    clean.push({
      platform: platform || 'Red social',
      url,
      ...(handle ? { handle } : {}),
    });
  }
  return clean;
}

export function hashVisitorFingerprint(ip: string, userAgent: string): string {
  const salt =
    process.env.CREATOR_ANALYTICS_SALT ||
    process.env.ANALYTICS_HASH_SALT ||
    'mystudent-creator-privacy-salt';
  return crypto
    .createHash('sha256')
    .update(`${salt}:${ip.trim()}:${userAgent.trim().slice(0, 140)}`)
    .digest('hex')
    .slice(0, 32);
}

export async function getActiveCreatorRankMap(
  userIds: string[]
): Promise<Map<string, CreatorRankKey>> {
  const result = new Map<string, CreatorRankKey>();
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0 || !isDatabaseConfigured()) return result;

  try {
    const rows = await db
      .select({
        userId: creatorMemberships.userId,
        rank: creatorMemberships.rank,
      })
      .from(creatorMemberships)
      .where(
        and(
          inArray(creatorMemberships.userId, uniqueIds),
          eq(creatorMemberships.status, 'ACTIVE')
        )
      );

    for (const r of rows) {
      if (isValidCreatorRank(r.rank)) {
        result.set(r.userId, r.rank);
      }
    }
  } catch {
    // Graceful fallback if migration not yet applied in mocked unit test
  }
  return result;
}

export async function getActiveCreatorRank(userId: string): Promise<CreatorRankKey | null> {
  const map = await getActiveCreatorRankMap([userId]);
  return map.get(userId) ?? null;
}

export async function generateUniqueCreatorPromoCode(seedName: string): Promise<string> {
  const base =
    seedName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6) || 'CREA';

  for (let attempt = 0; attempt < 8; attempt++) {
    const rand = generateSecureCode('', 4);
    const candidate = `${base}-${rand}`;
    const existing = await db
      .select({ userId: creatorMemberships.userId })
      .from(creatorMemberships)
      .where(sql`upper(${creatorMemberships.promoCode}) = ${candidate.toUpperCase()}`)
      .limit(1);
    if (existing.length === 0) {
      return candidate;
    }
  }
  return `MY-${generateSecureCode('', 8)}`;
}

export async function recordCreatorAudit(input: CreatorAuditInput) {
  try {
    await db.insert(creatorAuditLogs).values({
      actorId: input.actorId,
      actorRole: input.actorRole || 'ADMIN',
      actionType: input.actionType,
      targetCreatorId: input.targetCreatorId ?? null,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      summary: sanitizeText(input.summary, 400),
      changesJson: input.changes || {},
    });
    await recordAdminAudit({
      actorId: input.actorId,
      actorRole: input.actorRole || 'ADMIN',
      action: `CREATOR_${input.actionType}`,
      targetType: input.entityType,
      targetId: input.entityId || input.targetCreatorId || null,
      metadata: {
        summary: input.summary,
        ...(input.changes || {}),
      },
    });
  } catch (err) {
    console.error('[CreatorAudit] Error recording audit:', err);
  }
}

export async function notifyCreatorUsers(params: {
  userIds: string[];
  type: string;
  title: string;
  body: string;
  linkPath?: string;
  dedupeKeyMinutes?: number;
}) {
  const targets = Array.from(new Set(params.userIds.filter(Boolean)));
  if (targets.length === 0) return;

  try {
    const dedupeCutoff = new Date(Date.now() - (params.dedupeKeyMinutes ?? 5) * 60 * 1000);
    const recent = await db
      .select({ userId: notifications.userId, title: notifications.title })
      .from(notifications)
      .where(
        and(
          inArray(notifications.userId, targets),
          eq(notifications.type, params.type),
          gte(notifications.createdAt, dedupeCutoff)
        )
      );

    const recentSet = new Set(recent.map((r) => `${r.userId}:${r.title}`));
    const filteredTargets = targets.filter((uid) => !recentSet.has(`${uid}:${params.title}`));
    if (filteredTargets.length === 0) return;

    await db.insert(notifications).values(
      filteredTargets.map((uid) => ({
        userId: uid,
        type: params.type,
        title: sanitizeText(params.title, 160),
        body: sanitizeText(params.body, 500),
        linkPath: params.linkPath || '/creator',
      }))
    );

    broadcastToUsers(filteredTargets, {
      type: 'notification:new',
      payload: { refresh: true, category: 'creator' },
    });
  } catch (err) {
    console.error('[CreatorNotify] Error notifying users:', err);
  }
}

export async function notifyAdminTeam(params: {
  type: string;
  title: string;
  body: string;
  linkPath?: string;
}) {
  try {
    const admins = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(eq(profiles.status, 'ACTIVE'), inArray(profiles.role, ['ADMIN', 'SUPERADMIN'])));
    await notifyCreatorUsers({
      userIds: admins.map((a) => a.id),
      type: params.type,
      title: params.title,
      body: params.body,
      linkPath: params.linkPath || '/admin',
      dedupeKeyMinutes: 2,
    });
  } catch (err) {
    console.error('[CreatorNotifyAdmins] Error:', err);
  }
}

export async function recordCreatorPromoVisit(params: {
  codeOrToken: string;
  ip: string;
  userAgent: string;
  sourcePath?: string;
}): Promise<{
  matched: boolean;
  promoCode?: string;
  creatorDisplayName?: string;
  creatorRank?: CreatorRankKey;
}> {
  const clean = params.codeOrToken.trim();
  if (!clean || !isDatabaseConfigured()) return { matched: false };

  const upper = clean.toUpperCase();
  const [membership] = await db
    .select()
    .from(creatorMemberships)
    .where(
      and(
        eq(creatorMemberships.status, 'ACTIVE'),
        or(
          sql`upper(${creatorMemberships.promoCode}) = ${upper}`,
          eq(creatorMemberships.shareToken, clean)
        )
      )
    )
    .limit(1);

  if (!membership) return { matched: false };

  const visitDate = new Date().toISOString().slice(0, 10);
  const fingerprint = hashVisitorFingerprint(params.ip, params.userAgent);

  await db
    .insert(creatorPromoVisits)
    .values({
      creatorUserId: membership.userId,
      promoCode: membership.promoCode,
      visitorFingerprintHash: fingerprint,
      visitDate,
      hitCount: 1,
      sourcePath: sanitizeText(params.sourcePath, 160),
    })
    .onConflictDoUpdate({
      target: [
        creatorPromoVisits.creatorUserId,
        creatorPromoVisits.visitorFingerprintHash,
        creatorPromoVisits.visitDate,
      ],
      set: {
        hitCount: sql`${creatorPromoVisits.hitCount} + 1`,
        updatedAt: new Date(),
      },
    });

  const [creator] = await db
    .select({
      firstName: profiles.firstName,
      displayName: profiles.displayName,
    })
    .from(profiles)
    .where(eq(profiles.id, membership.userId))
    .limit(1);

  return {
    matched: true,
    promoCode: membership.promoCode,
    creatorDisplayName: creator?.firstName || creator?.displayName?.split(' ')[0] || 'Creador MyStudent',
    creatorRank: isValidCreatorRank(membership.rank) ? membership.rank : 'CREATOR',
  };
}

export async function attributeCreatorSignupByCodeOrToken(params: {
  codeOrToken: string;
  referredUserId: string;
  onboardingCompleted: boolean;
}): Promise<{ attributed: boolean; creatorUserId?: string; promoCode?: string; error?: string }> {
  const clean = params.codeOrToken.trim();
  if (!clean || !isDatabaseConfigured()) return { attributed: false };
  const upper = clean.toUpperCase();

  const [membership] = await db
    .select()
    .from(creatorMemberships)
    .where(
      and(
        eq(creatorMemberships.status, 'ACTIVE'),
        or(
          sql`upper(${creatorMemberships.promoCode}) = ${upper}`,
          eq(creatorMemberships.shareToken, clean)
        )
      )
    )
    .limit(1);

  if (!membership) return { attributed: false };

  if (membership.userId === params.referredUserId) {
    return { attributed: false, error: 'No puedes utilizar tu propio código de creador.' };
  }

  const [existingRef] = await db
    .select({ id: creatorReferrals.id })
    .from(creatorReferrals)
    .where(eq(creatorReferrals.referredUserId, params.referredUserId))
    .limit(1);

  if (existingRef) {
    return { attributed: false };
  }

  await db
    .insert(creatorReferrals)
    .values({
      creatorUserId: membership.userId,
      referredUserId: params.referredUserId,
      promoCode: membership.promoCode,
      onboardingCompletedAt: params.onboardingCompleted ? new Date() : null,
    })
    .onConflictDoNothing({ target: creatorReferrals.referredUserId });

  return {
    attributed: true,
    creatorUserId: membership.userId,
    promoCode: membership.promoCode,
  };
}

export async function markCreatorReferralOnboardingCompleted(referredUserId: string) {
  if (!isDatabaseConfigured()) return;
  try {
    await db
      .update(creatorReferrals)
      .set({ onboardingCompletedAt: new Date() })
      .where(
        and(
          eq(creatorReferrals.referredUserId, referredUserId),
          sql`${creatorReferrals.onboardingCompletedAt} IS NULL`
        )
      );
  } catch {
    // non-fatal
  }
}

export async function getCreatorPromoTimeseriesAndTotals(creatorUserId: string, days = 30) {
  const sinceDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const sinceDateKey = sinceDate.toISOString().slice(0, 10);

  const [visitRows, referralRows] = await Promise.all([
    db
      .select({
        visitDate: creatorPromoVisits.visitDate,
        hitCount: creatorPromoVisits.hitCount,
      })
      .from(creatorPromoVisits)
      .where(eq(creatorPromoVisits.creatorUserId, creatorUserId)),
    db
      .select({
        createdAt: creatorReferrals.createdAt,
        onboardingCompletedAt: creatorReferrals.onboardingCompletedAt,
      })
      .from(creatorReferrals)
      .where(eq(creatorReferrals.creatorUserId, creatorUserId)),
  ]);

  const uniqueVisitsTotal = visitRows.length;
  const totalVisitHits = visitRows.reduce((acc, r) => acc + Number(r.hitCount || 1), 0);
  const attributedSignupsTotal = referralRows.length;
  const completedOnboardingTotal = referralRows.filter((r) => Boolean(r.onboardingCompletedAt)).length;
  const conversionRate =
    uniqueVisitsTotal > 0
      ? Number(((attributedSignupsTotal / uniqueVisitsTotal) * 100).toFixed(1))
      : 0;

  const visitsByDay = new Map<string, number>();
  for (const v of visitRows) {
    if (v.visitDate >= sinceDateKey) {
      visitsByDay.set(v.visitDate, (visitsByDay.get(v.visitDate) || 0) + 1);
    }
  }

  const signupsByDay = new Map<string, number>();
  for (const ref of referralRows) {
    const dk = new Date(ref.createdAt).toISOString().slice(0, 10);
    if (dk >= sinceDateKey) {
      signupsByDay.set(dk, (signupsByDay.get(dk) || 0) + 1);
    }
  }

  const series: Array<{ date: string; label: string; visits: number; signups: number }> = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
    series.push({
      date: key,
      label,
      visits: visitsByDay.get(key) || 0,
      signups: signupsByDay.get(key) || 0,
    });
  }

  return {
    uniqueVisitsTotal,
    totalVisitHits,
    attributedSignupsTotal,
    completedOnboardingTotal,
    conversionRate,
    series,
  };
}

export async function buildCreatorHubPayload(userId: string) {
  const [membership] = await db
    .select()
    .from(creatorMemberships)
    .where(eq(creatorMemberships.userId, userId))
    .limit(1);

  if (!membership) return null;

  const rankDef = getCreatorRankDefinition(membership.rank);
  const [
    promoStats,
    rankHistory,
    eventsList,
    featuredList,
    eligiblePosts,
    commsRows,
    suggestionsRows,
  ] = await Promise.all([
    getCreatorPromoTimeseriesAndTotals(userId, 30),
    db
      .select()
      .from(creatorRankHistory)
      .where(eq(creatorRankHistory.creatorUserId, userId))
      .orderBy(desc(creatorRankHistory.createdAt))
      .limit(30),
    db
      .select()
      .from(creatorEvents)
      .where(eq(creatorEvents.creatorUserId, userId))
      .orderBy(desc(creatorEvents.startsAt)),
    db
      .select({
        featured: creatorFeaturedPosts,
        postContent: posts.content,
        postImageUrl: posts.imageUrl,
        postCreatedAt: posts.createdAt,
        postScopeType: posts.scopeType,
        postDeleted: posts.isDeleted,
      })
      .from(creatorFeaturedPosts)
      .innerJoin(posts, eq(creatorFeaturedPosts.postId, posts.id))
      .where(eq(creatorFeaturedPosts.creatorUserId, userId))
      .orderBy(desc(creatorFeaturedPosts.createdAt)),
    db
      .select({
        id: posts.id,
        content: posts.content,
        imageUrl: posts.imageUrl,
        createdAt: posts.createdAt,
        scopeType: posts.scopeType,
      })
      .from(posts)
      .where(
        and(eq(posts.authorId, userId), eq(posts.scopeType, 'GLOBAL'), eq(posts.isDeleted, false))
      )
      .orderBy(desc(posts.createdAt))
      .limit(40),
    db
      .select()
      .from(creatorCommunications)
      .orderBy(desc(creatorCommunications.createdAt))
      .limit(50),
    db
      .select()
      .from(creatorSuggestions)
      .where(eq(creatorSuggestions.creatorUserId, userId))
      .orderBy(desc(creatorSuggestions.createdAt))
      .limit(30),
  ]);

  // Attach safe participant counts to creator events (never expose private emails/PII)
  const linkedEventIds = eventsList
    .map((e) => e.linkedCommunityEventId)
    .filter(Boolean) as string[];
  const participantMap = new Map<string, { going: number; maybe: number; names: string[] }>();

  if (linkedEventIds.length > 0) {
    const partRows = await db
      .select({
        eventId: communityEventParticipants.eventId,
        status: communityEventParticipants.status,
        displayName: profiles.displayName,
        username: profiles.username,
      })
      .from(communityEventParticipants)
      .innerJoin(profiles, eq(communityEventParticipants.userId, profiles.id))
      .where(inArray(communityEventParticipants.eventId, linkedEventIds));

    for (const p of partRows) {
      const entry = participantMap.get(p.eventId) || { going: 0, maybe: 0, names: [] };
      if (p.status === 'GOING') {
        entry.going += 1;
        if (entry.names.length < 25) {
          entry.names.push(p.username ? `${p.displayName} (@${p.username})` : p.displayName);
        }
      } else if (p.status === 'MAYBE') {
        entry.maybe += 1;
      }
      participantMap.set(p.eventId, entry);
    }
  }

  const visibleComms = commsRows.filter((c) => {
    if (c.targetAudience === 'ALL') return true;
    if (c.targetAudience === membership.rank) return true;
    if (c.targetAudience === 'SELECTED' && Array.isArray(c.targetUserIdsJson)) {
      return c.targetUserIdsJson.includes(userId);
    }
    return false;
  });

  // Safe membership projection (excludes admin-only internalNotes!)
  const safeMembership = {
    userId: membership.userId,
    rank: membership.rank as CreatorRankKey,
    status: membership.status,
    promoCode: membership.promoCode,
    shareToken: membership.shareToken,
    termsAcceptedAt: membership.termsAcceptedAt,
    termsVersion: membership.termsVersion,
    acceptedTermsSummary: membership.acceptedTermsSummary || CREATOR_PROGRAM_TERMS_SUMMARY,
    joinedAt: membership.joinedAt,
    suspendedAt: membership.suspendedAt,
    endedAt: membership.endedAt,
    suspensionReason: membership.suspensionReason,
  };

  return {
    membership: safeMembership,
    rankDefinition: rankDef,
    promoStats,
    rankHistory,
    events: eventsList.map((ev) => {
      const pStats = ev.linkedCommunityEventId
        ? participantMap.get(ev.linkedCommunityEventId)
        : undefined;
      return {
        ...ev,
        goingCount: pStats?.going || 0,
        maybeCount: pStats?.maybe || 0,
        participantsPreview: rankDef.capabilities.advancedEventTools
          ? pStats?.names || []
          : [],
      };
    }),
    featuredPosts: featuredList.map((row) => ({
      ...row.featured,
      postContent: row.postContent,
      postImageUrl: row.postImageUrl,
      postCreatedAt: row.postCreatedAt,
      postDeleted: row.postDeleted,
    })),
    eligiblePosts,
    communications: visibleComms,
    suggestions: suggestionsRows,
    programTermsSummary: CREATOR_PROGRAM_TERMS_SUMMARY,
    programTermsVersion: CREATOR_TERMS_VERSION,
    allRanks: Object.values(CREATOR_RANK_CATALOG),
  };
}

export async function approveCreatorApplicationTx(params: {
  applicationId: string;
  adminId: string;
  adminRole: string;
  assignedRank?: CreatorRankKey;
  publicFeedback?: string;
  internalNotes?: string;
}) {
  const rank: CreatorRankKey =
    params.assignedRank && isValidCreatorRank(params.assignedRank)
      ? params.assignedRank
      : 'CREATOR';

  const outcome = await db.transaction(async (tx) => {
    const [app] = await tx
      .select()
      .from(creatorApplications)
      .where(eq(creatorApplications.id, params.applicationId))
      .limit(1);

    if (!app) return { ok: false as const, status: 404, error: 'Solicitud no encontrada.' };
    if (app.status === 'WITHDRAWN') {
      return { ok: false as const, status: 400, error: 'El solicitante retiró esta solicitud.' };
    }

    const [applicant] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.id, app.userId))
      .limit(1);
    if (!applicant) return { ok: false as const, status: 404, error: 'Perfil no encontrado.' };

    const now = new Date();
    const [updatedApp] = await tx
      .update(creatorApplications)
      .set({
        status: 'APPROVED',
        reviewedBy: params.adminId,
        reviewedAt: now,
        ...(params.publicFeedback !== undefined
          ? { publicFeedback: sanitizeText(params.publicFeedback, 600) }
          : {}),
        ...(params.internalNotes !== undefined
          ? { internalNotes: sanitizeText(params.internalNotes, 1000) }
          : {}),
        updatedAt: now,
      })
      .where(eq(creatorApplications.id, app.id))
      .returning();

    const [existingMem] = await tx
      .select()
      .from(creatorMemberships)
      .where(eq(creatorMemberships.userId, app.userId))
      .limit(1);

    let membership;
    if (existingMem) {
      const [updMem] = await tx
        .update(creatorMemberships)
        .set({
          rank,
          status: 'ACTIVE',
          suspendedAt: null,
          endedAt: null,
          suspensionReason: '',
          updatedAt: now,
        })
        .where(eq(creatorMemberships.userId, app.userId))
        .returning();
      membership = updMem;

      await tx.insert(creatorRankHistory).values({
        creatorUserId: app.userId,
        previousRank: existingMem.rank,
        newRank: rank,
        previousStatus: existingMem.status,
        newStatus: 'ACTIVE',
        changedBy: params.adminId,
        reason: 'Aprobación de solicitud del Creator Program',
      });
    } else {
      const promoCode = await generateUniqueCreatorPromoCode(
        app.creatorName || applicant.username || applicant.displayName
      );
      const shareToken = generateSecureToken(20);
      const [newMem] = await tx
        .insert(creatorMemberships)
        .values({
          userId: app.userId,
          rank,
          status: 'ACTIVE',
          promoCode,
          shareToken,
          termsAcceptedAt: now,
          termsVersion: app.termsVersion || CREATOR_TERMS_VERSION,
          acceptedTermsSummary: CREATOR_PROGRAM_TERMS_SUMMARY,
          joinedAt: now,
        })
        .returning();
      membership = newMem;

      await tx.insert(creatorRankHistory).values({
        creatorUserId: app.userId,
        previousRank: null,
        newRank: rank,
        previousStatus: null,
        newStatus: 'ACTIVE',
        changedBy: params.adminId,
        reason: 'Bienvenida oficial al MyStudent Creator Program',
      });
    }

    return { ok: true as const, application: updatedApp, membership };
  });

  if (!outcome.ok) return outcome;

  const rankLabel = getCreatorRankDefinition(rank).name;
  await Promise.all([
    recordCreatorAudit({
      actorId: params.adminId,
      actorRole: params.adminRole,
      actionType: 'APPLICATION_APPROVED',
      targetCreatorId: outcome.application.userId,
      entityType: 'CREATOR_APPLICATION',
      entityId: outcome.application.id,
      summary: `Solicitud aprobada con rango ${rankLabel} y código ${outcome.membership.promoCode}`,
      changes: { rank, promoCode: outcome.membership.promoCode },
    }),
    notifyCreatorUsers({
      userIds: [outcome.application.userId],
      type: 'CREATOR_APPROVED',
      title: '¡Bienvenido al MyStudent Creator Program!',
      body: `Tu solicitud ha sido aprobada con rango ${rankLabel}. Ya tienes acceso al Creator Hub y tu código ${outcome.membership.promoCode}.`,
      linkPath: '/creator',
    }),
  ]);

  return outcome;
}

export async function syncCreatorEventToCommunity(params: {
  creatorEventId: string;
  adminId: string;
}) {
  const [ev] = await db
    .select()
    .from(creatorEvents)
    .where(eq(creatorEvents.id, params.creatorEventId))
    .limit(1);
  if (!ev) return null;

  if (ev.linkedCommunityEventId) {
    await db
      .update(communityEvents)
      .set({
        title: ev.title,
        description: ev.description,
        location: ev.location,
        startsAt: ev.startsAt,
        endsAt: ev.endsAt,
        updatedAt: new Date(),
      })
      .where(eq(communityEvents.id, ev.linkedCommunityEventId));
    return ev.linkedCommunityEventId;
  }

  const [createdComm] = await db
    .insert(communityEvents)
    .values({
      creatorId: ev.creatorUserId,
      scopeType: 'GLOBAL',
      groupId: null,
      classId: null,
      title: ev.title,
      description: ev.description,
      startsAt: ev.startsAt,
      endsAt: ev.endsAt,
      location: ev.location,
      imageUrl: null,
    })
    .returning();

  await db.insert(communityEventParticipants).values({
    eventId: createdComm.id,
    userId: ev.creatorUserId,
    status: 'GOING',
  });

  await db
    .update(creatorEvents)
    .set({
      linkedCommunityEventId: createdComm.id,
      updatedAt: new Date(),
    })
    .where(eq(creatorEvents.id, ev.id));

  return createdComm.id;
}

export async function getFeaturedCommunityHighlights(limit = 6) {
  if (!isDatabaseConfigured()) return [];
  const now = new Date();
  const rows = await db
    .select({
      featured: creatorFeaturedPosts,
      post: posts,
      authorDisplayName: profiles.displayName,
      authorUsername: profiles.username,
      authorAvatarUrl: profiles.avatarUrl,
      creatorRank: creatorMemberships.rank,
      creatorStatus: creatorMemberships.status,
    })
    .from(creatorFeaturedPosts)
    .innerJoin(posts, eq(creatorFeaturedPosts.postId, posts.id))
    .innerJoin(profiles, eq(posts.authorId, profiles.id))
    .innerJoin(creatorMemberships, eq(creatorFeaturedPosts.creatorUserId, creatorMemberships.userId))
    .where(
      and(
        eq(creatorFeaturedPosts.status, 'APPROVED'),
        eq(creatorMemberships.status, 'ACTIVE'),
        eq(posts.isDeleted, false),
        eq(posts.scopeType, 'GLOBAL'),
        or(
          sql`${creatorFeaturedPosts.featuredUntil} IS NULL`,
          gte(creatorFeaturedPosts.featuredUntil, now)
        )
      )
    )
    .orderBy(desc(creatorFeaturedPosts.priorityBoost), desc(creatorFeaturedPosts.createdAt))
    .limit(limit);

  return rows.map((r) => ({
    featuredId: r.featured.id,
    postId: r.post.id,
    content: r.post.content,
    imageUrl: r.post.imageUrl,
    createdAt: r.post.createdAt,
    featuredUntil: r.featured.featuredUntil,
    priorityBoost: r.featured.priorityBoost,
    author: {
      id: r.post.authorId,
      displayName: r.authorDisplayName,
      username: r.authorUsername,
      avatarUrl: r.authorAvatarUrl,
      creatorRank: isValidCreatorRank(r.creatorRank) ? r.creatorRank : 'CREATOR',
    },
  }));
}

export async function getCreatorOverviewStatsForAdmin(days = 30) {
  const [
    memberships,
    apps,
    invites,
    visits,
    refs,
    events,
    featured,
  ] = await Promise.all([
    db.select().from(creatorMemberships),
    db.select().from(creatorApplications),
    db.select().from(creatorInvitations),
    db.select().from(creatorPromoVisits),
    db.select().from(creatorReferrals),
    db.select().from(creatorEvents),
    db.select().from(creatorFeaturedPosts),
  ]);

  const byRank = {
    CREATOR: memberships.filter((m) => m.status === 'ACTIVE' && m.rank === 'CREATOR').length,
    CREATOR_PLUS: memberships.filter((m) => m.status === 'ACTIVE' && m.rank === 'CREATOR_PLUS').length,
    CREATOR_PARTNER: memberships.filter(
      (m) => m.status === 'ACTIVE' && m.rank === 'CREATOR_PARTNER'
    ).length,
  };

  const sinceDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const sinceKey = sinceDate.toISOString().slice(0, 10);

  const visitsMap = new Map<string, number>();
  for (const v of visits) {
    if (v.visitDate >= sinceKey) {
      visitsMap.set(v.visitDate, (visitsMap.get(v.visitDate) || 0) + 1);
    }
  }
  const refsMap = new Map<string, number>();
  for (const r of refs) {
    const dk = new Date(r.createdAt).toISOString().slice(0, 10);
    if (dk >= sinceKey) {
      refsMap.set(dk, (refsMap.get(dk) || 0) + 1);
    }
  }
  const appsMap = new Map<string, number>();
  for (const a of apps) {
    const dk = new Date(a.submittedAt).toISOString().slice(0, 10);
    if (dk >= sinceKey) {
      appsMap.set(dk, (appsMap.get(dk) || 0) + 1);
    }
  }

  const timeSeries: Array<{
    date: string;
    label: string;
    visits: number;
    signups: number;
    applications: number;
  }> = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
    timeSeries.push({
      date: key,
      label,
      visits: visitsMap.get(key) || 0,
      signups: refsMap.get(key) || 0,
      applications: appsMap.get(key) || 0,
    });
  }

  return {
    metrics: {
      totalCollaborators: memberships.length,
      activeCollaborators: memberships.filter((m) => m.status === 'ACTIVE').length,
      suspendedCollaborators: memberships.filter((m) => m.status === 'SUSPENDED').length,
      endedCollaborators: memberships.filter((m) => m.status === 'ENDED').length,
      byRank,
      pendingApplications: apps.filter(
        (a) => a.status === 'PENDING' || a.status === 'IN_REVIEW'
      ).length,
      totalApplications: apps.length,
      sentInvitations: invites.length,
      pendingInvitations: invites.filter((i) => i.status === 'PENDING').length,
      totalUniqueVisits: visits.length,
      attributedSignups: refs.length,
      eventsTotal: events.length,
      pendingEvents: events.filter((e) => e.status === 'PENDING_APPROVAL').length,
      approvedEvents: events.filter((e) => e.status === 'APPROVED').length,
      featuredPostsApproved: featured.filter((f) => f.status === 'APPROVED').length,
      pendingFeaturedPosts: featured.filter((f) => f.status === 'PENDING').length,
    },
    timeSeries,
  };
}
