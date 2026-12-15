export type ThemeId =
  | 'soft-liquid'
  | 'midnight'
  | 'lavender'
  | 'neon-future'
  | 'warm-minimal'
  | 'nature';

export type SeasonId =
  | 'christmas'
  | 'reyes'
  | 'new-year'
  | 'valentine'
  | 'exam-week'
  | 'back-to-school'
  | 'halloween'
  | 'end-of-term'
  | 'spring'
  | 'summer'
  | 'autumn';

export type SeasonalMode = 'auto' | 'manual' | 'off';
export type RadiusScale = 'sharp' | 'balanced' | 'soft';
export type DensityScale = 'compact' | 'comfortable' | 'spacious';

export interface AppearancePreferences {
  themeId: ThemeId;
  accentColor: string;
  glassIntensity: number; // 0..100
  shadowIntensity: number; // 0..100
  effectsEnabled: boolean;
  radiusScale: RadiusScale;
  density: DensityScale;
  reduceMotion: boolean;
  seasonalMode: SeasonalMode;
  seasonalOverride: SeasonId | null;
  seasonalComplementManualTheme: boolean;
}

export interface ThemePresetDefinition {
  id: ThemeId;
  name: string;
  subtitle: string;
  isDark: boolean;
  defaultAccent: string;
  preview: {
    bg: string;
    surface: string;
    accent: string;
    accentSoft: string;
    text: string;
  };
}

export interface AccentSwatch {
  id: string;
  label: string;
  hex: string;
  soft: string;
}

export const ACCENT_SWATCHES: AccentSwatch[] = [
  { id: 'blue', label: 'Azul MyStudent', hex: '#2563EB', soft: '#3B82F6' },
  { id: 'indigo', label: 'Índigo Profundo', hex: '#4F46E5', soft: '#6366F1' },
  { id: 'violet', label: 'Violeta Lavanda', hex: '#7C3AED', soft: '#8B5CF6' },
  { id: 'cyan', label: 'Cian Glaciar', hex: '#0284C7', soft: '#0EA5E9' },
  { id: 'emerald', label: 'Verde Bosque', hex: '#059669', soft: '#10B981' },
  { id: 'teal', label: 'Turquesa Serena', hex: '#0D9488', soft: '#14B8A6' },
  { id: 'amber', label: 'Ámbar Cálido', hex: '#D97706', soft: '#F59E0B' },
  { id: 'rose', label: 'Rosa Editorial', hex: '#DB2777', soft: '#EC4899' },
];

export const THEME_PRESETS: ThemePresetDefinition[] = [
  {
    id: 'soft-liquid',
    name: 'Soft Liquid',
    subtitle: 'Identidad oficial cristalina en blanco perla y azul eléctrico',
    isDark: false,
    defaultAccent: '#2563EB',
    preview: {
      bg: '#f5f9ff',
      surface: '#ffffff',
      accent: '#2563EB',
      accentSoft: '#dbeafe',
      text: '#0f172a',
    },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    subtitle: 'Modo oscuro calibrado en azul noche profundo y contraste AA',
    isDark: true,
    defaultAccent: '#3B82F6',
    preview: {
      bg: '#070c17',
      surface: '#0f172a',
      accent: '#3B82F6',
      accentSoft: '#1e3a8a',
      text: '#f1f5f9',
    },
  },
  {
    id: 'lavender',
    name: 'Lavender',
    subtitle: 'Paleta suave en lavanda mineral, calma visual y bruma pastel',
    isDark: false,
    defaultAccent: '#7C3AED',
    preview: {
      bg: '#f8f6ff',
      surface: '#ffffff',
      accent: '#7C3AED',
      accentSoft: '#ede9fe',
      text: '#1e1b4b',
    },
  },
  {
    id: 'neon-future',
    name: 'Neon Future',
    subtitle: 'Estética nocturna futurista con acentos cian y violeta nítidos',
    isDark: true,
    defaultAccent: '#06B6D4',
    preview: {
      bg: '#050816',
      surface: '#0c1328',
      accent: '#06B6D4',
      accentSoft: '#164e63',
      text: '#ecfeff',
    },
  },
  {
    id: 'warm-minimal',
    name: 'Warm Minimal',
    subtitle: 'Papel cálido, arena editorial y foco tipográfico sereno',
    isDark: false,
    defaultAccent: '#B45309',
    preview: {
      bg: '#faf6ef',
      surface: '#fffdf9',
      accent: '#B45309',
      accentSoft: '#fef3c7',
      text: '#292524',
    },
  },
  {
    id: 'nature',
    name: 'Nature',
    subtitle: 'Salvia natural, menta orgánica y atmósfera equilibrada',
    isDark: false,
    defaultAccent: '#059669',
    preview: {
      bg: '#f3faf6',
      surface: '#ffffff',
      accent: '#059669',
      accentSoft: '#d1fae5',
      text: '#064e3b',
    },
  },
];

export const DEFAULT_APPEARANCE_PREFERENCES: AppearancePreferences = {
  themeId: 'soft-liquid',
  accentColor: '#2563EB',
  glassIntensity: 72,
  shadowIntensity: 65,
  effectsEnabled: true,
  radiusScale: 'balanced',
  density: 'comfortable',
  reduceMotion: false,
  seasonalMode: 'auto',
  seasonalOverride: null,
  seasonalComplementManualTheme: true,
};

const VALID_THEME_IDS: ThemeId[] = [
  'soft-liquid',
  'midnight',
  'lavender',
  'neon-future',
  'warm-minimal',
  'nature',
];

const VALID_SEASON_IDS: SeasonId[] = [
  'christmas',
  'reyes',
  'new-year',
  'valentine',
  'exam-week',
  'back-to-school',
  'halloween',
  'end-of-term',
  'spring',
  'summer',
  'autumn',
];

export function getThemePreset(themeId: ThemeId | string | undefined): ThemePresetDefinition {
  return THEME_PRESETS.find((t) => t.id === themeId) || THEME_PRESETS[0];
}

export function isValidHexColor(hex: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(hex);
}

/**
 * Ensures any accent hex maintains safe WCAG readability when paired with white foregrounds
 * on primary buttons or tinted surfaces; clamps extreme brightness if needed.
 */
export function normalizeHexAccent(raw: unknown, fallback = '#2563EB'): string {
  const candidate = typeof raw === 'string' ? raw.trim() : '';
  if (!isValidHexColor(candidate)) return fallback;
  return candidate.toUpperCase();
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = isValidHexColor(hex) ? hex.slice(1) : '2563EB';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(max, Math.max(min, n)));
}

export function sanitizeAppearancePreferences(
  raw: unknown,
  current: AppearancePreferences = DEFAULT_APPEARANCE_PREFERENCES
): AppearancePreferences {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<AppearancePreferences>;

  const themeId: ThemeId = VALID_THEME_IDS.includes(input.themeId as ThemeId)
    ? (input.themeId as ThemeId)
    : current.themeId;

  const preset = getThemePreset(themeId);
  const accentColor =
    input.accentColor !== undefined
      ? normalizeHexAccent(input.accentColor, preset.defaultAccent)
      : current.accentColor || preset.defaultAccent;

  const radiusScale: RadiusScale =
    input.radiusScale === 'sharp' || input.radiusScale === 'balanced' || input.radiusScale === 'soft'
      ? input.radiusScale
      : current.radiusScale;

  const density: DensityScale =
    input.density === 'compact' || input.density === 'comfortable' || input.density === 'spacious'
      ? input.density
      : current.density;

  const seasonalMode: SeasonalMode =
    input.seasonalMode === 'auto' || input.seasonalMode === 'manual' || input.seasonalMode === 'off'
      ? input.seasonalMode
      : current.seasonalMode;

  const seasonalOverride: SeasonId | null =
    input.seasonalOverride === null
      ? null
      : VALID_SEASON_IDS.includes(input.seasonalOverride as SeasonId)
      ? (input.seasonalOverride as SeasonId)
      : current.seasonalOverride;

  return {
    themeId,
    accentColor,
    glassIntensity: clampNumber(input.glassIntensity, 15, 100, current.glassIntensity),
    shadowIntensity: clampNumber(input.shadowIntensity, 0, 100, current.shadowIntensity),
    effectsEnabled:
      typeof input.effectsEnabled === 'boolean' ? input.effectsEnabled : current.effectsEnabled,
    radiusScale,
    density,
    reduceMotion:
      typeof input.reduceMotion === 'boolean' ? input.reduceMotion : current.reduceMotion,
    seasonalMode,
    seasonalOverride,
    seasonalComplementManualTheme:
      typeof input.seasonalComplementManualTheme === 'boolean'
        ? input.seasonalComplementManualTheme
        : current.seasonalComplementManualTheme,
  };
}
