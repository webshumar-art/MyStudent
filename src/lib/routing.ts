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
  dictionary: '/estudio/diccionario',
  calendar: '/estudio/calendario',
  schedule: '/estudio/horario',
  reminders: '/estudio/recordatorios',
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
  appearance: '/perfil/apariencia',
  apariencia: '/perfil/apariencia',
  family: '/perfil/familia',
  familia: '/perfil/familia',
  connections: '/perfil/conexiones',
  conexiones: '/perfil/conexiones',
  notifications: '/perfil/notificaciones',
  privacy: '/perfil/privacidad',
  legal: '/perfil/legal',
  support: '/perfil/soporte',
  recruitment: '/perfil/postulaciones',
};

const FAMILY_SUBTAB_PATHS: Record<string, string> = {
  overview: '/family',
  children: '/family/hijos',
  grades: '/family/notas',
  subjects: '/family/asignaturas',
  progress: '/family/progreso',
  calendar: '/family/calendario',
  notifications: '/family/notificaciones',
  settings: '/family/configuracion',
};

function isFamilyAccount(role?: UserRole): boolean {
  return role === 'PARENT' || role === 'LEGAL_GUARDIAN';
}

export function normalizeRouteTarget(
  rawRoute: AnyAppRoute | string,
  rawSubTab?: string,
  role?: UserRole
): NormalizedTarget {
  const isAdminOrSuper = role === 'ADMIN' || role === 'SUPERADMIN';
  const isStaff = isAdminOrSuper || role === 'MODERATOR';
  const isFamily = isFamilyAccount(role);

  if (rawRoute === 'family') {
    const validSub =
      rawSubTab && Object.prototype.hasOwnProperty.call(FAMILY_SUBTAB_PATHS, rawSubTab)
        ? rawSubTab
        : 'overview';
    return { route: 'family', subTab: validSub };
  }

  // Family accounts (PARENT / LEGAL_GUARDIAN) live in MyStudent Family + Profile/Appearance/Legal/Support
  if (isFamily) {
    if (rawRoute === 'profile' || rawRoute === 'legal' || rawRoute === 'support') {
      const sub =
        rawRoute === 'legal'
          ? 'legal'
          : rawRoute === 'support'
          ? 'support'
          : rawSubTab === 'appearance' || rawSubTab === 'apariencia'
          ? 'appearance'
          : rawSubTab === 'family' || rawSubTab === 'familia'
          ? 'account'
          : rawSubTab || 'account';
      return { route: 'profile', subTab: sub };
    }
    if (rawRoute === 'calendar') {
      return { route: 'family', subTab: 'calendar' };
    }
    return { route: 'family', subTab: 'overview' };
  }

  switch (rawRoute) {
    case 'dashboard':
      return { route: 'dashboard' };
    case 'ai':
      return { route: 'ai' };
    case 'more':
      return { route: 'more' };
    case 'games':
    case 'hide_and_seek':
      return { route: 'games', subTab: 'hide-and-seek' };
    case 'party':
    case 'mystudent_party':
      return { route: 'party' };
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
    case 'creator':
      return { route: 'creator', subTab: rawSubTab };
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
    case 'quiz_arena':
    case 'quiz-arena':
      return { route: 'quiz_arena', subTab: rawSubTab };
    case 'seasons':
    case 'temporadas':
      return { route: 'seasons', subTab: rawSubTab };
    case 'missions':
    case 'misiones':
      return { route: 'missions', subTab: rawSubTab };
    case 'portfolio':
    case 'portafolio':
      return { route: 'portfolio', subTab: rawSubTab };
    case 'resource_exchange':
    case 'recursos':
      return { route: 'resource_exchange', subTab: rawSubTab };
    default:
      return { route: 'dashboard' };
  }
}

export function buildPathForTarget(route: AppRoute, subTab?: string): string {
  switch (route) {
    case 'dashboard':
      return '/';
    case 'family':
      return (subTab && FAMILY_SUBTAB_PATHS[subTab]) || '/family';
    case 'study':
      return (subTab && STUDY_SUBTAB_PATHS[subTab]) || '/estudio';
    case 'ai':
      return '/ai';
    case 'more':
      return '/mas';
    case 'games':
      return '/games/hide-and-seek';
    case 'party':
      return '/party';
    case 'quiz_arena':
      return '/quiz-arena';
    case 'seasons':
      return '/temporadas';
    case 'missions':
      return '/misiones';
    case 'portfolio':
      return '/portfolio';
    case 'resource_exchange':
      return '/recursos';
    case 'calendar':
      return (subTab && CALENDAR_SUBTAB_PATHS[subTab]) || '/calendario';
    case 'community':
      return (subTab && COMMUNITY_SUBTAB_PATHS[subTab]) || '/comunidad';
    case 'profile':
      return (subTab && PROFILE_SUBTAB_PATHS[subTab]) || '/perfil';
    case 'creator':
      return '/creator';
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

  if (head === 'family' || head === 'familia') {
    const map: Record<string, string> = {
      inicio: 'overview',
      overview: 'overview',
      hijos: 'children',
      estudiantes: 'children',
      children: 'children',
      notas: 'grades',
      calificaciones: 'grades',
      grades: 'grades',
      asignaturas: 'subjects',
      temas: 'subjects',
      subjects: 'subjects',
      progreso: 'progress',
      progress: 'progress',
      calendario: 'calendar',
      calendar: 'calendar',
      notificaciones: 'notifications',
      notifications: 'notifications',
      configuracion: 'settings',
      settings: 'settings',
    };
    return normalizeRouteTarget('family', (tail && map[tail]) || 'overview', role);
  }

  if (!head || head === 'inicio' || head === 'dashboard') {
    return normalizeRouteTarget('dashboard', undefined, role);
  }
  if (head === 'ai') {
    return normalizeRouteTarget('ai', undefined, role);
  }
  if (head === 'mas' || head === 'more') {
    return normalizeRouteTarget('more', undefined, role);
  }
  if (head === 'games' || head === 'game') {
    return normalizeRouteTarget('games', 'hide-and-seek', role);
  }
  if (head === 'party' || head === 'fiesta') {
    return normalizeRouteTarget('party', undefined, role);
  }
  if (head === 'quiz-arena' || head === 'quiz_arena' || head === 'arena') {
    return normalizeRouteTarget('quiz_arena', tail, role);
  }
  if (head === 'temporadas' || head === 'seasons') {
    return normalizeRouteTarget('seasons', tail, role);
  }
  if (head === 'misiones' || head === 'missions') {
    return normalizeRouteTarget('missions', tail, role);
  }
  if (head === 'portfolio' || head === 'portafolio') {
    return normalizeRouteTarget('portfolio', tail, role);
  }
  if (head === 'recursos' || head === 'resource-exchange' || head === 'recursos-educativos') {
    return normalizeRouteTarget('resource_exchange', tail, role);
  }
  if (head === 'calendario' || head === 'calendar') {
    if (tail === 'horario' || tail === 'schedule') return normalizeRouteTarget('calendar', 'schedule', role);
    if (tail === 'recordatorios' || tail === 'reminders') {
      return normalizeRouteTarget('calendar', 'reminders', role);
    }
    return normalizeRouteTarget('calendar', 'calendar', role);
  }
  if (head === 'schedule' || head === 'horario') {
    return normalizeRouteTarget('calendar', 'schedule', role);
  }
  if (head === 'reminders' || head === 'recordatorios') {
    return normalizeRouteTarget('calendar', 'reminders', role);
  }
  if (head === 'estudio') {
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
      diccionario: 'dictionary',
      dictionary: 'dictionary',
      calendario: 'calendar',
      calendar: 'calendar',
      horario: 'schedule',
      schedule: 'schedule',
      recordatorios: 'reminders',
      reminders: 'reminders',
      'study-rooms': 'study_rooms',
      study_rooms: 'study_rooms',
      salas: 'study_rooms',
      academy: 'academy',
      progreso: 'gamification',
      gamification: 'gamification',
      'santuario-3d': 'sanctuary3d',
      sanctuary3d: 'sanctuary3d',
    };
    return normalizeRouteTarget('study', (tail && map[tail]) || 'academic', role);
  }
  if (head === 'academic') {
    return normalizeRouteTarget('academic', tail || 'tasks', role);
  }
  if (head === 'study') {
    return normalizeRouteTarget('study', tail || 'focus', role);
  }
  if (head === 'study-rooms' || head === 'study_rooms') {
    return normalizeRouteTarget('study', 'study_rooms', role);
  }
  if (head === 'academy' || head === 'academia') {
    return normalizeRouteTarget('study', 'academy', role);
  }
  if (head === 'gamification' || head === 'progreso') {
    return normalizeRouteTarget('study', 'gamification', role);
  }
  if (head === 'sanctuary3d') {
    return normalizeRouteTarget('study', 'sanctuary3d', role);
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
    return normalizeRouteTarget('community', (tail && map[tail]) || 'social', role);
  }
  if (head === 'social' || head === 'classes' || head === 'messages') {
    return normalizeRouteTarget(head, tail, role);
  }
  if (head === 'perfil' || head === 'profile') {
    const map: Record<string, string> = {
      cuenta: 'account',
      account: 'account',
      apariencia: 'appearance',
      appearance: 'appearance',
      temas: 'appearance',
      familia: 'family',
      family: 'family',
      conexiones: 'connections',
      connections: 'connections',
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
    return normalizeRouteTarget('profile', (tail && map[tail]) || 'account', role);
  }
  if (head === 'creator' || head === 'creadores' || head === 'creator-hub') {
    return normalizeRouteTarget('creator', undefined, role);
  }
  if (head === 'legal' || head === 'support' || head === 'recruitment') {
    return normalizeRouteTarget(head, tail, role);
  }
  if (head === 'admin' || head === 'analytics') {
    return normalizeRouteTarget(head, tail === 'analytics' ? 'analytics' : undefined, role);
  }
  return normalizeRouteTarget('dashboard', undefined, role);
}
