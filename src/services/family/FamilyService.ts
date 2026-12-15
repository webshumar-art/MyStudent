import { and, asc, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  calendarEvents,
  exams,
  familyAccessLogs,
  familyInvitations,
  familyLinks,
  familyNotificationPreferences,
  familyPermissions,
  familyPublicationGroups,
  gradePublications,
  grades,
  notes,
  profiles,
  studySessions,
  subjects,
  tasks,
} from '../../db/schema.ts';
import { dispatchNotification } from '../notifications/NotificationEngine.ts';
import { getSmartStudySchemaStatus } from '../smartStudySchema.ts';
import {
  assertFamilyPermission,
  decryptFamilyInviteCode,
  DEFAULT_FAMILY_PERMISSIONS,
  encryptFamilyInviteCode,
  FAMILY_PERMISSION_KEYS,
  FamilyAccessError,
  type FamilyPermissionKey,
  type FamilyRelationshipType,
  generateFamilyInviteCode,
  generateFamilyInviteToken,
  getAcceptedFamilyLink,
  getLinkPermissionsMap,
  hashFamilySecret,
  isGradeVisibleToFamily,
  maskFamilyCode,
  normalizeFamilyCode,
  recordFamilyAccessLog,
  sanitizePermissionsMap,
  sanitizeRelationshipType,
} from './FamilySecurityService.ts';
import { processDueScheduledPublications } from './GradePublicationService.ts';

function buildBaseUrl(): string {
  return (process.env.APP_URL || '').trim().replace(/\/+$/, '');
}

async function assertFamilySchemaReady() {
  const schema = await getSmartStudySchemaStatus();
  if (!schema.familyV1) {
    throw new FamilyAccessError(
      'El módulo MyStudent Family requiere aplicar la migración 0036.',
      503,
      'FAMILY_SCHEMA_PENDING'
    );
  }
}

// ==================== 1. INVITATIONS & LINKING ====================

export async function createFamilyInvitation(
  studentId: string,
  input: {
    inviteKind?: 'LINK' | 'CODE';
    expiresInHours?: number;
    relationshipHint?: string;
  }
) {
  await assertFamilySchemaReady();

  const inviteKind = input.inviteKind === 'LINK' ? 'LINK' : 'CODE';
  const hours = Math.min(168, Math.max(1, Number(input.expiresInHours || 72)));
  const expiresAt = new Date(Date.now() + hours * 3600 * 1000);
  const relationshipHint = String(input.relationshipHint || '').trim().slice(0, 60);

  const rawToken = generateFamilyInviteToken();
  const rawCode = generateFamilyInviteCode();
  const tokenHash = hashFamilySecret(rawToken);
  const codeHash = hashFamilySecret(normalizeFamilyCode(rawCode));
  const codeEncrypted = encryptFamilyInviteCode(rawCode);
  const codeHint = maskFamilyCode(rawCode);

  const [created] = await db
    .insert(familyInvitations)
    .values({
      studentId,
      createdBy: studentId,
      inviteKind,
      tokenHash,
      invitationCodeHash: codeHash,
      codeEncrypted,
      codeHint,
      relationshipHint,
      maxAttempts: 5,
      attemptCount: 0,
      expiresAt,
    })
    .returning();

  const base = buildBaseUrl();
  const inviteUrl = base ? `${base}/family-invite/${rawToken}` : `/family-invite/${rawToken}`;

  return {
    invitation: {
      id: created.id,
      inviteKind: created.inviteKind,
      codeHint: created.codeHint,
      relationshipHint: created.relationshipHint,
      expiresAt: created.expiresAt,
      createdAt: created.createdAt,
    },
    plainCode: rawCode,
    plainToken: rawToken,
    inviteUrl,
  };
}

export async function listStudentFamilyInvitations(studentId: string) {
  await assertFamilySchemaReady();
  const rows = await db
    .select()
    .from(familyInvitations)
    .where(eq(familyInvitations.studentId, studentId))
    .orderBy(desc(familyInvitations.createdAt))
    .limit(40);

  const nowMs = Date.now();
  return rows.map((inv) => {
    const isRevoked = Boolean(inv.revokedAt);
    const isUsed = Boolean(inv.usedAt);
    const isExpired = new Date(inv.expiresAt).getTime() <= nowMs;
    const status = isRevoked ? 'revoked' : isUsed ? 'used' : isExpired ? 'expired' : 'active';
    const activePlainCode =
      status === 'active' && inv.inviteKind === 'CODE'
        ? decryptFamilyInviteCode(inv.codeEncrypted)
        : null;

    return {
      id: inv.id,
      inviteKind: inv.inviteKind,
      codeHint: inv.codeHint,
      activeCode: activePlainCode,
      relationshipHint: inv.relationshipHint,
      status,
      expiresAt: inv.expiresAt,
      usedAt: inv.usedAt,
      revokedAt: inv.revokedAt,
      createdAt: inv.createdAt,
    };
  });
}

export async function revokeFamilyInvitation(studentId: string, invitationId: string) {
  await assertFamilySchemaReady();
  const [updated] = await db
    .update(familyInvitations)
    .set({ revokedAt: new Date() })
    .where(
      and(eq(familyInvitations.id, invitationId), eq(familyInvitations.studentId, studentId))
    )
    .returning();

  if (!updated) {
    throw new FamilyAccessError('Invitación no encontrada.', 404, 'INVITATION_NOT_FOUND');
  }
  return updated;
}

/**
 * Public-safe preview of a family invite token or code.
 * NEVER leaks student identity, student email, or academic records.
 */
export async function previewFamilyInvitation(codeOrToken: string) {
  const schema = await getSmartStudySchemaStatus();
  if (!schema.familyV1) {
    return { valid: false, reason: 'Invitación no disponible.' };
  }

  const raw = String(codeOrToken || '').trim();
  if (!raw || raw.length < 6) {
    return { valid: false, reason: 'Código o enlace incompleto.' };
  }

  const normalizedCodeHash = hashFamilySecret(normalizeFamilyCode(raw));
  const rawTokenHash = hashFamilySecret(raw);

  const [inv] = await db
    .select({
      id: familyInvitations.id,
      inviteKind: familyInvitations.inviteKind,
      relationshipHint: familyInvitations.relationshipHint,
      expiresAt: familyInvitations.expiresAt,
      usedAt: familyInvitations.usedAt,
      revokedAt: familyInvitations.revokedAt,
      lockedUntil: familyInvitations.lockedUntil,
    })
    .from(familyInvitations)
    .where(
      or(
        eq(familyInvitations.tokenHash, rawTokenHash),
        eq(familyInvitations.invitationCodeHash, normalizedCodeHash)
      )
    )
    .limit(1);

  if (!inv) {
    return { valid: false, reason: 'Invitación no encontrada o no válida.' };
  }
  if (inv.revokedAt) {
    return { valid: false, reason: 'Esta invitación fue revocada por el estudiante.' };
  }
  if (inv.usedAt) {
    return { valid: false, reason: 'Esta invitación de un solo uso ya fue utilizada.' };
  }
  if (inv.lockedUntil && new Date(inv.lockedUntil).getTime() > Date.now()) {
    return { valid: false, reason: 'Invitación bloqueada temporalmente por seguridad.' };
  }
  if (new Date(inv.expiresAt).getTime() <= Date.now()) {
    return { valid: false, reason: 'Esta invitación ha caducado.' };
  }

  return {
    valid: true,
    inviteKind: inv.inviteKind,
    relationshipHint: inv.relationshipHint || null,
    expiresAt: inv.expiresAt,
  };
}

export async function redeemFamilyInvitation(
  familyUserId: string,
  input: {
    codeOrToken: string;
    relationshipType?: FamilyRelationshipType | string;
    minorConsentAcknowledged: boolean;
    consentLegalBasis?: string;
  }
) {
  await assertFamilySchemaReady();

  const raw = String(input.codeOrToken || '').trim();
  if (!raw) {
    throw new FamilyAccessError('Introduce un código o token de invitación.', 400);
  }
  if (!input.minorConsentAcknowledged) {
    throw new FamilyAccessError(
      'Debes confirmar la declaración de parentesco/tutela y la política de protección de datos.',
      400,
      'CONSENT_REQUIRED'
    );
  }

  const normalizedCodeHash = hashFamilySecret(normalizeFamilyCode(raw));
  const rawTokenHash = hashFamilySecret(raw);

  const [inv] = await db
    .select()
    .from(familyInvitations)
    .where(
      or(
        eq(familyInvitations.tokenHash, rawTokenHash),
        eq(familyInvitations.invitationCodeHash, normalizedCodeHash)
      )
    )
    .limit(1);

  if (!inv) {
    throw new FamilyAccessError(
      'Código o enlace de invitación familiar no válido.',
      404,
      'INVITATION_INVALID'
    );
  }

  const now = new Date();
  if (inv.lockedUntil && new Date(inv.lockedUntil).getTime() > now.getTime()) {
    throw new FamilyAccessError(
      'Demasiados intentos fallidos sobre esta invitación. Inténtalo más tarde.',
      429,
      'INVITATION_LOCKED'
    );
  }
  if (inv.revokedAt) {
    throw new FamilyAccessError('Esta invitación fue revocada por el estudiante.', 410, 'INVITATION_REVOKED');
  }
  if (inv.usedAt) {
    throw new FamilyAccessError('Esta invitación ya ha sido utilizada.', 410, 'INVITATION_USED');
  }
  if (new Date(inv.expiresAt).getTime() <= now.getTime()) {
    throw new FamilyAccessError('Esta invitación ha caducado.', 410, 'INVITATION_EXPIRED');
  }
  if (inv.studentId === familyUserId) {
    throw new FamilyAccessError(
      'No puedes utilizar tu propia invitación familiar para vincularte contigo mismo.',
      400,
      'SELF_LINK_FORBIDDEN'
    );
  }

  // Prevent duplicate active or pending link for the same pair
  const [existingPair] = await db
    .select()
    .from(familyLinks)
    .where(
      and(
        eq(familyLinks.studentId, inv.studentId),
        eq(familyLinks.familyUserId, familyUserId),
        inArray(familyLinks.status, ['pending', 'accepted'])
      )
    )
    .limit(1);

  if (existingPair) {
    throw new FamilyAccessError(
      existingPair.status === 'accepted'
        ? 'Ya estás vinculado con este estudiante.'
        : 'Ya tienes una solicitud pendiente con este estudiante.',
      409,
      'LINK_ALREADY_EXISTS'
    );
  }

  // Consume single-use invitation immediately so concurrent races cannot reuse it
  const [consumed] = await db
    .update(familyInvitations)
    .set({
      usedAt: now,
      usedBy: familyUserId,
    })
    .where(and(eq(familyInvitations.id, inv.id), eq(familyInvitations.studentId, inv.studentId)))
    .returning();

  if (!consumed) {
    throw new FamilyAccessError('No se pudo procesar la invitación.', 409);
  }

  const relationshipType = sanitizeRelationshipType(input.relationshipType);
  const consentLegalBasis =
    String(input.consentLegalBasis || '').trim().slice(0, 240) ||
    'Consentimiento familiar / tutela legal verificada por aceptación expresa del estudiante (RGPD/LOPDGDD).';

  const [link] = await db
    .insert(familyLinks)
    .values({
      studentId: inv.studentId,
      familyUserId,
      relationshipType,
      status: 'pending',
      requestedBy: familyUserId,
      invitationId: inv.id,
      minorConsentAcknowledged: true,
      consentLegalBasis,
      expiresAt: new Date(now.getTime() + 14 * 24 * 3600 * 1000),
      updatedAt: now,
    })
    .returning();

  const [familyProfile] = await db
    .select({ displayName: profiles.displayName, firstName: profiles.firstName })
    .from(profiles)
    .where(eq(profiles.id, familyUserId))
    .limit(1);

  const familyName = familyProfile?.displayName || familyProfile?.firstName || 'Un familiar';

  await recordFamilyAccessLog({
    familyLinkId: link.id,
    studentId: inv.studentId,
    familyUserId,
    action: 'LINK_REQUESTED',
    resourceType: 'FAMILY_LINK',
    resourceId: link.id,
    metadata: { relationshipType },
  });

  await dispatchNotification({
    userId: inv.studentId,
    category: 'ACADEMIC',
    type: 'FAMILY_LINK_REQUEST',
    title: 'Nueva solicitud de vinculación familiar',
    body: `${familyName} solicita vincularse con tu cuenta en MyStudent Family. Revisa y aprueba los permisos antes de compartir ningún dato.`,
    linkPath: '/perfil/familia',
    tag: `family-link-req-${link.id}`,
    dedupKey: `family-link-req-${link.id}`,
    dedupWindowMinutes: 10,
  }).catch(() => null);

  return {
    link: {
      id: link.id,
      status: link.status,
      relationshipType: link.relationshipType,
      createdAt: link.createdAt,
    },
    message:
      'Solicitud enviada. El estudiante debe aprobar explícitamente la vinculación y definir tus permisos antes de mostrar datos académicos.',
  };
}

// ==================== 2. STUDENT LINK & PERMISSION MANAGEMENT ====================

export async function listStudentFamilyLinksAndLogs(studentId: string) {
  await assertFamilySchemaReady();

  const links = await db
    .select()
    .from(familyLinks)
    .where(eq(familyLinks.studentId, studentId))
    .orderBy(desc(familyLinks.createdAt));

  const familyIds = Array.from(new Set(links.map((l) => l.familyUserId)));
  const linkIds = links.map((l) => l.id);

  const [familyProfiles, permRows, logRows] = await Promise.all([
    familyIds.length > 0
      ? db
          .select({
            id: profiles.id,
            displayName: profiles.displayName,
            firstName: profiles.firstName,
            lastName: profiles.lastName,
            avatarUrl: profiles.avatarUrl,
            role: profiles.role,
          })
          .from(profiles)
          .where(inArray(profiles.id, familyIds))
      : Promise.resolve([]),
    linkIds.length > 0
      ? db.select().from(familyPermissions).where(inArray(familyPermissions.familyLinkId, linkIds))
      : Promise.resolve([]),
    db
      .select()
      .from(familyAccessLogs)
      .where(eq(familyAccessLogs.studentId, studentId))
      .orderBy(desc(familyAccessLogs.createdAt))
      .limit(60),
  ]);

  const profileMap = new Map(familyProfiles.map((p) => [p.id, p]));
  const permByLink = new Map<string, Record<FamilyPermissionKey, boolean>>();

  for (const link of links) {
    permByLink.set(link.id, {
      grades: false,
      exams: false,
      subjects: false,
      topics: false,
      progress: false,
      tasks: false,
      calendar: false,
    });
  }
  for (const perm of permRows) {
    const map = permByLink.get(perm.familyLinkId);
    if (map && (FAMILY_PERMISSION_KEYS as readonly string[]).includes(perm.permissionKey)) {
      map[perm.permissionKey as FamilyPermissionKey] = Boolean(perm.enabled);
    }
  }

  return {
    links: links.map((l) => ({
      ...l,
      familyUser: profileMap.get(l.familyUserId) || null,
      permissions: permByLink.get(l.id) || DEFAULT_FAMILY_PERMISSIONS,
    })),
    accessLogs: logRows.map((log) => ({
      ...log,
      familyUser: profileMap.get(log.familyUserId) || null,
    })),
  };
}

export async function respondToFamilyLinkRequest(
  studentId: string,
  linkId: string,
  decision: 'accept' | 'reject',
  initialPermissions?: Partial<Record<string, boolean>>
) {
  await assertFamilySchemaReady();

  const [link] = await db
    .select()
    .from(familyLinks)
    .where(and(eq(familyLinks.id, linkId), eq(familyLinks.studentId, studentId)))
    .limit(1);

  if (!link) {
    throw new FamilyAccessError('Solicitud de vinculación no encontrada.', 404);
  }
  if (link.status !== 'pending') {
    throw new FamilyAccessError('Esta solicitud ya fue resuelta anteriormente.', 409);
  }

  const now = new Date();
  if (decision === 'reject') {
    const [updated] = await db
      .update(familyLinks)
      .set({ status: 'rejected', rejectedAt: now, updatedAt: now })
      .where(eq(familyLinks.id, link.id))
      .returning();

    await recordFamilyAccessLog({
      familyLinkId: link.id,
      studentId,
      familyUserId: link.familyUserId,
      action: 'LINK_REJECTED',
      resourceType: 'FAMILY_LINK',
      resourceId: link.id,
    });

    await dispatchNotification({
      userId: link.familyUserId,
      category: 'ACADEMIC',
      type: 'FAMILY_LINK_REJECTED',
      title: 'Solicitud familiar rechazada',
      body: 'El estudiante no ha aprobado la solicitud de vinculación familiar.',
      linkPath: '/family',
      tag: `family-link-rej-${link.id}`,
      dedupKey: `family-link-rej-${link.id}`,
      dedupWindowMinutes: 10,
    }).catch(() => null);

    return { link: updated, permissions: null };
  }

  const perms = sanitizePermissionsMap(initialPermissions, DEFAULT_FAMILY_PERMISSIONS);

  const [updated] = await db
    .update(familyLinks)
    .set({
      status: 'accepted',
      acceptedAt: now,
      updatedAt: now,
    })
    .where(eq(familyLinks.id, link.id))
    .returning();

  for (const key of FAMILY_PERMISSION_KEYS) {
    await db
      .insert(familyPermissions)
      .values({
        familyLinkId: link.id,
        permissionKey: key,
        enabled: perms[key],
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [familyPermissions.familyLinkId, familyPermissions.permissionKey],
        set: { enabled: perms[key], updatedAt: now },
      });
  }

  await recordFamilyAccessLog({
    familyLinkId: link.id,
    studentId,
    familyUserId: link.familyUserId,
    action: 'LINK_ACCEPTED',
    resourceType: 'FAMILY_LINK',
    resourceId: link.id,
    metadata: { permissions: perms },
  });

  const [studentProfile] = await db
    .select({ firstName: profiles.firstName, displayName: profiles.displayName })
    .from(profiles)
    .where(eq(profiles.id, studentId))
    .limit(1);

  await dispatchNotification({
    userId: link.familyUserId,
    category: 'ACADEMIC',
    type: 'FAMILY_LINK_ACCEPTED',
    title: 'Vinculación familiar aprobada',
    body: `${studentProfile?.displayName || studentProfile?.firstName || 'El estudiante'} ha aprobado tu vínculo en MyStudent Family.`,
    linkPath: '/family',
    tag: `family-link-acc-${link.id}`,
    dedupKey: `family-link-acc-${link.id}`,
    dedupWindowMinutes: 10,
  }).catch(() => null);

  return { link: updated, permissions: perms };
}

export async function updateFamilyLinkPermissions(
  studentId: string,
  linkId: string,
  patch: Partial<Record<string, boolean>>
) {
  await assertFamilySchemaReady();

  const [link] = await db
    .select()
    .from(familyLinks)
    .where(and(eq(familyLinks.id, linkId), eq(familyLinks.studentId, studentId)))
    .limit(1);

  if (!link) {
    throw new FamilyAccessError('Vínculo familiar no encontrado.', 404);
  }
  if (link.status !== 'accepted') {
    throw new FamilyAccessError('Solo puedes modificar permisos de vínculos activos.', 400);
  }

  const current = await getLinkPermissionsMap(link.id);
  const next = sanitizePermissionsMap(patch, current);
  const now = new Date();

  for (const key of FAMILY_PERMISSION_KEYS) {
    await db
      .insert(familyPermissions)
      .values({
        familyLinkId: link.id,
        permissionKey: key,
        enabled: next[key],
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [familyPermissions.familyLinkId, familyPermissions.permissionKey],
        set: { enabled: next[key], updatedAt: now },
      });
  }

  await recordFamilyAccessLog({
    familyLinkId: link.id,
    studentId,
    familyUserId: link.familyUserId,
    action: 'PERMISSIONS_UPDATED',
    resourceType: 'FAMILY_PERMISSIONS',
    resourceId: link.id,
    metadata: { permissions: next },
  });

  return next;
}

export async function revokeFamilyLink(actorUserId: string, linkId: string) {
  await assertFamilySchemaReady();

  const [link] = await db
    .select()
    .from(familyLinks)
    .where(
      and(
        eq(familyLinks.id, linkId),
        or(eq(familyLinks.studentId, actorUserId), eq(familyLinks.familyUserId, actorUserId))
      )
    )
    .limit(1);

  if (!link) {
    throw new FamilyAccessError('Vínculo familiar no encontrado.', 404);
  }

  const now = new Date();
  const [updated] = await db
    .update(familyLinks)
    .set({ status: 'revoked', revokedAt: now, updatedAt: now })
    .where(eq(familyLinks.id, link.id))
    .returning();

  // Disable all granular permissions immediately for defense in depth
  await db
    .update(familyPermissions)
    .set({ enabled: false, updatedAt: now })
    .where(eq(familyPermissions.familyLinkId, link.id));

  await recordFamilyAccessLog({
    familyLinkId: link.id,
    studentId: link.studentId,
    familyUserId: link.familyUserId,
    action: actorUserId === link.studentId ? 'LINK_REVOKED_BY_STUDENT' : 'LINK_REVOKED_BY_FAMILY',
    resourceType: 'FAMILY_LINK',
    resourceId: link.id,
  });

  const notifyUserId = actorUserId === link.studentId ? link.familyUserId : link.studentId;
  await dispatchNotification({
    userId: notifyUserId,
    category: 'ACADEMIC',
    type: 'FAMILY_LINK_REVOKED',
    title: 'Vínculo familiar desvinculado',
    body:
      actorUserId === link.studentId
        ? 'El estudiante ha revocado tu acceso en MyStudent Family.'
        : 'Un familiar ha cerrado su vinculación con tu cuenta.',
    linkPath: actorUserId === link.studentId ? '/family' : '/perfil/familia',
    tag: `family-link-rev-${link.id}`,
    dedupKey: `family-link-rev-${link.id}`,
    dedupWindowMinutes: 10,
  }).catch(() => null);

  return updated;
}

// ==================== 3. FAMILY PORTAL READ QUERIES ====================

export async function getFamilyOverview(familyUserId: string) {
  await assertFamilySchemaReady();
  await processDueScheduledPublications();

  const links = await db
    .select()
    .from(familyLinks)
    .where(eq(familyLinks.familyUserId, familyUserId))
    .orderBy(desc(familyLinks.acceptedAt), desc(familyLinks.createdAt));

  const accepted = links.filter((l) => l.status === 'accepted');
  const pending = links.filter((l) => l.status === 'pending');

  const studentIds = Array.from(new Set(accepted.map((l) => l.studentId)));
  const linkIds = accepted.map((l) => l.id);

  const [studentProfiles, permRows] = await Promise.all([
    studentIds.length > 0
      ? db
          .select({
            id: profiles.id,
            displayName: profiles.displayName,
            firstName: profiles.firstName,
            lastName: profiles.lastName,
            avatarUrl: profiles.avatarUrl,
            educationLevel: profiles.educationLevel,
            course: profiles.course,
            schoolName: profiles.schoolName,
          })
          .from(profiles)
          .where(inArray(profiles.id, studentIds))
      : Promise.resolve([]),
    linkIds.length > 0
      ? db.select().from(familyPermissions).where(inArray(familyPermissions.familyLinkId, linkIds))
      : Promise.resolve([]),
  ]);

  const studentMap = new Map(studentProfiles.map((s) => [s.id, s]));
  const permsByLink = new Map<string, Record<FamilyPermissionKey, boolean>>();
  for (const link of accepted) {
    permsByLink.set(link.id, {
      grades: false,
      exams: false,
      subjects: false,
      topics: false,
      progress: false,
      tasks: false,
      calendar: false,
    });
  }
  for (const p of permRows) {
    const map = permsByLink.get(p.familyLinkId);
    if (map && (FAMILY_PERMISSION_KEYS as readonly string[]).includes(p.permissionKey)) {
      map[p.permissionKey as FamilyPermissionKey] = Boolean(p.enabled);
    }
  }

  return {
    students: accepted
      .map((l) => {
        const student = studentMap.get(l.studentId);
        if (!student) return null;
        return {
          linkId: l.id,
          relationshipType: l.relationshipType,
          acceptedAt: l.acceptedAt,
          student,
          permissions: permsByLink.get(l.id)!,
        };
      })
      .filter(Boolean),
    pendingRequests: pending.map((l) => ({
      id: l.id,
      relationshipType: l.relationshipType,
      status: l.status,
      createdAt: l.createdAt,
    })),
  };
}

async function getPublishedGradesStrict(studentId: string) {
  await processDueScheduledPublications(studentId);
  const now = new Date();

  const [gradeRows, pubRows, subjectRows] = await Promise.all([
    db.select().from(grades).where(eq(grades.userId, studentId)).orderBy(desc(grades.gradedAt)),
    db.select().from(gradePublications).where(eq(gradePublications.studentId, studentId)),
    db.select().from(subjects).where(eq(subjects.userId, studentId)),
  ]);

  const pubByGradeId = new Map(pubRows.map((p) => [p.gradeId, p]));
  const subjectMap = new Map(subjectRows.map((s) => [s.id, s]));

  const visibleGrades = gradeRows
    .filter((g) => isGradeVisibleToFamily(pubByGradeId.get(g.id), now))
    .map((g) => {
      const pub = pubByGradeId.get(g.id)!;
      const subj = subjectMap.get(g.subjectId);
      return {
        id: g.id,
        subjectId: g.subjectId,
        subjectName: subj?.name || 'Asignatura',
        subjectColor: subj?.color || '#2563EB',
        term: g.term,
        gradeType: g.gradeType,
        gradeLabel: g.gradeLabel,
        countsTowardAverage: g.countsTowardAverage,
        assessmentName: g.assessmentName,
        score: g.score,
        maxScore: g.maxScore,
        gradedAt: g.gradedAt,
        comment: g.comment,
        publishedAt: pub.publishedAt,
      };
    });

  // Safe scheduled metadata (NEVER includes score, gradeLabel, or comment!)
  const upcomingScheduled = pubRows
    .filter(
      (p) =>
        p.status === 'SCHEDULED' &&
        p.scheduledAt &&
        new Date(p.scheduledAt).getTime() > now.getTime()
    )
    .map((p) => {
      const g = gradeRows.find((gr) => gr.id === p.gradeId);
      const subj = g ? subjectMap.get(g.subjectId) : null;
      return {
        publicationId: p.id,
        subjectName: subj?.name || 'Asignatura',
        subjectColor: subj?.color || '#2563EB',
        scheduledAt: p.scheduledAt,
        timezone: p.timezone,
        term: g?.term || 1,
      };
    })
    .sort((a, b) => new Date(a.scheduledAt!).getTime() - new Date(b.scheduledAt!).getTime());

  return { visibleGrades, upcomingScheduled, subjectMap };
}

export async function getStudentPortalDashboard(familyUserId: string, studentId: string) {
  await assertFamilySchemaReady();
  const link = await getAcceptedFamilyLink(familyUserId, studentId);
  const perms = await getLinkPermissionsMap(link.id);

  const [studentProfile] = await db
    .select({
      id: profiles.id,
      displayName: profiles.displayName,
      firstName: profiles.firstName,
      lastName: profiles.lastName,
      avatarUrl: profiles.avatarUrl,
      educationLevel: profiles.educationLevel,
      course: profiles.course,
      schoolName: profiles.schoolName,
    })
    .from(profiles)
    .where(eq(profiles.id, studentId))
    .limit(1);

  if (!studentProfile) {
    throw new FamilyAccessError('Estudiante no encontrado.', 404);
  }

  let latestGrades: Awaited<ReturnType<typeof getPublishedGradesStrict>>['visibleGrades'] = [];
  let upcomingPublications: Awaited<
    ReturnType<typeof getPublishedGradesStrict>
  >['upcomingScheduled'] = [];
  let publishedAverageOnTen: number | null = null;

  if (perms.grades) {
    const res = await getPublishedGradesStrict(studentId);
    latestGrades = res.visibleGrades.slice(0, 6);
    upcomingPublications = res.upcomingScheduled.slice(0, 6);
    const counted = res.visibleGrades.filter((g) => g.countsTowardAverage !== false);
    if (counted.length > 0) {
      publishedAverageOnTen = Number(
        (
          counted.reduce((acc, g) => acc + (g.score / Math.max(0.01, g.maxScore)) * 10, 0) /
          counted.length
        ).toFixed(2)
      );
    }
  } else if (perms.calendar) {
    const res = await getPublishedGradesStrict(studentId);
    upcomingPublications = res.upcomingScheduled.slice(0, 6);
  }

  const [subjRows, examRows, taskRows] = await Promise.all([
    perms.subjects || perms.topics
      ? db.select().from(subjects).where(eq(subjects.userId, studentId))
      : Promise.resolve([]),
    perms.exams || perms.calendar
      ? db.select().from(exams).where(eq(exams.userId, studentId)).orderBy(asc(exams.examDate))
      : Promise.resolve([]),
    perms.tasks
      ? db.select().from(tasks).where(eq(tasks.userId, studentId)).orderBy(desc(tasks.updatedAt))
      : Promise.resolve([]),
  ]);

  const now = new Date();
  const upcomingExams = examRows
    .filter((ex) => ex.status !== 'CANCELLED' && new Date(ex.examDate) >= new Date(now.setHours(0, 0, 0, 0)))
    .slice(0, 5)
    .map((ex) => ({
      id: ex.id,
      title: ex.title,
      examDate: ex.examDate,
      startTime: ex.startTime || ex.examTime,
      subjectName: subjRows.find((s) => s.id === ex.subjectId)?.name || null,
      prepStatus: ex.prepStatus,
    }));

  const completedTasks = taskRows.filter((t) => t.status === 'COMPLETED').length;

  await recordFamilyAccessLog({
    familyLinkId: link.id,
    studentId,
    familyUserId,
    action: 'VIEW_DASHBOARD',
    resourceType: 'DASHBOARD',
    resourceId: studentId,
  });

  return {
    student: studentProfile,
    relationshipType: link.relationshipType,
    permissions: perms,
    summary: {
      subjectsCount: perms.subjects ? subjRows.length : null,
      publishedGradesCount: perms.grades ? latestGrades.length : null,
      publishedAverageOnTen,
      upcomingScheduledCount: perms.grades || perms.calendar ? upcomingPublications.length : null,
      upcomingExamsCount: perms.exams ? upcomingExams.length : null,
      tasksCompleted: perms.tasks ? completedTasks : null,
      tasksTotal: perms.tasks ? taskRows.length : null,
    },
    latestGrades,
    upcomingPublications,
    upcomingExams,
    recentTasks: perms.tasks ? taskRows.slice(0, 5) : [],
  };
}

export async function getStudentGradesForFamily(familyUserId: string, studentId: string) {
  await assertFamilySchemaReady();
  const { link, permissions } = await assertFamilyPermission(familyUserId, studentId, 'grades');
  const { visibleGrades, upcomingScheduled } = await getPublishedGradesStrict(studentId);

  let examsList: Array<{
    id: string;
    title: string;
    subjectId: string | null;
    examDate: Date;
    term: number | null;
    prepStatus: string;
  }> = [];
  if (permissions.exams) {
    examsList = await db
      .select({
        id: exams.id,
        title: exams.title,
        subjectId: exams.subjectId,
        examDate: exams.examDate,
        term: exams.term,
        prepStatus: exams.prepStatus,
      })
      .from(exams)
      .where(eq(exams.userId, studentId))
      .orderBy(desc(exams.examDate));
  }

  const publishedGroups = await db
    .select()
    .from(familyPublicationGroups)
    .where(
      and(
        eq(familyPublicationGroups.studentId, studentId),
        eq(familyPublicationGroups.status, 'PUBLISHED')
      )
    )
    .orderBy(desc(familyPublicationGroups.publishedAt));

  await recordFamilyAccessLog({
    familyLinkId: link.id,
    studentId,
    familyUserId,
    action: 'VIEW_GRADES',
    resourceType: 'GRADES',
    resourceId: studentId,
    metadata: { visibleCount: visibleGrades.length },
  });

  return {
    grades: visibleGrades,
    upcomingScheduled: permissions.calendar || permissions.grades ? upcomingScheduled : [],
    publishedGroups: publishedGroups.filter(
      (g) => g.publishedAt && new Date(g.publishedAt).getTime() <= Date.now()
    ),
    exams: examsList,
  };
}

export async function getStudentSubjectsAndTopicsForFamily(familyUserId: string, studentId: string) {
  await assertFamilySchemaReady();
  const link = await getAcceptedFamilyLink(familyUserId, studentId);
  const perms = await getLinkPermissionsMap(link.id);

  if (!perms.subjects && !perms.topics) {
    throw new FamilyAccessError(
      'El estudiante no ha habilitado el acceso a asignaturas ni temas.',
      403,
      'FAMILY_PERMISSION_DENIED'
    );
  }

  const [subjectRows, sharedStudyNotes] = await Promise.all([
    db.select().from(subjects).where(eq(subjects.userId, studentId)).orderBy(asc(subjects.name)),
    perms.topics
      ? db
          .select({
            id: notes.id,
            subjectId: notes.subjectId,
            title: notes.title,
            summary: notes.summary,
            category: notes.category,
            studyStatus: notes.studyStatus,
            topicTags: notes.topicTags,
            learnedDate: notes.learnedDate,
            updatedAt: notes.updatedAt,
          })
          .from(notes)
          .where(eq(notes.userId, studentId))
          .orderBy(desc(notes.updatedAt))
      : Promise.resolve([]),
  ]);

  await recordFamilyAccessLog({
    familyLinkId: link.id,
    studentId,
    familyUserId,
    action: 'VIEW_SUBJECTS_TOPICS',
    resourceType: 'SUBJECTS',
    resourceId: studentId,
  });

  return {
    subjects: subjectRows.map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color,
      teacher: perms.subjects ? s.teacher : '',
      classroom: perms.subjects ? s.classroom : '',
      description: perms.subjects ? s.description : '',
      topicsJson: perms.topics ? s.topicsJson : [],
    })),
    notesSummary: perms.topics ? sharedStudyNotes : [],
    permissions: {
      subjects: perms.subjects,
      topics: perms.topics,
    },
  };
}

export async function getStudentProgressForFamily(familyUserId: string, studentId: string) {
  await assertFamilySchemaReady();
  const { link, permissions } = await assertFamilyPermission(familyUserId, studentId, 'progress');

  const [subjectRows, taskRows, sessionRows] = await Promise.all([
    db.select().from(subjects).where(eq(subjects.userId, studentId)),
    permissions.tasks
      ? db.select().from(tasks).where(eq(tasks.userId, studentId))
      : Promise.resolve([]),
    db
      .select({
        subjectId: studySessions.subjectId,
        durationSeconds: studySessions.durationSeconds,
        startedAt: studySessions.startedAt,
        status: studySessions.status,
      })
      .from(studySessions)
      .where(eq(studySessions.userId, studentId)),
  ]);

  // Crucial security boundary: if `grades` permission is disabled, NEVER expose published grades or averages inside Progress!
  let gradeEvolution: Array<{
    id: string;
    label: string;
    subjectName: string;
    subjectColor: string;
    term: number | null;
    date: Date;
    scoreOnTen: number;
  }> = [];
  let termComparison: Array<{ term: number; averageOnTen: number | null; count: number }> = [];
  let bySubjectGrades = new Map<string, number | null>();

  if (permissions.grades) {
    const { visibleGrades } = await getPublishedGradesStrict(studentId);
    const counted = visibleGrades.filter((g) => g.countsTowardAverage !== false);

    gradeEvolution = [...counted]
      .sort((a, b) => new Date(a.gradedAt).getTime() - new Date(b.gradedAt).getTime())
      .map((g) => ({
        id: g.id,
        label: g.assessmentName,
        subjectName: g.subjectName,
        subjectColor: g.subjectColor,
        term: g.term,
        date: g.gradedAt,
        scoreOnTen: Number(((g.score / Math.max(0.01, g.maxScore)) * 10).toFixed(2)),
      }));

    termComparison = ([1, 2, 3] as const).map((t) => {
      const items = counted.filter((g) => g.term === t);
      const avg =
        items.length > 0
          ? Number(
              (
                items.reduce((acc, g) => acc + (g.score / Math.max(0.01, g.maxScore)) * 10, 0) /
                items.length
              ).toFixed(2)
            )
          : null;
      return { term: t, averageOnTen: avg, count: items.length };
    });

    for (const s of subjectRows) {
      const sGrades = counted.filter((g) => g.subjectId === s.id);
      bySubjectGrades.set(
        s.id,
        sGrades.length > 0
          ? Number(
              (
                sGrades.reduce((acc, g) => acc + (g.score / Math.max(0.01, g.maxScore)) * 10, 0) /
                sGrades.length
              ).toFixed(2)
            )
          : null
      );
    }
  }

  const completedSessions = sessionRows.filter((s) => s.status === 'COMPLETED' || s.durationSeconds > 0);
  const totalStudyMinutes = Math.round(
    completedSessions.reduce((acc, s) => acc + Math.max(0, s.durationSeconds || 0), 0) / 60
  );

  const subjectProgress = subjectRows.map((s) => {
    const sTasks = taskRows.filter((t) => t.subjectId === s.id);
    const sCompleted = sTasks.filter((t) => t.status === 'COMPLETED').length;
    const sMinutes = Math.round(
      completedSessions
        .filter((ss) => ss.subjectId === s.id)
        .reduce((acc, ss) => acc + Math.max(0, ss.durationSeconds || 0), 0) / 60
    );
    return {
      id: s.id,
      name: s.name,
      color: s.color,
      topicsCount: permissions.topics && Array.isArray(s.topicsJson) ? s.topicsJson.length : null,
      tasksTotal: permissions.tasks ? sTasks.length : null,
      tasksCompleted: permissions.tasks ? sCompleted : null,
      studyMinutes: sMinutes,
      averageOnTen: permissions.grades ? (bySubjectGrades.get(s.id) ?? null) : null,
    };
  });

  await recordFamilyAccessLog({
    familyLinkId: link.id,
    studentId,
    familyUserId,
    action: 'VIEW_PROGRESS',
    resourceType: 'PROGRESS',
    resourceId: studentId,
  });

  return {
    gradesIncluded: permissions.grades,
    gradeEvolution,
    termComparison,
    totalStudyMinutes,
    sessionsCount: completedSessions.length,
    subjectProgress,
  };
}

export async function getStudentCalendarForFamily(familyUserId: string, studentId: string) {
  await assertFamilySchemaReady();
  const { link, permissions } = await assertFamilyPermission(familyUserId, studentId, 'calendar');

  const [subjectRows, eventRows, examRows, taskRows, pubRes] = await Promise.all([
    db.select().from(subjects).where(eq(subjects.userId, studentId)),
    db.select().from(calendarEvents).where(eq(calendarEvents.userId, studentId)).orderBy(asc(calendarEvents.startAt)),
    permissions.exams
      ? db.select().from(exams).where(eq(exams.userId, studentId)).orderBy(asc(exams.examDate))
      : Promise.resolve([]),
    permissions.tasks
      ? db.select().from(tasks).where(eq(tasks.userId, studentId)).orderBy(asc(tasks.dueDate))
      : Promise.resolve([]),
    permissions.grades || permissions.calendar
      ? getPublishedGradesStrict(studentId)
      : Promise.resolve({ upcomingScheduled: [], visibleGrades: [], subjectMap: new Map() }),
  ]);

  const subjectMap = new Map(subjectRows.map((s) => [s.id, s]));

  await recordFamilyAccessLog({
    familyLinkId: link.id,
    studentId,
    familyUserId,
    action: 'VIEW_CALENDAR',
    resourceType: 'CALENDAR',
    resourceId: studentId,
  });

  return {
    events: eventRows.map((ev) => ({
      id: ev.id,
      title: ev.title,
      eventType: ev.eventType,
      startAt: ev.startAt,
      endAt: ev.endAt,
      allDay: ev.allDay,
      subjectName: ev.subjectId ? subjectMap.get(ev.subjectId)?.name || null : null,
      subjectColor: ev.subjectId ? subjectMap.get(ev.subjectId)?.color || '#2563EB' : '#2563EB',
    })),
    exams: examRows.map((ex) => ({
      id: ex.id,
      title: ex.title,
      examDate: ex.examDate,
      startTime: ex.startTime || ex.examTime,
      status: ex.status,
      subjectName: ex.subjectId ? subjectMap.get(ex.subjectId)?.name || null : null,
      subjectColor: ex.subjectId ? subjectMap.get(ex.subjectId)?.color || '#DC2626' : '#DC2626',
    })),
    tasks: taskRows
      .filter((t) => Boolean(t.dueDate))
      .map((t) => ({
        id: t.id,
        title: t.title,
        dueDate: t.dueDate,
        status: t.status,
        priority: t.priority,
        subjectName: t.subjectId ? subjectMap.get(t.subjectId)?.name || null : null,
      })),
    upcomingPublications: pubRes.upcomingScheduled,
  };
}

export async function getFamilyNotificationPreferences(userId: string) {
  const schema = await getSmartStudySchemaStatus();
  if (!schema.familyV1) {
    return {
      userId,
      linkRequests: true,
      linkUpdates: true,
      gradePublished: true,
      termSummaryPublished: true,
      scheduledUpcoming: true,
      accessAlerts: true,
    };
  }
  const [row] = await db
    .select()
    .from(familyNotificationPreferences)
    .where(eq(familyNotificationPreferences.userId, userId))
    .limit(1);

  if (row) return row;

  const [created] = await db
    .insert(familyNotificationPreferences)
    .values({ userId })
    .onConflictDoNothing()
    .returning();
  return (
    created || {
      userId,
      linkRequests: true,
      linkUpdates: true,
      gradePublished: true,
      termSummaryPublished: true,
      scheduledUpcoming: true,
      accessAlerts: true,
    }
  );
}

export async function updateFamilyNotificationPreferences(
  userId: string,
  patch: Partial<{
    linkRequests: boolean;
    linkUpdates: boolean;
    gradePublished: boolean;
    termSummaryPublished: boolean;
    scheduledUpcoming: boolean;
    accessAlerts: boolean;
  }>
) {
  await assertFamilySchemaReady();
  const current = await getFamilyNotificationPreferences(userId);
  const next = {
    linkRequests: typeof patch.linkRequests === 'boolean' ? patch.linkRequests : current.linkRequests,
    linkUpdates: typeof patch.linkUpdates === 'boolean' ? patch.linkUpdates : current.linkUpdates,
    gradePublished:
      typeof patch.gradePublished === 'boolean' ? patch.gradePublished : current.gradePublished,
    termSummaryPublished:
      typeof patch.termSummaryPublished === 'boolean'
        ? patch.termSummaryPublished
        : current.termSummaryPublished,
    scheduledUpcoming:
      typeof patch.scheduledUpcoming === 'boolean'
        ? patch.scheduledUpcoming
        : current.scheduledUpcoming,
    accessAlerts: typeof patch.accessAlerts === 'boolean' ? patch.accessAlerts : current.accessAlerts,
    updatedAt: new Date(),
  };

  const [saved] = await db
    .insert(familyNotificationPreferences)
    .values({ userId, ...next })
    .onConflictDoUpdate({
      target: familyNotificationPreferences.userId,
      set: next,
    })
    .returning();

  return saved;
}
