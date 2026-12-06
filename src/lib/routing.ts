import type { AnyAppRoute, AppRoute, UserRole } from '../types/mystudent.ts';

export interface NormalizedTarget {
  route: AppRoute;
  subTab?: string;
}

const STUDY_SUBTAB_PATHS: Record<string, string> = {
  tasks: '/estudio/tareas',
  exams: '/estudio/examenes',
  agenda: '/estudio/tareas',
  notes: '/estudio/apuntes',
  grades: '/estudio/calificaciones',
  subjects: '/estudio/asignaturas',
  overview: '/estudio/calificaciones',
  academic: '/estudio',
  focus: '/estudio/temporizador',
  study_rooms: '/estudio/study-rooms',
  academy: '/estudio/academy',
  gamification: '/estudio/progreso',
  sanctuary3d: '/estudio/santuario-3d',
};

const CALENDAR_SUBTAB_PATHS: Record<string, string> = {
  calendar: '/calendario',
  schedule: '/calendario/horario',
  reminders: '/calendario/recordatorios',
};

const COMMUNITY_SUBTAB_PATHS: Record<string, string> = {
  social: '/comunidad',
  network: '/comunidad/amigos',
  classes: '/comunidad/clases',
  messages: '/comunidad/mensajes',
};

const PROFILE_SUBTAB_PATHS: Record<string, string> = {
  account: '/perfil',
  profile: '/perfil',
  notifications: '/perfil/notificaciones',
  privacy: '/perfil/privacidad',
  legal: '/perfil/legal',
  support: '/perfil/soporte',
  recruitment: '/perfil/postulaciones',
};

export function normalizeRouteTarget(
  rawRoute: AnyAppRoute | string,
  rawSubTab?: string,
  role?: UserRole
): NormalizedTarget {
  const isAdminOrSuper = role === 'ADMIN' || role === 'SUPERADMIN';
  const isStaff = isAdminOrSuper || role === 'MODERATOR';

  switch (rawRoute) {
    case 'dashboard':
      return { route: 'dashboard' };
    case 'ai':
      return { route: 'ai' };
    case 'games':
    case 'hide_and_seek':
      return { route: 'games', subTab: 'hide-and-seek' };
    case 'calendar':
      return {
        route: 'calendar',
        subTab:
          rawSubTab === 'schedule' || rawSubTab === 'reminders' ? rawSubTab : 'calendar',
      };
    case 'schedule':
      return { route: 'calendar', subTab: 'schedule' };
    case 'reminders':
      return { route: 'calendar', subTab: 'reminders' };
    case 'study':
      if (rawSubTab === 'schedule' || rawSubTab === 'reminders') {
        return { route: 'calendar', subTab: rawSubTab };
      }
      if (rawSubTab === 'calendar') {
        return { route: 'calendar', subTab: 'calendar' };
      }
      return { route: 'study', subTab: rawSubTab || 'academic' };
    case 'academic':
      if (rawSubTab === 'calendar') return { route: 'calendar', subTab: 'calendar' };
      return { route: 'study', subTab: rawSubTab || 'tasks' };
    case 'study_rooms':
      return { route: 'study', subTab: 'study_rooms' };
    case 'gamification':
      return { route: 'study', subTab: 'gamification' };
    case 'sanctuary3d':
      return { route: 'study', subTab: 'sanctuary3d' };
    case 'academy':
      return { route: 'study', subTab: 'academy' };
    case 'community':
      return { route: 'community', subTab: rawSubTab || 'social' };
    case 'social':
      return { route: 'community', subTab: 'social' };
    case 'classes':
      return { route: 'community', subTab: 'classes' };
    case 'messages':
      return { route: 'community', subTab: 'messages' };
    case 'profile':
      return { route: 'profile', subTab: rawSubTab || 'account' };
    case 'legal':
      return { route: 'profile', subTab: 'legal' };
    case 'support':
      return { route: 'profile', subTab: 'support' };
    case 'recruitment':
      return { route: 'profile', subTab: 'recruitment' };
    case 'analytics':
      if (!isAdminOrSuper) return { route: 'dashboard' };
      return { route: 'admin', subTab: 'analytics' };
    case 'admin':
      if (!isStaff) return { route: 'dashboard' };
      return { route: 'admin', subTab: rawSubTab };
    default:
      return { route: 'dashboard' };
  }
}

export function buildPathForTarget(route: AppRoute, subTab?: string): string {
  switch (route) {
    case 'dashboard':
      return '/';
    case 'study':
      return (subTab && STUDY_SUBTAB_PATHS[subTab]) || '/estudio';
    case 'ai':
      return '/ai';
    case 'games':
      return '/games/hide-and-seek';
    case 'calendar':
      return (subTab && CALENDAR_SUBTAB_PATHS[subTab]) || '/calendario';
    case 'community':
      return (subTab && COMMUNITY_SUBTAB_PATHS[subTab]) || '/comunidad';
    case 'profile':
      return (subTab && PROFILE_SUBTAB_PATHS[subTab]) || '/perfil';
    case 'admin':
      return subTab === 'analytics' ? '/admin/analytics' : '/admin';
    default:
      return '/';
  }
}

export function parsePathnameToTarget(pathname: string, role?: UserRole): NormalizedTarget {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const parts = clean.split('/').filter(Boolean).map((s) => s.toLowerCase());
  const head = parts[0] || '';
  const tail = parts[1] || '';

  if (!head || head === 'inicio' || head === 'dashboard') {
    return { route: 'dashboard' };
  }
  if (head === 'ai') {
    return { route: 'ai' };
  }
  if (head === 'games' || head === 'game') {
    return { route: 'games', subTab: 'hide-and-seek' };
  }
  if (head === 'calendario' || head === 'calendar') {
    if (tail === 'horario' || tail === 'schedule') return { route: 'calendar', subTab: 'schedule' };
    if (tail === 'recordatorios' || tail === 'reminders') {
      return { route: 'calendar', subTab: 'reminders' };
    }
    return { route: 'calendar', subTab: 'calendar' };
  }
  if (head === 'schedule' || head === 'horario') {
    return { route: 'calendar', subTab: 'schedule' };
  }
  if (head === 'reminders' || head === 'recordatorios') {
    return { route: 'calendar', subTab: 'reminders' };
  }
  if (head === 'estudio') {
    if (tail === 'horario' || tail === 'schedule') return { route: 'calendar', subTab: 'schedule' };
    if (tail === 'recordatorios' || tail === 'reminders') {
      return { route: 'calendar', subTab: 'reminders' };
    }
    if (tail === 'calendario' || tail === 'calendar') {
      return { route: 'calendar', subTab: 'calendar' };
    }
    const map: Record<string, string> = {
      tareas: 'tasks',
      tasks: 'tasks',
      examenes: 'exams',
      exams: 'exams',
      agenda: 'agenda',
      apuntes: 'notes',
      notes: 'notes',
      calificaciones: 'grades',
      grades: 'grades',
      asignaturas: 'subjects',
      subjects: 'subjects',
      resumen: 'overview',
      temporizador: 'focus',
      focus: 'focus',
      'study-rooms': 'study_rooms',
      study_rooms: 'study_rooms',
      salas: 'study_rooms',
      academy: 'academy',
      progreso: 'gamification',
      gamification: 'gamification',
      'santuario-3d': 'sanctuary3d',
      sanctuary3d: 'sanctuary3d',
    };
    return { route: 'study', subTab: (tail && map[tail]) || 'academic' };
  }
  if (head === 'academic') {
    return normalizeRouteTarget('academic', tail || 'tasks', role);
  }
  if (head === 'study') {
    return normalizeRouteTarget('study', tail || 'focus', role);
  }
  if (head === 'study-rooms' || head === 'study_rooms') {
    return { route: 'study', subTab: 'study_rooms' };
  }
  if (head === 'academy' || head === 'academia') {
    return { route: 'study', subTab: 'academy' };
  }
  if (head === 'gamification' || head === 'progreso') {
    return { route: 'study', subTab: 'gamification' };
  }
  if (head === 'sanctuary3d') {
    return { route: 'study', subTab: 'sanctuary3d' };
  }
  if (head === 'comunidad') {
    const map: Record<string, string> = {
      social: 'social',
      amigos: 'network',
      grupos: 'network',
      network: 'network',
      clases: 'classes',
      classes: 'classes',
      mensajes: 'messages',
      messages: 'messages',
    };
    return { route: 'community', subTab: (tail && map[tail]) || 'social' };
  }
  if (head === 'social' || head === 'classes' || head === 'messages') {
    return normalizeRouteTarget(head, tail, role);
  }
  if (head === 'perfil' || head === 'profile') {
    const map: Record<string, string> = {
      cuenta: 'account',
      account: 'account',
      notificaciones: 'notifications',
      notifications: 'notifications',
      privacidad: 'privacy',
      privacy: 'privacy',
      legal: 'legal',
      soporte: 'support',
      support: 'support',
      postulaciones: 'recruitment',
      recruitment: 'recruitment',
    };
    return { route: 'profile', subTab: (tail && map[tail]) || 'account' };
  }
  if (head === 'legal' || head === 'support' || head === 'recruitment') {
    return normalizeRouteTarget(head, tail, role);
  }
  if (head === 'admin' || head === 'analytics') {
    return normalizeRouteTarget(head, tail === 'analytics' ? 'analytics' : undefined, role);
  }
  return { route: 'dashboard' };
}
