import type { AppearancePreferences, SeasonId } from '../types/appearance.ts';

export interface MadridDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  isoDate: string; // YYYY-MM-DD
}

export interface SeasonalWindowRule {
  id: SeasonId;
  priority: number; // Higher wins on overlap
  /** Inclusive month-day ranges [startMonth, startDay, endMonth, endDay] */
  ranges: Array<[number, number, number, number]>;
}

export interface SeasonalExperienceDefinition {
  id: SeasonId;
  name: string;
  shortLabel: string;
  badgeText: string;
  description: string;
  accentTint: string;
  secondaryTint: string;
  ambientMotif: 'snow' | 'stars' | 'confetti' | 'hearts' | 'focus' | 'leaves' | 'pumpkins' | 'petals' | 'sun' | 'graduation';
}

export const SEASONAL_EXPERIENCES: Record<SeasonId, SeasonalExperienceDefinition> = {
  christmas: {
    id: 'christmas',
    name: 'Navidad MyStudent',
    shortLabel: 'Navidad',
    badgeText: 'Edición Navidad',
    description: 'Brillo invernal sutil, destellos cálidos y calma de diciembre.',
    accentTint: '#0EA5E9',
    secondaryTint: '#E11D48',
    ambientMotif: 'snow',
  },
  'new-year': {
    id: 'new-year',
    name: 'Año Nuevo',
    shortLabel: 'Año Nuevo',
    badgeText: 'Año Nuevo',
    description: 'Destellos dorados de celebración para arrancar nuevos objetivos.',
    accentTint: '#D97706',
    secondaryTint: '#2563EB',
    ambientMotif: 'confetti',
  },
  reyes: {
    id: 'reyes',
    name: 'Noche de Reyes',
    shortLabel: 'Reyes',
    badgeText: 'Especial Reyes',
    description: 'Estrellas de oriente en tonos azul real y oro suave.',
    accentTint: '#4F46E5',
    secondaryTint: '#F59E0B',
    ambientMotif: 'stars',
  },
  valentine: {
    id: 'valentine',
    name: 'San Valentín',
    shortLabel: 'San Valentín',
    badgeText: 'San Valentín',
    description: 'Matices rosados amables para compartir estudio y amistad.',
    accentTint: '#DB2777',
    secondaryTint: '#FB7185',
    ambientMotif: 'hearts',
  },
  'exam-week': {
    id: 'exam-week',
    name: 'Semana de Exámenes',
    shortLabel: 'Exámenes',
    badgeText: 'Modo Exámenes',
    description: 'Atmósfera de máxima concentración y claridad tipográfica.',
    accentTint: '#0284C7',
    secondaryTint: '#6366F1',
    ambientMotif: 'focus',
  },
  'back-to-school': {
    id: 'back-to-school',
    name: 'Vuelta al Cole',
    shortLabel: 'Vuelta al cole',
    badgeText: 'Nuevo Curso',
    description: 'Energía fresca de septiembre para estrenar horario y asignaturas.',
    accentTint: '#2563EB',
    secondaryTint: '#10B981',
    ambientMotif: 'focus',
  },
  halloween: {
    id: 'halloween',
    name: 'Halloween',
    shortLabel: 'Halloween',
    badgeText: 'Halloween',
    description: 'Acentos ámbar y violeta nocturno sin recargar la lectura.',
    accentTint: '#EA580C',
    secondaryTint: '#7C3AED',
    ambientMotif: 'pumpkins',
  },
  'end-of-term': {
    id: 'end-of-term',
    name: 'Fin de Curso',
    shortLabel: 'Fin de curso',
    badgeText: 'Recta Final',
    description: 'Luminosidad celebrando el cierre de evaluaciones.',
    accentTint: '#059669',
    secondaryTint: '#F59E0B',
    ambientMotif: 'graduation',
  },
  spring: {
    id: 'spring',
    name: 'Primavera',
    shortLabel: 'Primavera',
    badgeText: 'Primavera',
    description: 'Frescura floral ligera en tonos menta y celeste.',
    accentTint: '#10B981',
    secondaryTint: '#EC4899',
    ambientMotif: 'petals',
  },
  summer: {
    id: 'summer',
    name: 'Verano',
    shortLabel: 'Verano',
    badgeText: 'Verano',
    description: 'Brisa azul turquesa y luminosidad serena estival.',
    accentTint: '#0EA5E9',
    secondaryTint: '#F59E0B',
    ambientMotif: 'sun',
  },
  autumn: {
    id: 'autumn',
    name: 'Otoño',
    shortLabel: 'Otoño',
    badgeText: 'Otoño',
    description: 'Tonos terracota y ocre suaves ideales para sesiones largas.',
    accentTint: '#D97706',
    secondaryTint: '#B45309',
    ambientMotif: 'leaves',
  },
};

export const DEFAULT_SEASONAL_WINDOWS: SeasonalWindowRule[] = [
  { id: 'new-year', priority: 100, ranges: [[12, 31, 1, 2]] },
  { id: 'reyes', priority: 95, ranges: [[1, 3, 1, 7]] },
  { id: 'christmas', priority: 90, ranges: [[12, 8, 12, 30]] },
  { id: 'valentine', priority: 85, ranges: [[2, 10, 2, 16]] },
  { id: 'halloween', priority: 85, ranges: [[10, 23, 11, 2]] },
  { id: 'back-to-school', priority: 80, ranges: [[9, 1, 9, 20]] },
  { id: 'end-of-term', priority: 78, ranges: [[6, 10, 6, 24]] },
  {
    id: 'exam-week',
    priority: 72,
    ranges: [
      [11, 25, 12, 5],
      [3, 10, 3, 20],
      [5, 20, 6, 5],
    ],
  },
  { id: 'spring', priority: 20, ranges: [[3, 21, 6, 20]] },
  { id: 'summer', priority: 20, ranges: [[6, 21, 9, 22]] },
  { id: 'autumn', priority: 20, ranges: [[9, 23, 12, 20]] },
];

export function getMadridDateParts(date: Date = new Date()): MadridDateParts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = Number(parts.find((p) => p.type === 'year')?.value || date.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value || date.getUTCMonth() + 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value || date.getUTCDate());

  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return {
    year,
    month,
    day,
    isoDate: `${year}-${mm}-${dd}`,
  };
}

function monthDayKey(month: number, day: number): number {
  return month * 100 + day;
}

export function isMonthDayInRange(
  month: number,
  day: number,
  range: [number, number, number, number]
): boolean {
  const current = monthDayKey(month, day);
  const [sm, sd, em, ed] = range;
  const start = monthDayKey(sm, sd);
  const end = monthDayKey(em, ed);
  if (start <= end) {
    return current >= start && current <= end;
  }
  // Year wrap (e.g., Dec 31 .. Jan 2)
  return current >= start || current <= end;
}

export function detectMadridSeasonalId(
  date: Date = new Date(),
  windows: SeasonalWindowRule[] = DEFAULT_SEASONAL_WINDOWS
): SeasonId | null {
  const { month, day } = getMadridDateParts(date);
  const matches = windows
    .filter((rule) => rule.ranges.some((range) => isMonthDayInRange(month, day, range)))
    .sort((a, b) => b.priority - a.priority);

  if (matches.length > 0) {
    return matches[0].id;
  }

  // Winter fallback outside Christmas/Reyes (Jan 8 .. Mar 20)
  return 'christmas';
}

export interface ActiveSeasonalState {
  active: boolean;
  seasonId: SeasonId | null;
  definition: SeasonalExperienceDefinition | null;
  source: 'auto' | 'manual' | 'off';
  madridIsoDate: string;
}

export function resolveActiveSeasonalExperience(
  prefs: Pick<
    AppearancePreferences,
    'seasonalMode' | 'seasonalOverride' | 'seasonalComplementManualTheme' | 'themeId'
  >,
  date: Date = new Date(),
  windows: SeasonalWindowRule[] = DEFAULT_SEASONAL_WINDOWS
): ActiveSeasonalState {
  const { isoDate } = getMadridDateParts(date);

  if (prefs.seasonalMode === 'off') {
    return {
      active: false,
      seasonId: null,
      definition: null,
      source: 'off',
      madridIsoDate: isoDate,
    };
  }

  if (prefs.seasonalMode === 'manual' && prefs.seasonalOverride) {
    const def = SEASONAL_EXPERIENCES[prefs.seasonalOverride];
    return {
      active: Boolean(def),
      seasonId: def ? def.id : null,
      definition: def || null,
      source: 'manual',
      madridIsoDate: isoDate,
    };
  }

  const isNonDefaultTheme = prefs.themeId !== 'soft-liquid' && prefs.themeId !== 'midnight';
  if (isNonDefaultTheme && !prefs.seasonalComplementManualTheme) {
    return {
      active: false,
      seasonId: null,
      definition: null,
      source: 'off',
      madridIsoDate: isoDate,
    };
  }

  const detected = detectMadridSeasonalId(date, windows);
  const def = detected ? SEASONAL_EXPERIENCES[detected] : null;
  return {
    active: Boolean(def),
    seasonId: detected,
    definition: def,
    source: 'auto',
    madridIsoDate: isoDate,
  };
}
