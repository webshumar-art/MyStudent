import { Router } from 'express';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminLogs,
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
  recruitmentTrainingModules,
  recruitmentTrainingProgress,
  staffRecruitmentSettings,
} from '../db/schema.ts';
import { isMigration0015Applied } from '../services/academy-student-seed.ts';
import {
  RECRUITMENT_TRAINING_SEED,
  canAccessAdminTraining,
  ensureRecruitmentTrainingSeed,
  getUserTrainingProgressMap,
} from '../services/recruitment-training-seed.ts';
import {
  isAdminRole,
  isSuperAdmin,
  requireAuth,
  requireOnboarded,
  requireRole,
  type AuthRequest,
} from '../middleware/auth.ts';
import { recordAdminAudit } from '../services/audit.ts';
import { trackAnalyticsEvent } from '../services/analytics.ts';
import { sendEmailNotification } from '../services/email.ts';
import {
  evaluateCandidateEligibility,
  finalizeAndScoreAttempt,
  generateExamQuestionSnapshot,
  getOrCreateRecruitmentSettings,
  getRecruitmentActorPermissions,
  recalculateAttemptScores,
  type RecruitmentTargetRole,
} from '../services/recruitment.ts';

const router = Router();
router.use(requireAuth);

const ACTIVE_APP_STATUSES = [
  'SUBMITTED',
  'EXAM_PENDING',
  'EXAM_IN_PROGRESS',
  'UNDER_REVIEW',
  'INTERVIEW_REQUESTED',
];

function sanitizeAttemptForCandidate(
  attempt: typeof recruitmentExamAttempts.$inferSelect,
  answers: Array<typeof recruitmentAttemptAnswers.$inferSelect>,
  exam?: typeof recruitmentExams.$inferSelect | null
) {
  const isFinished = attempt.status !== 'IN_PROGRESS';
  const remainingSeconds =
    attempt.status === 'IN_PROGRESS'
      ? Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000))
      : 0;

  return {
    id: attempt.id,
    applicationId: attempt.applicationId,
    examId: attempt.examId,
    examTitle: exam?.title || 'Evaluación oficial MyStudent',
    passingScorePercent: exam?.passingScorePercent ?? 75,
    durationMinutes: exam?.durationMinutes ?? 40,
    targetRole: attempt.targetRole,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
    submittedAt: attempt.submittedAt,
    timeSpentSeconds: attempt.timeSpentSeconds,
    remainingSeconds,
    questionSnapshot: attempt.questionSnapshot,
    answers: answers.map((a) => ({
      questionId: a.questionId,
      questionOrder: a.questionOrder,
      selectedOptionIds: a.selectedOptionIds,
      textAnswer: a.textAnswer,
      isFlagged: a.isFlagged,
      // Never expose grading details while attempt is active
      ...(isFinished && attempt.resultsPublishedToCandidate
        ? {
            isCorrect: a.isCorrect,
            pointsEarned: a.pointsEarned,
            maxPoints: a.maxPoints,
            gradingStatus: a.gradingStatus,
            reviewerFeedback: a.reviewerFeedback,
          }
        : {}),
    })),
    ...(isFinished && attempt.resultsPublishedToCandidate
      ? {
          objectiveScore: attempt.objectiveScore,
          objectiveMaxScore: attempt.objectiveMaxScore,
          manualScore: attempt.manualScore,
          manualMaxScore: attempt.manualMaxScore,
          totalScore: attempt.totalScore,
          maxScore: attempt.maxScore,
          percentage: attempt.percentage,
          evaluationStatus: attempt.evaluationStatus,
          passedThreshold: attempt.passedThreshold,
          categoryBreakdown: attempt.categoryBreakdown,
          correctCount: answers.filter((a) => a.isCorrect === true).length,
          incorrectCount: answers.filter((a) => a.isCorrect === false).length,
          pendingManualCount: answers.filter((a) => a.gradingStatus === 'PENDING').length,
        }
      : {}),
  };
}

// =========================================================================
// CANDIDATE PORTAL & APPLICATION ENDPOINTS (Strictly own data only)
// =========================================================================

router.get('/portal', async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const settings = await getOrCreateRecruitmentSettings();
    const [modEligibility, adminEligibility, myApps, activeExams, myAttempts, reviewerPerm] =
      await Promise.all([
        evaluateCandidateEligibility(profile, 'MODERATOR'),
        evaluateCandidateEligibility(profile, 'ADMIN'),
        db
          .select()
          .from(recruitmentApplications)
          .where(eq(recruitmentApplications.userId, profile.id))
          .orderBy(desc(recruitmentApplications.createdAt)),
        db
          .select({
            id: recruitmentExams.id,
            title: recruitmentExams.title,
            description: recruitmentExams.description,
            targetRole: recruitmentExams.targetRole,
            questionCount: recruitmentExams.questionCount,
            durationMinutes: recruitmentExams.durationMinutes,
            passingScorePercent: recruitmentExams.passingScorePercent,
            maxAttempts: recruitmentExams.maxAttempts,
            instructions: recruitmentExams.instructions,
          })
          .from(recruitmentExams)
          .where(eq(recruitmentExams.isActive, true)),
        db
          .select()
          .from(recruitmentExamAttempts)
          .where(eq(recruitmentExamAttempts.userId, profile.id))
          .orderBy(desc(recruitmentExamAttempts.createdAt)),
        getRecruitmentActorPermissions(profile),
      ]);

    const appIds = myApps.map((a) => a.id);
    const attemptIds = myAttempts.map((a) => a.id);

    const [publicDecisions, myAnswers] = await Promise.all([
      appIds.length > 0
        ? db
            .select({
              id: recruitmentDecisions.id,
              applicationId: recruitmentDecisions.applicationId,
              decisionType: recruitmentDecisions.decisionType,
              newStatus: recruitmentDecisions.newStatus,
              candidateMessage: recruitmentDecisions.candidateMessage,
              createdAt: recruitmentDecisions.createdAt,
            })
            .from(recruitmentDecisions)
            .where(inArray(recruitmentDecisions.applicationId, appIds))
            .orderBy(desc(recruitmentDecisions.createdAt))
        : Promise.resolve([]),
      attemptIds.length > 0
        ? db
            .select()
            .from(recruitmentAttemptAnswers)
            .where(inArray(recruitmentAttemptAnswers.attemptId, attemptIds))
        : Promise.resolve([]),
    ]);

    // Auto-close any expired IN_PROGRESS attempt safely
    for (const att of myAttempts) {
      if (att.status === 'IN_PROGRESS' && new Date(att.expiresAt).getTime() <= Date.now()) {
        await finalizeAndScoreAttempt(att.id, { autoExpired: true });
      }
    }

    const refreshedAttempts =
      attemptIds.length > 0
        ? await db
            .select()
            .from(recruitmentExamAttempts)
            .where(eq(recruitmentExamAttempts.userId, profile.id))
            .orderBy(desc(recruitmentExamAttempts.createdAt))
        : [];

    const examMap = new Map(activeExams.map((e) => [e.id, e]));

    res.json({
      settings: {
        recruitmentEnabled: settings.recruitmentEnabled,
        moderatorApplicationsEnabled: settings.moderatorApplicationsEnabled,
        adminApplicationsEnabled: settings.adminApplicationsEnabled,
        minAccountAgeDaysModerator: settings.minAccountAgeDaysModerator,
        minAccountAgeDaysAdmin: settings.minAccountAgeDaysAdmin,
        minLevelModerator: settings.minLevelModerator,
        minLevelAdmin: settings.minLevelAdmin,
        requireOnboardingCompleted: settings.requireOnboardingCompleted,
        requireEmailVerified: settings.requireEmailVerified,
        cooldownDaysAfterRejection: settings.cooldownDaysAfterRejection,
        extraRequirementsNote: settings.extraRequirementsNote,
      },
      eligibility: {
        MODERATOR: modEligibility,
        ADMIN: adminEligibility,
      },
      staffAccess: reviewerPerm,
      applications: myApps.map((app) => ({
        ...app,
        timeline: publicDecisions
          .filter((d) => d.applicationId === app.id && d.decisionType !== 'INTERNAL_NOTE')
          .map((d) => ({
            id: d.id,
            decisionType: d.decisionType,
            newStatus: d.newStatus,
            message: d.candidateMessage,
            createdAt: d.createdAt,
          })),
      })),
      availableExams: activeExams,
      attempts: refreshedAttempts.map((att) =>
        sanitizeAttemptForCandidate(
          att,
          myAnswers.filter((a) => a.attemptId === att.id),
          examMap.get(att.examId) as typeof recruitmentExams.$inferSelect | undefined
        )
      ),
      staffTraining: await (async () => {
        const applied = await isMigration0015Applied();
        if (applied) await ensureRecruitmentTrainingSeed();

        const hasAdminApp = myApps.some(
          (a) => a.targetRole === 'ADMIN' && a.status !== 'WITHDRAWN'
        );
        const allowAdmin = canAccessAdminTraining({
          userRole: profile.role,
          adminEligible: adminEligibility.eligible,
          hasActiveOrNonWithdrawnAdminApplication: hasAdminApp,
        });

        const rawModules = applied
          ? await db
              .select()
              .from(recruitmentTrainingModules)
              .where(eq(recruitmentTrainingModules.isPublished, true))
          : RECRUITMENT_TRAINING_SEED;

        const progressMap = await getUserTrainingProgressMap(profile.id);
        const accessible = rawModules
          .filter((m) => m.targetRole === 'MODERATOR' || (m.targetRole === 'ADMIN' && allowAdmin))
          .sort((a, b) => a.displayOrder - b.displayOrder)
          .map((m) => {
            const p = progressMap.get(m.id);
            const rawSummary = 'summary' in m ? m.summary : m.description;
            return {
              id: m.id,
              slug: m.slug,
              targetRole: m.targetRole,
              title: m.title,
              summary: rawSummary || '',
              contentMarkdown: m.contentMarkdown,
              keyPoints: m.keyPoints || [],
              practicalCases: (m.practicalCases || []).map((pc: { scenario: string; expectedAction?: string; resolution?: string }) => ({
                scenario: pc.scenario,
                expectedAction: pc.expectedAction || pc.resolution || '',
              })),
              estimatedMinutes: m.estimatedMinutes,
              displayOrder: m.displayOrder,
              progressStatus: p?.status || 'NOT_STARTED',
              completedAt: p?.completedAt || null,
            };
          });

        const modItems = accessible.filter((m) => m.targetRole === 'MODERATOR');
        const admItems = accessible.filter((m) => m.targetRole === 'ADMIN');

        return {
          migration0015Applied: applied,
          canAccessAdminTraining: allowAdmin,
          modules: accessible,
          summary: {
            moderatorTotal: modItems.length,
            moderatorCompleted: modItems.filter((m) => m.progressStatus === 'COMPLETED').length,
            adminTotal: admItems.length,
            adminCompleted: admItems.filter((m) => m.progressStatus === 'COMPLETED').length,
          },
        };
      })(),
    });
  } catch (error) {
    console.error('GET /recruitment/portal error:', error);
    res.status(500).json({ error: 'No se pudo cargar el portal de postulaciones.' });
  }
});

router.get('/training', async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const applied = await isMigration0015Applied();
    if (applied) await ensureRecruitmentTrainingSeed();

    const [adminElig, myApps] = await Promise.all([
      evaluateCandidateEligibility(profile, 'ADMIN'),
      db
        .select({ targetRole: recruitmentApplications.targetRole, status: recruitmentApplications.status })
        .from(recruitmentApplications)
        .where(eq(recruitmentApplications.userId, profile.id)),
    ]);

    const allowAdmin = canAccessAdminTraining({
      userRole: profile.role,
      adminEligible: adminElig.eligible,
      hasActiveOrNonWithdrawnAdminApplication: myApps.some(
        (a) => a.targetRole === 'ADMIN' && a.status !== 'WITHDRAWN'
      ),
    });

    const rawModules = applied
      ? await db
          .select()
          .from(recruitmentTrainingModules)
          .where(eq(recruitmentTrainingModules.isPublished, true))
      : RECRUITMENT_TRAINING_SEED;
    const progressMap = await getUserTrainingProgressMap(profile.id);

    const modules = rawModules
      .filter((m) => m.targetRole === 'MODERATOR' || (m.targetRole === 'ADMIN' && allowAdmin))
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((m) => {
        const p = progressMap.get(m.id);
        const rawSummary = 'summary' in m ? m.summary : m.description;
        return {
          id: m.id,
          slug: m.slug,
          targetRole: m.targetRole,
          title: m.title,
          summary: rawSummary || '',
          contentMarkdown: m.contentMarkdown,
          keyPoints: m.keyPoints || [],
          practicalCases: (m.practicalCases || []).map((pc: { scenario: string; expectedAction?: string; resolution?: string }) => ({
            scenario: pc.scenario,
            expectedAction: pc.expectedAction || pc.resolution || '',
          })),
          estimatedMinutes: m.estimatedMinutes,
          displayOrder: m.displayOrder,
          progressStatus: p?.status || 'NOT_STARTED',
          completedAt: p?.completedAt || null,
        };
      });

    res.json({
      migration0015Applied: applied,
      canAccessAdminTraining: allowAdmin,
      modules,
    });
  } catch (error) {
    console.error('GET /recruitment/training error:', error);
    res.status(500).json({ error: 'No se pudo cargar la formación de selección.' });
  }
});

router.post('/training/:moduleId/progress', async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const moduleId = String(req.params.moduleId || '').trim();
    const status = req.body.status === 'COMPLETED' ? 'COMPLETED' : 'STARTED';
    const applied = await isMigration0015Applied();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(moduleId);

    const modMeta = RECRUITMENT_TRAINING_SEED.find((m) => m.id === moduleId || m.slug === moduleId);
    if (applied) await ensureRecruitmentTrainingSeed();

    const [dbMod] = applied
      ? await db
          .select()
          .from(recruitmentTrainingModules)
          .where(
            isUuid
              ? eq(recruitmentTrainingModules.id, moduleId)
              : eq(recruitmentTrainingModules.slug, modMeta?.slug || moduleId)
          )
          .limit(1)
      : [null];

    const targetMod = dbMod || modMeta;
    if (!targetMod) {
      return res.status(404).json({ error: 'Módulo de formación no encontrado.' });
    }

    if (targetMod.targetRole === 'ADMIN') {
      const [adminElig, myApps] = await Promise.all([
        evaluateCandidateEligibility(profile, 'ADMIN'),
        db
          .select({ targetRole: recruitmentApplications.targetRole, status: recruitmentApplications.status })
          .from(recruitmentApplications)
          .where(eq(recruitmentApplications.userId, profile.id)),
      ]);
      const allowAdmin = canAccessAdminTraining({
        userRole: profile.role,
        adminEligible: adminElig.eligible,
        hasActiveOrNonWithdrawnAdminApplication: myApps.some(
          (a) => a.targetRole === 'ADMIN' && a.status !== 'WITHDRAWN'
        ),
      });
      if (!allowAdmin) {
        return res.status(403).json({ error: 'Acceso restringido a formación de ADMIN.' });
      }
    }

    if (!applied || !dbMod) {
      return res.json({
        progress: { moduleId, status, completedAt: status === 'COMPLETED' ? new Date().toISOString() : null },
        persistedInDb: false,
      });
    }

    const resolvedModuleId = dbMod.id;
    const now = new Date();
    const [existing] = await db
      .select()
      .from(recruitmentTrainingProgress)
      .where(
        and(
          eq(recruitmentTrainingProgress.userId, profile.id),
          eq(recruitmentTrainingProgress.moduleId, resolvedModuleId)
        )
      )
      .limit(1);

    if (existing) {
      const nextStatus = existing.status === 'COMPLETED' || status === 'COMPLETED' ? 'COMPLETED' : 'STARTED';
      const [updated] = await db
        .update(recruitmentTrainingProgress)
        .set({
          status: nextStatus,
          completedAt: nextStatus === 'COMPLETED' ? existing.completedAt || now : existing.completedAt,
          updatedAt: now,
        })
        .where(eq(recruitmentTrainingProgress.id, existing.id))
        .returning();
      return res.json({ progress: updated, persistedInDb: true });
    }

    const [created] = await db
      .insert(recruitmentTrainingProgress)
      .values({
        userId: profile.id,
        moduleId: resolvedModuleId,
        status,
        completedAt: status === 'COMPLETED' ? now : null,
      })
      .returning();

    res.status(201).json({ progress: created, persistedInDb: true });
  } catch (error) {
    console.error('POST /recruitment/training/:moduleId/progress error:', error);
    res.status(500).json({ error: 'No se pudo actualizar tu progreso de formación.' });
  }
});

router.post('/applications', requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const targetRole = String(req.body.targetRole || '').toUpperCase() as RecruitmentTargetRole;
    const mode = req.body.mode === 'DRAFT' ? 'DRAFT' : 'SUBMIT';

    if (!['MODERATOR', 'ADMIN'].includes(targetRole)) {
      return res.status(400).json({ error: 'Puesto solicitado no válido.' });
    }

    const motivation = String(req.body.motivation || '').trim();
    const priorExperience = String(req.body.priorExperience || '').trim();
    const availability = String(req.body.availability || '').trim();
    const platformKnowledge = String(req.body.platformKnowledge || '').trim();
    const handledSituations = String(req.body.handledSituations || '').trim();
    const readinessReasons = String(req.body.readinessReasons || '').trim();
    const applicantUsername =
      profile.username || String(req.body.applicantUsername || profile.displayName || profile.email).trim();

    const eligibility = await evaluateCandidateEligibility(profile, targetRole);

    // Block duplicates if any active pending application already exists
    const existingPending = await db
      .select()
      .from(recruitmentApplications)
      .where(
        and(
          eq(recruitmentApplications.userId, profile.id),
          inArray(recruitmentApplications.status, ACTIVE_APP_STATUSES)
        )
      )
      .limit(1);

    if (existingPending.length > 0) {
      return res.status(409).json({
        error: `Ya tienes una candidatura activa (${existingPending[0].targetRole} · ${existingPending[0].status}). No se permiten solicitudes duplicadas.`,
      });
    }

    if (mode === 'SUBMIT') {
      if (!eligibility.eligible) {
        return res.status(403).json({
          error: eligibility.blockingReasons[0] || 'No cumples los requisitos actuales para postular.',
          eligibility,
        });
      }
      if (
        motivation.length < 20 ||
        priorExperience.length < 10 ||
        availability.length < 5 ||
        platformKnowledge.length < 20 ||
        handledSituations.length < 15 ||
        readinessReasons.length < 20
      ) {
        return res.status(400).json({
          error:
            'Completa todos los campos del formulario con suficiente detalle antes de enviar la candidatura.',
        });
      }
    }

    const activeExam = await db
      .select({ id: recruitmentExams.id })
      .from(recruitmentExams)
      .where(and(eq(recruitmentExams.targetRole, targetRole), eq(recruitmentExams.isActive, true)))
      .limit(1);

    const nextStatus =
      mode === 'DRAFT' ? 'DRAFT' : activeExam.length > 0 ? 'EXAM_PENDING' : 'SUBMITTED';

    const [created] = await db
      .insert(recruitmentApplications)
      .values({
        userId: profile.id,
        applicantUsername,
        targetRole,
        status: nextStatus,
        motivation,
        priorExperience,
        availability,
        platformKnowledge,
        handledSituations,
        readinessReasons,
        eligibilitySnapshot: {
          checkedAt: new Date().toISOString(),
          roleAtApplication: profile.role,
          level: profile.level,
          checks: eligibility.checks,
        },
        submittedAt: mode === 'SUBMIT' ? new Date() : null,
      })
      .returning();

    if (mode === 'SUBMIT') {
      await db.insert(recruitmentDecisions).values({
        applicationId: created.id,
        actorId: profile.id,
        actorRole: profile.role,
        decisionType: 'APPLICATION_SUBMITTED',
        previousStatus: 'DRAFT',
        newStatus: nextStatus,
        internalObservation: `Candidatura enviada para ${targetRole}.`,
        candidateMessage:
          nextStatus === 'EXAM_PENDING'
            ? 'Tu candidatura ha sido registrada. Ya puedes iniciar el examen oficial correspondiente.'
            : 'Tu candidatura ha sido recibida y está pendiente de revisión.',
      });

      void trackAnalyticsEvent({
        eventName: 'recruitment_application_submitted',
        module: 'recruitment',
        userId: profile.id,
        metadata: { targetRole },
      });

      const admins = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(inArray(profiles.role, ['ADMIN', 'SUPERADMIN']));
      if (admins.length > 0) {
        await db.insert(notifications).values(
          admins.map((a) => ({
            userId: a.id,
            type: 'SYSTEM',
            title: `Nueva postulación a ${targetRole}`,
            body: `${profile.displayName || applicantUsername} ha enviado una candidatura para ${targetRole}.`,
            linkPath: '/admin',
          }))
        );
      }
    }

    res.status(201).json({ application: created });
  } catch (error) {
    console.error('POST /recruitment/applications error:', error);
    res.status(500).json({ error: 'No se pudo guardar la candidatura.' });
  }
});

router.patch('/applications/:id', requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const [app] = await db
      .select()
      .from(recruitmentApplications)
      .where(eq(recruitmentApplications.id, req.params.id))
      .limit(1);

    if (!app || app.userId !== profile.id) {
      return res.status(404).json({ error: 'Candidatura no encontrada.' });
    }
    if (app.status !== 'DRAFT') {
      return res.status(400).json({ error: 'Solo puedes editar candidaturas en estado borrador.' });
    }

    const targetRole = String(req.body.targetRole || app.targetRole).toUpperCase() as RecruitmentTargetRole;
    if (!['MODERATOR', 'ADMIN'].includes(targetRole)) {
      return res.status(400).json({ error: 'Puesto solicitado no válido.' });
    }

    const mode = req.body.mode === 'SUBMIT' ? 'SUBMIT' : 'DRAFT';
    const motivation = String(req.body.motivation ?? app.motivation).trim();
    const priorExperience = String(req.body.priorExperience ?? app.priorExperience).trim();
    const availability = String(req.body.availability ?? app.availability).trim();
    const platformKnowledge = String(req.body.platformKnowledge ?? app.platformKnowledge).trim();
    const handledSituations = String(req.body.handledSituations ?? app.handledSituations).trim();
    const readinessReasons = String(req.body.readinessReasons ?? app.readinessReasons).trim();

    const eligibility = await evaluateCandidateEligibility(profile, targetRole);
    let nextStatus = 'DRAFT';

    if (mode === 'SUBMIT') {
      if (!eligibility.eligible) {
        return res.status(403).json({
          error: eligibility.blockingReasons[0] || 'No cumples los requisitos actuales.',
          eligibility,
        });
      }
      if (
        motivation.length < 20 ||
        priorExperience.length < 10 ||
        availability.length < 5 ||
        platformKnowledge.length < 20 ||
        handledSituations.length < 15 ||
        readinessReasons.length < 20
      ) {
        return res.status(400).json({
          error:
            'Completa todos los campos del formulario con suficiente detalle antes de enviar la candidatura.',
        });
      }

      const activeExam = await db
        .select({ id: recruitmentExams.id })
        .from(recruitmentExams)
        .where(and(eq(recruitmentExams.targetRole, targetRole), eq(recruitmentExams.isActive, true)))
        .limit(1);

      nextStatus = activeExam.length > 0 ? 'EXAM_PENDING' : 'SUBMITTED';
    }

    const [updated] = await db
      .update(recruitmentApplications)
      .set({
        targetRole,
        status: nextStatus,
        motivation,
        priorExperience,
        availability,
        platformKnowledge,
        handledSituations,
        readinessReasons,
        eligibilitySnapshot: {
          checkedAt: new Date().toISOString(),
          roleAtApplication: profile.role,
          level: profile.level,
          checks: eligibility.checks,
        },
        submittedAt: mode === 'SUBMIT' ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(recruitmentApplications.id, app.id))
      .returning();

    if (mode === 'SUBMIT') {
      await db.insert(recruitmentDecisions).values({
        applicationId: updated.id,
        actorId: profile.id,
        actorRole: profile.role,
        decisionType: 'APPLICATION_SUBMITTED',
        previousStatus: 'DRAFT',
        newStatus: nextStatus,
        internalObservation: `Candidatura enviada desde borrador para ${targetRole}.`,
        candidateMessage:
          nextStatus === 'EXAM_PENDING'
            ? 'Tu candidatura ha sido registrada. Ya puedes iniciar el examen oficial correspondiente.'
            : 'Tu candidatura ha sido recibida y está pendiente de revisión.',
      });

      void trackAnalyticsEvent({
        eventName: 'recruitment_application_submitted',
        module: 'recruitment',
        userId: profile.id,
        metadata: { targetRole },
      });
    }

    res.json({ application: updated });
  } catch (error) {
    console.error('PATCH /recruitment/applications/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la candidatura.' });
  }
});

router.delete('/applications/:id', async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const [app] = await db
      .select()
      .from(recruitmentApplications)
      .where(eq(recruitmentApplications.id, req.params.id))
      .limit(1);

    if (!app || app.userId !== profile.id) {
      return res.status(404).json({ error: 'Candidatura no encontrada.' });
    }

    if (app.status === 'DRAFT') {
      await db.delete(recruitmentApplications).where(eq(recruitmentApplications.id, app.id));
      return res.json({ deleted: true });
    }

    if (['APPROVED', 'REJECTED', 'WITHDRAWN'].includes(app.status)) {
      return res.status(400).json({ error: 'Esta candidatura ya tiene resolución cerrada.' });
    }

    await db
      .update(recruitmentApplications)
      .set({ status: 'WITHDRAWN', updatedAt: new Date() })
      .where(eq(recruitmentApplications.id, app.id));

    await db.insert(recruitmentDecisions).values({
      applicationId: app.id,
      actorId: profile.id,
      actorRole: profile.role,
      decisionType: 'WITHDRAWN',
      previousStatus: app.status,
      newStatus: 'WITHDRAWN',
      internalObservation: 'Candidatura retirada voluntariamente por el estudiante.',
      candidateMessage: 'Has retirado tu candidatura.',
    });

    res.json({ withdrawn: true });
  } catch (error) {
    console.error('DELETE /recruitment/applications/:id error:', error);
    res.status(500).json({ error: 'No se pudo retirar la candidatura.' });
  }
});

// =========================================================================
// INTEGRATED EXAM RUNNER ENDPOINTS (Server-authoritative, anti-leak)
// =========================================================================

router.post('/attempts/start', requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const applicationId = String(req.body.applicationId || '');
    const examId = String(req.body.examId || '');

    const [app] = await db
      .select()
      .from(recruitmentApplications)
      .where(eq(recruitmentApplications.id, applicationId))
      .limit(1);

    if (!app || app.userId !== profile.id) {
      return res.status(404).json({ error: 'Candidatura no encontrada.' });
    }
    if (['DRAFT', 'APPROVED', 'REJECTED', 'WITHDRAWN'].includes(app.status)) {
      return res.status(400).json({ error: 'Esta candidatura no admite iniciar exámenes actualmente.' });
    }

    const [exam] = await db
      .select()
      .from(recruitmentExams)
      .where(and(eq(recruitmentExams.id, examId), eq(recruitmentExams.isActive, true)))
      .limit(1);

    if (!exam || exam.targetRole !== app.targetRole) {
      return res.status(404).json({ error: 'Examen activo no compatible con tu candidatura.' });
    }

    const existingAttempts = await db
      .select()
      .from(recruitmentExamAttempts)
      .where(
        and(
          eq(recruitmentExamAttempts.applicationId, app.id),
          eq(recruitmentExamAttempts.examId, exam.id)
        )
      )
      .orderBy(desc(recruitmentExamAttempts.attemptNumber));

    // Check if an active IN_PROGRESS attempt exists to resume safely
    const openAttempt = existingAttempts.find((a) => a.status === 'IN_PROGRESS');
    if (openAttempt) {
      if (new Date(openAttempt.expiresAt).getTime() > Date.now()) {
        const answers = await db
          .select()
          .from(recruitmentAttemptAnswers)
          .where(eq(recruitmentAttemptAnswers.attemptId, openAttempt.id));
        return res.json({
          resumed: true,
          attempt: sanitizeAttemptForCandidate(openAttempt, answers, exam),
        });
      }
      // Expired while away -> auto-finalize safely before counting attempts
      await finalizeAndScoreAttempt(openAttempt.id, { autoExpired: true });
    }

    const refreshedCount = await db
      .select({ value: count() })
      .from(recruitmentExamAttempts)
      .where(
        and(
          eq(recruitmentExamAttempts.applicationId, app.id),
          eq(recruitmentExamAttempts.examId, exam.id)
        )
      );

    const usedAttempts = Number(refreshedCount[0]?.value || 0);
    if (usedAttempts >= exam.maxAttempts) {
      return res.status(403).json({
        error: `Has agotado el máximo de ${exam.maxAttempts} intento(s) permitido(s) para este examen.`,
      });
    }

    const snapshot = await generateExamQuestionSnapshot(
      exam,
      app.targetRole as RecruitmentTargetRole
    );
    const now = new Date();
    const expiresAt = new Date(now.getTime() + exam.durationMinutes * 60 * 1000);

    const [attempt] = await db
      .insert(recruitmentExamAttempts)
      .values({
        applicationId: app.id,
        examId: exam.id,
        userId: profile.id,
        targetRole: app.targetRole,
        attemptNumber: usedAttempts + 1,
        status: 'IN_PROGRESS',
        startedAt: now,
        expiresAt,
        questionSnapshot: snapshot,
        maxScore: snapshot.reduce((acc, q) => acc + q.points, 0),
        evaluationStatus: 'NOT_STARTED',
      })
      .returning();

    await db
      .update(recruitmentApplications)
      .set({ status: 'EXAM_IN_PROGRESS', updatedAt: now })
      .where(eq(recruitmentApplications.id, app.id));

    await db.insert(recruitmentDecisions).values({
      applicationId: app.id,
      actorId: profile.id,
      actorRole: profile.role,
      decisionType: 'EXAM_STARTED',
      previousStatus: app.status,
      newStatus: 'EXAM_IN_PROGRESS',
      internalObservation: `Intento #${attempt.attemptNumber} iniciado (${snapshot.length} preguntas).`,
      candidateMessage: '',
    });

    void trackAnalyticsEvent({
      eventName: 'recruitment_exam_started',
      module: 'recruitment',
      userId: profile.id,
      metadata: { targetRole: app.targetRole, attemptNumber: attempt.attemptNumber },
    });

    res.status(201).json({
      resumed: false,
      attempt: sanitizeAttemptForCandidate(attempt, [], exam),
    });
  } catch (error) {
    console.error('POST /recruitment/attempts/start error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'No se pudo iniciar el examen.',
    });
  }
});

router.get('/attempts/:attemptId', async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    let [attempt] = await db
      .select()
      .from(recruitmentExamAttempts)
      .where(eq(recruitmentExamAttempts.id, req.params.attemptId))
      .limit(1);

    if (!attempt || attempt.userId !== profile.id) {
      return res.status(404).json({ error: 'Intento de examen no encontrado.' });
    }

    if (attempt.status === 'IN_PROGRESS' && new Date(attempt.expiresAt).getTime() <= Date.now()) {
      attempt = await finalizeAndScoreAttempt(attempt.id, { autoExpired: true });
    }

    const [answers, examRows] = await Promise.all([
      db
        .select()
        .from(recruitmentAttemptAnswers)
        .where(eq(recruitmentAttemptAnswers.attemptId, attempt.id)),
      db.select().from(recruitmentExams).where(eq(recruitmentExams.id, attempt.examId)).limit(1),
    ]);

    res.json({ attempt: sanitizeAttemptForCandidate(attempt, answers, examRows[0] || null) });
  } catch (error) {
    console.error('GET /recruitment/attempts/:attemptId error:', error);
    res.status(500).json({ error: 'No se pudo recuperar el estado del examen.' });
  }
});

router.patch('/attempts/:attemptId/answer', async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const [attempt] = await db
      .select()
      .from(recruitmentExamAttempts)
      .where(eq(recruitmentExamAttempts.id, req.params.attemptId))
      .limit(1);

    if (!attempt || attempt.userId !== profile.id) {
      return res.status(404).json({ error: 'Intento de examen no encontrado.' });
    }
    if (attempt.status !== 'IN_PROGRESS') {
      return res.status(409).json({
        error: 'El examen ya fue entregado o cerrado y no admite cambios en las respuestas.',
      });
    }

    // Technical 5s network grace only
    if (Date.now() > new Date(attempt.expiresAt).getTime() + 5000) {
      await finalizeAndScoreAttempt(attempt.id, { autoExpired: true });
      return res.status(409).json({
        error: 'El tiempo del examen ha finalizado. Tus respuestas previas han sido guardadas y entregadas.',
      });
    }

    const questionId = String(req.body.questionId || '');
    const snap = (attempt.questionSnapshot || []).find((q) => q.questionId === questionId);
    if (!snap) {
      return res.status(400).json({ error: 'La pregunta no pertenece a este examen.' });
    }

    const allowedOptionIds = new Set((snap.options || []).map((o) => o.id));
    const selectedOptionIds = Array.isArray(req.body.selectedOptionIds)
      ? req.body.selectedOptionIds.map(String).filter((id: string) => allowedOptionIds.has(id))
      : [];
    const textAnswer = String(req.body.textAnswer || '').slice(0, 6000);
    const isFlagged = Boolean(req.body.isFlagged);

    await db
      .insert(recruitmentAttemptAnswers)
      .values({
        attemptId: attempt.id,
        questionId,
        questionOrder: snap.orderIndex,
        selectedOptionIds,
        textAnswer,
        isFlagged,
        maxPoints: snap.points,
        gradingStatus: 'PENDING',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [recruitmentAttemptAnswers.attemptId, recruitmentAttemptAnswers.questionId],
        set: {
          selectedOptionIds,
          textAnswer,
          isFlagged,
          updatedAt: new Date(),
        },
      });

    res.json({
      saved: true,
      savedAt: new Date().toISOString(),
      remainingSeconds: Math.max(
        0,
        Math.floor((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000)
      ),
    });
  } catch (error) {
    console.error('PATCH /recruitment/attempts/:attemptId/answer error:', error);
    res.status(500).json({ error: 'No se pudo guardar automáticamente la respuesta.' });
  }
});

router.post('/attempts/:attemptId/submit', async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const [attempt] = await db
      .select()
      .from(recruitmentExamAttempts)
      .where(eq(recruitmentExamAttempts.id, req.params.attemptId))
      .limit(1);

    if (!attempt || attempt.userId !== profile.id) {
      return res.status(404).json({ error: 'Intento de examen no encontrado.' });
    }

    if (attempt.status !== 'IN_PROGRESS') {
      return res.status(409).json({
        error: 'Este intento ya fue entregado anteriormente. No es posible entregarlo dos veces.',
      });
    }

    const autoExpired = Date.now() > new Date(attempt.expiresAt).getTime() + 10000;
    const finalized = await finalizeAndScoreAttempt(attempt.id, { autoExpired });

    const [answers, examRows] = await Promise.all([
      db
        .select()
        .from(recruitmentAttemptAnswers)
        .where(eq(recruitmentAttemptAnswers.attemptId, finalized.id)),
      db.select().from(recruitmentExams).where(eq(recruitmentExams.id, finalized.examId)).limit(1),
    ]);

    void trackAnalyticsEvent({
      eventName: 'recruitment_exam_submitted',
      module: 'recruitment',
      userId: profile.id,
      metadata: { targetRole: finalized.targetRole, status: finalized.status },
    });

    res.json({
      attempt: sanitizeAttemptForCandidate(finalized, answers, examRows[0] || null),
    });
  } catch (error) {
    console.error('POST /recruitment/attempts/:attemptId/submit error:', error);
    res.status(500).json({ error: 'No se pudo entregar el examen.' });
  }
});

// =========================================================================
// ADMIN & AUTHORIZED REVIEWER ENDPOINTS
// Moderators are strictly blocked unless explicitly granted permission in
// recruitment_reviewer_permissions. Bank/Exams/Settings/Roles = ADMIN/SUPERADMIN ONLY.
// =========================================================================

async function ensureRecruitmentReviewer(req: AuthRequest, res: any, next: any) {
  if (!req.profile) return res.status(401).json({ error: 'No autorizado.' });
  const perms = await getRecruitmentActorPermissions(req.profile);
  if (!perms.canAccessPanel) {
    return res.status(403).json({
      error:
        'Acceso restringido. Los moderadores no pueden consultar candidaturas ni resultados salvo permiso expreso de administración.',
    });
  }
  (req as any).recruitmentPerms = perms;
  next();
}

router.get('/admin/overview', ensureRecruitmentReviewer, async (req: AuthRequest, res) => {
  try {
    const perms = (req as any).recruitmentPerms;
    const [apps, attempts, questionsCount, catsCount, examsCount] = await Promise.all([
      db.select().from(recruitmentApplications).orderBy(desc(recruitmentApplications.createdAt)),
      db.select().from(recruitmentExamAttempts).orderBy(desc(recruitmentExamAttempts.createdAt)),
      db.select({ value: count() }).from(recruitmentQuestions),
      db.select({ value: count() }).from(recruitmentCategories),
      db.select({ value: count() }).from(recruitmentExams),
    ]);

    const nonDraftApps = apps.filter((a) => a.status !== 'DRAFT');
    const accepted = nonDraftApps.filter((a) => a.status === 'APPROVED').length;
    const rejected = nonDraftApps.filter((a) => a.status === 'REJECTED').length;
    const pending = nonDraftApps.filter((a) => ACTIVE_APP_STATUSES.includes(a.status)).length;
    const completedAttempts = attempts.filter((a) => a.status !== 'IN_PROGRESS');
    const fullyGraded = completedAttempts.filter((a) => a.evaluationStatus === 'COMPLETED');
    const passedCount = fullyGraded.filter((a) => a.passedThreshold).length;
    const avgMinutes =
      completedAttempts.length > 0
        ? Math.round(
            completedAttempts.reduce((acc, a) => acc + (a.timeSpentSeconds || 0), 0) /
              completedAttempts.length /
              60
          )
        : 0;
    const pendingManualReviews = completedAttempts.filter(
      (a) => a.evaluationStatus === 'PENDING_MANUAL_REVIEW' || a.evaluationStatus === 'PARTIALLY_GRADED'
    ).length;

    res.json({
      permissions: perms,
      stats: {
        applicationsReceived: nonDraftApps.length,
        applicationsAccepted: accepted,
        applicationsRejected: rejected,
        applicationsPending: pending,
        moderatorApplications: nonDraftApps.filter((a) => a.targetRole === 'MODERATOR').length,
        adminApplications: nonDraftApps.filter((a) => a.targetRole === 'ADMIN').length,
        examsCompleted: completedAttempts.length,
        pendingManualReviews,
        examPassRatePercent:
          fullyGraded.length > 0 ? Math.round((passedCount / fullyGraded.length) * 1000) / 10 : 0,
        avgEvaluationMinutes: avgMinutes,
        totalQuestions: Number(questionsCount[0]?.value || 0),
        totalCategories: Number(catsCount[0]?.value || 0),
        totalExams: Number(examsCount[0]?.value || 0),
      },
    });
  } catch (error) {
    console.error('GET /recruitment/admin/overview error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las estadísticas de selección.' });
  }
});

router.get('/admin/applications', ensureRecruitmentReviewer, async (req: AuthRequest, res) => {
  try {
    const statusFilter = String(req.query.status || 'ALL');
    const roleFilter = String(req.query.role || 'ALL');

    const [apps, allProfiles, attempts] = await Promise.all([
      db.select().from(recruitmentApplications).orderBy(desc(recruitmentApplications.updatedAt)),
      db
        .select({
          id: profiles.id,
          displayName: profiles.displayName,
          username: profiles.username,
          email: profiles.email,
          role: profiles.role,
          status: profiles.status,
          level: profiles.level,
          createdAt: profiles.createdAt,
        })
        .from(profiles),
      db.select().from(recruitmentExamAttempts).orderBy(desc(recruitmentExamAttempts.createdAt)),
    ]);

    const profMap = new Map(allProfiles.map((p) => [p.id, p]));
    const filtered = apps.filter((a) => {
      if (a.status === 'DRAFT') return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (roleFilter !== 'ALL' && a.targetRole !== roleFilter) return false;
      return true;
    });

    res.json({
      applications: filtered.map((app) => {
        const userAttempts = attempts.filter((at) => at.applicationId === app.id);
        const latest = userAttempts[0] || null;
        return {
          ...app,
          candidate: profMap.get(app.userId) || null,
          attemptsCount: userAttempts.length,
          latestAttempt: latest
            ? {
                id: latest.id,
                status: latest.status,
                evaluationStatus: latest.evaluationStatus,
                percentage: latest.percentage,
                totalScore: latest.totalScore,
                maxScore: latest.maxScore,
                passedThreshold: latest.passedThreshold,
                submittedAt: latest.submittedAt,
                timeSpentSeconds: latest.timeSpentSeconds,
              }
            : null,
        };
      }),
    });
  } catch (error) {
    console.error('GET /recruitment/admin/applications error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las candidaturas.' });
  }
});

router.get('/admin/applications/:id', ensureRecruitmentReviewer, async (req: AuthRequest, res) => {
  try {
    const [app] = await db
      .select()
      .from(recruitmentApplications)
      .where(eq(recruitmentApplications.id, req.params.id))
      .limit(1);

    if (!app) return res.status(404).json({ error: 'Candidatura no encontrada.' });

    const [candidateRows, attempts, decisions] = await Promise.all([
      db
        .select({
          id: profiles.id,
          displayName: profiles.displayName,
          username: profiles.username,
          email: profiles.email,
          role: profiles.role,
          status: profiles.status,
          level: profiles.level,
          xp: profiles.xp,
          streakDays: profiles.streakDays,
          emailVerified: profiles.emailVerified,
          createdAt: profiles.createdAt,
        })
        .from(profiles)
        .where(eq(profiles.id, app.userId))
        .limit(1),
      db
        .select()
        .from(recruitmentExamAttempts)
        .where(eq(recruitmentExamAttempts.applicationId, app.id))
        .orderBy(desc(recruitmentExamAttempts.attemptNumber)),
      db
        .select()
        .from(recruitmentDecisions)
        .where(eq(recruitmentDecisions.applicationId, app.id))
        .orderBy(desc(recruitmentDecisions.createdAt)),
    ]);

    const attemptIds = attempts.map((a) => a.id);
    const questionIds = Array.from(
      new Set(attempts.flatMap((a) => (a.questionSnapshot || []).map((q) => q.questionId)))
    );
    const actorIds = Array.from(
      new Set(decisions.map((d) => d.actorId).filter((x): x is string => Boolean(x)))
    );

    const [answers, questionDetails, actorProfiles] = await Promise.all([
      attemptIds.length > 0
        ? db
            .select()
            .from(recruitmentAttemptAnswers)
            .where(inArray(recruitmentAttemptAnswers.attemptId, attemptIds))
        : Promise.resolve([]),
      questionIds.length > 0
        ? db
            .select()
            .from(recruitmentQuestions)
            .where(inArray(recruitmentQuestions.id, questionIds))
        : Promise.resolve([]),
      actorIds.length > 0
        ? db
            .select({ id: profiles.id, displayName: profiles.displayName, role: profiles.role })
            .from(profiles)
            .where(inArray(profiles.id, actorIds))
        : Promise.resolve([]),
    ]);

    const qDetailMap = new Map(questionDetails.map((q) => [q.id, q]));
    const actorMap = new Map(actorProfiles.map((p) => [p.id, p]));

    const applied = await isMigration0015Applied();
    let trainingProgress: Array<{
      moduleId: string;
      title: string;
      targetRole: string;
      status: string;
      completedAt: Date | null;
    }> = [];
    if (applied) {
      await ensureRecruitmentTrainingSeed();
      const [mods, progMap] = await Promise.all([
        db.select().from(recruitmentTrainingModules),
        getUserTrainingProgressMap(app.userId),
      ]);
      trainingProgress = mods
        .filter((m) => m.targetRole === 'MODERATOR' || app.targetRole === 'ADMIN')
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((m) => {
          const p = progMap.get(m.id);
          return {
            moduleId: m.id,
            title: m.title,
            targetRole: m.targetRole,
            status: p?.status || 'NOT_STARTED',
            completedAt: p?.completedAt || null,
          };
        });
    }

    res.json({
      application: app,
      candidate: candidateRows[0] || null,
      trainingProgress,
      attempts: attempts.map((att) => ({
        ...att,
        answers: answers
          .filter((a) => a.attemptId === att.id)
          .map((a) => {
            const qd = qDetailMap.get(a.questionId);
            return {
              ...a,
              correctOptionIds: qd?.correctOptionIds || [],
              evaluationRubric: qd?.evaluationRubric || '',
              explanation: qd?.explanation || '',
            };
          }),
      })),
      decisions: decisions.map((d) => ({
        ...d,
        actorName: d.actorId ? actorMap.get(d.actorId)?.displayName || 'Staff' : 'Sistema',
      })),
    });
  } catch (error) {
    console.error('GET /recruitment/admin/applications/:id error:', error);
    res.status(500).json({ error: 'No se pudo cargar el expediente de la candidatura.' });
  }
});

// Grade open-text / case-study / simulated scenario answers
router.post('/admin/attempts/:attemptId/grade', ensureRecruitmentReviewer, async (req: AuthRequest, res) => {
  try {
    const perms = (req as any).recruitmentPerms;
    if (!perms.isFullAdmin && !perms.canGradeAttempts) {
      return res.status(403).json({ error: 'No tienes permiso para corregir intentos.' });
    }

    const [attempt] = await db
      .select()
      .from(recruitmentExamAttempts)
      .where(eq(recruitmentExamAttempts.id, req.params.attemptId))
      .limit(1);
    if (!attempt) return res.status(404).json({ error: 'Intento no encontrado.' });

    const gradesInput = Array.isArray(req.body.grades) ? req.body.grades : [];
    if (gradesInput.length === 0) {
      return res.status(400).json({ error: 'Debes indicar al menos una corrección.' });
    }

    const now = new Date();
    for (const item of gradesInput) {
      const questionId = String(item.questionId || '');
      const [ans] = await db
        .select()
        .from(recruitmentAttemptAnswers)
        .where(
          and(
            eq(recruitmentAttemptAnswers.attemptId, attempt.id),
            eq(recruitmentAttemptAnswers.questionId, questionId)
          )
        )
        .limit(1);
      if (!ans) continue;

      const rawScore = Number(item.pointsEarned ?? 0);
      const bounded = Math.max(0, Math.min(ans.maxPoints, Number.isFinite(rawScore) ? rawScore : 0));
      const feedback = String(item.reviewerFeedback || '').trim().slice(0, 1500);

      await db
        .update(recruitmentAttemptAnswers)
        .set({
          pointsEarned: bounded,
          isCorrect: bounded >= ans.maxPoints * 0.5,
          gradingStatus: 'MANUALLY_GRADED',
          reviewerFeedback: feedback,
          gradedBy: req.profile!.id,
          gradedAt: now,
          updatedAt: now,
        })
        .where(eq(recruitmentAttemptAnswers.id, ans.id));
    }

    const updatedAttempt = await recalculateAttemptScores(attempt.id, req.profile!.id);

    await db.insert(recruitmentDecisions).values({
      applicationId: attempt.applicationId,
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      decisionType: 'EXAM_GRADED',
      previousStatus: 'UNDER_REVIEW',
      newStatus: 'UNDER_REVIEW',
      internalObservation: `Corrección manual guardada. Puntuación total: ${updatedAttempt.totalScore}/${updatedAttempt.maxScore} (${updatedAttempt.percentage}%). Estado: ${updatedAttempt.evaluationStatus}.`,
      candidateMessage:
        updatedAttempt.evaluationStatus === 'COMPLETED'
          ? `Tu evaluación ha sido completada (${updatedAttempt.percentage}% orientativo). El equipo revisará tu candidatura completa.`
          : '',
    });

    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'RECRUITMENT_ATTEMPT_GRADED',
      targetType: 'RECRUITMENT_ATTEMPT',
      targetId: attempt.id,
      metadata: {
        percentage: updatedAttempt.percentage,
        evaluationStatus: updatedAttempt.evaluationStatus,
      },
      req,
    });

    if (updatedAttempt.evaluationStatus === 'COMPLETED') {
      await db.insert(notifications).values({
        userId: attempt.userId,
        type: 'SYSTEM',
        title: 'Evaluación de selección completada',
        body: `Se han corregido las preguntas de desarrollo de tu examen (${updatedAttempt.percentage}%). Consulta el desglose en Postulaciones.`,
        linkPath: '/recruitment',
      });
    }

    res.json({ attempt: updatedAttempt });
  } catch (error) {
    console.error('POST /recruitment/admin/attempts/:attemptId/grade error:', error);
    res.status(500).json({ error: 'No se pudo guardar la corrección manual.' });
  }
});

// Administrative decision on application (NEVER auto-assigns role!)
router.post(
  '/admin/applications/:id/decision',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const decision = String(req.body.decision || '').toUpperCase();
      const internalObservation = String(req.body.internalObservation || '').trim();
      const candidateMessage = String(req.body.candidateMessage || '').trim();

      if (!['APPROVE', 'REJECT', 'INTERVIEW_REQUEST', 'HOLD_PENDING', 'INTERNAL_NOTE'].includes(decision)) {
        return res.status(400).json({ error: 'Tipo de decisión no válido.' });
      }

      const [app] = await db
        .select()
        .from(recruitmentApplications)
        .where(eq(recruitmentApplications.id, req.params.id))
        .limit(1);
      if (!app) return res.status(404).json({ error: 'Candidatura no encontrada.' });

      if (app.userId === req.profile!.id && decision !== 'INTERNAL_NOTE') {
        return res.status(403).json({ error: 'No puedes aprobar ni resolver tu propia candidatura.' });
      }

      const statusByDecision: Record<string, string> = {
        APPROVE: 'APPROVED',
        REJECT: 'REJECTED',
        INTERVIEW_REQUEST: 'INTERVIEW_REQUESTED',
        HOLD_PENDING: 'UNDER_REVIEW',
        INTERNAL_NOTE: app.status,
      };
      const decisionTypeMap: Record<string, string> = {
        APPROVE: 'APPROVED',
        REJECT: 'REJECTED',
        INTERVIEW_REQUEST: 'INTERVIEW_REQUESTED',
        HOLD_PENDING: 'HOLD_PENDING',
        INTERNAL_NOTE: 'INTERNAL_NOTE',
      };

      const nextStatus = statusByDecision[decision];
      const now = new Date();

      const [updated] = await db
        .update(recruitmentApplications)
        .set({
          status: nextStatus,
          reviewedBy: decision === 'INTERNAL_NOTE' ? app.reviewedBy : req.profile!.id,
          reviewedAt: decision === 'INTERNAL_NOTE' ? app.reviewedAt : now,
          publicResolutionNote:
            decision !== 'INTERNAL_NOTE' && candidateMessage
              ? candidateMessage
              : app.publicResolutionNote,
          updatedAt: now,
        })
        .where(eq(recruitmentApplications.id, app.id))
        .returning();

      await db.insert(recruitmentDecisions).values({
        applicationId: app.id,
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        decisionType: decisionTypeMap[decision],
        previousStatus: app.status,
        newStatus: nextStatus,
        internalObservation:
          internalObservation ||
          `Decisión registrada: ${decisionTypeMap[decision]}.`,
        candidateMessage: decision === 'INTERNAL_NOTE' ? '' : candidateMessage,
      });

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: `RECRUITMENT_${decisionTypeMap[decision]}`,
        targetType: 'RECRUITMENT_APPLICATION',
        targetId: app.id,
        metadata: { targetRole: app.targetRole, previousStatus: app.status, newStatus: nextStatus },
        req,
      });

      if (decision !== 'INTERNAL_NOTE') {
        const titleMap: Record<string, string> = {
          APPROVE: `Candidatura a ${app.targetRole} aprobada`,
          REJECT: `Resolución de tu candidatura a ${app.targetRole}`,
          INTERVIEW_REQUEST: `Revisión / entrevista solicitada (${app.targetRole})`,
          HOLD_PENDING: `Tu candidatura a ${app.targetRole} sigue en revisión`,
        };

        await db.insert(notifications).values({
          userId: app.userId,
          type: 'SYSTEM',
          title: titleMap[decision] || 'Actualización de candidatura',
          body:
            candidateMessage ||
            (decision === 'APPROVE'
              ? 'Tu candidatura ha sido aprobada por administración. Un responsable realizará la asignación de permisos cuando corresponda.'
              : 'Consulta el detalle actualizado en la sección Postulaciones.'),
          linkPath: '/recruitment',
        });

        void sendEmailNotification({
          userId: app.userId,
          templateKey: 'PLATFORM_NOTICE',
          category: 'SYSTEM',
          subject: `[MyStudent] ${titleMap[decision] || 'Estado de tu candidatura'}`,
          title: titleMap[decision] || 'Estado de candidatura',
          body:
            candidateMessage ||
            `El estado de tu candidatura para ${app.targetRole} ha cambiado a ${nextStatus}.`,
        });
      }

      res.json({ application: updated });
    } catch (error) {
      console.error('POST /recruitment/admin/applications/:id/decision error:', error);
      res.status(500).json({ error: 'No se pudo registrar la decisión.' });
    }
  }
);

// EXPLICIT BACKEND ROLE ASSIGNMENT (Separated from approval & exams; strict SUPERADMIN/ADMIN hierarchy)
router.post(
  '/admin/applications/:id/assign-role',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const [app] = await db
        .select()
        .from(recruitmentApplications)
        .where(eq(recruitmentApplications.id, req.params.id))
        .limit(1);

      if (!app) return res.status(404).json({ error: 'Candidatura no encontrada.' });
      if (app.status !== 'APPROVED') {
        return res.status(400).json({
          error: 'Solo se puede asignar el rol cuando la candidatura ha sido aprobada explícitamente.',
        });
      }
      if (app.userId === req.profile!.id) {
        return res.status(403).json({ error: 'Nunca puedes asignarte un rol a ti mismo.' });
      }

      const [candidate] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.id, app.userId))
        .limit(1);
      if (!candidate) return res.status(404).json({ error: 'Perfil del candidato no encontrado.' });
      if (candidate.status !== 'ACTIVE') {
        return res.status(400).json({ error: 'La cuenta del candidato no está activa.' });
      }

      const requestedRole = String(req.body.role || app.targetRole).toUpperCase();
      if (!['MODERATOR', 'ADMIN'].includes(requestedRole)) {
        return res.status(400).json({ error: 'Rol de asignación no válido.' });
      }

      const actorIsSuperAdmin = isSuperAdmin(req.profile!.role);
      const touchesAdminTier =
        requestedRole === 'ADMIN' || ['ADMIN', 'SUPERADMIN'].includes(candidate.role);

      if (touchesAdminTier && !actorIsSuperAdmin) {
        await recordAdminAudit({
          actorId: req.profile!.id,
          actorRole: req.profile!.role,
          action: 'RECRUITMENT_ROLE_ASSIGN_DENIED',
          targetType: 'USER',
          targetId: candidate.id,
          result: 'DENIED',
          metadata: { applicationId: app.id, requestedRole, currentRole: candidate.role },
          req,
        });
        return res.status(403).json({
          error: 'Solo un SUPERADMIN puede asignar el rol de ADMIN.',
        });
      }

      const now = new Date();
      const [updatedProfile] = await db
        .update(profiles)
        .set({ role: requestedRole, updatedAt: now })
        .where(eq(profiles.id, candidate.id))
        .returning();

      const [updatedApp] = await db
        .update(recruitmentApplications)
        .set({
          assignedRoleAt: now,
          assignedRoleBy: req.profile!.id,
          updatedAt: now,
        })
        .where(eq(recruitmentApplications.id, app.id))
        .returning();

      await db.insert(recruitmentDecisions).values({
        applicationId: app.id,
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        decisionType: 'ROLE_ASSIGNED',
        previousStatus: app.status,
        newStatus: app.status,
        internalObservation: `Rol ${requestedRole} asignado manualmente desde Selección de personal (rol previo: ${candidate.role}).`,
        candidateMessage: `¡Enhorabuena! Se te ha asignado oficialmente el rol ${requestedRole} en MyStudent.`,
      });

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'RECRUITMENT_ROLE_ASSIGNED',
        targetType: 'USER',
        targetId: candidate.id,
        metadata: {
          applicationId: app.id,
          fromRole: candidate.role,
          newRole: requestedRole,
        },
        req,
      });

      await db.insert(notifications).values({
        userId: candidate.id,
        type: 'SYSTEM',
        title: `Nuevo rol asignado: ${requestedRole}`,
        body: `Tu candidatura fue aprobada y un administrador autorizado ha activado tu rol ${requestedRole}.`,
        linkPath: '/admin',
      });

      void sendEmailNotification({
        userId: candidate.id,
        templateKey: 'SECURITY_ALERT',
        category: 'SECURITY',
        subject: `[MyStudent] Asignación oficial de rol ${requestedRole}`,
        title: `Rol ${requestedRole} asignado`,
        body: `Tu candidatura ha concluido con la asignación manual del rol ${requestedRole} en MyStudent.`,
      });

      res.json({
        application: updatedApp,
        user: { id: updatedProfile.id, role: updatedProfile.role },
      });
    } catch (error) {
      console.error('POST /recruitment/admin/applications/:id/assign-role error:', error);
      res.status(500).json({ error: 'No se pudo asignar el rol al candidato.' });
    }
});

// =========================================================================
// PRIVATE QUESTION BANK, CATEGORIES, EXAMS, SETTINGS, RESULTS & HISTORY
// Strictly ADMIN / SUPERADMIN only (results readable by permitted reviewers)
// =========================================================================

router.get('/admin/categories', requireRole(['SUPERADMIN', 'ADMIN']), async (_req, res) => {
  try {
    const categories = await db
      .select()
      .from(recruitmentCategories)
      .orderBy(recruitmentCategories.displayOrder, recruitmentCategories.name);
    res.json({ categories });
  } catch (error) {
    console.error('GET /recruitment/admin/categories error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las categorías.' });
  }
});

router.post('/admin/categories', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const roleScope = ['BOTH', 'MODERATOR', 'ADMIN'].includes(String(req.body.roleScope))
      ? String(req.body.roleScope)
      : 'BOTH';
    const displayOrder = Number(req.body.displayOrder || 0);
    if (!name) return res.status(400).json({ error: 'El nombre de la categoría es obligatorio.' });

    const slug =
      String(req.body.slug || name)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') +
      '-' +
      Math.random().toString(36).slice(2, 6);

    const [created] = await db
      .insert(recruitmentCategories)
      .values({ slug, name, description, roleScope, displayOrder, isActive: true })
      .returning();

    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'RECRUITMENT_CATEGORY_CREATED',
      targetType: 'RECRUITMENT_CATEGORY',
      targetId: created.id,
      metadata: { name, roleScope },
      req,
    });

    res.status(201).json({ category: created });
  } catch (error) {
    console.error('POST /recruitment/admin/categories error:', error);
    res.status(500).json({ error: 'No se pudo crear la categoría.' });
  }
});

router.patch('/admin/categories/:id', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const [existing] = await db
      .select()
      .from(recruitmentCategories)
      .where(eq(recruitmentCategories.id, req.params.id))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Categoría no encontrada.' });

    const [updated] = await db
      .update(recruitmentCategories)
      .set({
        name: req.body.name !== undefined ? String(req.body.name).trim() : existing.name,
        description:
          req.body.description !== undefined
            ? String(req.body.description).trim()
            : existing.description,
        roleScope: ['BOTH', 'MODERATOR', 'ADMIN'].includes(String(req.body.roleScope))
          ? String(req.body.roleScope)
          : existing.roleScope,
        displayOrder:
          req.body.displayOrder !== undefined ? Number(req.body.displayOrder) : existing.displayOrder,
        isActive:
          req.body.isActive !== undefined ? Boolean(req.body.isActive) : existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(recruitmentCategories.id, existing.id))
      .returning();

    res.json({ category: updated });
  } catch (error) {
    console.error('PATCH /recruitment/admin/categories/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la categoría.' });
  }
});

router.delete('/admin/categories/:id', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const linked = await db
      .select({ value: count() })
      .from(recruitmentQuestions)
      .where(eq(recruitmentQuestions.categoryId, req.params.id));

    if (Number(linked[0]?.value || 0) > 0) {
      return res.status(409).json({
        error: 'Esta categoría tiene preguntas asociadas. Desactívala o reasigna sus preguntas primero.',
      });
    }
    await db.delete(recruitmentCategories).where(eq(recruitmentCategories.id, req.params.id));
    res.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /recruitment/admin/categories/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la categoría.' });
  }
});

router.get('/admin/questions', requireRole(['SUPERADMIN', 'ADMIN']), async (req, res) => {
  try {
    const categoryId = String(req.query.categoryId || 'ALL');
    const roleScope = String(req.query.roleScope || 'ALL');
    const questionType = String(req.query.questionType || 'ALL');
    const difficulty = String(req.query.difficulty || 'ALL');

    const [questions, categories] = await Promise.all([
      db.select().from(recruitmentQuestions).orderBy(desc(recruitmentQuestions.createdAt)),
      db
        .select()
        .from(recruitmentCategories)
        .orderBy(recruitmentCategories.displayOrder, recruitmentCategories.name),
    ]);

    const catMap = new Map(categories.map((c) => [c.id, c.name]));
    const filtered = questions.filter((q) => {
      if (categoryId !== 'ALL' && q.categoryId !== categoryId) return false;
      if (roleScope !== 'ALL' && q.roleScope !== roleScope) return false;
      if (questionType !== 'ALL' && q.questionType !== questionType) return false;
      if (difficulty !== 'ALL' && q.difficulty !== difficulty) return false;
      return true;
    });

    res.json({
      questions: filtered.map((q) => ({
        ...q,
        categoryName: catMap.get(q.categoryId) || 'Sin categoría',
      })),
    });
  } catch (error) {
    console.error('GET /recruitment/admin/questions error:', error);
    res.status(500).json({ error: 'No se pudo cargar el banco privado de preguntas.' });
  }
});

router.post('/admin/questions', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const categoryId = String(req.body.categoryId || '');
    const roleScope = ['BOTH', 'MODERATOR', 'ADMIN'].includes(String(req.body.roleScope))
      ? String(req.body.roleScope)
      : 'BOTH';
    const questionType = String(req.body.questionType || 'SINGLE_CHOICE');
    const difficulty = ['BASIC', 'INTERMEDIATE', 'ADVANCED'].includes(String(req.body.difficulty))
      ? String(req.body.difficulty)
      : 'INTERMEDIATE';
    const prompt = String(req.body.prompt || '').trim();
    const scenarioContext = String(req.body.scenarioContext || '').trim();
    const options = Array.isArray(req.body.options) ? req.body.options : [];
    const correctOptionIds = Array.isArray(req.body.correctOptionIds)
      ? req.body.correctOptionIds.map(String)
      : [];
    const evaluationRubric = String(req.body.evaluationRubric || '').trim();
    const explanation = String(req.body.explanation || '').trim();
    const points = Math.max(1, Math.min(100, Number(req.body.points || 10)));
    const isMandatory = Boolean(req.body.isMandatory);
    const isActive = req.body.isActive !== false;

    if (!categoryId || !prompt) {
      return res.status(400).json({ error: 'Categoría y enunciado son obligatorios.' });
    }
    if (
      ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE'].includes(questionType) &&
      (options.length < 2 || correctOptionIds.length === 0)
    ) {
      return res.status(400).json({
        error: 'Las preguntas tipo test o verdadero/falso requieren opciones y al menos una respuesta correcta.',
      });
    }

    const [created] = await db
      .insert(recruitmentQuestions)
      .values({
        categoryId,
        roleScope,
        questionType,
        difficulty,
        prompt,
        scenarioContext,
        options,
        correctOptionIds,
        evaluationRubric,
        explanation,
        points,
        isMandatory,
        isActive,
        createdBy: req.profile!.id,
      })
      .returning();

    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'RECRUITMENT_QUESTION_CREATED',
      targetType: 'RECRUITMENT_QUESTION',
      targetId: created.id,
      metadata: { questionType, roleScope, difficulty },
      req,
    });

    res.status(201).json({ question: created });
  } catch (error) {
    console.error('POST /recruitment/admin/questions error:', error);
    res.status(500).json({ error: 'No se pudo crear la pregunta.' });
  }
});

router.patch('/admin/questions/:id', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const [existing] = await db
      .select()
      .from(recruitmentQuestions)
      .where(eq(recruitmentQuestions.id, req.params.id))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Pregunta no encontrada.' });

    const [updated] = await db
      .update(recruitmentQuestions)
      .set({
        categoryId: req.body.categoryId ? String(req.body.categoryId) : existing.categoryId,
        roleScope: ['BOTH', 'MODERATOR', 'ADMIN'].includes(String(req.body.roleScope))
          ? String(req.body.roleScope)
          : existing.roleScope,
        questionType: req.body.questionType ? String(req.body.questionType) : existing.questionType,
        difficulty: ['BASIC', 'INTERMEDIATE', 'ADVANCED'].includes(String(req.body.difficulty))
          ? String(req.body.difficulty)
          : existing.difficulty,
        prompt: req.body.prompt !== undefined ? String(req.body.prompt).trim() : existing.prompt,
        scenarioContext:
          req.body.scenarioContext !== undefined
            ? String(req.body.scenarioContext).trim()
            : existing.scenarioContext,
        options: Array.isArray(req.body.options) ? req.body.options : existing.options,
        correctOptionIds: Array.isArray(req.body.correctOptionIds)
          ? req.body.correctOptionIds.map(String)
          : existing.correctOptionIds,
        evaluationRubric:
          req.body.evaluationRubric !== undefined
            ? String(req.body.evaluationRubric).trim()
            : existing.evaluationRubric,
        explanation:
          req.body.explanation !== undefined
            ? String(req.body.explanation).trim()
            : existing.explanation,
        points:
          req.body.points !== undefined
            ? Math.max(1, Math.min(100, Number(req.body.points)))
            : existing.points,
        isMandatory:
          req.body.isMandatory !== undefined ? Boolean(req.body.isMandatory) : existing.isMandatory,
        isActive: req.body.isActive !== undefined ? Boolean(req.body.isActive) : existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(recruitmentQuestions.id, existing.id))
      .returning();

    res.json({ question: updated });
  } catch (error) {
    console.error('PATCH /recruitment/admin/questions/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la pregunta.' });
  }
});

router.delete('/admin/questions/:id', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const used = await db
      .select({ value: count() })
      .from(recruitmentAttemptAnswers)
      .where(eq(recruitmentAttemptAnswers.questionId, req.params.id));

    if (Number(used[0]?.value || 0) > 0) {
      // Preserve historical attempt integrity by deactivating if already used in an attempt
      const [deactivated] = await db
        .update(recruitmentQuestions)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(recruitmentQuestions.id, req.params.id))
        .returning();
      return res.json({
        deactivatedOnly: true,
        question: deactivated,
        message: 'La pregunta ya forma parte de intentos históricos, por lo que se ha desactivado para conservar los resultados.',
      });
    }

    await db.delete(recruitmentQuestions).where(eq(recruitmentQuestions.id, req.params.id));
    res.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /recruitment/admin/questions/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la pregunta.' });
  }
});

router.get('/admin/exams', requireRole(['SUPERADMIN', 'ADMIN']), async (_req, res) => {
  try {
    const examsList = await db
      .select()
      .from(recruitmentExams)
      .orderBy(recruitmentExams.targetRole, desc(recruitmentExams.createdAt));
    res.json({ exams: examsList });
  } catch (error) {
    console.error('GET /recruitment/admin/exams error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los exámenes.' });
  }
});

router.post('/admin/exams', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const title = String(req.body.title || '').trim();
    const targetRole = String(req.body.targetRole || 'MODERATOR').toUpperCase();
    if (!title || !['MODERATOR', 'ADMIN'].includes(targetRole)) {
      return res.status(400).json({ error: 'Título y puesto válido son obligatorios.' });
    }

    const [created] = await db
      .insert(recruitmentExams)
      .values({
        title,
        description: String(req.body.description || '').trim(),
        targetRole,
        isActive: req.body.isActive !== false,
        questionCount: Math.max(1, Math.min(100, Number(req.body.questionCount || 15))),
        durationMinutes: Math.max(5, Math.min(240, Number(req.body.durationMinutes || 40))),
        passingScorePercent: Math.max(10, Math.min(100, Number(req.body.passingScorePercent || 75))),
        maxAttempts: Math.max(1, Math.min(10, Number(req.body.maxAttempts || 2))),
        difficultyMix: req.body.difficultyMix || { BASIC: 30, INTERMEDIATE: 45, ADVANCED: 25 },
        requiredCategoryIds: Array.isArray(req.body.requiredCategoryIds)
          ? req.body.requiredCategoryIds.map(String)
          : [],
        mandatoryQuestionIds: Array.isArray(req.body.mandatoryQuestionIds)
          ? req.body.mandatoryQuestionIds.map(String)
          : [],
        randomizeQuestions: req.body.randomizeQuestions !== false,
        randomizeOptions: req.body.randomizeOptions !== false,
        requireManualReview: req.body.requireManualReview !== false,
        instructions: String(req.body.instructions || '').trim(),
        createdBy: req.profile!.id,
      })
      .returning();

    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'RECRUITMENT_EXAM_CREATED',
      targetType: 'RECRUITMENT_EXAM',
      targetId: created.id,
      metadata: { title, targetRole },
      req,
    });

    res.status(201).json({ exam: created });
  } catch (error) {
    console.error('POST /recruitment/admin/exams error:', error);
    res.status(500).json({ error: 'No se pudo crear el examen.' });
  }
});

router.patch('/admin/exams/:id', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const [existing] = await db
      .select()
      .from(recruitmentExams)
      .where(eq(recruitmentExams.id, req.params.id))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Examen no encontrado.' });

    const [updated] = await db
      .update(recruitmentExams)
      .set({
        title: req.body.title !== undefined ? String(req.body.title).trim() : existing.title,
        description:
          req.body.description !== undefined
            ? String(req.body.description).trim()
            : existing.description,
        targetRole: ['MODERATOR', 'ADMIN'].includes(String(req.body.targetRole))
          ? String(req.body.targetRole)
          : existing.targetRole,
        isActive: req.body.isActive !== undefined ? Boolean(req.body.isActive) : existing.isActive,
        questionCount:
          req.body.questionCount !== undefined
            ? Math.max(1, Math.min(100, Number(req.body.questionCount)))
            : existing.questionCount,
        durationMinutes:
          req.body.durationMinutes !== undefined
            ? Math.max(5, Math.min(240, Number(req.body.durationMinutes)))
            : existing.durationMinutes,
        passingScorePercent:
          req.body.passingScorePercent !== undefined
            ? Math.max(10, Math.min(100, Number(req.body.passingScorePercent)))
            : existing.passingScorePercent,
        maxAttempts:
          req.body.maxAttempts !== undefined
            ? Math.max(1, Math.min(10, Number(req.body.maxAttempts)))
            : existing.maxAttempts,
        difficultyMix: req.body.difficultyMix || existing.difficultyMix,
        requiredCategoryIds: Array.isArray(req.body.requiredCategoryIds)
          ? req.body.requiredCategoryIds.map(String)
          : existing.requiredCategoryIds,
        mandatoryQuestionIds: Array.isArray(req.body.mandatoryQuestionIds)
          ? req.body.mandatoryQuestionIds.map(String)
          : existing.mandatoryQuestionIds,
        randomizeQuestions:
          req.body.randomizeQuestions !== undefined
            ? Boolean(req.body.randomizeQuestions)
            : existing.randomizeQuestions,
        randomizeOptions:
          req.body.randomizeOptions !== undefined
            ? Boolean(req.body.randomizeOptions)
            : existing.randomizeOptions,
        requireManualReview:
          req.body.requireManualReview !== undefined
            ? Boolean(req.body.requireManualReview)
            : existing.requireManualReview,
        instructions:
          req.body.instructions !== undefined
            ? String(req.body.instructions).trim()
            : existing.instructions,
        updatedAt: new Date(),
      })
      .where(eq(recruitmentExams.id, existing.id))
      .returning();

    res.json({ exam: updated });
  } catch (error) {
    console.error('PATCH /recruitment/admin/exams/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el examen.' });
  }
});

router.delete('/admin/exams/:id', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const used = await db
      .select({ value: count() })
      .from(recruitmentExamAttempts)
      .where(eq(recruitmentExamAttempts.examId, req.params.id));

    if (Number(used[0]?.value || 0) > 0) {
      const [deactivated] = await db
        .update(recruitmentExams)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(recruitmentExams.id, req.params.id))
        .returning();
      return res.json({
        deactivatedOnly: true,
        exam: deactivated,
        message: 'El examen ya tiene intentos registrados; se ha desactivado sin borrar el historial.',
      });
    }
    await db.delete(recruitmentExams).where(eq(recruitmentExams.id, req.params.id));
    res.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /recruitment/admin/exams/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar el examen.' });
  }
});

router.get('/admin/settings', requireRole(['SUPERADMIN', 'ADMIN']), async (_req, res) => {
  try {
    const [settings, perms, moderators] = await Promise.all([
      getOrCreateRecruitmentSettings(),
      db.select().from(recruitmentReviewerPermissions),
      db
        .select({
          id: profiles.id,
          displayName: profiles.displayName,
          username: profiles.username,
          email: profiles.email,
        })
        .from(profiles)
        .where(eq(profiles.role, 'MODERATOR')),
    ]);

    const modMap = new Map(moderators.map((m) => [m.id, m]));
    res.json({
      settings,
      moderatorPermissions: perms.map((p) => ({
        ...p,
        moderator: modMap.get(p.userId) || null,
      })),
      availableModerators: moderators,
    });
  } catch (error) {
    console.error('GET /recruitment/admin/settings error:', error);
    res.status(500).json({ error: 'No se pudo cargar la configuración de selección.' });
  }
});

router.patch('/admin/settings', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const existing = await getOrCreateRecruitmentSettings();
    const [updated] = await db
      .update(staffRecruitmentSettings)
      .set({
        recruitmentEnabled:
          req.body.recruitmentEnabled !== undefined
            ? Boolean(req.body.recruitmentEnabled)
            : existing.recruitmentEnabled,
        moderatorApplicationsEnabled:
          req.body.moderatorApplicationsEnabled !== undefined
            ? Boolean(req.body.moderatorApplicationsEnabled)
            : existing.moderatorApplicationsEnabled,
        adminApplicationsEnabled:
          req.body.adminApplicationsEnabled !== undefined
            ? Boolean(req.body.adminApplicationsEnabled)
            : existing.adminApplicationsEnabled,
        minAccountAgeDaysModerator: Math.max(
          0,
          Number(req.body.minAccountAgeDaysModerator ?? existing.minAccountAgeDaysModerator)
        ),
        minAccountAgeDaysAdmin: Math.max(
          0,
          Number(req.body.minAccountAgeDaysAdmin ?? existing.minAccountAgeDaysAdmin)
        ),
        minLevelModerator: Math.max(1, Number(req.body.minLevelModerator ?? existing.minLevelModerator)),
        minLevelAdmin: Math.max(1, Number(req.body.minLevelAdmin ?? existing.minLevelAdmin)),
        requireOnboardingCompleted:
          req.body.requireOnboardingCompleted !== undefined
            ? Boolean(req.body.requireOnboardingCompleted)
            : existing.requireOnboardingCompleted,
        requireEmailVerified:
          req.body.requireEmailVerified !== undefined
            ? Boolean(req.body.requireEmailVerified)
            : existing.requireEmailVerified,
        cooldownDaysAfterRejection: Math.max(
          0,
          Number(req.body.cooldownDaysAfterRejection ?? existing.cooldownDaysAfterRejection)
        ),
        extraRequirementsNote:
          req.body.extraRequirementsNote !== undefined
            ? String(req.body.extraRequirementsNote).trim()
            : existing.extraRequirementsNote,
        updatedBy: req.profile!.id,
        updatedAt: new Date(),
      })
      .where(eq(staffRecruitmentSettings.id, 'default'))
      .returning();

    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'RECRUITMENT_SETTINGS_UPDATED',
      targetType: 'RECRUITMENT_SETTINGS',
      targetId: 'default',
      metadata: {
        recruitmentEnabled: updated.recruitmentEnabled,
        moderatorApplicationsEnabled: updated.moderatorApplicationsEnabled,
        adminApplicationsEnabled: updated.adminApplicationsEnabled,
      },
      req,
    });

    res.json({ settings: updated });
  } catch (error) {
    console.error('PATCH /recruitment/admin/settings error:', error);
    res.status(500).json({ error: 'No se pudo guardar la configuración.' });
  }
});

router.post(
  '/admin/reviewer-permissions',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const userId = String(req.body.userId || '');
      const [target] = await db.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
      if (!target || target.role !== 'MODERATOR') {
        return res.status(400).json({ error: 'Solo puedes conceder este permiso a un MODERATOR.' });
      }

      const [saved] = await db
        .insert(recruitmentReviewerPermissions)
        .values({
          userId,
          canViewApplications: req.body.canViewApplications !== false,
          canGradeAttempts: Boolean(req.body.canGradeAttempts),
          canEditAcademy: Boolean(req.body.canEditAcademy),
          grantedBy: req.profile!.id,
          note: String(req.body.note || '').trim(),
        })
        .onConflictDoUpdate({
          target: recruitmentReviewerPermissions.userId,
          set: {
            canViewApplications: req.body.canViewApplications !== false,
            canGradeAttempts: Boolean(req.body.canGradeAttempts),
            canEditAcademy: Boolean(req.body.canEditAcademy),
            grantedBy: req.profile!.id,
            note: String(req.body.note || '').trim(),
          },
        })
        .returning();

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'RECRUITMENT_REVIEWER_PERM_GRANTED',
        targetType: 'USER',
        targetId: userId,
        metadata: {
          canViewApplications: saved.canViewApplications,
          canGradeAttempts: saved.canGradeAttempts,
          canEditAcademy: saved.canEditAcademy,
        },
        req,
      });

      res.json({ permission: saved });
    } catch (error) {
      console.error('POST /recruitment/admin/reviewer-permissions error:', error);
      res.status(500).json({ error: 'No se pudo asignar el permiso al moderador.' });
    }
  }
);

router.delete(
  '/admin/reviewer-permissions/:userId',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      await db
        .delete(recruitmentReviewerPermissions)
        .where(eq(recruitmentReviewerPermissions.userId, req.params.userId));

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'RECRUITMENT_REVIEWER_PERM_REVOKED',
        targetType: 'USER',
        targetId: req.params.userId,
        metadata: {},
        req,
      });

      res.json({ revoked: true });
    } catch (error) {
      console.error('DELETE /recruitment/admin/reviewer-permissions/:userId error:', error);
      res.status(500).json({ error: 'No se pudo revocar el permiso.' });
    }
  }
);

router.get('/admin/results', ensureRecruitmentReviewer, async (_req, res) => {
  try {
    const [attempts, allProfiles, examsList] = await Promise.all([
      db.select().from(recruitmentExamAttempts).orderBy(desc(recruitmentExamAttempts.createdAt)),
      db
        .select({
          id: profiles.id,
          displayName: profiles.displayName,
          username: profiles.username,
          email: profiles.email,
        })
        .from(profiles),
      db.select({ id: recruitmentExams.id, title: recruitmentExams.title }).from(recruitmentExams),
    ]);

    const profMap = new Map(allProfiles.map((p) => [p.id, p]));
    const examMap = new Map(examsList.map((e) => [e.id, e.title]));

    res.json({
      attempts: attempts.map((a) => ({
        id: a.id,
        applicationId: a.applicationId,
        examId: a.examId,
        examTitle: examMap.get(a.examId) || 'Examen MyStudent',
        userId: a.userId,
        candidateName: profMap.get(a.userId)?.displayName || 'Estudiante',
        candidateUsername: profMap.get(a.userId)?.username || null,
        targetRole: a.targetRole,
        attemptNumber: a.attemptNumber,
        status: a.status,
        evaluationStatus: a.evaluationStatus,
        objectiveScore: a.objectiveScore,
        objectiveMaxScore: a.objectiveMaxScore,
        manualScore: a.manualScore,
        manualMaxScore: a.manualMaxScore,
        totalScore: a.totalScore,
        maxScore: a.maxScore,
        percentage: a.percentage,
        passedThreshold: a.passedThreshold,
        timeSpentSeconds: a.timeSpentSeconds,
        startedAt: a.startedAt,
        submittedAt: a.submittedAt,
        categoryBreakdown: a.categoryBreakdown,
      })),
    });
  } catch (error) {
    console.error('GET /recruitment/admin/results error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los resultados.' });
  }
});

router.get('/admin/history', ensureRecruitmentReviewer, async (_req, res) => {
  try {
    const [decisions, logs, allProfiles] = await Promise.all([
      db.select().from(recruitmentDecisions).orderBy(desc(recruitmentDecisions.createdAt)).limit(120),
      db
        .select()
        .from(adminLogs)
        .orderBy(desc(adminLogs.createdAt))
        .limit(120),
      db.select({ id: profiles.id, displayName: profiles.displayName }).from(profiles),
    ]);

    const profMap = new Map(allProfiles.map((p) => [p.id, p.displayName]));
    const recruitmentLogs = logs.filter((l) => l.action.startsWith('RECRUITMENT_'));

    res.json({
      decisions: decisions.map((d) => ({
        ...d,
        actorName: d.actorId ? profMap.get(d.actorId) || 'Staff' : 'Sistema',
      })),
      auditLogs: recruitmentLogs.map((l) => ({
        ...l,
        actorName: profMap.get(l.actorId) || 'Staff',
      })),
    });
  } catch (error) {
    console.error('GET /recruitment/admin/history error:', error);
    res.status(500).json({ error: 'No se pudo cargar el historial de selección.' });
  }
});

// Keep explicit role guard reference so TS sees usage clearly
void isAdminRole;

export default router;
