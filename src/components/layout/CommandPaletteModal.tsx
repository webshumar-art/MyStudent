import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckSquare,
  FilePlus2,
  FileText,
  Gamepad2,
  GraduationCap,
  Home,
  Loader2,
  Plus,
  Presentation,
  Search,
  Sparkles,
  Timer,
  User,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { AnyAppRoute } from '../../types/mystudent.ts';

interface CommandItem {
  id: string;
  group: 'Acciones rápidas' | 'Navegación' | 'Asignaturas' | 'Apuntes' | 'Tareas y exámenes' | 'Study Rooms';
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

interface SearchIndexData {
  subjects: Array<{ id: string; name: string; teacher?: string }>;
  notes: Array<{ id: string; title: string; category?: string }>;
  tasks: Array<{ id: string; title: string; status?: string; dueDate?: string | null }>;
  exams: Array<{ id: string; title: string; examDate?: string }>;
  rooms: Array<{ id: string; name: string; subjectLabel?: string; topic?: string }>;
}

export function CommandPaletteModal({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (route: AnyAppRoute, subTab?: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SearchIndexData>({
    subjects: [],
    notes: [],
    tasks: [],
    exams: [],
    rooms: [],
  });
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    window.requestAnimationFrame(() => inputRef.current?.focus());

    let mounted = true;
    setLoading(true);
    Promise.allSettled([
      apiFetch<{ subjects: SearchIndexData['subjects'] }>('/api/academic/subjects'),
      apiFetch<{ notes: SearchIndexData['notes'] }>('/api/academic/notes'),
      apiFetch<{ tasks: SearchIndexData['tasks'] }>('/api/academic/tasks'),
      apiFetch<{ exams: SearchIndexData['exams'] }>('/api/academic/exams'),
      apiFetch<{ myRooms?: SearchIndexData['rooms']; publicRooms?: SearchIndexData['rooms'] }>('/api/study-rooms'),
    ])
      .then((results) => {
        if (!mounted) return;
        const subjects = results[0].status === 'fulfilled' ? results[0].value.subjects || [] : [];
        const notes = results[1].status === 'fulfilled' ? results[1].value.notes || [] : [];
        const tasks = results[2].status === 'fulfilled' ? results[2].value.tasks || [] : [];
        const exams = results[3].status === 'fulfilled' ? results[3].value.exams || [] : [];
        const roomsRes = results[4].status === 'fulfilled' ? results[4].value : null;
        const combinedRooms = [
          ...(roomsRes?.myRooms || []),
          ...(roomsRes?.publicRooms || []),
        ];
        const uniqueRooms = Array.from(
          new Map(combinedRooms.map((r) => [r.id, r])).values()
        ).slice(0, 12);

        setData({ subjects, notes, tasks, exams, rooms: uniqueRooms });
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [open]);

  const emitAcademicAction = (subTab: string, action?: 'create', subjectId?: string) => {
    try {
      sessionStorage.setItem(
        'mystudent_academic_launch',
        JSON.stringify({ subTab, action, subjectId, ts: Date.now() })
      );
    } catch {
      // ignore storage issues
    }
    window.dispatchEvent(
      new CustomEvent('mystudent:academic-launch', {
        detail: { subTab, action, subjectId },
      })
    );
    onNavigate('study', subTab);
    onClose();
  };

  const emitAILaunch = (tool: 'chat' | 'summarize' | 'flashcards' | 'study_plan' = 'chat') => {
    window.dispatchEvent(
      new CustomEvent('mystudent:navigate', {
        detail: { route: 'ai', aiTool: tool },
      })
    );
    onClose();
  };

  const allItems = useMemo<CommandItem[]>(() => {
    const quick: CommandItem[] = [
      {
        id: 'qa-note',
        group: 'Acciones rápidas',
        title: 'Nuevo apunte',
        subtitle: 'Registrar tema o aprendizaje en Estudio',
        icon: <FilePlus2 className="w-4 h-4 text-blue-600" />,
        onSelect: () => emitAcademicAction('notes', 'create'),
      },
      {
        id: 'qa-task',
        group: 'Acciones rápidas',
        title: 'Nueva tarea',
        subtitle: 'Crear deberes o entrega con fecha límite',
        icon: <CheckSquare className="w-4 h-4 text-emerald-600" />,
        onSelect: () => emitAcademicAction('tasks', 'create'),
      },
      {
        id: 'qa-exam',
        group: 'Acciones rápidas',
        title: 'Nuevo examen',
        subtitle: 'Añadir evaluación y temario a preparar',
        icon: <GraduationCap className="w-4 h-4 text-amber-600" />,
        onSelect: () => emitAcademicAction('exams', 'create'),
      },
      {
        id: 'qa-subject',
        group: 'Acciones rápidas',
        title: 'Nueva asignatura',
        subtitle: 'Configurar materia, profesorado y temario',
        icon: <Plus className="w-4 h-4 text-blue-600" />,
        onSelect: () => emitAcademicAction('subjects', 'create'),
      },
      {
        id: 'qa-ai',
        group: 'Acciones rápidas',
        title: 'Preguntar a MyStudent AI',
        subtitle: 'Tutor unificado, pizarra, resúmenes y tests',
        icon: <Sparkles className="w-4 h-4 text-blue-600" />,
        onSelect: () => emitAILaunch('chat'),
      },
      {
        id: 'qa-room',
        group: 'Acciones rápidas',
        title: 'Abrir Study Rooms',
        subtitle: 'Salas colaborativas con pizarra e IA grupal',
        icon: <Presentation className="w-4 h-4 text-sky-600" />,
        onSelect: () => {
          onNavigate('study', 'study_rooms');
          onClose();
        },
      },
      {
        id: 'qa-timer',
        group: 'Acciones rápidas',
        title: 'Temporizador y Diario de estudio',
        subtitle: 'Iniciar Pomodoro con seguimiento real',
        icon: <Timer className="w-4 h-4 text-emerald-600" />,
        onSelect: () => {
          onNavigate('study', 'focus');
          onClose();
        },
      },
    ];

    const nav: CommandItem[] = [
      {
        id: 'nav-dashboard',
        group: 'Navegación',
        title: 'Inicio',
        subtitle: 'Panel principal y resumen académico',
        icon: <Home className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('dashboard');
          onClose();
        },
      },
      {
        id: 'nav-games-hide-and-seek',
        group: 'Navegación',
        title: 'MyStudent Games · Hide & Seek',
        subtitle: 'Abrir el lobby multijugador',
        icon: <Gamepad2 className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('games', 'hide-and-seek');
          onClose();
        },
      },
      {
        id: 'nav-study',
        group: 'Navegación',
        title: 'Estudio · Académico',
        subtitle: 'Asignaturas, deberes, exámenes, apuntes y notas',
        icon: <BookOpen className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('study', 'academic');
          onClose();
        },
      },
      {
        id: 'nav-community',
        group: 'Navegación',
        title: 'Comunidad',
        subtitle: 'Actividad, amigos, grupos, clases y mensajes',
        icon: <Users className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('community', 'social');
          onClose();
        },
      },
      {
        id: 'nav-calendar',
        group: 'Navegación',
        title: 'Calendario, Horario y Recordatorios',
        subtitle: 'Agenda unificada de clases, exámenes y avisos',
        icon: <Calendar className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('calendar', 'calendar');
          onClose();
        },
      },
      {
        id: 'nav-schedule',
        group: 'Navegación',
        title: 'Horario semanal',
        subtitle: 'Clases y horas de estudio de la semana',
        icon: <Calendar className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('calendar', 'schedule');
          onClose();
        },
      },
      {
        id: 'nav-profile',
        group: 'Navegación',
        title: 'Perfil y privacidad',
        subtitle: 'Cuenta, notificaciones, privacidad y ayuda',
        icon: <User className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('profile', 'account');
          onClose();
        },
      },
    ];

    const subjItems: CommandItem[] = data.subjects.map((s) => ({
      id: `subj-${s.id}`,
      group: 'Asignaturas',
      title: s.name,
      subtitle: s.teacher ? `Espacio de asignatura · ${s.teacher}` : 'Abrir espacio de asignatura',
      icon: <BookOpen className="w-4 h-4 text-blue-600" />,
      onSelect: () => emitAcademicAction('subjects', undefined, s.id),
    }));

    const noteItems: CommandItem[] = data.notes.slice(0, 12).map((n) => ({
      id: `note-${n.id}`,
      group: 'Apuntes',
      title: n.title,
      subtitle: n.category || 'Apunte',
      icon: <FileText className="w-4 h-4 text-emerald-600" />,
      onSelect: () => emitAcademicAction('notes'),
    }));

    const taskExamItems: CommandItem[] = [
      ...data.tasks.slice(0, 10).map((t) => ({
        id: `task-${t.id}`,
        group: 'Tareas y exámenes' as const,
        title: t.title,
        subtitle: `Tarea · ${t.status === 'COMPLETED' ? 'Completada' : 'Pendiente'}`,
        icon: <CheckSquare className="w-4 h-4 text-blue-600" />,
        onSelect: () => emitAcademicAction('tasks'),
      })),
      ...data.exams.slice(0, 8).map((ex) => ({
        id: `exam-${ex.id}`,
        group: 'Tareas y exámenes' as const,
        title: ex.title,
        subtitle: ex.examDate
          ? `Examen · ${new Date(ex.examDate).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })}`
          : 'Examen',
        icon: <GraduationCap className="w-4 h-4 text-amber-600" />,
        onSelect: () => emitAcademicAction('exams'),
      })),
    ];

    const roomItems: CommandItem[] = data.rooms.map((r) => ({
      id: `room-${r.id}`,
      group: 'Study Rooms',
      title: r.name,
      subtitle: [r.subjectLabel, r.topic].filter(Boolean).join(' · ') || 'Sala colaborativa',
      icon: <Presentation className="w-4 h-4 text-sky-600" />,
      onSelect: () => {
        onNavigate('study', 'study_rooms');
        onClose();
      },
    }));

    return [...quick, ...subjItems, ...taskExamItems, ...noteItems, ...roomItems, ...nav];
  }, [data, onClose, onNavigate]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return allItems.slice(0, 14);
    }
    return allItems
      .filter((item) => {
        const hay = `${item.title} ${item.subtitle || ''} ${item.group}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 18);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center bg-slate-950/45 backdrop-blur-md p-3 sm:p-6 pt-[8vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Buscador global y acciones rápidas"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-3xl glass-floating overflow-hidden shadow-2xl">
        <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b border-blue-100/80 dark:border-white/10 bg-white/80 dark:bg-slate-950/70">
          <Search className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar asignaturas, apuntes, tareas, salas o crear rápido..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none min-h-[36px]"
          />
          {loading && <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador"
            className="rounded-xl p-1.5 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[64vh] overflow-y-auto p-2 sm:p-3 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No encontramos resultados para «{query}».
            </div>
          ) : (
            filtered.map((item, idx) => {
              const showGroupHeader = idx === 0 || filtered[idx - 1].group !== item.group;
              const isActive = idx === activeIndex;
              return (
                <React.Fragment key={item.id}>
                  {showGroupHeader && (
                    <p className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {item.group}
                    </p>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.onSelect}
                    className={`w-full flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 min-h-[44px] text-left transition-colors ${
                      isActive
                        ? 'bg-blue-50/90 dark:bg-blue-950/45 text-slate-900 dark:text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-xl bg-white/90 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 flex items-center justify-center shrink-0">
                        {item.icon}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold truncate">{item.title}</p>
                        {item.subtitle && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {item.subtitle}
                          </p>
                        )}
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-blue-100/70 dark:border-white/10 bg-white/60 dark:bg-slate-950/60 flex items-center justify-between text-[11px] text-slate-400">
          <span>↑↓ navegar · Enter abrir · Esc cerrar</span>
          <span className="font-mono hidden sm:inline">Ctrl/Cmd + K</span>
        </div>
      </div>
    </div>
  );
}
