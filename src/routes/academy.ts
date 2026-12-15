import { Router } from 'express';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  academyCategories,
  academyFlashcards,
  academyLessonRevisions,
  academyLessons,
  academyModules,
  academyPracticeAttempts,
  academyPracticeQuestions,
  academyProgress,
  academySubjects,
  academyUserFavorites,
  academyUserFlashcardProgress,
  academyUserWrongAnswers,
  recruitmentReviewerPermissions,
} from '../db/schema.ts';
import { isAdminRole, requireAuth, type AuthRequest, type ProfileRecord } from '../middleware/auth.ts';
import { recordAdminAudit } from '../services/audit.ts';
import { awardXpAndEvaluate } from '../services/gamification.ts';
import {
  ensureStudentAcademySeed,
  isMigration0015Applied,
  STUDENT_SUBJECTS_SEED,
  STUDENT_TOPICS_SEED,
} from '../services/academy-student-seed.ts';

const router = Router();
router.use(requireAuth);

async function canEditAcademy(profile: ProfileRecord): Promise<boolean> {
  if (isAdminRole(profile.role)) return true;
  if (profile.role === 'MODERATOR') {
    const [perm] = await db
      .select()
      .from(recruitmentReviewerPermissions)
      .where(eq(recruitmentReviewerPermissions.userId, profile.id))
      .limit(1);
    return Boolean(perm?.canEditAcademy);
  }
  return false;
}

function sameIdSet(a: string[], b: string[]): boolean {
  const sa = Array.from(new Set(a)).sort();
  const sb = Array.from(new Set(b)).sort();
  if (sa.length !== sb.length) return false;
  return sa.every((val, i) => val === sb[i]);
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function buildSeedCatalogFallback() {
  const subjects = STUDENT_SUBJECTS_SEED.map((s) => ({
    id: `seed-subj-${s.slug}`,
    slug: s.slug,
    title: s.title,
    description: s.description,
    iconName: s.iconName,
    accentColor: s.accentColor,
    displayOrder: s.displayOrder,
    isPublished: true,
  }));

  const categories = STUDENT_SUBJECTS_SEED.flatMap((s) =>
    s.categories.map((c) => ({
      id: `seed-cat-${c.slug}`,
      subjectId: `seed-subj-${s.slug}`,
      subjectSlug: s.slug,
      slug: c.slug,
      title: c.title,
      description: c.description,
      displayOrder: c.displayOrder,
      isPublished: true,
    }))
  );

  const topics = STUDENT_TOPICS_SEED.map((t) => ({
    id: `seed-topic-${t.slug}`,
    slug: t.slug,
    moduleNumber: t.moduleNumber,
    subjectId: `seed-subj-${t.subjectSlug}`,
    subjectSlug: t.subjectSlug,
    categoryId: `seed-cat-${t.categorySlug}`,
    categorySlug: t.categorySlug,
    title: t.title,
    description: t.description,
    difficulty: t.difficulty,
    diagramType: t.diagramType,
    keyFacts: t.keyFacts,
    solvedExamples: t.solvedExamples,
    resources: t.resources,
    estimatedMinutes: t.estimatedMinutes,
    displayOrder: t.displayOrder,
    popularityCount: Math.max(12, 60 - t.displayOrder * 3),
    isPublished: true,
    isArchived: false,
    audienceScope: 'STUDENT' as const,
    lessons: t.lessons.map((l) => ({
      id: `seed-lesson-${l.slug}`,
      moduleId: `seed-topic-${t.slug}`,
      slug: l.slug,
      title: l.title,
      summary: l.summary,
      contentMarkdown: l.contentMarkdown,
      examples: l.examples,
      glossary: l.glossary,
      reviewQuestions: l.reviewQuestions,
      estimatedMinutes: l.estimatedMinutes,
      displayOrder: l.displayOrder,
      isPublished: true,
      needsReview: false,
      versionNumber: 1,
      progressStatus: 'NOT_STARTED',
      timeSpentSeconds: 0,
      completedAt: null,
    })),
    flashcards: t.flashcards.map((fc, idx) => ({
      id: `seed-fc-${fc.slug}`,
      moduleId: `seed-topic-${t.slug}`,
      slug: fc.slug,
      frontText: fc.frontText,
      backText: fc.backText,
      hint: fc.hint || '',
      categoryTag: fc.categoryTag,
      difficulty: fc.difficulty,
      displayOrder: idx + 1,
      isPublished: true,
      userStatus: 'NEW' as const,
      timesReviewed: 0,
    })),
    questions: t.questions.map((q, idx) => ({
      id: `seed-q-${q.slug}`,
      moduleId: `seed-topic-${t.slug}`,
      slug: q.slug,
      questionType: q.questionType,
      difficulty: q.difficulty,
      questionMode: q.questionMode,
      prompt: q.prompt,
      scenarioContext: q.scenarioContext || '',
      options: q.options,
      correctOptionIds: q.correctOptionIds,
      explanation: q.explanation,
      stepByStepSolution: q.stepByStepSolution || '',
      displayOrder: idx + 1,
      isActive: true,
    })),
  }));

  return { subjects, categories, topics };
}

// ==================== STUDENT ACADEMY EXPLORER ====================

router.get('/catalog', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const editor = await canEditAcademy(req.profile!);
    const q = String(req.query.q || '').trim().toLowerCase();
    const subjectSlug = String(req.query.subjectSlug || '').trim().toLowerCase();
    const categorySlug = String(req.query.categorySlug || '').trim().toLowerCase();
    const difficulty = String(req.query.difficulty || '').trim().toUpperCase();
    const favoritesOnly = req.query.favoritesOnly === 'true';
    const sort = String(req.query.sort || 'order').trim().toLowerCase();

    const applied = await isMigration0015Applied();

    if (!applied) {
      const seed = buildSeedCatalogFallback();
      const subjMap = new Map(seed.subjects.map((s) => [s.id, s]));
      const catMap = new Map(seed.categories.map((c) => [c.id, c]));

      const filteredTopics = seed.topics
        .filter((t) => {
          if (subjectSlug && t.subjectSlug !== subjectSlug) return false;
          if (categorySlug && t.categorySlug !== categorySlug) return false;
          if (difficulty && difficulty !== 'ALL' && t.difficulty !== difficulty) return false;
          if (favoritesOnly) return false;
          if (q) {
            const hay = [
              t.title,
              t.description,
              subjMap.get(t.subjectId)?.title || '',
              catMap.get(t.categoryId)?.title || '',
              ...t.lessons.map((l) => `${l.title} ${l.summary}`),
              ...t.keyFacts.map((kf) => `${kf.title} ${kf.detail}`),
            ]
              .join(' ')
              .toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .sort((a, b) =>
          sort === 'popular'
            ? b.popularityCount - a.popularityCount
            : a.displayOrder - b.displayOrder
        )
        .map((t) => ({
          id: t.id,
          slug: t.slug,
          title: t.title,
          description: t.description,
          subjectId: t.subjectId,
          subjectSlug: t.subjectSlug,
          subjectTitle: subjMap.get(t.subjectId)?.title || '',
          categoryId: t.categoryId,
          categorySlug: t.categorySlug,
          categoryTitle: catMap.get(t.categoryId)?.title || '',
          difficulty: t.difficulty,
          diagramType: t.diagramType,
          estimatedMinutes: t.estimatedMinutes,
          displayOrder: t.displayOrder,
          popularityCount: t.popularityCount,
          totalLessons: t.lessons.length,
          completedLessons: 0,
          flashcardsCount: t.flashcards.length,
          masteredFlashcards: 0,
          questionsCount: t.questions.length,
          bestTestPercent: null as number | null,
          isFavorite: false,
          pendingWrongAnswers: 0,
          progressPercent: 0,
        }));

      const enrichedSubjects = seed.subjects.map((s) => {
        const sTopics = seed.topics.filter((t) => t.subjectId === s.id);
        const sCats = seed.categories.filter((c) => c.subjectId === s.id);
        return {
          ...s,
          categories: sCats,
          topicsCount: sTopics.length,
          lessonsCount: sTopics.reduce((acc, t) => acc + t.lessons.length, 0),
          completedLessonsCount: 0,
          progressPercent: 0,
        };
      });

      return res.json({
        migration0015Applied: false,
        subjects: enrichedSubjects,
        categories: seed.categories,
        topics: filteredTopics,
        summary: {
          totalSubjects: seed.subjects.length,
          totalTopics: seed.topics.length,
          totalLessons: seed.topics.reduce((acc, t) => acc + t.lessons.length, 0),
          completedLessons: 0,
          overallPercent: 0,
          favoritesCount: 0,
          pendingWrongAnswersCount: 0,
          totalFlashcards: seed.topics.reduce((acc, t) => acc + t.flashcards.length, 0),
          masteredFlashcards: 0,
        },
        canEditAcademy: editor,
      });
    }

    await ensureStudentAcademySeed();

    const [
      subjectsRows,
      categoriesRows,
      modulesRows,
      lessonsRows,
      flashcardsRows,
      questionsRows,
      progressRows,
      fcProgressRows,
      favoritesRows,
      wrongRows,
      attemptsRows,
    ] = await Promise.all([
      db.select().from(academySubjects).orderBy(asc(academySubjects.displayOrder)),
      db.select().from(academyCategories).orderBy(asc(academyCategories.displayOrder)),
      db
        .select()
        .from(academyModules)
        .where(
          and(
            eq(academyModules.audienceScope, 'STUDENT'),
            eq(academyModules.isArchived, false),
            eq(academyModules.isPublished, true)
          )
        )
        .orderBy(asc(academyModules.displayOrder), asc(academyModules.moduleNumber)),
      db.select().from(academyLessons).where(eq(academyLessons.isPublished, true)).orderBy(asc(academyLessons.displayOrder)),
      db.select().from(academyFlashcards).where(eq(academyFlashcards.isPublished, true)),
      db.select().from(academyPracticeQuestions).where(eq(academyPracticeQuestions.isActive, true)),
      db.select().from(academyProgress).where(eq(academyProgress.userId, userId)),
      db.select().from(academyUserFlashcardProgress).where(eq(academyUserFlashcardProgress.userId, userId)),
      db.select().from(academyUserFavorites).where(eq(academyUserFavorites.userId, userId)),
      db
        .select()
        .from(academyUserWrongAnswers)
        .where(and(eq(academyUserWrongAnswers.userId, userId), isNull(academyUserWrongAnswers.resolvedAt))),
      db
        .select()
        .from(academyPracticeAttempts)
        .where(eq(academyPracticeAttempts.userId, userId))
        .orderBy(desc(academyPracticeAttempts.createdAt)),
    ]);

    const publishedSubjects = subjectsRows.filter((s) => s.isPublished);
    const publishedCategories = categoriesRows.filter((c) => c.isPublished);

    const subjMap = new Map(publishedSubjects.map((s) => [s.id, s]));
    const catMap = new Map(publishedCategories.map((c) => [c.id, c]));
    const favSet = new Set(favoritesRows.map((f) => f.moduleId));
    const completedLessonSet = new Set(
      progressRows.filter((p) => p.status === 'COMPLETED').map((p) => p.lessonId)
    );
    const knownFcSet = new Set(
      fcProgressRows.filter((p) => p.masteryStatus === 'KNOWN').map((p) => p.flashcardId)
    );

    const bestTestByMod = new Map<string, number>();
    for (const att of attemptsRows) {
      const prev = bestTestByMod.get(att.moduleId);
      if (prev === undefined || att.percentage > prev) {
        bestTestByMod.set(att.moduleId, att.percentage);
      }
    }

    const wrongCountByMod = new Map<string, number>();
    for (const w of wrongRows) {
      wrongCountByMod.set(w.moduleId, (wrongCountByMod.get(w.moduleId) || 0) + 1);
    }

    const allEnrichedTopics = modulesRows.map((m) => {
      const subj = m.subjectId ? subjMap.get(m.subjectId) : undefined;
      const cat = m.categoryId ? catMap.get(m.categoryId) : undefined;
      const modLessons = lessonsRows.filter((l) => l.moduleId === m.id);
      const completedCount = modLessons.filter((l) => completedLessonSet.has(l.id)).length;
      const modFlashcards = flashcardsRows.filter((f) => f.moduleId === m.id);
      const masteredFc = modFlashcards.filter((f) => knownFcSet.has(f.id)).length;
      const modQuestions = questionsRows.filter((pq) => pq.moduleId === m.id);

      return {
        id: m.id,
        slug: m.slug,
        title: m.title,
        description: m.description,
        subjectId: m.subjectId,
        subjectSlug: subj?.slug || '',
        subjectTitle: subj?.title || 'General',
        categoryId: m.categoryId,
        categorySlug: cat?.slug || '',
        categoryTitle: cat?.title || m.category,
        difficulty: (m.difficulty || 'BASIC') as 'BASIC' | 'INTERMEDIATE' | 'ADVANCED',
        diagramType: m.diagramType || 'none',
        estimatedMinutes: m.estimatedMinutes,
        displayOrder: m.displayOrder,
        popularityCount: m.popularityCount || 0,
        totalLessons: modLessons.length,
        completedLessons: completedCount,
        flashcardsCount: modFlashcards.length,
        masteredFlashcards: masteredFc,
        questionsCount: modQuestions.length,
        bestTestPercent: bestTestByMod.get(m.id) ?? null,
        isFavorite: favSet.has(m.id),
        pendingWrongAnswers: wrongCountByMod.get(m.id) || 0,
        progressPercent:
          modLessons.length > 0 ? Math.round((completedCount / modLessons.length) * 100) : 0,
        _searchText: [
          m.title,
          m.description,
          subj?.title || '',
          cat?.title || '',
          ...modLessons.map((l) => `${l.title} ${l.summary}`),
        ]
          .join(' ')
          .toLowerCase(),
      };
    });

    const filteredTopics = allEnrichedTopics
      .filter((t) => {
        if (subjectSlug && t.subjectSlug !== subjectSlug) return false;
        if (categorySlug && t.categorySlug !== categorySlug) return false;
        if (difficulty && difficulty !== 'ALL' && t.difficulty !== difficulty) return false;
        if (favoritesOnly && !t.isFavorite) return false;
        if (q && !t._searchText.includes(q)) return false;
        return true;
      })
      .sort((a, b) =>
        sort === 'popular'
          ? b.popularityCount - a.popularityCount
          : a.displayOrder - b.displayOrder
      )
      .map(({ _searchText: _ignored, ...rest }) => rest);

    const enrichedSubjects = publishedSubjects.map((s) => {
      const sCats = publishedCategories.filter((c) => c.subjectId === s.id);
      const sTopics = allEnrichedTopics.filter((t) => t.subjectId === s.id);
      const lessonsTotal = sTopics.reduce((acc, t) => acc + t.totalLessons, 0);
      const lessonsDone = sTopics.reduce((acc, t) => acc + t.completedLessons, 0);
      return {
        ...s,
        categories: sCats,
        topicsCount: sTopics.length,
        lessonsCount: lessonsTotal,
        completedLessonsCount: lessonsDone,
        progressPercent: lessonsTotal > 0 ? Math.round((lessonsDone / lessonsTotal) * 100) : 0,
      };
    });

    const totalLessonsOverall = allEnrichedTopics.reduce((acc, t) => acc + t.totalLessons, 0);
    const completedOverall = allEnrichedTopics.reduce((acc, t) => acc + t.completedLessons, 0);
    const totalFcOverall = allEnrichedTopics.reduce((acc, t) => acc + t.flashcardsCount, 0);
    const masteredFcOverall = allEnrichedTopics.reduce((acc, t) => acc + t.masteredFlashcards, 0);

    res.json({
      migration0015Applied: true,
      subjects: enrichedSubjects,
      categories: publishedCategories,
      topics: filteredTopics,
      summary: {
        totalSubjects: publishedSubjects.length,
        totalTopics: allEnrichedTopics.length,
        totalLessons: totalLessonsOverall,
        completedLessons: completedOverall,
        overallPercent:
          totalLessonsOverall > 0 ? Math.round((completedOverall / totalLessonsOverall) * 100) : 0,
        favoritesCount: favSet.size,
        pendingWrongAnswersCount: wrongRows.length,
        totalFlashcards: totalFcOverall,
        masteredFlashcards: masteredFcOverall,
      },
      canEditAcademy: editor,
    });
  } catch (error) {
    console.error('GET /academy/catalog error:', error);
    res.status(500).json({ error: 'No se pudo cargar el catálogo educativo de Academy.' });
  }
});

// ==================== TOPIC WORKSPACE DETAIL ====================

async function handleGetTopicDetail(req: AuthRequest, res: any) {
  try {
    const userId = req.profile!.id;
    const editor = await canEditAcademy(req.profile!);
    const slug = String(req.params.slug || '').trim();
    const applied = await isMigration0015Applied();

    if (!applied) {
      const seed = buildSeedCatalogFallback();
      const topic = seed.topics.find((t) => t.slug === slug);
      if (!topic) return res.status(404).json({ error: 'Tema no encontrado en Academy.' });
      const subj = seed.subjects.find((s) => s.id === topic.subjectId) || null;
      const cat = seed.categories.find((c) => c.id === topic.categoryId) || null;

      return res.json({
        migration0015Applied: false,
        topic: {
          ...topic,
          subject: subj,
          category: cat,
          isFavorite: false,
        },
        lessons: topic.lessons,
        flashcards: topic.flashcards,
        questions: topic.questions.map((q) => ({
          id: q.id,
          questionType: q.questionType,
          difficulty: q.difficulty,
          questionMode: q.questionMode,
          prompt: q.prompt,
          scenarioContext: q.scenarioContext,
          options: q.options,
          displayOrder: q.displayOrder,
        })),
        wrongQuestions: [],
        recentAttempts: [],
        canEditAcademy: editor,
      });
    }

    await ensureStudentAcademySeed();

    const [mod] = await db
      .select()
      .from(academyModules)
      .where(eq(academyModules.slug, slug))
      .limit(1);

    if (!mod || mod.audienceScope !== 'STUDENT' || ((!mod.isPublished || mod.isArchived) && !editor)) {
      return res.status(404).json({ error: 'Tema educativo no encontrado.' });
    }

    // Increment popularity metric asynchronously
    void db
      .update(academyModules)
      .set({ popularityCount: sql`${academyModules.popularityCount} + 1` })
      .where(eq(academyModules.id, mod.id));

    const [
      subjectRow,
      categoryRow,
      lessonsRows,
      progressRows,
      flashcardRows,
      fcProgRows,
      practiceRows,
      wrongRows,
      attemptsRows,
      favRows,
    ] = await Promise.all([
      mod.subjectId
        ? db.select().from(academySubjects).where(eq(academySubjects.id, mod.subjectId)).limit(1)
        : Promise.resolve([]),
      mod.categoryId
        ? db.select().from(academyCategories).where(eq(academyCategories.id, mod.categoryId)).limit(1)
        : Promise.resolve([]),
      db
        .select()
        .from(academyLessons)
        .where(eq(academyLessons.moduleId, mod.id))
        .orderBy(asc(academyLessons.displayOrder)),
      db
        .select()
        .from(academyProgress)
        .where(and(eq(academyProgress.userId, userId), eq(academyProgress.moduleId, mod.id))),
      db
        .select()
        .from(academyFlashcards)
        .where(and(eq(academyFlashcards.moduleId, mod.id), eq(academyFlashcards.isPublished, true)))
        .orderBy(asc(academyFlashcards.displayOrder)),
      db.select().from(academyUserFlashcardProgress).where(eq(academyUserFlashcardProgress.userId, userId)),
      db
        .select()
        .from(academyPracticeQuestions)
        .where(
          and(
            eq(academyPracticeQuestions.moduleId, mod.id),
            eq(academyPracticeQuestions.isActive, true)
          )
        )
        .orderBy(asc(academyPracticeQuestions.displayOrder)),
      db
        .select()
        .from(academyUserWrongAnswers)
        .where(
          and(
            eq(academyUserWrongAnswers.userId, userId),
            eq(academyUserWrongAnswers.moduleId, mod.id),
            isNull(academyUserWrongAnswers.resolvedAt)
          )
        ),
      db
        .select()
        .from(academyPracticeAttempts)
        .where(
          and(
            eq(academyPracticeAttempts.userId, userId),
            eq(academyPracticeAttempts.moduleId, mod.id)
          )
        )
        .orderBy(desc(academyPracticeAttempts.createdAt))
        .limit(10),
      db
        .select()
        .from(academyUserFavorites)
        .where(and(eq(academyUserFavorites.userId, userId), eq(academyUserFavorites.moduleId, mod.id)))
        .limit(1),
    ]);

    const progMap = new Map(progressRows.map((p) => [p.lessonId, p]));
    const fcProgMap = new Map(fcProgRows.map((p) => [p.flashcardId, p]));
    const wrongQSet = new Set(wrongRows.map((w) => w.questionId));

    const visibleLessons = lessonsRows
      .filter((l) => l.isPublished || editor)
      .map((l) => {
        const prog = progMap.get(l.id);
        return {
          ...l,
          progressStatus: prog?.status || 'NOT_STARTED',
          timeSpentSeconds: prog?.timeSpentSeconds || 0,
          completedAt: prog?.completedAt || null,
        };
      });

    const flashcardsWithProgress = flashcardRows.map((fc) => {
      const fp = fcProgMap.get(fc.id);
      return {
        ...fc,
        userStatus: fp?.masteryStatus || 'NEW',
        timesReviewed: fp ? fp.correctStreak + fp.wrongCount : 0,
        lastReviewedAt: fp?.lastReviewedAt || null,
      };
    });

    // Strictly hide correctOptionIds & explanation until submitted
    const sanitizedQuestions = practiceRows.map((pq) => ({
      id: pq.id,
      questionType: pq.questionType,
      difficulty: pq.difficulty,
      questionMode: pq.questionMode,
      prompt: pq.prompt,
      scenarioContext: pq.scenarioContext,
      options: pq.options,
      displayOrder: pq.displayOrder,
      hasWrongHistory: wrongQSet.has(pq.id),
    }));

    const wrongQuestions = sanitizedQuestions.filter((q) => wrongQSet.has(q.id));

    res.json({
      migration0015Applied: true,
      topic: {
        ...mod,
        subject: subjectRow[0] || null,
        category: categoryRow[0] || null,
        isFavorite: favRows.length > 0,
      },
      lessons: visibleLessons,
      flashcards: flashcardsWithProgress,
      questions: sanitizedQuestions,
      wrongQuestions,
      recentAttempts: attemptsRows,
      canEditAcademy: editor,
    });
  } catch (error) {
    console.error('GET /academy/topics/:slug error:', error);
    res.status(500).json({ error: 'No se pudo cargar el tema educativo.' });
  }
}

router.get('/topics/:slug', handleGetTopicDetail);
router.get('/modules/:slug', handleGetTopicDetail);

// ==================== GLOBAL WRONG-ANSWERS REVIEW LIST ====================

router.get('/wrong-answers', async (req: AuthRequest, res) => {
  try {
    const applied = await isMigration0015Applied();
    if (!applied) {
      return res.json({ items: [], migration0015Applied: false });
    }
    const userId = req.profile!.id;
    const wrongRows = await db
      .select()
      .from(academyUserWrongAnswers)
      .where(
        and(
          eq(academyUserWrongAnswers.userId, userId),
          isNull(academyUserWrongAnswers.resolvedAt)
        )
      )
      .orderBy(desc(academyUserWrongAnswers.lastWrongAt));

    if (wrongRows.length === 0) {
      return res.json({ items: [], migration0015Applied: true });
    }

    const qIds = Array.from(new Set(wrongRows.map((w) => w.questionId)));
    const mIds = Array.from(new Set(wrongRows.map((w) => w.moduleId)));

    const [questionsRows, modulesRows] = await Promise.all([
      db.select().from(academyPracticeQuestions).where(inArray(academyPracticeQuestions.id, qIds)),
      db.select().from(academyModules).where(inArray(academyModules.id, mIds)),
    ]);

    const qMap = new Map(questionsRows.map((q) => [q.id, q]));
    const mMap = new Map(modulesRows.map((m) => [m.id, m]));

    const items = wrongRows
      .map((w) => {
        const q = qMap.get(w.questionId);
        const m = mMap.get(w.moduleId);
        if (!q || !m || m.audienceScope !== 'STUDENT') return null;
        return {
          wrongAnswerId: w.id,
          questionId: q.id,
          moduleId: m.id,
          topicSlug: m.slug,
          topicTitle: m.title,
          wrongCount: w.wrongCount,
          lastWrongAt: w.lastWrongAt,
          question: {
            id: q.id,
            questionType: q.questionType,
            difficulty: q.difficulty,
            questionMode: q.questionMode,
            prompt: q.prompt,
            scenarioContext: q.scenarioContext,
            options: q.options,
          },
        };
      })
      .filter(Boolean);

    res.json({ items, migration0015Applied: true });
  } catch (error) {
    console.error('GET /academy/wrong-answers error:', error);
    res.status(500).json({ error: 'No se pudo cargar tu lista de repaso de errores.' });
  }
});

// ==================== STUDENT STUDY ACTIONS ====================

async function handleLessonProgress(req: AuthRequest, res: any) {
  try {
    const userId = req.profile!.id;
    const lessonId = String(req.params.id || req.body.lessonId || '').trim();
    const status = req.body.status === 'COMPLETED' ? 'COMPLETED' : 'STARTED';
    const addSeconds = Math.max(0, Math.min(3600, Math.floor(Number(req.body.addSeconds || 0))));

    if (!lessonId) {
      return res.status(400).json({ error: 'Falta la referencia de la lección.' });
    }

    if (lessonId.startsWith('seed-lesson-')) {
      return res.json({
        progress: { lessonId, status, timeSpentSeconds: addSeconds },
        persistedInDb: false,
      });
    }

    const [lesson] = await db
      .select()
      .from(academyLessons)
      .where(eq(academyLessons.id, lessonId))
      .limit(1);

    if (!lesson) {
      return res.status(404).json({ error: 'Lección no encontrada.' });
    }

    const [existing] = await db
      .select()
      .from(academyProgress)
      .where(and(eq(academyProgress.userId, userId), eq(academyProgress.lessonId, lessonId)))
      .limit(1);

    const now = new Date();
    let progressRecord;
    let firstCompletion = false;

    if (existing) {
      const wasCompleted = existing.status === 'COMPLETED';
      const nextStatus = wasCompleted || status === 'COMPLETED' ? 'COMPLETED' : 'STARTED';
      firstCompletion = !wasCompleted && nextStatus === 'COMPLETED';
      const [updated] = await db
        .update(academyProgress)
        .set({
          status: nextStatus,
          timeSpentSeconds: existing.timeSpentSeconds + addSeconds,
          lastAccessedAt: now,
          completedAt: nextStatus === 'COMPLETED' ? existing.completedAt || now : existing.completedAt,
          updatedAt: now,
        })
        .where(eq(academyProgress.id, existing.id))
        .returning();
      progressRecord = updated;
    } else {
      firstCompletion = status === 'COMPLETED';
      const [created] = await db
        .insert(academyProgress)
        .values({
          userId,
          moduleId: lesson.moduleId,
          lessonId,
          status,
          timeSpentSeconds: addSeconds,
          lastAccessedAt: now,
          completedAt: status === 'COMPLETED' ? now : null,
        })
        .returning();
      progressRecord = created;
    }

    let reward = null;
    if (firstCompletion) {
      reward = await awardXpAndEvaluate(userId, {
        amount: 15,
        sourceType: 'ACADEMY',
        sourceId: `lesson:${lessonId}`,
        description: `Lección completada en Academy: ${lesson.title}`,
      });
    }

    res.json({ progress: progressRecord, reward });
  } catch (error) {
    console.error('POST /academy/lessons progress error:', error);
    res.status(500).json({ error: 'No se pudo actualizar tu progreso de aprendizaje.' });
  }
}

router.post('/lessons/:id/progress', handleLessonProgress);
router.post('/progress', handleLessonProgress);

async function handlePracticeSubmit(req: AuthRequest, res: any) {
  try {
    const userId = req.profile!.id;
    const moduleId = String(req.params.id || req.params.moduleId || '').trim();
    const mode = String(req.body.mode || 'TEST').toUpperCase();
    const submittedAnswers = Array.isArray(req.body.answers) ? req.body.answers : [];
    const requestedQuestionIds = Array.isArray(req.body.questionIds)
      ? req.body.questionIds.map(String)
      : [];

    const applied = await isMigration0015Applied();

    if (!applied || moduleId.startsWith('seed-topic-')) {
      const seed = buildSeedCatalogFallback();
      const topic = seed.topics.find((t) => t.id === moduleId || t.slug === moduleId);
      if (!topic) return res.status(404).json({ error: 'Tema no encontrado.' });

      let targetQuestions = topic.questions;
      if (requestedQuestionIds.length > 0) {
        const set = new Set(requestedQuestionIds);
        targetQuestions = targetQuestions.filter((q) => set.has(q.id));
      } else if (mode === 'QUICK') {
        targetQuestions = targetQuestions.filter((q) => q.questionMode === 'QUICK' || q.questionMode === 'TEST').slice(0, 5);
      } else if (mode === 'PRACTICE') {
        const practiceOnly = targetQuestions.filter((q) => q.questionMode === 'PRACTICE');
        if (practiceOnly.length > 0) targetQuestions = practiceOnly;
      }

      if (targetQuestions.length === 0) {
        return res.status(400).json({ error: 'No hay preguntas disponibles para esta modalidad.' });
      }

      const ansMap = new Map<string, string[]>();
      for (const item of submittedAnswers) {
        if (item && item.questionId) {
          ansMap.set(
            String(item.questionId),
            Array.isArray(item.selectedIds) ? item.selectedIds.map(String) : []
          );
        }
      }

      let score = 0;
      const results = targetQuestions.map((q) => {
        const selectedIds = ansMap.get(q.id) || [];
        const isCorrect =
          q.correctOptionIds.length > 0 && sameIdSet(selectedIds, q.correctOptionIds);
        if (isCorrect) score += 1;
        return {
          questionId: q.id,
          prompt: q.prompt,
          selectedIds,
          correctOptionIds: q.correctOptionIds,
          isCorrect,
          explanation: q.explanation,
          stepByStepSolution: q.stepByStepSolution,
        };
      });

      const percentage = Math.round((score / targetQuestions.length) * 1000) / 10;
      return res.status(201).json({
        attempt: {
          id: `local-${Date.now()}`,
          moduleId: topic.id,
          score,
          maxScore: targetQuestions.length,
          percentage,
          createdAt: new Date().toISOString(),
        },
        results,
        persistedInDb: false,
      });
    }

    const [mod] = await db
      .select()
      .from(academyModules)
      .where(eq(academyModules.id, moduleId))
      .limit(1);
    if (!mod || mod.audienceScope !== 'STUDENT') {
      return res.status(404).json({ error: 'Tema educativo no encontrado.' });
    }

    let questions = await db
      .select()
      .from(academyPracticeQuestions)
      .where(
        and(
          eq(academyPracticeQuestions.moduleId, moduleId),
          eq(academyPracticeQuestions.isActive, true)
        )
      )
      .orderBy(asc(academyPracticeQuestions.displayOrder));

    if (requestedQuestionIds.length > 0) {
      const idSet = new Set(requestedQuestionIds);
      questions = questions.filter((q) => idSet.has(q.id));
    } else if (mode === 'QUICK') {
      const quick = questions.filter((q) => q.questionMode === 'QUICK');
      questions = (quick.length >= 3 ? quick : questions).slice(0, 5);
    } else if (mode === 'PRACTICE') {
      const practice = questions.filter((q) => q.questionMode === 'PRACTICE');
      if (practice.length > 0) questions = practice;
    } else if (mode === 'MISTAKE_REVIEW') {
      const wrongRows = await db
        .select()
        .from(academyUserWrongAnswers)
        .where(
          and(
            eq(academyUserWrongAnswers.userId, userId),
            eq(academyUserWrongAnswers.moduleId, moduleId),
            isNull(academyUserWrongAnswers.resolvedAt)
          )
        );
      const wrongSet = new Set(wrongRows.map((w) => w.questionId));
      questions = questions.filter((q) => wrongSet.has(q.id));
    }

    if (questions.length === 0) {
      return res.status(400).json({ error: 'No hay preguntas disponibles para esta sesión.' });
    }

    const ansMap = new Map<string, string[]>();
    for (const item of submittedAnswers) {
      if (item && item.questionId) {
        ansMap.set(
          String(item.questionId),
          Array.isArray(item.selectedIds) ? item.selectedIds.map(String) : []
        );
      }
    }

    let score = 0;
    const maxScore = questions.length;
    const now = new Date();
    const results: Array<{
      questionId: string;
      prompt: string;
      selectedIds: string[];
      correctOptionIds: string[];
      isCorrect: boolean;
      explanation: string;
      stepByStepSolution: string;
    }> = [];

    for (const q of questions) {
      const selectedIds = ansMap.get(q.id) || [];
      const isCorrect =
        q.correctOptionIds.length > 0 && sameIdSet(selectedIds, q.correctOptionIds);
      if (isCorrect) score += 1;

      results.push({
        questionId: q.id,
        prompt: q.prompt,
        selectedIds,
        correctOptionIds: q.correctOptionIds,
        isCorrect,
        explanation: q.explanation,
        stepByStepSolution: q.stepByStepSolution || '',
      });

      // Sync wrong-answers review queue
      const [existingWrong] = await db
        .select()
        .from(academyUserWrongAnswers)
        .where(
          and(
            eq(academyUserWrongAnswers.userId, userId),
            eq(academyUserWrongAnswers.questionId, q.id)
          )
        )
        .limit(1);

      if (!isCorrect) {
        if (existingWrong) {
          await db
            .update(academyUserWrongAnswers)
            .set({
              wrongCount: existingWrong.wrongCount + 1,
              lastSelectedIds: selectedIds,
              resolvedAt: null,
              lastWrongAt: now,
              updatedAt: now,
            })
            .where(eq(academyUserWrongAnswers.id, existingWrong.id));
        } else {
          await db.insert(academyUserWrongAnswers).values({
            userId,
            moduleId,
            questionId: q.id,
            wrongCount: 1,
            lastSelectedIds: selectedIds,
            resolvedAt: null,
            lastWrongAt: now,
          });
        }
      } else if (existingWrong && !existingWrong.resolvedAt) {
        await db
          .update(academyUserWrongAnswers)
          .set({ resolvedAt: now, updatedAt: now })
          .where(eq(academyUserWrongAnswers.id, existingWrong.id));
      }
    }

    const percentage = maxScore > 0 ? Math.round((score / maxScore) * 1000) / 10 : 0;

    const [attempt] = await db
      .insert(academyPracticeAttempts)
      .values({
        userId,
        moduleId,
        score,
        maxScore,
        percentage,
        answersSummary: results.map((r) => ({
          questionId: r.questionId,
          isCorrect: r.isCorrect,
          selectedIds: r.selectedIds,
        })),
      })
      .returning();

    let reward = null;
    if (percentage >= 70 && (mode === 'TEST' || mode === 'QUICK')) {
      reward = await awardXpAndEvaluate(userId, {
        amount: 25,
        sourceType: 'ACADEMY',
        sourceId: `topic-test:${moduleId}`,
        description: `Tema dominado en Academy: ${mod.title}`,
      });
    }

    res.status(201).json({
      attempt,
      results,
      reward,
    });
  } catch (error) {
    console.error('POST /academy/practice-submit error:', error);
    res.status(500).json({ error: 'No se pudo corregir el cuestionario.' });
  }
}

router.post('/topics/:id/practice-submit', handlePracticeSubmit);
router.post('/modules/:moduleId/practice-submit', handlePracticeSubmit);

router.post('/flashcards/:id/review', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const flashcardId = String(req.params.id || '').trim();
    const status = req.body.status === 'KNOWN' ? 'KNOWN' : 'LEARNING';

    const applied = await isMigration0015Applied();
    if (!applied || flashcardId.startsWith('seed-fc-')) {
      return res.json({
        progress: { flashcardId, status, timesReviewed: 1 },
        persistedInDb: false,
      });
    }

    const [fc] = await db
      .select()
      .from(academyFlashcards)
      .where(eq(academyFlashcards.id, flashcardId))
      .limit(1);
    if (!fc) return res.status(404).json({ error: 'Flashcard no encontrada.' });

    const [existing] = await db
      .select()
      .from(academyUserFlashcardProgress)
      .where(
        and(
          eq(academyUserFlashcardProgress.userId, userId),
          eq(academyUserFlashcardProgress.flashcardId, flashcardId)
        )
      )
      .limit(1);

    const now = new Date();

    if (existing) {
      const [updated] = await db
        .update(academyUserFlashcardProgress)
        .set({
          masteryStatus: status,
          correctStreak: status === 'KNOWN' ? existing.correctStreak + 1 : 0,
          wrongCount: status === 'KNOWN' ? existing.wrongCount : existing.wrongCount + 1,
          lastReviewedAt: now,
          updatedAt: now,
        })
        .where(eq(academyUserFlashcardProgress.id, existing.id))
        .returning();
      return res.json({
        progress: {
          ...updated,
          status: updated.masteryStatus,
          timesReviewed: updated.correctStreak + updated.wrongCount,
        },
      });
    }

    const [created] = await db
      .insert(academyUserFlashcardProgress)
      .values({
        userId,
        flashcardId,
        moduleId: fc.moduleId,
        masteryStatus: status,
        correctStreak: status === 'KNOWN' ? 1 : 0,
        wrongCount: status === 'KNOWN' ? 0 : 1,
        lastReviewedAt: now,
      })
      .returning();

    res.status(201).json({
      progress: {
        ...created,
        status: created.masteryStatus,
        timesReviewed: created.correctStreak + created.wrongCount,
      },
    });
  } catch (error) {
    console.error('POST /academy/flashcards/:id/review error:', error);
    res.status(500).json({ error: 'No se pudo registrar el repaso de la tarjeta.' });
  }
});

router.post('/favorites/:moduleId', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const moduleId = String(req.params.moduleId || '').trim();
    const applied = await isMigration0015Applied();

    if (!applied || moduleId.startsWith('seed-topic-')) {
      return res.json({ isFavorite: Boolean(req.body.favorite ?? true), persistedInDb: false });
    }

    const [existing] = await db
      .select()
      .from(academyUserFavorites)
      .where(
        and(eq(academyUserFavorites.userId, userId), eq(academyUserFavorites.moduleId, moduleId))
      )
      .limit(1);

    if (existing) {
      await db.delete(academyUserFavorites).where(eq(academyUserFavorites.id, existing.id));
      return res.json({ isFavorite: false });
    }

    await db.insert(academyUserFavorites).values({ userId, moduleId });
    res.status(201).json({ isFavorite: true });
  } catch (error) {
    console.error('POST /academy/favorites/:moduleId error:', error);
    res.status(500).json({ error: 'No se pudo actualizar favoritos.' });
  }
});

// ==================== ADMIN CMS ENDPOINTS (STUDENT ACADEMY) ====================

const MIGRATION_REQUIRED_ERROR =
  'Aplica primero la migración manual supabase/manual_migrations/202601010015_academy_student_hub_and_recruitment_training.sql en Supabase para guardar cambios del nuevo catálogo educativo.';

router.get('/admin/catalog', async (req: AuthRequest, res) => {
  try {
    if (!(await canEditAcademy(req.profile!))) {
      return res.status(403).json({ error: 'No tienes permiso para gestionar MyStudent Academy.' });
    }

    const applied = await isMigration0015Applied();
    if (!applied) {
      const seed = buildSeedCatalogFallback();
      return res.json({
        migration0015Applied: false,
        subjects: seed.subjects,
        categories: seed.categories,
        topics: seed.topics.map(({ lessons: _l, flashcards: _f, questions: _q, ...t }) => t),
        lessons: seed.topics.flatMap((t) =>
          t.lessons.map((l) => ({ ...l, topicTitle: t.title }))
        ),
        flashcards: seed.topics.flatMap((t) =>
          t.flashcards.map((f) => ({ ...f, topicTitle: t.title }))
        ),
        practiceQuestions: seed.topics.flatMap((t) =>
          t.questions.map((q) => ({ ...q, topicTitle: t.title }))
        ),
        needsReviewCount: 0,
      });
    }

    await ensureStudentAcademySeed();

    const [subjectsRows, categoriesRows, modulesRows, lessonsRows, flashcardsRows, questionsRows] =
      await Promise.all([
        db.select().from(academySubjects).orderBy(asc(academySubjects.displayOrder)),
        db.select().from(academyCategories).orderBy(asc(academyCategories.displayOrder)),
        db
          .select()
          .from(academyModules)
          .where(eq(academyModules.audienceScope, 'STUDENT'))
          .orderBy(asc(academyModules.displayOrder), asc(academyModules.moduleNumber)),
        db.select().from(academyLessons).orderBy(asc(academyLessons.displayOrder)),
        db.select().from(academyFlashcards).orderBy(asc(academyFlashcards.displayOrder)),
        db.select().from(academyPracticeQuestions).orderBy(asc(academyPracticeQuestions.displayOrder)),
      ]);

    const studentModuleIds = new Set(modulesRows.map((m) => m.id));
    const modTitleMap = new Map(modulesRows.map((m) => [m.id, m.title]));

    const studentLessons = lessonsRows
      .filter((l) => studentModuleIds.has(l.moduleId))
      .map((l) => ({ ...l, topicTitle: modTitleMap.get(l.moduleId) || 'Tema' }));
    const studentFlashcards = flashcardsRows
      .filter((f) => studentModuleIds.has(f.moduleId))
      .map((f) => ({ ...f, topicTitle: modTitleMap.get(f.moduleId) || 'Tema' }));
    const studentQuestions = questionsRows
      .filter((q) => studentModuleIds.has(q.moduleId))
      .map((q) => ({ ...q, topicTitle: modTitleMap.get(q.moduleId) || 'Tema' }));

    res.json({
      migration0015Applied: true,
      subjects: subjectsRows,
      categories: categoriesRows,
      topics: modulesRows,
      lessons: studentLessons,
      flashcards: studentFlashcards,
      practiceQuestions: studentQuestions,
      needsReviewCount: studentLessons.filter((l) => l.needsReview).length,
    });
  } catch (error) {
    console.error('GET /academy/admin/catalog error:', error);
    res.status(500).json({ error: 'No se pudo cargar el CMS educativo.' });
  }
});

// Compatibility endpoints used previously so zero 404s remain
router.get('/admin/modules', async (req: AuthRequest, res) => {
  try {
    if (!(await canEditAcademy(req.profile!))) {
      return res.status(403).json({ error: 'Sin permiso para consultar temas de Academy.' });
    }
    const applied = await isMigration0015Applied();
    if (!applied) {
      const seed = buildSeedCatalogFallback();
      return res.json({
        modules: seed.topics,
        lessons: seed.topics.flatMap((t) => t.lessons),
      });
    }
    await ensureStudentAcademySeed();
    const [modulesRows, lessonsRows] = await Promise.all([
      db
        .select()
        .from(academyModules)
        .where(eq(academyModules.audienceScope, 'STUDENT'))
        .orderBy(asc(academyModules.displayOrder)),
      db.select().from(academyLessons).orderBy(asc(academyLessons.displayOrder)),
    ]);
    const modIds = new Set(modulesRows.map((m) => m.id));
    res.json({
      modules: modulesRows,
      lessons: lessonsRows.filter((l) => modIds.has(l.moduleId)),
    });
  } catch (error) {
    console.error('GET /academy/admin/modules error:', error);
    res.status(500).json({ error: 'No se pudo cargar el listado de temas.' });
  }
});

router.get('/admin/practice-questions', async (req: AuthRequest, res) => {
  try {
    if (!(await canEditAcademy(req.profile!))) {
      return res.status(403).json({ error: 'Sin permiso para consultar preguntas.' });
    }
    const applied = await isMigration0015Applied();
    if (!applied) {
      const seed = buildSeedCatalogFallback();
      return res.json({
        questions: seed.topics.flatMap((t) =>
          t.questions.map((q) => ({ ...q, moduleTitle: t.title }))
        ),
      });
    }
    const rawModule = String(req.query.moduleId || '').trim();
    const rawModuleId = rawModule && rawModule !== 'ALL' && rawModule !== 'undefined' ? rawModule : 'ALL';
    const [modulesRows, qRows] = await Promise.all([
      db.select().from(academyModules).where(eq(academyModules.audienceScope, 'STUDENT')),
      rawModuleId !== 'ALL'
        ? db
            .select()
            .from(academyPracticeQuestions)
            .where(eq(academyPracticeQuestions.moduleId, rawModuleId))
            .orderBy(asc(academyPracticeQuestions.displayOrder))
        : db.select().from(academyPracticeQuestions).orderBy(asc(academyPracticeQuestions.displayOrder)),
    ]);
    const modMap = new Map(modulesRows.map((m) => [m.id, m.title]));
    res.json({
      questions: qRows
        .filter((q) => modMap.has(q.moduleId))
        .map((q) => ({ ...q, moduleTitle: modMap.get(q.moduleId) || 'Tema' })),
    });
  } catch (error) {
    console.error('GET /academy/admin/practice-questions error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las preguntas.' });
  }
});

// Subjects CRUD
router.post('/admin/subjects', async (req: AuthRequest, res) => {
  try {
    if (!(await canEditAcademy(req.profile!))) {
      return res.status(403).json({ error: 'Sin permiso.' });
    }
    if (!(await isMigration0015Applied())) {
      return res.status(409).json({ error: MIGRATION_REQUIRED_ERROR });
    }
    const title = String(req.body.title || '').trim();
    const slug = slugify(String(req.body.slug || title));
    if (!title || !slug) return res.status(400).json({ error: 'Título obligatorio.' });

    const [created] = await db
      .insert(academySubjects)
      .values({
        slug,
        title,
        description: String(req.body.description || '').trim(),
        iconName: String(req.body.iconName || 'BookOpen').trim(),
        accentColor: String(req.body.accentColor || '#2563EB').trim(),
        displayOrder: Number(req.body.displayOrder || 10),
        isPublished: req.body.isPublished !== false,
      })
      .returning();

    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'ACADEMY_SUBJECT_CREATED',
      targetType: 'ACADEMY_SUBJECT',
      targetId: created.id,
      metadata: { title, slug },
      req,
    });
    res.status(201).json({ subject: created });
  } catch (error) {
    console.error('POST /academy/admin/subjects error:', error);
    res.status(500).json({ error: 'No se pudo crear la asignatura.' });
  }
});

router.patch('/admin/subjects/:id', async (req: AuthRequest, res) => {
  try {
    if (!(await canEditAcademy(req.profile!))) return res.status(403).json({ error: 'Sin permiso.' });
    if (!(await isMigration0015Applied())) return res.status(409).json({ error: MIGRATION_REQUIRED_ERROR });
    const [existing] = await db.select().from(academySubjects).where(eq(academySubjects.id, req.params.id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Asignatura no encontrada.' });

    const [updated] = await db
      .update(academySubjects)
      .set({
        title: req.body.title !== undefined ? String(req.body.title).trim() : existing.title,
        description:
          req.body.description !== undefined ? String(req.body.description).trim() : existing.description,
        accentColor:
          req.body.accentColor !== undefined ? String(req.body.accentColor).trim() : existing.accentColor,
        displayOrder:
          req.body.displayOrder !== undefined ? Number(req.body.displayOrder) : existing.displayOrder,
        isPublished:
          req.body.isPublished !== undefined ? Boolean(req.body.isPublished) : existing.isPublished,
        updatedAt: new Date(),
      })
      .where(eq(academySubjects.id, existing.id))
      .returning();
    res.json({ subject: updated });
  } catch (error) {
    console.error('PATCH /academy/admin/subjects/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la asignatura.' });
  }
});

// Categories CRUD
router.post('/admin/categories', async (req: AuthRequest, res) => {
  try {
    if (!(await canEditAcademy(req.profile!))) return res.status(403).json({ error: 'Sin permiso.' });
    if (!(await isMigration0015Applied())) return res.status(409).json({ error: MIGRATION_REQUIRED_ERROR });

    const subjectId = String(req.body.subjectId || '').trim();
    const title = String(req.body.title || '').trim();
    const slug = slugify(String(req.body.slug || title));
    if (!subjectId || !title || !slug) {
      return res.status(400).json({ error: 'Asignatura y título de categoría son obligatorios.' });
    }

    const [created] = await db
      .insert(academyCategories)
      .values({
        subjectId,
        slug,
        title,
        description: String(req.body.description || '').trim(),
        displayOrder: Number(req.body.displayOrder || 10),
        isPublished: req.body.isPublished !== false,
      })
      .returning();

    res.status(201).json({ category: created });
  } catch (error) {
    console.error('POST /academy/admin/categories error:', error);
    res.status(500).json({ error: 'No se pudo crear la categoría.' });
  }
});

// Topics (Student Academy Modules) CRUD
router.post('/admin/topics', async (req: AuthRequest, res) => {
  try {
    if (!(await canEditAcademy(req.profile!))) return res.status(403).json({ error: 'Sin permiso.' });
    if (!(await isMigration0015Applied())) return res.status(409).json({ error: MIGRATION_REQUIRED_ERROR });

    const title = String(req.body.title || '').trim();
    const slug = slugify(String(req.body.slug || `${title}-${Date.now()}`));
    const subjectId = req.body.subjectId ? String(req.body.subjectId) : null;
    const categoryId = req.body.categoryId ? String(req.body.categoryId) : null;
    if (!title || !slug) return res.status(400).json({ error: 'Título obligatorio.' });

    const difficulty = ['BASIC', 'INTERMEDIATE', 'ADVANCED'].includes(String(req.body.difficulty))
      ? String(req.body.difficulty)
      : 'BASIC';

    const [created] = await db
      .insert(academyModules)
      .values({
        slug,
        moduleNumber: Number(req.body.moduleNumber || 20),
        title,
        description: String(req.body.description || '').trim(),
        category: String(req.body.categorySlug || 'GENERAL').toUpperCase(),
        targetAudience: 'ALL',
        audienceScope: 'STUDENT',
        subjectId,
        categoryId,
        difficulty,
        diagramType: String(req.body.diagramType || 'none'),
        keyFacts: Array.isArray(req.body.keyFacts) ? req.body.keyFacts : [],
        solvedExamples: Array.isArray(req.body.solvedExamples) ? req.body.solvedExamples : [],
        resources: Array.isArray(req.body.resources) ? req.body.resources : [],
        estimatedMinutes: Math.max(5, Number(req.body.estimatedMinutes || 20)),
        displayOrder: Number(req.body.displayOrder || 20),
        isPublished: req.body.isPublished !== false,
        isArchived: false,
        createdBy: req.profile!.id,
        updatedBy: req.profile!.id,
      })
      .returning();

    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'ACADEMY_TOPIC_CREATED',
      targetType: 'ACADEMY_MODULE',
      targetId: created.id,
      metadata: { title, slug, difficulty },
      req,
    });
    res.status(201).json({ topic: created });
  } catch (error) {
    console.error('POST /academy/admin/topics error:', error);
    res.status(500).json({ error: 'No se pudo crear el tema.' });
  }
});

router.patch('/admin/topics/:id', async (req: AuthRequest, res) => {
  try {
    if (!(await canEditAcademy(req.profile!))) return res.status(403).json({ error: 'Sin permiso.' });
    if (!(await isMigration0015Applied())) return res.status(409).json({ error: MIGRATION_REQUIRED_ERROR });

    const [existing] = await db
      .select()
      .from(academyModules)
      .where(eq(academyModules.id, req.params.id))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Tema no encontrado.' });

    const [updated] = await db
      .update(academyModules)
      .set({
        title: req.body.title !== undefined ? String(req.body.title).trim() : existing.title,
        description:
          req.body.description !== undefined ? String(req.body.description).trim() : existing.description,
        subjectId: req.body.subjectId !== undefined ? req.body.subjectId || null : existing.subjectId,
        categoryId: req.body.categoryId !== undefined ? req.body.categoryId || null : existing.categoryId,
        difficulty: ['BASIC', 'INTERMEDIATE', 'ADVANCED'].includes(String(req.body.difficulty))
          ? String(req.body.difficulty)
          : existing.difficulty,
        diagramType:
          req.body.diagramType !== undefined ? String(req.body.diagramType) : existing.diagramType,
        keyFacts: Array.isArray(req.body.keyFacts) ? req.body.keyFacts : existing.keyFacts,
        solvedExamples: Array.isArray(req.body.solvedExamples)
          ? req.body.solvedExamples
          : existing.solvedExamples,
        estimatedMinutes:
          req.body.estimatedMinutes !== undefined
            ? Math.max(5, Number(req.body.estimatedMinutes))
            : existing.estimatedMinutes,
        isPublished:
          req.body.isPublished !== undefined ? Boolean(req.body.isPublished) : existing.isPublished,
        isArchived:
          req.body.isArchived !== undefined ? Boolean(req.body.isArchived) : existing.isArchived,
        syncStatus:
          req.body.syncStatus === 'NEEDS_REVIEW' || req.body.syncStatus === 'UP_TO_DATE'
            ? req.body.syncStatus
            : existing.syncStatus,
        updatedBy: req.profile!.id,
        updatedAt: new Date(),
      })
      .where(eq(academyModules.id, existing.id))
      .returning();

    res.json({ topic: updated });
  } catch (error) {
    console.error('PATCH /academy/admin/topics/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el tema.' });
  }
});

// Lessons CRUD + Revisions
router.post('/admin/lessons', async (req: AuthRequest, res) => {
  try {
    if (!(await canEditAcademy(req.profile!))) return res.status(403).json({ error: 'Sin permiso.' });
    if (!(await isMigration0015Applied())) return res.status(409).json({ error: MIGRATION_REQUIRED_ERROR });

    const moduleId = String(req.body.moduleId || '').trim();
    const title = String(req.body.title || '').trim();
    const slug = slugify(String(req.body.slug || `${title}-${Date.now()}`));
    if (!moduleId || !title) {
      return res.status(400).json({ error: 'Tema y título de lección son obligatorios.' });
    }

    const [created] = await db
      .insert(academyLessons)
      .values({
        moduleId,
        slug,
        title,
        summary: String(req.body.summary || '').trim(),
        contentMarkdown: String(req.body.contentMarkdown || '').trim(),
        examples: Array.isArray(req.body.examples) ? req.body.examples : [],
        diagramSpec: {},
        glossary: Array.isArray(req.body.glossary) ? req.body.glossary : [],
        reviewQuestions: Array.isArray(req.body.reviewQuestions) ? req.body.reviewQuestions : [],
        linkedFeatureKey: '',
        versionNumber: 1,
        isPublished: req.body.isPublished !== false,
        estimatedMinutes: Math.max(3, Number(req.body.estimatedMinutes || 10)),
        displayOrder: Number(req.body.displayOrder || 10),
        createdBy: req.profile!.id,
        updatedBy: req.profile!.id,
      })
      .returning();

    await db.insert(academyLessonRevisions).values({
      lessonId: created.id,
      versionNumber: 1,
      title: created.title,
      summary: created.summary,
      contentMarkdown: created.contentMarkdown,
      changeSummary: 'Creación inicial de lección.',
      published: created.isPublished,
      editedBy: req.profile!.id,
    });

    res.status(201).json({ lesson: created });
  } catch (error) {
    console.error('POST /academy/admin/lessons error:', error);
    res.status(500).json({ error: 'No se pudo crear la lección.' });
  }
});

router.patch('/admin/lessons/:id', async (req: AuthRequest, res) => {
  try {
    if (!(await canEditAcademy(req.profile!))) return res.status(403).json({ error: 'Sin permiso.' });
    const [existing] = await db
      .select()
      .from(academyLessons)
      .where(eq(academyLessons.id, req.params.id))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Lección no encontrada.' });

    const nextVersion = existing.versionNumber + 1;
    const [updated] = await db
      .update(academyLessons)
      .set({
        title: req.body.title !== undefined ? String(req.body.title).trim() : existing.title,
        summary: req.body.summary !== undefined ? String(req.body.summary).trim() : existing.summary,
        contentMarkdown:
          req.body.contentMarkdown !== undefined
            ? String(req.body.contentMarkdown).trim()
            : existing.contentMarkdown,
        isPublished:
          req.body.isPublished !== undefined ? Boolean(req.body.isPublished) : existing.isPublished,
        needsReview:
          req.body.needsReview !== undefined ? Boolean(req.body.needsReview) : existing.needsReview,
        reviewNote:
          req.body.reviewNote !== undefined ? String(req.body.reviewNote).trim() : existing.reviewNote,
        versionNumber: nextVersion,
        updatedBy: req.profile!.id,
        updatedAt: new Date(),
      })
      .where(eq(academyLessons.id, existing.id))
      .returning();

    await db.insert(academyLessonRevisions).values({
      lessonId: existing.id,
      versionNumber: nextVersion,
      title: updated.title,
      summary: updated.summary,
      contentMarkdown: updated.contentMarkdown,
      changeSummary: String(req.body.changeSummary || `Edición v${nextVersion}`),
      published: updated.isPublished,
      editedBy: req.profile!.id,
    });

    res.json({ lesson: updated });
  } catch (error) {
    console.error('PATCH /academy/admin/lessons/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la lección.' });
  }
});

// Flashcards CRUD
router.post('/admin/flashcards', async (req: AuthRequest, res) => {
  try {
    if (!(await canEditAcademy(req.profile!))) return res.status(403).json({ error: 'Sin permiso.' });
    if (!(await isMigration0015Applied())) return res.status(409).json({ error: MIGRATION_REQUIRED_ERROR });

    const moduleId = String(req.body.moduleId || '').trim();
    const frontText = String(req.body.frontText || '').trim();
    const backText = String(req.body.backText || '').trim();
    if (!moduleId || !frontText || !backText) {
      return res.status(400).json({ error: 'Tema, anverso y reverso son obligatorios.' });
    }

    const [created] = await db
      .insert(academyFlashcards)
      .values({
        moduleId,
        slug: `fc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        frontText,
        backText,
        hint: String(req.body.hint || '').trim(),
        categoryTag: String(req.body.categoryTag || 'Concepto').trim(),
        difficulty: ['BASIC', 'INTERMEDIATE', 'ADVANCED'].includes(String(req.body.difficulty))
          ? String(req.body.difficulty)
          : 'BASIC',
        displayOrder: Number(req.body.displayOrder || 10),
        isPublished: req.body.isPublished !== false,
      })
      .returning();

    res.status(201).json({ flashcard: created });
  } catch (error) {
    console.error('POST /academy/admin/flashcards error:', error);
    res.status(500).json({ error: 'No se pudo crear la flashcard.' });
  }
});

router.delete('/admin/flashcards/:id', async (req: AuthRequest, res) => {
  try {
    if (!(await canEditAcademy(req.profile!))) return res.status(403).json({ error: 'Sin permiso.' });
    if (!(await isMigration0015Applied())) return res.status(409).json({ error: MIGRATION_REQUIRED_ERROR });
    await db.delete(academyFlashcards).where(eq(academyFlashcards.id, req.params.id));
    res.json({ deletedId: req.params.id });
  } catch (error) {
    console.error('DELETE /academy/admin/flashcards/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la flashcard.' });
  }
});

// Practice / Test Questions CRUD
router.post('/admin/practice-questions', async (req: AuthRequest, res) => {
  try {
    if (!(await canEditAcademy(req.profile!))) return res.status(403).json({ error: 'Sin permiso.' });
    if (!(await isMigration0015Applied())) return res.status(409).json({ error: MIGRATION_REQUIRED_ERROR });

    const moduleId = String(req.body.moduleId || '').trim();
    const prompt = String(req.body.prompt || '').trim();
    const options = Array.isArray(req.body.options) ? req.body.options : [];
    const correctOptionIds = Array.isArray(req.body.correctOptionIds)
      ? req.body.correctOptionIds.map(String)
      : [];
    if (!moduleId || !prompt || options.length < 2 || correctOptionIds.length === 0) {
      return res.status(400).json({
        error: 'Tema, enunciado, al menos 2 opciones y al menos 1 respuesta correcta son obligatorios.',
      });
    }

    const [created] = await db
      .insert(academyPracticeQuestions)
      .values({
        slug: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        moduleId,
        questionType: ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE'].includes(
          String(req.body.questionType)
        )
          ? String(req.body.questionType)
          : 'SINGLE_CHOICE',
        difficulty: ['BASIC', 'INTERMEDIATE', 'ADVANCED'].includes(String(req.body.difficulty))
          ? String(req.body.difficulty)
          : 'BASIC',
        questionMode: ['TEST', 'QUICK', 'PRACTICE'].includes(String(req.body.questionMode))
          ? String(req.body.questionMode)
          : 'TEST',
        prompt,
        scenarioContext: String(req.body.scenarioContext || '').trim(),
        options,
        correctOptionIds,
        explanation: String(req.body.explanation || '').trim(),
        stepByStepSolution: String(req.body.stepByStepSolution || '').trim(),
        displayOrder: Number(req.body.displayOrder || 10),
        isActive: req.body.isActive !== false,
      })
      .returning();

    res.status(201).json({ question: created });
  } catch (error) {
    console.error('POST /academy/admin/practice-questions error:', error);
    res.status(500).json({ error: 'No se pudo crear la pregunta.' });
  }
});

router.delete('/admin/practice-questions/:id', async (req: AuthRequest, res) => {
  try {
    if (!(await canEditAcademy(req.profile!))) return res.status(403).json({ error: 'Sin permiso.' });
    await db
      .delete(academyPracticeQuestions)
      .where(eq(academyPracticeQuestions.id, req.params.id));
    res.json({ deletedId: req.params.id });
  } catch (error) {
    console.error('DELETE /academy/admin/practice-questions/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la pregunta.' });
  }
});

export default router;
