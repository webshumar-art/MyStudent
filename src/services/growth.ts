import crypto from 'crypto';
import { and, eq, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  classes,
  classInvitations,
  classMembers,
  conversationMembers,
  creatorMemberships,
  friendships,
  groupInvitations,
  groupMembers,
  invitations,
  notifications,
  profiles,
  referrals,
  studyGroups,
  userBlocks,
} from '../db/schema.ts';
import { awardXpAndEvaluate } from './gamification.ts';
import { broadcastToUsers } from './realtime.ts';
import { attributeCreatorSignupByCodeOrToken } from './creator/CreatorService.ts';

// High-entropy unambiguous alphabet (32 chars -> 10 chars = ~50 bits of entropy)
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateSecureCode(prefix: string, length = 10): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  const cleanPrefix = prefix.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  return cleanPrefix ? `${cleanPrefix}-${out.slice(0, 5)}-${out.slice(5)}` : out;
}

export function generateSecureToken(byteLength = 24): string {
  return crypto.randomBytes(byteLength).toString('base64url');
}

function getFileSigningSecret(): string {
  const raw =
    process.env.FILE_SIGNING_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_DB_URL ||
    process.env.DATABASE_URL ||
    process.env.SUPABASE_ANON_KEY ||
    'mystudent-local-signing-fallback';
  return crypto.createHash('sha256').update(`mystudent-files:${raw}`).digest('hex');
}

export function createSignedFileToken(fileId: string, ttlSeconds = 7200): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${fileId}.${exp}`;
  const sig = crypto
    .createHmac('sha256', getFileSigningSecret())
    .update(payload)
    .digest('base64url');
  return `${exp}.${sig}`;
}

export function verifySignedFileToken(fileId: string, token: string): boolean {
  if (!fileId || !token || !token.includes('.')) return false;
  const [expStr, sig] = token.split('.');
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', getFileSigningSecret())
    .update(`${fileId}.${exp}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signAttachmentUrlIfNeeded(attachmentUrl: string | null): string | null {
  if (!attachmentUrl) return null;
  const match = attachmentUrl.match(/^\/api\/files\/([0-9a-f-]{36})$/i);
  if (!match) return attachmentUrl;
  const fileId = match[1];
  const token = createSignedFileToken(fileId);
  return `/api/files/${fileId}?ft=${encodeURIComponent(token)}`;
}

export function computeEffectiveInviteStatus(inv: {
  status: string;
  expiresAt: Date | null;
  maxUses: number | null;
  useCount: number;
}): 'ACTIVE' | 'REVOKED' | 'EXPIRED' | 'EXHAUSTED' {
  if (inv.status === 'REVOKED') return 'REVOKED';
  if (inv.expiresAt && new Date(inv.expiresAt) <= new Date()) return 'EXPIRED';
  if (inv.maxUses !== null && inv.maxUses !== undefined && inv.useCount >= inv.maxUses) {
    return 'EXHAUSTED';
  }
  return 'ACTIVE';
}

export async function getOrCreatePersonalReferralInvite(userId: string) {
  const existing = await db
    .select()
    .from(invitations)
    .where(
      and(
        eq(invitations.creatorId, userId),
        eq(invitations.inviteType, 'REFERRAL'),
        eq(invitations.status, 'ACTIVE')
      )
    )
    .limit(1);

  if (existing.length > 0) {
    const eff = computeEffectiveInviteStatus(existing[0]);
    if (eff === 'ACTIVE') return existing[0];
  }

  const [created] = await db
    .insert(invitations)
    .values({
      creatorId: userId,
      inviteType: 'REFERRAL',
      targetId: null,
      code: generateSecureCode('REF', 10),
      token: generateSecureToken(24),
      status: 'ACTIVE',
      maxUses: null,
      expiresAt: null,
      note: 'Enlace personal de invitación a MyStudent',
    })
    .returning();

  return created;
}

export async function resolvePublicInvitePreview(rawInput: string) {
  const input = rawInput.trim();
  if (!input) {
    return { valid: false, reason: 'Código o enlace de invitación vacío.' };
  }
  const upperCode = input.toUpperCase();

  // 1. Check unified invitations table (by token OR code)
  const [unified] = await db
    .select()
    .from(invitations)
    .where(or(eq(invitations.token, input), eq(invitations.code, upperCode)))
    .limit(1);

  if (unified) {
    const effStatus = computeEffectiveInviteStatus(unified);
    if (effStatus !== 'ACTIVE') {
      return {
        valid: false,
        reason:
          effStatus === 'REVOKED'
            ? 'Esta invitación ha sido revocada.'
            : effStatus === 'EXPIRED'
            ? 'Esta invitación ha caducado.'
            : 'Esta invitación ya ha alcanzado el límite de usos.',
      };
    }

    const [creator] = await db
      .select({ firstName: profiles.firstName, displayName: profiles.displayName })
      .from(profiles)
      .where(eq(profiles.id, unified.creatorId))
      .limit(1);

    let targetName: string | null = null;
    if (unified.inviteType === 'CLASS' && unified.targetId) {
      const [cls] = await db
        .select({ name: classes.name })
        .from(classes)
        .where(eq(classes.id, unified.targetId))
        .limit(1);
      targetName = cls?.name || null;
    } else if (unified.inviteType === 'GROUP' && unified.targetId) {
      const [grp] = await db
        .select({ name: studyGroups.name })
        .from(studyGroups)
        .where(eq(studyGroups.id, unified.targetId))
        .limit(1);
      targetName = grp?.name || null;
    }

    const inviterFirstName =
      creator?.firstName || creator?.displayName?.split(' ')[0] || 'Un estudiante';

    return {
      valid: true,
      inviteType: unified.inviteType as 'REFERRAL' | 'FRIEND' | 'CLASS' | 'GROUP',
      targetName,
      inviterFirstName,
    };
  }

  // 2. Check legacy/existing class_invitations
  const [clsInv] = await db
    .select()
    .from(classInvitations)
    .where(eq(classInvitations.code, upperCode))
    .limit(1);

  if (clsInv) {
    if (clsInv.isRevoked) return { valid: false, reason: 'Invitación de clase revocada.' };
    if (clsInv.expiresAt && new Date(clsInv.expiresAt) <= new Date()) {
      return { valid: false, reason: 'Invitación de clase caducada.' };
    }
    if (clsInv.maxUses && clsInv.useCount >= clsInv.maxUses) {
      return { valid: false, reason: 'Invitación de clase agotada.' };
    }
    const [cls] = await db
      .select({ name: classes.name })
      .from(classes)
      .where(eq(classes.id, clsInv.classId))
      .limit(1);
    return {
      valid: true,
      inviteType: 'CLASS' as const,
      targetName: cls?.name || 'Clase académica',
      inviterFirstName: null,
    };
  }

  // 3. Check legacy/existing group_invitations
  const [grpInv] = await db
    .select()
    .from(groupInvitations)
    .where(eq(groupInvitations.code, upperCode))
    .limit(1);

  if (grpInv) {
    if (grpInv.isRevoked) return { valid: false, reason: 'Invitación de grupo revocada.' };
    if (grpInv.expiresAt && new Date(grpInv.expiresAt) <= new Date()) {
      return { valid: false, reason: 'Invitación de grupo caducada.' };
    }
    if (grpInv.maxUses && grpInv.useCount >= grpInv.maxUses) {
      return { valid: false, reason: 'Invitación de grupo agotada.' };
    }
    const [grp] = await db
      .select({ name: studyGroups.name })
      .from(studyGroups)
      .where(eq(studyGroups.id, grpInv.groupId))
      .limit(1);
    return {
      valid: true,
      inviteType: 'GROUP' as const,
      targetName: grp?.name || 'Grupo de estudio',
      inviterFirstName: null,
    };
  }

  // 4. Check active Creator promo code or share token
  const [creatorMem] = await db
    .select()
    .from(creatorMemberships)
    .where(
      and(
        eq(creatorMemberships.status, 'ACTIVE'),
        or(
          sql`upper(${creatorMemberships.promoCode}) = ${upperCode}`,
          eq(creatorMemberships.shareToken, input)
        )
      )
    )
    .limit(1);

  if (creatorMem) {
    const [creatorProfile] = await db
      .select({ firstName: profiles.firstName, displayName: profiles.displayName })
      .from(profiles)
      .where(eq(profiles.id, creatorMem.userId))
      .limit(1);

    return {
      valid: true,
      inviteType: 'REFERRAL' as const,
      targetName: `Código Creator ${creatorMem.promoCode}`,
      inviterFirstName:
        creatorProfile?.firstName || creatorProfile?.displayName?.split(' ')[0] || 'Creador MyStudent',
    };
  }

  return { valid: false, reason: 'No hemos encontrado ninguna invitación con ese código o enlace.' };
}

export async function acceptInvitationCodeOrToken(
  userId: string,
  rawCodeOrToken: string
): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  inviteType?: 'REFERRAL' | 'FRIEND' | 'CLASS' | 'GROUP';
  targetId?: string | null;
  targetName?: string | null;
  message?: string;
  routeHint?: 'classes' | 'social' | 'dashboard';
}> {
  const input = rawCodeOrToken.trim();
  if (!input) {
    return { ok: false, status: 400, error: 'Introduce un código o token de invitación válido.' };
  }
  const upperCode = input.toUpperCase();

  // Check unified invitations first
  const [unified] = await db
    .select()
    .from(invitations)
    .where(or(eq(invitations.token, input), eq(invitations.code, upperCode)))
    .limit(1);

  if (unified) {
    const effStatus = computeEffectiveInviteStatus(unified);
    if (effStatus !== 'ACTIVE') {
      return {
        ok: false,
        status: 400,
        error:
          effStatus === 'REVOKED'
            ? 'Esta invitación ha sido revocada.'
            : effStatus === 'EXPIRED'
            ? 'Esta invitación ha caducado.'
            : 'Esta invitación ya ha alcanzado su límite máximo de usos.',
      };
    }

    if (unified.creatorId === userId) {
      return {
        ok: false,
        status: 400,
        error: 'No puedes utilizar tu propia invitación o enlace de referido.',
      };
    }

    const txRes = await db.transaction(async (tx) => {
      let targetName: string | null = null;
      let routeHint: 'classes' | 'social' | 'dashboard' = 'dashboard';
      let notifyCreatorMsg = '';

      if (unified.inviteType === 'CLASS') {
        if (!unified.targetId) {
          return { ok: false as const, status: 400, error: 'Invitación de clase incompleta.' };
        }
        const [cls] = await tx
          .select()
          .from(classes)
          .where(eq(classes.id, unified.targetId))
          .limit(1);
        if (!cls) return { ok: false as const, status: 404, error: 'La clase ya no existe.' };

        const existingMember = await tx
          .select()
          .from(classMembers)
          .where(and(eq(classMembers.classId, cls.id), eq(classMembers.userId, userId)))
          .limit(1);

        if (existingMember.length === 0) {
          await tx.insert(classMembers).values({ classId: cls.id, userId, role: 'MEMBER' });
        }
        targetName = cls.name;
        routeHint = 'classes';
        notifyCreatorMsg = `Se unió un estudiante a la clase "${cls.name}" mediante tu invitación.`;
      } else if (unified.inviteType === 'GROUP') {
        if (!unified.targetId) {
          return { ok: false as const, status: 400, error: 'Invitación de grupo incompleta.' };
        }
        const [grp] = await tx
          .select()
          .from(studyGroups)
          .where(eq(studyGroups.id, unified.targetId))
          .limit(1);
        if (!grp) return { ok: false as const, status: 404, error: 'El grupo ya no existe.' };

        const existingMember = await tx
          .select()
          .from(groupMembers)
          .where(and(eq(groupMembers.groupId, grp.id), eq(groupMembers.userId, userId)))
          .limit(1);

        if (existingMember.length === 0) {
          await tx.insert(groupMembers).values({ groupId: grp.id, userId, role: 'MEMBER' });
          if (grp.conversationId) {
            await tx
              .insert(conversationMembers)
              .values({ conversationId: grp.conversationId, userId })
              .onConflictDoNothing();
          }
        }
        targetName = grp.name;
        routeHint = 'social';
        notifyCreatorMsg = `Se unió un estudiante al grupo "${grp.name}" mediante tu invitación.`;
      } else if (unified.inviteType === 'FRIEND') {
        const block = await tx
          .select()
          .from(userBlocks)
          .where(
            or(
              and(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, unified.creatorId)),
              and(eq(userBlocks.blockerId, unified.creatorId), eq(userBlocks.blockedId, userId))
            )
          )
          .limit(1);
        if (block.length > 0) {
          return { ok: false as const, status: 403, error: 'No es posible conectar con este usuario.' };
        }

        const existingFriend = await tx
          .select()
          .from(friendships)
          .where(
            or(
              and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, unified.creatorId)),
              and(eq(friendships.requesterId, unified.creatorId), eq(friendships.addresseeId, userId))
            )
          )
          .limit(1);

        if (existingFriend.length === 0) {
          await tx.insert(friendships).values({
            requesterId: unified.creatorId,
            addresseeId: userId,
            status: 'ACCEPTED',
          });
        } else if (existingFriend[0].status !== 'ACCEPTED') {
          await tx
            .update(friendships)
            .set({ status: 'ACCEPTED', updatedAt: new Date() })
            .where(eq(friendships.id, existingFriend[0].id));
        }
        routeHint = 'social';
        notifyCreatorMsg = 'Aceptaron tu invitación de amistad en MyStudent.';
      } else {
        // REFERRAL
        routeHint = 'dashboard';
      }

      const nextUseCount = unified.useCount + 1;
      const nextStatus =
        unified.maxUses !== null && unified.maxUses !== undefined && nextUseCount >= unified.maxUses
          ? 'EXHAUSTED'
          : 'ACTIVE';

      await tx
        .update(invitations)
        .set({ useCount: nextUseCount, status: nextStatus, updatedAt: new Date() })
        .where(eq(invitations.id, unified.id));

      // Attribute referral ONLY if user has no referrer yet and is not creator
      const [currentProfile] = await tx
        .select()
        .from(profiles)
        .where(eq(profiles.id, userId))
        .limit(1);

      if (currentProfile && !currentProfile.referredById && unified.creatorId !== userId) {
        await tx
          .update(profiles)
          .set({ referredById: unified.creatorId })
          .where(eq(profiles.id, userId));

        await tx
          .insert(referrals)
          .values({
            referrerId: unified.creatorId,
            referredUserId: userId,
            invitationId: unified.id,
            sourceType: unified.inviteType,
            onboardingCompletedAt: currentProfile.onboardingCompleted ? new Date() : null,
          })
          .onConflictDoNothing({ target: referrals.referredUserId });
      }

      if (notifyCreatorMsg) {
        await tx.insert(notifications).values({
          userId: unified.creatorId,
          type: 'INVITE_ACCEPTED',
          title: 'Invitación utilizada',
          body: notifyCreatorMsg,
          linkPath: routeHint === 'classes' ? '/classes' : '/social',
        });
      }

      return {
        ok: true as const,
        status: 200,
        inviteType: unified.inviteType as 'REFERRAL' | 'FRIEND' | 'CLASS' | 'GROUP',
        targetId: unified.targetId,
        targetName,
        routeHint,
      };
    });

    if (!txRes.ok) return txRes;

    if (txRes.inviteType === 'CLASS' && txRes.targetId) {
      await awardXpAndEvaluate(userId, {
        amount: 0,
        sourceType: 'ACHIEVEMENT',
        sourceId: `class-join-${txRes.targetId}`,
        description: 'Unión a clase',
      });
    }
    broadcastToUsers([unified.creatorId], { type: 'notification:new', payload: { refresh: true } });

    return {
      ok: true,
      status: 200,
      inviteType: txRes.inviteType,
      targetId: txRes.targetId,
      targetName: txRes.targetName,
      routeHint: txRes.routeHint,
      message:
        txRes.inviteType === 'CLASS'
          ? `Te has unido a la clase ${txRes.targetName || ''}.`
          : txRes.inviteType === 'GROUP'
          ? `Te has unido al grupo ${txRes.targetName || ''}.`
          : txRes.inviteType === 'FRIEND'
          ? 'Conexión de amistad completada.'
          : 'Invitación registrada correctamente.',
    };
  }

  // Fallback: class_invitations
  const [clsInv] = await db
    .select()
    .from(classInvitations)
    .where(eq(classInvitations.code, upperCode))
    .limit(1);

  if (clsInv) {
    if (clsInv.isRevoked) {
      return { ok: false, status: 404, error: 'El código de clase ha sido revocado.' };
    }
    if (clsInv.expiresAt && new Date(clsInv.expiresAt) <= new Date()) {
      return { ok: false, status: 400, error: 'El código de clase ha caducado.' };
    }
    if (clsInv.maxUses && clsInv.useCount >= clsInv.maxUses) {
      return { ok: false, status: 400, error: 'El código de clase ha alcanzado su límite de usos.' };
    }

    const clsRes = await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(classMembers)
        .where(and(eq(classMembers.classId, clsInv.classId), eq(classMembers.userId, userId)))
        .limit(1);

      if (existing.length === 0) {
        await tx.insert(classMembers).values({ classId: clsInv.classId, userId, role: 'MEMBER' });
        await tx
          .update(classInvitations)
          .set({ useCount: clsInv.useCount + 1 })
          .where(eq(classInvitations.id, clsInv.id));
      }

      const [cls] = await tx.select().from(classes).where(eq(classes.id, clsInv.classId)).limit(1);
      return cls;
    });

    if (!clsRes) return { ok: false, status: 404, error: 'Clase no encontrada.' };

    await awardXpAndEvaluate(userId, {
      amount: 0,
      sourceType: 'ACHIEVEMENT',
      sourceId: `class-join-${clsRes.id}`,
      description: 'Unión a clase',
    });

    return {
      ok: true,
      status: 200,
      inviteType: 'CLASS',
      targetId: clsRes.id,
      targetName: clsRes.name,
      routeHint: 'classes',
      message: `Te has unido a la clase ${clsRes.name}.`,
    };
  }

  // Fallback: group_invitations
  const [grpInv] = await db
    .select()
    .from(groupInvitations)
    .where(eq(groupInvitations.code, upperCode))
    .limit(1);

  if (grpInv) {
    if (grpInv.isRevoked) {
      return { ok: false, status: 404, error: 'El código de grupo ha sido revocado.' };
    }
    if (grpInv.expiresAt && new Date(grpInv.expiresAt) <= new Date()) {
      return { ok: false, status: 400, error: 'El código de grupo ha caducado.' };
    }
    if (grpInv.maxUses && grpInv.useCount >= grpInv.maxUses) {
      return { ok: false, status: 400, error: 'El código de grupo ha alcanzado su límite de usos.' };
    }

    const grpRes = await db.transaction(async (tx) => {
      const [grp] = await tx
        .select()
        .from(studyGroups)
        .where(eq(studyGroups.id, grpInv.groupId))
        .limit(1);
      if (!grp) return null;

      const existing = await tx
        .select()
        .from(groupMembers)
        .where(and(eq(groupMembers.groupId, grp.id), eq(groupMembers.userId, userId)))
        .limit(1);

      if (existing.length === 0) {
        await tx.insert(groupMembers).values({ groupId: grp.id, userId, role: 'MEMBER' });
        if (grp.conversationId) {
          await tx
            .insert(conversationMembers)
            .values({ conversationId: grp.conversationId, userId })
            .onConflictDoNothing();
        }
        await tx
          .update(groupInvitations)
          .set({ useCount: grpInv.useCount + 1 })
          .where(eq(groupInvitations.id, grpInv.id));
      }
      return grp;
    });

    if (!grpRes) return { ok: false, status: 404, error: 'Grupo no encontrado.' };

    return {
      ok: true,
      status: 200,
      inviteType: 'GROUP',
      targetId: grpRes.id,
      targetName: grpRes.name,
      routeHint: 'social',
      message: `Te has unido al grupo ${grpRes.name}.`,
    };
  }

  // Fallback: Creator Program promo code / share token attribution
  const [creatorProfile] = await db
    .select({ onboardingCompleted: profiles.onboardingCompleted })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);

  const creatorAttr = await attributeCreatorSignupByCodeOrToken({
    codeOrToken: input,
    referredUserId: userId,
    onboardingCompleted: Boolean(creatorProfile?.onboardingCompleted),
  });

  if (creatorAttr.error) {
    return { ok: false, status: 400, error: creatorAttr.error };
  }
  if (creatorAttr.attributed) {
    return {
      ok: true,
      status: 200,
      inviteType: 'REFERRAL',
      targetId: null,
      targetName: creatorAttr.promoCode || 'Creator Program',
      routeHint: 'dashboard',
      message: `Código Creator ${creatorAttr.promoCode} aplicado correctamente.`,
    };
  }

  return {
    ok: false,
    status: 404,
    error: 'Código o enlace de invitación no válido o revocado.',
  };
}
