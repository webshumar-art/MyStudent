import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Eye,
  FileCheck2,
  FolderTree,
  History,
  Plus,
  Settings,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import {
  APPLICATION_STATUS_LABELS,
  DIFFICULTY_LABELS,
  QUESTION_TYPE_LABELS,
  type QuestionDifficulty,
  type QuestionType,
  type RecruitmentRole,
} from '../recruitment/types.ts';

type SubTab =
  | 'applications'
  | 'exams'
  | 'questions'
  | 'categories'
  | 'settings'
  | 'results'
  | 'history'
  | 'stats';

interface OverviewStats {
  permissions: {
    canAccessPanel: boolean;
    isFullAdmin: boolean;
    canViewApplications: boolean;
    canGradeAttempts: boolean;
  };
  stats: {
    applicationsReceived: number;
    applicationsAccepted: number;
    applicationsRejected: number;
    applicationsPending: number;
    moderatorApplications: number;
    adminApplications: number;
    examsCompleted: number;
    pendingManualReviews: number;
    examPassRatePercent: number;
    avgEvaluationMinutes: number;
    totalQuestions: number;
    totalCategories: number;
    totalExams: number;
  };
}

interface AdminApplicationRow {
  id: string;
  userId: string;
  applicantUsername: string;
  targetRole: RecruitmentRole;
  status: string;
  submittedAt: string | null;
  assignedRoleAt: string | null;
  updatedAt: string;
  candidate: {
    id: string;
    displayName: string;
    username: string | null;
    email: string;
    role: string;
    status: string;
    level: number;
  } | null;
  attemptsCount: number;
  latestAttempt: {
    id: string;
    status: string;
    evaluationStatus: string;
    percentage: number;
    totalScore: number;
    maxScore: number;
    passedThreshold: boolean;
    timeSpentSeconds: number;
  } | null;
}

interface CategoryRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  roleScope: 'BOTH' | 'MODERATOR' | 'ADMIN';
  displayOrder: number;
  isActive: boolean;
}

interface QuestionRow {
  id: string;
  categoryId: string;
  categoryName?: string;
  roleScope: 'BOTH' | 'MODERATOR' | 'ADMIN';
  questionType: QuestionType;
  difficulty: QuestionDifficulty;
  prompt: string;
  scenarioContext: string;
  options: Array<{ id: string; text: string }>;
  correctOptionIds: string[];
  evaluationRubric: string;
  explanation: string;
  points: number;
  isMandatory: boolean;
  isActive: boolean;
}

interface ExamRow {
  id: string;
  title: string;
  description: string;
  targetRole: RecruitmentRole;
  isActive: boolean;
  questionCount: number;
  durationMinutes: number;
  passingScorePercent: number;
  maxAttempts: number;
  difficultyMix: { BASIC: number; INTERMEDIATE: number; ADVANCED: number };
  requiredCategoryIds: string[];
  mandatoryQuestionIds: string[];
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  requireManualReview: boolean;
  instructions: string;
}

interface ResultAttemptRow {
  id: string;
  applicationId: string;
  examTitle: string;
  candidateName: string;
  candidateUsername: string | null;
  targetRole: RecruitmentRole;
  attemptNumber: number;
  status: string;
  evaluationStatus: string;
  objectiveScore: number;
  objectiveMaxScore: number;
  manualScore: number;
  manualMaxScore: number;
  totalScore: number;
  maxScore: number;
  percentage: number;
  passedThreshold: boolean;
  timeSpentSeconds: number;
  submittedAt: string | null;
}

interface ApplicationDetailPayload {
  application: AdminApplicationRow & {
    motivation: string;
    priorExperience: string;
    availability: string;
    platformKnowledge: string;
    handledSituations: string;
    readinessReasons: string;
    publicResolutionNote: string;
  };
  candidate: {
    id: string;
    displayName: string;
    username: string | null;
    email: string;
    role: string;
    status: string;
    level: number;
    xp: number;
    streakDays: number;
    createdAt: string;
  } | null;
  trainingProgress?: Array<{
    moduleId: string;
    title: string;
    targetRole: string;
    status: string;
    completedAt: string | null;
  }>;
  attempts: Array<{
    id: string;
    attemptNumber: number;
    status: string;
    evaluationStatus: string;
    objectiveScore: number;
    objectiveMaxScore: number;
    manualScore: number;
    manualMaxScore: number;
    totalScore: number;
    maxScore: number;
    percentage: number;
    passedThreshold: boolean;
    timeSpentSeconds: number;
    questionSnapshot: Array<{
      questionId: string;
      orderIndex: number;
      categoryName: string;
      questionType: QuestionType;
      prompt: string;
      scenarioContext: string;
      options: Array<{ id: string; text: string }>;
      points: number;
    }>;
    answers: Array<{
      questionId: string;
      selectedOptionIds: string[];
      textAnswer: string;
      isCorrect: boolean | null;
      pointsEarned: number;
      maxPoints: number;
      gradingStatus: string;
      reviewerFeedback: string;
      correctOptionIds: string[];
      evaluationRubric: string;
      explanation: string;
    }>;
  }>;
  decisions: Array<{
    id: string;
    actorName: string;
    actorRole: string;
    decisionType: string;
    previousStatus: string | null;
    newStatus: string | null;
    internalObservation: string;
    candidateMessage: string;
    createdAt: string;
  }>;
}

export function AdminRecruitmentPanel() {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const isSuperAdmin = profile?.role === 'SUPERADMIN';

  const [subTab, setSubTab] = useState<SubTab>('applications');
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<OverviewStats | null>(null);

  // 1. Applications
  const [apps, setApps] = useState<AdminApplicationRow[]>([]);
  const [appStatusFilter, setAppStatusFilter] = useState('ALL');
  const [appRoleFilter, setAppRoleFilter] = useState('ALL');
  const [detailModal, setDetailModal] = useState<ApplicationDetailPayload | null>(null);
  const [manualGrades, setManualGrades] = useState<
    Record<string, { pointsEarned: number; reviewerFeedback: string }>
  >({});
  const [decisionInternalNote, setDecisionInternalNote] = useState('');
  const [decisionCandidateMsg, setDecisionCandidateMsg] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  // 2. Categories & 3. Question Bank & 4. Exams
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [qCatFilter, setQCatFilter] = useState('ALL');
  const [qRoleFilter, setQRoleFilter] = useState('ALL');
  const [qTypeFilter, setQTypeFilter] = useState('ALL');
  const [exams, setExams] = useState<ExamRow[]>([]);

  // Modals for Question / Category / Exam editing
  const [questionModalOpen, setQuestionModalOpen] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [qForm, setQForm] = useState<{
    categoryId: string;
    roleScope: 'BOTH' | 'MODERATOR' | 'ADMIN';
    questionType: QuestionType;
    difficulty: QuestionDifficulty;
    prompt: string;
    scenarioContext: string;
    options: Array<{ id: string; text: string }>;
    correctOptionIds: string[];
    evaluationRubric: string;
    explanation: string;
    points: number;
    isMandatory: boolean;
    isActive: boolean;
  }>({
    categoryId: '',
    roleScope: 'BOTH',
    questionType: 'SINGLE_CHOICE',
    difficulty: 'INTERMEDIATE',
    prompt: '',
    scenarioContext: '',
    options: [
      { id: 'a', text: '' },
      { id: 'b', text: '' },
      { id: 'c', text: '' },
      { id: 'd', text: '' },
    ],
    correctOptionIds: ['a'],
    evaluationRubric: '',
    explanation: '',
    points: 10,
    isMandatory: false,
    isActive: true,
  });

  const [catFormName, setCatFormName] = useState('');
  const [catFormDesc, setCatFormDesc] = useState('');
  const [catFormScope, setCatFormScope] = useState<'BOTH' | 'MODERATOR' | 'ADMIN'>('BOTH');

  const [examModalOpen, setExamModalOpen] = useState(false);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [examForm, setExamForm] = useState<{
    title: string;
    description: string;
    targetRole: RecruitmentRole;
    isActive: boolean;
    questionCount: number;
    durationMinutes: number;
    passingScorePercent: number;
    maxAttempts: number;
    difficultyMix: { BASIC: number; INTERMEDIATE: number; ADVANCED: number };
    requiredCategoryIds: string[];
    mandatoryQuestionIds: string[];
    randomizeQuestions: boolean;
    randomizeOptions: boolean;
    requireManualReview: boolean;
    instructions: string;
  }>({
    title: '',
    description: '',
    targetRole: 'MODERATOR',
    isActive: true,
    questionCount: 12,
    durationMinutes: 35,
    passingScorePercent: 75,
    maxAttempts: 2,
    difficultyMix: { BASIC: 30, INTERMEDIATE: 45, ADVANCED: 25 },
    requiredCategoryIds: [],
    mandatoryQuestionIds: [],
    randomizeQuestions: true,
    randomizeOptions: true,
    requireManualReview: true,
    instructions: '',
  });

  // 5. Settings & Moderator Reviewer Permissions
  const [settingsForm, setSettingsForm] = useState<any>(null);
  const [modPermissions, setModPermissions] = useState<any[]>([]);
  const [availableMods, setAvailableMods] = useState<any[]>([]);
  const [selectedModId, setSelectedModId] = useState('');
  const [modCanGrade, setModCanGrade] = useState(false);

  // 6. Results & 7. History
  const [resultsList, setResultsList] = useState<ResultAttemptRow[]>([]);
  const [historyData, setHistoryData] = useState<{
    decisions: any[];
    auditLogs: any[];
  }>({ decisions: [], auditLogs: [] });

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiFetch<OverviewStats>('/api/recruitment/admin/overview');
      setOverview(res);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No tienes acceso a Selección de personal.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadApplications = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (appStatusFilter !== 'ALL') qs.set('status', appStatusFilter);
      if (appRoleFilter !== 'ALL') qs.set('role', appRoleFilter);
      const res = await apiFetch<{ applications: AdminApplicationRow[] }>(
        `/api/recruitment/admin/applications?${qs.toString()}`
      );
      setApps(res.applications || []);
    } catch {
      showToast('No se pudieron cargar las candidaturas.', 'error');
    }
  }, [appRoleFilter, appStatusFilter, showToast]);

  const loadBankAndCategories = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (qCatFilter !== 'ALL') qs.set('categoryId', qCatFilter);
      if (qRoleFilter !== 'ALL') qs.set('roleScope', qRoleFilter);
      if (qTypeFilter !== 'ALL') qs.set('questionType', qTypeFilter);

      const [catsRes, qRes] = await Promise.all([
        apiFetch<{ categories: CategoryRow[] }>('/api/recruitment/admin/categories'),
        apiFetch<{ questions: QuestionRow[] }>(`/api/recruitment/admin/questions?${qs.toString()}`),
      ]);
      setCategories(catsRes.categories || []);
      setQuestions(qRes.questions || []);
    } catch {
      showToast('No se pudo cargar el banco privado de preguntas.', 'error');
    }
  }, [qCatFilter, qRoleFilter, qTypeFilter, showToast]);

  const loadExams = useCallback(async () => {
    try {
      const [examsRes, catsRes, qRes] = await Promise.all([
        apiFetch<{ exams: ExamRow[] }>('/api/recruitment/admin/exams'),
        apiFetch<{ categories: CategoryRow[] }>('/api/recruitment/admin/categories'),
        apiFetch<{ questions: QuestionRow[] }>('/api/recruitment/admin/questions'),
      ]);
      setExams(examsRes.exams || []);
      setCategories(catsRes.categories || []);
      setQuestions(qRes.questions || []);
    } catch {
      showToast('No se pudieron cargar los exámenes.', 'error');
    }
  }, [showToast]);

  const loadSettings = useCallback(async () => {
    try {
      const res = await apiFetch<{
        settings: any;
        moderatorPermissions: any[];
        availableModerators: any[];
      }>('/api/recruitment/admin/settings');
      setSettingsForm(res.settings);
      setModPermissions(res.moderatorPermissions || []);
      setAvailableMods(res.availableModerators || []);
    } catch {
      showToast('No se pudo cargar la configuración de selección.', 'error');
    }
  }, [showToast]);

  const loadResults = useCallback(async () => {
    try {
      const res = await apiFetch<{ attempts: ResultAttemptRow[] }>('/api/recruitment/admin/results');
      setResultsList(res.attempts || []);
    } catch {
      showToast('No se pudieron cargar los resultados.', 'error');
    }
  }, [showToast]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await apiFetch<{ decisions: any[]; auditLogs: any[] }>(
        '/api/recruitment/admin/history'
      );
      setHistoryData({ decisions: res.decisions || [], auditLogs: res.auditLogs || [] });
    } catch {
      showToast('No se pudo cargar el historial.', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!overview?.permissions.canAccessPanel) return;
    if (subTab === 'applications') void loadApplications();
    if (subTab === 'questions' || subTab === 'categories') void loadBankAndCategories();
    if (subTab === 'exams') void loadExams();
    if (subTab === 'settings') void loadSettings();
    if (subTab === 'results') void loadResults();
    if (subTab === 'history') void loadHistory();
    if (subTab === 'stats') void loadOverview();
  }, [
    subTab,
    overview?.permissions.canAccessPanel,
    loadApplications,
    loadBankAndCategories,
    loadExams,
    loadSettings,
    loadResults,
    loadHistory,
    loadOverview,
  ]);

  const openApplicationDetail = async (applicationId: string) => {
    try {
      const data = await apiFetch<ApplicationDetailPayload>(
        `/api/recruitment/admin/applications/${applicationId}`
      );
      setDetailModal(data);
      const initialGrades: Record<string, { pointsEarned: number; reviewerFeedback: string }> = {};
      for (const att of data.attempts) {
        for (const a of att.answers) {
          initialGrades[`${att.id}:${a.questionId}`] = {
            pointsEarned: a.pointsEarned || 0,
            reviewerFeedback: a.reviewerFeedback || '',
          };
        }
      }
      setManualGrades(initialGrades);
      setDecisionInternalNote('');
      setDecisionCandidateMsg('');
    } catch {
      showToast('No se pudo cargar el expediente de la candidatura.', 'error');
    }
  };

  const saveAttemptManualGrading = async (attemptId: string) => {
    if (!detailModal) return;
    const att = detailModal.attempts.find((a) => a.id === attemptId);
    if (!att) return;

    const grades = att.answers
      .filter((a) => a.gradingStatus !== 'AUTO_GRADED')
      .map((a) => {
        const key = `${attemptId}:${a.questionId}`;
        const g = manualGrades[key];
        return {
          questionId: a.questionId,
          pointsEarned: Number(g?.pointsEarned ?? a.pointsEarned ?? 0),
          reviewerFeedback: g?.reviewerFeedback ?? a.reviewerFeedback ?? '',
        };
      });

    if (grades.length === 0) {
      showToast('Este intento no tiene preguntas abiertas pendientes.', 'info');
      return;
    }

    setBusyAction(true);
    try {
      await apiFetch(`/api/recruitment/admin/attempts/${attemptId}/grade`, {
        method: 'POST',
        body: JSON.stringify({ grades }),
      });
      showToast('Corrección manual guardada y calificación recalculada.', 'success');
      await openApplicationDetail(detailModal.application.id);
      void loadApplications();
      void loadResults();
      void loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al guardar corrección.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const submitDecision = async (
    decision: 'APPROVE' | 'REJECT' | 'INTERVIEW_REQUEST' | 'HOLD_PENDING' | 'INTERNAL_NOTE'
  ) => {
    if (!detailModal) return;
    setBusyAction(true);
    try {
      await apiFetch(`/api/recruitment/admin/applications/${detailModal.application.id}/decision`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          internalObservation: decisionInternalNote,
          candidateMessage: decisionCandidateMsg,
        }),
      });
      showToast('Decisión administrativa registrada.', 'success');
      await openApplicationDetail(detailModal.application.id);
      void loadApplications();
      void loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo registrar la decisión.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const assignOfficialRole = async () => {
    if (!detailModal) return;
    setBusyAction(true);
    try {
      await apiFetch(
        `/api/recruitment/admin/applications/${detailModal.application.id}/assign-role`,
        {
          method: 'POST',
          body: JSON.stringify({ role: detailModal.application.targetRole }),
        }
      );
      showToast(
        `Rol ${detailModal.application.targetRole} asignado y auditado oficialmente.`,
        'success'
      );
      await openApplicationDetail(detailModal.application.id);
      void loadApplications();
      void loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo asignar el rol.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const openCreateQuestion = () => {
    setEditingQuestionId(null);
    setQForm({
      categoryId: categories[0]?.id || '',
      roleScope: 'BOTH',
      questionType: 'SINGLE_CHOICE',
      difficulty: 'INTERMEDIATE',
      prompt: '',
      scenarioContext: '',
      options: [
        { id: 'a', text: '' },
        { id: 'b', text: '' },
        { id: 'c', text: '' },
        { id: 'd', text: '' },
      ],
      correctOptionIds: ['a'],
      evaluationRubric: '',
      explanation: '',
      points: 10,
      isMandatory: false,
      isActive: true,
    });
    setQuestionModalOpen(true);
  };

  const openEditQuestion = (q: QuestionRow) => {
    setEditingQuestionId(q.id);
    setQForm({
      categoryId: q.categoryId,
      roleScope: q.roleScope,
      questionType: q.questionType,
      difficulty: q.difficulty,
      prompt: q.prompt,
      scenarioContext: q.scenarioContext || '',
      options:
        q.options && q.options.length > 0
          ? q.options
          : [
              { id: 'a', text: '' },
              { id: 'b', text: '' },
            ],
      correctOptionIds: q.correctOptionIds || [],
      evaluationRubric: q.evaluationRubric || '',
      explanation: q.explanation || '',
      points: q.points,
      isMandatory: q.isMandatory,
      isActive: q.isActive,
    });
    setQuestionModalOpen(true);
  };

  const saveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const isObjective = ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE'].includes(
      qForm.questionType
    );
    const cleanedOpts =
      qForm.questionType === 'TRUE_FALSE'
        ? [
            { id: 't', text: 'Verdadero' },
            { id: 'f', text: 'Falso' },
          ]
        : isObjective
        ? qForm.options.filter((o) => o.text.trim())
        : [];

    const payload = {
      ...qForm,
      options: cleanedOpts,
      correctOptionIds: isObjective
        ? qForm.correctOptionIds.filter((id) => cleanedOpts.some((o) => o.id === id))
        : [],
    };

    try {
      if (editingQuestionId) {
        await apiFetch(`/api/recruitment/admin/questions/${editingQuestionId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast('Pregunta actualizada en el banco privado.', 'success');
      } else {
        await apiFetch('/api/recruitment/admin/questions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Pregunta añadida al banco privado.', 'success');
      }
      setQuestionModalOpen(false);
      await loadBankAndCategories();
      void loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar la pregunta.', 'error');
    }
  };

  const saveExamConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingExamId) {
        await apiFetch(`/api/recruitment/admin/exams/${editingExamId}`, {
          method: 'PATCH',
          body: JSON.stringify(examForm),
        });
        showToast('Configuración del examen actualizada.', 'success');
      } else {
        await apiFetch('/api/recruitment/admin/exams', {
          method: 'POST',
          body: JSON.stringify(examForm),
        });
        showToast('Nuevo examen creado.', 'success');
      }
      setExamModalOpen(false);
      await loadExams();
      void loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar el examen.', 'error');
    }
  };

  if (loading) {
    return <LoadingState rows={4} label="Cargando Selección de personal" />;
  }

  if (!overview?.permissions.canAccessPanel) {
    return (
      <section className="rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-8 text-center">
        <p className="text-sm font-medium text-red-700 dark:text-red-300">
          Acceso denegado. Los moderadores no pueden consultar candidaturas ni resultados salvo permiso expreso otorgado por administración.
        </p>
      </section>
    );
  }

  const isFullAdmin = overview.permissions.isFullAdmin;

  const subNav: Array<{ id: SubTab; label: string; icon: React.ReactNode; adminOnly?: boolean }> = [
    { id: 'applications', label: 'Candidaturas', icon: <ClipboardList className="w-3.5 h-3.5" /> },
    { id: 'exams', label: 'Exámenes', icon: <FileCheck2 className="w-3.5 h-3.5" />, adminOnly: true },
    { id: 'questions', label: 'Banco de preguntas', icon: <BookOpen className="w-3.5 h-3.5" />, adminOnly: true },
    { id: 'categories', label: 'Categorías', icon: <FolderTree className="w-3.5 h-3.5" />, adminOnly: true },
    { id: 'settings', label: 'Configuración', icon: <Settings className="w-3.5 h-3.5" />, adminOnly: true },
    { id: 'results', label: 'Resultados', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
    { id: 'history', label: 'Historial', icon: <History className="w-3.5 h-3.5" /> },
    { id: 'stats', label: 'Estadísticas de selección', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Selección de personal · MyStudent Staff Recruitment
            </h2>
            <p className="text-xs text-slate-500">
              {isFullAdmin
                ? 'Control integral de candidaturas, banco privado, exámenes, correcciones y asignación manual de roles.'
                : 'Acceso limitado por permiso específico de revisión.'}
            </p>
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {overview.stats.applicationsPending} pendientes · {overview.stats.pendingManualReviews} por corregir
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-1">
          {subNav
            .filter((item) => !item.adminOnly || isFullAdmin)
            .map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  subTab === item.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
        </div>
      </div>

      {/* 1. CANDIDATURAS */}
      {subTab === 'applications' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Candidaturas recibidas ({apps.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={appRoleFilter}
                onChange={(e) => setAppRoleFilter(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
              >
                <option value="ALL">Todos los puestos</option>
                <option value="MODERATOR">MODERATOR</option>
                <option value="ADMIN">ADMIN</option>
              </select>
              <select
                value={appStatusFilter}
                onChange={(e) => setAppStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
              >
                <option value="ALL">Todos los estados</option>
                <option value="EXAM_PENDING">Examen pendiente</option>
                <option value="EXAM_IN_PROGRESS">Examen en curso</option>
                <option value="UNDER_REVIEW">En revisión</option>
                <option value="INTERVIEW_REQUESTED">Entrevista solicitada</option>
                <option value="APPROVED">Aprobadas</option>
                <option value="REJECTED">No seleccionadas</option>
              </select>
            </div>
          </div>

          {apps.length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="w-6 h-6" />}
              title="Sin candidaturas registradas"
              description="Cuando los estudiantes envíen postulaciones reales para Moderador o Administrador aparecerán aquí para su evaluación."
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Candidato</th>
                    <th className="px-4 py-3 font-medium">Puesto</th>
                    <th className="px-4 py-3 font-medium">Estado</th>
                    <th className="px-4 py-3 font-medium">Examen</th>
                    <th className="px-4 py-3 font-medium">Fecha</th>
                    <th className="px-4 py-3 font-medium text-right">Revisar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {apps.map((app) => (
                    <tr key={app.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {app.candidate?.displayName || app.applicantUsername}
                        </p>
                        <p className="text-slate-500">
                          {app.candidate?.username ? `@${app.candidate.username}` : app.candidate?.email} · Rol actual: {app.candidate?.role || 'STUDENT'}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-semibold text-blue-600 dark:text-blue-400">
                        {app.targetRole}
                      </td>
                      <td className="px-4 py-3">
                        {APPLICATION_STATUS_LABELS[app.status] || app.status}
                        {app.assignedRoleAt ? ' · Rol activado' : ''}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        {app.latestAttempt
                          ? `${app.latestAttempt.percentage}% (${app.latestAttempt.evaluationStatus})`
                          : 'Sin intentos'}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-500">
                        {app.submittedAt
                          ? new Date(app.submittedAt).toLocaleDateString('es-ES')
                          : new Date(app.updatedAt).toLocaleDateString('es-ES')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void openApplicationDetail(app.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Abrir expediente</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 2. EXÁMENES */}
      {subTab === 'exams' && isFullAdmin && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Configuración de exámenes oficiales
              </h3>
              <p className="text-xs text-slate-500">
                Generación aleatoria a partir del banco privado. Los exámenes de ADMIN deben ser más completos que los de MODERATOR.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingExamId(null);
                setExamForm({
                  title: '',
                  description: '',
                  targetRole: 'MODERATOR',
                  isActive: true,
                  questionCount: 14,
                  durationMinutes: 40,
                  passingScorePercent: 75,
                  maxAttempts: 2,
                  difficultyMix: { BASIC: 30, INTERMEDIATE: 45, ADVANCED: 25 },
                  requiredCategoryIds: [],
                  mandatoryQuestionIds: [],
                  randomizeQuestions: true,
                  randomizeOptions: true,
                  requireManualReview: true,
                  instructions: '',
                });
                setExamModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nuevo examen</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {exams.map((ex) => (
              <div
                key={ex.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500">
                      Puesto: <strong className="text-blue-600">{ex.targetRole}</strong> ·{' '}
                      {ex.isActive ? 'Activo' : 'Inactivo'}
                    </p>
                    <h4 className="mt-1 font-semibold text-slate-900 dark:text-white">{ex.title}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingExamId(ex.id);
                      setExamForm({
                        title: ex.title,
                        description: ex.description,
                        targetRole: ex.targetRole,
                        isActive: ex.isActive,
                        questionCount: ex.questionCount,
                        durationMinutes: ex.durationMinutes,
                        passingScorePercent: ex.passingScorePercent,
                        maxAttempts: ex.maxAttempts,
                        difficultyMix: ex.difficultyMix || { BASIC: 30, INTERMEDIATE: 45, ADVANCED: 25 },
                        requiredCategoryIds: ex.requiredCategoryIds || [],
                        mandatoryQuestionIds: ex.mandatoryQuestionIds || [],
                        randomizeQuestions: ex.randomizeQuestions,
                        randomizeOptions: ex.randomizeOptions,
                        requireManualReview: ex.requireManualReview,
                        instructions: ex.instructions || '',
                      });
                      setExamModalOpen(true);
                    }}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    aria-label="Editar examen"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{ex.description}</p>
                <div className="text-xs font-mono tabular-nums text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {ex.questionCount} preg. · {ex.durationMinutes} min · Mínimo {ex.passingScorePercent}% · Máx {ex.maxAttempts} intento(s) · {ex.requiredCategoryIds.length} cat. obligatorias
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. BANCO PRIVADO DE PREGUNTAS */}
      {subTab === 'questions' && isFullAdmin && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Banco privado de preguntas ({questions.length})
              </h3>
              <p className="text-xs text-slate-500">
                Solo accesible por ADMIN y SUPERADMIN. Las claves correctas nunca se envían al navegador durante exámenes activos.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateQuestion}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Crear pregunta</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={qCatFilter}
              onChange={(e) => setQCatFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              <option value="ALL">Todas las categorías</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={qRoleFilter}
              onChange={(e) => setQRoleFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              <option value="ALL">Todos los alcances</option>
              <option value="BOTH">Ambos (MODERATOR y ADMIN)</option>
              <option value="MODERATOR">MODERATOR</option>
              <option value="ADMIN">ADMIN</option>
            </select>
            <select
              value={qTypeFilter}
              onChange={(e) => setQTypeFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              <option value="ALL">Todos los tipos</option>
              {Object.entries(QUESTION_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
            {questions.map((q) => (
              <div key={q.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {q.categoryName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{QUESTION_TYPE_LABELS[q.questionType]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{DIFFICULTY_LABELS[q.difficulty]}</span>
                    <span aria-hidden="true">·</span>
                    <span>Alcance: {q.roleScope}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{q.points} pts</span>
                    {q.isMandatory && <span className="text-blue-600 font-semibold">· Obligatoria</span>}
                    {!q.isActive && <span className="text-red-600 font-semibold">· Desactivada</span>}
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">{q.prompt}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/recruitment/admin/questions/${q.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ isActive: !q.isActive }),
                      });
                      void loadBankAndCategories();
                    }}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs"
                  >
                    {q.isActive ? 'Desactivar' : 'Activar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditQuestion(q)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    aria-label="Editar pregunta"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/recruitment/admin/questions/${q.id}`, { method: 'DELETE' });
                      showToast('Pregunta actualizada/eliminada.', 'success');
                      void loadBankAndCategories();
                    }}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-red-500 hover:bg-red-50"
                    aria-label="Eliminar pregunta"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. CATEGORÍAS */}
      {subTab === 'categories' && isFullAdmin && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!catFormName.trim()) return;
              await apiFetch('/api/recruitment/admin/categories', {
                method: 'POST',
                body: JSON.stringify({
                  name: catFormName.trim(),
                  description: catFormDesc.trim(),
                  roleScope: catFormScope,
                  displayOrder: categories.length + 1,
                }),
              });
              setCatFormName('');
              setCatFormDesc('');
              showToast('Categoría creada.', 'success');
              void loadBankAndCategories();
            }}
            className="grid grid-cols-1 md:grid-cols-4 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4"
          >
            <input
              type="text"
              value={catFormName}
              onChange={(e) => setCatFormName(e.target.value)}
              placeholder="Nombre de nueva categoría"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={catFormDesc}
              onChange={(e) => setCatFormDesc(e.target.value)}
              placeholder="Descripción breve"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <select
              value={catFormScope}
              onChange={(e) => setCatFormScope(e.target.value as any)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="BOTH">Alcance: MODERATOR y ADMIN</option>
              <option value="MODERATOR">Solo MODERATOR</option>
              <option value="ADMIN">Solo ADMIN</option>
            </select>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Añadir categoría
            </button>
          </form>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
            {categories.map((c) => (
              <div key={c.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{c.name}</p>
                  <p className="text-slate-500">
                    {c.description} · Alcance: {c.roleScope} · {c.isActive ? 'Activa' : 'Inactiva'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/recruitment/admin/categories/${c.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ isActive: !c.isActive }),
                    });
                    void loadBankAndCategories();
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1"
                >
                  {c.isActive ? 'Desactivar' : 'Activar'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. CONFIGURACIÓN Y PERMISOS DE MODERADORES */}
      {subTab === 'settings' && isFullAdmin && settingsForm && (
        <div className="space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/recruitment/admin/settings', {
                method: 'PATCH',
                body: JSON.stringify(settingsForm),
              });
              showToast('Configuración de selección guardada.', 'success');
              void loadSettings();
            }}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Requisitos y apertura de convocatorias
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <input
                  type="checkbox"
                  checked={settingsForm.recruitmentEnabled}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, recruitmentEnabled: e.target.checked })
                  }
                />
                <span>Sistema global habilitado</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <input
                  type="checkbox"
                  checked={settingsForm.moderatorApplicationsEnabled}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      moderatorApplicationsEnabled: e.target.checked,
                    })
                  }
                />
                <span>Postulaciones a MODERATOR</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <input
                  type="checkbox"
                  checked={settingsForm.adminApplicationsEnabled}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      adminApplicationsEnabled: e.target.checked,
                    })
                  }
                />
                <span>Postulaciones a ADMIN</span>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500">Antigüedad MOD (días)</span>
                <input
                  type="number"
                  min={0}
                  value={settingsForm.minAccountAgeDaysModerator}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      minAccountAgeDaysModerator: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Antigüedad ADMIN (días)</span>
                <input
                  type="number"
                  min={0}
                  value={settingsForm.minAccountAgeDaysAdmin}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      minAccountAgeDaysAdmin: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Nivel mínimo MOD</span>
                <input
                  type="number"
                  min={1}
                  value={settingsForm.minLevelModerator}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, minLevelModerator: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Nivel mínimo ADMIN</span>
                <input
                  type="number"
                  min={1}
                  value={settingsForm.minLevelAdmin}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, minLevelAdmin: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Espera tras rechazo (días)</span>
                <input
                  type="number"
                  min={0}
                  value={settingsForm.cooldownDaysAfterRejection}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      cooldownDaysAfterRejection: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-4 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settingsForm.requireOnboardingCompleted}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      requireOnboardingCompleted: e.target.checked,
                    })
                  }
                />
                <span>Exigir onboarding completado</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settingsForm.requireEmailVerified}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, requireEmailVerified: e.target.checked })
                  }
                />
                <span>Exigir correo verificado</span>
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="text-slate-500">Requisitos o criterios adicionales visibles</span>
              <textarea
                rows={2}
                value={settingsForm.extraRequirementsNote || ''}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, extraRequirementsNote: e.target.value })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </label>

            <div className="flex justify-end">
              <button
                type="submit"
                className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Guardar configuración
              </button>
            </div>
          </form>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Permisos específicos para moderadores
              </h3>
              <p className="text-xs text-slate-500">
                Por defecto ningún MODERATOR puede ver candidaturas ni resultados. Solo quienes autorices aquí tendrán acceso controlado.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={selectedModId}
                onChange={(e) => setSelectedModId(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                <option value="">Selecciona un moderador...</option>
                {availableMods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName} ({m.username ? `@${m.username}` : m.email})
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 px-2">
                <input
                  type="checkbox"
                  checked={modCanGrade}
                  onChange={(e) => setModCanGrade(e.target.checked)}
                />
                <span>Permitir corregir respuestas abiertas</span>
              </label>
              <button
                type="button"
                disabled={!selectedModId}
                onClick={async () => {
                  await apiFetch('/api/recruitment/admin/reviewer-permissions', {
                    method: 'POST',
                    body: JSON.stringify({
                      userId: selectedModId,
                      canViewApplications: true,
                      canGradeAttempts: modCanGrade,
                    }),
                  });
                  setSelectedModId('');
                  showToast('Permiso asignado.', 'success');
                  void loadSettings();
                }}
                className="rounded-lg bg-slate-900 dark:bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-40"
              >
                Conceder acceso
              </button>
            </div>

            {modPermissions.length > 0 && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                {modPermissions.map((p) => (
                  <div key={p.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                    <span>
                      <strong>{p.moderator?.displayName || p.userId}</strong> ·{' '}
                      {p.canGradeAttempts ? 'Lectura y corrección' : 'Solo lectura'}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/recruitment/admin/reviewer-permissions/${p.userId}`, {
                          method: 'DELETE',
                        });
                        void loadSettings();
                      }}
                      className="text-red-600 hover:underline"
                    >
                      Revocar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 6. RESULTADOS */}
      {subTab === 'results' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Exámenes realizados y estado de corrección ({resultsList.length})
          </h3>
          {resultsList.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="w-6 h-6" />}
              title="Sin intentos registrados"
              description="Los exámenes completados o en curso de los candidatos aparecerán aquí con su nota automática y correcciones pendientes."
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Candidato</th>
                    <th className="px-4 py-3">Examen / Puesto</th>
                    <th className="px-4 py-3">Evaluación</th>
                    <th className="px-4 py-3 text-right">Objetiva</th>
                    <th className="px-4 py-3 text-right">Manual</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Expediente</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {resultsList.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-medium">
                        {r.candidateName} {r.candidateUsername ? `(@${r.candidateUsername})` : ''}
                      </td>
                      <td className="px-4 py-3">
                        {r.examTitle} · {r.targetRole} (#{r.attemptNumber})
                      </td>
                      <td className="px-4 py-3">{r.evaluationStatus}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {r.objectiveScore}/{r.objectiveMaxScore}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {r.manualScore}/{r.manualMaxScore}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                        {r.percentage}%
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void openApplicationDetail(r.applicationId)}
                          className="text-blue-600 font-semibold hover:underline"
                        >
                          Corregir / Ver
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 7. HISTORIAL */}
      {subTab === 'history' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Historial de decisiones y auditoría del sistema de selección
          </h3>
          {historyData.decisions.length === 0 ? (
            <p className="text-xs text-slate-500">Todavía no hay eventos registrados.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
              {historyData.decisions.map((d) => (
                <div key={d.id} className="p-4 flex flex-wrap items-start justify-between gap-2 text-xs">
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {d.decisionType} · {d.actorName} ({d.actorRole})
                    </p>
                    {d.internalObservation && (
                      <p className="text-slate-600 dark:text-slate-300">{d.internalObservation}</p>
                    )}
                    {d.candidateMessage && (
                      <p className="text-blue-600 dark:text-blue-400">
                        Mensaje al candidato: {d.candidateMessage}
                      </p>
                    )}
                  </div>
                  <span className="font-mono tabular-nums text-slate-400">
                    {new Date(d.createdAt).toLocaleString('es-ES')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 8. ESTADÍSTICAS DE SELECCIÓN */}
      {subTab === 'stats' && (
        <section className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500">Candidaturas recibidas</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                {overview.stats.applicationsReceived}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {overview.stats.moderatorApplications} MOD · {overview.stats.adminApplications} ADMIN
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500">Aceptadas / Rechazadas</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                {overview.stats.applicationsAccepted} / {overview.stats.applicationsRejected}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {overview.stats.applicationsPending} en proceso
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500">Exámenes completados</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                {overview.stats.examsCompleted}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Tasa aprobación examen: {overview.stats.examPassRatePercent}%
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <p className="text-xs text-slate-500">Tiempo medio evaluación</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                {overview.stats.avgEvaluationMinutes} min
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {overview.stats.totalQuestions} preguntas · {overview.stats.totalCategories} categorías
              </p>
            </div>
          </div>
        </section>
      )}

      {/* MODAL: EXPEDIENTE DE CANDIDATURA + CORRECCIÓN + DECISIÓN + ASIGNACIÓN MANUAL DE ROL */}
      <Modal
        open={Boolean(detailModal)}
        onClose={() => setDetailModal(null)}
        title={
          detailModal
            ? `Expediente · ${detailModal.candidate?.displayName || detailModal.application.applicantUsername} (${detailModal.application.targetRole})`
            : ''
        }
        subtitle="Revisión integral de candidatura, respuestas del examen y decisión administrativa."
        maxWidthClass="max-w-4xl"
      >
        {detailModal && (
          <div className="space-y-6 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div>
                <p className="text-slate-500">Candidato</p>
                <p className="font-semibold text-sm text-slate-900 dark:text-white">
                  {detailModal.candidate?.displayName} (@{detailModal.candidate?.username || 'sin_usuario'})
                </p>
                <p className="text-slate-500">
                  Rol actual: <strong>{detailModal.candidate?.role}</strong> · Nv. {detailModal.candidate?.level} · {detailModal.candidate?.xp} XP
                </p>
              </div>
              <div>
                <p className="text-slate-500">Estado de candidatura</p>
                <p className="font-semibold text-sm text-blue-600">
                  {APPLICATION_STATUS_LABELS[detailModal.application.status] || detailModal.application.status}
                </p>
                <p className="text-slate-500">
                  {detailModal.application.assignedRoleAt
                    ? `Rol oficial activado el ${new Date(detailModal.application.assignedRoleAt).toLocaleString('es-ES')}`
                    : 'El rol no se modifica hasta aprobación y asignación manual explícita.'}
                </p>
              </div>
            </div>

            {/* Answers to Application Form */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                ['Motivación', detailModal.application.motivation],
                ['Experiencia previa', detailModal.application.priorExperience],
                ['Disponibilidad', detailModal.application.availability],
                ['Conocimientos de MyStudent', detailModal.application.platformKnowledge],
                ['Situaciones gestionadas', detailModal.application.handledSituations],
                ['Motivos de preparación', detailModal.application.readinessReasons],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                  <p className="font-semibold text-slate-700 dark:text-slate-200">{label}</p>
                  <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{value || '—'}</p>
                </div>
              ))}
            </div>

            {detailModal.trainingProgress && detailModal.trainingProgress.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Formación oficial completada en Postulaciones
                  </p>
                  <span className="font-mono tabular-nums text-slate-500">
                    {detailModal.trainingProgress.filter((t) => t.status === 'COMPLETED').length}/
                    {detailModal.trainingProgress.length} módulos
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {detailModal.trainingProgress.map((tp) => (
                    <div
                      key={tp.moduleId}
                      className="rounded-lg border border-slate-200/70 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <span className="truncate text-slate-700 dark:text-slate-200">
                        {tp.targetRole} · {tp.title}
                      </span>
                      <span
                        className={
                          tp.status === 'COMPLETED'
                            ? 'text-emerald-600 font-semibold shrink-0'
                            : 'text-slate-400 shrink-0'
                        }
                      >
                        {tp.status === 'COMPLETED' ? 'Completado' : 'Pendiente'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Attempts & Manual Grading */}
            {detailModal.attempts.map((att) => (
              <div key={att.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <p className="font-semibold text-sm text-slate-900 dark:text-white">
                      Intento #{att.attemptNumber} · {att.evaluationStatus}
                    </p>
                    <p className="text-slate-500 font-mono tabular-nums">
                      Total: {att.totalScore}/{att.maxScore} ({att.percentage}%) · Objetiva: {att.objectiveScore}/{att.objectiveMaxScore} · Manual: {att.manualScore}/{att.manualMaxScore}
                    </p>
                  </div>
                  {(isFullAdmin || overview.permissions.canGradeAttempts) &&
                    att.answers.some((a) => a.gradingStatus !== 'AUTO_GRADED') && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void saveAttemptManualGrading(att.id)}
                        className="rounded-lg bg-blue-600 px-3.5 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        Guardar corrección manual
                      </button>
                    )}
                </div>

                <div className="space-y-3">
                  {att.questionSnapshot.map((q, idx) => {
                    const ans = att.answers.find((a) => a.questionId === q.questionId);
                    const isObjective = ans?.gradingStatus === 'AUTO_GRADED';
                    const key = `${att.id}:${q.questionId}`;
                    const gradeState = manualGrades[key] || {
                      pointsEarned: ans?.pointsEarned || 0,
                      reviewerFeedback: ans?.reviewerFeedback || '',
                    };
                    return (
                      <div key={q.questionId} className="rounded-lg border border-slate-100 dark:border-slate-800 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            #{idx + 1} · {q.categoryName} ({QUESTION_TYPE_LABELS[q.questionType]})
                          </span>
                          <span className="font-mono tabular-nums">
                            {ans?.pointsEarned ?? 0}/{q.points} pts
                          </span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-200">{q.prompt}</p>

                        {isObjective ? (
                          <div className="text-slate-500 space-y-1">
                            <p>
                              Marcadas:{' '}
                              <strong>
                                {(ans?.selectedOptionIds || [])
                                  .map((id) => q.options.find((o) => o.id === id)?.text || id)
                                  .join(' | ') || 'Sin responder'}
                              </strong>
                            </p>
                            <p className={ans?.isCorrect ? 'text-emerald-600 font-semibold' : 'text-red-600 font-semibold'}>
                              {ans?.isCorrect ? 'Correcta' : 'Incorrecta'} · Clave:{' '}
                              {(ans?.correctOptionIds || []).join(', ')}
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5 text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                              {ans?.textAnswer || 'Sin respuesta escrita.'}
                            </div>
                            {ans?.evaluationRubric && (
                              <p className="text-slate-500">
                                <strong>Rúbrica:</strong> {ans.evaluationRubric}
                              </p>
                            )}
                            {(isFullAdmin || overview.permissions.canGradeAttempts) && (
                              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                <input
                                  type="number"
                                  min={0}
                                  max={q.points}
                                  step={0.5}
                                  value={gradeState.pointsEarned}
                                  onChange={(e) =>
                                    setManualGrades((prev) => ({
                                      ...prev,
                                      [key]: {
                                        ...gradeState,
                                        pointsEarned: Number(e.target.value),
                                      },
                                    }))
                                  }
                                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
                                  placeholder={`0-${q.points}`}
                                />
                                <input
                                  type="text"
                                  value={gradeState.reviewerFeedback}
                                  onChange={(e) =>
                                    setManualGrades((prev) => ({
                                      ...prev,
                                      [key]: {
                                        ...gradeState,
                                        reviewerFeedback: e.target.value,
                                      },
                                    }))
                                  }
                                  className="sm:col-span-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                                  placeholder="Observación de corrección visible al candidato al completar"
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Admin decision & explicit role assignment */}
            {isFullAdmin && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <h4 className="font-semibold text-sm text-slate-900 dark:text-white">
                  Decisión administrativa y asignación segura de rol
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <textarea
                    rows={2}
                    value={decisionInternalNote}
                    onChange={(e) => setDecisionInternalNote(e.target.value)}
                    placeholder="Observación interna (NUNCA visible para el candidato)..."
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                  <textarea
                    rows={2}
                    value={decisionCandidateMsg}
                    onChange={(e) => setDecisionCandidateMsg(e.target.value)}
                    placeholder="Mensaje oficial para el candidato (solicitud de entrevista, feedback o resolución)..."
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void submitDecision('APPROVE')}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Aprobar candidatura</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void submitDecision('INTERVIEW_REQUEST')}
                    className="rounded-lg bg-blue-600 px-3.5 py-2 font-semibold text-white hover:bg-blue-700"
                  >
                    Solicitar entrevista / revisión
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void submitDecision('HOLD_PENDING')}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 font-medium"
                  >
                    Dejar pendiente
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void submitDecision('INTERNAL_NOTE')}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 font-medium"
                  >
                    Guardar nota interna
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void submitDecision('REJECT')}
                    className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3.5 py-2 font-semibold text-white hover:bg-red-700"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Rechazar</span>
                  </button>
                </div>

                {detailModal.application.status === 'APPROVED' &&
                  !detailModal.application.assignedRoleAt && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-slate-600 dark:text-slate-300">
                        {detailModal.application.targetRole === 'ADMIN' && !isSuperAdmin
                          ? 'Esta candidatura es para ADMIN: solo un SUPERADMIN puede ejecutar la asignación final del rol.'
                          : `Candidatura aprobada. Puedes activar oficialmente el rol ${detailModal.application.targetRole} en backend con registro de auditoría.`}
                      </p>
                      {(detailModal.application.targetRole !== 'ADMIN' || isSuperAdmin) && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void assignOfficialRole()}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 font-semibold text-white"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Asignar rol {detailModal.application.targetRole} oficialmente</span>
                        </button>
                      )}
                    </div>
                  )}
              </div>
            )}

            {/* Internal & public timeline */}
            <div className="space-y-2">
              <h4 className="font-semibold text-slate-700 dark:text-slate-200">
                Historial del expediente
              </h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                {detailModal.decisions.map((d) => (
                  <div key={d.id} className="px-3 py-2 flex flex-wrap justify-between gap-2">
                    <div>
                      <strong>{d.decisionType}</strong> · {d.actorName} ({d.actorRole})
                      {d.internalObservation && (
                        <p className="text-slate-500">Interno: {d.internalObservation}</p>
                      )}
                      {d.candidateMessage && (
                        <p className="text-blue-600">Candidato: {d.candidateMessage}</p>
                      )}
                    </div>
                    <span className="font-mono tabular-nums text-slate-400">
                      {new Date(d.createdAt).toLocaleString('es-ES')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL: CREAR / EDITAR PREGUNTA PRIVADA */}
      <Modal
        open={questionModalOpen}
        onClose={() => setQuestionModalOpen(false)}
        title={editingQuestionId ? 'Editar pregunta privada' : 'Nueva pregunta en banco privado'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={saveQuestion} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-slate-500">Categoría</span>
              <select
                value={qForm.categoryId}
                onChange={(e) => setQForm({ ...qForm, categoryId: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Tipo</span>
              <select
                value={qForm.questionType}
                onChange={(e) => setQForm({ ...qForm, questionType: e.target.value as QuestionType })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                {Object.entries(QUESTION_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Puesto</span>
              <select
                value={qForm.roleScope}
                onChange={(e) => setQForm({ ...qForm, roleScope: e.target.value as any })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                <option value="BOTH">Ambos (MOD y ADMIN)</option>
                <option value="MODERATOR">Solo MODERATOR</option>
                <option value="ADMIN">Solo ADMIN</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-slate-500">Dificultad</span>
              <select
                value={qForm.difficulty}
                onChange={(e) => setQForm({ ...qForm, difficulty: e.target.value as QuestionDifficulty })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                <option value="BASIC">Básica</option>
                <option value="INTERMEDIATE">Intermedia</option>
                <option value="ADVANCED">Avanzada</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Puntuación</span>
              <input
                type="number"
                min={1}
                max={100}
                value={qForm.points}
                onChange={(e) => setQForm({ ...qForm, points: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </label>
            <div className="flex items-end gap-4 pb-2">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={qForm.isMandatory}
                  onChange={(e) => setQForm({ ...qForm, isMandatory: e.target.checked })}
                />
                <span>Obligatoria</span>
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={qForm.isActive}
                  onChange={(e) => setQForm({ ...qForm, isActive: e.target.checked })}
                />
                <span>Activa</span>
              </label>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-slate-500">Enunciado de la pregunta</span>
            <textarea
              required
              rows={3}
              value={qForm.prompt}
              onChange={(e) => setQForm({ ...qForm, prompt: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-slate-500">Contexto / escenario práctico (opcional)</span>
            <textarea
              rows={2}
              value={qForm.scenarioContext}
              onChange={(e) => setQForm({ ...qForm, scenarioContext: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </label>

          {['SINGLE_CHOICE', 'MULTIPLE_CHOICE'].includes(qForm.questionType) && (
            <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <p className="font-semibold">Opciones y respuestas correctas</p>
              {qForm.options.map((opt, idx) => (
                <div key={opt.id} className="flex items-center gap-2">
                  <input
                    type={qForm.questionType === 'MULTIPLE_CHOICE' ? 'checkbox' : 'radio'}
                    name="q-correct"
                    checked={qForm.correctOptionIds.includes(opt.id)}
                    onChange={() => {
                      if (qForm.questionType === 'MULTIPLE_CHOICE') {
                        const exists = qForm.correctOptionIds.includes(opt.id);
                        setQForm({
                          ...qForm,
                          correctOptionIds: exists
                            ? qForm.correctOptionIds.filter((x) => x !== opt.id)
                            : [...qForm.correctOptionIds, opt.id],
                        });
                      } else {
                        setQForm({ ...qForm, correctOptionIds: [opt.id] });
                      }
                    }}
                  />
                  <input
                    type="text"
                    value={opt.text}
                    onChange={(e) => {
                      const copy = [...qForm.options];
                      copy[idx] = { ...opt, text: e.target.value };
                      setQForm({ ...qForm, options: copy });
                    }}
                    placeholder={`Opción ${idx + 1}`}
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                  />
                </div>
              ))}
            </div>
          )}

          {qForm.questionType === 'TRUE_FALSE' && (
            <div className="flex items-center gap-4 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <span className="font-semibold">Respuesta correcta:</span>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="tf-correct"
                  checked={qForm.correctOptionIds.includes('t')}
                  onChange={() => setQForm({ ...qForm, correctOptionIds: ['t'] })}
                />
                <span>Verdadero</span>
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="tf-correct"
                  checked={qForm.correctOptionIds.includes('f')}
                  onChange={() => setQForm({ ...qForm, correctOptionIds: ['f'] })}
                />
                <span>Falso</span>
              </label>
            </div>
          )}

          {['OPEN_TEXT', 'CASE_STUDY', 'SIMULATED_SCENARIO'].includes(qForm.questionType) && (
            <label className="block space-y-1">
              <span className="text-slate-500">Rúbrica / criterios de corrección humana</span>
              <textarea
                rows={2}
                value={qForm.evaluationRubric}
                onChange={(e) => setQForm({ ...qForm, evaluationRubric: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </label>
          )}

          <label className="block space-y-1">
            <span className="text-slate-500">Explicación interna de referencia</span>
            <textarea
              rows={2}
              value={qForm.explanation}
              onChange={(e) => setQForm({ ...qForm, explanation: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setQuestionModalOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white"
            >
              Guardar pregunta
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: CREAR / EDITAR EXAMEN */}
      <Modal
        open={examModalOpen}
        onClose={() => setExamModalOpen(false)}
        title={editingExamId ? 'Configurar examen' : 'Nuevo examen configurable'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={saveExamConfig} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-slate-500">Título</span>
              <input
                required
                type="text"
                value={examForm.title}
                onChange={(e) => setExamForm({ ...examForm, title: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Puesto destino</span>
              <select
                value={examForm.targetRole}
                onChange={(e) =>
                  setExamForm({ ...examForm, targetRole: e.target.value as RecruitmentRole })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              >
                <option value="MODERATOR">MODERATOR</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-slate-500">Descripción</span>
            <textarea
              rows={2}
              value={examForm.description}
              onChange={(e) => setExamForm({ ...examForm, description: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="text-slate-500">Nº preguntas</span>
              <input
                type="number"
                min={1}
                max={100}
                value={examForm.questionCount}
                onChange={(e) => setExamForm({ ...examForm, questionCount: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Duración (min)</span>
              <input
                type="number"
                min={5}
                max={240}
                value={examForm.durationMinutes}
                onChange={(e) =>
                  setExamForm({ ...examForm, durationMinutes: Number(e.target.value) })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Nota mínima (%)</span>
              <input
                type="number"
                min={10}
                max={100}
                value={examForm.passingScorePercent}
                onChange={(e) =>
                  setExamForm({ ...examForm, passingScorePercent: Number(e.target.value) })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Intentos máx.</span>
              <input
                type="number"
                min={1}
                max={10}
                value={examForm.maxAttempts}
                onChange={(e) => setExamForm({ ...examForm, maxAttempts: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-slate-500">% Básicas</span>
              <input
                type="number"
                min={0}
                max={100}
                value={examForm.difficultyMix.BASIC}
                onChange={(e) =>
                  setExamForm({
                    ...examForm,
                    difficultyMix: { ...examForm.difficultyMix, BASIC: Number(e.target.value) },
                  })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">% Intermedias</span>
              <input
                type="number"
                min={0}
                max={100}
                value={examForm.difficultyMix.INTERMEDIATE}
                onChange={(e) =>
                  setExamForm({
                    ...examForm,
                    difficultyMix: {
                      ...examForm.difficultyMix,
                      INTERMEDIATE: Number(e.target.value),
                    },
                  })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">% Avanzadas</span>
              <input
                type="number"
                min={0}
                max={100}
                value={examForm.difficultyMix.ADVANCED}
                onChange={(e) =>
                  setExamForm({
                    ...examForm,
                    difficultyMix: { ...examForm.difficultyMix, ADVANCED: Number(e.target.value) },
                  })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={examForm.isActive}
                onChange={(e) => setExamForm({ ...examForm, isActive: e.target.checked })}
              />
              <span>Examen activo</span>
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={examForm.randomizeQuestions}
                onChange={(e) =>
                  setExamForm({ ...examForm, randomizeQuestions: e.target.checked })
                }
              />
              <span>Orden aleatorio de preguntas</span>
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={examForm.randomizeOptions}
                onChange={(e) => setExamForm({ ...examForm, randomizeOptions: e.target.checked })}
              />
              <span>Orden aleatorio de respuestas</span>
            </label>
          </div>

          <div className="space-y-1">
            <p className="text-slate-500">Categorías obligatorias ({examForm.requiredCategoryIds.length})</p>
            <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
              {categories.map((c) => {
                const checked = examForm.requiredCategoryIds.includes(c.id);
                return (
                  <label key={c.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setExamForm({
                          ...examForm,
                          requiredCategoryIds: checked
                            ? examForm.requiredCategoryIds.filter((x) => x !== c.id)
                            : [...examForm.requiredCategoryIds, c.id],
                        })
                      }
                    />
                    <span className="truncate">{c.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-slate-500">
              Preguntas obligatorias específicas ({examForm.mandatoryQuestionIds.length})
            </p>
            <div className="max-h-36 overflow-y-auto space-y-1.5 rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
              {questions
                .filter((q) => q.isActive && (q.roleScope === 'BOTH' || q.roleScope === examForm.targetRole))
                .map((q) => {
                  const checked = examForm.mandatoryQuestionIds.includes(q.id);
                  return (
                    <label key={q.id} className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={checked}
                        onChange={() =>
                          setExamForm({
                            ...examForm,
                            mandatoryQuestionIds: checked
                              ? examForm.mandatoryQuestionIds.filter((x) => x !== q.id)
                              : [...examForm.mandatoryQuestionIds, q.id],
                          })
                        }
                      />
                      <span className="line-clamp-2">
                        [{QUESTION_TYPE_LABELS[q.questionType]}] {q.prompt}
                      </span>
                    </label>
                  );
                })}
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-slate-500">Instrucciones para el candidato</span>
            <textarea
              rows={2}
              value={examForm.instructions}
              onChange={(e) => setExamForm({ ...examForm, instructions: e.target.value })}
              placeholder="Indicaciones previas antes de iniciar el examen..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setExamModalOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white"
            >
              Guardar examen
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
