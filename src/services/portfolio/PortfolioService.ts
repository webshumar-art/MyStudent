import crypto from 'crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  achievements,
  exchangeResources,
  portfolioItems,
  portfolioLinks,
  portfolioProjects,
  portfolioReports,
  portfolioSkills,
  portfolios,
  profiles,
  qaMatchHistory,
  qaQuizzes,
  studySessions,
  tasks,
  userAchievements,
} from '../../db/schema.ts';
import { awardXpAndEvaluate } from '../gamification.ts';
import { recordMissionProgress } from '../missions/MissionsService.ts';
import { sanitizeSafeHttpOrAppUrl } from '../../lib/urlSafety.ts';

function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

export async function ensureUserPortfolio(userId: string) {
  const [existing] = await db.select().from(portfolios).where(eq(portfolios.userId, userId)).limit(1);
  if (existing) return existing;

  const [prof] = await db.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
  const [created] = await db
    .insert(portfolios)
    .values({
      userId,
      displayAlias: prof?.displayName || 'Estudiante MyStudent',
      headline: prof?.course ? `Estudiante de ${prof.course}` : 'Portfolio Académico',
      bio: '',
      visibility: 'PRIVATE',
    })
    .onConflictDoNothing({ target: portfolios.userId })
    .returning();

  if (created) return created;
  const [retry] = await db.select().from(portfolios).where(eq(portfolios.userId, userId)).limit(1);
  return retry;
}

export async function buildPortfolioBundle(
  portfolio: typeof portfolios.$inferSelect,
  opts: { isOwner: boolean; isAdmin: boolean }
) {
  const includePrivate = opts.isOwner || opts.isAdmin;

  const [ownerProfile, allProjects, allItems, skills, links, userQuizzes, userResources, unlockedAchs, recentTasks, recentStudy, qaWins] =
    await Promise.all([
      db
        .select({
          id: profiles.id,
          displayName: profiles.displayName,
          username: profiles.username,
          avatarUrl: profiles.avatarUrl,
          educationLevel: profiles.educationLevel,
          course: profiles.course,
          level: profiles.level,
          rankTitle: profiles.rankTitle,
          equippedFrameId: profiles.equippedFrameId,
          equippedBadgeId: profiles.equippedBadgeId,
          equippedTitle: profiles.equippedTitle,
        })
        .from(profiles)
        .where(eq(profiles.id, portfolio.userId))
        .limit(1),
      db
        .select()
        .from(portfolioProjects)
        .where(eq(portfolioProjects.portfolioId, portfolio.id))
        .orderBy(desc(portfolioProjects.isFeatured), portfolioProjects.sortOrder, desc(portfolioProjects.createdAt)),
      db
        .select()
        .from(portfolioItems)
        .where(eq(portfolioItems.portfolioId, portfolio.id))
        .orderBy(desc(portfolioItems.createdAt)),
      db
        .select()
        .from(portfolioSkills)
        .where(eq(portfolioSkills.portfolioId, portfolio.id))
        .orderBy(desc(portfolioSkills.createdAt)),
      includePrivate
        ? db
            .select()
            .from(portfolioLinks)
            .where(eq(portfolioLinks.portfolioId, portfolio.id))
            .orderBy(desc(portfolioLinks.createdAt))
        : Promise.resolve([]),
      portfolio.showQuizzes || includePrivate
        ? db
            .select()
            .from(qaQuizzes)
            .where(and(eq(qaQuizzes.creatorId, portfolio.userId), eq(qaQuizzes.status, 'PUBLISHED')))
            .orderBy(desc(qaQuizzes.playCount))
            .limit(12)
        : Promise.resolve([]),
      portfolio.showResources || includePrivate
        ? db
            .select()
            .from(exchangeResources)
            .where(and(eq(exchangeResources.authorId, portfolio.userId), eq(exchangeResources.status, 'PUBLISHED')))
            .orderBy(desc(exchangeResources.downloadsCount))
            .limit(12)
        : Promise.resolve([]),
      portfolio.showAchievements || includePrivate
        ? db
            .select({
              id: achievements.id,
              name: achievements.name,
              description: achievements.description,
              icon: achievements.icon,
              unlockedAt: userAchievements.unlockedAt,
            })
            .from(userAchievements)
            .innerJoin(achievements, eq(userAchievements.achievementId, achievements.id))
            .where(eq(userAchievements.userId, portfolio.userId))
            .orderBy(desc(userAchievements.unlockedAt))
            .limit(16)
        : Promise.resolve([]),
      portfolio.showTimeline || includePrivate
        ? db
            .select({ id: tasks.id, title: tasks.title, completedAt: tasks.completedAt })
            .from(tasks)
            .where(and(eq(tasks.userId, portfolio.userId), eq(tasks.status, 'COMPLETED')))
            .orderBy(desc(tasks.completedAt))
            .limit(8)
        : Promise.resolve([]),
      portfolio.showTimeline || includePrivate
        ? db
            .select({ id: studySessions.id, description: studySessions.description, durationSeconds: studySessions.durationSeconds, endedAt: studySessions.endedAt })
            .from(studySessions)
            .where(and(eq(studySessions.userId, portfolio.userId), eq(studySessions.status, 'COMPLETED')))
            .orderBy(desc(studySessions.endedAt))
            .limit(6)
        : Promise.resolve([]),
      db
        .select({ count: sql<number>`count(*)`, wins: sql<number>`SUM(CASE WHEN ${qaMatchHistory.isWinner} THEN 1 ELSE 0 END)` })
        .from(qaMatchHistory)
        .where(eq(qaMatchHistory.userId, portfolio.userId)),
    ]);

  const visibleProjects = includePrivate
    ? allProjects
    : allProjects.filter((p) => p.visibility !== 'PRIVATE');
  const visibleItems = includePrivate
    ? allItems
    : allItems.filter((i) => i.visibility !== 'PRIVATE');

  const timeline: Array<{ id: string; kind: string; title: string; subtitle: string; date: string }> = [];
  for (const p of visibleProjects.slice(0, 6)) {
    timeline.push({
      id: `proj:${p.id}`,
      kind: 'PROJECT',
      title: `Proyecto: ${p.title}`,
      subtitle: p.subjectName,
      date: p.createdAt.toISOString(),
    });
  }
  for (const q of userQuizzes.slice(0, 4)) {
    timeline.push({
      id: `quiz:${q.id}`,
      kind: 'QUIZ',
      title: `Quiz publicado: ${q.title}`,
      subtitle: q.subject,
      date: q.createdAt.toISOString(),
    });
  }
  for (const t of recentTasks) {
    if (t.completedAt) {
      timeline.push({
        id: `task:${t.id}`,
        kind: 'TASK',
        title: `Tarea completada: ${t.title}`,
        subtitle: 'Progreso académico',
        date: t.completedAt.toISOString(),
      });
    }
  }
  for (const s of recentStudy) {
    if (s.endedAt) {
      timeline.push({
        id: `study:${s.id}`,
        kind: 'STUDY',
        title: `Sesión de estudio (${Math.max(1, Math.round(s.durationSeconds / 60))} min)`,
        subtitle: s.description || 'Bloque de enfoque',
        date: s.endedAt.toISOString(),
      });
    }
  }
  timeline.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const owner = ownerProfile[0];
  return {
    portfolio,
    owner: owner
      ? {
          id: owner.id,
          displayName: portfolio.displayAlias || owner.displayName || 'Estudiante',
          username: owner.username,
          avatarUrl: owner.avatarUrl,
          educationLevel: owner.educationLevel,
          course: owner.course,
          level: owner.level,
          rankTitle: owner.rankTitle,
          equippedFrameId: owner.equippedFrameId,
          equippedBadgeId: owner.equippedBadgeId,
          equippedTitle: owner.equippedTitle,
        }
      : null,
    projects: visibleProjects,
    items: visibleItems,
    skills,
    links,
    showcases: {
      quizzes: userQuizzes,
      resources: userResources,
      achievements: unlockedAchs,
      quizArenaSummary: {
        matchesPlayed: Number(qaWins[0]?.count || 0),
        wins: Number(qaWins[0]?.wins || 0),
      },
    },
    timeline: timeline.slice(0, 14),
    isOwner: opts.isOwner,
  };
}

export async function getMyPortfolio(userId: string) {
  const portfolio = await ensureUserPortfolio(userId);
  return buildPortfolioBundle(portfolio, { isOwner: true, isAdmin: false });
}

export async function resolveSharedOrPublicPortfolio(params: {
  targetUserId?: string;
  token?: string;
  requesterId: string;
  isAdmin: boolean;
}) {
  if (params.token) {
    const [link] = await db
      .select()
      .from(portfolioLinks)
      .where(eq(portfolioLinks.token, params.token))
      .limit(1);
    if (!link || link.isRevoked || (link.expiresAt && new Date(link.expiresAt) < new Date())) {
      throw new Error('El enlace del portfolio no existe o fue revocado.');
    }
    const [port] = await db.select().from(portfolios).where(eq(portfolios.id, link.portfolioId)).limit(1);
    if (!port) throw new Error('Portfolio no encontrado.');
    const isOwner = port.userId === params.requesterId;
    if (!isOwner && !params.isAdmin && (port.visibility === 'PRIVATE' || port.publicRestrictions)) {
      throw new Error('Este portfolio es privado o está restringido.');
    }
    if (port.userId !== params.requesterId) {
      await db
        .update(portfolioLinks)
        .set({ viewCount: sql`${portfolioLinks.viewCount} + 1` })
        .where(eq(portfolioLinks.id, link.id));
    }
    return buildPortfolioBundle(port, {
      isOwner: port.userId === params.requesterId,
      isAdmin: params.isAdmin,
    });
  }

  const targetId = params.targetUserId || params.requesterId;
  const port = targetId === params.requesterId
    ? await ensureUserPortfolio(targetId)
    : (await db.select().from(portfolios).where(eq(portfolios.userId, targetId)).limit(1))[0];
  if (!port) throw new Error('Este estudiante aún no ha activado su portfolio.');

  const isOwner = port.userId === params.requesterId;
  if (!isOwner && !params.isAdmin) {
    if (port.visibility !== 'PUBLIC' || port.publicRestrictions) {
      throw new Error('Este portfolio no es público.');
    }
  }
  return buildPortfolioBundle(port, { isOwner, isAdmin: params.isAdmin });
}

export async function listDiscoverablePublicPortfolios(search = '') {
  const rows = await db
    .select({
      portfolio: portfolios,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      course: profiles.course,
      level: profiles.level,
    })
    .from(portfolios)
    .innerJoin(profiles, eq(portfolios.userId, profiles.id))
    .where(and(eq(portfolios.visibility, 'PUBLIC'), eq(portfolios.publicRestrictions, false)))
    .orderBy(desc(portfolios.updatedAt))
    .limit(40);

  const q = search.trim().toLowerCase();
  return rows
    .filter((r) => {
      if (!q) return true;
      return (
        (r.portfolio.displayAlias || r.displayName).toLowerCase().includes(q) ||
        r.portfolio.headline.toLowerCase().includes(q) ||
        r.portfolio.academicInterestsJson.some((i) => i.toLowerCase().includes(q))
      );
    })
    .map((r) => ({
      id: r.portfolio.id,
      userId: r.portfolio.userId,
      displayName: r.portfolio.displayAlias || r.displayName || 'Estudiante',
      avatarUrl: r.avatarUrl,
      course: r.course,
      level: r.level,
      headline: r.portfolio.headline,
      interests: r.portfolio.academicInterestsJson,
      headerTheme: r.portfolio.headerTheme,
    }));
}

export async function updatePortfolioSettings(
  userId: string,
  payload: {
    displayAlias?: string;
    headline?: string;
    bio?: string;
    academicInterests?: string[];
    featuredSubjects?: string[];
    headerTheme?: string;
    coverImageUrl?: string | null;
    visibility?: string;
    showAchievements?: boolean;
    showQuizzes?: boolean;
    showResources?: boolean;
    showTimeline?: boolean;
  }
) {
  const port = await ensureUserPortfolio(userId);
  const requestedVis = ['PRIVATE', 'UNLISTED', 'PUBLIC'].includes(String(payload.visibility || port.visibility))
    ? String(payload.visibility || port.visibility)
    : port.visibility;

  if (requestedVis === 'PUBLIC' && port.publicRestrictions) {
    throw new Error('Un administrador restringió temporalmente la visibilidad pública de este portfolio.');
  }

  const [updated] = await db
    .update(portfolios)
    .set({
      ...(payload.displayAlias !== undefined ? { displayAlias: sanitizeText(payload.displayAlias, 80) } : {}),
      ...(payload.headline !== undefined ? { headline: sanitizeText(payload.headline, 140) } : {}),
      ...(payload.bio !== undefined ? { bio: sanitizeText(payload.bio, 600) } : {}),
      ...(Array.isArray(payload.academicInterests)
        ? { academicInterestsJson: payload.academicInterests.slice(0, 10).map((s) => sanitizeText(s, 40)).filter(Boolean) }
        : {}),
      ...(Array.isArray(payload.featuredSubjects)
        ? { featuredSubjectsJson: payload.featuredSubjects.slice(0, 10).map((s) => sanitizeText(s, 50)).filter(Boolean) }
        : {}),
      ...(payload.headerTheme !== undefined ? { headerTheme: sanitizeText(payload.headerTheme, 40) || 'cobalt-glass' } : {}),
      ...(payload.coverImageUrl !== undefined
        ? { coverImageUrl: sanitizeSafeHttpOrAppUrl(payload.coverImageUrl, 500) }
        : {}),
      visibility: requestedVis,
      ...(payload.showAchievements !== undefined ? { showAchievements: Boolean(payload.showAchievements) } : {}),
      ...(payload.showQuizzes !== undefined ? { showQuizzes: Boolean(payload.showQuizzes) } : {}),
      ...(payload.showResources !== undefined ? { showResources: Boolean(payload.showResources) } : {}),
      ...(payload.showTimeline !== undefined ? { showTimeline: Boolean(payload.showTimeline) } : {}),
      updatedAt: new Date(),
    })
    .where(eq(portfolios.id, port.id))
    .returning();

  return updated;
}

export async function savePortfolioProject(
  userId: string,
  payload: {
    id?: string;
    title: string;
    summary?: string;
    description?: string;
    subjectName?: string;
    status?: string;
    visibility?: string;
    coverImageUrl?: string | null;
    attachments?: Array<{ name: string; url: string }>;
    externalLinks?: Array<{ label: string; url: string }>;
    skills?: string[];
    isFeatured?: boolean;
  }
) {
  const port = await ensureUserPortfolio(userId);
  const title = sanitizeText(payload.title, 120);
  if (!title) throw new Error('El título del proyecto es obligatorio.');
  const status = ['IN_PROGRESS', 'COMPLETED', 'ARCHIVED'].includes(String(payload.status || 'IN_PROGRESS'))
    ? String(payload.status || 'IN_PROGRESS')
    : 'IN_PROGRESS';
  const visibility = ['INHERIT', 'PRIVATE', 'PUBLIC'].includes(String(payload.visibility || 'INHERIT'))
    ? String(payload.visibility || 'INHERIT')
    : 'INHERIT';

  const cleanCoverUrl = sanitizeSafeHttpOrAppUrl(payload.coverImageUrl, 500);
  const cleanAttachments = Array.isArray(payload.attachments)
    ? payload.attachments
        .slice(0, 8)
        .map((a) => ({
          name: sanitizeText(a?.name, 100) || 'Archivo',
          url: sanitizeSafeHttpOrAppUrl(a?.url, 500) || '',
        }))
        .filter((a) => a.url.length > 0)
    : undefined;
  const cleanExternalLinks = Array.isArray(payload.externalLinks)
    ? payload.externalLinks
        .slice(0, 6)
        .map((l) => ({
          label: sanitizeText(l?.label, 60) || 'Enlace',
          url: sanitizeSafeHttpOrAppUrl(l?.url, 500) || '',
        }))
        .filter((l) => l.url.length > 0)
    : undefined;

  let saved;
  if (payload.id) {
    const [existing] = await db
      .select()
      .from(portfolioProjects)
      .where(and(eq(portfolioProjects.id, payload.id), eq(portfolioProjects.userId, userId)))
      .limit(1);
    if (!existing) throw new Error('Proyecto no encontrado.');
    const [upd] = await db
      .update(portfolioProjects)
      .set({
        title,
        summary: sanitizeText(payload.summary || '', 200),
        description: sanitizeText(payload.description || '', 2000),
        subjectName: sanitizeText(payload.subjectName || 'General', 80) || 'General',
        status,
        visibility,
        ...(payload.coverImageUrl !== undefined ? { coverImageUrl: cleanCoverUrl } : {}),
        attachmentUrlsJson: cleanAttachments ?? existing.attachmentUrlsJson,
        externalLinksJson: cleanExternalLinks ?? existing.externalLinksJson,
        skillsJson: Array.isArray(payload.skills) ? payload.skills.slice(0, 10).map((s) => sanitizeText(s, 40)).filter(Boolean) : existing.skillsJson,
        isFeatured: payload.isFeatured !== undefined ? Boolean(payload.isFeatured) : existing.isFeatured,
        completedAt: status === 'COMPLETED' ? existing.completedAt || new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(portfolioProjects.id, existing.id))
      .returning();
    saved = upd;
  } else {
    const [ins] = await db
      .insert(portfolioProjects)
      .values({
        portfolioId: port.id,
        userId,
        title,
        summary: sanitizeText(payload.summary || '', 200),
        description: sanitizeText(payload.description || '', 2000),
        subjectName: sanitizeText(payload.subjectName || 'General', 80) || 'General',
        status,
        visibility,
        coverImageUrl: cleanCoverUrl,
        attachmentUrlsJson: cleanAttachments || [],
        externalLinksJson: cleanExternalLinks || [],
        skillsJson: Array.isArray(payload.skills) ? payload.skills.slice(0, 10).map((s) => sanitizeText(s, 40)).filter(Boolean) : [],
        isFeatured: Boolean(payload.isFeatured),
        completedAt: status === 'COMPLETED' ? new Date() : null,
      })
      .returning();
    saved = ins;
    await recordMissionProgress(userId, 'UPDATE_PORTFOLIO', 1).catch(() => undefined);
    await awardXpAndEvaluate(userId, {
      amount: 25,
      sourceType: 'PORTFOLIO',
      sourceId: `port-proj:${saved.id}`,
      description: `Nuevo proyecto en Portfolio: ${title}`,
    }).catch(() => undefined);
  }
  return saved;
}

export async function deletePortfolioProject(userId: string, projectId: string) {
  const [del] = await db
    .delete(portfolioProjects)
    .where(and(eq(portfolioProjects.id, projectId), eq(portfolioProjects.userId, userId)))
    .returning({ id: portfolioProjects.id });
  if (!del) throw new Error('Proyecto no encontrado.');
  return del;
}

export async function addPortfolioItem(
  userId: string,
  payload: {
    itemType?: string;
    title: string;
    description?: string;
    subjectName?: string;
    fileUrl?: string | null;
    fileName?: string | null;
    refId?: string | null;
    externalUrl?: string | null;
    visibility?: string;
    issuedBy?: string;
  }
) {
  const port = await ensureUserPortfolio(userId);
  const title = sanitizeText(payload.title, 120);
  if (!title) throw new Error('El título del elemento es obligatorio.');
  const itemType = ['WORK', 'CERTIFICATE', 'QUIZ_SHOWCASE', 'RESOURCE_SHOWCASE', 'NOTE_SHOWCASE'].includes(
    String(payload.itemType || 'WORK')
  )
    ? String(payload.itemType || 'WORK')
    : 'WORK';

  const [created] = await db
    .insert(portfolioItems)
    .values({
      portfolioId: port.id,
      userId,
      itemType,
      title,
      description: sanitizeText(payload.description || '', 600),
      subjectName: sanitizeText(payload.subjectName || 'General', 80) || 'General',
      fileUrl: sanitizeSafeHttpOrAppUrl(payload.fileUrl, 500),
      fileName: payload.fileName ? sanitizeText(payload.fileName, 140) : null,
      refId: payload.refId || null,
      externalUrl: sanitizeSafeHttpOrAppUrl(payload.externalUrl, 500),
      visibility: ['INHERIT', 'PRIVATE', 'PUBLIC'].includes(String(payload.visibility || 'INHERIT'))
        ? String(payload.visibility || 'INHERIT')
        : 'INHERIT',
      issuedBy: sanitizeText(payload.issuedBy || '', 120),
    })
    .returning();

  await recordMissionProgress(userId, 'UPDATE_PORTFOLIO', 1).catch(() => undefined);
  return created;
}

export async function deletePortfolioItem(userId: string, itemId: string) {
  const [del] = await db
    .delete(portfolioItems)
    .where(and(eq(portfolioItems.id, itemId), eq(portfolioItems.userId, userId)))
    .returning({ id: portfolioItems.id });
  if (!del) throw new Error('Elemento no encontrado.');
  return del;
}

export async function addVerifiedPortfolioSkill(
  userId: string,
  payload: {
    name: string;
    category?: string;
    level?: string;
    evidenceType: string;
    evidenceId: string;
    evidenceLabel: string;
  }
) {
  const port = await ensureUserPortfolio(userId);
  const name = sanitizeText(payload.name, 60);
  if (!name) throw new Error('El nombre de la competencia es obligatorio.');
  if (!payload.evidenceType || !payload.evidenceId || !payload.evidenceLabel) {
    throw new Error('Cada habilidad en tu portfolio debe vincularse a una evidencia verificable (proyecto, trabajo, quiz o logro).');
  }

  // Verify evidence actually exists for this user
  const evType = String(payload.evidenceType).toUpperCase();
  if (evType === 'PROJECT') {
    const [p] = await db.select({ id: portfolioProjects.id }).from(portfolioProjects).where(and(eq(portfolioProjects.id, payload.evidenceId), eq(portfolioProjects.userId, userId))).limit(1);
    if (!p) throw new Error('Proyecto de evidencia no encontrado.');
  } else if (evType === 'ITEM') {
    const [it] = await db.select({ id: portfolioItems.id }).from(portfolioItems).where(and(eq(portfolioItems.id, payload.evidenceId), eq(portfolioItems.userId, userId))).limit(1);
    if (!it) throw new Error('Trabajo o certificado de evidencia no encontrado.');
  } else if (evType === 'QUIZ') {
    const [qz] = await db.select({ id: qaQuizzes.id }).from(qaQuizzes).where(and(eq(qaQuizzes.id, payload.evidenceId), eq(qaQuizzes.creatorId, userId))).limit(1);
    if (!qz) throw new Error('Quiz de evidencia no encontrado.');
  } else if (evType === 'RESOURCE') {
    const [rs] = await db.select({ id: exchangeResources.id }).from(exchangeResources).where(and(eq(exchangeResources.id, payload.evidenceId), eq(exchangeResources.authorId, userId))).limit(1);
    if (!rs) throw new Error('Recurso de evidencia no encontrado.');
  } else if (evType === 'ACHIEVEMENT') {
    const [ach] = await db.select({ id: userAchievements.id }).from(userAchievements).where(and(eq(userAchievements.achievementId, payload.evidenceId), eq(userAchievements.userId, userId))).limit(1);
    if (!ach) throw new Error('Logro desbloqueado no encontrado.');
  } else {
    throw new Error('Tipo de evidencia no reconocido.');
  }

  const [created] = await db
    .insert(portfolioSkills)
    .values({
      portfolioId: port.id,
      userId,
      name,
      category: sanitizeText(payload.category || 'Académica', 50) || 'Académica',
      level: ['EXPLORING', 'COMPETENT', 'ADVANCED'].includes(String(payload.level || 'COMPETENT'))
        ? String(payload.level || 'COMPETENT')
        : 'COMPETENT',
      evidenceType: evType,
      evidenceId: String(payload.evidenceId).slice(0, 80),
      evidenceLabel: sanitizeText(payload.evidenceLabel, 140),
    })
    .onConflictDoUpdate({
      target: [portfolioSkills.portfolioId, portfolioSkills.name],
      set: {
        category: sanitizeText(payload.category || 'Académica', 50) || 'Académica',
        level: ['EXPLORING', 'COMPETENT', 'ADVANCED'].includes(String(payload.level || 'COMPETENT'))
          ? String(payload.level || 'COMPETENT')
          : 'COMPETENT',
        evidenceType: evType,
        evidenceId: String(payload.evidenceId).slice(0, 80),
        evidenceLabel: sanitizeText(payload.evidenceLabel, 140),
      },
    })
    .returning();

  return created;
}

export async function deletePortfolioSkill(userId: string, skillId: string) {
  await db
    .delete(portfolioSkills)
    .where(and(eq(portfolioSkills.id, skillId), eq(portfolioSkills.userId, userId)));
  return { deletedId: skillId };
}

export async function createPortfolioShareLink(userId: string, label = 'Enlace de portfolio', expiresInDays?: number) {
  const port = await ensureUserPortfolio(userId);
  if (port.visibility === 'PRIVATE') {
    // Upgrade visibility to UNLISTED so the created share link actually works as intended
    await db.update(portfolios).set({ visibility: 'UNLISTED', updatedAt: new Date() }).where(eq(portfolios.id, port.id));
  }
  const token = crypto.randomBytes(18).toString('base64url');
  const expiresAt = expiresInDays && expiresInDays > 0 ? new Date(Date.now() + expiresInDays * 86400000) : null;
  const [link] = await db
    .insert(portfolioLinks)
    .values({
      portfolioId: port.id,
      userId,
      token,
      label: sanitizeText(label, 80) || 'Enlace compartido',
      expiresAt,
    })
    .returning();
  return link;
}

export async function revokePortfolioShareLink(userId: string, linkId: string) {
  const [updated] = await db
    .update(portfolioLinks)
    .set({ isRevoked: true })
    .where(and(eq(portfolioLinks.id, linkId), eq(portfolioLinks.userId, userId)))
    .returning();
  if (!updated) throw new Error('Enlace no encontrado.');
  return updated;
}

export async function reportPortfolio(reporterId: string, portfolioId: string, reason: string, details = '') {
  const [created] = await db
    .insert(portfolioReports)
    .values({
      portfolioId,
      reporterId,
      reason: sanitizeText(reason, 120) || 'Contenido inadecuado',
      details: sanitizeText(details, 500),
    })
    .returning();
  return created;
}
