export type DashboardTemplateId =
  | 'default'
  | 'study'
  | 'productivity'
  | 'minimalist'
  | 'social'
  | 'custom';

export type WidgetSize = 'sm' | 'md' | 'lg' | 'full';

export type WidgetCategory =
  | 'academic'
  | 'ai'
  | 'social'
  | 'gamification'
  | 'entertainment'
  | 'system';

export type DashboardWidgetId =
  | 'ai_launcher'
  | 'ai_conversations'
  | 'academic_kpis'
  | 'calendar_agenda'
  | 'upcoming_exams'
  | 'pending_tasks'
  | 'recent_notes'
  | 'academic_progress'
  | 'subjects_overview'
  | 'social_friends'
  | 'social_activity'
  | 'social_messages'
  | 'social_groups'
  | 'gamification_progress'
  | 'gamification_missions'
  | 'gamification_achievements'
  | 'gamification_leaderboard'
  | 'entertainment_games'
  | 'entertainment_music'
  | 'system_notifications'
  | 'system_shortcuts'
  | 'system_activity';

export interface DashboardWidgetInstance {
  instanceId: string;
  widgetId: DashboardWidgetId;
  size: WidgetSize;
  visible: boolean;
}

export interface DashboardPreferencesPayload {
  templateId: DashboardTemplateId;
  columnsDesktop: 2 | 3 | 4;
  widgets: DashboardWidgetInstance[];
}

export interface WidgetDefinition {
  id: DashboardWidgetId;
  category: WidgetCategory;
  title: string;
  description: string;
  defaultSize: WidgetSize;
  supportedSizes: WidgetSize[];
}

export interface DashboardTemplateDefinition {
  id: DashboardTemplateId;
  name: string;
  description: string;
  columnsDesktop: 2 | 3 | 4;
  widgets: Array<{ widgetId: DashboardWidgetId; size: WidgetSize }>;
}

export const WIDGET_CATEGORY_LABELS: Record<WidgetCategory, string> = {
  academic: 'Académicos',
  ai: 'MyStudent AI',
  social: 'Sociales',
  gamification: 'Gamificación',
  entertainment: 'Entretenimiento',
  system: 'Sistema',
};

export const WIDGET_CATALOG: WidgetDefinition[] = [
  // Académicos
  {
    id: 'academic_kpis',
    category: 'academic',
    title: 'Resumen académico',
    description: 'Indicadores clave de tareas, exámenes, media y horas de estudio.',
    defaultSize: 'full',
    supportedSizes: ['md', 'lg', 'full'],
  },
  {
    id: 'calendar_agenda',
    category: 'academic',
    title: 'Calendario y horario de hoy',
    description: 'Clases del día y próximos eventos en tu agenda.',
    defaultSize: 'lg',
    supportedSizes: ['md', 'lg', 'full'],
  },
  {
    id: 'upcoming_exams',
    category: 'academic',
    title: 'Próximos exámenes',
    description: 'Evaluaciones cercanas con fecha y estado de preparación.',
    defaultSize: 'md',
    supportedSizes: ['sm', 'md', 'lg'],
  },
  {
    id: 'pending_tasks',
    category: 'academic',
    title: 'Tareas pendientes',
    description: 'Lista prioritaria de deberes y entregas próximas.',
    defaultSize: 'lg',
    supportedSizes: ['sm', 'md', 'lg', 'full'],
  },
  {
    id: 'recent_notes',
    category: 'academic',
    title: 'Notas y apuntes recientes',
    description: 'Acceso rápido a tus últimos apuntes por asignatura.',
    defaultSize: 'md',
    supportedSizes: ['sm', 'md', 'lg'],
  },
  {
    id: 'academic_progress',
    category: 'academic',
    title: 'Progreso y calificaciones',
    description: 'Nota media global, tasa de tareas y tiempo de enfoque semanal.',
    defaultSize: 'sm',
    supportedSizes: ['sm', 'md'],
  },
  {
    id: 'subjects_overview',
    category: 'academic',
    title: 'Asignaturas',
    description: 'Acceso directo a tus materias activas y profesorado.',
    defaultSize: 'md',
    supportedSizes: ['sm', 'md', 'lg'],
  },

  // IA
  {
    id: 'ai_launcher',
    category: 'ai',
    title: 'Acceso MyStudent AI',
    description: 'Lanzador directo de tutoría, resúmenes, flashcards y planificación.',
    defaultSize: 'full',
    supportedSizes: ['md', 'lg', 'full'],
  },
  {
    id: 'ai_conversations',
    category: 'ai',
    title: 'Conversaciones IA recientes',
    description: 'Retoma tus últimos chats y dudas con MyStudent AI.',
    defaultSize: 'md',
    supportedSizes: ['sm', 'md', 'lg'],
  },

  // Sociales
  {
    id: 'social_friends',
    category: 'social',
    title: 'Amigos y red de estudio',
    description: 'Estado de tu red de amigos y accesos directos a comunidad.',
    defaultSize: 'sm',
    supportedSizes: ['sm', 'md'],
  },
  {
    id: 'social_activity',
    category: 'social',
    title: 'Study Rooms activas',
    description: 'Salas colaborativas disponibles para estudiar en directo.',
    defaultSize: 'md',
    supportedSizes: ['sm', 'md', 'lg'],
  },
  {
    id: 'social_messages',
    category: 'social',
    title: 'Mensajes recientes',
    description: 'Resumen de conversaciones y chats de estudio.',
    defaultSize: 'sm',
    supportedSizes: ['sm', 'md'],
  },
  {
    id: 'social_groups',
    category: 'social',
    title: 'Grupos y clases',
    description: 'Resumen de tus clases y grupos académicos activos.',
    defaultSize: 'sm',
    supportedSizes: ['sm', 'md'],
  },

  // Gamificación
  {
    id: 'gamification_progress',
    category: 'gamification',
    title: 'XP, Nivel y StudyCoins',
    description: 'Rango actual, progreso de nivel, racha y saldo de monedas.',
    defaultSize: 'sm',
    supportedSizes: ['sm', 'md'],
  },
  {
    id: 'gamification_missions',
    category: 'gamification',
    title: 'Misiones activas',
    description: 'Progreso diario y semanal de objetivos con recompensa.',
    defaultSize: 'md',
    supportedSizes: ['sm', 'md', 'lg'],
  },
  {
    id: 'gamification_achievements',
    category: 'gamification',
    title: 'Logros desbloqueados',
    description: 'Últimas insignias conseguidas y avance total.',
    defaultSize: 'sm',
    supportedSizes: ['sm', 'md'],
  },
  {
    id: 'gamification_leaderboard',
    category: 'gamification',
    title: 'Clasificación',
    description: 'Top de estudiantes por XP acumulado en MyStudent.',
    defaultSize: 'md',
    supportedSizes: ['sm', 'md', 'lg'],
  },

  // Entretenimiento
  {
    id: 'entertainment_games',
    category: 'entertainment',
    title: 'Juegos 3D y Party',
    description: 'Salas públicas de Hide & Seek, Prop Hunt y MyStudent Party.',
    defaultSize: 'md',
    supportedSizes: ['sm', 'md', 'lg'],
  },
  {
    id: 'entertainment_music',
    category: 'entertainment',
    title: 'Música de estudio',
    description: 'Control rápido de audio ambiente y modos de concentración.',
    defaultSize: 'sm',
    supportedSizes: ['sm', 'md'],
  },

  // Sistema
  {
    id: 'system_notifications',
    category: 'system',
    title: 'Notificaciones',
    description: 'Últimos avisos académicos, sociales y de salas.',
    defaultSize: 'sm',
    supportedSizes: ['sm', 'md'],
  },
  {
    id: 'system_shortcuts',
    category: 'system',
    title: 'Accesos rápidos',
    description: 'Atajos para crear apuntes, tareas, exámenes, salas y Creator Hub.',
    defaultSize: 'full',
    supportedSizes: ['md', 'lg', 'full'],
  },
  {
    id: 'system_activity',
    category: 'system',
    title: 'Actividad reciente',
    description: 'Historial en tiempo real de XP ganado por tu actividad.',
    defaultSize: 'md',
    supportedSizes: ['sm', 'md', 'lg'],
  },
];

export const WIDGET_MAP = new Map<DashboardWidgetId, WidgetDefinition>(
  WIDGET_CATALOG.map((item) => [item.id, item])
);

export const DASHBOARD_TEMPLATES: DashboardTemplateDefinition[] = [
  {
    id: 'default',
    name: 'Predeterminada',
    description: 'Equilibrio completo entre estudio, MyStudent AI, comunidad y misiones.',
    columnsDesktop: 3,
    widgets: [
      { widgetId: 'ai_launcher', size: 'full' },
      { widgetId: 'system_shortcuts', size: 'full' },
      { widgetId: 'academic_kpis', size: 'full' },
      { widgetId: 'calendar_agenda', size: 'lg' },
      { widgetId: 'entertainment_music', size: 'sm' },
      { widgetId: 'pending_tasks', size: 'lg' },
      { widgetId: 'gamification_missions', size: 'sm' },
      { widgetId: 'social_activity', size: 'md' },
      { widgetId: 'system_activity', size: 'md' },
      { widgetId: 'entertainment_games', size: 'md' },
    ],
  },
  {
    id: 'study',
    name: 'Estudio',
    description: 'Centrada en apuntes, exámenes, asignaturas, Study Rooms y música de enfoque.',
    columnsDesktop: 3,
    widgets: [
      { widgetId: 'academic_kpis', size: 'full' },
      { widgetId: 'upcoming_exams', size: 'md' },
      { widgetId: 'recent_notes', size: 'md' },
      { widgetId: 'entertainment_music', size: 'sm' },
      { widgetId: 'subjects_overview', size: 'lg' },
      { widgetId: 'ai_conversations', size: 'sm' },
      { widgetId: 'calendar_agenda', size: 'lg' },
      { widgetId: 'academic_progress', size: 'sm' },
    ],
  },
  {
    id: 'productivity',
    name: 'Productividad',
    description: 'Agenda diaria, tareas urgentes, IA directa y seguimiento de metas.',
    columnsDesktop: 3,
    widgets: [
      { widgetId: 'system_shortcuts', size: 'full' },
      { widgetId: 'pending_tasks', size: 'lg' },
      { widgetId: 'gamification_progress', size: 'sm' },
      { widgetId: 'calendar_agenda', size: 'lg' },
      { widgetId: 'system_notifications', size: 'sm' },
      { widgetId: 'ai_launcher', size: 'lg' },
      { widgetId: 'gamification_missions', size: 'sm' },
    ],
  },
  {
    id: 'minimalist',
    name: 'Minimalista',
    description: 'Vista limpia con solo lo esencial para estudiar sin distracciones.',
    columnsDesktop: 2,
    widgets: [
      { widgetId: 'ai_launcher', size: 'full' },
      { widgetId: 'pending_tasks', size: 'md' },
      { widgetId: 'upcoming_exams', size: 'md' },
      { widgetId: 'entertainment_music', size: 'md' },
      { widgetId: 'academic_progress', size: 'md' },
    ],
  },
  {
    id: 'social',
    name: 'Social',
    description: 'Study Rooms, amigos, mensajes, juegos 3D y clasificación comunitaria.',
    columnsDesktop: 3,
    widgets: [
      { widgetId: 'social_activity', size: 'lg' },
      { widgetId: 'social_friends', size: 'sm' },
      { widgetId: 'entertainment_games', size: 'lg' },
      { widgetId: 'social_messages', size: 'sm' },
      { widgetId: 'social_groups', size: 'sm' },
      { widgetId: 'gamification_leaderboard', size: 'lg' },
      { widgetId: 'gamification_achievements', size: 'sm' },
    ],
  },
  {
    id: 'custom',
    name: 'Personalizada',
    description: 'Tu diseño propio guardado en la nube con total libertad de bloques.',
    columnsDesktop: 3,
    widgets: [
      { widgetId: 'ai_launcher', size: 'full' },
      { widgetId: 'academic_kpis', size: 'full' },
      { widgetId: 'pending_tasks', size: 'md' },
      { widgetId: 'recent_notes', size: 'md' },
      { widgetId: 'gamification_progress', size: 'md' },
    ],
  },
];

export const TEMPLATE_MAP = new Map<DashboardTemplateId, DashboardTemplateDefinition>(
  DASHBOARD_TEMPLATES.map((item) => [item.id, item])
);

export function buildTemplateWidgets(templateId: DashboardTemplateId): DashboardWidgetInstance[] {
  const tpl = TEMPLATE_MAP.get(templateId) || DASHBOARD_TEMPLATES[0];
  return tpl.widgets.map((item, idx) => ({
    instanceId: `${item.widgetId}-${idx + 1}`,
    widgetId: item.widgetId,
    size: item.size,
    visible: true,
  }));
}

export function getDefaultPreferences(
  templateId: DashboardTemplateId = 'default'
): DashboardPreferencesPayload {
  const tpl = TEMPLATE_MAP.get(templateId) || DASHBOARD_TEMPLATES[0];
  return {
    templateId: tpl.id,
    columnsDesktop: tpl.columnsDesktop,
    widgets: buildTemplateWidgets(tpl.id),
  };
}

const VALID_SIZES = new Set<WidgetSize>(['sm', 'md', 'lg', 'full']);
const VALID_TEMPLATES = new Set<DashboardTemplateId>([
  'default',
  'study',
  'productivity',
  'minimalist',
  'social',
  'custom',
]);

export function sanitizeDashboardPreferences(raw: unknown): DashboardPreferencesPayload {
  const fallback = getDefaultPreferences('default');
  if (!raw || typeof raw !== 'object') return fallback;

  const obj = raw as Record<string, unknown>;
  const rawTemplate = String(obj.templateId || 'default') as DashboardTemplateId;
  const templateId = VALID_TEMPLATES.has(rawTemplate) ? rawTemplate : 'custom';

  const rawCols = Number(obj.columnsDesktop);
  const columnsDesktop: 2 | 3 | 4 = rawCols === 2 || rawCols === 3 || rawCols === 4 ? rawCols : 3;

  const rawWidgets = Array.isArray(obj.widgets) ? obj.widgets : [];
  const seenInstances = new Set<string>();
  const sanitizedWidgets: DashboardWidgetInstance[] = [];

  for (let i = 0; i < rawWidgets.length && sanitizedWidgets.length < 24; i++) {
    const entry = rawWidgets[i];
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const widgetId = String(item.widgetId || '') as DashboardWidgetId;
    const def = WIDGET_MAP.get(widgetId);
    if (!def) continue;

    let size = String(item.size || def.defaultSize) as WidgetSize;
    if (!VALID_SIZES.has(size) || !def.supportedSizes.includes(size)) {
      size = def.defaultSize;
    }

    const baseInstanceId =
      typeof item.instanceId === 'string' && item.instanceId.trim().length > 0
        ? item.instanceId.trim().slice(0, 64)
        : `${widgetId}-${i + 1}`;

    let instanceId = baseInstanceId;
    let suffix = 1;
    while (seenInstances.has(instanceId)) {
      suffix += 1;
      instanceId = `${widgetId}-${suffix}`;
    }
    seenInstances.add(instanceId);

    sanitizedWidgets.push({
      instanceId,
      widgetId,
      size,
      visible: item.visible !== false,
    });
  }

  return {
    templateId,
    columnsDesktop,
    widgets: sanitizedWidgets.length > 0 ? sanitizedWidgets : buildTemplateWidgets(templateId),
  };
}
