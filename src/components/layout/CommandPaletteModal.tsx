import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CheckSquare,
  Compass,
  FilePlus2,
  FileText,
  FolderOpen,
  Gamepad2,
  Globe2,
  GraduationCap,
  HeartHandshake,
  Home,
  LayoutGrid,
  Link2,
  Loader2,
  MessageSquare,
  Palette,
  Plus,
  Presentation,
  Search,
  Settings,
  Shield,
  Sparkles,
  Timer,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import {
  acquireBodyScrollLock,
  ensurePortalRoot,
  isTopMostModal,
  registerModalInStack,
  releaseBodyScrollLock,
  unregisterModalFromStack,
} from '../ui/GlobalModalSystem.tsx';
import type { AnyAppRoute } from '../../types/mystudent.ts';

type CommandGroup =
  | 'Acciones rápidas'
  | 'Portal Familiar'
  | 'Asignaturas'
  | 'Documentos'
  | 'Apuntes'
  | 'Tareas y exámenes'
  | 'Amigos y grupos'
  | 'Study Rooms'
  | 'Herramientas y ajustes'
  | 'Navegación';

interface CommandItem {
  id: string;
  group: CommandGroup;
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
  documents: Array<{ id: string; fileName: string; storageMode?: string; createdAt?: string }>;
  friends: Array<{
    friendshipId: string;
    user: { id: string; displayName: string; username?: string | null } | null;
  }>;
  groups: Array<{ id: string; name: string; description?: string; memberCount?: number }>;
}

const EMPTY_INDEX: SearchIndexData = {
  subjects: [],
  notes: [],
  tasks: [],
  exams: [],
  rooms: [],
  documents: [],
  friends: [],
  groups: [],
};

export function CommandPaletteModal({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (route: AnyAppRoute, subTab?: string) => void;
}) {
  const { profile } = useAuth();
  const role = profile?.role;
  const isFamily = role === 'PARENT' || role === 'LEGAL_GUARDIAN';
  const isAdminOrSuper = role === 'ADMIN' || role === 'SUPERADMIN';
  const isStaff = isAdminOrSuper || role === 'MODERATOR';

  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SearchIndexData>(EMPTY_INDEX);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    window.requestAnimationFrame(() => inputRef.current?.focus());

    if (isFamily) {
      setData(EMPTY_INDEX);
      setLoading(false);
      return;
    }

    let mounted = true;
    setLoading(true);
    Promise.allSettled([
      apiFetch<{ subjects?: SearchIndexData['subjects'] }>('/api/academic/subjects'),
      apiFetch<{ notes?: SearchIndexData['notes'] }>('/api/academic/notes'),
      apiFetch<{ tasks?: SearchIndexData['tasks'] }>('/api/academic/tasks'),
      apiFetch<{ exams?: SearchIndexData['exams'] }>('/api/academic/exams'),
      apiFetch<{ myRooms?: SearchIndexData['rooms']; publicRooms?: SearchIndexData['rooms'] }>(
        '/api/study-rooms'
      ),
      apiFetch<{ documents?: SearchIndexData['documents'] }>('/api/ai/documents'),
      apiFetch<{ friends?: SearchIndexData['friends'] }>('/api/social/friends'),
      apiFetch<{ groups?: SearchIndexData['groups'] }>('/api/social/groups'),
    ])
      .then((results) => {
        if (!mounted) return;
        const subjects =
          results[0].status === 'fulfilled' && Array.isArray(results[0].value.subjects)
            ? results[0].value.subjects
            : [];
        const notes =
          results[1].status === 'fulfilled' && Array.isArray(results[1].value.notes)
            ? results[1].value.notes
            : [];
        const tasks =
          results[2].status === 'fulfilled' && Array.isArray(results[2].value.tasks)
            ? results[2].value.tasks
            : [];
        const exams =
          results[3].status === 'fulfilled' && Array.isArray(results[3].value.exams)
            ? results[3].value.exams
            : [];
        const roomsRes = results[4].status === 'fulfilled' ? results[4].value : null;
        const combinedRooms = [
          ...(roomsRes?.myRooms || []),
          ...(roomsRes?.publicRooms || []),
        ];
        const uniqueRooms = Array.from(
          new Map(combinedRooms.map((r) => [r.id, r])).values()
        ).slice(0, 14);
        const documents =
          results[5].status === 'fulfilled' && Array.isArray(results[5].value.documents)
            ? results[5].value.documents
            : [];
        const friends =
          results[6].status === 'fulfilled' && Array.isArray(results[6].value.friends)
            ? results[6].value.friends
            : [];
        const groups =
          results[7].status === 'fulfilled' && Array.isArray(results[7].value.groups)
            ? results[7].value.groups
            : [];

        setData({
          subjects,
          notes,
          tasks,
          exams,
          rooms: uniqueRooms,
          documents,
          friends,
          groups,
        });
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [open, isFamily]);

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

  const emitAILaunch = (
    tool: 'chat' | 'summarize' | 'flashcards' | 'study_plan' | 'documents' = 'chat'
  ) => {
    try {
      sessionStorage.setItem(
        'mystudent_ai_launch',
        JSON.stringify({ tool, prompt: '' })
      );
    } catch {
      // ignore storage issues
    }
    window.dispatchEvent(
      new CustomEvent('mystudent:navigate', {
        detail: { route: 'ai', aiTool: tool },
      })
    );
    onClose();
  };

  const allItems = useMemo<CommandItem[]>(() => {
    if (isFamily) {
      const familyItems: CommandItem[] = [
        {
          id: 'fam-overview',
          group: 'Portal Familiar',
          title: 'Resumen familiar',
          subtitle: 'Vista general de calificaciones, eventos y actividad autorizada',
          icon: <Home className="w-4 h-4 text-blue-600" />,
          onSelect: () => {
            onNavigate('family', 'overview');
            onClose();
          },
        },
        {
          id: 'fam-children',
          group: 'Portal Familiar',
          title: 'Mis hijos vinculados',
          subtitle: 'Gestionar estudiantes vinculados y canjear códigos',
          icon: <Users className="w-4 h-4 text-blue-600" />,
          onSelect: () => {
            onNavigate('family', 'children');
            onClose();
          },
        },
        {
          id: 'fam-grades',
          group: 'Portal Familiar',
          title: 'Notas y calificaciones',
          subtitle: 'Consultar calificaciones publicadas por el estudiante',
          icon: <Award className="w-4 h-4 text-emerald-600" />,
          onSelect: () => {
            onNavigate('family', 'grades');
            onClose();
          },
        },
        {
          id: 'fam-subjects',
          group: 'Portal Familiar',
          title: 'Asignaturas y temario',
          subtitle: 'Explorar materias y avance compartido',
          icon: <BookOpen className="w-4 h-4 text-sky-600" />,
          onSelect: () => {
            onNavigate('family', 'subjects');
            onClose();
          },
        },
        {
          id: 'fam-progress',
          group: 'Portal Familiar',
          title: 'Progreso académico',
          subtitle: 'Evolución y métricas autorizadas de estudio',
          icon: <BarChart3 className="w-4 h-4 text-blue-600" />,
          onSelect: () => {
            onNavigate('family', 'progress');
            onClose();
          },
        },
        {
          id: 'fam-calendar',
          group: 'Portal Familiar',
          title: 'Calendario familiar',
          subtitle: 'Exámenes previstos y próximas publicaciones programadas',
          icon: <Calendar className="w-4 h-4 text-amber-600" />,
          onSelect: () => {
            onNavigate('family', 'calendar');
            onClose();
          },
        },
        {
          id: 'fam-notifications',
          group: 'Portal Familiar',
          title: 'Notificaciones',
          subtitle: 'Avisos de nuevas calificaciones y recordatorios',
          icon: <Sparkles className="w-4 h-4 text-blue-600" />,
          onSelect: () => {
            onNavigate('family', 'notifications');
            onClose();
          },
        },
        {
          id: 'fam-settings',
          group: 'Portal Familiar',
          title: 'Configuración de alertas',
          subtitle: 'Preferencias del Portal Familiar',
          icon: <Settings className="w-4 h-4 text-slate-500" />,
          onSelect: () => {
            onNavigate('family', 'settings');
            onClose();
          },
        },
        {
          id: 'fam-appearance',
          group: 'Herramientas y ajustes',
          title: 'Apariencia y temas',
          subtitle: '6 temas visuales, color de acento y experiencias estacionales',
          icon: <Palette className="w-4 h-4 text-[var(--ms-electric)]" />,
          onSelect: () => {
            onNavigate('profile', 'appearance');
            onClose();
          },
        },
        {
          id: 'fam-profile',
          group: 'Herramientas y ajustes',
          title: 'Cuenta y privacidad',
          subtitle: 'Datos de tu cuenta familiar',
          icon: <User className="w-4 h-4 text-slate-500" />,
          onSelect: () => {
            onNavigate('profile', 'account');
            onClose();
          },
        },
        {
          id: 'fam-support',
          group: 'Herramientas y ajustes',
          title: 'Ayuda y soporte',
          subtitle: 'Centro de ayuda para familias y tutores',
          icon: <HeartHandshake className="w-4 h-4 text-slate-500" />,
          onSelect: () => {
            onNavigate('profile', 'support');
            onClose();
          },
        },
      ];
      return familyItems;
    }

    const quick: CommandItem[] = [
      {
        id: 'qa-note',
        group: 'Acciones rápidas',
        title: 'Nuevo apunte',
        subtitle: 'Registrar tema o aprendizaje en Estudiar',
        icon: <FilePlus2 className="w-4 h-4 text-blue-600" />,
        onSelect: () => emitAcademicAction('notes', 'create'),
      },
      {
        id: 'qa-task',
        group: 'Acciones rápidas',
        title: 'Nueva tarea',
        subtitle: 'Crear entrega o deberes con fecha límite',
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
        id: 'qa-upload-doc',
        group: 'Acciones rápidas',
        title: 'Subir o resumir documento',
        subtitle: 'Adjuntar PDF, apuntes o archivos en MyStudent AI',
        icon: <Upload className="w-4 h-4 text-sky-600" />,
        onSelect: () => emitAILaunch('documents'),
      },
      {
        id: 'qa-room',
        group: 'Acciones rápidas',
        title: 'Iniciar sala de estudio',
        subtitle: 'Study Rooms con pizarra, cronómetro e IA grupal',
        icon: <Presentation className="w-4 h-4 text-sky-600" />,
        onSelect: () => {
          onNavigate('study', 'study_rooms');
          onClose();
        },
      },
      {
        id: 'qa-messages',
        group: 'Acciones rápidas',
        title: 'Abrir chat y mensajes',
        subtitle: 'Conversaciones con amigos y grupos',
        icon: <MessageSquare className="w-4 h-4 text-blue-600" />,
        onSelect: () => {
          onNavigate('community', 'messages');
          onClose();
        },
      },
      {
        id: 'qa-timer',
        group: 'Acciones rápidas',
        title: 'Temporizador y Diario de estudio',
        subtitle: 'Iniciar sesión Pomodoro con seguimiento real',
        icon: <Timer className="w-4 h-4 text-emerald-600" />,
        onSelect: () => {
          onNavigate('study', 'focus');
          onClose();
        },
      },
    ];

    const subjItems: CommandItem[] = data.subjects.slice(0, 16).map((s) => ({
      id: `subj-${s.id}`,
      group: 'Asignaturas',
      title: s.name,
      subtitle: s.teacher ? `Asignatura · ${s.teacher}` : 'Abrir espacio de asignatura',
      icon: <BookOpen className="w-4 h-4 text-blue-600" />,
      onSelect: () => emitAcademicAction('subjects', undefined, s.id),
    }));

    const docItems: CommandItem[] = data.documents.slice(0, 12).map((d) => ({
      id: `doc-${d.id}`,
      group: 'Documentos',
      title: d.fileName,
      subtitle: d.storageMode === 'PERSISTENT' ? 'Documento guardado en AI' : 'Documento en AI',
      icon: <FolderOpen className="w-4 h-4 text-sky-600" />,
      onSelect: () => emitAILaunch('documents'),
    }));

    const noteItems: CommandItem[] = data.notes.slice(0, 14).map((n) => ({
      id: `note-${n.id}`,
      group: 'Apuntes',
      title: n.title,
      subtitle: n.category || 'Apunte guardado',
      icon: <FileText className="w-4 h-4 text-emerald-600" />,
      onSelect: () => emitAcademicAction('notes'),
    }));

    const taskExamItems: CommandItem[] = [
      ...data.tasks.slice(0, 12).map((t) => ({
        id: `task-${t.id}`,
        group: 'Tareas y exámenes' as const,
        title: t.title,
        subtitle: `Tarea · ${t.status === 'COMPLETED' ? 'Completada' : 'Pendiente'}`,
        icon: <CheckSquare className="w-4 h-4 text-blue-600" />,
        onSelect: () => emitAcademicAction('tasks'),
      })),
      ...data.exams.slice(0, 10).map((ex) => ({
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

    const socialItems: CommandItem[] = [
      ...data.friends
        .filter((f) => Boolean(f.user))
        .slice(0, 10)
        .map((f) => ({
          id: `friend-${f.friendshipId}`,
          group: 'Amigos y grupos' as const,
          title: f.user!.displayName,
          subtitle: f.user!.username ? `Amigo · @${f.user!.username}` : 'Amigo en Social',
          icon: <User className="w-4 h-4 text-blue-600" />,
          onSelect: () => {
            onNavigate('community', 'network');
            onClose();
          },
        })),
      ...data.groups.slice(0, 10).map((g) => ({
        id: `group-${g.id}`,
        group: 'Amigos y grupos' as const,
        title: g.name,
        subtitle:
          g.memberCount !== undefined
            ? `Grupo · ${g.memberCount} miembros`
            : g.description || 'Grupo de estudio',
        icon: <Users className="w-4 h-4 text-emerald-600" />,
        onSelect: () => {
          onNavigate('community', 'network');
          onClose();
        },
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

    const nav: CommandItem[] = [
      {
        id: 'nav-dashboard',
        group: 'Navegación',
        title: 'Inicio',
        subtitle: 'Resumen inteligente y widgets personalizables',
        icon: <Home className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('dashboard');
          onClose();
        },
      },
      {
        id: 'nav-study',
        group: 'Navegación',
        title: 'Estudiar · Académico',
        subtitle: 'Asignaturas, tareas, exámenes, apuntes, notas y horario',
        icon: <BookOpen className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('study', 'academic');
          onClose();
        },
      },
      {
        id: 'nav-ai',
        group: 'Navegación',
        title: 'MyStudent AI',
        subtitle: 'Tutor, pizarra interactiva, resúmenes, flashcards y documentos',
        icon: <Sparkles className="w-4 h-4 text-blue-600" />,
        onSelect: () => emitAILaunch('chat'),
      },
      {
        id: 'nav-community',
        group: 'Navegación',
        title: 'Social y Comunidad',
        subtitle: 'Actividad, amigos, grupos, clases y mensajes',
        icon: <Users className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('community', 'social');
          onClose();
        },
      },
      {
        id: 'nav-more',
        group: 'Navegación',
        title: 'Más espacios y herramientas',
        subtitle: 'Agenda, música, juegos 3D, diccionario, familia y ajustes',
        icon: <LayoutGrid className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('more');
          onClose();
        },
      },
    ];

    const tools: CommandItem[] = [
      {
        id: 'tool-calendar',
        group: 'Herramientas y ajustes',
        title: 'Calendario y Recordatorios',
        subtitle: 'Agenda académica unificada de exámenes y entregas',
        icon: <Calendar className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('study', 'calendar');
          onClose();
        },
      },
      {
        id: 'tool-schedule',
        group: 'Herramientas y ajustes',
        title: 'Horario semanal',
        subtitle: 'Clases y franjas de estudio de la semana',
        icon: <Calendar className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('study', 'schedule');
          onClose();
        },
      },
      {
        id: 'tool-dictionary',
        group: 'Herramientas y ajustes',
        title: 'Diccionario y vocabulario',
        subtitle: 'Definiciones, ejemplos y guardado rápido de términos',
        icon: <Globe2 className="w-4 h-4 text-blue-600" />,
        onSelect: () => {
          onNavigate('study', 'dictionary');
          onClose();
        },
      },
      {
        id: 'tool-academy',
        group: 'Herramientas y ajustes',
        title: 'Academy',
        subtitle: 'Rutas guiadas y aprendizaje estructurado',
        icon: <Compass className="w-4 h-4 text-sky-600" />,
        onSelect: () => {
          onNavigate('study', 'academy');
          onClose();
        },
      },
      {
        id: 'tool-progress',
        group: 'Herramientas y ajustes',
        title: 'Progreso y Estudio 3D',
        subtitle: 'Logros, racha, niveles y santuario interactivo',
        icon: <Award className="w-4 h-4 text-amber-500" />,
        onSelect: () => {
          onNavigate('study', 'gamification');
          onClose();
        },
      },
      {
        id: 'tool-party',
        group: 'Herramientas y ajustes',
        title: 'MyStudent Party',
        subtitle: 'Centro social con minijuegos 2D multijugador',
        icon: <Sparkles className="w-4 h-4 text-amber-500" />,
        onSelect: () => {
          onNavigate('party');
          onClose();
        },
      },
      {
        id: 'tool-games-hide-and-seek',
        group: 'Herramientas y ajustes',
        title: 'Hide & Seek 3D',
        subtitle: 'Lobby multijugador en Three.js',
        icon: <Gamepad2 className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('games', 'hide-and-seek');
          onClose();
        },
      },
      {
        id: 'tool-family',
        group: 'Herramientas y ajustes',
        title: 'Familia y tutores (MyStudent Family)',
        subtitle: 'Invitaciones, permisos por categoría y publicaciones de notas',
        icon: <HeartHandshake className="w-4 h-4 text-blue-600" />,
        onSelect: () => {
          onNavigate('profile', 'family');
          onClose();
        },
      },
      {
        id: 'tool-connections',
        group: 'Herramientas y ajustes',
        title: 'Conexiones externas',
        subtitle: 'Google Workspace, Spotify, Canva y YouTube',
        icon: <Link2 className="w-4 h-4 text-blue-600" />,
        onSelect: () => {
          onNavigate('profile', 'connections');
          onClose();
        },
      },
      {
        id: 'tool-appearance',
        group: 'Herramientas y ajustes',
        title: 'Apariencia, temas y temporadas',
        subtitle: '6 estilos visuales, cristal Liquid Glass, densidad y eventos de Madrid',
        icon: <Palette className="w-4 h-4 text-[var(--ms-electric)]" />,
        onSelect: () => {
          onNavigate('profile', 'appearance');
          onClose();
        },
      },
      {
        id: 'tool-profile',
        group: 'Herramientas y ajustes',
        title: 'Perfil, privacidad y notificaciones',
        subtitle: 'Cuenta, avisos, ayuda, legal y postulaciones',
        icon: <User className="w-4 h-4 text-slate-500" />,
        onSelect: () => {
          onNavigate('profile', 'account');
          onClose();
        },
      },
      {
        id: 'tool-creator',
        group: 'Herramientas y ajustes',
        title: 'Creator Hub',
        subtitle: 'Programa de creadores, enlaces y eventos',
        icon: <Award className="w-4 h-4 text-blue-600" />,
        onSelect: () => {
          onNavigate('creator');
          onClose();
        },
      },
    ];

    if (isStaff) {
      tools.push({
        id: 'tool-admin',
        group: 'Herramientas y ajustes',
        title: role === 'MODERATOR' ? 'Moderación' : 'Administración',
        subtitle: 'Gestión de usuarios, roles, moderación y sistema',
        icon: <Shield className="w-4 h-4 text-slate-600" />,
        onSelect: () => {
          onNavigate('admin');
          onClose();
        },
      });
    }

    if (isAdminOrSuper) {
      tools.push({
        id: 'tool-analytics',
        group: 'Herramientas y ajustes',
        title: 'Analíticas',
        subtitle: 'Métricas globales de plataforma y uso',
        icon: <BarChart3 className="w-4 h-4 text-blue-600" />,
        onSelect: () => {
          onNavigate('admin', 'analytics');
          onClose();
        },
      });
    }

    return [
      ...quick,
      ...subjItems,
      ...docItems,
      ...taskExamItems,
      ...noteItems,
      ...socialItems,
      ...roomItems,
      ...nav,
      ...tools,
    ];
  }, [data, isFamily, isStaff, isAdminOrSuper, role, onClose, onNavigate]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return allItems.slice(0, 16);
    }
    return allItems
      .filter((item) => {
        const hay = `${item.title} ${item.subtitle || ''} ${item.group}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 24);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const modalId = useId();
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    registerModalInStack(modalId);
    acquireBodyScrollLock();

    const onKey = (e: KeyboardEvent) => {
      if (!isTopMostModal(modalId)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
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
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      unregisterModalFromStack(modalId);
      releaseBodyScrollLock();
      const prev = prevFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        window.requestAnimationFrame(() => prev.focus({ preventScroll: true }));
      }
    };
  }, [open, modalId, filtered, activeIndex, onClose]);

  if (!open) return null;
  const portalRoot = ensurePortalRoot('modal');
  if (!portalRoot) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9150] flex items-start justify-center bg-slate-950/48 backdrop-blur-md p-3 sm:p-6 pt-[8vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Buscador global y acciones rápidas"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-[var(--ms-radius-card)] ms-spotlight-glass overflow-hidden">
        <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5 border-b ms-hairline bg-[var(--ms-surface)]">
          <Search className="w-4 h-4 text-[var(--ms-electric)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isFamily
                ? 'Buscar secciones del Portal Familiar...'
                : 'Buscar asignaturas, documentos, apuntes, tareas, amigos, herramientas...'
            }
            className="flex-1 bg-transparent text-sm text-[var(--ms-text)] placeholder:text-[var(--ms-text-muted)]/60 focus:outline-none min-h-[36px]"
          />
          {loading && <Loader2 className="w-4 h-4 animate-spin text-[var(--ms-electric)] shrink-0" />}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador"
            className="rounded-xl p-1.5 min-h-[36px] min-w-[36px] flex items-center justify-center text-[var(--ms-text-muted)] hover:bg-[var(--ms-surface-inset)] hover:text-[var(--ms-text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[64vh] overflow-y-auto p-2 sm:p-3 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--ms-text-muted)]">
              No encontramos resultados para «{query}».
            </div>
          ) : (
            filtered.map((item, idx) => {
              const showGroupHeader = idx === 0 || filtered[idx - 1].group !== item.group;
              const isActive = idx === activeIndex;
              return (
                <React.Fragment key={item.id}>
                  {showGroupHeader && (
                    <p className="px-3 pt-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-[var(--ms-text-muted)]">
                      {item.group}
                    </p>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.onSelect}
                    className={`w-full flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 min-h-[44px] text-left transition-colors ${
                      isActive
                        ? 'bg-[rgba(var(--ms-accent-rgb),0.12)] text-[var(--ms-text)]'
                        : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.06)]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-xl ms-surface-inset flex items-center justify-center shrink-0">
                        {item.icon}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold truncate text-[var(--ms-text)]">
                          {item.title}
                        </p>
                        {item.subtitle && (
                          <p className="text-[11px] text-[var(--ms-text-muted)] truncate">
                            {item.subtitle}
                          </p>
                        )}
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--ms-text-muted)] shrink-0" />
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t ms-hairline bg-[var(--ms-surface-inset)] flex items-center justify-between text-[11px] text-[var(--ms-text-muted)]">
          <span>↑↓ navegar · Enter abrir · Esc cerrar</span>
          <span className="font-mono hidden sm:inline">Ctrl/Cmd + K</span>
        </div>
      </div>
    </div>,
    portalRoot
  );
}
