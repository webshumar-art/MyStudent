import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  exchangeCategories,
  exchangeCollectionItems,
  exchangeCollections,
  exchangeComments,
  exchangeFavorites,
  exchangeRatings,
  exchangeReports,
  exchangeResources,
  notifications,
  profiles,
  qaQuizzes,
  subjects,
} from '../../db/schema.ts';
import { ensureAdvancedCatalogsSeeded } from '../advancedSeed.ts';
import { awardXpAndEvaluate } from '../gamification.ts';
import { recordMissionProgress } from '../missions/MissionsService.ts';
import { broadcastToUser } from '../realtime.ts';
import { sanitizeSafeHttpOrAppUrl } from '../../lib/urlSafety.ts';

function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

const VALID_RESOURCE_TYPES = new Set([
  'NOTES',
  'SUMMARIES',
  'OUTLINES',
  'MIND_MAPS',
  'EXERCISES',
  'FLASHCARDS',
  'PRESENTATIONS',
  'DOCUMENTS',
  'QUIZZES',
  'TEMPLATES',
  'SUPPLEMENTARY',
]);

async function ensureDefaultCollections(userId: string) {
  const existing = await db
    .select()
    .from(exchangeCollections)
    .where(eq(exchangeCollections.userId, userId));
  if (existing.length > 0) return existing;

  const defaults = [
    { userId, name: 'Exámenes', description: 'Material clave para preparar evaluaciones.', color: '#EF4444', isDefault: true },
    { userId, name: 'Proyectos', description: 'Referencias y guías prácticas.', color: '#2563EB', isDefault: true },
    { userId, name: 'Lecturas', description: 'Documentos y resúmenes guardados.', color: '#10B981', isDefault: true },
  ];
  return db.insert(exchangeCollections).values(defaults).returning();
}

export async function getExchangeExplorer(params: {
  userId: string;
  search?: string;
  categoryId?: string;
  resourceType?: string;
  subject?: string;
  educationLevel?: string;
  sort?: string; // recent | popular | rating | favorites
  scope?: string; // all | mine | favorites
}) {
  await ensureAdvancedCatalogsSeeded();

  const [categories, myFavs, userProfileRows, userSubjectRows, collections] = await Promise.all([
    db.select().from(exchangeCategories).where(eq(exchangeCategories.isActive, true)).orderBy(exchangeCategories.sortOrder),
    db.select({ resourceId: exchangeFavorites.resourceId }).from(exchangeFavorites).where(eq(exchangeFavorites.userId, params.userId)),
    db.select({ educationLevel: profiles.educationLevel }).from(profiles).where(eq(profiles.id, params.userId)).limit(1),
    db.select({ name: subjects.name }).from(subjects).where(eq(subjects.userId, params.userId)),
    ensureDefaultCollections(params.userId),
  ]);

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const favSet = new Set(myFavs.map((f) => f.resourceId));
  const myLevel = userProfileRows[0]?.educationLevel || '';
  const mySubjects = userSubjectRows.map((s) => s.name.toLowerCase());

  let rows = await db
    .select({
      resource: exchangeResources,
      authorName: profiles.displayName,
      authorAvatar: profiles.avatarUrl,
    })
    .from(exchangeResources)
    .innerJoin(profiles, eq(exchangeResources.authorId, profiles.id))
    .where(
      params.scope === 'mine'
        ? eq(exchangeResources.authorId, params.userId)
        : eq(exchangeResources.status, 'PUBLISHED')
    )
    .orderBy(desc(exchangeResources.createdAt))
    .limit(150);

  if (params.scope === 'favorites') {
    rows = rows.filter((r) => favSet.has(r.resource.id));
  } else if (params.scope === 'featured') {
    rows = rows.filter((r) => r.resource.isFeatured || r.resource.isOfficial);
  }
  if (params.categoryId) {
    rows = rows.filter((r) => r.resource.categoryId === params.categoryId);
  }
  if (params.resourceType) {
    rows = rows.filter((r) => r.resource.resourceType === params.resourceType);
  }
  if (params.subject) {
    const sLower = params.subject.toLowerCase();
    rows = rows.filter((r) => r.resource.subjectName.toLowerCase().includes(sLower));
  }
  if (params.educationLevel && params.educationLevel !== 'ALL') {
    rows = rows.filter(
      (r) => r.resource.educationLevel === 'ALL' || r.resource.educationLevel === params.educationLevel
    );
  }
  if (params.search) {
    const q = params.search.trim().toLowerCase();
    rows = rows.filter(
      (r) =>
        r.resource.title.toLowerCase().includes(q) ||
        r.resource.description.toLowerCase().includes(q) ||
        r.resource.subjectName.toLowerCase().includes(q) ||
        r.resource.tagsJson.some((t) => t.toLowerCase().includes(q))
    );
  }

  const enriched = rows.map((r) => {
    const subjLower = r.resource.subjectName.toLowerCase();
    const preferenceScore =
      (r.resource.isFeatured ? 25 : 0) +
      (r.resource.isOfficial ? 15 : 0) +
      (mySubjects.some((ms) => subjLower.includes(ms) || ms.includes(subjLower)) ? 30 : 0) +
      (myLevel && r.resource.educationLevel === myLevel ? 15 : 0) +
      Math.round(r.resource.avgRatingX100 / 25) +
      Math.min(20, r.resource.downloadsCount);

    return {
      ...r.resource,
      authorName: r.authorName || 'Estudiante',
      authorAvatar: r.authorAvatar,
      category: r.resource.categoryId ? catMap.get(r.resource.categoryId) || null : null,
      isFavorited: favSet.has(r.resource.id),
      avgRating: r.resource.ratingsCount > 0 ? Math.round((r.resource.avgRatingX100 / 100) * 10) / 10 : 0,
      preferenceScore,
    };
  });

  if (params.sort === 'popular') {
    enriched.sort((a, b) => b.downloadsCount - a.downloadsCount || b.favoritesCount - a.favoritesCount);
  } else if (params.sort === 'rating') {
    enriched.sort((a, b) => b.avgRating - a.avgRating || b.downloadsCount - a.downloadsCount);
  } else if (params.sort === 'favorites') {
    enriched.sort((a, b) => b.favoritesCount - a.favoritesCount || b.downloadsCount - a.downloadsCount);
  } else {
    enriched.sort(
      (a, b) =>
        (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0) ||
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  const recommended = [...enriched]
    .sort((a, b) => b.preferenceScore - a.preferenceScore)
    .slice(0, 6);

  // Also include published public Quiz Arena quizzes for seamless cross-discovery
  const publicQuizzes = await db
    .select({
      id: qaQuizzes.id,
      title: qaQuizzes.title,
      description: qaQuizzes.description,
      subject: qaQuizzes.subject,
      playCount: qaQuizzes.playCount,
      avgRatingX100: qaQuizzes.avgRatingX100,
      ratingsCount: qaQuizzes.ratingsCount,
      creatorId: qaQuizzes.creatorId,
      creatorName: profiles.displayName,
    })
    .from(qaQuizzes)
    .innerJoin(profiles, eq(qaQuizzes.creatorId, profiles.id))
    .where(and(eq(qaQuizzes.status, 'PUBLISHED'), eq(qaQuizzes.visibility, 'PUBLIC')))
    .orderBy(desc(qaQuizzes.playCount))
    .limit(12);

  // Collection items mapping
  const colIds = collections.map((c) => c.id);
  const colItems =
    colIds.length > 0
      ? await db.select().from(exchangeCollectionItems).where(inArray(exchangeCollectionItems.collectionId, colIds))
      : [];

  return {
    categories,
    resources: enriched,
    recommended,
    quizLibrary: publicQuizzes,
    collections: collections.map((c) => ({
      ...c,
      resourceIds: colItems.filter((ci) => ci.collectionId === c.id).map((ci) => ci.resourceId),
    })),
  };
}

export async function createExchangeResource(
  userId: string,
  payload: {
    title: string;
    description?: string;
    categoryId?: string | null;
    resourceType?: string;
    subjectName?: string;
    educationLevel?: string;
    course?: string;
    tags?: string[];
    fileUrl?: string | null;
    fileName?: string | null;
    fileMime?: string | null;
    fileSizeBytes?: number;
    externalUrl?: string | null;
    quizId?: string | null;
    previewText?: string;
    copyrightConfirmed?: boolean;
  }
) {
  const title = sanitizeText(payload.title, 140);
  if (!title) throw new Error('El título del recurso es obligatorio.');
  if (!payload.copyrightConfirmed) {
    throw new Error('Debes confirmar que el contenido es propio o libre para compartir.');
  }
  const cleanFileUrl = sanitizeSafeHttpOrAppUrl(payload.fileUrl, 500);
  const cleanExternalUrl = sanitizeSafeHttpOrAppUrl(payload.externalUrl, 500);
  if (!cleanFileUrl && !cleanExternalUrl && !payload.quizId && !payload.previewText) {
    throw new Error('Adjunta un archivo o enlace HTTP/HTTPS válido, un quiz o texto de estudio.');
  }

  const rType = VALID_RESOURCE_TYPES.has(String(payload.resourceType || 'NOTES'))
    ? String(payload.resourceType || 'NOTES')
    : 'NOTES';

  const [created] = await db
    .insert(exchangeResources)
    .values({
      authorId: userId,
      categoryId: payload.categoryId || null,
      resourceType: rType,
      title,
      description: sanitizeText(payload.description || '', 1000),
      subjectName: sanitizeText(payload.subjectName || 'General', 80) || 'General',
      educationLevel: sanitizeText(payload.educationLevel || 'ALL', 50) || 'ALL',
      course: sanitizeText(payload.course || '', 60),
      tagsJson: Array.isArray(payload.tags) ? payload.tags.slice(0, 10).map((t) => sanitizeText(t, 32)).filter(Boolean) : [],
      fileUrl: cleanFileUrl,
      fileName: payload.fileName ? sanitizeText(payload.fileName, 140) : null,
      fileMime: payload.fileMime ? sanitizeText(payload.fileMime, 120) : null,
      fileSizeBytes: Math.max(0, Number(payload.fileSizeBytes || 0)),
      externalUrl: cleanExternalUrl,
      quizId: payload.quizId || null,
      previewText: sanitizeText(payload.previewText || '', 2500),
      copyrightConfirmed: true,
      status: 'PUBLISHED',
    })
    .returning();

  await awardXpAndEvaluate(userId, {
    amount: 45,
    sourceType: 'RESOURCE_EXCHANGE',
    sourceId: `exchange-pub:${created.id}`,
    description: `Recurso compartido en Biblioteca: ${title}`,
  }).catch(() => undefined);

  await recordMissionProgress(userId, 'PUBLISH_RESOURCE', 1).catch(() => undefined);

  return created;
}

export async function updateExchangeResource(
  userId: string,
  resourceId: string,
  payload: {
    title?: string;
    description?: string;
    categoryId?: string | null;
    resourceType?: string;
    subjectName?: string;
    educationLevel?: string;
    course?: string;
    tags?: string[];
    externalUrl?: string | null;
    previewText?: string;
  },
  isAdmin = false
) {
  const [existing] = await db.select().from(exchangeResources).where(eq(exchangeResources.id, resourceId)).limit(1);
  if (!existing) throw new Error('Recurso no encontrado.');
  if (existing.authorId !== userId && !isAdmin) {
    throw new Error('No tienes permiso para editar este recurso.');
  }

  const title = payload.title !== undefined ? sanitizeText(payload.title, 140) : existing.title;
  if (!title) throw new Error('El título del recurso es obligatorio.');

  const rType =
    payload.resourceType && VALID_RESOURCE_TYPES.has(String(payload.resourceType))
      ? String(payload.resourceType)
      : existing.resourceType;

  const [updated] = await db
    .update(exchangeResources)
    .set({
      title,
      description: payload.description !== undefined ? sanitizeText(payload.description, 1000) : existing.description,
      categoryId: payload.categoryId !== undefined ? payload.categoryId || null : existing.categoryId,
      resourceType: rType,
      subjectName: payload.subjectName !== undefined ? sanitizeText(payload.subjectName, 80) || 'General' : existing.subjectName,
      educationLevel:
        payload.educationLevel !== undefined ? sanitizeText(payload.educationLevel, 50) || 'ALL' : existing.educationLevel,
      course: payload.course !== undefined ? sanitizeText(payload.course, 60) : existing.course,
      tagsJson: Array.isArray(payload.tags)
        ? payload.tags.slice(0, 10).map((t) => sanitizeText(t, 32)).filter(Boolean)
        : existing.tagsJson,
      externalUrl:
        payload.externalUrl !== undefined ? sanitizeSafeHttpOrAppUrl(payload.externalUrl, 500) : existing.externalUrl,
      previewText: payload.previewText !== undefined ? sanitizeText(payload.previewText, 2500) : existing.previewText,
      updatedAt: new Date(),
    })
    .where(eq(exchangeResources.id, existing.id))
    .returning();

  return updated;
}

export async function getExchangeResourceDetail(resourceId: string, userId: string) {
  const [row] = await db
    .select({
      resource: exchangeResources,
      authorName: profiles.displayName,
      authorAvatar: profiles.avatarUrl,
      authorLevel: profiles.level,
    })
    .from(exchangeResources)
    .innerJoin(profiles, eq(exchangeResources.authorId, profiles.id))
    .where(eq(exchangeResources.id, resourceId))
    .limit(1);

  if (!row) throw new Error('Recurso no encontrado.');
  if (row.resource.status !== 'PUBLISHED' && row.resource.authorId !== userId) {
    throw new Error('Este recurso no está disponible.');
  }

  const [comments, myRating, myFav] = await Promise.all([
    db
      .select({
        id: exchangeComments.id,
        authorId: exchangeComments.authorId,
        authorName: profiles.displayName,
        authorAvatar: profiles.avatarUrl,
        body: exchangeComments.body,
        createdAt: exchangeComments.createdAt,
      })
      .from(exchangeComments)
      .innerJoin(profiles, eq(exchangeComments.authorId, profiles.id))
      .where(and(eq(exchangeComments.resourceId, resourceId), eq(exchangeComments.isDeleted, false)))
      .orderBy(desc(exchangeComments.createdAt))
      .limit(40),
    db
      .select()
      .from(exchangeRatings)
      .where(and(eq(exchangeRatings.resourceId, resourceId), eq(exchangeRatings.userId, userId)))
      .limit(1),
    db
      .select()
      .from(exchangeFavorites)
      .where(and(eq(exchangeFavorites.resourceId, resourceId), eq(exchangeFavorites.userId, userId)))
      .limit(1),
  ]);

  return {
    resource: {
      ...row.resource,
      authorName: row.authorName || 'Estudiante',
      authorAvatar: row.authorAvatar,
      authorLevel: row.authorLevel,
      isFavorited: myFav.length > 0,
      myRating: myRating[0]?.rating || 0,
      avgRating: row.resource.ratingsCount > 0 ? Math.round((row.resource.avgRatingX100 / 100) * 10) / 10 : 0,
    },
    comments,
  };
}

export async function recordResourceDownload(resourceId: string) {
  const [updated] = await db
    .update(exchangeResources)
    .set({ downloadsCount: sql`${exchangeResources.downloadsCount} + 1` })
    .where(eq(exchangeResources.id, resourceId))
    .returning({ downloadsCount: exchangeResources.downloadsCount });
  return updated;
}

export async function toggleExchangeFavorite(userId: string, resourceId: string) {
  const [existing] = await db
    .select()
    .from(exchangeFavorites)
    .where(and(eq(exchangeFavorites.resourceId, resourceId), eq(exchangeFavorites.userId, userId)))
    .limit(1);

  if (existing) {
    await db.delete(exchangeFavorites).where(eq(exchangeFavorites.id, existing.id));
    await db
      .update(exchangeResources)
      .set({ favoritesCount: sql`GREATEST(0, ${exchangeResources.favoritesCount} - 1)` })
      .where(eq(exchangeResources.id, resourceId));
    return { favorited: false };
  }

  await db.insert(exchangeFavorites).values({ resourceId, userId });
  await db
    .update(exchangeResources)
    .set({ favoritesCount: sql`${exchangeResources.favoritesCount} + 1` })
    .where(eq(exchangeResources.id, resourceId));
  return { favorited: true };
}

export async function rateExchangeResource(userId: string, resourceId: string, rating: number) {
  const clean = Math.min(5, Math.max(1, Math.round(rating)));
  await db
    .insert(exchangeRatings)
    .values({ resourceId, userId, rating: clean })
    .onConflictDoUpdate({
      target: [exchangeRatings.resourceId, exchangeRatings.userId],
      set: { rating: clean, updatedAt: new Date() },
    });

  const all = await db.select({ rating: exchangeRatings.rating }).from(exchangeRatings).where(eq(exchangeRatings.resourceId, resourceId));
  const sum = all.reduce((a, r) => a + r.rating, 0);
  const avgX100 = all.length > 0 ? Math.round((sum / all.length) * 100) : 0;

  await db
    .update(exchangeResources)
    .set({ avgRatingX100: avgX100, ratingsCount: all.length })
    .where(eq(exchangeResources.id, resourceId));

  await recordMissionProgress(userId, 'RATE_OR_SAVE_RESOURCE', 1).catch(() => undefined);
  return { avgRating: avgX100 / 100, ratingsCount: all.length };
}

export async function addExchangeComment(userId: string, resourceId: string, body: string) {
  const clean = sanitizeText(body, 400);
  if (!clean) throw new Error('Escribe un comentario válido.');
  const [resRow] = await db.select().from(exchangeResources).where(eq(exchangeResources.id, resourceId)).limit(1);
  if (!resRow) throw new Error('Recurso no encontrado.');

  const [created] = await db
    .insert(exchangeComments)
    .values({ resourceId, authorId: userId, body: clean })
    .returning();

  if (resRow.authorId !== userId) {
    await db.insert(notifications).values({
      userId: resRow.authorId,
      type: 'COMMUNITY',
      title: 'Nuevo comentario en tu recurso',
      body: `Alguien comentó en "${resRow.title}".`,
      linkPath: '/biblioteca',
    });
    broadcastToUser(resRow.authorId, { type: 'notification:new', payload: { refresh: true } });
  }
  return created;
}

export async function createExchangeCollection(userId: string, name: string, description = '', color = '#2563EB') {
  const cleanName = sanitizeText(name, 60);
  if (!cleanName) throw new Error('El nombre de la colección es obligatorio.');
  const [created] = await db
    .insert(exchangeCollections)
    .values({
      userId,
      name: cleanName,
      description: sanitizeText(description, 200),
      color: String(color || '#2563EB').slice(0, 20),
    })
    .returning();
  return created;
}

export async function deleteExchangeCollection(userId: string, collectionId: string) {
  const [col] = await db
    .select()
    .from(exchangeCollections)
    .where(and(eq(exchangeCollections.id, collectionId), eq(exchangeCollections.userId, userId)))
    .limit(1);
  if (!col) throw new Error('Colección no encontrada.');
  if (col.isDefault) throw new Error('Las colecciones base no se pueden eliminar.');
  await db.delete(exchangeCollections).where(eq(exchangeCollections.id, col.id));
  return { deletedId: col.id };
}

export async function toggleResourceInCollection(userId: string, collectionId: string, resourceId: string) {
  const [col] = await db
    .select()
    .from(exchangeCollections)
    .where(and(eq(exchangeCollections.id, collectionId), eq(exchangeCollections.userId, userId)))
    .limit(1);
  if (!col) throw new Error('Colección no encontrada.');

  const [existing] = await db
    .select()
    .from(exchangeCollectionItems)
    .where(and(eq(exchangeCollectionItems.collectionId, collectionId), eq(exchangeCollectionItems.resourceId, resourceId)))
    .limit(1);

  if (existing) {
    await db.delete(exchangeCollectionItems).where(eq(exchangeCollectionItems.id, existing.id));
    return { saved: false };
  }

  await db.insert(exchangeCollectionItems).values({ collectionId, resourceId });
  await recordMissionProgress(userId, 'RATE_OR_SAVE_RESOURCE', 1).catch(() => undefined);
  return { saved: true };
}

export async function reportExchangeResource(reporterId: string, resourceId: string, reason: string, details = '') {
  const [created] = await db
    .insert(exchangeReports)
    .values({
      resourceId,
      reporterId,
      reason: sanitizeText(reason, 120) || 'Infracción o contenido inadecuado',
      details: sanitizeText(details, 500),
    })
    .returning();
  return created;
}
