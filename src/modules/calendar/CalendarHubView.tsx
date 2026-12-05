import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { BellRing, Calendar as CalendarIcon, CalendarClock, Sparkles } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { AcademicCalendar } from '../academic/AcademicCalendar.tsx';
import type { AcademicTask, CalendarEvent, Exam, Subject } from '../../types/mystudent.ts';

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
  const [section, setSection] = useState<CalendarSectionId>(() => resolveCalendarTab(activeSubTab));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [tasks, setTasks] = useState<AcademicTask[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setSection(resolveCalendarTab(activeSubTab));
  }, [activeSubTab]);

  const loadCalendarData = useCallback(async () => {
    try {
      const [evRes, tkRes, exRes, sbRes] = await Promise.all([
        apiFetch<{ events: CalendarEvent[] }>('/api/academic/calendar-events'),
        apiFetch<{ tasks: AcademicTask[] }>('/api/academic/tasks'),
        apiFetch<{ exams: Exam[] }>('/api/academic/exams'),
        apiFetch<{ subjects: Subject[] }>('/api/academic/subjects'),
      ]);
      setEvents(evRes.events || []);
      setTasks(tkRes.tasks || []);
      setExams(exRes.exams || []);
      setSubjects(sbRes.subjects || []);
    } catch {
      // non-fatal
    } finally {
      setLoading(false);
    }
  }, []);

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
        ) : (
          <AcademicCalendar
            events={events}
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
