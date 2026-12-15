import crypto from 'crypto';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import {
  notifications,
  profiles,
  qaChatMessages,
  qaEvents,
  qaMatches,
  qaMatchHistory,
  qaMatchRounds,
  qaPlayerAnswers,
  qaPowerupUsage,
  qaQuestions,
  qaQuizCategories,
  qaQuizFavorites,
  qaQuizRatings,
  qaQuizzes,
  qaReports,
  qaRoomPlayers,
  qaRooms,
} from '../../db/schema.ts';
import type {
  QuizArenaEventInfo,
  QuizArenaMode,
  QuizArenaPlayerState,
  QuizArenaRoomSnapshot,
  QuizEventKey,
  QuizMatchPhase,
  QuizPowerupKey,
  QuizQuestionOption,
  QuizQuestionType,
} from '../../types/quizArena.ts';
import { ensureAdvancedCatalogsSeeded } from '../advancedSeed.ts';
import { awardXpAndEvaluate } from '../gamification.ts';
import { recordMissionProgress } from '../missions/MissionsService.ts';
import { broadcastToRoom, broadcastToUser, forceRemoveUserFromRoomRealtime } from '../realtime.ts';
import {
  calculateQuizScore,
  computeHintEffect,
  generateQuizRoomCode,
  getEffectiveModeForRound,
  POWERUP_LIMITS,
  sanitizeQuestionForClient,
  selectEventForRound,
  validateQuestionAnswer,
} from './QuizEngine.ts';

const roomLocks = new Map<string, Promise<unknown>>();
function withRoomLock<T>(roomId: string, fn: () => Promise<T>): Promise<T> {
  const prev = roomLocks.get(roomId) || Promise.resolve();
  const next = prev.then(fn, fn);
  roomLocks.set(
    roomId,
    next.finally(() => {
      if (roomLocks.get(roomId) === next) {
        roomLocks.delete(roomId);
      }
    })
  );
  return next;
}

const VALID_MODES = new Set<QuizArenaMode>([
  'QUIZ_CLASSIC',
  'QUIZ_RACE',
  'TEAM_BATTLE',
  'SURVIVAL_QUIZ',
  'RANDOM_SHOW',
]);

const VALID_QUESTION_TYPES = new Set<QuizQuestionType>([
  'MULTIPLE_CHOICE',
  'TRUE_FALSE',
  'IMAGE_QUIZ',
  'SEQUENCE',
  'MEMORY',
  'OBSERVATION',
  'SHORT_ANSWER',
]);

const AVATAR_COLORS = ['#2563EB', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#0EA5E9', '#EF4444'];
const AVATAR_IDS = ['owl', 'fox', 'panda', 'rocket', 'cat', 'robot'];

function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

// ==================== LIBRARY & QUIZZES ====================

export async function getQuizArenaCatalogMeta() {
  await ensureAdvancedCatalogsSeeded();
  const [categories, events] = await Promise.all([
    db.select().from(qaQuizCategories).where(eq(qaQuizCategories.isActive, true)).orderBy(qaQuizCategories.sortOrder),
    db.select().from(qaEvents).where(eq(qaEvents.isActive, true)),
  ]);
  return {
    categories,
    events: events.map((e) => ({
      ...e,
      multiplier: Number(e.multiplier),
    })),
  };
}

export async function listQuizzes(params: {
  userId: string;
  scope?: string; // all | official | community | mine | favorites
  categoryId?: string;
  subject?: string;
  search?: string;
  sort?: string; // popular | rating | recent
}) {
  await ensureAdvancedCatalogsSeeded();
  const scope = params.scope || 'all';

  const allCats = await db.select().from(qaQuizCategories);
  const catMap = new Map(allCats.map((c) => [c.id, c]));

  const favRows = await db
    .select({ quizId: qaQuizFavorites.quizId })
    .from(qaQuizFavorites)
    .where(eq(qaQuizFavorites.userId, params.userId));
  const favSet = new Set(favRows.map((f) => f.quizId));

  let baseQuizzes = await db
    .select({
      quiz: qaQuizzes,
      creatorName: profiles.displayName,
      creatorAvatar: profiles.avatarUrl,
    })
    .from(qaQuizzes)
    .innerJoin(profiles, eq(qaQuizzes.creatorId, profiles.id))
    .where(
      scope === 'mine'
        ? eq(qaQuizzes.creatorId, params.userId)
        : and(eq(qaQuizzes.status, 'PUBLISHED'), eq(qaQuizzes.visibility, 'PUBLIC'))
    )
    .orderBy(desc(qaQuizzes.playCount), desc(qaQuizzes.createdAt))
    .limit(120);

  if (scope === 'official') {
    baseQuizzes = baseQuizzes.filter((r) => r.quiz.isOfficial);
  } else if (scope === 'community') {
    baseQuizzes = baseQuizzes.filter((r) => !r.quiz.isOfficial);
  } else if (scope === 'favorites') {
    baseQuizzes = baseQuizzes.filter((r) => favSet.has(r.quiz.id));
  }

  if (params.categoryId) {
    baseQuizzes = baseQuizzes.filter((r) => r.quiz.categoryId === params.categoryId);
  }
  if (params.subject) {
    const subjLower = params.subject.toLowerCase();
    baseQuizzes = baseQuizzes.filter((r) => r.quiz.subject.toLowerCase().includes(subjLower));
  }
  if (params.search) {
    const q = params.search.trim().toLowerCase();
    baseQuizzes = baseQuizzes.filter(
      (r) =>
        r.quiz.title.toLowerCase().includes(q) ||
        r.quiz.description.toLowerCase().includes(q) ||
        r.quiz.subject.toLowerCase().includes(q) ||
        r.quiz.tagsJson.some((t) => t.toLowerCase().includes(q))
    );
  }

  const quizIds = baseQuizzes.map((r) => r.quiz.id);
  const questionCountMap = new Map<string, number>();
  if (quizIds.length > 0) {
    const counts = await db
      .select({ quizId: qaQuestions.quizId, cnt: sql<number>`count(*)` })
      .from(qaQuestions)
      .where(inArray(qaQuestions.quizId, quizIds))
      .groupBy(qaQuestions.quizId);
    for (const row of counts) {
      questionCountMap.set(row.quizId, Number(row.cnt || 0));
    }
  }

  const enriched = baseQuizzes.map((r) => ({
    ...r.quiz,
    creatorName: r.creatorName || 'Estudiante',
    creatorAvatar: r.creatorAvatar,
    category: r.quiz.categoryId ? catMap.get(r.quiz.categoryId) || null : null,
    questionCount: questionCountMap.get(r.quiz.id) || 0,
    isFavorited: favSet.has(r.quiz.id),
    avgRating: r.quiz.ratingsCount > 0 ? Math.round((r.quiz.avgRatingX100 / 100) * 10) / 10 : 0,
  }));

  if (params.sort === 'rating') {
    enriched.sort((a, b) => b.avgRating - a.avgRating || b.playCount - a.playCount);
  } else if (params.sort === 'recent') {
    enriched.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } else {
    enriched.sort((a, b) => b.playCount - a.playCount || b.favoriteCount - a.favoriteCount);
  }

  return enriched;
}

export async function getQuizDetail(quizId: string, requesterId: string, isAdmin = false) {
  await ensureAdvancedCatalogsSeeded();
  const [row] = await db
    .select({
      quiz: qaQuizzes,
      creatorName: profiles.displayName,
      creatorAvatar: profiles.avatarUrl,
    })
    .from(qaQuizzes)
    .innerJoin(profiles, eq(qaQuizzes.creatorId, profiles.id))
    .where(eq(qaQuizzes.id, quizId))
    .limit(1);

  if (!row) throw new Error('Quiz no encontrado.');
  const isOwner = row.quiz.creatorId === requesterId || isAdmin;
  if (!isOwner && (row.quiz.visibility === 'PRIVATE' || row.quiz.status !== 'PUBLISHED')) {
    throw new Error('No tienes permiso para ver este quiz privado.');
  }

  const [questions, ratings, favRow, catRow] = await Promise.all([
    db.select().from(qaQuestions).where(eq(qaQuestions.quizId, quizId)).orderBy(qaQuestions.position),
    db
      .select({
        id: qaQuizRatings.id,
        rating: qaQuizRatings.rating,
        comment: qaQuizRatings.comment,
        createdAt: qaQuizRatings.createdAt,
        userName: profiles.displayName,
      })
      .from(qaQuizRatings)
      .innerJoin(profiles, eq(qaQuizRatings.userId, profiles.id))
      .where(eq(qaQuizRatings.quizId, quizId))
      .orderBy(desc(qaQuizRatings.createdAt))
      .limit(20),
    db
      .select()
      .from(qaQuizFavorites)
      .where(and(eq(qaQuizFavorites.quizId, quizId), eq(qaQuizFavorites.userId, requesterId)))
      .limit(1),
    row.quiz.categoryId
      ? db.select().from(qaQuizCategories).where(eq(qaQuizCategories.id, row.quiz.categoryId)).limit(1)
      : Promise.resolve([]),
  ]);

  return {
    quiz: {
      ...row.quiz,
      creatorName: row.creatorName || 'Estudiante',
      creatorAvatar: row.creatorAvatar,
      category: catRow[0] || null,
      isFavorited: favRow.length > 0,
      avgRating: row.quiz.ratingsCount > 0 ? Math.round((row.quiz.avgRatingX100 / 100) * 10) / 10 : 0,
    },
    questions: questions.map((q) => sanitizeQuestionForClient(q, isOwner)),
    ratings,
  };
}

export async function saveQuiz(
  userId: string,
  payload: {
    id?: string;
    title: string;
    description?: string;
    categoryId?: string | null;
    subject?: string;
    educationLevel?: string;
    coverImageUrl?: string | null;
    visibility?: string;
    status?: string;
    tags?: string[];
    defaultTimeSec?: number;
    powerupsEnabled?: boolean;
    sourceResourceId?: string | null;
    isOfficial?: boolean;
    questions: Array<{
      id?: string;
      questionType: string;
      prompt: string;
      explanation?: string;
      imageUrl?: string | null;
      options: QuizQuestionOption[];
      correctAnswer: Record<string, unknown>;
      revealMs?: number;
      timeLimitSec?: number;
      difficulty?: string;
      pointsBase?: number;
    }>;
  },
  isAdmin = false
) {
  const title = sanitizeText(payload.title, 120);
  if (!title) throw new Error('El título del quiz es obligatorio.');
  const rawQuestions = Array.isArray(payload.questions) ? payload.questions : [];
  if (rawQuestions.length === 0) {
    throw new Error('El quiz debe incluir al menos 1 pregunta válida.');
  }
  if (rawQuestions.length > 50) {
    throw new Error('Máximo 50 preguntas por quiz.');
  }

  const visibility = ['PUBLIC', 'PRIVATE', 'UNLISTED'].includes(String(payload.visibility || 'PUBLIC'))
    ? String(payload.visibility || 'PUBLIC')
    : 'PUBLIC';
  const status = ['DRAFT', 'PUBLISHED'].includes(String(payload.status || 'PUBLISHED'))
    ? String(payload.status || 'PUBLISHED')
    : 'PUBLISHED';
  const defaultTimeSec = Math.min(60, Math.max(8, Number(payload.defaultTimeSec || 20)));

  const validatedQuestions = rawQuestions.map((q, idx) => {
    const qType = String(q.questionType || 'MULTIPLE_CHOICE').toUpperCase() as QuizQuestionType;
    if (!VALID_QUESTION_TYPES.has(qType)) {
      throw new Error(`Tipo de pregunta no válido en la pregunta #${idx + 1}.`);
    }
    const prompt = sanitizeText(q.prompt, 360);
    if (!prompt) throw new Error(`Falta el enunciado en la pregunta #${idx + 1}.`);
    const opts = Array.isArray(q.options)
      ? q.options.slice(0, 8).map((o, oIdx) => ({
          id: sanitizeText(o.id || `opt_${oIdx + 1}`, 32) || `opt_${oIdx + 1}`,
          text: sanitizeText(o.text, 180),
          ...(o.imageUrl ? { imageUrl: String(o.imageUrl).slice(0, 500) } : {}),
        }))
      : [];

    if (qType !== 'SHORT_ANSWER' && opts.length < 2) {
      throw new Error(`La pregunta #${idx + 1} requiere al menos 2 opciones.`);
    }

    return {
      position: idx,
      questionType: qType,
      prompt,
      explanation: sanitizeText(q.explanation || '', 400),
      imageUrl: q.imageUrl ? String(q.imageUrl).slice(0, 32000) : null,
      optionsJson: opts,
      correctAnswerJson: q.correctAnswer || {},
      revealMs: Math.min(10000, Math.max(1500, Number(q.revealMs || 3500))),
      timeLimitSec: Math.min(60, Math.max(8, Number(q.timeLimitSec || defaultTimeSec))),
      difficulty: ['EASY', 'MEDIUM', 'HARD'].includes(String(q.difficulty || 'MEDIUM'))
        ? String(q.difficulty || 'MEDIUM')
        : 'MEDIUM',
      pointsBase: Math.min(1500, Math.max(300, Number(q.pointsBase || 800))),
    };
  });

  const saved = await db.transaction(async (tx) => {
    let quizId = payload.id;
    let wasDraft = true;

    if (quizId) {
      const [existing] = await tx.select().from(qaQuizzes).where(eq(qaQuizzes.id, quizId)).limit(1);
      if (!existing) throw new Error('Quiz no encontrado.');
      if (existing.creatorId !== userId && !isAdmin) {
        throw new Error('No puedes editar un quiz que no te pertenece.');
      }
      wasDraft = existing.status !== 'PUBLISHED';
      await tx
        .update(qaQuizzes)
        .set({
          title,
          description: sanitizeText(payload.description || '', 500),
          categoryId: payload.categoryId || null,
          subject: sanitizeText(payload.subject || 'General', 80) || 'General',
          educationLevel: sanitizeText(payload.educationLevel || 'ALL', 60) || 'ALL',
          coverImageUrl: payload.coverImageUrl ? String(payload.coverImageUrl).slice(0, 500) : null,
          visibility,
          status,
          tagsJson: Array.isArray(payload.tags) ? payload.tags.slice(0, 8).map((t) => sanitizeText(t, 32)).filter(Boolean) : [],
          defaultTimeSec,
          powerupsEnabled: payload.powerupsEnabled !== undefined ? Boolean(payload.powerupsEnabled) : true,
          ...(isAdmin && payload.isOfficial !== undefined ? { isOfficial: Boolean(payload.isOfficial) } : {}),
          updatedAt: new Date(),
        })
        .where(eq(qaQuizzes.id, quizId));

      await tx.delete(qaQuestions).where(eq(qaQuestions.quizId, quizId));
    } else {
      const [inserted] = await tx
        .insert(qaQuizzes)
        .values({
          creatorId: userId,
          categoryId: payload.categoryId || null,
          title,
          description: sanitizeText(payload.description || '', 500),
          subject: sanitizeText(payload.subject || 'General', 80) || 'General',
          educationLevel: sanitizeText(payload.educationLevel || 'ALL', 60) || 'ALL',
          coverImageUrl: payload.coverImageUrl ? String(payload.coverImageUrl).slice(0, 500) : null,
          isOfficial: isAdmin && Boolean(payload.isOfficial),
          visibility,
          status,
          tagsJson: Array.isArray(payload.tags) ? payload.tags.slice(0, 8).map((t) => sanitizeText(t, 32)).filter(Boolean) : [],
          defaultTimeSec,
          powerupsEnabled: payload.powerupsEnabled !== undefined ? Boolean(payload.powerupsEnabled) : true,
          sourceResourceId: payload.sourceResourceId || null,
        })
        .returning();
      quizId = inserted.id;
    }

    for (const q of validatedQuestions) {
      await tx.insert(qaQuestions).values({ quizId, ...q });
    }

    const [finalQuiz] = await tx.select().from(qaQuizzes).where(eq(qaQuizzes.id, quizId)).limit(1);
    return { quiz: finalQuiz, newlyPublished: status === 'PUBLISHED' && wasDraft };
  });

  if (saved.newlyPublished) {
    await recordMissionProgress(userId, 'PUBLISH_QUIZ', 1).catch(() => undefined);
  }

  return saved.quiz;
}

export async function duplicateQuiz(userId: string, sourceQuizId: string) {
  const detail = await getQuizDetail(sourceQuizId, userId, true);
  const [orig] = await db.select().from(qaQuizzes).where(eq(qaQuizzes.id, sourceQuizId)).limit(1);
  if (!orig) throw new Error('Quiz no encontrado.');
  if (orig.visibility === 'PRIVATE' && orig.creatorId !== userId) {
    throw new Error('Este quiz es privado.');
  }
  const origQuestions = await db
    .select()
    .from(qaQuestions)
    .where(eq(qaQuestions.quizId, sourceQuizId))
    .orderBy(qaQuestions.position);

  return saveQuiz(userId, {
    title: `${detail.quiz.title} (Copia)`.slice(0, 120),
    description: detail.quiz.description,
    categoryId: detail.quiz.categoryId,
    subject: detail.quiz.subject,
    educationLevel: detail.quiz.educationLevel,
    visibility: 'PRIVATE',
    status: 'DRAFT',
    tags: detail.quiz.tagsJson,
    defaultTimeSec: detail.quiz.defaultTimeSec,
    powerupsEnabled: detail.quiz.powerupsEnabled,
    questions: origQuestions.map((q) => ({
      questionType: q.questionType,
      prompt: q.prompt,
      explanation: q.explanation,
      imageUrl: q.imageUrl,
      options: q.optionsJson,
      correctAnswer: q.correctAnswerJson,
      revealMs: q.revealMs,
      timeLimitSec: q.timeLimitSec,
      difficulty: q.difficulty,
      pointsBase: q.pointsBase,
    })),
  });
}

export async function toggleQuizFavorite(userId: string, quizId: string) {
  const [existing] = await db
    .select()
    .from(qaQuizFavorites)
    .where(and(eq(qaQuizFavorites.quizId, quizId), eq(qaQuizFavorites.userId, userId)))
    .limit(1);

  if (existing) {
    await db.delete(qaQuizFavorites).where(eq(qaQuizFavorites.id, existing.id));
    await db
      .update(qaQuizzes)
      .set({ favoriteCount: sql`GREATEST(0, ${qaQuizzes.favoriteCount} - 1)` })
      .where(eq(qaQuizzes.id, quizId));
    return { favorited: false };
  }

  await db.insert(qaQuizFavorites).values({ quizId, userId });
  await db
    .update(qaQuizzes)
    .set({ favoriteCount: sql`${qaQuizzes.favoriteCount} + 1` })
    .where(eq(qaQuizzes.id, quizId));
  return { favorited: true };
}

export async function rateQuiz(userId: string, quizId: string, rating: number, comment = '') {
  const cleanRating = Math.min(5, Math.max(1, Math.round(rating)));
  const cleanComment = sanitizeText(comment, 280);

  await db
    .insert(qaQuizRatings)
    .values({ quizId, userId, rating: cleanRating, comment: cleanComment })
    .onConflictDoUpdate({
      target: [qaQuizRatings.quizId, qaQuizRatings.userId],
      set: { rating: cleanRating, comment: cleanComment, updatedAt: new Date() },
    });

  const allRatings = await db.select({ rating: qaQuizRatings.rating }).from(qaQuizRatings).where(eq(qaQuizRatings.quizId, quizId));
  const total = allRatings.reduce((acc, r) => acc + r.rating, 0);
  const avgX100 = allRatings.length > 0 ? Math.round((total / allRatings.length) * 100) : 0;

  await db
    .update(qaQuizzes)
    .set({ avgRatingX100: avgX100, ratingsCount: allRatings.length })
    .where(eq(qaQuizzes.id, quizId));

  return { avgRating: avgX100 / 100, ratingsCount: allRatings.length };
}

// ==================== ROOMS, LOBBY & MULTIPLAYER ENGINE ====================

export async function listPublicRooms() {
  await ensureAdvancedCatalogsSeeded();
  const rooms = await db
    .select({
      room: qaRooms,
      quizTitle: qaQuizzes.title,
      quizSubject: qaQuizzes.subject,
      hostName: profiles.displayName,
    })
    .from(qaRooms)
    .innerJoin(qaQuizzes, eq(qaRooms.quizId, qaQuizzes.id))
    .innerJoin(profiles, eq(qaRooms.hostId, profiles.id))
    .where(and(eq(qaRooms.visibility, 'PUBLIC'), inArray(qaRooms.status, ['LOBBY', 'ACTIVE'])))
    .orderBy(desc(qaRooms.createdAt))
    .limit(30);

  const roomIds = rooms.map((r) => r.room.id);
  const playerCountMap = new Map<string, number>();
  if (roomIds.length > 0) {
    const counts = await db
      .select({ roomId: qaRoomPlayers.roomId, cnt: sql<number>`count(*)` })
      .from(qaRoomPlayers)
      .where(
        and(
          inArray(qaRoomPlayers.roomId, roomIds),
          inArray(qaRoomPlayers.status, ['ACTIVE', 'DISCONNECTED', 'ELIMINATED'])
        )
      )
      .groupBy(qaRoomPlayers.roomId);
    for (const c of counts) {
      playerCountMap.set(c.roomId, Number(c.cnt || 0));
    }
  }

  return rooms.map((r) => ({
    id: r.room.id,
    code: r.room.code,
    title: r.room.title,
    mode: r.room.mode,
    status: r.room.status,
    maxPlayers: r.room.maxPlayers,
    powerupsEnabled: r.room.powerupsEnabled,
    teamMode: r.room.teamMode,
    quizId: r.room.quizId,
    quizTitle: r.quizTitle,
    quizSubject: r.quizSubject,
    hostName: r.hostName || 'Anfitrión',
    playerCount: playerCountMap.get(r.room.id) || 0,
    createdAt: r.room.createdAt,
  }));
}

export async function createRoom(
  userId: string,
  opts: {
    quizId: string;
    title?: string;
    mode?: string;
    visibility?: string;
    maxPlayers?: number;
    minPlayers?: number;
    powerupsEnabled?: boolean;
    autoEventsEnabled?: boolean;
    avatarId?: string;
    avatarColor?: string;
  }
) {
  await ensureAdvancedCatalogsSeeded();

  const [quiz] = await db.select().from(qaQuizzes).where(eq(qaQuizzes.id, opts.quizId)).limit(1);
  if (!quiz) throw new Error('Quiz seleccionado no encontrado.');
  if (quiz.visibility === 'PRIVATE' && quiz.creatorId !== userId) {
    throw new Error('No puedes crear una sala con un quiz privado de otro usuario.');
  }

  const [{ value: qCount }] = await db
    .select({ value: sql<number>`count(*)` })
    .from(qaQuestions)
    .where(eq(qaQuestions.quizId, quiz.id));
  if (Number(qCount || 0) === 0) {
    throw new Error('Este quiz no tiene preguntas todavía.');
  }

  const mode: QuizArenaMode = VALID_MODES.has(opts.mode as QuizArenaMode)
    ? (opts.mode as QuizArenaMode)
    : 'QUIZ_CLASSIC';
  const visibility = opts.visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
  const maxPlayers = Math.min(12, Math.max(2, Number(opts.maxPlayers || 12)));
  const minPlayers = Math.min(maxPlayers, Math.max(1, Number(opts.minPlayers || 1)));
  const teamMode = mode === 'TEAM_BATTLE';

  let code = generateQuizRoomCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const [dup] = await db.select({ id: qaRooms.id }).from(qaRooms).where(eq(qaRooms.code, code)).limit(1);
    if (!dup) break;
    code = generateQuizRoomCode();
  }

  const room = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(qaRooms)
      .values({
        code,
        hostId: userId,
        quizId: quiz.id,
        title: sanitizeText(opts.title || quiz.title, 80) || quiz.title,
        mode,
        visibility,
        status: 'LOBBY',
        maxPlayers,
        minPlayers,
        powerupsEnabled: opts.powerupsEnabled !== undefined ? Boolean(opts.powerupsEnabled) : quiz.powerupsEnabled,
        autoEventsEnabled: opts.autoEventsEnabled !== undefined ? Boolean(opts.autoEventsEnabled) : true,
        teamMode,
      })
      .returning();

    await tx.insert(qaRoomPlayers).values({
      roomId: created.id,
      userId,
      teamKey: teamMode ? 'TEAM_A' : 'NONE',
      avatarId: AVATAR_IDS.includes(String(opts.avatarId || '')) ? String(opts.avatarId) : AVATAR_IDS[0],
      avatarColor: String(opts.avatarColor || AVATAR_COLORS[0]).slice(0, 20),
      isReady: true,
      isHost: true,
      status: 'ACTIVE',
    });

    await tx.insert(qaChatMessages).values({
      roomId: created.id,
      userId,
      body: `Sala creada (${mode}). Código de acceso: ${code}`,
      isSystem: true,
    });

    return created;
  });

  return buildRoomSnapshot(room.id, userId);
}

export async function joinRoom(
  userId: string,
  params: { roomId?: string; code?: string; avatarId?: string; avatarColor?: string }
) {
  let targetRoomId = params.roomId;
  if (!targetRoomId && params.code) {
    const cleanCode = String(params.code).trim().toUpperCase();
    const [found] = await db.select().from(qaRooms).where(eq(qaRooms.code, cleanCode)).limit(1);
    if (!found) throw new Error('No se encontró ninguna sala con ese código.');
    targetRoomId = found.id;
  }
  if (!targetRoomId) throw new Error('Indica una sala o código válido.');

  return withRoomLock(targetRoomId, async () => {
    const [room] = await db.select().from(qaRooms).where(eq(qaRooms.id, targetRoomId!)).limit(1);
    if (!room) throw new Error('Sala no encontrada.');
    if (room.status === 'ENDED' || room.status === 'CANCELLED') {
      throw new Error('Esta sala ya ha finalizado.');
    }

    const currentPlayers = await db
      .select()
      .from(qaRoomPlayers)
      .where(eq(qaRoomPlayers.roomId, room.id));

    const existing = currentPlayers.find((p) => p.userId === userId);
    if (existing?.status === 'KICKED') {
      throw new Error('Fuiste expulsado de esta sala.');
    }

    const activePlayers = currentPlayers.filter((p) => ['ACTIVE', 'DISCONNECTED', 'ELIMINATED'].includes(p.status));
    if (!existing && activePlayers.length >= room.maxPlayers) {
      throw new Error('La sala está llena.');
    }

    if (existing) {
      await db
        .update(qaRoomPlayers)
        .set({
          status: existing.status === 'ELIMINATED' ? 'ELIMINATED' : 'ACTIVE',
          lastSeenAt: new Date(),
          ...(params.avatarId ? { avatarId: String(params.avatarId).slice(0, 24) } : {}),
          ...(params.avatarColor ? { avatarColor: String(params.avatarColor).slice(0, 20) } : {}),
        })
        .where(eq(qaRoomPlayers.id, existing.id));
    } else {
      const teamACount = activePlayers.filter((p) => p.teamKey === 'TEAM_A').length;
      const teamBCount = activePlayers.filter((p) => p.teamKey === 'TEAM_B').length;
      const assignedTeam = room.teamMode ? (teamACount <= teamBCount ? 'TEAM_A' : 'TEAM_B') : 'NONE';
      const idx = activePlayers.length;

      await db.insert(qaRoomPlayers).values({
        roomId: room.id,
        userId,
        teamKey: assignedTeam,
        avatarId: AVATAR_IDS.includes(String(params.avatarId || ''))
          ? String(params.avatarId)
          : AVATAR_IDS[idx % AVATAR_IDS.length],
        avatarColor: String(params.avatarColor || AVATAR_COLORS[idx % AVATAR_COLORS.length]).slice(0, 20),
        isReady: false,
        isHost: false,
        status: 'ACTIVE',
      });

      const [prof] = await db.select({ displayName: profiles.displayName }).from(profiles).where(eq(profiles.id, userId)).limit(1);
      await db.insert(qaChatMessages).values({
        roomId: room.id,
        userId,
        body: `${prof?.displayName || 'Un jugador'} se unió a la sala.`,
        isSystem: true,
      });
    }

    await broadcastRoomUpdate(room.id);
    return buildRoomSnapshot(room.id, userId);
  });
}

export async function leaveRoom(userId: string, roomId: string) {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(qaRooms).where(eq(qaRooms.id, roomId)).limit(1);
    if (!room) return { left: true };

    const players = await db.select().from(qaRoomPlayers).where(eq(qaRoomPlayers.roomId, roomId));
    const me = players.find((p) => p.userId === userId);
    if (!me) return { left: true };

    await db
      .update(qaRoomPlayers)
      .set({ status: 'LEFT', isHost: false, isReady: false, lastSeenAt: new Date() })
      .where(eq(qaRoomPlayers.id, me.id));

    const remaining = players.filter(
      (p) => p.userId !== userId && ['ACTIVE', 'DISCONNECTED', 'ELIMINATED'].includes(p.status)
    );

    if (remaining.length === 0) {
      await db
        .update(qaRooms)
        .set({ status: room.status === 'ACTIVE' ? 'ENDED' : 'CANCELLED', endedAt: new Date(), updatedAt: new Date() })
        .where(eq(qaRooms.id, roomId));
      if (room.currentMatchId) {
        await db
          .update(qaMatches)
          .set({ status: 'ENDED', phase: 'ENDED', endedAt: new Date() })
          .where(eq(qaMatches.id, room.currentMatchId));
      }
    } else if (room.hostId === userId) {
      const nextHost = remaining.sort((a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime())[0];
      await db.update(qaRooms).set({ hostId: nextHost.userId, updatedAt: new Date() }).where(eq(qaRooms.id, roomId));
      await db.update(qaRoomPlayers).set({ isHost: true, isReady: true }).where(eq(qaRoomPlayers.id, nextHost.id));
      await db.insert(qaChatMessages).values({
        roomId,
        userId: nextHost.userId,
        body: 'El rol de anfitrión ha sido transferido automáticamente.',
        isSystem: true,
      });
    }

    await broadcastRoomUpdate(roomId);
    return { left: true };
  });
}

export async function kickPlayer(hostId: string, roomId: string, targetUserId: string) {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(qaRooms).where(eq(qaRooms.id, roomId)).limit(1);
    if (!room || room.hostId !== hostId) throw new Error('Solo el anfitrión puede expulsar jugadores.');
    if (targetUserId === hostId) throw new Error('No puedes expulsarte a ti mismo.');

    await db
      .update(qaRoomPlayers)
      .set({ status: 'KICKED', isReady: false, isHost: false })
      .where(and(eq(qaRoomPlayers.roomId, roomId), eq(qaRoomPlayers.userId, targetUserId)));

    forceRemoveUserFromRoomRealtime(`quiz-arena:${roomId}`, targetUserId, 'El anfitrión te ha retirado de la sala.');
    await broadcastRoomUpdate(roomId);
    return buildRoomSnapshot(roomId, hostId);
  });
}

export async function togglePlayerReady(
  userId: string,
  roomId: string,
  opts?: { ready?: boolean; avatarId?: string; avatarColor?: string }
) {
  return withRoomLock(roomId, async () => {
    const [p] = await db
      .select()
      .from(qaRoomPlayers)
      .where(and(eq(qaRoomPlayers.roomId, roomId), eq(qaRoomPlayers.userId, userId)))
      .limit(1);
    if (!p) throw new Error('No estás dentro de esta sala.');

    await db
      .update(qaRoomPlayers)
      .set({
        isReady: opts?.ready !== undefined ? Boolean(opts.ready) : !p.isReady,
        ...(opts?.avatarId ? { avatarId: String(opts.avatarId).slice(0, 24) } : {}),
        ...(opts?.avatarColor ? { avatarColor: String(opts.avatarColor).slice(0, 20) } : {}),
        lastSeenAt: new Date(),
      })
      .where(eq(qaRoomPlayers.id, p.id));

    await broadcastRoomUpdate(roomId);
    return buildRoomSnapshot(roomId, userId);
  });
}

export async function switchPlayerTeam(userId: string, roomId: string, teamKey: 'TEAM_A' | 'TEAM_B') {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(qaRooms).where(eq(qaRooms.id, roomId)).limit(1);
    if (!room || !room.teamMode) throw new Error('Esta sala no está en modo por equipos.');
    if (room.status !== 'LOBBY') throw new Error('No puedes cambiar de equipo con la partida iniciada.');

    await db
      .update(qaRoomPlayers)
      .set({ teamKey, lastSeenAt: new Date() })
      .where(and(eq(qaRoomPlayers.roomId, roomId), eq(qaRoomPlayers.userId, userId)));

    await broadcastRoomUpdate(roomId);
    return buildRoomSnapshot(roomId, userId);
  });
}

export async function updateRoomSettings(
  hostId: string,
  roomId: string,
  settings: {
    mode?: string;
    visibility?: string;
    powerupsEnabled?: boolean;
    autoEventsEnabled?: boolean;
    maxPlayers?: number;
  }
) {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(qaRooms).where(eq(qaRooms.id, roomId)).limit(1);
    if (!room || room.hostId !== hostId) throw new Error('Solo el anfitrión puede cambiar los ajustes.');
    if (room.status !== 'LOBBY') throw new Error('Solo puedes ajustar reglas en el lobby.');

    const nextMode: QuizArenaMode =
      settings.mode && VALID_MODES.has(settings.mode as QuizArenaMode)
        ? (settings.mode as QuizArenaMode)
        : (room.mode as QuizArenaMode);
    const nextTeamMode = nextMode === 'TEAM_BATTLE';

    await db
      .update(qaRooms)
      .set({
        mode: nextMode,
        teamMode: nextTeamMode,
        visibility: settings.visibility === 'PRIVATE' ? 'PRIVATE' : settings.visibility === 'PUBLIC' ? 'PUBLIC' : room.visibility,
        powerupsEnabled:
          settings.powerupsEnabled !== undefined ? Boolean(settings.powerupsEnabled) : room.powerupsEnabled,
        autoEventsEnabled:
          settings.autoEventsEnabled !== undefined ? Boolean(settings.autoEventsEnabled) : room.autoEventsEnabled,
        maxPlayers: settings.maxPlayers ? Math.min(12, Math.max(2, Number(settings.maxPlayers))) : room.maxPlayers,
        updatedAt: new Date(),
      })
      .where(eq(qaRooms.id, roomId));

    if (nextTeamMode && !room.teamMode) {
      const players = await db
        .select()
        .from(qaRoomPlayers)
        .where(and(eq(qaRoomPlayers.roomId, roomId), eq(qaRoomPlayers.status, 'ACTIVE')));
      for (let i = 0; i < players.length; i++) {
        await db
          .update(qaRoomPlayers)
          .set({ teamKey: i % 2 === 0 ? 'TEAM_A' : 'TEAM_B' })
          .where(eq(qaRoomPlayers.id, players[i].id));
      }
    } else if (!nextTeamMode && room.teamMode) {
      await db.update(qaRoomPlayers).set({ teamKey: 'NONE' }).where(eq(qaRoomPlayers.roomId, roomId));
    }

    await broadcastRoomUpdate(roomId);
    return buildRoomSnapshot(roomId, hostId);
  });
}

export async function sendRoomChat(userId: string, roomId: string, body: string) {
  const clean = sanitizeText(body, 260);
  if (!clean) throw new Error('El mensaje está vacío.');
  const [member] = await db
    .select()
    .from(qaRoomPlayers)
    .where(and(eq(qaRoomPlayers.roomId, roomId), eq(qaRoomPlayers.userId, userId)))
    .limit(1);
  if (!member || member.status === 'KICKED' || member.status === 'LEFT') {
    throw new Error('No perteneces a esta sala.');
  }

  const [created] = await db
    .insert(qaChatMessages)
    .values({ roomId, userId, body: clean, isSystem: false })
    .returning();

  const [prof] = await db.select({ displayName: profiles.displayName }).from(profiles).where(eq(profiles.id, userId)).limit(1);

  broadcastToRoom(`quiz-arena:${roomId}`, {
    type: 'quiz_arena:chat',
    payload: {
      roomId,
      message: {
        id: created.id,
        userId,
        displayName: prof?.displayName || 'Estudiante',
        body: created.body,
        isSystem: false,
        createdAt: created.createdAt.toISOString(),
      },
    },
  });

  return created;
}

export async function inviteFriendToRoom(hostId: string, roomId: string, friendUserId: string) {
  const [room] = await db.select().from(qaRooms).where(eq(qaRooms.id, roomId)).limit(1);
  if (!room) throw new Error('Sala no encontrada.');
  const [sender] = await db.select({ displayName: profiles.displayName }).from(profiles).where(eq(profiles.id, hostId)).limit(1);
  await db.insert(notifications).values({
    userId: friendUserId,
    type: 'SYSTEM',
    title: 'Invitación a Quiz Arena',
    body: `${sender?.displayName || 'Un compañero'} te invita a la sala "${room.title}" (Código: ${room.code}).`,
    linkPath: `/quiz-arena?code=${room.code}`,
  });
  broadcastToUser(friendUserId, { type: 'notification:new', payload: { refresh: true } });
  return { invited: true };
}

// ==================== MATCH EXECUTION & CLOCK ENGINE ====================

export async function startMatch(hostId: string, roomId: string) {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(qaRooms).where(eq(qaRooms.id, roomId)).limit(1);
    if (!room) throw new Error('Sala no encontrada.');
    if (room.hostId !== hostId) throw new Error('Solo el anfitrión puede iniciar la partida.');
    if (room.status === 'ACTIVE' && room.currentMatchId) {
      return buildRoomSnapshot(roomId, hostId);
    }

    const questions = await db
      .select()
      .from(qaQuestions)
      .where(eq(qaQuestions.quizId, room.quizId))
      .orderBy(qaQuestions.position);
    if (questions.length === 0) throw new Error('El quiz no tiene preguntas.');

    const players = await db
      .select()
      .from(qaRoomPlayers)
      .where(and(eq(qaRoomPlayers.roomId, roomId), inArray(qaRoomPlayers.status, ['ACTIVE', 'DISCONNECTED'])));
    if (players.length < room.minPlayers) {
      throw new Error(`Se necesitan al menos ${room.minPlayers} jugador(es) para comenzar.`);
    }

    // Reset player match metrics cleanly
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      await db
        .update(qaRoomPlayers)
        .set({
          status: 'ACTIVE',
          score: 0,
          lives: 3,
          streak: 0,
          maxStreak: 0,
          correctCount: 0,
          answeredCount: 0,
          raceProgress: 0,
          shieldActive: false,
          doubleXpActive: false,
          powerupsUsedJson: {},
          ...(room.teamMode && p.teamKey === 'NONE'
            ? { teamKey: i % 2 === 0 ? 'TEAM_A' : 'TEAM_B' }
            : {}),
        })
        .where(eq(qaRoomPlayers.id, p.id));
    }

    const now = new Date();
    const countdownEnds = new Date(now.getTime() + 3000);
    const totalRounds = questions.length;
    const firstEvent = selectEventForRound({
      mode: room.mode,
      roundIndex: 0,
      totalRounds,
      autoEventsEnabled: room.autoEventsEnabled,
    });

    const [match] = await db
      .insert(qaMatches)
      .values({
        roomId: room.id,
        quizId: room.quizId,
        mode: room.mode,
        status: 'ACTIVE',
        phase: 'COUNTDOWN',
        roundIndex: 0,
        totalRounds,
        activeEventKey: firstEvent,
        phaseStartedAt: now,
        phaseEndsAt: countdownEnds,
        teamsScoreJson: { TEAM_A: 0, TEAM_B: 0 },
        stateJson: {
          questionIds: questions.map((q) => q.id),
          eliminatedInRound: [],
        },
      })
      .returning();

    await db.insert(qaMatchRounds).values({
      matchId: match.id,
      roundIndex: 0,
      questionId: questions[0].id,
      eventKey: firstEvent,
      effectiveMode: getEffectiveModeForRound(room.mode, 0),
      startedAt: now,
    });

    await db
      .update(qaRooms)
      .set({ status: 'ACTIVE', currentMatchId: match.id, updatedAt: now })
      .where(eq(qaRooms.id, room.id));

    await db
      .update(qaQuizzes)
      .set({ playCount: sql`${qaQuizzes.playCount} + 1` })
      .where(eq(qaQuizzes.id, room.quizId));

    await broadcastRoomUpdate(room.id);
    return buildRoomSnapshot(room.id, hostId);
  });
}

export async function submitMatchAnswer(
  userId: string,
  roomId: string,
  roundIndex: number,
  answerPayload: Record<string, unknown>,
  useSecondChance = false
) {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(qaRooms).where(eq(qaRooms.id, roomId)).limit(1);
    if (!room || !room.currentMatchId) throw new Error('No hay una partida activa.');

    const [match] = await db.select().from(qaMatches).where(eq(qaMatches.id, room.currentMatchId)).limit(1);
    if (!match || match.status !== 'ACTIVE' || match.phase !== 'QUESTION') {
      throw new Error('No se aceptan respuestas en esta fase.');
    }
    if (match.roundIndex !== roundIndex) {
      throw new Error('La ronda ya ha avanzado.');
    }

    const now = new Date();
    if (now.getTime() > new Date(match.phaseEndsAt).getTime() + 900) {
      throw new Error('Tiempo agotado para esta pregunta.');
    }

    const [player] = await db
      .select()
      .from(qaRoomPlayers)
      .where(and(eq(qaRoomPlayers.roomId, roomId), eq(qaRoomPlayers.userId, userId)))
      .limit(1);
    if (!player || player.status === 'ELIMINATED' || player.status === 'LEFT' || player.status === 'KICKED') {
      throw new Error('No puedes responder en esta ronda.');
    }

    const [existingAns] = await db
      .select()
      .from(qaPlayerAnswers)
      .where(
        and(
          eq(qaPlayerAnswers.matchId, match.id),
          eq(qaPlayerAnswers.roundIndex, roundIndex),
          eq(qaPlayerAnswers.userId, userId)
        )
      )
      .limit(1);

    const usedSecondChanceAvailable = Boolean((player.powerupsUsedJson as Record<string, number>)?.SECOND_CHANCE_ARMED);
    if (existingAns) {
      if (existingAns.isCorrect || !useSecondChance || !usedSecondChanceAvailable) {
        throw new Error('Ya enviaste tu respuesta para esta ronda.');
      }
    }

    const qIds = Array.isArray((match.stateJson as Record<string, unknown>)?.questionIds)
      ? ((match.stateJson as Record<string, unknown>).questionIds as string[])
      : [];
    const currentQId = qIds[roundIndex];
    const [question] = await db.select().from(qaQuestions).where(eq(qaQuestions.id, currentQId)).limit(1);
    if (!question) throw new Error('Pregunta no encontrada.');

    const isCorrect = validateQuestionAnswer(
      question.questionType,
      question.correctAnswerJson,
      answerPayload
    );

    const effectiveMode = getEffectiveModeForRound(match.mode, roundIndex);
    const activeEventRow = match.activeEventKey
      ? (await db.select().from(qaEvents).where(eq(qaEvents.key, match.activeEventKey)).limit(1))[0]
      : null;

    const eventMult = activeEventRow ? Number(activeEventRow.multiplier || 1) : 1;
    const effectiveTimeSec =
      match.activeEventKey === 'SPEED_ROUND' ? 10 : question.timeLimitSec || 20;
    const responseMs = Math.max(150, now.getTime() - new Date(match.phaseStartedAt).getTime());

    // If wrong AND player has SECOND_CHANCE powerup armed (unused), let them retry without final penalty yet!
    if (!isCorrect && usedSecondChanceAvailable && !existingAns) {
      const nextUsed = { ...(player.powerupsUsedJson || {}), SECOND_CHANCE_ARMED: 0 };
      await db
        .update(qaRoomPlayers)
        .set({ powerupsUsedJson: nextUsed })
        .where(eq(qaRoomPlayers.id, player.id));
      return {
        retryAllowed: true,
        isCorrect: false,
        message: 'Segunda Oportunidad activada: ¡inténtalo de nuevo antes de que termine el tiempo!',
        snapshot: await buildRoomSnapshot(roomId, userId),
      };
    }

    const scoreOut = calculateQuizScore({
      isCorrect,
      pointsBase: question.pointsBase,
      timeLimitSec: effectiveTimeSec,
      responseMs,
      currentStreak: player.streak,
      eventMultiplier: eventMult,
      eventKey: match.activeEventKey,
      shieldActive: player.shieldActive,
    });

    if (existingAns) {
      await db
        .update(qaPlayerAnswers)
        .set({
          answerJson: answerPayload,
          isCorrect,
          pointsAwarded: scoreOut.pointsAwarded,
          speedBonus: scoreOut.speedBonus,
          streakBonus: scoreOut.streakBonus,
          eventMultiplier: String(eventMult.toFixed(2)),
          responseMs,
          powerupUsed: 'SECOND_CHANCE',
        })
        .where(eq(qaPlayerAnswers.id, existingAns.id));
    } else {
      await db.insert(qaPlayerAnswers).values({
        matchId: match.id,
        roundIndex,
        questionId: question.id,
        userId,
        answerJson: answerPayload,
        isCorrect,
        pointsAwarded: scoreOut.pointsAwarded,
        speedBonus: scoreOut.speedBonus,
        streakBonus: scoreOut.streakBonus,
        eventMultiplier: String(eventMult.toFixed(2)),
        responseMs,
      });
    }

    let nextLives = player.lives;
    let nextStatus = player.status;
    if (!isCorrect && !scoreOut.usedShield && (effectiveMode === 'SURVIVAL_QUIZ')) {
      nextLives = Math.max(0, player.lives - 1);
      if (nextLives <= 0) {
        nextStatus = 'ELIMINATED';
      }
    }

    const progressStep = Math.max(10, Math.round(100 / Math.max(1, match.totalRounds)));
    const nextRaceProgress = isCorrect
      ? Math.min(100, player.raceProgress + progressStep + (scoreOut.speedBonus >= 280 ? 4 : 0))
      : player.raceProgress;

    await db
      .update(qaRoomPlayers)
      .set({
        score: player.score + scoreOut.pointsAwarded,
        streak: scoreOut.nextStreak,
        maxStreak: Math.max(player.maxStreak, scoreOut.nextStreak),
        correctCount: player.correctCount + (isCorrect ? 1 : 0),
        answeredCount: player.answeredCount + (existingAns ? 0 : 1),
        raceProgress: nextRaceProgress,
        lives: nextLives,
        status: nextStatus,
        shieldActive: scoreOut.usedShield ? false : player.shieldActive,
        lastSeenAt: now,
      })
      .where(eq(qaRoomPlayers.id, player.id));

    if (room.teamMode && isCorrect && (player.teamKey === 'TEAM_A' || player.teamKey === 'TEAM_B')) {
      const curTeams = match.teamsScoreJson || { TEAM_A: 0, TEAM_B: 0 };
      const updatedTeams = {
        ...curTeams,
        [player.teamKey]: (curTeams[player.teamKey] || 0) + scoreOut.pointsAwarded,
      };
      await db.update(qaMatches).set({ teamsScoreJson: updatedTeams }).where(eq(qaMatches.id, match.id));
    }

    // Check if all active non-eliminated players have submitted
    const activeNonElim = await db
      .select({ userId: qaRoomPlayers.userId })
      .from(qaRoomPlayers)
      .where(and(eq(qaRoomPlayers.roomId, roomId), eq(qaRoomPlayers.status, 'ACTIVE')));
    const roundAnswers = await db
      .select({ userId: qaPlayerAnswers.userId })
      .from(qaPlayerAnswers)
      .where(and(eq(qaPlayerAnswers.matchId, match.id), eq(qaPlayerAnswers.roundIndex, roundIndex)));
    const answeredSet = new Set(roundAnswers.map((a) => a.userId));

    if (activeNonElim.length > 0 && activeNonElim.every((p) => answeredSet.has(p.userId))) {
      await transitionQuestionToRevealInLock(room.id, match.id);
    } else {
      await broadcastRoomUpdate(room.id);
    }

    return {
      retryAllowed: false,
      isCorrect,
      pointsAwarded: scoreOut.pointsAwarded,
      speedBonus: scoreOut.speedBonus,
      streakBonus: scoreOut.streakBonus,
      usedShield: scoreOut.usedShield,
      snapshot: await buildRoomSnapshot(roomId, userId),
    };
  });
}

export async function activatePowerup(
  userId: string,
  roomId: string,
  powerupKey: QuizPowerupKey
) {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(qaRooms).where(eq(qaRooms.id, roomId)).limit(1);
    if (!room || !room.currentMatchId) throw new Error('No hay una partida activa.');
    if (!room.powerupsEnabled) throw new Error('Los power-ups están desactivados en esta sala.');

    const [match] = await db.select().from(qaMatches).where(eq(qaMatches.id, room.currentMatchId)).limit(1);
    if (!match || match.status !== 'ACTIVE' || match.phase !== 'QUESTION') {
      throw new Error('Solo puedes usar power-ups durante una pregunta activa.');
    }

    const [player] = await db
      .select()
      .from(qaRoomPlayers)
      .where(and(eq(qaRoomPlayers.roomId, roomId), eq(qaRoomPlayers.userId, userId)))
      .limit(1);
    if (!player || player.status !== 'ACTIVE') throw new Error('Jugador no activo.');

    const used = (player.powerupsUsedJson || {}) as Record<string, number>;
    const countUsed = Number(used[powerupKey] || 0);
    if (countUsed >= (POWERUP_LIMITS[powerupKey] ?? 1)) {
      throw new Error('Ya usaste este power-up en esta partida.');
    }

    const qIds = Array.isArray((match.stateJson as Record<string, unknown>)?.questionIds)
      ? ((match.stateJson as Record<string, unknown>).questionIds as string[])
      : [];
    const currentQId = qIds[match.roundIndex];
    const [question] = await db.select().from(qaQuestions).where(eq(qaQuestions.id, currentQId)).limit(1);
    if (!question) throw new Error('Pregunta no encontrada.');

    let effect: Record<string, unknown> = {};
    const patchPlayer: Record<string, unknown> = {
      powerupsUsedJson: {
        ...used,
        [powerupKey]: countUsed + 1,
        ...(powerupKey === 'SECOND_CHANCE' ? { SECOND_CHANCE_ARMED: 1 } : {}),
      },
      lastSeenAt: new Date(),
    };

    if (powerupKey === 'HINT') {
      effect = computeHintEffect(question.questionType, question.optionsJson, question.correctAnswerJson);
    } else if (powerupKey === 'SHIELD') {
      patchPlayer.shieldActive = true;
      effect = { shieldActive: true };
    } else if (powerupKey === 'DOUBLE_XP') {
      patchPlayer.doubleXpActive = true;
      effect = { doubleXpActive: true };
    } else if (powerupKey === 'SECOND_CHANCE') {
      effect = { secondChanceArmed: true };
    } else {
      throw new Error('Power-up no reconocido.');
    }

    await db.update(qaRoomPlayers).set(patchPlayer).where(eq(qaRoomPlayers.id, player.id));
    await db.insert(qaPowerupUsage).values({
      matchId: match.id,
      roundIndex: match.roundIndex,
      userId,
      powerupKey,
      effectJson: effect,
    });

    await broadcastRoomUpdate(room.id);
    return { powerupKey, effect };
  });
}

export async function triggerManualEvent(hostId: string, roomId: string, eventKey: QuizEventKey) {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(qaRooms).where(eq(qaRooms.id, roomId)).limit(1);
    if (!room || !room.currentMatchId) throw new Error('Sala sin partida activa.');
    if (room.hostId !== hostId) throw new Error('Solo el anfitrión puede activar eventos.');
    const [ev] = await db.select().from(qaEvents).where(eq(qaEvents.key, eventKey)).limit(1);
    if (!ev) throw new Error('Evento no válido.');

    await db
      .update(qaMatches)
      .set({ activeEventKey: ev.key })
      .where(eq(qaMatches.id, room.currentMatchId));

    await broadcastRoomUpdate(roomId);
    return { activated: ev.key };
  });
}

async function transitionQuestionToRevealInLock(roomId: string, matchId: string) {
  const [match] = await db.select().from(qaMatches).where(eq(qaMatches.id, matchId)).limit(1);
  if (!match || match.phase !== 'QUESTION') return;

  const now = new Date();
  const revealEnds = new Date(now.getTime() + 4500);

  // Team challenge bonus if all active members of a team answered right
  const [room] = await db.select().from(qaRooms).where(eq(qaRooms.id, roomId)).limit(1);
  if (room?.teamMode && match.activeEventKey === 'TEAM_CHALLENGE') {
    const players = await db
      .select()
      .from(qaRoomPlayers)
      .where(and(eq(qaRoomPlayers.roomId, roomId), eq(qaRoomPlayers.status, 'ACTIVE')));
    const answers = await db
      .select()
      .from(qaPlayerAnswers)
      .where(and(eq(qaPlayerAnswers.matchId, matchId), eq(qaPlayerAnswers.roundIndex, match.roundIndex)));
    const ansMap = new Map(answers.map((a) => [a.userId, a.isCorrect]));
    const curTeams = { ...(match.teamsScoreJson || { TEAM_A: 0, TEAM_B: 0 }) };
    for (const tk of ['TEAM_A', 'TEAM_B'] as const) {
      const members = players.filter((p) => p.teamKey === tk);
      if (members.length > 0 && members.every((m) => ansMap.get(m.userId) === true)) {
        curTeams[tk] += 500;
      }
    }
    await db.update(qaMatches).set({ teamsScoreJson: curTeams }).where(eq(qaMatches.id, matchId));
  }

  await db
    .update(qaMatchRounds)
    .set({ endedAt: now })
    .where(and(eq(qaMatchRounds.matchId, matchId), eq(qaMatchRounds.roundIndex, match.roundIndex)));

  await db
    .update(qaMatches)
    .set({
      phase: 'REVEAL',
      phaseStartedAt: now,
      phaseEndsAt: revealEnds,
    })
    .where(eq(qaMatches.id, matchId));

  await broadcastRoomUpdate(roomId);
}

async function advanceFromRevealInLock(roomId: string, matchId: string) {
  const [match] = await db.select().from(qaMatches).where(eq(qaMatches.id, matchId)).limit(1);
  if (!match || match.phase !== 'REVEAL') return;

  const [room] = await db.select().from(qaRooms).where(eq(qaRooms.id, roomId)).limit(1);
  if (!room) return;

  const players = await db.select().from(qaRoomPlayers).where(eq(qaRoomPlayers.roomId, roomId));
  const activeSurvivors = players.filter((p) => p.status === 'ACTIVE');
  const nextRound = match.roundIndex + 1;
  const shouldEndSurvival =
    match.mode === 'SURVIVAL_QUIZ' && players.filter((p) => ['ACTIVE', 'ELIMINATED'].includes(p.status)).length > 1 && activeSurvivors.length <= 1;

  if (nextRound >= match.totalRounds || shouldEndSurvival || activeSurvivors.length === 0) {
    await finalizeMatchInLock(room, match);
    return;
  }

  const qIds = Array.isArray((match.stateJson as Record<string, unknown>)?.questionIds)
    ? ((match.stateJson as Record<string, unknown>).questionIds as string[])
    : [];
  const nextQId = qIds[nextRound];
  const [nextQ] = await db.select().from(qaQuestions).where(eq(qaQuestions.id, nextQId)).limit(1);
  if (!nextQ) {
    await finalizeMatchInLock(room, match);
    return;
  }

  const nextEvent = selectEventForRound({
    mode: room.mode,
    roundIndex: nextRound,
    totalRounds: match.totalRounds,
    autoEventsEnabled: room.autoEventsEnabled,
  });

  const now = new Date();
  const limitSec = nextEvent === 'SPEED_ROUND' ? 10 : nextQ.timeLimitSec || 20;
  const phaseEndsAt = new Date(now.getTime() + limitSec * 1000);

  await db.insert(qaMatchRounds).values({
    matchId: match.id,
    roundIndex: nextRound,
    questionId: nextQ.id,
    eventKey: nextEvent,
    effectiveMode: getEffectiveModeForRound(room.mode, nextRound),
    startedAt: now,
  });

  await db
    .update(qaMatches)
    .set({
      phase: 'QUESTION',
      roundIndex: nextRound,
      activeEventKey: nextEvent,
      phaseStartedAt: now,
      phaseEndsAt,
    })
    .where(eq(qaMatches.id, match.id));

  await broadcastRoomUpdate(roomId);
}

async function finalizeMatchInLock(
  room: typeof qaRooms.$inferSelect,
  match: typeof qaMatches.$inferSelect
) {
  if (match.status === 'ENDED' || match.phase === 'PODIUM') return;
  const now = new Date();
  const players = await db
    .select()
    .from(qaRoomPlayers)
    .where(and(eq(qaRoomPlayers.roomId, room.id), inArray(qaRoomPlayers.status, ['ACTIVE', 'ELIMINATED', 'DISCONNECTED'])));

  const sorted = [...players].sort(
    (a, b) => b.score - a.score || b.correctCount - a.correctCount || b.maxStreak - a.maxStreak
  );

  const teamsScore = match.teamsScoreJson || { TEAM_A: 0, TEAM_B: 0 };
  const winningTeam =
    room.teamMode && teamsScore.TEAM_A !== teamsScore.TEAM_B
      ? teamsScore.TEAM_A > teamsScore.TEAM_B
        ? 'TEAM_A'
        : 'TEAM_B'
      : null;

  const podium: Array<Record<string, unknown>> = [];

  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    const placement = i + 1;
    const isWinner = room.teamMode
      ? winningTeam
        ? p.teamKey === winningTeam
        : placement === 1
      : placement === 1;

    const baseXp =
      placement === 1 ? 75 : placement === 2 ? 55 : placement === 3 ? 40 : 25;
    const accuracyBonus = Math.min(30, p.correctCount * 4);
    const totalXp = (baseXp + accuracyBonus) * (p.doubleXpActive ? 2 : 1);

    let xpAwarded = totalXp;
    let coinsAwarded = Math.max(5, Math.round(totalXp / 3));
    const seasonPointsAwarded = Math.round(xpAwarded * 1.25) + 40;

    try {
      const res = await awardXpAndEvaluate(p.userId, {
        amount: totalXp,
        sourceType: 'QUIZ_ARENA',
        sourceId: `qa-match:${match.id}:${p.userId}`,
        description: `Quiz Arena (${room.mode}) — Puesto #${placement}`,
      });
      if (res.xpAdded > 0) xpAwarded = res.xpAdded;
      if (res.coinsAdded > 0) coinsAwarded = res.coinsAdded;
    } catch {
      // ignore if offline
    }

    await recordMissionProgress(p.userId, 'PLAY_QUIZ_ARENA', 1).catch(() => undefined);
    if (isWinner || placement <= 2) {
      await recordMissionProgress(p.userId, 'WIN_QUIZ_ARENA', 1).catch(() => undefined);
    }
    if (p.maxStreak >= 5) {
      await recordMissionProgress(p.userId, 'QUIZ_ARENA_STREAK', 1).catch(() => undefined);
    }

    await db
      .insert(qaMatchHistory)
      .values({
        matchId: match.id,
        roomId: room.id,
        quizId: match.quizId,
        userId: p.userId,
        mode: match.mode,
        placement,
        totalPlayers: sorted.length,
        finalScore: p.score,
        correctCount: p.correctCount,
        totalQuestions: match.totalRounds,
        maxStreak: p.maxStreak,
        xpAwarded,
        coinsAwarded,
        seasonPointsAwarded,
        isWinner,
        teamKey: p.teamKey,
      })
      .onConflictDoNothing({ target: [qaMatchHistory.matchId, qaMatchHistory.userId] });

    podium.push({
      userId: p.userId,
      placement,
      score: p.score,
      correctCount: p.correctCount,
      maxStreak: p.maxStreak,
      teamKey: p.teamKey,
      xpAwarded,
      coinsAwarded,
      seasonPointsAwarded,
    });
  }

  await db
    .update(qaMatches)
    .set({
      status: 'ENDED',
      phase: 'PODIUM',
      phaseStartedAt: now,
      phaseEndsAt: new Date(now.getTime() + 60000),
      endedAt: now,
      stateJson: { ...(match.stateJson || {}), podium },
    })
    .where(eq(qaMatches.id, match.id));

  await db
    .update(qaRooms)
    .set({ status: 'LOBBY', updatedAt: now })
    .where(eq(qaRooms.id, room.id));

  await broadcastRoomUpdate(room.id);
}

export async function returnRoomToLobby(hostId: string, roomId: string) {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(qaRooms).where(eq(qaRooms.id, roomId)).limit(1);
    if (!room) throw new Error('Sala no encontrada.');
    if (room.hostId !== hostId) throw new Error('Solo el anfitrión puede volver al lobby.');

    await db
      .update(qaRooms)
      .set({ status: 'LOBBY', currentMatchId: null, updatedAt: new Date() })
      .where(eq(qaRooms.id, roomId));

    await db
      .update(qaRoomPlayers)
      .set({
        status: 'ACTIVE',
        isReady: false,
        score: 0,
        lives: 3,
        streak: 0,
        maxStreak: 0,
        correctCount: 0,
        answeredCount: 0,
        raceProgress: 0,
        shieldActive: false,
        doubleXpActive: false,
        powerupsUsedJson: {},
      })
      .where(and(eq(qaRoomPlayers.roomId, roomId), inArray(qaRoomPlayers.status, ['ACTIVE', 'ELIMINATED', 'DISCONNECTED'])));

    await broadcastRoomUpdate(roomId);
    return buildRoomSnapshot(roomId, hostId);
  });
}

// ==================== SNAPSHOTS & REALTIME SYNC ====================

export async function buildRoomSnapshot(roomId: string, viewerUserId: string): Promise<QuizArenaRoomSnapshot> {
  const [roomRow] = await db
    .select({
      room: qaRooms,
      quizTitle: qaQuizzes.title,
      quizSubject: qaQuizzes.subject,
    })
    .from(qaRooms)
    .innerJoin(qaQuizzes, eq(qaRooms.quizId, qaQuizzes.id))
    .where(eq(qaRooms.id, roomId))
    .limit(1);

  if (!roomRow) throw new Error('Sala no encontrada.');
  const room = roomRow.room;

  const [playerRows, chatRows] = await Promise.all([
    db
      .select({
        player: qaRoomPlayers,
        displayName: profiles.displayName,
        username: profiles.username,
        avatarUrl: profiles.avatarUrl,
        equippedFrameId: profiles.equippedFrameId,
        equippedBadgeId: profiles.equippedBadgeId,
        equippedTitle: profiles.equippedTitle,
      })
      .from(qaRoomPlayers)
      .innerJoin(profiles, eq(qaRoomPlayers.userId, profiles.id))
      .where(
        and(
          eq(qaRoomPlayers.roomId, roomId),
          inArray(qaRoomPlayers.status, ['ACTIVE', 'DISCONNECTED', 'ELIMINATED'])
        )
      )
      .orderBy(qaRoomPlayers.joinedAt),
    db
      .select({
        id: qaChatMessages.id,
        userId: qaChatMessages.userId,
        displayName: profiles.displayName,
        body: qaChatMessages.body,
        isSystem: qaChatMessages.isSystem,
        createdAt: qaChatMessages.createdAt,
      })
      .from(qaChatMessages)
      .innerJoin(profiles, eq(qaChatMessages.userId, profiles.id))
      .where(and(eq(qaChatMessages.roomId, roomId), eq(qaChatMessages.isDeleted, false)))
      .orderBy(desc(qaChatMessages.createdAt))
      .limit(40),
  ]);

  let matchData: QuizArenaRoomSnapshot['match'] = null;
  let myAnswer: QuizArenaRoomSnapshot['myAnswer'] = null;
  let answeredUserIds = new Set<string>();

  if (room.currentMatchId) {
    const [match] = await db.select().from(qaMatches).where(eq(qaMatches.id, room.currentMatchId)).limit(1);
    if (match) {
      const qIds = Array.isArray((match.stateJson as Record<string, unknown>)?.questionIds)
        ? ((match.stateJson as Record<string, unknown>).questionIds as string[])
        : [];
      const curQId = qIds[match.roundIndex];
      const [curQ] = curQId
        ? await db.select().from(qaQuestions).where(eq(qaQuestions.id, curQId)).limit(1)
        : [];

      const [roundAnswers, activeEv] = await Promise.all([
        db
          .select()
          .from(qaPlayerAnswers)
          .where(and(eq(qaPlayerAnswers.matchId, match.id), eq(qaPlayerAnswers.roundIndex, match.roundIndex))),
        match.activeEventKey
          ? db.select().from(qaEvents).where(eq(qaEvents.key, match.activeEventKey)).limit(1)
          : Promise.resolve([]),
      ]);

      answeredUserIds = new Set(roundAnswers.map((a) => a.userId));
      const mine = roundAnswers.find((a) => a.userId === viewerUserId);
      if (mine) {
        myAnswer = {
          roundIndex: mine.roundIndex,
          isCorrect: mine.isCorrect,
          pointsAwarded: mine.pointsAwarded,
          speedBonus: mine.speedBonus,
          streakBonus: mine.streakBonus,
          responseMs: mine.responseMs,
          answerJson: mine.answerJson,
        };
      }

      const revealAnswers = match.phase === 'REVEAL' || match.phase === 'PODIUM' || match.phase === 'ENDED';
      const evInfo: QuizArenaEventInfo | null = activeEv[0]
        ? {
            key: activeEv[0].key as QuizEventKey,
            name: activeEv[0].name,
            description: activeEv[0].description,
            effectType: activeEv[0].effectType,
            multiplier: Number(activeEv[0].multiplier || 1),
          }
        : null;

      const rawPodium = (match.stateJson as Record<string, unknown>)?.podium as
        | Array<Record<string, unknown>>
        | undefined;

      const pMap = new Map(playerRows.map((pr) => [pr.player.userId, pr]));

      matchData = {
        id: match.id,
        mode: match.mode as QuizArenaMode,
        effectiveMode: getEffectiveModeForRound(match.mode, match.roundIndex),
        phase: match.phase as QuizMatchPhase,
        roundIndex: match.roundIndex,
        totalRounds: match.totalRounds,
        activeEvent: evInfo,
        phaseStartedAt: match.phaseStartedAt.toISOString(),
        phaseEndsAt: match.phaseEndsAt.toISOString(),
        serverNow: new Date().toISOString(),
        teamsScore: match.teamsScoreJson || { TEAM_A: 0, TEAM_B: 0 },
        currentQuestion:
          curQ && match.phase !== 'COUNTDOWN' && match.phase !== 'PODIUM'
            ? sanitizeQuestionForClient(curQ, revealAnswers)
            : null,
        eliminatedHiddenCount: playerRows.filter((p) => p.player.status === 'ELIMINATED').length,
        roundSummary:
          match.phase === 'REVEAL'
            ? {
                correctCount: roundAnswers.filter((a) => a.isCorrect).length,
                answeredCount: roundAnswers.length,
                eliminatedUserIds: playerRows
                  .filter((p) => p.player.status === 'ELIMINATED')
                  .map((p) => p.player.userId),
                eventBanner: evInfo?.name || null,
              }
            : undefined,
        podium: rawPodium
          ? rawPodium.map((entry) => {
              const uid = String(entry.userId);
              const pr = pMap.get(uid);
              return {
                userId: uid,
                displayName: pr?.displayName || 'Estudiante',
                avatarId: pr?.player.avatarId || 'owl',
                avatarColor: pr?.player.avatarColor || '#2563EB',
                avatarUrl: pr?.avatarUrl || null,
                teamKey: String(entry.teamKey || 'NONE'),
                score: Number(entry.score || 0),
                correctCount: Number(entry.correctCount || 0),
                maxStreak: Number(entry.maxStreak || 0),
                placement: Number(entry.placement || 1),
                xpAwarded: Number(entry.xpAwarded || 0),
                coinsAwarded: Number(entry.coinsAwarded || 0),
                seasonPointsAwarded: Number(entry.seasonPointsAwarded || 0),
              };
            })
          : undefined,
      };
    }
  }

  const players: QuizArenaPlayerState[] = playerRows.map((r) => ({
    userId: r.player.userId,
    displayName: r.displayName || 'Estudiante',
    username: r.username,
    avatarUrl: r.avatarUrl,
    equippedFrameId: r.equippedFrameId,
    equippedBadgeId: r.equippedBadgeId,
    equippedTitle: r.equippedTitle,
    teamKey: (r.player.teamKey as 'NONE' | 'TEAM_A' | 'TEAM_B') || 'NONE',
    avatarId: r.player.avatarId,
    avatarColor: r.player.avatarColor,
    isReady: r.player.isReady,
    isHost: r.player.isHost,
    status: r.player.status as QuizArenaPlayerState['status'],
    score: r.player.score,
    lives: r.player.lives,
    streak: r.player.streak,
    maxStreak: r.player.maxStreak,
    correctCount: r.player.correctCount,
    answeredCount: r.player.answeredCount,
    raceProgress: r.player.raceProgress,
    shieldActive: r.player.shieldActive,
    doubleXpActive: r.player.doubleXpActive,
    powerupsUsed: r.player.powerupsUsedJson || {},
    hasAnsweredCurrent: answeredUserIds.has(r.player.userId),
  }));

  return {
    room: {
      id: room.id,
      code: room.code,
      title: room.title,
      hostId: room.hostId,
      quizId: room.quizId,
      quizTitle: roomRow.quizTitle,
      quizSubject: roomRow.quizSubject,
      mode: room.mode as QuizArenaMode,
      visibility: room.visibility as 'PUBLIC' | 'PRIVATE',
      status: room.status as QuizArenaRoomSnapshot['room']['status'],
      maxPlayers: room.maxPlayers,
      minPlayers: room.minPlayers,
      powerupsEnabled: room.powerupsEnabled,
      autoEventsEnabled: room.autoEventsEnabled,
      teamMode: room.teamMode,
      currentMatchId: room.currentMatchId,
    },
    players,
    match: matchData,
    myAnswer,
    chatMessages: chatRows.reverse().map((m) => ({
      id: m.id,
      userId: m.userId,
      displayName: m.displayName || 'Sistema',
      body: m.body,
      isSystem: m.isSystem,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

async function broadcastRoomUpdate(roomId: string) {
  broadcastToRoom(`quiz-arena:${roomId}`, {
    type: 'quiz_arena:updated',
    payload: { roomId, ts: Date.now() },
  });
}

// ==================== SERVER CLOCK TICKER ====================

let tickerHandle: ReturnType<typeof setInterval> | null = null;
let tickerBusy = false;

export function startQuizArenaClockTicker() {
  if (tickerHandle) return;
  tickerHandle = setInterval(async () => {
    if (tickerBusy || !isDatabaseConfigured()) return;
    tickerBusy = true;
    try {
      const now = new Date();
      const dueMatches = await db
        .select()
        .from(qaMatches)
        .where(and(eq(qaMatches.status, 'ACTIVE'), sql`${qaMatches.phaseEndsAt} <= ${now}`))
        .limit(20);

      for (const m of dueMatches) {
        await withRoomLock(m.roomId, async () => {
          const [fresh] = await db.select().from(qaMatches).where(eq(qaMatches.id, m.id)).limit(1);
          if (!fresh || fresh.status !== 'ACTIVE') return;
          if (new Date(fresh.phaseEndsAt).getTime() > Date.now()) return;

          if (fresh.phase === 'COUNTDOWN') {
            const qIds = Array.isArray((fresh.stateJson as Record<string, unknown>)?.questionIds)
              ? ((fresh.stateJson as Record<string, unknown>).questionIds as string[])
              : [];
            const [firstQ] = qIds[0]
              ? await db.select().from(qaQuestions).where(eq(qaQuestions.id, qIds[0])).limit(1)
              : [];
            const limitSec = fresh.activeEventKey === 'SPEED_ROUND' ? 10 : firstQ?.timeLimitSec || 20;
            const started = new Date();
            await db
              .update(qaMatches)
              .set({
                phase: 'QUESTION',
                phaseStartedAt: started,
                phaseEndsAt: new Date(started.getTime() + limitSec * 1000),
              })
              .where(eq(qaMatches.id, fresh.id));
            await broadcastRoomUpdate(fresh.roomId);
          } else if (fresh.phase === 'QUESTION') {
            await transitionQuestionToRevealInLock(fresh.roomId, fresh.id);
          } else if (fresh.phase === 'REVEAL') {
            await advanceFromRevealInLock(fresh.roomId, fresh.id);
          }
        });
      }
    } catch {
      // safe background ticker
    } finally {
      tickerBusy = false;
    }
  }, 850);
}

// ==================== STATS, LEADERBOARD, REPORTS ====================

export async function getQuizArenaPlayerStatsAndHistory(userId: string) {
  await ensureAdvancedCatalogsSeeded();

  const [history, activeMemberRow] = await Promise.all([
    db
      .select({
        item: qaMatchHistory,
        quizTitle: qaQuizzes.title,
        quizSubject: qaQuizzes.subject,
      })
      .from(qaMatchHistory)
      .innerJoin(qaQuizzes, eq(qaMatchHistory.quizId, qaQuizzes.id))
      .where(eq(qaMatchHistory.userId, userId))
      .orderBy(desc(qaMatchHistory.createdAt))
      .limit(20),
    db
      .select({ roomId: qaRoomPlayers.roomId, roomStatus: qaRooms.status })
      .from(qaRoomPlayers)
      .innerJoin(qaRooms, eq(qaRoomPlayers.roomId, qaRooms.id))
      .where(
        and(
          eq(qaRoomPlayers.userId, userId),
          inArray(qaRoomPlayers.status, ['ACTIVE', 'DISCONNECTED', 'ELIMINATED']),
          inArray(qaRooms.status, ['LOBBY', 'ACTIVE'])
        )
      )
      .orderBy(desc(qaRoomPlayers.lastSeenAt))
      .limit(1),
  ]);

  const matchesPlayed = history.length;
  const wins = history.filter((h) => h.item.isWinner).length;
  const totalScore = history.reduce((acc, h) => acc + h.item.finalScore, 0);
  const bestStreak = history.reduce((acc, h) => Math.max(acc, h.item.maxStreak), 0);

  return {
    stats: {
      matchesPlayed,
      wins,
      winRate: matchesPlayed > 0 ? Math.round((wins / matchesPlayed) * 100) : 0,
      totalScore,
      bestStreak,
    },
    history: history.map((h) => ({
      ...h.item,
      quizTitle: h.quizTitle,
      quizSubject: h.quizSubject,
    })),
    activeRoomId: activeMemberRow[0]?.roomId || null,
  };
}

export async function getQuizArenaLeaderboard() {
  const rows = await db
    .select({
      userId: qaMatchHistory.userId,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      equippedTitle: profiles.equippedTitle,
      totalScore: sql<number>`COALESCE(SUM(${qaMatchHistory.finalScore}), 0)`,
      matchesPlayed: sql<number>`COUNT(*)`,
      wins: sql<number>`SUM(CASE WHEN ${qaMatchHistory.isWinner} THEN 1 ELSE 0 END)`,
      bestStreak: sql<number>`MAX(${qaMatchHistory.maxStreak})`,
    })
    .from(qaMatchHistory)
    .innerJoin(profiles, eq(qaMatchHistory.userId, profiles.id))
    .groupBy(qaMatchHistory.userId, profiles.displayName, profiles.avatarUrl, profiles.equippedTitle)
    .orderBy(desc(sql`SUM(${qaMatchHistory.finalScore})`))
    .limit(25);

  return rows.map((r, idx) => ({
    rank: idx + 1,
    userId: r.userId,
    displayName: r.displayName || 'Estudiante',
    avatarUrl: r.avatarUrl,
    equippedTitle: r.equippedTitle,
    totalScore: Number(r.totalScore || 0),
    matchesPlayed: Number(r.matchesPlayed || 0),
    wins: Number(r.wins || 0),
    bestStreak: Number(r.bestStreak || 0),
  }));
}

export async function reportQuizContent(
  reporterId: string,
  targetType: 'QUIZ' | 'ROOM' | 'MESSAGE',
  targetId: string,
  reason: string,
  details = ''
) {
  const [created] = await db
    .insert(qaReports)
    .values({
      reporterId,
      targetType,
      targetId,
      reason: sanitizeText(reason, 120) || 'Contenido inapropiado',
      details: sanitizeText(details, 500),
    })
    .returning();
  return created;
}
