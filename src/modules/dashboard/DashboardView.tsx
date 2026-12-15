import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarClock,
  CheckSquare,
  FilePlus2,
  Flame,
  GraduationCap,
  GripVertical,
  Maximize2,
  Presentation,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { BlurFade } from '../../components/ui/MotionEffects.tsx';
import type { AnyAppRoute } from '../../types/mystudent.ts';
import {
  TEMPLATE_MAP,
  WIDGET_MAP,
  buildTemplateWidgets,
  getDefaultPreferences,
  sanitizeDashboardPreferences,
  type DashboardPreferencesPayload,
  type DashboardTemplateId,
  type DashboardWidgetId,
  type DashboardWidgetInstance,
  type WidgetSize,
} from './widgetRegistry.ts';
import {
  DashboardWidgetRenderer,
  type DashboardData,
} from './widgets/DashboardWidgetRenderer.tsx';
import { DashboardEditorBar } from './DashboardEditorBar.tsx';
import { WidgetLibraryDrawer } from './WidgetLibraryDrawer.tsx';

interface DashboardViewProps {
  onNavigate: (route: AnyAppRoute, subTab?: string) => void;
}

const SIZE_LABELS: Record<WidgetSize, string> = {
  sm: 'S',
  md: 'M',
  lg: 'L',
  full: 'Ancho',
};

function getGridColumnClass(size: WidgetSize, columnsDesktop: 2 | 3 | 4): string {
  if (columnsDesktop === 2) {
    if (size === 'full' || size === 'lg') return 'col-span-1 lg:col-span-2';
    return 'col-span-1';
  }
  if (columnsDesktop === 4) {
    if (size === 'full') return 'col-span-1 md:col-span-2 lg:col-span-4';
    if (size === 'lg') return 'col-span-1 md:col-span-2 lg:col-span-3';
    if (size === 'md') return 'col-span-1 md:col-span-2 lg:col-span-2';
    return 'col-span-1';
  }
  if (size === 'full') return 'col-span-1 md:col-span-2 lg:col-span-6';
  if (size === 'lg') return 'col-span-1 md:col-span-2 lg:col-span-4';
  if (size === 'md') return 'col-span-1 lg:col-span-3';
  return 'col-span-1 lg:col-span-2';
}

function getGridContainerClass(columnsDesktop: 2 | 3 | 4): string {
  if (columnsDesktop === 2) return 'grid-cols-1 lg:grid-cols-2';
  if (columnsDesktop === 4) return 'grid-cols-1 md:grid-cols-2 lg:grid-cols-4';
  return 'grid-cols-1 md:grid-cols-2 lg:grid-cols-6';
}

interface SortableWidgetCardProps {
  widget: DashboardWidgetInstance;
  index: number;
  total: number;
  columnsDesktop: 2 | 3 | 4;
  editing: boolean;
  data: DashboardData;
  profile: NonNullable<ReturnType<typeof useAuth>['profile']>;
  aiPrompt: string;
  onAiPromptChange: (val: string) => void;
  onLaunchAI: (tool?: 'chat' | 'summarize' | 'study_plan' | 'flashcards', prompt?: string) => void;
  onLaunchAcademic: (subTab: 'notes' | 'tasks' | 'exams' | 'subjects', action?: 'create') => void;
  onNavigate: (route: AnyAppRoute, subTab?: string) => void;
  onMoveStep: (instanceId: string, delta: -1 | 1) => void;
  onCycleSize: (instanceId: string) => void;
  onRemoveWidget: (instanceId: string) => void;
}

function SortableWidgetCard({
  widget,
  index,
  total,
  columnsDesktop,
  editing,
  data,
  profile,
  aiPrompt,
  onAiPromptChange,
  onLaunchAI,
  onLaunchAcademic,
  onNavigate,
  onMoveStep,
  onCycleSize,
  onRemoveWidget,
}: SortableWidgetCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: widget.instanceId,
    disabled: !editing,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 30 : undefined,
    opacity: isDragging ? 0.85 : 1,
  };

  const headerExtra = editing ? (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => onCycleSize(widget.instanceId)}
        title="Cambiar tamaño del widget"
        className="ms-surface-inset rounded-lg px-2 py-1 text-[10px] font-mono font-semibold text-[var(--ms-text)] inline-flex items-center gap-1"
      >
        <Maximize2 className="w-3 h-3" />
        <span>{SIZE_LABELS[widget.size]}</span>
      </button>
      <button
        type="button"
        onClick={() => onMoveStep(widget.instanceId, -1)}
        disabled={index === 0}
        title="Mover arriba"
        aria-label="Mover widget arriba"
        className="ms-surface-inset rounded-lg p-1 text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] disabled:opacity-35"
      >
        <ArrowUp className="w-3 h-3" />
      </button>
      <button
        type="button"
        onClick={() => onMoveStep(widget.instanceId, 1)}
        disabled={index === total - 1}
        title="Mover abajo"
        aria-label="Mover widget abajo"
        className="ms-surface-inset rounded-lg p-1 text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] disabled:opacity-35"
      >
        <ArrowDown className="w-3 h-3" />
      </button>
      <button
        type="button"
        onClick={() => onRemoveWidget(widget.instanceId)}
        title="Quitar widget"
        aria-label="Quitar widget"
        className="ms-surface-inset rounded-lg p-1 text-rose-500 hover:bg-rose-500/10"
      >
        <Trash2 className="w-3 h-3" />
      </button>
      <button
        type="button"
        title="Arrastrar para reordenar"
        aria-label="Arrastrar widget"
        className="ms-surface-inset rounded-lg p-1 text-[var(--ms-text-muted)] cursor-grab active:cursor-grabbing touch-none"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="w-3.5 h-3.5" />
      </button>
    </div>
  ) : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`${getGridColumnClass(widget.size, columnsDesktop)} min-w-0`}
    >
      <DashboardWidgetRenderer
        widgetId={widget.widgetId}
        data={data}
        profile={profile}
        editing={editing}
        headerExtra={headerExtra}
        aiPrompt={aiPrompt}
        onAiPromptChange={onAiPromptChange}
        onLaunchAI={onLaunchAI}
        onLaunchAcademic={onLaunchAcademic}
        onNavigate={onNavigate}
      />
    </div>
  );
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const { profile, subscribeRealtime } = useAuth();
  const { showToast } = useToast();

  const [data, setData] = useState<DashboardData | null>(null);
  const [savedPrefs, setSavedPrefs] = useState<DashboardPreferencesPayload>(() =>
    getDefaultPreferences('default')
  );
  const [draftPrefs, setDraftPrefs] = useState<DashboardPreferencesPayload>(() =>
    getDefaultPreferences('default')
  );
  const [editing, setEditing] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aiPrompt, setAiPrompt] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const loadDashboard = useCallback(async () => {
    try {
      setError(null);
      const tz = new Date().getTimezoneOffset();
      const [dashRes, prefRes] = await Promise.all([
        apiFetch<DashboardData>(`/api/dashboard?tzOffsetMinutes=${tz}`),
        apiFetch<{ preferences?: DashboardPreferencesPayload }>('/api/dashboard/preferences').catch(
          () => null
        ),
      ]);
      setData(dashRes);
      if (prefRes?.preferences) {
        const clean = sanitizeDashboardPreferences(prefRes.preferences);
        setSavedPrefs(clean);
        setDraftPrefs(clean);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
    const unsub = subscribeRealtime((evt) => {
      if (evt.type === 'gamification:updated') {
        void loadDashboard();
      }
    });
    return unsub;
  }, [loadDashboard, subscribeRealtime]);

  const launchAI = (
    tool: 'chat' | 'summarize' | 'study_plan' | 'flashcards' = 'chat',
    prompt?: string
  ) => {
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

  const launchAcademic = (
    subTab: 'notes' | 'tasks' | 'exams' | 'subjects',
    action?: 'create'
  ) => {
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

  const activePrefs = editing ? draftPrefs : savedPrefs;
  const visibleWidgets = useMemo(
    () => activePrefs.widgets.filter((w) => w.visible !== false),
    [activePrefs.widgets]
  );
  const activeWidgetIds = useMemo(
    () => new Set<DashboardWidgetId>(visibleWidgets.map((w) => w.widgetId)),
    [visibleWidgets]
  );

  const startEditing = () => {
    setDraftPrefs(savedPrefs);
    setEditing(true);
  };

  const cancelEditing = () => {
    setDraftPrefs(savedPrefs);
    setEditing(false);
    setLibraryOpen(false);
  };

  const handleSelectTemplate = (templateId: DashboardTemplateId) => {
    const tpl = TEMPLATE_MAP.get(templateId);
    setDraftPrefs({
      templateId,
      columnsDesktop: tpl?.columnsDesktop || 3,
      widgets: buildTemplateWidgets(templateId),
    });
  };

  const handleChangeColumns = (columnsDesktop: 2 | 3 | 4) => {
    setDraftPrefs((prev) => ({
      ...prev,
      templateId: 'custom',
      columnsDesktop,
    }));
  };

  const handleAddWidget = (widgetId: DashboardWidgetId) => {
    const def = WIDGET_MAP.get(widgetId);
    if (!def) return;
    setDraftPrefs((prev) => {
      const nextIndex = prev.widgets.length + 1;
      return {
        ...prev,
        templateId: 'custom',
        widgets: [
          ...prev.widgets,
          {
            instanceId: `${widgetId}-${Date.now().toString(36)}-${nextIndex}`,
            widgetId,
            size: def.defaultSize,
            visible: true,
          },
        ],
      };
    });
    showToast(`Widget "${def.title}" añadido a tu vista previa.`, 'success');
  };

  const handleRemoveWidget = (instanceId: string) => {
    setDraftPrefs((prev) => {
      const remaining = prev.widgets.filter((w) => w.instanceId !== instanceId);
      if (remaining.length === 0) {
        showToast('Mantén al menos un widget activo en tu panel.', 'info');
        return prev;
      }
      return {
        ...prev,
        templateId: 'custom',
        widgets: remaining,
      };
    });
  };

  const handleCycleSize = (instanceId: string) => {
    setDraftPrefs((prev) => ({
      ...prev,
      templateId: 'custom',
      widgets: prev.widgets.map((w) => {
        if (w.instanceId !== instanceId) return w;
        const def = WIDGET_MAP.get(w.widgetId);
        const supported = def?.supportedSizes || ['sm', 'md', 'lg', 'full'];
        const currentIdx = supported.indexOf(w.size);
        const nextSize = supported[(currentIdx + 1) % supported.length];
        return { ...w, size: nextSize };
      }),
    }));
  };

  const handleMoveStep = (instanceId: string, delta: -1 | 1) => {
    setDraftPrefs((prev) => {
      const idx = prev.widgets.findIndex((w) => w.instanceId === instanceId);
      if (idx < 0) return prev;
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= prev.widgets.length) return prev;
      return {
        ...prev,
        templateId: 'custom',
        widgets: arrayMove(prev.widgets, idx, nextIdx),
      };
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setDraftPrefs((prev) => {
      const oldIndex = prev.widgets.findIndex((w) => w.instanceId === active.id);
      const newIndex = prev.widgets.findIndex((w) => w.instanceId === over.id);
      if (oldIndex < 0 || newIndex < 0) return prev;
      return {
        ...prev,
        templateId: 'custom',
        widgets: arrayMove(prev.widgets, oldIndex, newIndex),
      };
    });
  };

  const handleSavePreferences = async () => {
    setSavingPrefs(true);
    try {
      const res = await apiFetch<{ ok: boolean; preferences: DashboardPreferencesPayload }>(
        '/api/dashboard/preferences',
        {
          method: 'PUT',
          body: JSON.stringify(draftPrefs),
        }
      );
      const clean = sanitizeDashboardPreferences(res.preferences);
      setSavedPrefs(clean);
      setDraftPrefs(clean);
      setEditing(false);
      setLibraryOpen(false);
      showToast('Diseño del panel guardado en tu cuenta.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo guardar la configuración del panel.',
        'error'
      );
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleResetTemplate = async () => {
    setSavingPrefs(true);
    try {
      const targetTemplate = draftPrefs.templateId === 'custom' ? 'default' : draftPrefs.templateId;
      const res = await apiFetch<{ ok: boolean; preferences: DashboardPreferencesPayload }>(
        '/api/dashboard/preferences/reset',
        {
          method: 'POST',
          body: JSON.stringify({ templateId: targetTemplate }),
        }
      );
      const clean = sanitizeDashboardPreferences(res.preferences);
      setSavedPrefs(clean);
      setDraftPrefs(clean);
      showToast('Plantilla restablecida correctamente.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo restablecer la plantilla.',
        'error'
      );
    } finally {
      setSavingPrefs(false);
    }
  };

  if (loading) {
    return <LoadingState rows={4} variant="workspace" label="Cargando tu resumen académico" />;
  }

  if (error || !data || !profile) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-700 dark:text-rose-300 flex items-center justify-between gap-4">
        <span>{error || 'No se pudo cargar el panel principal.'}</span>
        <button
          type="button"
          onClick={loadDashboard}
          className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 whitespace-nowrap"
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
  const studyTodayMinutes = Math.round((summary.studyTodaySeconds || 0) / 60);
  const nextClass = data.todaySchedule?.[0] ?? null;
  const nextExam = data.upcomingExams?.[0] ?? null;

  return (
    <BlurFade className="space-y-5">
      {/* Today Briefing Hero Band */}
      <section className="ms-surface rounded-[var(--ms-radius-card)] p-5 sm:p-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="space-y-1.5 min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ms-text-muted)] capitalize">
              {todayLabel}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ms-text)]">
              {greeting}, {profile.firstName || profile.displayName}
            </h1>
            <p className="text-xs text-[var(--ms-text-muted)]">
              {profile.educationLevel}
              {profile.course ? ` · ${profile.course}` : ''}
              {' · '}
              <span className="font-semibold text-[var(--ms-electric)]">
                Nivel {levelInfo.level} · {levelInfo.rankTitle}
              </span>
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            <div className="ms-surface-inset rounded-2xl px-4 py-2.5 flex items-center gap-4">
              <div className="min-w-[140px] space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-[var(--ms-text)]">Nivel {levelInfo.level}</span>
                  <span className="font-mono tabular-nums text-[var(--ms-text-muted)]">
                    {profile.xp}/{levelInfo.nextLevelXp}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${levelInfo.progressPercent}%`,
                      backgroundColor: 'var(--ms-electric)',
                    }}
                  />
                </div>
              </div>
              <div className="h-7 w-px bg-[var(--ms-border-hairline)]" />
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ms-text)] tabular-nums whitespace-nowrap">
                <Flame className="w-3.5 h-3.5 text-orange-500" />
                <span>{profile.streakDays}d</span>
              </div>
            </div>

            <button
              type="button"
              onClick={editing ? cancelEditing : startEditing}
              className={`inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-2.5 min-h-[44px] text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                editing
                  ? 'liquid-btn-primary text-white'
                  : 'ms-surface-inset text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.45)]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{editing ? 'Editando' : 'Personalizar'}</span>
            </button>
          </div>
        </div>

        {/* Contextual Live Focus & Daily Summary Strip */}
        <div className="pt-4 border-t ms-hairline flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[var(--ms-text-muted)]">
            <div>
              <span className="uppercase tracking-wider text-[10px] font-semibold block">
                Pendientes
              </span>
              <span className="font-mono text-sm font-bold text-[var(--ms-text)] tabular-nums">
                {summary.pendingTasksCount} tareas
              </span>
            </div>
            <div>
              <span className="uppercase tracking-wider text-[10px] font-semibold block">
                Exámenes
              </span>
              <span className="font-mono text-sm font-bold text-[var(--ms-text)] tabular-nums">
                {summary.upcomingExamsCount} próximos
              </span>
            </div>
            <div>
              <span className="uppercase tracking-wider text-[10px] font-semibold block">
                Estudio hoy
              </span>
              <span className="font-mono text-sm font-bold text-[var(--ms-electric)] tabular-nums">
                {studyTodayMinutes} min
              </span>
            </div>
            <div>
              <span className="uppercase tracking-wider text-[10px] font-semibold block">
                En agenda
              </span>
              <span className="text-sm font-semibold text-[var(--ms-text)]">
                {nextClass
                  ? `${nextClass.subjectName} (${nextClass.startTime})`
                  : nextExam
                  ? `${nextExam.title}`
                  : 'Día despejado'}
              </span>
            </div>
          </div>

          {data.activeStudySession ? (
            <button
              type="button"
              onClick={() => onNavigate('study', 'focus')}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0 transition-colors"
            >
              <Timer className="w-3.5 h-3.5" />
              <span>
                {data.activeStudySession.status === 'ACTIVE'
                  ? 'Sesión en curso'
                  : 'Sesión en pausa'}
                {data.activeStudySession.subject
                  ? ` · ${data.activeStudySession.subject.name}`
                  : ''}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('study', 'focus')}
              className="ms-surface-inset inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.45)] whitespace-nowrap shrink-0 transition-colors"
            >
              <Timer className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
              <span>Iniciar sesión de enfoque</span>
            </button>
          )}
        </div>
      </section>

      {/* Quick Launch Strip */}
      {!editing && (
        <section
          aria-label="Acciones rápidas de estudio"
          className="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            onClick={() => launchAcademic('notes', 'create')}
            className="ms-surface-inset inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.45)] whitespace-nowrap shrink-0 transition-all"
          >
            <FilePlus2 className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
            <span>Nuevo apunte</span>
          </button>
          <button
            type="button"
            onClick={() => launchAcademic('tasks', 'create')}
            className="ms-surface-inset inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.45)] whitespace-nowrap shrink-0 transition-all"
          >
            <CheckSquare className="w-3.5 h-3.5 text-emerald-500" />
            <span>Nueva tarea</span>
          </button>
          <button
            type="button"
            onClick={() => launchAcademic('exams', 'create')}
            className="ms-surface-inset inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.45)] whitespace-nowrap shrink-0 transition-all"
          >
            <GraduationCap className="w-3.5 h-3.5 text-amber-500" />
            <span>Nuevo examen</span>
          </button>
          <button
            type="button"
            onClick={() => launchAI('chat')}
            className="ms-surface-inset inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-electric)] hover:border-[rgba(var(--ms-accent-rgb),0.45)] whitespace-nowrap shrink-0 transition-all"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Preguntar a IA</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('study', 'study_rooms')}
            className="ms-surface-inset inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.45)] whitespace-nowrap shrink-0 transition-all"
          >
            <Presentation className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
            <span>Study Rooms</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('study', 'schedule')}
            className="ms-surface-inset inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.45)] whitespace-nowrap shrink-0 transition-all"
          >
            <CalendarClock className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
            <span>Horario</span>
          </button>
        </section>
      )}

      {editing && (
        <DashboardEditorBar
          templateId={draftPrefs.templateId}
          columnsDesktop={draftPrefs.columnsDesktop}
          saving={savingPrefs}
          onSelectTemplate={handleSelectTemplate}
          onChangeColumns={handleChangeColumns}
          onOpenLibrary={() => setLibraryOpen(true)}
          onResetTemplate={handleResetTemplate}
          onCancel={cancelEditing}
          onSave={handleSavePreferences}
        />
      )}

      {/* Customizable Hybrid Widget Grid */}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext
          items={visibleWidgets.map((w) => w.instanceId)}
          strategy={rectSortingStrategy}
        >
          <div className={`grid gap-4 sm:gap-5 ${getGridContainerClass(activePrefs.columnsDesktop)}`}>
            {visibleWidgets.map((widget, idx) => (
              <SortableWidgetCard
                key={widget.instanceId}
                widget={widget}
                index={idx}
                total={visibleWidgets.length}
                columnsDesktop={activePrefs.columnsDesktop}
                editing={editing}
                data={data}
                profile={profile}
                aiPrompt={aiPrompt}
                onAiPromptChange={setAiPrompt}
                onLaunchAI={launchAI}
                onLaunchAcademic={launchAcademic}
                onNavigate={onNavigate}
                onMoveStep={handleMoveStep}
                onCycleSize={handleCycleSize}
                onRemoveWidget={handleRemoveWidget}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <WidgetLibraryDrawer
        open={libraryOpen}
        activeWidgetIds={activeWidgetIds}
        onAddWidget={handleAddWidget}
        onClose={() => setLibraryOpen(false)}
      />
    </BlurFade>
  );
}
