import { and, asc, desc, eq, inArray, lte } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import {
  familyLinks,
  familyNotificationPreferences,
  familyPermissions,
  familyPublicationGroupItems,
  familyPublicationGroups,
  gradePublications,
  grades,
  profiles,
  subjects,
} from '../../db/schema.ts';
import { dispatchNotification } from '../notifications/NotificationEngine.ts';
import { getSmartStudySchemaStatus } from '../smartStudySchema.ts';
import {
  FamilyAccessError,
  type PublicationStatus,
  type PublicationType,
} from './FamilySecurityService.ts';

export interface GradePublicationInput {
  publicationType: PublicationType;
  scheduledAt?: string | null;
  timezone?: string | null;
  groupId?: string | null;
}

export interface PublicationGroupInput {
  title: string;
  description?: string;
  publicationType: PublicationType;
  scheduledAt?: string | null;
  timezone?: string | null;
  gradeIds?: string[];
  term?: number | null;
  subjectId?: string | null;
}

export function sanitizeTimezone(raw?: string | null): string {
  const candidate = String(raw || '').trim() || 'Europe/Madrid';
  try {
    new Intl.DateTimeFormat('es-ES', { timeZone: candidate });
    return candidate;
  } catch {
    return 'Europe/Madrid';
  }
}

export function resolvePublicationState(
  input: {
    publicationType: PublicationType;
    scheduledAt?: string | null;
    timezone?: string | null;
  },
  now: Date = new Date()
): {
  publicationType: PublicationType;
  status: PublicationStatus;
  scheduledAt: Date | null;
  publishedAt: Date | null;
  timezone: string;
} {
  const timezone = sanitizeTimezone(input.timezone);
  const pubType: PublicationType =
    input.publicationType === 'IMMEDIATE' || input.publicationType === 'SCHEDULED'
      ? input.publicationType
      : 'MANUAL';

  if (pubType === 'IMMEDIATE') {
    return {
      publicationType: 'IMMEDIATE',
      status: 'PUBLISHED',
      scheduledAt: null,
      publishedAt: now,
      timezone,
    };
  }

  if (pubType === 'SCHEDULED') {
    if (!input.scheduledAt) {
      throw new FamilyAccessError(
        'Debes indicar fecha y hora futuras para una publicación programada.',
        400,
        'SCHEDULE_DATE_REQUIRED'
      );
    }
    const parsed = new Date(input.scheduledAt);
    if (Number.isNaN(parsed.getTime())) {
      throw new FamilyAccessError('La fecha programada no es válida.', 400, 'INVALID_SCHEDULE_DATE');
    }
    if (parsed.getTime() <= now.getTime() - 10_000) {
      throw new FamilyAccessError(
        'La fecha y hora programada deben ser posteriores al momento actual.',
        400,
        'SCHEDULE_MUST_BE_FUTURE'
      );
    }
    return {
      publicationType: 'SCHEDULED',
      status: 'SCHEDULED',
      scheduledAt: parsed,
      publishedAt: null,
      timezone,
    };
  }

  return {
    publicationType: 'MANUAL',
    status: 'PRIVATE',
    scheduledAt: null,
    publishedAt: null,
    timezone,
  };
}

async function getEligibleFamilyUsersForGradeNotification(studentId: string) {
  const rows = await db
    .select({
      familyUserId: familyLinks.familyUserId,
      linkId: familyLinks.id,
      permEnabled: familyPermissions.enabled,
    })
    .from(familyLinks)
    .innerJoin(
      familyPermissions,
      and(
        eq(familyPermissions.familyLinkId, familyLinks.id),
        eq(familyPermissions.permissionKey, 'grades')
      )
    )
    .where(and(eq(familyLinks.studentId, studentId), eq(familyLinks.status, 'accepted')));

  const enabledIds = rows.filter((r) => r.permEnabled).map((r) => r.familyUserId);
  if (enabledIds.length === 0) return [];

  const prefs = await db
    .select()
    .from(familyNotificationPreferences)
    .where(inArray(familyNotificationPreferences.userId, enabledIds));
  const prefMap = new Map(prefs.map((p) => [p.userId, p]));

  return enabledIds.filter((uid) => {
    const p = prefMap.get(uid);
    return p ? p.gradePublished : true;
  });
}

async function notifyFamilyAboutPublication(params: {
  studentId: string;
  subjectName?: string;
  isGroup?: boolean;
  groupTitle?: string;
  publicationId: string;
  scheduledFrom?: boolean;
}) {
  try {
    const [studentProfile] = await db
      .select({ firstName: profiles.firstName, displayName: profiles.displayName })
      .from(profiles)
      .where(eq(profiles.id, params.studentId))
      .limit(1);

    const studentLabel = studentProfile?.firstName || studentProfile?.displayName || 'tu estudiante';
    const recipientIds = await getEligibleFamilyUsersForGradeNotification(params.studentId);

    // Privacy rule: NEVER leak numeric grade scores or personal comments in push/notification bodies.
    const title = params.isGroup
      ? 'Nuevas calificaciones publicadas'
      : 'Nueva calificación publicada';
    const body = params.isGroup
      ? `${studentLabel} ha publicado nuevas calificaciones${params.groupTitle ? ` (${params.groupTitle})` : ''}. Consulta el detalle en MyStudent Family.`
      : `${studentLabel} ha publicado una calificación${params.subjectName ? ` en ${params.subjectName}` : ''}. Consulta el detalle en MyStudent Family.`;

    await Promise.all(
      recipientIds.map((uid) =>
        dispatchNotification({
          userId: uid,
          category: 'ACADEMIC',
          type: 'FAMILY_GRADE_PUBLISHED',
          title,
          body,
          linkPath: '/family/notas',
          tag: `family-pub-${params.publicationId}`,
          dedupKey: `family-pub-${params.publicationId}-${uid}`,
          dedupWindowMinutes: 10,
        }).catch(() => null)
      )
    );

    if (params.scheduledFrom) {
      await dispatchNotification({
        userId: params.studentId,
        category: 'ACADEMIC',
        type: 'FAMILY_SCHEDULE_COMPLETED',
        title: 'Publicación programada completada',
        body: params.isGroup
          ? `Las calificaciones de "${params.groupTitle || 'tu grupo'}" ya son visibles para los familiares autorizados.`
          : 'Tu calificación programada ya es visible para los familiares autorizados.',
        linkPath: '/perfil/familia',
        tag: `family-sched-done-${params.publicationId}`,
        dedupKey: `family-sched-done-${params.publicationId}`,
        dedupWindowMinutes: 10,
      }).catch(() => null);
    }
  } catch (err) {
    console.warn('notifyFamilyAboutPublication error:', err instanceof Error ? err.message : err);
  }
}

async function notifyFamilyAboutUpcomingSchedule(params: {
  studentId: string;
  scheduledAt: Date;
  timezone: string;
  publicationId: string;
}) {
  try {
    const eligible = await db
      .select({
        familyUserId: familyLinks.familyUserId,
        permKey: familyPermissions.permissionKey,
        enabled: familyPermissions.enabled,
      })
      .from(familyLinks)
      .innerJoin(familyPermissions, eq(familyPermissions.familyLinkId, familyLinks.id))
      .where(and(eq(familyLinks.studentId, params.studentId), eq(familyLinks.status, 'accepted')));

    const byUser = new Map<string, Set<string>>();
    for (const row of eligible) {
      if (!row.enabled) continue;
      if (!byUser.has(row.familyUserId)) byUser.set(row.familyUserId, new Set());
      byUser.get(row.familyUserId)!.add(row.permKey);
    }

    const targets = Array.from(byUser.entries())
      .filter(([, perms]) => perms.has('grades') && perms.has('calendar'))
      .map(([uid]) => uid);
    if (targets.length === 0) return;

    const formatted = params.scheduledAt.toLocaleString('es-ES', {
      timeZone: params.timezone,
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });

    await Promise.all(
      targets.map((uid) =>
        dispatchNotification({
          userId: uid,
          category: 'ACADEMIC',
          type: 'FAMILY_SCHEDULE_UPCOMING',
          title: 'Publicación de calificación programada',
          body: `Hay una nueva publicación académica prevista para el ${formatted}.`,
          linkPath: '/family/calendario',
          tag: `family-sched-upcoming-${params.publicationId}`,
          dedupKey: `family-sched-upcoming-${params.publicationId}-${uid}`,
          dedupWindowMinutes: 30,
        }).catch(() => null)
      )
    );
  } catch {
    // non-fatal
  }
}

export async function upsertGradePublication(
  studentId: string,
  gradeId: string,
  input: GradePublicationInput
) {
  const schema = await getSmartStudySchemaStatus();
  if (!schema.familyV1) {
    throw new FamilyAccessError('El esquema de MyStudent Family aún no está disponible.', 503);
  }

  const [gradeRow] = await db
    .select({
      id: grades.id,
      userId: grades.userId,
      subjectId: grades.subjectId,
    })
    .from(grades)
    .where(and(eq(grades.id, gradeId), eq(grades.userId, studentId)))
    .limit(1);

  if (!gradeRow) {
    throw new FamilyAccessError('Calificación no encontrada.', 404, 'GRADE_NOT_FOUND');
  }

  const resolved = resolvePublicationState(input);
  const now = new Date();

  const [saved] = await db
    .insert(gradePublications)
    .values({
      studentId,
      gradeId,
      groupId: input.groupId || null,
      publicationType: resolved.publicationType,
      scheduledAt: resolved.scheduledAt,
      timezone: resolved.timezone,
      publishedAt: resolved.publishedAt,
      status: resolved.status,
      notifiedAt: resolved.status === 'PUBLISHED' ? now : null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: gradePublications.gradeId,
      set: {
        ...(input.groupId !== undefined ? { groupId: input.groupId } : {}),
        publicationType: resolved.publicationType,
        scheduledAt: resolved.scheduledAt,
        timezone: resolved.timezone,
        publishedAt: resolved.publishedAt,
        status: resolved.status,
        notifiedAt: resolved.status === 'PUBLISHED' ? now : null,
        updatedAt: now,
      },
    })
    .returning();

  if (resolved.status === 'PUBLISHED') {
    const [subj] = await db
      .select({ name: subjects.name })
      .from(subjects)
      .where(eq(subjects.id, gradeRow.subjectId))
      .limit(1);
    await notifyFamilyAboutPublication({
      studentId,
      subjectName: subj?.name,
      publicationId: saved.id,
    });
  } else if (resolved.status === 'SCHEDULED' && resolved.scheduledAt) {
    await notifyFamilyAboutUpcomingSchedule({
      studentId,
      scheduledAt: resolved.scheduledAt,
      timezone: resolved.timezone,
      publicationId: saved.id,
    });
  }

  return saved;
}

export async function cancelGradePublication(studentId: string, gradeId: string) {
  const schema = await getSmartStudySchemaStatus();
  if (!schema.familyV1) {
    throw new FamilyAccessError('El esquema de MyStudent Family aún no está disponible.', 503);
  }

  const [existing] = await db
    .select()
    .from(gradePublications)
    .where(and(eq(gradePublications.gradeId, gradeId), eq(gradePublications.studentId, studentId)))
    .limit(1);

  if (!existing) {
    throw new FamilyAccessError('Publicación no encontrada.', 404);
  }

  const [updated] = await db
    .update(gradePublications)
    .set({
      status: 'CANCELLED',
      scheduledAt: null,
      publishedAt: null,
      updatedAt: new Date(),
    })
    .where(and(eq(gradePublications.id, existing.id), eq(gradePublications.studentId, studentId)))
    .returning();

  return updated;
}

export async function createPublicationGroup(studentId: string, input: PublicationGroupInput) {
  const schema = await getSmartStudySchemaStatus();
  if (!schema.familyV1) {
    throw new FamilyAccessError('El esquema de MyStudent Family aún no está disponible.', 503);
  }

  const title = String(input.title || '').trim();
  if (!title) {
    throw new FamilyAccessError('Indica un título para el lote de publicación.', 400);
  }

  // Resolve matching grades owned strictly by this student
  const studentGrades = await db
    .select({ id: grades.id, subjectId: grades.subjectId, term: grades.term })
    .from(grades)
    .where(eq(grades.userId, studentId));

  let targetIds: string[] = [];
  if (Array.isArray(input.gradeIds) && input.gradeIds.length > 0) {
    const allowed = new Set(studentGrades.map((g) => g.id));
    targetIds = input.gradeIds.filter((id) => allowed.has(id));
  } else {
    targetIds = studentGrades
      .filter((g) => {
        if (input.term && [1, 2, 3].includes(Number(input.term)) && g.term !== Number(input.term)) {
          return false;
        }
        if (input.subjectId && g.subjectId !== input.subjectId) {
          return false;
        }
        return true;
      })
      .map((g) => g.id);
  }

  if (targetIds.length === 0) {
    throw new FamilyAccessError(
      'No se encontraron calificaciones tuyas que coincidan con el lote seleccionado.',
      400,
      'EMPTY_PUBLICATION_GROUP'
    );
  }

  const resolved = resolvePublicationState(input);
  const now = new Date();

  const [group] = await db
    .insert(familyPublicationGroups)
    .values({
      studentId,
      title: title.slice(0, 120),
      description: String(input.description || '').trim().slice(0, 400),
      scopeFilterJson: {
        ...(input.term ? { term: Number(input.term) } : {}),
        ...(input.subjectId ? { subjectId: input.subjectId } : {}),
      },
      publicationType: resolved.publicationType,
      scheduledAt: resolved.scheduledAt,
      timezone: resolved.timezone,
      publishedAt: resolved.publishedAt,
      status: resolved.status,
      notifiedAt: resolved.status === 'PUBLISHED' ? now : null,
      updatedAt: now,
    })
    .returning();

  await db.insert(familyPublicationGroupItems).values(
    targetIds.map((gradeId) => ({
      groupId: group.id,
      gradeId,
    }))
  );

  for (const gradeId of targetIds) {
    await db
      .insert(gradePublications)
      .values({
        studentId,
        gradeId,
        groupId: group.id,
        publicationType: resolved.publicationType,
        scheduledAt: resolved.scheduledAt,
        timezone: resolved.timezone,
        publishedAt: resolved.publishedAt,
        status: resolved.status,
        notifiedAt: resolved.status === 'PUBLISHED' ? now : null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: gradePublications.gradeId,
        set: {
          groupId: group.id,
          publicationType: resolved.publicationType,
          scheduledAt: resolved.scheduledAt,
          timezone: resolved.timezone,
          publishedAt: resolved.publishedAt,
          status: resolved.status,
          notifiedAt: resolved.status === 'PUBLISHED' ? now : null,
          updatedAt: now,
        },
      });
  }

  if (resolved.status === 'PUBLISHED') {
    await notifyFamilyAboutPublication({
      studentId,
      isGroup: true,
      groupTitle: group.title,
      publicationId: group.id,
    });
  } else if (resolved.status === 'SCHEDULED' && resolved.scheduledAt) {
    await notifyFamilyAboutUpcomingSchedule({
      studentId,
      scheduledAt: resolved.scheduledAt,
      timezone: resolved.timezone,
      publicationId: group.id,
    });
  }

  return { group, gradeCount: targetIds.length };
}

export async function updatePublicationGroup(
  studentId: string,
  groupId: string,
  patch: Partial<PublicationGroupInput> & { action?: 'publish_now' | 'cancel' }
) {
  const [group] = await db
    .select()
    .from(familyPublicationGroups)
    .where(and(eq(familyPublicationGroups.id, groupId), eq(familyPublicationGroups.studentId, studentId)))
    .limit(1);

  if (!group) {
    throw new FamilyAccessError('Grupo de publicación no encontrado.', 404);
  }

  const items = await db
    .select({ gradeId: familyPublicationGroupItems.gradeId })
    .from(familyPublicationGroupItems)
    .where(eq(familyPublicationGroupItems.groupId, group.id));
  const gradeIds = items.map((i) => i.gradeId);

  const now = new Date();
  if (patch.action === 'cancel') {
    const [updated] = await db
      .update(familyPublicationGroups)
      .set({ status: 'CANCELLED', scheduledAt: null, publishedAt: null, updatedAt: now })
      .where(eq(familyPublicationGroups.id, group.id))
      .returning();

    if (gradeIds.length > 0) {
      await db
        .update(gradePublications)
        .set({ status: 'CANCELLED', scheduledAt: null, publishedAt: null, updatedAt: now })
        .where(
          and(
            eq(gradePublications.studentId, studentId),
            inArray(gradePublications.gradeId, gradeIds)
          )
        );
    }
    return updated;
  }

  const resolved = resolvePublicationState(
    {
      publicationType:
        patch.action === 'publish_now'
          ? 'IMMEDIATE'
          : ((patch.publicationType || group.publicationType) as PublicationType),
      scheduledAt:
        patch.scheduledAt !== undefined
          ? patch.scheduledAt
          : group.scheduledAt
          ? group.scheduledAt.toISOString()
          : null,
      timezone: patch.timezone || group.timezone,
    },
    now
  );

  const [updated] = await db
    .update(familyPublicationGroups)
    .set({
      ...(patch.title !== undefined ? { title: String(patch.title).trim().slice(0, 120) } : {}),
      ...(patch.description !== undefined
        ? { description: String(patch.description).trim().slice(0, 400) }
        : {}),
      publicationType: resolved.publicationType,
      scheduledAt: resolved.scheduledAt,
      timezone: resolved.timezone,
      publishedAt: resolved.publishedAt,
      status: resolved.status,
      notifiedAt: resolved.status === 'PUBLISHED' ? now : group.notifiedAt,
      updatedAt: now,
    })
    .where(eq(familyPublicationGroups.id, group.id))
    .returning();

  if (gradeIds.length > 0) {
    await db
      .update(gradePublications)
      .set({
        publicationType: resolved.publicationType,
        scheduledAt: resolved.scheduledAt,
        timezone: resolved.timezone,
        publishedAt: resolved.publishedAt,
        status: resolved.status,
        notifiedAt: resolved.status === 'PUBLISHED' ? now : null,
        updatedAt: now,
      })
      .where(
        and(
          eq(gradePublications.studentId, studentId),
          inArray(gradePublications.gradeId, gradeIds)
        )
      );
  }

  if (resolved.status === 'PUBLISHED') {
    await notifyFamilyAboutPublication({
      studentId,
      isGroup: true,
      groupTitle: updated.title,
      publicationId: updated.id,
    });
  }

  return updated;
}

export async function getStudentPublicationsOverview(studentId: string) {
  const schema = await getSmartStudySchemaStatus();
  const [gradeRows, subjectRows] = await Promise.all([
    db.select().from(grades).where(eq(grades.userId, studentId)).orderBy(desc(grades.gradedAt)),
    db.select().from(subjects).where(eq(subjects.userId, studentId)).orderBy(asc(subjects.name)),
  ]);

  if (!schema.familyV1) {
    return {
      schemaReady: false,
      grades: gradeRows.map((g) => ({
        ...g,
        subject: subjectRows.find((s) => s.id === g.subjectId) || null,
        publication: null,
      })),
      groups: [],
    };
  }

  // Ensure any due scheduled publications for this student are promoted immediately
  await processDueScheduledPublications(studentId);

  const [pubRows, groupRows, itemRows] = await Promise.all([
    db.select().from(gradePublications).where(eq(gradePublications.studentId, studentId)),
    db
      .select()
      .from(familyPublicationGroups)
      .where(eq(familyPublicationGroups.studentId, studentId))
      .orderBy(desc(familyPublicationGroups.createdAt)),
    db
      .select({
        groupId: familyPublicationGroupItems.groupId,
        gradeId: familyPublicationGroupItems.gradeId,
      })
      .from(familyPublicationGroupItems)
      .innerJoin(
        familyPublicationGroups,
        eq(familyPublicationGroupItems.groupId, familyPublicationGroups.id)
      )
      .where(eq(familyPublicationGroups.studentId, studentId)),
  ]);

  const subjectMap = new Map(subjectRows.map((s) => [s.id, s]));
  const pubByGradeId = new Map(pubRows.map((p) => [p.gradeId, p]));
  const itemsByGroupId = new Map<string, string[]>();
  for (const it of itemRows) {
    if (!itemsByGroupId.has(it.groupId)) itemsByGroupId.set(it.groupId, []);
    itemsByGroupId.get(it.groupId)!.push(it.gradeId);
  }

  return {
    schemaReady: true,
    grades: gradeRows.map((g) => ({
      ...g,
      subject: subjectMap.get(g.subjectId) || null,
      publication: pubByGradeId.get(g.id) || {
        id: null,
        studentId,
        gradeId: g.id,
        groupId: null,
        publicationType: 'MANUAL' as const,
        scheduledAt: null,
        timezone: 'Europe/Madrid',
        publishedAt: null,
        status: 'PRIVATE' as const,
      },
    })),
    groups: groupRows.map((grp) => ({
      ...grp,
      gradeIds: itemsByGroupId.get(grp.id) || [],
    })),
  };
}

let processorRunning = false;

/**
 * Promotes due SCHEDULED grade publications and groups whose `scheduled_at <= now()`.
 * Runs safely under concurrency (both periodic background ticker and on-read guard).
 */
export async function processDueScheduledPublications(studentId?: string): Promise<number> {
  if (!isDatabaseConfigured() || processorRunning) return 0;
  processorRunning = true;
  try {
    const schema = await getSmartStudySchemaStatus();
    if (!schema.familyV1) return 0;

    const now = new Date();
    const duePubs = await db
      .update(gradePublications)
      .set({
        status: 'PUBLISHED',
        publishedAt: now,
        notifiedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(gradePublications.status, 'SCHEDULED'),
          lte(gradePublications.scheduledAt, now),
          ...(studentId ? [eq(gradePublications.studentId, studentId)] : [])
        )
      )
      .returning();

    const dueGroups = await db
      .update(familyPublicationGroups)
      .set({
        status: 'PUBLISHED',
        publishedAt: now,
        notifiedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(familyPublicationGroups.status, 'SCHEDULED'),
          lte(familyPublicationGroups.scheduledAt, now),
          ...(studentId ? [eq(familyPublicationGroups.studentId, studentId)] : [])
        )
      )
      .returning();

    const notifiedGroups = new Set<string>();
    for (const grp of dueGroups) {
      notifiedGroups.add(grp.id);
      await notifyFamilyAboutPublication({
        studentId: grp.studentId,
        isGroup: true,
        groupTitle: grp.title,
        publicationId: grp.id,
        scheduledFrom: true,
      });
    }

    // Group standalone scheduled publications by student so we avoid notification spam
    const standaloneByStudent = new Map<string, typeof duePubs>();
    for (const pub of duePubs) {
      if (pub.groupId && notifiedGroups.has(pub.groupId)) continue;
      if (!standaloneByStudent.has(pub.studentId)) standaloneByStudent.set(pub.studentId, []);
      standaloneByStudent.get(pub.studentId)!.push(pub);
    }

    for (const [sid, pubs] of standaloneByStudent.entries()) {
      await notifyFamilyAboutPublication({
        studentId: sid,
        isGroup: pubs.length > 1,
        groupTitle: pubs.length > 1 ? `${pubs.length} calificaciones` : undefined,
        publicationId: pubs[0].id,
        scheduledFrom: true,
      });
    }

    return duePubs.length + dueGroups.length;
  } catch (err) {
    console.warn(
      'processDueScheduledPublications warning:',
      err instanceof Error ? err.message : err
    );
    return 0;
  } finally {
    processorRunning = false;
  }
}

export function startGradePublicationTicker(): () => void {
  const timer = setInterval(() => {
    void processDueScheduledPublications();
  }, 30_000);
  timer.unref();
  return () => clearInterval(timer);
}
