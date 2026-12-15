import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import {
  Award,
  BookOpen,
  Calendar,
  Globe2,
  GraduationCap,
  Presentation,
  Timer,
} from 'lucide-react';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { BlurFade } from '../../components/ui/MotionEffects.tsx';

const AcademicView = lazy(() =>
  import('../academic/AcademicView.tsx').then((m) => ({ default: m.AcademicView }))
);
const CalendarHubView = lazy(() =>
  import('../calendar/CalendarHubView.tsx').then((m) => ({ default: m.CalendarHubView }))
);
const StudyView = lazy(() =>
  import('./StudyView.tsx').then((m) => ({ default: m.StudyView }))
);
const StudyRoomsView = lazy(() =>
  import('../studyRooms/StudyRoomsView.tsx').then((m) => ({ default: m.StudyRoomsView }))
);
const AcademyView = lazy(() =>
  import('../academy/AcademyView.tsx').then((m) => ({ default: m.AcademyView }))
);
const GamificationView = lazy(() =>
  import('../gamification/GamificationView.tsx').then((m) => ({ default: m.GamificationView }))
);
const StudySanctuary3D = lazy(() =>
  import('../../scenes/StudySanctuary3D.tsx').then((m) => ({ default: m.StudySanctuary3D }))
);
const DictionaryView = lazy(() =>
  import('../dictionary/DictionaryView.tsx').then((m) => ({ default: m.DictionaryView }))
);

export type StudySectionId =
  | 'academic'
  | 'calendar'
  | 'focus'
  | 'dictionary'
  | 'study_rooms'
  | 'academy'
  | 'progress';

const ACADEMIC_TABS = new Set([
  'academic',
  'agenda',
  'tasks',
  'exams',
  'notes',
  'grades',
  'subjects',
  'overview',
]);

const CALENDAR_TABS = new Set(['calendar', 'schedule', 'reminders']);

function resolveSectionFromSubTab(subTab?: string): {
  section: StudySectionId;
  academicTab?: string;
  calendarTab?: string;
} {
  if (!subTab) return { section: 'academic', academicTab: 'subjects' };
  if (ACADEMIC_TABS.has(subTab)) {
    return { section: 'academic', academicTab: subTab };
  }
  if (CALENDAR_TABS.has(subTab)) {
    return { section: 'calendar', calendarTab: subTab };
  }
  if (subTab === 'focus' || subTab === 'study' || subTab === 'timer') {
    return { section: 'focus' };
  }
  if (subTab === 'dictionary' || subTab === 'vocabulary') {
    return { section: 'dictionary' };
  }
  if (subTab === 'study_rooms' || subTab === 'rooms') {
    return { section: 'study_rooms' };
  }
  if (subTab === 'academy') {
    return { section: 'academy' };
  }
  if (subTab === 'gamification' || subTab === 'progress' || subTab === 'sanctuary3d') {
    return { section: 'progress' };
  }
  return { section: 'academic', academicTab: 'subjects' };
}

interface StudyHubViewProps {
  activeSubTab?: string;
  modulesEnabled?: Record<string, boolean>;
  onSubTabChange?: (subTab: string) => void;
  initialRoomId?: string | null;
  initialJoinCode?: string | null;
  onConsumedDeepLink?: () => void;
}

export function StudyHubView({
  activeSubTab,
  modulesEnabled,
  onSubTabChange,
  initialRoomId,
  initialJoinCode,
  onConsumedDeepLink,
}: StudyHubViewProps) {
  const resolved = useMemo(() => resolveSectionFromSubTab(activeSubTab), [activeSubTab]);

  const [section, setSection] = useState<StudySectionId>(resolved.section);
  const [academicTab, setAcademicTab] = useState<string>(resolved.academicTab || 'subjects');
  const [calendarTab, setCalendarTab] = useState<string>(resolved.calendarTab || 'calendar');

  useEffect(() => {
    setSection(resolved.section);
    if (resolved.academicTab) setAcademicTab(resolved.academicTab);
    if (resolved.calendarTab) setCalendarTab(resolved.calendarTab);
  }, [resolved]);

  const selectSection = (next: StudySectionId) => {
    setSection(next);
    if (next === 'academic') {
      onSubTabChange?.('academic');
    } else if (next === 'calendar') {
      onSubTabChange?.(calendarTab || 'calendar');
    } else if (next === 'progress') {
      onSubTabChange?.('gamification');
    } else {
      onSubTabChange?.(next);
    }
  };

  const mod = modulesEnabled || {};
  const allTabs: Array<{ id: StudySectionId; label: string; icon: ReactNode; enabled: boolean }> = [
    {
      id: 'academic',
      label: 'Académico',
      icon: <BookOpen className="w-4 h-4" />,
      enabled: mod.academic !== false,
    },
    {
      id: 'calendar',
      label: 'Calendario y horario',
      icon: <Calendar className="w-4 h-4" />,
      enabled: mod.calendar !== false || mod.schedule !== false || mod.reminders !== false,
    },
    {
      id: 'focus',
      label: 'Sesión y diario',
      icon: <Timer className="w-4 h-4" />,
      enabled: mod.study !== false,
    },
    {
      id: 'dictionary',
      label: 'Diccionario',
      icon: <Globe2 className="w-4 h-4" />,
      enabled: true,
    },
    {
      id: 'study_rooms',
      label: 'Study Rooms',
      icon: <Presentation className="w-4 h-4" />,
      enabled: mod.studyRooms !== false,
    },
    {
      id: 'academy',
      label: 'Academy',
      icon: <GraduationCap className="w-4 h-4" />,
      enabled: mod.academy !== false,
    },
    {
      id: 'progress',
      label: 'Progreso y 3D',
      icon: <Award className="w-4 h-4" />,
      enabled: mod.gamification !== false || mod.sanctuary3d !== false,
    },
  ];
  const navTabs = allTabs.filter((item) => item.enabled);

  useEffect(() => {
    if (navTabs.length > 0 && !navTabs.some((t) => t.id === section)) {
      setSection(navTabs[0].id);
    }
  }, [navTabs, section]);

  return (
    <BlurFade className="space-y-6">
      <nav
        aria-label="Secciones de Estudiar"
        className="flex items-center gap-1 overflow-x-auto border-b ms-hairline pb-0.5"
      >
        {navTabs.map((t) => {
          const active = section === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => selectSection(t.id)}
              className={`relative inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[42px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'text-[var(--ms-electric)]'
                  : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
              {active && (
                <motion.span
                  layoutId="study-hub-underline"
                  className="absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-[var(--ms-electric)]"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                />
              )}
            </button>
          );
        })}
      </nav>

      <Suspense
        fallback={<LoadingState rows={4} variant="workspace" label="Cargando espacio de estudio..." />}
      >
        {section === 'academic' && <AcademicView initialTab={academicTab} embedded />}

        {section === 'calendar' && (
          <CalendarHubView
            activeSubTab={calendarTab}
            modulesEnabled={modulesEnabled}
            onSubTabChange={(sub) => {
              setCalendarTab(sub);
              onSubTabChange?.(sub);
            }}
          />
        )}

        {section === 'focus' && <StudyView embedded />}

        {section === 'dictionary' && <DictionaryView />}

        {section === 'study_rooms' && (
          <StudyRoomsView
            initialRoomId={initialRoomId}
            initialJoinCode={initialJoinCode}
            onConsumedDeepLink={onConsumedDeepLink}
          />
        )}

        {section === 'academy' && <AcademyView />}

        {section === 'progress' && (
          <div className="space-y-8">
            {mod.sanctuary3d !== false && <StudySanctuary3D />}
            {mod.gamification !== false && <GamificationView />}
          </div>
        )}
      </Suspense>
    </BlurFade>
  );
}
