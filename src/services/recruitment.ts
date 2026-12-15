import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  notifications,
  profiles,
  recruitmentApplications,
  recruitmentAttemptAnswers,
  recruitmentCategories,
  recruitmentDecisions,
  recruitmentExamAttempts,
  recruitmentExams,
  recruitmentQuestions,
  recruitmentReviewerPermissions,
  staffRecruitmentSettings,
} from '../db/schema.ts';
import type { ProfileRecord } from '../middleware/auth.ts';

export type RecruitmentTargetRole = 'MODERATOR' | 'ADMIN';

export interface EligibilityCheckItem {
  key: string;
  label: string;
  met: boolean;
  detail: string;
}

export interface RoleEligibilityResult {
  targetRole: RecruitmentTargetRole;
  enabled: boolean;
  eligible: boolean;
  blockingReasons: string[];
  checks: EligibilityCheckItem[];
}

const ACTIVE_APPLICATION_STATUSES = [
  'SUBMITTED',
  'EXAM_PENDING',
  'EXAM_IN_PROGRESS',
  'UNDER_REVIEW',
  'INTERVIEW_REQUESTED',
] as const;

export function isObjectiveQuestionType(questionType: string, correctOptionIds: string[]): boolean {
  if (
    questionType === 'SINGLE_CHOICE' ||
    questionType === 'MULTIPLE_CHOICE' ||
    questionType === 'TRUE_FALSE'
  ) {
    return true;
  }
  return correctOptionIds.length > 0;
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export async function getOrCreateRecruitmentSettings() {
  const [existing] = await db
    .select()
    .from(staffRecruitmentSettings)
    .where(eq(staffRecruitmentSettings.id, 'default'))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(staffRecruitmentSettings)
    .values({ id: 'default' })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  const [fallback] = await db
    .select()
    .from(staffRecruitmentSettings)
    .where(eq(staffRecruitmentSettings.id, 'default'))
    .limit(1);
  return fallback;
}

export async function getRecruitmentActorPermissions(profile: ProfileRecord): Promise<{
  canAccessPanel: boolean;
  isFullAdmin: boolean;
  canViewApplications: boolean;
  canGradeAttempts: boolean;
}> {
  if (profile.role === 'SUPERADMIN' || profile.role === 'ADMIN') {
    return {
      canAccessPanel: true,
      isFullAdmin: true,
      canViewApplications: true,
      canGradeAttempts: true,
    };
  }

  if (profile.role === 'MODERATOR') {
    const [perm] = await db
      .select()
      .from(recruitmentReviewerPermissions)
      .where(eq(recruitmentReviewerPermissions.userId, profile.id))
      .limit(1);

    if (perm && perm.canViewApplications) {
      return {
        canAccessPanel: true,
        isFullAdmin: false,
        canViewApplications: true,
        canGradeAttempts: Boolean(perm.canGradeAttempts),
      };
    }
  }

  return {
    canAccessPanel: false,
    isFullAdmin: false,
    canViewApplications: false,
    canGradeAttempts: false,
  };
}

export async function evaluateCandidateEligibility(
  profile: ProfileRecord,
  targetRole: RecruitmentTargetRole
): Promise<RoleEligibilityResult> {
  const settings = await getOrCreateRecruitmentSettings();
  const roleEnabled =
    settings.recruitmentEnabled &&
    (targetRole === 'MODERATOR'
      ? settings.moderatorApplicationsEnabled
      : settings.adminApplicationsEnabled);

  const userApps = await db
    .select()
    .from(recruitmentApplications)
    .where(eq(recruitmentApplications.userId, profile.id))
    .orderBy(desc(recruitmentApplications.createdAt));

  const pendingApp = userApps.find((a) =>
    (ACTIVE_APPLICATION_STATUSES as readonly string[]).includes(a.status)
  );
  const lastRejectedSameRole = userApps.find(
    (a) => a.targetRole === targetRole && a.status === 'REJECTED'
  );

  const accountAgeDays = Math.max(
    0,
    Math.floor((Date.now() - new Date(profile.createdAt).getTime()) / 86400000)
  );
  const requiredAgeDays =
    targetRole === 'MODERATOR'
      ? settings.minAccountAgeDaysModerator
      : settings.minAccountAgeDaysAdmin;
  const requiredLevel =
    targetRole === 'MODERATOR' ? settings.minLevelModerator : settings.minLevelAdmin;

  const alreadyAtOrAboveRole =
    profile.role === 'SUPERADMIN' ||
    profile.role === 'ADMIN' ||
    (targetRole === 'MODERATOR' && profile.role === 'MODERATOR');

  let cooldownMet = true;
  let cooldownDetail = 'Sin periodo de espera pendiente.';
  if (lastRejectedSameRole && settings.cooldownDaysAfterRejection > 0) {
    const refTime = new Date(
      lastRejectedSameRole.reviewedAt || lastRejectedSameRole.updatedAt
    ).getTime();
    const daysSince = (Date.now() - refTime) / 86400000;
    if (daysSince < settings.cooldownDaysAfterRejection) {
      cooldownMet = false;
      const remaining = Math.ceil(settings.cooldownDaysAfterRejection - daysSince);
      cooldownDetail = `Debes esperar ${remaining} día(s) tras una resolución negativa anterior.`;
    }
  }

  const checks: EligibilityCheckItem[] = [
    {
      key: 'open',
      label: 'Convocatoria habilitada',
      met: roleEnabled,
      detail: roleEnabled
        ? `Postulaciones abiertas para ${targetRole}.`
        : `Las postulaciones para ${targetRole} están deshabilitadas temporalmente por administración.`,
    },
    {
      key: 'role',
      label: 'Puesto compatible con tu rol actual',
      met: !alreadyAtOrAboveRole,
      detail: alreadyAtOrAboveRole
        ? `Tu cuenta ya tiene el rol ${profile.role}.`
        : `Rol actual: ${profile.role}.`,
    },
    {
      key: 'status',
      label: 'Cuenta activa y sin sanciones',
      met: profile.status === 'ACTIVE',
      detail:
        profile.status === 'ACTIVE'
          ? 'Cuenta en estado activo.'
          : `Estado actual: ${profile.status}.`,
    },
    {
      key: 'age',
      label: `Antigüedad mínima (${requiredAgeDays} días)`,
      met: accountAgeDays >= requiredAgeDays,
      detail: `Antigüedad de tu cuenta: ${accountAgeDays} día(s).`,
    },
    {
      key: 'level',
      label: `Nivel mínimo requerido (Nv. ${requiredLevel})`,
      met: profile.level >= requiredLevel,
      detail: `Tu nivel actual es ${profile.level}.`,
    },
    {
      key: 'onboarding',
      label: 'Onboarding completado',
      met: !settings.requireOnboardingCompleted || profile.onboardingCompleted,
      detail: profile.onboardingCompleted
        ? 'Perfil inicial completado.'
        : 'Debes completar el onboarding.',
    },
    {
      key: 'email_verified',
      label: 'Correo electrónico verificado',
      met: !settings.requireEmailVerified || profile.emailVerified,
      detail: settings.requireEmailVerified
        ? profile.emailVerified
          ? 'Correo verificado.'
          : 'Se requiere verificar tu correo electrónico.'
        : 'No obligatorio actualmente.',
    },
    {
      key: 'no_pending',
      label: 'Sin candidatura incompatible pendiente',
      met: !pendingApp,
      detail: pendingApp
        ? `Ya tienes una candidatura activa para ${pendingApp.targetRole} (${pendingApp.status}).`
        : 'Sin candidaturas pendientes duplicadas.',
    },
    {
      key: 'cooldown',
      label: `Periodo entre convocatorias (${settings.cooldownDaysAfterRejection} días)`,
      met: cooldownMet,
      detail: cooldownDetail,
    },
  ];

  const blockingReasons = checks.filter((c) => !c.met).map((c) => c.detail);

  return {
    targetRole,
    enabled: roleEnabled,
    eligible: blockingReasons.length === 0,
    blockingReasons,
    checks,
  };
}

export async function generateExamQuestionSnapshot(
  exam: typeof recruitmentExams.$inferSelect,
  targetRole: RecruitmentTargetRole
) {
  const allowedScopes =
    targetRole === 'ADMIN' ? ['BOTH', 'MODERATOR', 'ADMIN'] : ['BOTH', 'MODERATOR'];

  const [allQuestions, allCategories] = await Promise.all([
    db
      .select()
      .from(recruitmentQuestions)
      .where(
        and(
          eq(recruitmentQuestions.isActive, true),
          inArray(recruitmentQuestions.roleScope, allowedScopes)
        )
      ),
    db.select().from(recruitmentCategories).where(eq(recruitmentCategories.isActive, true)),
  ]);

  const catMap = new Map(allCategories.map((c) => [c.id, c]));
  const activeCatIds = new Set(allCategories.map((c) => c.id));
  const pool = allQuestions.filter((q) => activeCatIds.has(q.categoryId));

  if (pool.length === 0) {
    throw new Error('El banco privado no dispone de preguntas activas para este examen.');
  }

  const targetCount = Math.min(exam.questionCount, pool.length);
  const selected = new Map<string, typeof recruitmentQuestions.$inferSelect>();

  // 1. Mandatory questions explicitly configured on exam or marked isMandatory in matching scope
  const mandatoryIds = new Set(exam.mandatoryQuestionIds || []);
  for (const q of pool) {
    if (mandatoryIds.has(q.id) || (q.isMandatory && (q.roleScope === targetRole || q.roleScope === 'BOTH'))) {
      if (selected.size < targetCount) {
        selected.set(q.id, q);
      }
    }
  }

  // 2. Ensure at least 1 question per required category
  const reqCats = shuffleArray(exam.requiredCategoryIds || []);
  for (const catId of reqCats) {
    if (selected.size >= targetCount) break;
    const alreadyHasCat = Array.from(selected.values()).some((q) => q.categoryId === catId);
    if (alreadyHasCat) continue;
    const candidates = shuffleArray(pool.filter((q) => q.categoryId === catId && !selected.has(q.id)));
    if (candidates[0]) {
      selected.set(candidates[0].id, candidates[0]);
    }
  }

  // 3. Fill remaining slots respecting difficulty mix & encouraging variety across categories/types
  const mix = exam.difficultyMix || { BASIC: 30, INTERMEDIATE: 45, ADVANCED: 25 };
  const totalWeight = Math.max(1, (mix.BASIC || 0) + (mix.INTERMEDIATE || 0) + (mix.ADVANCED || 0));
  const desiredByDiff = {
    BASIC: Math.round((targetCount * (mix.BASIC || 0)) / totalWeight),
    INTERMEDIATE: Math.round((targetCount * (mix.INTERMEDIATE || 0)) / totalWeight),
    ADVANCED: Math.round((targetCount * (mix.ADVANCED || 0)) / totalWeight),
  };

  for (const diff of ['ADVANCED', 'INTERMEDIATE', 'BASIC'] as const) {
    if (selected.size >= targetCount) break;
    const currentDiffCount = Array.from(selected.values()).filter((q) => q.difficulty === diff).length;
    const needed = Math.max(0, desiredByDiff[diff] - currentDiffCount);
    const candidates = shuffleArray(
      pool.filter((q) => q.difficulty === diff && !selected.has(q.id))
    );
    for (let i = 0; i < Math.min(needed, candidates.length) && selected.size < targetCount; i++) {
      selected.set(candidates[i].id, candidates[i]);
    }
  }

  // 4. Fill any remaining slots with random pool questions
  if (selected.size < targetCount) {
    const remaining = shuffleArray(pool.filter((q) => !selected.has(q.id)));
    for (const q of remaining) {
      if (selected.size >= targetCount) break;
      selected.set(q.id, q);
    }
  }

  let orderedList = Array.from(selected.values());
  if (exam.randomizeQuestions) {
    orderedList = shuffleArray(orderedList);
  }

  return orderedList.map((q, idx) => {
    const rawOpts = Array.isArray(q.options) ? q.options : [];
    const options =
      exam.randomizeOptions && q.questionType !== 'TRUE_FALSE' && rawOpts.length > 1
        ? shuffleArray(rawOpts)
        : rawOpts;

    return {
      questionId: q.id,
      orderIndex: idx,
      categoryId: q.categoryId,
      categoryName: catMap.get(q.categoryId)?.name || 'General',
      questionType: q.questionType,
      difficulty: q.difficulty,
      prompt: q.prompt,
      scenarioContext: q.scenarioContext || '',
      options: options.map((o) => ({ id: o.id, text: o.text })),
      points: q.points,
    };
  });
}

function sameOptionSet(a: string[], b: string[]): boolean {
  const sa = Array.from(new Set(a)).sort();
  const sb = Array.from(new Set(b)).sort();
  if (sa.length !== sb.length) return false;
  return sa.every((v, idx) => v === sb[idx]);
}

function buildCategoryBreakdown(
  snapshot: typeof recruitmentExamAttempts.$inferSelect['questionSnapshot'],
  answersByQId: Map<string, typeof recruitmentAttemptAnswers.$inferSelect>
) {
  const map = new Map<
    string,
    {
      categoryId: string;
      categoryName: string;
      earned: number;
      max: number;
      correctCount: number;
      incorrectCount: number;
      pendingCount: number;
    }
  >();

  for (const q of snapshot) {
    const entry = map.get(q.categoryId) || {
      categoryId: q.categoryId,
      categoryName: q.categoryName,
      earned: 0,
      max: 0,
      correctCount: 0,
      incorrectCount: 0,
      pendingCount: 0,
    };
    const ans = answersByQId.get(q.questionId);
    entry.max += q.points;
    entry.earned += Number(ans?.pointsEarned || 0);
    if (!ans || ans.gradingStatus === 'PENDING') {
      entry.pendingCount += 1;
    } else if (ans.isCorrect === true || ans.pointsEarned >= q.points * 0.5) {
      entry.correctCount += 1;
    } else {
      entry.incorrectCount += 1;
    }
    map.set(q.categoryId, entry);
  }

  return Array.from(map.values()).map((c) => ({
    ...c,
    percentage: c.max > 0 ? Math.round((c.earned / c.max) * 1000) / 10 : 0,
  }));
}

export async function finalizeAndScoreAttempt(
  attemptId: string,
  options?: { autoExpired?: boolean }
) {
  const [attempt] = await db
    .select()
    .from(recruitmentExamAttempts)
    .where(eq(recruitmentExamAttempts.id, attemptId))
    .limit(1);
  if (!attempt) {
    throw new Error('Intento de examen no encontrado.');
  }
  if (attempt.status !== 'IN_PROGRESS') {
    return attempt;
  }

  const [exam] = await db
    .select()
    .from(recruitmentExams)
    .where(eq(recruitmentExams.id, attempt.examId))
    .limit(1);

  const snapshot = attempt.questionSnapshot || [];
  const qIds = snapshot.map((q) => q.questionId);
  const [questionRows, existingAnswers] = await Promise.all([
    qIds.length > 0
      ? db.select().from(recruitmentQuestions).where(inArray(recruitmentQuestions.id, qIds))
      : Promise.resolve([]),
    db
      .select()
      .from(recruitmentAttemptAnswers)
      .where(eq(recruitmentAttemptAnswers.attemptId, attemptId)),
  ]);

  const qMap = new Map(questionRows.map((q) => [q.id, q]));
  const ansMap = new Map(existingAnswers.map((a) => [a.questionId, a]));

  const now = new Date();
  const effectiveEnd =
    options?.autoExpired && attempt.expiresAt < now ? new Date(attempt.expiresAt) : now;
  const elapsedSeconds = Math.max(
    1,
    Math.min(
      Math.round((effectiveEnd.getTime() - new Date(attempt.startedAt).getTime()) / 1000),
      (exam?.durationMinutes || 120) * 60
    )
  );

  let objectiveScore = 0;
  let objectiveMaxScore = 0;
  let manualMaxScore = 0;
  let pendingManualCount = 0;

  for (const snap of snapshot) {
    const qRow = qMap.get(snap.questionId);
    const existing = ansMap.get(snap.questionId);
    const correctIds = qRow?.correctOptionIds || [];
    const objective = isObjectiveQuestionType(snap.questionType, correctIds);
    const selected = existing?.selectedOptionIds || [];
    const textAns = existing?.textAnswer || '';

    if (objective) {
      objectiveMaxScore += snap.points;
      const isCorrect = correctIds.length > 0 && sameOptionSet(selected, correctIds);
      const earned = isCorrect ? snap.points : 0;
      objectiveScore += earned;

      if (existing) {
        await db
          .update(recruitmentAttemptAnswers)
          .set({
            isCorrect,
            pointsEarned: earned,
            maxPoints: snap.points,
            gradingStatus: 'AUTO_GRADED',
            gradedAt: now,
            updatedAt: now,
          })
          .where(eq(recruitmentAttemptAnswers.id, existing.id));
        ansMap.set(snap.questionId, {
          ...existing,
          isCorrect,
          pointsEarned: earned,
          maxPoints: snap.points,
          gradingStatus: 'AUTO_GRADED',
        });
      } else {
        const [inserted] = await db
          .insert(recruitmentAttemptAnswers)
          .values({
            attemptId,
            questionId: snap.questionId,
            questionOrder: snap.orderIndex,
            selectedOptionIds: [],
            textAnswer: '',
            isFlagged: false,
            isCorrect: false,
            pointsEarned: 0,
            maxPoints: snap.points,
            gradingStatus: 'AUTO_GRADED',
            gradedAt: now,
          })
          .returning();
        ansMap.set(snap.questionId, inserted);
      }
    } else {
      manualMaxScore += snap.points;
      pendingManualCount += 1;
      if (existing) {
        await db
          .update(recruitmentAttemptAnswers)
          .set({
            isCorrect: null,
            pointsEarned: 0,
            maxPoints: snap.points,
            gradingStatus: 'PENDING',
            updatedAt: now,
          })
          .where(eq(recruitmentAttemptAnswers.id, existing.id));
        ansMap.set(snap.questionId, {
          ...existing,
          isCorrect: null,
          pointsEarned: 0,
          maxPoints: snap.points,
          gradingStatus: 'PENDING',
        });
      } else {
        const [inserted] = await db
          .insert(recruitmentAttemptAnswers)
          .values({
            attemptId,
            questionId: snap.questionId,
            questionOrder: snap.orderIndex,
            selectedOptionIds: [],
            textAnswer: textAns,
            isFlagged: false,
            isCorrect: null,
            pointsEarned: 0,
            maxPoints: snap.points,
            gradingStatus: 'PENDING',
          })
          .returning();
        ansMap.set(snap.questionId, inserted);
      }
    }
  }

  const maxScore = objectiveMaxScore + manualMaxScore;
  const totalScore = objectiveScore;
  const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 1000) / 10 : 0;
  const evaluationStatus =
    pendingManualCount > 0 ? 'PENDING_MANUAL_REVIEW' : 'COMPLETED';
  const passedThreshold =
    evaluationStatus === 'COMPLETED' &&
    percentage >= (exam?.passingScorePercent ?? 70);
  const categoryBreakdown = buildCategoryBreakdown(snapshot, ansMap);
  const nextStatus = options?.autoExpired
    ? 'AUTO_EXPIRED'
    : pendingManualCount === 0
    ? 'GRADED'
    : 'SUBMITTED';

  // Atomic guard: only update if still IN_PROGRESS
  const [updatedAttempt] = await db
    .update(recruitmentExamAttempts)
    .set({
      status: nextStatus,
      submittedAt: now,
      timeSpentSeconds: elapsedSeconds,
      objectiveScore,
      objectiveMaxScore,
      manualScore: 0,
      manualMaxScore,
      totalScore,
      maxScore,
      percentage,
      evaluationStatus,
      passedThreshold,
      categoryBreakdown,
      gradedAt: pendingManualCount === 0 ? now : null,
      updatedAt: now,
    })
    .where(
      and(
        eq(recruitmentExamAttempts.id, attemptId),
        eq(recruitmentExamAttempts.status, 'IN_PROGRESS')
      )
    )
    .returning();

  if (!updatedAttempt) {
    const [latest] = await db
      .select()
      .from(recruitmentExamAttempts)
      .where(eq(recruitmentExamAttempts.id, attemptId))
      .limit(1);
    return latest;
  }

  // Move application to UNDER_REVIEW
  const [app] = await db
    .select()
    .from(recruitmentApplications)
    .where(eq(recruitmentApplications.id, attempt.applicationId))
    .limit(1);

  if (app && !['APPROVED', 'REJECTED', 'WITHDRAWN'].includes(app.status)) {
    await db
      .update(recruitmentApplications)
      .set({ status: 'UNDER_REVIEW', updatedAt: now })
      .where(eq(recruitmentApplications.id, app.id));

    await db.insert(recruitmentDecisions).values({
      applicationId: app.id,
      actorId: attempt.userId,
      actorRole: 'STUDENT',
      decisionType: 'EXAM_SUBMITTED',
      previousStatus: app.status,
      newStatus: 'UNDER_REVIEW',
      internalObservation: options?.autoExpired
        ? `Intento #${attempt.attemptNumber} cerrado por tiempo límite. Parte objetiva: ${objectiveScore}/${objectiveMaxScore}. Pendientes manuales: ${pendingManualCount}.`
        : `Intento #${attempt.attemptNumber} entregado. Parte objetiva: ${objectiveScore}/${objectiveMaxScore}. Pendientes manuales: ${pendingManualCount}.`,
      candidateMessage: '',
    });
  }

  // Notify candidate and admins
  await db.insert(notifications).values({
    userId: attempt.userId,
    type: 'SYSTEM',
    title: 'Examen de selección entregado',
    body:
      pendingManualCount > 0
        ? 'Tu examen ha sido recibido y la parte tipo test está corregida. Las preguntas de desarrollo/casos prácticos quedan pendientes de revisión.'
        : `Tu examen ha sido evaluado con ${percentage}% de puntuación orientativa. Tu candidatura pasa a revisión administrativa.`,
    linkPath: '/recruitment',
  });

  const admins = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(inArray(profiles.role, ['ADMIN', 'SUPERADMIN']));

  if (admins.length > 0) {
    await db.insert(notifications).values(
      admins.map((adm) => ({
        userId: adm.id,
        type: 'SYSTEM',
        title: `Nueva evaluación de ${attempt.targetRole} entregada`,
        body:
          pendingManualCount > 0
            ? `Hay ${pendingManualCount} pregunta(s) de desarrollo o caso práctico pendientes de revisión.`
            : `Examen objetivo completado (${percentage}%). Candidatura lista para decisión.`,
        linkPath: '/admin',
      }))
    );
  }

  return updatedAttempt;
}

export async function recalculateAttemptScores(attemptId: string, graderId: string) {
  const [attempt] = await db
    .select()
    .from(recruitmentExamAttempts)
    .where(eq(recruitmentExamAttempts.id, attemptId))
    .limit(1);
  if (!attempt) throw new Error('Intento no encontrado.');

  const [exam] = await db
    .select()
    .from(recruitmentExams)
    .where(eq(recruitmentExams.id, attempt.examId))
    .limit(1);

  const answers = await db
    .select()
    .from(recruitmentAttemptAnswers)
    .where(eq(recruitmentAttemptAnswers.attemptId, attemptId));

  const ansMap = new Map(answers.map((a) => [a.questionId, a]));

  let objectiveScore = 0;
  let objectiveMaxScore = 0;
  let manualScore = 0;
  let manualMaxScore = 0;
  let pendingCount = 0;

  for (const a of answers) {
    if (a.gradingStatus === 'AUTO_GRADED') {
      objectiveScore += a.pointsEarned;
      objectiveMaxScore += a.maxPoints;
    } else {
      manualMaxScore += a.maxPoints;
      if (a.gradingStatus === 'MANUALLY_GRADED') {
        manualScore += a.pointsEarned;
      } else {
        pendingCount += 1;
      }
    }
  }

  const maxScore = objectiveMaxScore + manualMaxScore;
  const totalScore = Math.round((objectiveScore + manualScore) * 10) / 10;
  const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 1000) / 10 : 0;
  const evaluationStatus =
    pendingCount === 0
      ? 'COMPLETED'
      : manualScore > 0
      ? 'PARTIALLY_GRADED'
      : 'PENDING_MANUAL_REVIEW';
  const passedThreshold =
    evaluationStatus === 'COMPLETED' &&
    percentage >= (exam?.passingScorePercent ?? 70);

  const categoryBreakdown = buildCategoryBreakdown(attempt.questionSnapshot || [], ansMap);
  const now = new Date();

  const [updated] = await db
    .update(recruitmentExamAttempts)
    .set({
      objectiveScore,
      objectiveMaxScore,
      manualScore,
      manualMaxScore,
      totalScore,
      maxScore,
      percentage,
      evaluationStatus,
      passedThreshold,
      categoryBreakdown,
      status: evaluationStatus === 'COMPLETED' ? 'GRADED' : attempt.status,
      gradedBy: graderId,
      gradedAt: evaluationStatus === 'COMPLETED' ? now : attempt.gradedAt,
      updatedAt: now,
    })
    .where(eq(recruitmentExamAttempts.id, attemptId))
    .returning();

  return updated;
}
