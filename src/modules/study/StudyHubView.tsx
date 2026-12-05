import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Award,
  BookOpen,
  GraduationCap,
  Presentation,
  Timer,
} from 'lucide-react';
import { LoadingState } from '../../components/ui/LoadingState.tsx';

const AcademicView = lazy(() =>
  import('../academic/AcademicView.tsx').then((m) => ({ default: m.AcademicView }))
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

export type StudySectionId =
  | 'academic'
  | 'focus'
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

function resolveSectionFromSubTab(subTab?: string): {
  section: StudySectionId;
  academicTab?: string;
} {
  if (!subTab) return { section: 'academic', academicTab: 'subjects' };
  if (ACADEMIC_TABS.has(subTab)) {
    return { section: 'academic', academicTab: subTab };
  }
  if (subTab === 'focus' || subTab === 'study' || subTab === 'timer') {
    return { section: 'focus' };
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
  onSubTabChange?: (subTab: string) => void;
  initialRoomId?: string | null;
  initialJoinCode?: string | null;
  onConsumedDeepLink?: () => void;
}

export function StudyHubView({
  activeSubTab,
  onSubTabChange,
  initialRoomId,
  initialJoinCode,
  onConsumedDeepLink,
}: StudyHubViewProps) {
  const resolved = useMemo(() => resolveSectionFromSubTab(activeSubTab), [activeSubTab]);

  const [section, setSection] = useState<StudySectionId>(resolved.section);
  const [academicTab, setAcademicTab] = useState<string>(resolved.academicTab || 'subjects');

  useEffect(() => {
    if (activeSubTab === 'calendar' || activeSubTab === 'schedule' || activeSubTab === 'reminders') {
      window.dispatchEvent(
        new CustomEvent('mystudent:navigate', {
          detail: { route: 'calendar', subTab: activeSubTab },
        })
      );
      return;
    }
    setSection(resolved.section);
    if (resolved.academicTab) setAcademicTab(resolved.academicTab);
  }, [activeSubTab, resolved]);

  const selectSection = (next: StudySectionId) => {
    setSection(next);
    if (next === 'academic') {
      onSubTabChange?.('academic');
    } else if (next === 'progress') {
      onSubTabChange?.('gamification');
    } else {
      onSubTabChange?.(next);
    }
  };

  const navTabs: Array<{ id: StudySectionId; label: string; icon: ReactNode }> = [
    { id: 'academic', label: 'Académico', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'focus', label: 'Sesión y Diario', icon: <Timer className="w-4 h-4" /> },
    { id: 'study_rooms', label: 'Study Rooms', icon: <Presentation className="w-4 h-4" /> },
    { id: 'academy', label: 'Academy', icon: <GraduationCap className="w-4 h-4" /> },
    { id: 'progress', label: 'Progreso y 3D', icon: <Award className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-6">
      <nav
        aria-label="Secciones de Estudio"
        className="flex items-center gap-1.5 overflow-x-auto p-1.5 rounded-2xl glass-panel"
      >
        {navTabs.map((t) => {
          const active = section === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => selectSection(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'liquid-btn-primary text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-blue-50/75 dark:hover:bg-slate-800/75 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>

      <Suspense
        fallback={<LoadingState rows={4} variant="workspace" label="Cargando espacio de estudio..." />}
      >
        {section === 'academic' && <AcademicView initialTab={academicTab} embedded />}

        {section === 'focus' && <StudyView embedded />}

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
            <StudySanctuary3D />
            <GamificationView />
          </div>
        )}
      </Suspense>
    </div>
  );
}
