import React from 'react';
import {
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  FileText,
  Flame,
  Gamepad2,
  GraduationCap,
  Headphones,
  Layers,
  MessageSquare,
  Plus,
  Presentation,
  Send,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { GlassWidget } from '../../../components/ui/LiquidPrimitives.tsx';
import { AnimatedStatNumber } from '../../../components/ui/MotionEffects.tsx';
import { EmptyState } from '../../../components/ui/EmptyState.tsx';
import { Avatar } from '../../../components/ui/Avatar.tsx';
import { useGlobalAudio } from '../../../contexts/GlobalAudioContext.tsx';
import type { AnyAppRoute, LevelInfo, UserProfile } from '../../../types/mystudent.ts';
import type { DashboardWidgetId } from '../widgetRegistry.ts';

export interface DashboardData {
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
    conversationsCount?: number;
    friendsCount?: number;
    pendingFriendRequestsCount?: number;
    studyTodaySeconds?: number;
    studyWeekSeconds?: number;
    todayScheduleCount?: number;
    activeRemindersCount?: number;
    achievementsUnlockedCount?: number;
    achievementsTotalCount?: number;
    partyRoomsActiveCount?: number;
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
  recentNotes?: Array<{
    id: string;
    title: string;
    category: string;
    studyStatus: string;
    updatedAt: string;
    subject?: { name: string; color: string } | null;
  }>;
  subjectsPreview?: Array<{
    id: string;
    name: string;
    color: string;
    teacher?: string | null;
  }>;
  upcomingEvents: Array<{
    id: string;
    title: string;
    eventType: string;
    startAt: string;
  }>;
  recentAiConversations?: Array<{
    id: string;
    title: string;
    mode: string;
    lastMessageAt: string;
  }>;
  recentMessages?: Array<{
    id: string;
    conversationId: string;
    senderName: string;
    content: string;
    createdAt: string;
  }>;
  recentNotifications?: Array<{
    id: string;
    type: string;
    title: string;
    body: string;
    isRead: boolean;
    createdAt: string;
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
  recentAchievements?: Array<{
    id: string;
    name: string;
    xpReward: number;
    unlockedAt: string;
  }>;
  leaderboardPreview?: Array<{
    id: string;
    displayName: string;
    username: string | null;
    avatarUrl: string | null;
    xp: number;
    level: number;
    rankTitle: string;
  }>;
  audioSummary?: {
    lastPlaylistSlug?: string | null;
    lastTrackSlug?: string | null;
    eqPreset?: string | null;
    autoSyncPomodoro?: boolean;
  } | null;
  studyRoomsPreview?: Array<{
    id: string;
    name: string;
    subjectLabel: string;
    topic: string;
    visibility: string;
    activeMembersCount: number;
  }>;
}

interface WidgetRendererProps {
  widgetId: DashboardWidgetId;
  data: DashboardData;
  profile: UserProfile;
  editing: boolean;
  headerExtra?: React.ReactNode;
  aiPrompt: string;
  onAiPromptChange: (val: string) => void;
  onLaunchAI: (tool?: 'chat' | 'summarize' | 'study_plan' | 'flashcards', prompt?: string) => void;
  onLaunchAcademic: (subTab: 'notes' | 'tasks' | 'exams' | 'subjects', action?: 'create') => void;
  onNavigate: (route: AnyAppRoute, subTab?: string) => void;
}

export function DashboardWidgetRenderer({
  widgetId,
  data,
  profile,
  editing,
  headerExtra,
  aiPrompt,
  onAiPromptChange,
  onLaunchAI,
  onLaunchAcademic,
  onNavigate,
}: WidgetRendererProps) {
  const { isPlaying: audioPlaying, currentTrack, setDrawerOpen: setAudioDrawerOpen, togglePlayPause } =
    useGlobalAudio();
  const { summary, levelInfo } = data;
  const studyWeekMinutes = Math.round((summary.studyWeekSeconds || 0) / 60);
  const studyTodayMinutes = Math.round((summary.studyTodaySeconds || 0) / 60);

  switch (widgetId) {
    case 'ai_launcher':
      return (
        <GlassWidget
          title="MyStudent AI"
          subtitle="Tutor unificado con tus asignaturas, apuntes y exámenes."
          icon={<Sparkles className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onLaunchAI('chat')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              <span>Abrir studio</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          <div className="space-y-3.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onLaunchAI('chat', aiPrompt.trim());
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => onAiPromptChange(e.target.value)}
                placeholder="Pregunta una duda, pega un ejercicio, pide un test, resumen o pizarra..."
                className="ms-surface-inset flex-1 rounded-2xl px-4 py-2.5 min-h-[44px] text-sm text-[var(--ms-text)] placeholder:text-[var(--ms-text-muted)] focus:outline-none focus:ring-2 focus:ring-[rgba(var(--ms-accent-rgb),0.35)]"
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
                onClick={() => onLaunchAI('summarize')}
                className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[38px] text-xs font-medium text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] whitespace-nowrap transition-colors"
              >
                <FileText className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
                <span>Resumir documento</span>
              </button>
              <button
                type="button"
                onClick={() => onLaunchAI('flashcards')}
                className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[38px] text-xs font-medium text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] whitespace-nowrap transition-colors"
              >
                <Layers className="w-3.5 h-3.5 text-sky-500" />
                <span>Crear flashcards</span>
              </button>
              <button
                type="button"
                onClick={() => onLaunchAI('study_plan')}
                className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[38px] text-xs font-medium text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] whitespace-nowrap transition-colors"
              >
                <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                <span>Planificar semana</span>
              </button>
            </div>
          </div>
        </GlassWidget>
      );

    case 'ai_conversations':
      return (
        <GlassWidget
          title="Conversaciones IA"
          subtitle="Tus últimas sesiones de estudio con tutor IA"
          icon={<MessageSquare className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onLaunchAI('chat')}
              className="text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              Ir a IA
            </button>
          }
        >
          {!data.recentAiConversations || data.recentAiConversations.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="w-4 h-4" />}
              title="Sin conversaciones recientes"
              description="Inicia un chat o una pizarra paso a paso."
              actionLabel="Nueva consulta"
              onAction={() => onLaunchAI('chat')}
            />
          ) : (
            <div className="divide-y divide-[var(--ms-border-hairline)]">
              {data.recentAiConversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => onLaunchAI('chat')}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:opacity-80 transition-opacity"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--ms-text)] truncate">
                      {conv.title}
                    </p>
                    <p className="text-xs text-[var(--ms-text-muted)] tabular-nums">
                      {conv.mode === 'HOMEWORK' ? 'Deberes' : 'Tutor IA'} ·{' '}
                      {new Date(conv.lastMessageAt).toLocaleDateString('es-ES', {
                        day: '2-digit',
                        month: 'short',
                      })}
                    </p>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--ms-text-muted)] shrink-0" />
                </button>
              ))}
            </div>
          )}
        </GlassWidget>
      );

    case 'system_shortcuts':
      return (
        <GlassWidget
          title="Accesos rápidos"
          subtitle="Crea contenido o entra directamente a tus espacios"
          icon={<Plus className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onLaunchAcademic('notes', 'create')}
              className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] whitespace-nowrap transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
              <span>Nuevo apunte</span>
            </button>
            <button
              type="button"
              onClick={() => onLaunchAcademic('tasks', 'create')}
              className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] whitespace-nowrap transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-500" />
              <span>Nueva tarea</span>
            </button>
            <button
              type="button"
              onClick={() => onLaunchAcademic('exams', 'create')}
              className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] whitespace-nowrap transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-amber-500" />
              <span>Nuevo examen</span>
            </button>
            <button
              type="button"
              onClick={() => onLaunchAcademic('subjects', 'create')}
              className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] whitespace-nowrap transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
              <span>Asignatura</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('study', 'study_rooms')}
              className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-electric)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] whitespace-nowrap transition-colors"
            >
              <Presentation className="w-3.5 h-3.5" />
              <span>Study Rooms</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('games')}
              className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] whitespace-nowrap transition-colors"
            >
              <Gamepad2 className="w-3.5 h-3.5 text-sky-500" />
              <span>Games 3D</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('creator')}
              className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] whitespace-nowrap transition-colors"
            >
              <Award className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
              <span>{profile.creatorRank ? 'Creator Hub' : 'Creator Program'}</span>
            </button>
          </div>
        </GlassWidget>
      );

    case 'academic_kpis':
      return (
        <GlassWidget
          title="Resumen académico"
          subtitle="Tu estado actual en cifras reales"
          icon={<GraduationCap className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
        >
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('academic', 'tasks')}
              className="ms-surface-inset text-left rounded-2xl p-3.5 hover:border-[rgba(var(--ms-accent-rgb),0.45)] transition-colors"
            >
              <p className="text-xs font-medium text-[var(--ms-text-muted)]">
                Tareas pendientes
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[var(--ms-text)] tabular-nums">
                <AnimatedStatNumber value={summary.pendingTasksCount} />
              </p>
              <p className="mt-0.5 text-xs text-[var(--ms-text-muted)] tabular-nums">
                {summary.completionRate}% completadas
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('academic', 'exams')}
              className="ms-surface-inset text-left rounded-2xl p-3.5 hover:border-[rgba(var(--ms-accent-rgb),0.45)] transition-colors"
            >
              <p className="text-xs font-medium text-[var(--ms-text-muted)]">
                Próximos exámenes
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[var(--ms-text)] tabular-nums">
                <AnimatedStatNumber value={summary.upcomingExamsCount} />
              </p>
              <p className="mt-0.5 text-xs text-[var(--ms-text-muted)] tabular-nums">
                {summary.subjectsCount} asignaturas
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('academic', 'grades')}
              className="ms-surface-inset text-left rounded-2xl p-3.5 hover:border-[rgba(var(--ms-accent-rgb),0.45)] transition-colors"
            >
              <p className="text-xs font-medium text-[var(--ms-text-muted)]">
                Media general
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[var(--ms-text)] tabular-nums">
                {summary.averageGrade !== null ? `${summary.averageGrade}/10` : '—'}
              </p>
              <p className="mt-0.5 text-xs text-[var(--ms-text-muted)]">
                {summary.averageGrade !== null ? 'Calificaciones reales' : 'Sin notas aún'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('study', 'focus')}
              className="ms-surface-inset text-left rounded-2xl p-3.5 hover:border-[rgba(var(--ms-accent-rgb),0.45)] transition-colors"
            >
              <p className="text-xs font-medium text-[var(--ms-text-muted)]">
                Estudio semanal
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[var(--ms-text)] tabular-nums">
                <AnimatedStatNumber value={studyWeekMinutes} suffix=" min" />
              </p>
              <p className="mt-0.5 text-xs text-[var(--ms-text-muted)] tabular-nums">
                Racha {profile.streakDays} días
              </p>
            </button>
          </div>
        </GlassWidget>
      );

    case 'calendar_agenda':
      return (
        <GlassWidget
          title="Agenda y horario de hoy"
          subtitle="Clases programadas y próximos eventos"
          icon={<Calendar className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              <span>Calendario</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          {(data.todaySchedule?.length || 0) > 0 && (
            <div className="mb-3 pb-3 border-b ms-hairline space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ms-text-muted)]">
                Clases de hoy
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {data.todaySchedule!.map((cls) => (
                  <div
                    key={cls.id}
                    className="rounded-xl ms-surface-inset px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-medium text-[var(--ms-text)] truncate">
                      {cls.subjectName}
                    </span>
                    <span className="font-mono tabular-nums text-[var(--ms-text-muted)] shrink-0">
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
              actionLabel="Abrir calendario"
              onAction={() => onNavigate('calendar')}
            />
          ) : (
            <div className="divide-y divide-[var(--ms-border-hairline)]">
              {data.upcomingExams.slice(0, 3).map((exam) => (
                <div key={exam.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--ms-text)] truncate">
                      {exam.title}
                    </p>
                    <p className="text-xs text-[var(--ms-text-muted)]">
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
                  <span className="text-xs font-medium text-amber-600 dark:text-amber-400 shrink-0">
                    {exam.prepStatus === 'READY'
                      ? 'Preparado'
                      : exam.prepStatus === 'IN_PROGRESS'
                      ? 'Repasando'
                      : 'Pendiente'}
                  </span>
                </div>
              ))}
              {data.upcomingEvents.slice(0, 3).map((ev) => (
                <div key={ev.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--ms-text)] truncate">
                      {ev.title}
                    </p>
                    <p className="text-xs text-[var(--ms-text-muted)]">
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
        </GlassWidget>
      );

    case 'upcoming_exams':
      return (
        <GlassWidget
          title="Próximos exámenes"
          subtitle={`${summary.upcomingExamsCount} programados`}
          icon={<GraduationCap className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onNavigate('academic', 'exams')}
              className="text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              Ver todos
            </button>
          }
        >
          {data.upcomingExams.length === 0 ? (
            <EmptyState
              icon={<GraduationCap className="w-5 h-5" />}
              title="Sin exámenes próximos"
              description="Añade fechas de evaluación para preparar tu temario."
              actionLabel="Añadir examen"
              onAction={() => onLaunchAcademic('exams', 'create')}
            />
          ) : (
            <div className="divide-y divide-[var(--ms-border-hairline)]">
              {data.upcomingExams.map((exam) => (
                <div key={exam.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--ms-text)] truncate">
                      {exam.title}
                    </p>
                    <p className="text-xs text-[var(--ms-text-muted)] tabular-nums">
                      {exam.subject?.name || 'General'} ·{' '}
                      {new Date(exam.examDate).toLocaleDateString('es-ES', {
                        day: '2-digit',
                        month: 'short',
                      })}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                    {exam.prepStatus === 'READY'
                      ? 'Listo'
                      : exam.prepStatus === 'IN_PROGRESS'
                      ? 'En curso'
                      : 'Pendiente'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </GlassWidget>
      );

    case 'pending_tasks':
      return (
        <GlassWidget
          title="Tareas pendientes"
          subtitle={`${summary.pendingTasksCount} por completar`}
          icon={<CheckCircle2 className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onNavigate('academic', 'tasks')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              <span>Ver todas</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          {data.pendingTasks.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="w-5 h-5" />}
              title="No tienes deberes pendientes"
              description="Añade tareas con fecha límite o prioridad para organizarlas aquí."
              actionLabel="Crear tarea"
              onAction={() => onLaunchAcademic('tasks', 'create')}
            />
          ) : (
            <div className="divide-y divide-[var(--ms-border-hairline)]">
              {data.pendingTasks.map((task) => (
                <div key={task.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--ms-text)] truncate">
                      {task.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--ms-text-muted)]">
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
                    className="text-xs font-medium text-[var(--ms-text-muted)] hover:text-[var(--ms-electric)] shrink-0 transition-colors"
                  >
                    Abrir
                  </button>
                </div>
              ))}
            </div>
          )}
        </GlassWidget>
      );

    case 'recent_notes':
      return (
        <GlassWidget
          title="Apuntes recientes"
          subtitle="Últimos temas guardados"
          icon={<BookOpen className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onNavigate('academic', 'notes')}
              className="text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              Ver apuntes
            </button>
          }
        >
          {!data.recentNotes || data.recentNotes.length === 0 ? (
            <EmptyState
              icon={<FileText className="w-5 h-5" />}
              title="Sin apuntes todavía"
              description="Guarda resúmenes y temas por asignatura."
              actionLabel="Crear apunte"
              onAction={() => onLaunchAcademic('notes', 'create')}
            />
          ) : (
            <div className="divide-y divide-[var(--ms-border-hairline)]">
              {data.recentNotes.map((note) => (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => onNavigate('academic', 'notes')}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:opacity-80"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--ms-text)] truncate">
                      {note.title}
                    </p>
                    <p className="text-xs text-[var(--ms-text-muted)] truncate">
                      {note.subject?.name || note.category} ·{' '}
                      {note.studyStatus === 'MASTERED'
                        ? 'Dominado'
                        : note.studyStatus === 'REVIEWED'
                        ? 'Repasado'
                        : 'Borrador'}
                    </p>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--ms-text-muted)] shrink-0" />
                </button>
              ))}
            </div>
          )}
        </GlassWidget>
      );

    case 'academic_progress':
      return (
        <GlassWidget
          title="Progreso y calificaciones"
          subtitle="Rendimiento y enfoque real"
          icon={<TrendingUp className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onNavigate('academic', 'grades')}
              className="text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              Notas
            </button>
          }
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--ms-text-muted)]">Nota media</span>
              <span className="font-mono text-lg font-bold text-[var(--ms-text)] tabular-nums">
                {summary.averageGrade !== null ? `${summary.averageGrade}/10` : '—'}
              </span>
            </div>
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-[var(--ms-text-muted)]">Tareas completadas</span>
                <span className="font-mono tabular-nums text-[var(--ms-text)]">
                  {summary.completionRate}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${summary.completionRate}%`,
                    backgroundColor: 'var(--ms-electric)',
                  }}
                />
              </div>
            </div>
            <div className="flex items-center justify-between text-xs pt-2 border-t ms-hairline">
              <span className="text-[var(--ms-text-muted)]">Estudio hoy</span>
              <span className="font-mono font-semibold text-[var(--ms-electric)] tabular-nums">
                {studyTodayMinutes} min
              </span>
            </div>
          </div>
        </GlassWidget>
      );

    case 'subjects_overview':
      return (
        <GlassWidget
          title="Asignaturas"
          subtitle={`${summary.subjectsCount} materias activas`}
          icon={<BookOpen className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onNavigate('academic', 'subjects')}
              className="text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              Gestionar
            </button>
          }
        >
          {!data.subjectsPreview || data.subjectsPreview.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="w-5 h-5" />}
              title="Sin asignaturas"
              description="Crea tus asignaturas para agrupar tareas, exámenes y apuntes."
              actionLabel="Nueva asignatura"
              onAction={() => onLaunchAcademic('subjects', 'create')}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {data.subjectsPreview.map((subj) => (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => onNavigate('academic', 'subjects')}
                  className="ms-surface-inset rounded-2xl p-3 flex items-center gap-2.5 text-left hover:border-[rgba(var(--ms-accent-rgb),0.4)] transition-colors"
                >
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: subj.color || '#2563eb' }}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--ms-text)] truncate">
                      {subj.name}
                    </p>
                    {subj.teacher && (
                      <p className="text-[11px] text-[var(--ms-text-muted)] truncate">
                        {subj.teacher}
                      </p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </GlassWidget>
      );

    case 'social_friends':
      return (
        <GlassWidget
          title="Amigos y red"
          subtitle="Tu círculo de estudio"
          icon={<Users className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onNavigate('community', 'network')}
              className="text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              Abrir
            </button>
          }
        >
          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-2xl font-bold text-[var(--ms-text)] tabular-nums">
                {summary.friendsCount ?? 0}
              </span>
              <span className="text-xs text-[var(--ms-text-muted)]">amigos conectados</span>
            </div>
            {(summary.pendingFriendRequestsCount || 0) > 0 && (
              <p className="text-xs font-medium text-[var(--ms-electric)] tabular-nums">
                {summary.pendingFriendRequestsCount} solicitud(es) pendiente(s)
              </p>
            )}
            <button
              type="button"
              onClick={() => onNavigate('community', 'network')}
              className="w-full ms-surface-inset rounded-xl py-2 px-3 text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] transition-colors"
            >
              Buscar compañeros
            </button>
          </div>
        </GlassWidget>
      );

    case 'social_activity':
      return (
        <GlassWidget
          title="Study Rooms activas"
          subtitle="Salas colaborativas en vivo"
          icon={<Presentation className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onNavigate('study', 'study_rooms')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              <span>Ver salas</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          {!data.studyRoomsPreview || data.studyRoomsPreview.length === 0 ? (
            <EmptyState
              icon={<Presentation className="w-5 h-5" />}
              title="No hay salas activas"
              description="Crea o explora una sala para estudiar con pizarra compartida."
              actionLabel="Ir a Study Rooms"
              onAction={() => onNavigate('study', 'study_rooms')}
            />
          ) : (
            <div className="divide-y divide-[var(--ms-border-hairline)]">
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
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:opacity-80"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--ms-text)] truncate">
                      {room.name}
                    </p>
                    <p className="text-xs text-[var(--ms-text-muted)] truncate tabular-nums">
                      {room.subjectLabel} · {room.activeMembersCount} activos
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[var(--ms-text-muted)] shrink-0" />
                </button>
              ))}
            </div>
          )}
        </GlassWidget>
      );

    case 'social_messages':
      return (
        <GlassWidget
          title="Mensajes recientes"
          subtitle={`${summary.conversationsCount || 0} conversaciones`}
          icon={<MessageSquare className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onNavigate('community', 'messages')}
              className="text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              Abrir chat
            </button>
          }
        >
          {!data.recentMessages || data.recentMessages.length === 0 ? (
            <EmptyState
              icon={<MessageSquare className="w-5 h-5" />}
              title="Bandeja tranquila"
              description="Chatea con tus compañeros de clase o grupo."
              actionLabel="Ir a Mensajes"
              onAction={() => onNavigate('community', 'messages')}
            />
          ) : (
            <div className="divide-y divide-[var(--ms-border-hairline)]">
              {data.recentMessages.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onNavigate('community', 'messages')}
                  className="w-full py-2 flex items-center justify-between gap-2 text-left hover:opacity-80"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--ms-text)] truncate">
                      {m.senderName}
                    </p>
                    <p className="text-xs text-[var(--ms-text-muted)] truncate">
                      {m.content}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </GlassWidget>
      );

    case 'social_groups':
      return (
        <GlassWidget
          title="Grupos y clases"
          subtitle="Tus comunidades académicas"
          icon={<Users className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onNavigate('community', 'classes')}
              className="text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              Ver
            </button>
          }
        >
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('community', 'classes')}
              className="ms-surface-inset rounded-2xl p-3 text-left hover:border-[rgba(var(--ms-accent-rgb),0.4)] transition-colors"
            >
              <p className="font-mono text-xl font-bold text-[var(--ms-text)] tabular-nums">
                {summary.classesCount}
              </p>
              <p className="text-xs text-[var(--ms-text-muted)]">Clases</p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('community', 'network')}
              className="ms-surface-inset rounded-2xl p-3 text-left hover:border-[rgba(var(--ms-accent-rgb),0.4)] transition-colors"
            >
              <p className="font-mono text-xl font-bold text-[var(--ms-text)] tabular-nums">
                {summary.groupsCount}
              </p>
              <p className="text-xs text-[var(--ms-text-muted)]">Grupos</p>
            </button>
          </div>
        </GlassWidget>
      );

    case 'gamification_progress':
      return (
        <GlassWidget
          title="XP, Nivel y StudyCoins"
          subtitle={`Nivel ${levelInfo.level} · ${levelInfo.rankTitle}`}
          icon={<Award className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onNavigate('gamification')}
              className="text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              Progreso
            </button>
          }
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--ms-text)] font-medium">Siguiente nivel</span>
              <span className="font-mono tabular-nums text-[var(--ms-text-muted)]">
                {profile.xp} / {levelInfo.nextLevelXp} XP
              </span>
            </div>
            <div className="h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${levelInfo.progressPercent}%`,
                  backgroundColor: 'var(--ms-electric)',
                }}
              />
            </div>
            <div className="flex items-center justify-between text-xs pt-2 border-t ms-hairline">
              <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                <Coins className="w-3.5 h-3.5" />
                {profile.studyCoins || 0} Coins
              </span>
              <span className="inline-flex items-center gap-1 text-[var(--ms-text-muted)] tabular-nums">
                <Flame className="w-3.5 h-3.5 text-orange-500" />
                Racha {profile.streakDays}d
              </span>
            </div>
          </div>
        </GlassWidget>
      );

    case 'gamification_missions':
      return (
        <GlassWidget
          title="Misiones activas"
          subtitle="Gana XP y StudyCoins reales"
          icon={<Target className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onNavigate('gamification')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              <span>Ver todas</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          <div className="space-y-3.5">
            {data.missions.slice(0, 4).map((m) => (
              <div key={m.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-medium text-[var(--ms-text)] truncate">
                    {m.title}
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ms-electric)] shrink-0">
                    +{m.xpReward} XP
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="h-1.5 flex-1 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${m.completed ? 'bg-emerald-500' : ''}`}
                      style={{
                        backgroundColor: m.completed ? undefined : 'var(--ms-electric)',
                        width: `${Math.min(
                          100,
                          Math.round((m.progress / Math.max(1, m.targetCount)) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-[var(--ms-text-muted)]">
                    {m.progress}/{m.targetCount}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </GlassWidget>
      );

    case 'gamification_achievements':
      return (
        <GlassWidget
          title="Logros desbloqueados"
          subtitle={`${summary.achievementsUnlockedCount || 0} de ${summary.achievementsTotalCount || 0}`}
          icon={<Trophy className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onNavigate('gamification')}
              className="text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              Explorar
            </button>
          }
        >
          {!data.recentAchievements || data.recentAchievements.length === 0 ? (
            <EmptyState
              icon={<Trophy className="w-5 h-5" />}
              title="Aún sin logros"
              description="Estudia, juega y participa para desbloquear insignias."
              actionLabel="Ver logros"
              onAction={() => onNavigate('gamification')}
            />
          ) : (
            <div className="divide-y divide-[var(--ms-border-hairline)]">
              {data.recentAchievements.map((ach) => (
                <div
                  key={ach.id}
                  className="py-2 flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-semibold text-[var(--ms-text)] truncate">
                    {ach.name}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                    +{ach.xpReward} XP
                  </span>
                </div>
              ))}
            </div>
          )}
        </GlassWidget>
      );

    case 'gamification_leaderboard':
      return (
        <GlassWidget
          title="Clasificación global"
          subtitle="Estudiantes destacados por XP"
          icon={<Trophy className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
          action={
            <button
              type="button"
              onClick={() => onNavigate('gamification')}
              className="text-xs font-medium text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              Ranking
            </button>
          }
        >
          {!data.leaderboardPreview || data.leaderboardPreview.length === 0 ? (
            <p className="text-xs text-[var(--ms-text-muted)]">Sin datos de ranking aún.</p>
          ) : (
            <div className="divide-y divide-[var(--ms-border-hairline)]">
              {data.leaderboardPreview.map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`py-2 px-2 flex items-center justify-between gap-2 rounded-xl ${
                    entry.id === profile.id
                      ? 'bg-[rgba(var(--ms-accent-rgb),0.1)]'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-xs font-bold text-[var(--ms-text-muted)] tabular-nums w-5 shrink-0">
                      #{idx + 1}
                    </span>
                    <Avatar name={entry.displayName} src={entry.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--ms-text)] truncate">
                        {entry.displayName}
                      </p>
                      <p className="text-[11px] text-[var(--ms-text-muted)] truncate">
                        Nv. {entry.level} · {entry.rankTitle}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold text-[var(--ms-electric)] tabular-nums shrink-0">
                    {entry.xp} XP
                  </span>
                </div>
              ))}
            </div>
          )}
        </GlassWidget>
      );

    case 'entertainment_games':
      return (
        <GlassWidget
          title="MyStudent Games & Party"
          subtitle="Hide & Seek 3D, Prop Hunt y Party 2D"
          icon={<Gamepad2 className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('games')}
              className="ms-surface-inset rounded-2xl p-3.5 text-left hover:border-[rgba(var(--ms-accent-rgb),0.45)] transition-colors space-y-1"
            >
              <p className="text-xs font-bold text-[var(--ms-text)]">
                Hide &amp; Seek 3D / Prop Hunt
              </p>
              <p className="text-[11px] text-[var(--ms-text-muted)]">
                7 mapas · Lobby 3D · Recompensas XP y StudyCoins
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('party')}
              className="ms-surface-inset rounded-2xl p-3.5 text-left hover:border-[rgba(var(--ms-accent-rgb),0.45)] transition-colors space-y-1"
            >
              <p className="text-xs font-bold text-[var(--ms-text)]">
                MyStudent Party
              </p>
              <p className="text-[11px] text-[var(--ms-text-muted)] tabular-nums">
                {summary.partyRoomsActiveCount || 0} salas activas ahora
              </p>
            </button>
          </div>
        </GlassWidget>
      );

    case 'entertainment_music':
      return (
        <GlassWidget
          title="Música de estudio"
          subtitle={audioPlaying ? 'Reproducción activa' : 'Sonido ambiente y enfoque'}
          icon={<Headphones className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
        >
          <div className="space-y-3">
            <div className="ms-surface-inset rounded-2xl p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--ms-text)] truncate">
                  {currentTrack?.title || 'Estudio Lo-Fi / Ambiente'}
                </p>
                <p className="text-[11px] text-[var(--ms-text-muted)] truncate">
                  {audioPlaying ? 'Sonando ahora' : 'Listo para enfocar'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void togglePlayPause()}
                className="liquid-btn-primary rounded-xl px-3 py-1.5 text-xs font-semibold shrink-0"
              >
                {audioPlaying ? 'Pausar' : 'Reproducir'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setAudioDrawerOpen(true)}
              className="w-full ms-surface-inset rounded-xl py-2 px-3 text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] transition-colors"
            >
              Abrir mezclador y presets
            </button>
          </div>
        </GlassWidget>
      );

    case 'system_notifications':
      return (
        <GlassWidget
          title="Notificaciones"
          subtitle={`${summary.unreadNotificationsCount} sin leer`}
          icon={<Bell className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
        >
          {!data.recentNotifications || data.recentNotifications.length === 0 ? (
            <p className="text-xs text-[var(--ms-text-muted)]">
              No tienes notificaciones recientes.
            </p>
          ) : (
            <div className="divide-y divide-[var(--ms-border-hairline)]">
              {data.recentNotifications.map((n) => (
                <div key={n.id} className="py-2">
                  <p className="text-xs font-semibold text-[var(--ms-text)] truncate">
                    {n.title}
                  </p>
                  <p className="text-[11px] text-[var(--ms-text-muted)] truncate">
                    {n.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </GlassWidget>
      );

    case 'system_activity':
    default:
      return (
        <GlassWidget
          title="Actividad reciente"
          subtitle="Tu historial de XP"
          icon={<Clock className="w-4 h-4" />}
          editing={editing}
          headerExtra={headerExtra}
        >
          {data.recentActivity.length === 0 ? (
            <EmptyState
              icon={<TrendingUp className="w-5 h-5" />}
              title="Todavía no hay actividad"
              description="Completa tareas, guarda apuntes o juega para ganar XP real."
            />
          ) : (
            <div className="divide-y divide-[var(--ms-border-hairline)]">
              {data.recentActivity.slice(0, 5).map((act) => (
                <div key={act.id} className="py-2 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm text-[var(--ms-text)] truncate">
                      {act.description}
                    </p>
                    <p className="text-[11px] text-[var(--ms-text-muted)] tabular-nums">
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
        </GlassWidget>
      );
  }
}
