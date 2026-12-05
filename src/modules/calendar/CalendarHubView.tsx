import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Calendar as CalendarIcon,
  CalendarClock,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { AcademicCalendar } from '../academic/AcademicCalendar.tsx';
import type {
  AcademicTask,
  CalendarCommunityEvent,
  CalendarEvent,
  Exam,
  Subject,
} from '../../types/mystudent.ts';

const ScheduleView = lazy(() =>
  import('../schedule/ScheduleView.tsx').then((m) => ({ default: m.ScheduleView }))
);
const RemindersView = lazy(() =>
  import('../reminders/RemindersView.tsx').then((m) => ({ default: m.RemindersView }))
);

export type CalendarSectionId = 'calendar' | 'schedule' | 'reminders';

function resolveCalendarTab(subTab?: string): CalendarSectionId {
  if (subTab === 'schedule') return 'schedule';
  if (subTab === 'reminders') return 'reminders';
  return 'calendar';
}

interface CalendarHubViewProps {
  activeSubTab?: string;
  onSubTabChange?: (subTab: CalendarSectionId) => void;
}

export function CalendarHubView({ activeSubTab, onSubTabChange }: CalendarHubViewProps) {
  const { showToast } = useToast();
  const [section, setSection] = useState<CalendarSectionId>(() => resolveCalendarTab(activeSubTab));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [communityEvents, setCommunityEvents] = useState<CalendarCommunityEvent[]>([]);
  const [tasks, setTasks] = useState<AcademicTask[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setSection(resolveCalendarTab(activeSubTab));
  }, [activeSubTab]);

  const loadCalendarData = useCallback(async () => {
    setLoadError(null);
    try {
      const calRes = await apiFetch<{
        events?: CalendarEvent[];
        tasks?: AcademicTask[];
        exams?: Exam[];
        subjects?: Subject[];
        communityEvents?: CalendarCommunityEvent[];
      }>('/api/academic/calendar');

      setEvents(Array.isArray(calRes.events) ? calRes.events : []);
      setTasks(Array.isArray(calRes.tasks) ? calRes.tasks : []);
      setExams(Array.isArray(calRes.exams) ? calRes.exams : []);
      setCommunityEvents(Array.isArray(calRes.communityEvents) ? calRes.communityEvents : []);

      if (Array.isArray(calRes.subjects)) {
        setSubjects(calRes.subjects);
      } else {
        const sbRes = await apiFetch<{ subjects?: Subject[] }>('/api/academic/subjects').catch(
          () => ({ subjects: [] })
        );
        setSubjects(Array.isArray(sbRes.subjects) ? sbRes.subjects : []);
      }
    } catch (err) {
      // Fallback to individual endpoints in case /calendar hits a partial failure
      const [evRes, tkRes, exRes, sbRes] = await Promise.allSettled([
        apiFetch<{ events: CalendarEvent[] }>('/api/academic/calendar-events'),
        apiFetch<{ tasks: AcademicTask[] }>('/api/academic/tasks'),
        apiFetch<{ exams: Exam[] }>('/api/academic/exams'),
        apiFetch<{ subjects: Subject[] }>('/api/academic/subjects'),
      ]);

      const anySuccess =
        evRes.status === 'fulfilled' ||
        tkRes.status === 'fulfilled' ||
        exRes.status === 'fulfilled' ||
        sbRes.status === 'fulfilled';

      if (evRes.status === 'fulfilled') setEvents(evRes.value.events || []);
      if (tkRes.status === 'fulfilled') setTasks(tkRes.value.tasks || []);
      if (exRes.status === 'fulfilled') setExams(exRes.value.exams || []);
      if (sbRes.status === 'fulfilled') setSubjects(sbRes.value.subjects || []);

      if (!anySuccess) {
        const msg =
          err instanceof Error ? err.message : 'No se pudo cargar el calendario académico.';
        setLoadError(msg);
        showToast(msg, 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadCalendarData();
  }, [loadCalendarData]);

  const selectSection = (next: CalendarSectionId) => {
    setSection(next);
    onSubTabChange?.(next);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <nav
          aria-label="Organización temporal"
          className="inline-flex items-center gap-1.5 overflow-x-auto p-1.5 rounded-2xl glass-panel self-start"
        >
          {(
            [
              { id: 'calendar', label: 'Calendario', icon: <CalendarIcon className="w-4 h-4" /> },
              { id: 'schedule', label: 'Horario semanal', icon: <CalendarClock className="w-4 h-4" /> },
              { id: 'reminders', label: 'Recordatorios', icon: <BellRing className="w-4 h-4" /> },
            ] as const
          ).map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectSection(item.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                  active
                    ? 'liquid-btn-primary text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-blue-50/75 dark:hover:bg-slate-800/75 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent('mystudent:navigate', {
                detail: {
                  route: 'ai',
                  aiTool: 'study_plan',
                  aiPrompt: 'Ayúdame a organizar mi calendario de exámenes y tareas para esta semana.',
                },
              })
            )
          }
          className="liquid-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 min-h-[40px] text-xs font-semibold text-white shadow-sm self-start sm:self-auto whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Planificar con MyStudent AI</span>
        </button>
      </div>

      {section === 'calendar' && (
        loading ? (
          <LoadingState rows={4} label="Cargando calendario académico y de estudio..." />
        ) : loadError ? (
          <div className="glass-panel rounded-2xl p-6 text-center space-y-3">
            <AlertTriangle className="w-6 h-6 text-amber-500 mx-auto" />
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              No se pudo cargar el calendario
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void loadCalendarData();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reintentar</span>
            </button>
          </div>
        ) : (
          <AcademicCalendar
            events={events}
            communityEvents={communityEvents}
            tasks={tasks}
            exams={exams}
            subjects={subjects}
            onReload={loadCalendarData}
          />
        )
      )}

      <Suspense fallback={<LoadingState rows={4} variant="workspace" label="Cargando vista..." />}>
        {section === 'schedule' && <ScheduleView />}
        {section === 'reminders' && <RemindersView />}
      </Suspense>
    </div>
  );
}
