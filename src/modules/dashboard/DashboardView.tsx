import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  Plus,
  Presentation,
  Send,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import type { AnyAppRoute, LevelInfo } from '../../types/mystudent.ts';

interface DashboardData {
  levelInfo: LevelInfo;
  summary: {
    pendingTasksCount: number;
    completedTasksCount: number;
    totalTasksCount: number;
    completionRate: number;
    upcomingExamsCount: number;
    subjectsCount: number;
    averageGrade: number | null;
    classesCount: number;
    groupsCount: number;
    unreadNotificationsCount: number;
    studyTodaySeconds?: number;
    studyWeekSeconds?: number;
    todayScheduleCount?: number;
    activeRemindersCount?: number;
  };
  activeStudySession?: {
    id: string;
    status: 'ACTIVE' | 'PAUSED';
    liveSeconds: number;
    subject?: { name: string; color: string } | null;
  } | null;
  todaySchedule?: Array<{
    id: string;
    subjectName: string;
    startTime: string;
    endTime: string;
    classroom: string;
    color: string;
  }>;
  upcomingExams: Array<{
    id: string;
    title: string;
    examDate: string;
    examTime: string | null;
    prepStatus: string;
    subject?: { name: string; color: string } | null;
  }>;
  pendingTasks: Array<{
    id: string;
    title: string;
    dueDate: string | null;
    priority: string;
    status: string;
    subject?: { name: string; color: string } | null;
  }>;
  upcomingEvents: Array<{
    id: string;
    title: string;
    eventType: string;
    startAt: string;
  }>;
  recentActivity: Array<{
    id: string;
    amount: number;
    description: string;
    createdAt: string;
  }>;
  missions: Array<{
    id: string;
    title: string;
    description: string;
    frequency: string;
    targetCount: number;
    xpReward: number;
    progress: number;
    completed: boolean;
  }>;
  studyRoomsPreview?: Array<{
    id: string;
    name: string;
    subjectLabel: string;
    topic: string;
    visibility: string;
    activeMembersCount: number;
  }>;
}

interface DashboardViewProps {
  onNavigate: (route: AnyAppRoute, subTab?: string) => void;
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const { profile, subscribeRealtime } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aiPrompt, setAiPrompt] = useState('');

  const loadDashboard = useCallback(async () => {
    try {
      setError(null);
      const tz = new Date().getTimezoneOffset();
      const res = await apiFetch<DashboardData>(`/api/dashboard?tzOffsetMinutes=${tz}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    const unsub = subscribeRealtime((evt) => {
      if (evt.type === 'gamification:updated') {
        loadDashboard();
      }
    });
    return unsub;
  }, [loadDashboard, subscribeRealtime]);

  const launchAI = (tool: 'chat' | 'summarize' | 'study_plan' | 'flashcards' = 'chat', prompt?: string) => {
    try {
      sessionStorage.setItem(
        'mystudent_ai_launch',
        JSON.stringify({ tool, prompt: prompt || '' })
      );
    } catch {
      // ignore storage failure
    }
    window.dispatchEvent(
      new CustomEvent('mystudent:navigate', {
        detail: { route: 'ai', aiTool: tool, aiPrompt: prompt || '' },
      })
    );
  };

  const handlePromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    launchAI('chat', aiPrompt.trim());
  };

  const launchAcademic = (subTab: 'notes' | 'tasks' | 'exams' | 'subjects', action?: 'create') => {
    try {
      sessionStorage.setItem(
        'mystudent_academic_launch',
        JSON.stringify({ subTab, action, ts: Date.now() })
      );
    } catch {
      // ignore storage issues
    }
    window.dispatchEvent(
      new CustomEvent('mystudent:academic-launch', {
        detail: { subTab, action },
      })
    );
    onNavigate('study', subTab);
  };

  if (loading) {
    return <LoadingState rows={4} variant="workspace" label="Cargando tu resumen académico" />;
  }

  if (error || !data || !profile) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-6 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-4">
        <span>{error || 'No se pudo cargar el panel principal.'}</span>
        <button
          type="button"
          onClick={loadDashboard}
          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
        >
          Reintentar
        </button>
      </div>
    );
  }

  const { levelInfo, summary } = data;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches';
  const todayLabel = new Date().toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const studyWeekMinutes = Math.round((summary.studyWeekSeconds || 0) / 60);

  return (
    <div className="space-y-6">
      {/* Calm Greeting & Progress Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 capitalize">
            {todayLabel}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {greeting}, {profile.firstName || profile.displayName}
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {profile.educationLevel}
            {profile.course ? ` · ${profile.course}` : ''}
            {' · '}
            <span className="font-medium text-blue-600 dark:text-blue-400">
              Nivel {levelInfo.level} · {levelInfo.rankTitle}
            </span>
          </p>
        </div>

        <div className="w-full md:w-72 glass-panel rounded-2xl px-4 py-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              Progreso de nivel
            </span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {profile.xp} / {levelInfo.nextLevelXp} XP
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-300"
              style={{ width: `${levelInfo.progressPercent}%` }}
            />
          </div>
        </div>
      </section>

      {/* Active Study Banner if running */}
      {data.activeStudySession && (
        <section className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <Timer className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span className="font-semibold text-slate-900 dark:text-white">
              {data.activeStudySession.status === 'ACTIVE'
                ? 'Sesión de estudio en curso'
                : 'Sesión de estudio en pausa'}
            </span>
            {data.activeStudySession.subject && (
              <span className="text-slate-600 dark:text-slate-300">
                · {data.activeStudySession.subject.name}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('study', 'focus')}
            className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            Continuar estudiando
          </button>
        </section>
      )}

      {/* MyStudent AI Direct Launcher */}
      <section className="glass-panel rounded-3xl border-blue-200/80 dark:border-blue-500/20 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-sm flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                MyStudent AI
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Unificado con tus asignaturas, apuntes, diario de clase y exámenes.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => launchAI('chat')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            <span>Abrir chat inteligente</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <form onSubmit={handlePromptSubmit} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="Pregunta una duda, pega un ejercicio, pide un test, resumen o pizarra..."
            className="flex-1 rounded-2xl border border-blue-100 dark:border-slate-700 bg-white/95 dark:bg-slate-950/80 px-4 py-2.5 min-h-[44px] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/35"
          />
          <button
            type="submit"
            className="liquid-btn-primary inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-2.5 min-h-[44px] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Preguntar a IA</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => launchAI('summarize')}
            className="glass-control inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Resumir documento</span>
          </button>
          <button
            type="button"
            onClick={() => launchAI('flashcards')}
            className="glass-control inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>Crear flashcards</span>
          </button>
          <button
            type="button"
            onClick={() => launchAI('study_plan')}
            className="glass-control inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Planificar semana</span>
          </button>
        </div>
      </section>

      {/* Quick Academic & Study Actions */}
      <section className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => launchAcademic('notes', 'create')}
          className="glass-control inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span>Nuevo apunte</span>
        </button>
        <button
          type="button"
          onClick={() => launchAcademic('tasks', 'create')}
          className="glass-control inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Nueva tarea</span>
        </button>
        <button
          type="button"
          onClick={() => launchAcademic('exams', 'create')}
          className="glass-control inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          <span>Nuevo examen</span>
        </button>
        <button
          type="button"
          onClick={() => launchAcademic('subjects', 'create')}
          className="glass-control inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span>Asignatura</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('study', 'study_rooms')}
          className="glass-control inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <Presentation className="w-3.5 h-3.5" />
          <span>Study Rooms</span>
        </button>
      </section>

      {/* Academic Summary KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('academic', 'tasks')}
          className="glass-panel text-left rounded-2xl p-4 hover:border-blue-400/70 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Tareas pendientes</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {summary.pendingTasksCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.completionRate}% completadas
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('academic', 'exams')}
          className="glass-panel text-left rounded-2xl p-4 hover:border-blue-400/70 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Próximos exámenes</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {summary.upcomingExamsCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.subjectsCount} asignaturas
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('academic', 'grades')}
          className="glass-panel text-left rounded-2xl p-4 hover:border-blue-400/70 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Media general</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {summary.averageGrade !== null ? `${summary.averageGrade}/10` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {summary.averageGrade !== null ? 'Calificaciones reales' : 'Sin notas aún'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('study', 'focus')}
          className="glass-panel text-left rounded-2xl p-4 hover:border-blue-400/70 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Estudio semanal</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {studyWeekMinutes} min
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Racha {profile.streakDays} días
          </p>
        </button>
      </section>

      {/* Main Content Two Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          {/* Today's Classes + Upcoming Exams */}
          <section className="glass-panel rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Agenda y próximos exámenes
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                <span>Calendario</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {(data.todaySchedule?.length || 0) > 0 && (
              <div className="mb-4 pb-4 border-b border-slate-100 dark:border-slate-800 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Clases de hoy
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {data.todaySchedule!.map((cls) => (
                    <div
                      key={cls.id}
                      className="rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {cls.subjectName}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 shrink-0">
                        {cls.startTime}–{cls.endTime}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {data.upcomingExams.length === 0 && data.upcomingEvents.length === 0 ? (
              <EmptyState
                icon={<Calendar className="w-5 h-5" />}
                title="Agenda despejada"
                description="Registra tus exámenes o eventos de estudio para visualizarlos aquí."
                actionLabel="Añadir examen"
                onAction={() => onNavigate('academic', 'exams')}
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.upcomingExams.map((exam) => (
                  <div key={exam.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {exam.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Examen · {exam.subject?.name || 'General'} ·{' '}
                        <span className="font-mono tabular-nums">
                          {new Date(exam.examDate).toLocaleDateString('es-ES', {
                            day: '2-digit',
                            month: 'short',
                          })}
                          {exam.examTime ? ` ${exam.examTime}` : ''}
                        </span>
                      </p>
                    </div>
                    <span className="text-xs font-medium text-amber-700 dark:text-amber-400 shrink-0">
                      {exam.prepStatus === 'READY'
                        ? 'Preparado'
                        : exam.prepStatus === 'IN_PROGRESS'
                        ? 'Repasando'
                        : 'Pendiente'}
                    </span>
                  </div>
                ))}
                {data.upcomingEvents.map((ev) => (
                  <div key={ev.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {ev.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Evento ·{' '}
                        <span className="font-mono tabular-nums">
                          {new Date(ev.startAt).toLocaleDateString('es-ES', {
                            day: '2-digit',
                            month: 'short',
                          })}
                        </span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Pending Tasks */}
          <section className="glass-panel rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Tareas pendientes
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('academic', 'tasks')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                <span>Ver todas</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {data.pendingTasks.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="w-5 h-5" />}
                title="No tienes deberes pendientes"
                description="Añade tareas con fecha límite o prioridad para organizarlas aquí."
                actionLabel="Crear tarea"
                onAction={() => onNavigate('academic', 'tasks')}
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.pendingTasks.map((task) => (
                  <div key={task.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {task.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {task.subject?.name || 'Sin asignatura'} ·{' '}
                        <span className="tabular-nums">
                          {task.dueDate
                            ? new Date(task.dueDate).toLocaleDateString('es-ES', {
                                day: '2-digit',
                                month: 'short',
                              })
                            : 'Sin fecha'}
                        </span>{' '}
                        ·{' '}
                        {task.priority === 'HIGH'
                          ? 'Alta'
                          : task.priority === 'LOW'
                          ? 'Baja'
                          : 'Media'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('academic', 'tasks')}
                      className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 shrink-0"
                    >
                      Abrir
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column */}
        <div className="lg:col-span-5 space-y-6">
          <section className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Continuar estudiando
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('study', 'focus')}
                className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Clock className="w-4 h-4 text-blue-600" />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      Temporizador Pomodoro
                    </p>
                    <p className="text-xs text-slate-500">Sesiones de enfoque con registro real</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('academic', 'notes')}
                className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <BookOpen className="w-4 h-4 text-emerald-600" />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      Mis apuntes
                    </p>
                    <p className="text-xs text-slate-500">Organiza o comparte tus temas</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>
            </div>
          </section>

          <section className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Comunidad y Study Rooms
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('study', 'study_rooms')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                <span>Ver salas</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pb-3 border-b border-slate-100 dark:border-slate-800">
              <span className="tabular-nums">
                {summary.classesCount} clases · {summary.groupsCount} grupos
              </span>
              <button
                type="button"
                onClick={() => onNavigate('community', 'social')}
                className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200 hover:text-blue-600"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Abrir Comunidad</span>
              </button>
            </div>

            {!data.studyRoomsPreview || data.studyRoomsPreview.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-center space-y-2">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  No hay salas activas ahora mismo
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('study', 'study_rooms')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Presentation className="w-3.5 h-3.5" />
                  <span>Crear o explorar Study Rooms</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.studyRoomsPreview.map((room) => (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent('mystudent:navigate', {
                          detail: { route: 'study', subTab: 'study_rooms', roomId: room.id },
                        })
                      )
                    }
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:opacity-80 transition-opacity"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {room.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {room.subjectLabel}
                        {room.topic ? ` · ${room.topic}` : ''} ·{' '}
                        <span className="tabular-nums">
                          {room.activeMembersCount} activos
                        </span>
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="glass-panel rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Misiones activas
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('gamification')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                <span>Ver todas</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-4">
              {data.missions.map((m) => (
                <div key={m.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Target className="w-4 h-4 text-blue-600 shrink-0" />
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {m.title}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-blue-600 dark:text-blue-400 shrink-0">
                      +{m.xpReward} XP
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{m.description}</p>
                  <div className="flex items-center gap-3">
                    <div className="h-1.5 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          m.completed ? 'bg-emerald-600' : 'bg-blue-600'
                        }`}
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round((m.progress / Math.max(1, m.targetCount)) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      {m.progress}/{m.targetCount}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="glass-panel rounded-2xl p-5 sm:p-6">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
              Actividad reciente
            </h2>
            {data.recentActivity.length === 0 ? (
              <EmptyState
                icon={<TrendingUp className="w-5 h-5" />}
                title="Todavía no hay actividad"
                description="Completa tareas, guarda apuntes o registra calificaciones para ganar XP real."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentActivity.slice(0, 5).map((act) => (
                  <div key={act.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-slate-800 dark:text-slate-200 truncate">
                        {act.description}
                      </p>
                      <p className="text-xs text-slate-400 tabular-nums">
                        {new Date(act.createdAt).toLocaleDateString('es-ES', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                      +{act.amount} XP
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
