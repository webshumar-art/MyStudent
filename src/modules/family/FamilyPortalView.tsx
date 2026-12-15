import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  GraduationCap,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { BlurFade } from '../../components/ui/MotionEffects.tsx';
import { Button, Checkbox, Input, Select, Switch } from '../../components/ui/FormControls.tsx';
import { DataTable, type DataTableColumn } from '../../components/ui/DataTable.tsx';
import type {
  AnyAppRoute,
  FamilyPermissionsMap,
  FamilyPortalOverview,
  FamilyPortalStudentCard,
  FamilyRelationshipType,
} from '../../types/mystudent.ts';

export type FamilyPortalTab =
  | 'overview'
  | 'children'
  | 'grades'
  | 'subjects'
  | 'progress'
  | 'calendar'
  | 'notifications'
  | 'settings';

const RELATIONSHIP_LABELS: Record<string, string> = {
  MOTHER: 'Madre',
  FATHER: 'Padre',
  LEGAL_GUARDIAN: 'Tutor/a legal',
  TUTOR: 'Tutor educativo',
  OTHER: 'Familiar autorizado',
};

const PERMISSION_SHORT_LABELS: Array<{ key: keyof FamilyPermissionsMap; label: string }> = [
  { key: 'grades', label: 'Notas' },
  { key: 'exams', label: 'Exámenes' },
  { key: 'subjects', label: 'Asignaturas' },
  { key: 'topics', label: 'Temas' },
  { key: 'progress', label: 'Progreso' },
  { key: 'tasks', label: 'Tareas' },
  { key: 'calendar', label: 'Calendario' },
];

interface DashboardPayload {
  student: FamilyPortalStudentCard['student'];
  relationshipType: FamilyRelationshipType;
  permissions: FamilyPermissionsMap;
  summary: {
    subjectsCount: number | null;
    publishedGradesCount: number | null;
    publishedAverageOnTen: number | null;
    upcomingScheduledCount: number | null;
    upcomingExamsCount: number | null;
    tasksCompleted: number | null;
    tasksTotal: number | null;
  };
  latestGrades: Array<{
    id: string;
    subjectId: string;
    subjectName: string;
    subjectColor: string;
    term: number;
    gradeType: string;
    gradeLabel: string | null;
    assessmentName: string;
    score: number;
    maxScore: number;
    gradedAt: string;
    comment: string;
    publishedAt: string | null;
  }>;
  upcomingPublications: Array<{
    publicationId: string;
    subjectName: string;
    subjectColor: string;
    scheduledAt: string;
    timezone: string;
    term: number;
  }>;
  upcomingExams: Array<{
    id: string;
    title: string;
    examDate: string;
    startTime: string | null;
    subjectName: string | null;
    prepStatus: string;
  }>;
  recentTasks: Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    dueDate: string | null;
  }>;
}

interface GradesPayload {
  grades: DashboardPayload['latestGrades'];
  upcomingScheduled: DashboardPayload['upcomingPublications'];
  publishedGroups: Array<{
    id: string;
    title: string;
    description: string;
    publishedAt: string | null;
  }>;
  exams: Array<{
    id: string;
    title: string;
    subjectId: string | null;
    examDate: string;
    term: number | null;
    prepStatus: string;
  }>;
}

interface SubjectsPayload {
  subjects: Array<{
    id: string;
    name: string;
    color: string;
    teacher: string;
    classroom: string;
    description: string;
    topicsJson: string[];
  }>;
  notesSummary: Array<{
    id: string;
    subjectId: string | null;
    title: string;
    summary: string;
    category: string;
    studyStatus: string;
    topicTags: string[];
    learnedDate: string | null;
    updatedAt: string;
  }>;
  permissions: { subjects: boolean; topics: boolean };
}

interface ProgressPayload {
  gradesIncluded: boolean;
  gradeEvolution: Array<{
    id: string;
    label: string;
    subjectName: string;
    subjectColor: string;
    term: number;
    date: string;
    scoreOnTen: number;
  }>;
  termComparison: Array<{ term: number; averageOnTen: number | null; count: number }>;
  totalStudyMinutes: number;
  sessionsCount: number;
  subjectProgress: Array<{
    id: string;
    name: string;
    color: string;
    topicsCount: number | null;
    tasksTotal: number | null;
    tasksCompleted: number | null;
    studyMinutes: number;
    averageOnTen: number | null;
  }>;
}

interface CalendarPayload {
  events: Array<{
    id: string;
    title: string;
    eventType: string;
    startAt: string;
    endAt: string | null;
    allDay: boolean;
    subjectName: string | null;
    subjectColor: string;
  }>;
  exams: Array<{
    id: string;
    title: string;
    examDate: string;
    startTime: string | null;
    status: string;
    subjectName: string | null;
    subjectColor: string;
  }>;
  tasks: Array<{
    id: string;
    title: string;
    dueDate: string;
    status: string;
    priority: string;
    subjectName: string | null;
  }>;
  upcomingPublications: DashboardPayload['upcomingPublications'];
}

interface FamilyNotifPrefs {
  linkRequests: boolean;
  linkUpdates: boolean;
  gradePublished: boolean;
  termSummaryPublished: boolean;
  scheduledUpcoming: boolean;
  accessAlerts: boolean;
}

interface NotificationListItem {
  id: string;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

function normalizeTab(raw?: string): FamilyPortalTab {
  if (
    raw === 'overview' ||
    raw === 'children' ||
    raw === 'grades' ||
    raw === 'subjects' ||
    raw === 'progress' ||
    raw === 'calendar' ||
    raw === 'notifications' ||
    raw === 'settings'
  ) {
    return raw;
  }
  return 'overview';
}

function PermissionDisabledCard({
  title,
  studentName,
}: {
  title: string;
  studentName?: string;
}) {
  return (
    <div className="ms-surface rounded-3xl p-8 text-center space-y-2.5 max-w-xl mx-auto">
      <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center mx-auto">
        <Lock className="w-5 h-5" />
      </div>
      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
        {title}
      </h3>
      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
        {studentName ? `${studentName} no ha habilitado` : 'El estudiante no ha habilitado'} este permiso para tu vínculo familiar en este momento.
      </p>
    </div>
  );
}

export function FamilyPortalView({
  activeSubTab,
  onSubTabChange,
  onNavigate,
  pendingFamilyInvite,
  onConsumedFamilyInvite,
}: {
  activeSubTab?: string;
  onSubTabChange?: (subTab: FamilyPortalTab) => void;
  onNavigate?: (route: AnyAppRoute, subTab?: string) => void;
  pendingFamilyInvite?: string | null;
  onConsumedFamilyInvite?: () => void;
}) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const tab = normalizeTab(activeSubTab);

  const [overview, setOverview] = useState<FamilyPortalOverview>({
    students: [],
    pendingRequests: [],
  });
  const [selectedStudentId, setSelectedStudentId] = useState<string>(() => {
    try {
      return localStorage.getItem('mystudent_family_selected_student') || '';
    } catch {
      return '';
    }
  });
  const [loadingOverview, setLoadingOverview] = useState(true);

  // Per-tab payloads
  const [loadingTab, setLoadingTab] = useState(false);
  const [tabPermissionError, setTabPermissionError] = useState<string | null>(null);
  const [dashboardData, setDashboardData] = useState<DashboardPayload | null>(null);
  const [gradesData, setGradesData] = useState<GradesPayload | null>(null);
  const [subjectsData, setSubjectsData] = useState<SubjectsPayload | null>(null);
  const [progressData, setProgressData] = useState<ProgressPayload | null>(null);
  const [calendarData, setCalendarData] = useState<CalendarPayload | null>(null);
  const [notificationsList, setNotificationsList] = useState<NotificationListItem[]>([]);
  const [notifPrefs, setNotifPrefs] = useState<FamilyNotifPrefs>({
    linkRequests: true,
    linkUpdates: true,
    gradePublished: true,
    termSummaryPublished: true,
    scheduledUpcoming: true,
    accessAlerts: true,
  });

  // Grade filters
  const [gradeTermFilter, setGradeTermFilter] = useState<'ALL' | '1' | '2' | '3'>('ALL');
  const [gradeSubjectFilter, setGradeSubjectFilter] = useState<string>('ALL');

  // Link student modal
  const [linkModalOpen, setLinkModalOpen] = useState(Boolean(pendingFamilyInvite));
  const [inviteInput, setInviteInput] = useState(pendingFamilyInvite || '');
  const [previewResult, setPreviewResult] = useState<{
    valid: boolean;
    reason?: string;
    inviteKind?: string;
    expiresAt?: string;
  } | null>(null);
  const [checkingPreview, setCheckingPreview] = useState(false);
  const [relationshipType, setRelationshipType] = useState<FamilyRelationshipType>(
    profile?.role === 'LEGAL_GUARDIAN' ? 'LEGAL_GUARDIAN' : 'MOTHER'
  );
  const [minorConsent, setMinorConsent] = useState(false);
  const [redeemingInvite, setRedeemingInvite] = useState(false);

  // Confirm self-unlink
  const [confirmUnlinkId, setConfirmUnlinkId] = useState<string | null>(null);
  const [savingPrefKey, setSavingPrefKey] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiFetch<FamilyPortalOverview>('/api/family/portal/overview');
      setOverview(res);
      setSelectedStudentId((prev) => {
        if (prev && res.students.some((s) => s.student.id === prev)) return prev;
        return res.students[0]?.student.id || '';
      });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo cargar tu portal familiar.',
        'error'
      );
    } finally {
      setLoadingOverview(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!pendingFamilyInvite) return;
    setInviteInput(pendingFamilyInvite);
    setLinkModalOpen(true);
  }, [pendingFamilyInvite]);

  useEffect(() => {
    if (!selectedStudentId) return;
    try {
      localStorage.setItem('mystudent_family_selected_student', selectedStudentId);
    } catch {
      // ignore storage errors
    }
  }, [selectedStudentId]);

  const activeCard = useMemo(
    () => overview.students.find((s) => s.student.id === selectedStudentId) || overview.students[0] || null,
    [overview.students, selectedStudentId]
  );

  // Clear stale student data immediately whenever switching students so zero data mixes
  useEffect(() => {
    setDashboardData(null);
    setGradesData(null);
    setSubjectsData(null);
    setProgressData(null);
    setCalendarData(null);
    setTabPermissionError(null);
    setGradeSubjectFilter('ALL');
    setGradeTermFilter('ALL');
  }, [activeCard?.student.id]);

  // Fetch active tab data
  const loadTabData = useCallback(async () => {
    if (tab === 'children') return;
    if (tab === 'notifications' || tab === 'settings') {
      setLoadingTab(true);
      try {
        const [notifsRes, prefsRes] = await Promise.all([
          apiFetch<{ notifications?: NotificationListItem[] }>('/api/notifications?limit=30').catch(
            () => ({ notifications: [] })
          ),
          apiFetch<{ preferences: FamilyNotifPrefs }>('/api/family/notification-preferences').catch(
            () => null
          ),
        ]);
        setNotificationsList(notifsRes.notifications || []);
        if (prefsRes?.preferences) setNotifPrefs(prefsRes.preferences);
      } finally {
        setLoadingTab(false);
      }
      return;
    }

    if (!activeCard) return;
    const studentId = activeCard.student.id;
    setLoadingTab(true);
    setTabPermissionError(null);

    try {
      if (tab === 'overview') {
        const d = await apiFetch<DashboardPayload>(`/api/family/portal/students/${studentId}/dashboard`);
        setDashboardData(d);
      } else if (tab === 'grades') {
        const g = await apiFetch<GradesPayload>(`/api/family/portal/students/${studentId}/grades`);
        setGradesData(g);
      } else if (tab === 'subjects') {
        const s = await apiFetch<SubjectsPayload>(`/api/family/portal/students/${studentId}/subjects`);
        setSubjectsData(s);
      } else if (tab === 'progress') {
        const p = await apiFetch<ProgressPayload>(`/api/family/portal/students/${studentId}/progress`);
        setProgressData(p);
      } else if (tab === 'calendar') {
        const c = await apiFetch<CalendarPayload>(`/api/family/portal/students/${studentId}/calendar`);
        setCalendarData(c);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No tienes permiso para ver esta sección.';
      setTabPermissionError(msg);
    } finally {
      setLoadingTab(false);
    }
  }, [tab, activeCard]);

  useEffect(() => {
    void loadTabData();
  }, [loadTabData]);

  // Safe invitation preview check
  useEffect(() => {
    const clean = inviteInput.trim();
    if (!linkModalOpen || clean.length < 4) {
      setPreviewResult(null);
      return;
    }
    const extracted = clean.includes('/family-invite/')
      ? clean.split('/family-invite/').pop()?.split(/[?#]/)[0] || clean
      : clean;

    const timer = window.setTimeout(async () => {
      setCheckingPreview(true);
      try {
        const res = await fetch(
          `/api/family/invitations/preview?code=${encodeURIComponent(extracted)}`
        );
        if (res.ok) {
          const data = await res.json();
          setPreviewResult(data);
        }
      } catch {
        setPreviewResult(null);
      } finally {
        setCheckingPreview(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [inviteInput, linkModalOpen]);

  const handleRedeemInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inviteInput.trim();
    const codeOrToken = raw.includes('/family-invite/')
      ? raw.split('/family-invite/').pop()?.split(/[?#]/)[0] || raw
      : raw;
    if (!codeOrToken) {
      showToast('Introduce el código o enlace proporcionado por el estudiante.', 'error');
      return;
    }
    if (!minorConsent) {
      showToast(
        'Debes confirmar la autorización legal / parental para solicitar la vinculación.',
        'error'
      );
      return;
    }

    setRedeemingInvite(true);
    try {
      const res = await apiFetch<{ message?: string }>('/api/family/invitations/redeem', {
        method: 'POST',
        body: JSON.stringify({
          codeOrToken,
          relationshipType,
          minorConsentAcknowledged: true,
        }),
      });
      showToast(
        res.message ||
          'Solicitud enviada. El estudiante debe aprobarla desde su cuenta antes de compartir datos.',
        'success'
      );
      setLinkModalOpen(false);
      setInviteInput('');
      setPreviewResult(null);
      onConsumedFamilyInvite?.();
      await loadOverview();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo procesar la invitación.',
        'error'
      );
    } finally {
      setRedeemingInvite(false);
    }
  };

  const handleSelfUnlink = async (linkId: string) => {
    try {
      await apiFetch(`/api/family/links/${linkId}`, { method: 'DELETE' });
      setConfirmUnlinkId(null);
      showToast('Vínculo familiar cerrado correctamente.', 'info');
      await loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo desvincular.', 'error');
    }
  };

  const toggleNotifPref = async (key: keyof FamilyNotifPrefs) => {
    const nextVal = !notifPrefs[key];
    setSavingPrefKey(key);
    setNotifPrefs((prev) => ({ ...prev, [key]: nextVal }));
    try {
      const res = await apiFetch<{ preferences: FamilyNotifPrefs }>(
        '/api/family/notification-preferences',
        {
          method: 'PUT',
          body: JSON.stringify({ [key]: nextVal }),
        }
      );
      setNotifPrefs(res.preferences);
      showToast('Preferencia guardada.', 'success');
    } catch {
      setNotifPrefs((prev) => ({ ...prev, [key]: !nextVal }));
      showToast('No se pudo actualizar la preferencia.', 'error');
    } finally {
      setSavingPrefKey(null);
    }
  };

  const filteredGrades = useMemo(() => {
    if (!gradesData) return [];
    return gradesData.grades.filter((g) => {
      if (gradeTermFilter !== 'ALL' && String(g.term || 1) !== gradeTermFilter) return false;
      if (gradeSubjectFilter !== 'ALL' && g.subjectId !== gradeSubjectFilter) return false;
      return true;
    });
  }, [gradesData, gradeTermFilter, gradeSubjectFilter]);

  const gradeSubjectOptions = useMemo(() => {
    if (!gradesData) return [];
    const map = new Map<string, string>();
    for (const g of gradesData.grades) {
      map.set(g.subjectId, g.subjectName);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [gradesData]);

  if (loadingOverview) {
    return <LoadingState rows={4} variant="workspace" label="Cargando MyStudent Family..." />;
  }

  const navTabs: Array<{ id: FamilyPortalTab; label: string }> = [
    { id: 'overview', label: 'Inicio' },
    { id: 'children', label: `Mis hijos (${overview.students.length})` },
    { id: 'grades', label: 'Notas' },
    { id: 'subjects', label: 'Asignaturas y temas' },
    { id: 'progress', label: 'Progreso' },
    { id: 'calendar', label: 'Calendario' },
    { id: 'notifications', label: 'Notificaciones' },
    { id: 'settings', label: 'Configuración' },
  ];

  const hasStudents = overview.students.length > 0;

  return (
    <BlurFade className="space-y-6">
      {/* Top Context Bar: Isolated Student Switcher + Link CTA */}
      <section className="ms-surface rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
            <ShieldCheck className="w-4 h-4" />
            <span>Portal Familiar de Solo Lectura</span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Hola, {profile?.firstName || profile?.displayName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {hasStudents
              ? activeCard
                ? `Consultando a ${activeCard.student.displayName} · ${activeCard.student.educationLevel}${activeCard.student.course ? ` · ${activeCard.student.course}` : ''}`
                : 'Selecciona un estudiante para consultar su seguimiento.'
              : 'Vincula la cuenta de tu hijo o estudiante mediante su código o enlace de invitación.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {overview.students.length > 1 && (
            <div className="flex items-center gap-1.5 p-1 rounded-2xl ms-surface-inset">
              {overview.students.map((card) => {
                const selected = card.student.id === activeCard?.student.id;
                return (
                  <button
                    key={card.student.id}
                    type="button"
                    onClick={() => setSelectedStudentId(card.student.id)}
                    className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                      selected
                        ? 'liquid-btn-primary text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Avatar name={card.student.displayName} src={card.student.avatarUrl} size="sm" />
                    <span>{card.student.firstName || card.student.displayName}</span>
                  </button>
                );
              })}
            </div>
          )}

          <Button
            variant="primary"
            size="sm"
            leftIcon={<UserPlus className="w-3.5 h-3.5" />}
            onClick={() => setLinkModalOpen(true)}
          >
            Vincular estudiante
          </Button>
        </div>
      </section>

      {/* Pending Approval Banner if family has awaiting links */}
      {overview.pendingRequests.length > 0 && (
        <section className="rounded-2xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              Tienes <strong>{overview.pendingRequests.length}</strong> solicitud(es) pendiente(s) de aprobación explícita por parte del estudiante.
            </span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className="w-3 h-3" />}
            onClick={() => void loadOverview()}
          >
            Comprobar estado
          </Button>
        </section>
      )}

      {/* Horizontal Sub-Navigation for Portal */}
      <nav
        aria-label="Secciones de MyStudent Family"
        className="flex items-center gap-1 overflow-x-auto border-b border-[var(--ms-border-subtle)]"
      >
        {navTabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSubTabChange?.(item.id)}
              className={`relative px-3.5 py-2.5 min-h-[40px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'text-[var(--ms-electric)]'
                  : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
              }`}
            >
              {item.label}
              {active && (
                <span className="pointer-events-none absolute inset-x-2.5 bottom-0 h-[2px] rounded-full bg-[var(--ms-electric)]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* No linked students fallback for data tabs */}
      {!hasStudents &&
        tab !== 'children' &&
        tab !== 'notifications' &&
        tab !== 'settings' && (
          <EmptyState
            icon={<Users className="w-7 h-7" />}
            title="Aún no tienes estudiantes vinculados"
            description="Pide al estudiante su código FAM o enlace de invitación desde su perfil (Familia y tutores) y envíale la solicitud de acceso."
            actionLabel="Vincular con código o enlace"
            onAction={() => setLinkModalOpen(true)}
          />
        )}

      {/* Loading / Permission Error for active data tab */}
      {hasStudents && loadingTab && (
        <LoadingState rows={3} variant="workspace" label="Cargando datos autorizados..." />
      )}

      {hasStudents &&
        !loadingTab &&
        tabPermissionError &&
        (tab === 'grades' || tab === 'subjects' || tab === 'progress' || tab === 'calendar') && (
          <PermissionDisabledCard
            title="Acceso restringido por el estudiante"
            studentName={activeCard?.student.firstName || activeCard?.student.displayName}
          />
        )}

      {/* ==================== TAB: INICIO (OVERVIEW) ==================== */}
      {hasStudents && tab === 'overview' && !loadingTab && dashboardData && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="ms-surface rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Media publicada</p>
              <p className="font-mono text-2xl font-bold text-blue-700 dark:text-blue-300 tabular-nums">
                {dashboardData.permissions.grades
                  ? dashboardData.summary.publishedAverageOnTen !== null
                    ? `${dashboardData.summary.publishedAverageOnTen}/10`
                    : '—'
                  : 'Privada'}
              </p>
              <p className="text-[11px] text-slate-400 tabular-nums">
                {dashboardData.permissions.grades
                  ? `${dashboardData.latestGrades.length} notas visibles`
                  : 'Sin permiso de notas'}
              </p>
            </div>

            <div className="ms-surface rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Próximos exámenes</p>
              <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {dashboardData.permissions.exams
                  ? dashboardData.summary.upcomingExamsCount ?? 0
                  : '—'}
              </p>
              <p className="text-[11px] text-slate-400">
                {dashboardData.permissions.exams ? 'En agenda académica' : 'Sin permiso'}
              </p>
            </div>

            <div className="ms-surface rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Asignaturas activas</p>
              <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {dashboardData.permissions.subjects
                  ? dashboardData.summary.subjectsCount ?? 0
                  : '—'}
              </p>
              <p className="text-[11px] text-slate-400">
                {dashboardData.permissions.subjects ? 'Curso actual' : 'Sin permiso'}
              </p>
            </div>

            <div className="ms-surface rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Tareas completadas</p>
              <p className="font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {dashboardData.permissions.tasks
                  ? `${dashboardData.summary.tasksCompleted ?? 0}/${dashboardData.summary.tasksTotal ?? 0}`
                  : '—'}
              </p>
              <p className="text-[11px] text-slate-400">
                {dashboardData.permissions.tasks ? 'Seguimiento de entregas' : 'Sin permiso'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Latest Published Grades */}
            <section className="lg:col-span-7 ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Últimas notas publicadas
                </h2>
                {dashboardData.permissions.grades && (
                  <button
                    type="button"
                    onClick={() => onSubTabChange?.('grades')}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Ver todas
                  </button>
                )}
              </div>

              {!dashboardData.permissions.grades ? (
                <p className="text-xs text-slate-500">
                  El estudiante no ha habilitado el acceso a sus calificaciones.
                </p>
              ) : dashboardData.latestGrades.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Aún no hay calificaciones publicadas por el estudiante.
                </p>
              ) : (
                <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                  {dashboardData.latestGrades.map((g) => (
                    <div
                      key={g.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {g.assessmentName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {g.subjectName} · {g.term}.º Trim. ·{' '}
                          {new Date(g.gradedAt).toLocaleDateString('es-ES')}
                        </p>
                      </div>
                      <span className="font-mono text-base font-bold text-blue-700 dark:text-blue-300 tabular-nums shrink-0">
                        {g.gradeLabel || `${g.score}/${g.maxScore}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {dashboardData.upcomingPublications.length > 0 && (
                <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Próximas publicaciones programadas (nota oculta hasta su fecha)
                  </p>
                  {dashboardData.upcomingPublications.map((up) => (
                    <div
                      key={up.publicationId}
                      className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300"
                    >
                      <span>
                        {up.subjectName} · {up.term}.º Trimestre
                      </span>
                      <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400 tabular-nums">
                        {new Date(up.scheduledAt).toLocaleString('es-ES')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Right Column: Upcoming Exams & Tasks */}
            <section className="lg:col-span-5 ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Agenda próxima
              </h2>

              {dashboardData.permissions.exams && dashboardData.upcomingExams.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-500">Exámenes</p>
                  <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                    {dashboardData.upcomingExams.map((ex) => (
                      <div key={ex.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {ex.title}
                          </p>
                          <p className="text-slate-500">
                            {ex.subjectName || 'General'}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                          {new Date(ex.examDate).toLocaleDateString('es-ES')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {dashboardData.permissions.tasks && dashboardData.recentTasks.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  <p className="text-xs font-semibold text-slate-500">Tareas recientes</p>
                  <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                    {dashboardData.recentTasks.map((t) => (
                      <div key={t.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {t.title}
                        </span>
                        <span
                          className={`text-[11px] font-semibold shrink-0 ${
                            t.status === 'COMPLETED'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {t.status === 'COMPLETED' ? 'Completada' : 'Pendiente'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(!dashboardData.permissions.exams || dashboardData.upcomingExams.length === 0) &&
                (!dashboardData.permissions.tasks || dashboardData.recentTasks.length === 0) && (
                  <p className="text-xs text-slate-500">
                    No hay próximos exámenes ni tareas visibles en este momento.
                  </p>
                )}
            </section>
          </div>
        </div>
      )}

      {/* ==================== TAB: MIS HIJOS ==================== */}
      {tab === 'children' && (
        <section className="space-y-4">
          {overview.students.length === 0 ? (
            <EmptyState
              icon={<Users className="w-7 h-7" />}
              title="Ningún estudiante vinculado todavía"
              description="Añade un estudiante usando su código FAM o enlace privado."
              actionLabel="Vincular estudiante"
              onAction={() => setLinkModalOpen(true)}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {overview.students.map((card) => {
                const isSelected = card.student.id === activeCard?.student.id;
                const enabledLabels = PERMISSION_SHORT_LABELS.filter(
                  (p) => card.permissions[p.key]
                ).map((p) => p.label);
                return (
                  <div
                    key={card.linkId}
                    className={`ms-surface rounded-3xl p-5 space-y-4 ${
                      isSelected ? 'ring-2 ring-blue-500/40' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={card.student.displayName}
                          src={card.student.avatarUrl}
                          size="lg"
                        />
                        <div className="min-w-0">
                          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                            {card.student.displayName}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {card.student.educationLevel}
                            {card.student.course ? ` · ${card.student.course}` : ''}
                            {card.student.schoolName ? ` · ${card.student.schoolName}` : ''}
                          </p>
                          <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                            Relación: {RELATIONSHIP_LABELS[card.relationshipType] || card.relationshipType}
                            {card.acceptedAt
                              ? ` · Desde ${new Date(card.acceptedAt).toLocaleDateString('es-ES')}`
                              : ''}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-semibold">Permisos activos: </span>
                      <span>
                        {enabledLabels.length > 0
                          ? enabledLabels.join(' · ')
                          : 'Ningún módulo habilitado todavía'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--ms-border-subtle)]">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          setSelectedStudentId(card.student.id);
                          onSubTabChange?.('overview');
                        }}
                      >
                        {isSelected ? 'Consultando ahora' : 'Abrir seguimiento'}
                      </Button>

                      {confirmUnlinkId === card.linkId ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => void handleSelfUnlink(card.linkId)}
                          >
                            Confirmar desvinculación
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmUnlinkId(null)}
                          >
                            Cancelar
                          </Button>
                        </div>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                          onClick={() => setConfirmUnlinkId(card.linkId)}
                          className="text-rose-600 dark:text-rose-400 border border-rose-500/25 hover:bg-rose-500/10"
                        >
                          Desvincular
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB: NOTAS ==================== */}
      {hasStudents && tab === 'grades' && !loadingTab && !tabPermissionError && gradesData && (
        <div className="space-y-5">
          {gradesData.publishedGroups.length > 0 && (
            <section className="ms-surface rounded-3xl p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Boletines y lotes publicados
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {gradesData.publishedGroups.map((grp) => (
                  <div key={grp.id} className="ms-surface-inset rounded-2xl p-4 space-y-1">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{grp.title}</p>
                    {grp.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{grp.description}</p>
                    )}
                    {grp.publishedAt && (
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums">
                        Publicado el {new Date(grp.publishedAt).toLocaleString('es-ES')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {gradesData.upcomingScheduled.length > 0 && (
            <section className="ms-surface rounded-3xl p-5 space-y-2.5">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Próximamente · Notas programadas</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                La calificación permanecerá oculta hasta que llegue su fecha de publicación oficial.
              </p>
              <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {gradesData.upcomingScheduled.map((up) => (
                  <div
                    key={up.publicationId}
                    className="py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {up.subjectName} · {up.term}.º Trimestre
                    </span>
                    <span className="font-mono text-blue-600 dark:text-blue-400 tabular-nums">
                      Disponible el {new Date(up.scheduledAt).toLocaleString('es-ES')}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Calificaciones publicadas ({filteredGrades.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Solo se muestran notas publicadas explícitamente por el estudiante.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={gradeTermFilter}
                  onChange={(val) => setGradeTermFilter(val as 'ALL' | '1' | '2' | '3')}
                  className="min-w-[175px]"
                  options={[
                    { value: 'ALL', label: 'Todos los trimestres' },
                    { value: '1', label: '1.er Trimestre' },
                    { value: '2', label: '2.º Trimestre' },
                    { value: '3', label: '3.er Trimestre' },
                  ]}
                />
                <Select
                  value={gradeSubjectFilter}
                  onChange={setGradeSubjectFilter}
                  className="min-w-[190px]"
                  options={[
                    { value: 'ALL', label: 'Todas las asignaturas' },
                    ...gradeSubjectOptions.map((s) => ({ value: s.id, label: s.name })),
                  ]}
                />
              </div>
            </div>

            <DataTable
              data={filteredGrades}
              rowKey={(g) => g.id}
              emptyIcon={<GraduationCap className="w-6 h-6" />}
              emptyTitle="Sin notas publicadas en este filtro"
              emptyDescription="Cuando el estudiante publique sus evaluaciones o llegue la fecha programada, aparecerán aquí."
              columns={[
                {
                  key: 'assessmentName',
                  header: 'Evaluación',
                  sortable: true,
                  sortValue: (g) => g.assessmentName,
                  render: (g) => (
                    <div>
                      <p className="font-semibold text-[var(--ms-text)]">{g.assessmentName}</p>
                      {g.comment && (
                        <p className="text-[11px] text-[var(--ms-text-muted)]">{g.comment}</p>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'subjectName',
                  header: 'Asignatura',
                  sortable: true,
                  sortValue: (g) => g.subjectName,
                  render: (g) => (
                    <span className="inline-flex items-center gap-2 text-[var(--ms-text)]">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: g.subjectColor || 'var(--ms-electric)' }}
                      />
                      {g.subjectName}
                    </span>
                  ),
                },
                {
                  key: 'term',
                  header: 'Trimestre',
                  sortable: true,
                  sortValue: (g) => g.term,
                  render: (g) => (
                    <span className="text-[var(--ms-text-muted)] tabular-nums">{g.term}.º Trim.</span>
                  ),
                },
                {
                  key: 'gradedAt',
                  header: 'Fecha',
                  sortable: true,
                  sortValue: (g) => new Date(g.gradedAt).getTime(),
                  render: (g) => (
                    <span className="font-mono text-[var(--ms-text-muted)] tabular-nums">
                      {new Date(g.gradedAt).toLocaleDateString('es-ES')}
                    </span>
                  ),
                },
                {
                  key: 'score',
                  header: 'Calificación',
                  align: 'right',
                  sortable: true,
                  sortValue: (g) => (g.maxScore > 0 ? g.score / g.maxScore : g.score),
                  render: (g) => (
                    <span className="font-mono font-bold text-[var(--ms-electric)] tabular-nums">
                      {g.gradeLabel || `${g.score}/${g.maxScore}`}
                    </span>
                  ),
                },
              ] satisfies DataTableColumn<DashboardPayload['latestGrades'][number]>[]}
            />
          </section>
        </div>
      )}

      {/* ==================== TAB: ASIGNATURAS Y TEMAS ==================== */}
      {hasStudents && tab === 'subjects' && !loadingTab && !tabPermissionError && subjectsData && (
        <div className="space-y-5">
          {subjectsData.subjects.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="w-6 h-6" />}
              title="Sin asignaturas registradas"
              description="El estudiante aún no ha configurado sus asignaturas."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {subjectsData.subjects.map((subj) => {
                const subjNotes = subjectsData.notesSummary.filter((n) => n.subjectId === subj.id);
                return (
                  <article key={subj.id} className="ms-surface rounded-3xl p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: subj.color || '#2563EB' }}
                        />
                        <div className="min-w-0">
                          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                            {subj.name}
                          </h3>
                          {subjectsData.permissions.subjects && (subj.teacher || subj.classroom) && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {[subj.teacher, subj.classroom].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {subjectsData.permissions.subjects && subj.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {subj.description}
                      </p>
                    )}

                    {subjectsData.permissions.topics && (
                      <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/70 space-y-2">
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Temas trabajados ({Array.isArray(subj.topicsJson) ? subj.topicsJson.length : 0})
                        </p>
                        {Array.isArray(subj.topicsJson) && subj.topicsJson.length > 0 ? (
                          <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                            {subj.topicsJson.map((topic, idx) => (
                              <li key={`${subj.id}-topic-${idx}`} className="flex items-center gap-2">
                                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>{topic}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-slate-400">Sin temas listados todavía.</p>
                        )}

                        {subjNotes.length > 0 && (
                          <div className="pt-1.5 space-y-1">
                            <p className="text-[11px] font-semibold text-slate-500">
                              Últimos temas de apuntes ({subjNotes.length})
                            </p>
                            {subjNotes.slice(0, 3).map((note) => (
                              <p key={note.id} className="text-xs text-slate-600 dark:text-slate-300 truncate">
                                • {note.title}
                                {note.summary ? ` — ${note.summary}` : ''}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB: PROGRESO ==================== */}
      {hasStudents && tab === 'progress' && !loadingTab && !tabPermissionError && progressData && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            <div className="ms-surface rounded-2xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Tiempo de estudio registrado</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {progressData.totalStudyMinutes} min
              </p>
            </div>
            <div className="ms-surface rounded-2xl p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Sesiones completadas</p>
              <p className="mt-1 font-mono text-2xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                {progressData.sessionsCount}
              </p>
            </div>
            <div className="ms-surface rounded-2xl p-4 col-span-2 sm:col-span-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Evolución de notas</p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-700 dark:text-slate-200">
                {progressData.gradesIncluded
                  ? `${progressData.gradeEvolution.length} evaluaciones publicadas`
                  : 'Oculta (permiso Notas desactivado)'}
              </p>
            </div>
          </div>

          {progressData.gradesIncluded && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* SVG Evolution Chart */}
              <section className="lg:col-span-7 ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-blue-600" />
                    <span>Evolución de calificaciones publicadas</span>
                  </h2>
                </div>

                {progressData.gradeEvolution.length < 2 ? (
                  <p className="text-xs text-slate-500">
                    Se necesitan al menos 2 notas publicadas para trazar la curva de evolución.
                  </p>
                ) : (
                  <div className="w-full overflow-x-auto">
                    {(() => {
                      const pts = progressData.gradeEvolution.slice(-14);
                      const w = 520;
                      const h = 180;
                      const pad = 26;
                      const stepX = pts.length > 1 ? (w - pad * 2) / (pts.length - 1) : 0;
                      const coords = pts.map((p, i) => ({
                        x: pad + i * stepX,
                        y: h - pad - (Math.max(0, Math.min(10, p.scoreOnTen)) / 10) * (h - pad * 2),
                        ...p,
                      }));
                      const poly = coords.map((c) => `${c.x},${c.y}`).join(' ');
                      return (
                        <svg
                          viewBox={`0 0 ${w} ${h}`}
                          className="w-full h-44 text-slate-400"
                          role="img"
                          aria-label="Gráfica de evolución de notas"
                        >
                          {[0, 5, 10].map((tick) => {
                            const ty = h - pad - (tick / 10) * (h - pad * 2);
                            return (
                              <g key={tick}>
                                <line
                                  x1={pad}
                                  y1={ty}
                                  x2={w - pad}
                                  y2={ty}
                                  stroke="currentColor"
                                  strokeOpacity={0.2}
                                  strokeDasharray="3 3"
                                />
                                <text
                                  x={4}
                                  y={ty + 3}
                                  fontSize="10"
                                  fill="currentColor"
                                >
                                  {tick}
                                </text>
                              </g>
                            );
                          })}
                          <polyline
                            fill="none"
                            stroke="#2563EB"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={poly}
                          />
                          {coords.map((c) => (
                            <g key={c.id}>
                              <circle cx={c.x} cy={c.y} r="4.5" fill="#2563EB" />
                              <title>{`${c.subjectName} — ${c.label}: ${c.scoreOnTen}/10`}</title>
                            </g>
                          ))}
                        </svg>
                      );
                    })()}
                  </div>
                )}
              </section>

              {/* Term Comparison Bars */}
              <section className="lg:col-span-5 ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Comparativa por trimestre
                </h2>
                <div className="space-y-3">
                  {progressData.termComparison.map((t) => {
                    const pct =
                      t.averageOnTen !== null
                        ? Math.max(4, Math.min(100, (t.averageOnTen / 10) * 100))
                        : 0;
                    return (
                      <div key={t.term} className="space-y-1">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {t.term}.º Trimestre ({t.count})
                          </span>
                          <span className="font-mono font-bold text-blue-700 dark:text-blue-300">
                            {t.averageOnTen !== null ? `${t.averageOnTen}/10` : '—'}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-blue-600 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* Per-subject breakdown */}
          <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Desglose por asignatura
            </h2>
            <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
              {progressData.subjectProgress.map((sp) => (
                <div
                  key={sp.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: sp.color || '#2563EB' }}
                    />
                    <span className="font-semibold text-slate-900 dark:text-white truncate">
                      {sp.name}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{sp.studyMinutes} min estudio</span>
                    {sp.topicsCount !== null && <span>· {sp.topicsCount} temas</span>}
                    {sp.tasksTotal !== null && (
                      <span>
                        · {sp.tasksCompleted}/{sp.tasksTotal} tareas
                      </span>
                    )}
                    {sp.averageOnTen !== null && (
                      <span className="font-mono font-bold text-blue-700 dark:text-blue-300">
                        · {sp.averageOnTen}/10
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB: CALENDARIO ==================== */}
      {hasStudents && tab === 'calendar' && !loadingTab && !tabPermissionError && calendarData && (
        <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-5">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-600" />
            <span>Agenda y calendario académico</span>
          </h2>

          {calendarData.events.length === 0 &&
          calendarData.exams.length === 0 &&
          calendarData.tasks.length === 0 &&
          calendarData.upcomingPublications.length === 0 ? (
            <EmptyState
              icon={<Calendar className="w-6 h-6" />}
              title="Agenda despejada"
              description="No hay eventos, exámenes ni fechas límite visibles en este momento."
            />
          ) : (
            <div className="space-y-4">
              {calendarData.upcomingPublications.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                    Publicaciones de notas programadas
                  </p>
                  {calendarData.upcomingPublications.map((up) => (
                    <div
                      key={up.publicationId}
                      className="ms-surface-inset rounded-2xl px-4 py-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {up.subjectName} · {up.term}.º Trimestre
                      </span>
                      <span className="font-mono text-blue-600 dark:text-blue-400 tabular-nums">
                        {new Date(up.scheduledAt).toLocaleString('es-ES')}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {calendarData.exams.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-500">Exámenes</p>
                  <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                    {calendarData.exams.map((ex) => (
                      <div key={ex.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">{ex.title}</p>
                          <p className="text-slate-500">
                            {ex.subjectName || 'Evaluación'}
                            {ex.startTime ? ` · ${ex.startTime}` : ''}
                          </p>
                        </div>
                        <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {new Date(ex.examDate).toLocaleDateString('es-ES')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {calendarData.tasks.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-500">Entregas y tareas</p>
                  <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                    {calendarData.tasks.map((t) => (
                      <div key={t.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">{t.title}</p>
                          <p className="text-slate-500">
                            {t.subjectName || 'Tarea'} ·{' '}
                            {t.status === 'COMPLETED' ? 'Completada' : 'Pendiente'}
                          </p>
                        </div>
                        <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {new Date(t.dueDate).toLocaleDateString('es-ES')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {calendarData.events.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-500">Eventos personales</p>
                  <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                    {calendarData.events.map((ev) => (
                      <div key={ev.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">{ev.title}</p>
                          <p className="text-slate-500">{ev.subjectName || ev.eventType}</p>
                        </div>
                        <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {new Date(ev.startAt).toLocaleDateString('es-ES')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB: NOTIFICACIONES ==================== */}
      {tab === 'notifications' && (
        <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-600" />
              <span>Avisos recientes</span>
            </h2>
            <span className="text-xs text-slate-500">
              Sin exposición de notas numéricas en notificaciones
            </span>
          </div>

          {loadingTab ? (
            <LoadingState rows={3} label="Cargando notificaciones..." />
          ) : notificationsList.length === 0 ? (
            <EmptyState
              icon={<Bell className="w-6 h-6" />}
              title="Sin notificaciones recientes"
              description="Aquí recibirás avisos cuando se aprueben vínculos o cuando el estudiante publique nuevas calificaciones."
            />
          ) : (
            <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
              {notificationsList.map((n) => (
                <div key={n.id} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {n.title}
                    </p>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                      {new Date(n.createdAt).toLocaleString('es-ES')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{n.body}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB: CONFIGURACIÓN ==================== */}
      {tab === 'settings' && (
        <div className="space-y-5">
          <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Settings className="w-4 h-4 text-blue-600" />
                  <span>Preferencias de notificaciones familiares</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Controla qué avisos deseas recibir en tu cuenta familiar.
                </p>
              </div>
              {onNavigate && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onNavigate('profile', 'account')}
                >
                  Cuenta, privacidad y soporte
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(
                [
                  {
                    key: 'gradePublished',
                    label: 'Publicación de nuevas notas',
                    desc: 'Aviso discreto cuando el estudiante publique una calificación.',
                  },
                  {
                    key: 'termSummaryPublished',
                    label: 'Lotes y boletines trimestrales',
                    desc: 'Cuando se publique un grupo de notas de trimestre o asignatura.',
                  },
                  {
                    key: 'scheduledUpcoming',
                    label: 'Próximas publicaciones programadas',
                    desc: 'Recordatorio de fecha prevista para publicaciones futuras.',
                  },
                  {
                    key: 'linkUpdates',
                    label: 'Estado de vinculaciones y permisos',
                    desc: 'Aprobaciones, rechazos o cambios realizados por el estudiante.',
                  },
                  {
                    key: 'accessAlerts',
                    label: 'Alertas de seguridad familiar',
                    desc: 'Avisos sobre modificaciones relevantes de acceso.',
                  },
                ] as const
              ).map((item) => {
                const enabled = Boolean(notifPrefs[item.key]);
                return (
                  <div
                    key={item.key}
                    className="ms-surface-inset rounded-2xl p-4"
                  >
                    <Switch
                      checked={enabled}
                      disabled={savingPrefKey === item.key}
                      onChange={() => void toggleNotifPref(item.key)}
                      label={item.label}
                      description={item.desc}
                    />
                  </div>
                );
              })}
            </div>
          </section>

          <section className="ms-surface rounded-3xl p-5 sm:p-6 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Protección de datos de menores (RGPD y LOPDGDD)
              </p>
              <p>
                Esta cuenta tiene acceso exclusivo de solo lectura a la información que cada estudiante autorice explícitamente. No es posible editar notas, crear tareas ni acceder al espacio social del alumno desde MyStudent Family.
              </p>
            </div>
          </section>
        </div>
      )}

      {/* ==================== MODAL: LINK STUDENT ==================== */}
      <Modal
        open={linkModalOpen}
        onClose={() => {
          setLinkModalOpen(false);
          onConsumedFamilyInvite?.();
        }}
        title="Vincular un estudiante con código o enlace"
      >
        <form onSubmit={handleRedeemInvite} className="space-y-4">
          <p className="text-xs text-[var(--ms-text-muted)]">
            Introduce el código <code className="font-mono">FAM-XXXX-XXXX</code> o pega el enlace privado que te ha compartido el estudiante desde su perfil.
          </p>

          <Input
            label="Código o enlace de invitación"
            required
            value={inviteInput}
            onChange={(e) => setInviteInput(e.target.value)}
            placeholder="Ej. FAM-ABCD-1234 o enlace /family-invite/..."
            className="font-mono"
          />

          {checkingPreview && (
            <p className="text-xs text-[var(--ms-text-muted)]">Comprobando validez de la invitación...</p>
          )}

          {previewResult && (
            <div
              className={`rounded-2xl border px-3.5 py-2.5 text-xs ${
                previewResult.valid
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                  : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
              }`}
            >
              {previewResult.valid ? (
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Invitación válida de un solo uso. Lista para enviar tu solicitud.</span>
                </div>
              ) : (
                <span>{previewResult.reason || 'Invitación no válida o caducada.'}</span>
              )}
            </div>
          )}

          <Select
            label="Parentesco o tutela"
            value={relationshipType}
            onChange={(val) => setRelationshipType(val as FamilyRelationshipType)}
            options={[
              { value: 'MOTHER', label: 'Madre' },
              { value: 'FATHER', label: 'Padre' },
              { value: 'LEGAL_GUARDIAN', label: 'Tutor / Tutora legal' },
              { value: 'TUTOR', label: 'Tutor educativo autorizado' },
              { value: 'OTHER', label: 'Otro familiar autorizado' },
            ]}
          />

          <Checkbox
            checked={minorConsent}
            onChange={setMinorConsent}
            label="Declaro ser padre, madre o tutor legal autorizado conforme al RGPD y la LOPDGDD (art. 7) y acepto que el estudiante debe aprobar explícitamente esta vinculación y sus permisos."
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setLinkModalOpen(false);
                onConsumedFamilyInvite?.();
              }}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={redeemingInvite}
              leftIcon={<KeyRound className="w-3.5 h-3.5" />}
            >
              {redeemingInvite ? 'Enviando solicitud...' : 'Solicitar vinculación'}
            </Button>
          </div>
        </form>
      </Modal>
    </BlurFade>
  );
}
