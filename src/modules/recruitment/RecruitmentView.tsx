import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Lock,
  PlayCircle,
  Save,
  Send,
  ShieldCheck,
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
import { ExamRunnerView } from './ExamRunnerView.tsx';
import {
  APPLICATION_STATUS_LABELS,
  type CandidateApplication,
  type CandidateAttempt,
  type RecruitmentPortalPayload,
  type RecruitmentRole,
  type StaffTrainingModuleItem,
} from './types.ts';

type PortalTab = 'training' | 'apply' | 'my_applications' | 'exams';

export function RecruitmentView() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [portal, setPortal] = useState<RecruitmentPortalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<PortalTab>('training');
  const [selectedTrainingId, setSelectedTrainingId] = useState<string>('');
  const [savingTrainingId, setSavingTrainingId] = useState<string | null>(null);
  const [activeExamAttempt, setActiveExamAttempt] = useState<CandidateAttempt | null>(null);
  const [selectedAttemptDetail, setSelectedAttemptDetail] = useState<CandidateAttempt | null>(null);

  // Application form state
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [targetRole, setTargetRole] = useState<RecruitmentRole>('MODERATOR');
  const [motivation, setMotivation] = useState('');
  const [priorExperience, setPriorExperience] = useState('');
  const [availability, setAvailability] = useState('');
  const [platformKnowledge, setPlatformKnowledge] = useState('');
  const [handledSituations, setHandledSituations] = useState('');
  const [readinessReasons, setReadinessReasons] = useState('');
  const [savingApp, setSavingApp] = useState(false);
  const [startingExam, setStartingExam] = useState(false);

  const loadPortal = useCallback(async () => {
    try {
      const data = await apiFetch<RecruitmentPortalPayload>('/api/recruitment/portal');
      setPortal(data);

      // Hydrate draft if user has one
      const draft = data.applications.find((a) => a.status === 'DRAFT');
      if (draft && !editingDraftId) {
        setEditingDraftId(draft.id);
        setTargetRole(draft.targetRole);
        setMotivation(draft.motivation);
        setPriorExperience(draft.priorExperience);
        setAvailability(draft.availability);
        setPlatformKnowledge(draft.platformKnowledge);
        setHandledSituations(draft.handledSituations);
        setReadinessReasons(draft.readinessReasons);
      }

      const pendingOrActive = data.applications.some((a) => a.status !== 'DRAFT');
      if (pendingOrActive) {
        setTab((prev) => (prev === 'training' ? 'my_applications' : prev));
      }
      const firstTraining = data.staffTraining?.modules?.[0];
      if (firstTraining) {
        setSelectedTrainingId((prev) =>
          data.staffTraining?.modules.some((m) => m.id === prev) ? prev : firstTraining.id
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo cargar el portal de selección.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [editingDraftId, showToast]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  const submitApplication = async (mode: 'DRAFT' | 'SUBMIT') => {
    setSavingApp(true);
    try {
      const payload = {
        targetRole,
        applicantUsername: profile?.username || profile?.displayName || profile?.email || '',
        motivation,
        priorExperience,
        availability,
        platformKnowledge,
        handledSituations,
        readinessReasons,
        mode,
      };

      if (editingDraftId) {
        await apiFetch(`/api/recruitment/applications/${editingDraftId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        const res = await apiFetch<{ application: CandidateApplication }>(
          '/api/recruitment/applications',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          }
        );
        if (mode === 'DRAFT') {
          setEditingDraftId(res.application.id);
        }
      }

      if (mode === 'SUBMIT') {
        setEditingDraftId(null);
        setMotivation('');
        setPriorExperience('');
        setAvailability('');
        setPlatformKnowledge('');
        setHandledSituations('');
        setReadinessReasons('');
        setTab('my_applications');
        showToast(
          'Candidatura enviada correctamente. Revisa los exámenes disponibles en tu panel.',
          'success'
        );
      } else {
        showToast('Borrador guardado en Supabase.', 'success');
      }
      await loadPortal();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo guardar la candidatura.',
        'error'
      );
    } finally {
      setSavingApp(false);
    }
  };

  const handleWithdrawOrDelete = async (appId: string, isDraft: boolean) => {
    try {
      await apiFetch(`/api/recruitment/applications/${appId}`, { method: 'DELETE' });
      if (editingDraftId === appId) {
        setEditingDraftId(null);
      }
      showToast(isDraft ? 'Borrador eliminado.' : 'Candidatura retirada.', 'success');
      await loadPortal();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo completar la acción.',
        'error'
      );
    }
  };

  const handleStartOrResumeExam = async (applicationId: string, examId: string) => {
    setStartingExam(true);
    try {
      const res = await apiFetch<{ resumed: boolean; attempt: CandidateAttempt }>(
        '/api/recruitment/attempts/start',
        {
          method: 'POST',
          body: JSON.stringify({ applicationId, examId }),
        }
      );
      setActiveExamAttempt(res.attempt);
      showToast(
        res.resumed
          ? 'Progreso anterior recuperado de forma segura.'
          : 'Examen iniciado. Buena suerte.',
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo iniciar el examen.',
        'error'
      );
    } finally {
      setStartingExam(false);
    }
  };

  if (activeExamAttempt) {
    return (
      <ExamRunnerView
        initialAttempt={activeExamAttempt}
        onExit={() => {
          setActiveExamAttempt(null);
          void loadPortal();
          setTab('exams');
        }}
      />
    );
  }

  if (loading || !portal) {
    return <LoadingState rows={4} label="Cargando MyStudent Staff Recruitment" />;
  }

  const activeApplication = portal.applications.find((a) =>
    ['SUBMITTED', 'EXAM_PENDING', 'EXAM_IN_PROGRESS', 'UNDER_REVIEW', 'INTERVIEW_REQUESTED'].includes(
      a.status
    )
  );
  const selectedEligibility = portal.eligibility[targetRole];
  const usernameValue = profile?.username
    ? `@${profile.username}`
    : profile?.displayName || profile?.email || '';

  const handleCompleteTrainingModule = async (mod: StaffTrainingModuleItem) => {
    setSavingTrainingId(mod.id);
    try {
      await apiFetch(`/api/recruitment/training/${mod.id}/progress`, {
        method: 'POST',
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
      setPortal((prev) => {
        if (!prev?.staffTraining) return prev;
        const nextModules = prev.staffTraining.modules.map((m) =>
          m.id === mod.id
            ? { ...m, progressStatus: 'COMPLETED' as const, completedAt: new Date().toISOString() }
            : m
        );
        const modItems = nextModules.filter((m) => m.targetRole === 'MODERATOR');
        const admItems = nextModules.filter((m) => m.targetRole === 'ADMIN');
        return {
          ...prev,
          staffTraining: {
            ...prev.staffTraining,
            modules: nextModules,
            summary: {
              moderatorTotal: modItems.length,
              moderatorCompleted: modItems.filter((m) => m.progressStatus === 'COMPLETED').length,
              adminTotal: admItems.length,
              adminCompleted: admItems.filter((m) => m.progressStatus === 'COMPLETED').length,
            },
          },
        };
      });
      showToast('Módulo de formación completado.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo actualizar tu progreso.',
        'error'
      );
    } finally {
      setSavingTrainingId(null);
    }
  };

  const trainingModules = portal.staffTraining?.modules || [];
  const activeTrainingModule =
    trainingModules.find((m) => m.id === selectedTrainingId) || trainingModules[0] || null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-3xl glass-panel p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
            <ShieldCheck className="w-4 h-4" />
            <span>MyStudent Staff Recruitment · Convocatoria interna privada</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Postulaciones a Moderador y Administrador
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
            Sistema privado de selección interna. Estudia el temario oficial del puesto aquí, verifica tus requisitos, presenta tu candidatura y realiza el examen correspondiente antes de cualquier revisión de permisos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl glass-control p-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setTab('training')}
            className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'training'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            Puestos y formación ({trainingModules.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('my_applications')}
            className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'my_applications'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            Mis candidaturas ({portal.applications.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('exams')}
            className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'exams'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            Exámenes ({portal.attempts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('apply')}
            className={`rounded-xl px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'apply'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            {editingDraftId ? 'Continuar borrador' : 'Nueva postulación'}
          </button>
        </div>
      </div>

      {/* Notice if recruitment disabled globally */}
      {!portal.settings.recruitmentEnabled && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50/80 dark:bg-amber-950/30 p-4 flex items-start gap-3 text-xs text-amber-800 dark:text-amber-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            El proceso de nuevas postulaciones está temporalmente cerrado por administración. Puedes seguir consultando el estado de tus candidaturas o resultados anteriores.
          </span>
        </div>
      )}

      {/* TAB 0: PUESTOS Y FORMACIÓN INTERNA */}
      {tab === 'training' && (
        <div className="space-y-6">
          {/* Role Overview Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-3xl glass-panel p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-blue-600 dark:text-blue-400">
                  Rol operativo · MODERATOR
                </span>
                <span className="font-mono tabular-nums text-slate-500">
                  {portal.staffTraining?.summary.moderatorCompleted ?? 0}/
                  {portal.staffTraining?.summary.moderatorTotal ?? 4} módulos
                </span>
              </div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Moderación, Convivencia y Triaje
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Supervisa reportes de comunidad y clases, aplica la escala graduada de 5 niveles con imparcialidad, protege a menores y atiende tickets cuando cuentes con permiso asignado.
              </p>
              <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-white/10 text-xs">
                <span className={portal.eligibility.MODERATOR.eligible ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400'}>
                  {portal.eligibility.MODERATOR.eligible
                    ? 'Cumples los requisitos para postular'
                    : portal.eligibility.MODERATOR.blockingReasons[0] || 'Requisitos pendientes'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setTargetRole('MODERATOR');
                    setTab('apply');
                  }}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Postular →
                </button>
              </div>
            </div>

            <div className="rounded-3xl glass-panel p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                  Rol de gobierno · ADMIN
                </span>
                <span className="font-mono tabular-nums text-slate-500">
                  {portal.staffTraining?.canAccessAdminTraining
                    ? `${portal.staffTraining.summary.adminCompleted}/${portal.staffTraining.summary.adminTotal} módulos`
                    : 'Temario restringido'}
                </span>
              </div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Administración Integral y Cumplimiento
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Centro de Control sin PII en analíticas, cumplimiento RGPD/LOPDGDD y ARCO+, gestión de Academy, incidentes de seguridad y selección de personal. La asignación de ADMIN es exclusiva de SUPERADMIN.
              </p>
              <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-white/10 text-xs">
                <span className={portal.eligibility.ADMIN.eligible ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-500'}>
                  {portal.eligibility.ADMIN.eligible
                    ? 'Elegible para candidatura a ADMIN'
                    : portal.eligibility.ADMIN.blockingReasons[0] || 'Requiere mayor trayectoria'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setTargetRole('ADMIN');
                    setTab('apply');
                  }}
                  className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
                >
                  Ver requisitos →
                </button>
              </div>
            </div>
          </div>

          {/* Embedded Syllabus + Structured Reader */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <aside className="lg:col-span-4 rounded-3xl glass-panel p-4 space-y-4">
              <div className="px-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Temario oficial de preparación
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Estudia cada módulo antes de realizar tu examen. Aprobar el temario o examen no otorga el rol automáticamente.
                </p>
              </div>

              <div className="space-y-1.5">
                {trainingModules.map((mod) => {
                  const active = activeTrainingModule?.id === mod.id;
                  const done = mod.progressStatus === 'COMPLETED';
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => setSelectedTrainingId(mod.id)}
                      className={`w-full rounded-2xl px-3.5 py-3 text-left transition-colors flex items-start justify-between gap-2 text-xs ${
                        active
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'glass-control text-slate-700 dark:text-slate-200 hover:bg-white/90 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="space-y-0.5 min-w-0">
                        <span className={`block text-[10px] font-semibold uppercase ${active ? 'text-blue-100' : 'text-slate-400'}`}>
                          {mod.targetRole} · {mod.estimatedMinutes} min
                        </span>
                        <span className="block font-medium leading-snug">{mod.title}</span>
                      </div>
                      {done && (
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 mt-0.5 ${active ? 'text-white' : 'text-emerald-500'}`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {!portal.staffTraining?.canAccessAdminTraining && (
                <div className="rounded-2xl glass-control p-3.5 flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
                  <span>
                    Los módulos específicos de <strong>ADMIN</strong> se desbloquean únicamente cuando cumples los requisitos de elegibilidad para ADMIN o tienes una candidatura activa para ese puesto.
                  </span>
                </div>
              )}
            </aside>

            <section className="lg:col-span-8 rounded-3xl glass-panel p-6 space-y-5">
              {!activeTrainingModule ? (
                <EmptyState
                  icon={<BookOpen className="w-6 h-6" />}
                  title="Selecciona un módulo de formación"
                  description="Elige cualquier tema del panel izquierdo para comenzar tu preparación."
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/70 dark:border-white/10 pb-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          Formación {activeTrainingModule.targetRole}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="w-3 h-3" />
                          {activeTrainingModule.estimatedMinutes} min
                        </span>
                      </div>
                      <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                        {activeTrainingModule.title}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        {activeTrainingModule.summary}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={
                        savingTrainingId === activeTrainingModule.id ||
                        activeTrainingModule.progressStatus === 'COMPLETED'
                      }
                      onClick={() => void handleCompleteTrainingModule(activeTrainingModule)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap ${
                        activeTrainingModule.progressStatus === 'COMPLETED'
                          ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                          : 'bg-blue-600 text-white hover:bg-blue-700'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {activeTrainingModule.progressStatus === 'COMPLETED'
                          ? 'Módulo completado'
                          : savingTrainingId === activeTrainingModule.id
                          ? 'Guardando...'
                          : 'Marcar módulo completado'}
                      </span>
                    </button>
                  </div>

                  <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {activeTrainingModule.contentMarkdown.split('\n\n').map((block, idx) => {
                      const trimmed = block.trim();
                      if (!trimmed) return null;
                      if (trimmed.startsWith('## ')) {
                        return (
                          <h3 key={idx} className="font-display text-base font-bold text-slate-900 dark:text-white pt-1">
                            {trimmed.replace(/^##\s+/, '')}
                          </h3>
                        );
                      }
                      if (trimmed.startsWith('### ')) {
                        return (
                          <h4 key={idx} className="font-display text-sm font-semibold text-blue-700 dark:text-blue-300 pt-1">
                            {trimmed.replace(/^###\s+/, '')}
                          </h4>
                        );
                      }
                      if (trimmed.startsWith('- ') || trimmed.startsWith('1. ')) {
                        return (
                          <ul key={idx} className="list-disc pl-5 space-y-1.5">
                            {trimmed.split('\n').map((line, i) => (
                              <li key={i}>{line.replace(/^(-|\d+\.)\s+/, '')}</li>
                            ))}
                          </ul>
                        );
                      }
                      return (
                        <p key={idx} className="whitespace-pre-line">
                          {trimmed}
                        </p>
                      );
                    })}
                  </div>

                  {activeTrainingModule.keyPoints.length > 0 && (
                    <div className="rounded-2xl glass-control p-4 space-y-2 text-xs">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        Puntos clave de evaluación
                      </p>
                      <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                        {activeTrainingModule.keyPoints.map((kp, i) => (
                          <li key={i}>{kp}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {activeTrainingModule.practicalCases.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        Casos prácticos orientativos
                      </p>
                      {activeTrainingModule.practicalCases.map((pc, i) => (
                        <div key={i} className="rounded-2xl glass-control p-4 space-y-1.5 text-xs">
                          <p className="font-semibold text-slate-900 dark:text-white">
                            Supuesto: {pc.scenario}
                          </p>
                          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                            <strong className="text-emerald-700 dark:text-emerald-300">Criterio esperado: </strong>
                            {pc.expectedAction}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 1: MIS CANDIDATURAS */}
      {tab === 'my_applications' && (
        <div className="space-y-4">
          {portal.applications.length === 0 ? (
            <EmptyState
              icon={<FileText className="w-6 h-6" />}
              title="Aún no has enviado ninguna candidatura"
              description="Si conoces a fondo MyStudent y quieres ayudar a mantener una comunidad sana y segura, puedes presentar una solicitud para Moderador o Administrador."
              actionLabel="Comenzar postulación"
              onAction={() => setTab('apply')}
            />
          ) : (
            portal.applications.map((app) => {
              const matchingExam = portal.availableExams.find((e) => e.targetRole === app.targetRole);
              const appAttempts = portal.attempts.filter((at) => at.applicationId === app.id);
              const inProgressAttempt = appAttempts.find((at) => at.status === 'IN_PROGRESS');
              const canTakeExam =
                matchingExam &&
                ['SUBMITTED', 'EXAM_PENDING', 'EXAM_IN_PROGRESS', 'UNDER_REVIEW', 'INTERVIEW_REQUESTED'].includes(
                  app.status
                ) &&
                (Boolean(inProgressAttempt) || appAttempts.length < matchingExam.maxAttempts);

              return (
                <article
                  key={app.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          Puesto: {app.targetRole}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Estado: <strong className="text-slate-900 dark:text-white">{APPLICATION_STATUS_LABELS[app.status] || app.status}</strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {app.submittedAt
                            ? `Enviada el ${new Date(app.submittedAt).toLocaleDateString('es-ES')}`
                            : `Actualizada el ${new Date(app.updatedAt).toLocaleDateString('es-ES')}`}
                        </span>
                      </div>
                      <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                        Candidatura interna · {app.applicantUsername}
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {app.status === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDraftId(app.id);
                            setTargetRole(app.targetRole);
                            setMotivation(app.motivation);
                            setPriorExperience(app.priorExperience);
                            setAvailability(app.availability);
                            setPlatformKnowledge(app.platformKnowledge);
                            setHandledSituations(app.handledSituations);
                            setReadinessReasons(app.readinessReasons);
                            setTab('apply');
                          }}
                          className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          Editar / Enviar borrador
                        </button>
                      )}

                      {canTakeExam && matchingExam && (
                        <button
                          type="button"
                          disabled={startingExam}
                          onClick={() => void handleStartOrResumeExam(app.id, matchingExam.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          <span>
                            {inProgressAttempt
                              ? 'Reanudar examen en curso'
                              : `Realizar examen (${appAttempts.length}/${matchingExam.maxAttempts})`}
                          </span>
                        </button>
                      )}

                      {!['APPROVED', 'REJECTED', 'WITHDRAWN'].includes(app.status) && (
                        <button
                          type="button"
                          onClick={() => void handleWithdrawOrDelete(app.id, app.status === 'DRAFT')}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{app.status === 'DRAFT' ? 'Eliminar borrador' : 'Retirar candidatura'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {app.publicResolutionNote && (
                    <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 p-4 space-y-1">
                      <p className="text-xs font-semibold text-blue-900 dark:text-blue-200">
                        Comunicación oficial de administración
                      </p>
                      <p className="text-sm text-blue-800 dark:text-blue-100 whitespace-pre-wrap">
                        {app.publicResolutionNote}
                      </p>
                    </div>
                  )}

                  {app.status === 'APPROVED' && (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-4 flex items-center gap-3 text-xs text-emerald-800 dark:text-emerald-200">
                      <UserCheck className="w-4 h-4 shrink-0" />
                      <span>
                        {app.assignedRoleAt
                          ? `Tu rol oficial fue activado el ${new Date(app.assignedRoleAt).toLocaleString('es-ES')}.`
                          : 'Tu candidatura está aprobada. Un administrador autorizado activará tu nuevo rol manualmente y recibirás notificación.'}
                      </span>
                    </div>
                  )}

                  {app.timeline.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold text-slate-500">
                        Historial público de tu proceso
                      </h3>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                        {app.timeline.map((ev) => (
                          <div
                            key={ev.id}
                            className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-slate-800 dark:text-slate-200">
                              <strong>{ev.newStatus ? APPLICATION_STATUS_LABELS[ev.newStatus] || ev.newStatus : ev.decisionType}</strong>
                              {ev.message ? ` · ${ev.message}` : ''}
                            </span>
                            <span className="font-mono tabular-nums text-slate-400">
                              {new Date(ev.createdAt).toLocaleString('es-ES')}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: EXÁMENES DISPONIBLES Y RESULTADOS */}
      {tab === 'exams' && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Exámenes disponibles para tus candidaturas activas
            </h2>

            {!activeApplication ? (
              <p className="text-sm text-slate-500">
                Envía una candidatura primero para desbloquear el examen correspondiente al puesto solicitado.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {portal.availableExams
                  .filter((e) => e.targetRole === activeApplication.targetRole)
                  .map((exam) => {
                    const used = portal.attempts.filter(
                      (a) => a.applicationId === activeApplication.id && a.examId === exam.id
                    );
                    const inProg = used.find((a) => a.status === 'IN_PROGRESS');
                    const remainingAttempts = Math.max(0, exam.maxAttempts - used.length);
                    return (
                      <div
                        key={exam.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3"
                      >
                        <div className="text-xs text-slate-500">
                          Puesto: <strong className="text-slate-900 dark:text-white">{exam.targetRole}</strong>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono tabular-nums">{exam.questionCount} preguntas</span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono tabular-nums">{exam.durationMinutes} min</span>
                        </div>
                        <h3 className="font-semibold text-slate-900 dark:text-white">{exam.title}</h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {exam.description}
                        </p>
                        {exam.instructions && (
                          <p className="text-xs text-slate-500 italic">{exam.instructions}</p>
                        )}
                        <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                          <span className="font-mono tabular-nums text-slate-500">
                            Intentos: {used.length}/{exam.maxAttempts} · Mínimo orientativo: {exam.passingScorePercent}%
                          </span>
                          {(inProg || remainingAttempts > 0) && (
                            <button
                              type="button"
                              disabled={startingExam}
                              onClick={() =>
                                void handleStartOrResumeExam(activeApplication.id, exam.id)
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                            >
                              <PlayCircle className="w-3.5 h-3.5" />
                              <span>{inProg ? 'Reanudar intento' : 'Iniciar examen'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Mis exámenes realizados y resultados publicados
            </h2>

            {portal.attempts.length === 0 ? (
              <p className="text-sm text-slate-500">Todavía no has iniciado ningún examen.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-medium">Examen</th>
                      <th className="px-4 py-3 font-medium">Intento</th>
                      <th className="px-4 py-3 font-medium">Estado evaluación</th>
                      <th className="px-4 py-3 font-medium text-right">Nota / Provisional</th>
                      <th className="px-4 py-3 font-medium text-right">Tiempo</th>
                      <th className="px-4 py-3 font-medium text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {portal.attempts.map((att) => (
                      <tr key={att.id}>
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                          {att.examTitle} · {att.targetRole}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">#{att.attemptNumber}</td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {att.status === 'IN_PROGRESS'
                            ? 'En curso'
                            : att.evaluationStatus === 'COMPLETED'
                            ? 'Evaluación completa'
                            : att.evaluationStatus === 'PARTIALLY_GRADED'
                            ? 'Corrección parcial'
                            : 'Pendiente de revisión manual'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                          {att.status === 'IN_PROGRESS'
                            ? '—'
                            : `${att.percentage ?? 0}% (${att.totalScore ?? 0}/${att.maxScore ?? 0})`}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                          {Math.round((att.timeSpentSeconds || 0) / 60)} min
                        </td>
                        <td className="px-4 py-3 text-right">
                          {att.status === 'IN_PROGRESS' ? (
                            <button
                              type="button"
                              onClick={() => setActiveExamAttempt(att)}
                              className="text-blue-600 font-semibold hover:underline"
                            >
                              Continuar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSelectedAttemptDetail(att)}
                              className="text-blue-600 font-semibold hover:underline"
                            >
                              Ver desglose
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: FORMULARIO DE POSTULACIÓN */}
      {tab === 'apply' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Form */}
          <section className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {editingDraftId ? 'Editar borrador de candidatura' : 'Formulario oficial de candidatura'}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Puedes guardar un borrador en cualquier momento o enviarlo directamente para acceder a la fase de examen.
              </p>
            </div>

            {activeApplication && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-800 dark:text-amber-200">
                Actualmente tienes una candidatura activa para <strong>{activeApplication.targetRole}</strong> ({APPLICATION_STATUS_LABELS[activeApplication.status] || activeApplication.status}). No puedes enviar una solicitud duplicada mientras exista otra pendiente.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                <span>Nombre de usuario</span>
                <input
                  type="text"
                  value={usernameValue}
                  disabled
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-600 dark:text-slate-300"
                />
              </label>

              <label className="space-y-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                <span>Puesto solicitado</span>
                <select
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value as RecruitmentRole)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="MODERATOR">MODERATOR (Moderación y convivencia)</option>
                  <option value="ADMIN">ADMIN (Administración integral y operaciones)</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
              <span>Motivación</span>
              <textarea
                rows={3}
                value={motivation}
                onChange={(e) => setMotivation(e.target.value)}
                placeholder="¿Por qué deseas formar parte del equipo interno de MyStudent?"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                <span>Experiencia previa</span>
                <textarea
                  rows={3}
                  value={priorExperience}
                  onChange={(e) => setPriorExperience(e.target.value)}
                  placeholder="Experiencia moderando comunidades, coordinando grupos de estudio o gestionando incidencias."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                <span>Disponibilidad horaria</span>
                <textarea
                  rows={3}
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value)}
                  placeholder="Franjas y días habituales en los que podrías atender reportes, soporte o revisiones."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <label className="block space-y-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
              <span>Conocimientos de MyStudent</span>
              <textarea
                rows={3}
                value={platformKnowledge}
                onChange={(e) => setPlatformKnowledge(e.target.value)}
                placeholder="Explica qué módulos de MyStudent utilizas con mayor soltura (Académico, Horario, Clases, Comunidad, Gamificación, Soporte, Privacidad...)."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="block space-y-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
              <span>Situaciones que hayas gestionado anteriormente</span>
              <textarea
                rows={3}
                value={handledSituations}
                onChange={(e) => setHandledSituations(e.target.value)}
                placeholder="Describe un conflicto real o problema técnico/de convivencia que resolviste con criterio."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="block space-y-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
              <span>Motivos por los que consideras que estás preparado/a</span>
              <textarea
                rows={3}
                value={readinessReasons}
                onChange={(e) => setReadinessReasons(e.target.value)}
                placeholder="Resume tu madurez, imparcialidad, respeto por la privacidad y compromiso con las normas."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </label>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={savingApp || Boolean(activeApplication)}
                onClick={() => void submitApplication('DRAFT')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Guardar borrador</span>
              </button>
              <button
                type="button"
                disabled={savingApp || !selectedEligibility.eligible || Boolean(activeApplication)}
                onClick={() => void submitApplication('SUBMIT')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{savingApp ? 'Enviando...' : 'Enviar candidatura'}</span>
              </button>
            </div>
          </section>

          {/* Right: Live Requirements Checklist */}
          <aside className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Requisitos para {targetRole}
              </h2>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {selectedEligibility.checks.map((chk) => (
                <div key={chk.key} className="py-2.5 flex items-start gap-2.5 text-xs">
                  {chk.met ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">{chk.label}</p>
                    <p className="text-slate-500">{chk.detail}</p>
                  </div>
                </div>
              ))}
            </div>

            {portal.settings.extraRequirementsNote && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs text-slate-600 dark:text-slate-300">
                <strong className="block mb-1 text-slate-800 dark:text-slate-200">
                  Criterios del equipo
                </strong>
                {portal.settings.extraRequirementsNote}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Modal: Breakdown & feedback of completed candidate attempt */}
      <Modal
        open={Boolean(selectedAttemptDetail)}
        onClose={() => setSelectedAttemptDetail(null)}
        title={selectedAttemptDetail ? `${selectedAttemptDetail.examTitle} · Intento #${selectedAttemptDetail.attemptNumber}` : ''}
        subtitle="Detalle publicado de tu evaluación (sin exponer claves del banco privado)."
        maxWidthClass="max-w-2xl"
      >
        {selectedAttemptDetail && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-slate-500">Nota</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums">
                  {selectedAttemptDetail.percentage ?? 0}%
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-slate-500">Correctas</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-600">
                  {selectedAttemptDetail.correctCount ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-slate-500">Incorrectas</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-red-600">
                  {selectedAttemptDetail.incorrectCount ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-slate-500">Por revisar</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-600">
                  {selectedAttemptDetail.pendingManualCount ?? 0}
                </p>
              </div>
            </div>

            {Array.isArray(selectedAttemptDetail.categoryBreakdown) && (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Categoría</th>
                      <th className="px-3 py-2 text-right">Correctas</th>
                      <th className="px-3 py-2 text-right">Incorrectas</th>
                      <th className="px-3 py-2 text-right">Pendientes</th>
                      <th className="px-3 py-2 text-right">Puntos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {selectedAttemptDetail.categoryBreakdown.map((c) => (
                      <tr key={c.categoryId}>
                        <td className="px-3 py-2 font-medium">{c.categoryName}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-600">
                          {c.correctCount}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-red-600">
                          {c.incorrectCount}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-amber-600">
                          {c.pendingCount}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {c.earned}/{c.max} ({c.percentage}%)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {selectedAttemptDetail.answers.some((a) => a.reviewerFeedback) && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Comentarios de corrección del equipo
                </h3>
                {selectedAttemptDetail.answers
                  .filter((a) => a.reviewerFeedback)
                  .map((a) => {
                    const q = selectedAttemptDetail.questionSnapshot.find(
                      (item) => item.questionId === a.questionId
                    );
                    return (
                      <div
                        key={a.questionId}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1"
                      >
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {q?.prompt || 'Pregunta de desarrollo'}
                        </p>
                        <p className="text-slate-600 dark:text-slate-300">
                          Puntuación: <strong className="font-mono tabular-nums">{a.pointsEarned}/{a.maxPoints}</strong> · {a.reviewerFeedback}
                        </p>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
