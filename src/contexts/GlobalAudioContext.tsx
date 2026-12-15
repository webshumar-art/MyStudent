import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from './AuthContext.tsx';
import { useVoiceCall } from './VoiceCallContext.tsx';
import { configureUiSfx } from '../services/sfx.ts';
import {
  AMBIENT_LAYERS_CATALOG,
  EQ_PROFILES,
  soundEngine,
  type AmbientLayerMeta,
  type EqPresetId,
} from '../services/audio/soundEngine.ts';

export type VoiceCoexistenceMode = 'DUCK' | 'PAUSE' | 'INDEPENDENT';
export type AudioRepeatMode = 'OFF' | 'ONE' | 'ALL';
export type { EqPresetId, AmbientLayerMeta };

export interface AudioTrackItem {
  id: string;
  slug: string;
  title: string;
  artist: string;
  category: string;
  sourceUrl: string;
  coverUrl?: string | null;
  licenseType: string;
  licenseNote: string;
  durationSeconds: number;
  bpm: number | null;
  energyLevel: number;
  recommendedMode: 'study' | 'focus' | 'rest';
  isActive: boolean;
  isFeatured: boolean;
  displayOrder: number;
  playCount: number;
}

export interface AudioPlaylistItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  accentColor: string;
  isOfficial: boolean;
  isActive: boolean;
  displayOrder: number;
  trackSlugs: string[];
}

export interface SavedAudioPresetItem {
  id: string;
  name: string;
  icon: string;
  trackSlug: string | null;
  playlistSlug: string | null;
  musicVolume: number;
  masterAmbientVolume: number;
  eqPreset: EqPresetId;
  ambientMix: Record<string, number>;
  createdAt: string;
}

export interface UserAudioPreferences {
  musicVolume: number;
  masterAmbientVolume: number;
  eqPreset: EqPresetId;
  sfxEnabled: boolean;
  sfxVolume: number;
  autoSyncPomodoro: boolean;
  voiceCoexistenceMode: VoiceCoexistenceMode;
  shuffleEnabled: boolean;
  repeatMode: AudioRepeatMode;
  lastTrackSlug: string | null;
  lastPlaylistSlug: string | null;
  ambientMixJson: Record<string, number>;
  savedPresetsJson: SavedAudioPresetItem[];
}

export interface QuickStudyMode {
  id: string;
  title: string;
  subtitle: string;
  playlistSlug: string;
  trackSlug: string;
  eqPreset: EqPresetId;
  musicVolume: number;
  masterAmbientVolume: number;
  ambientMix: Record<string, number>;
  accent: string;
}

export interface BuiltinProMixPreset {
  id: string;
  name: string;
  description: string;
  icon: string;
  eqPreset: EqPresetId;
  masterAmbientVolume: number;
  ambientMix: Record<string, number>;
  recommendedTrackSlug?: string;
}

export const AMBIENT_LAYERS: AmbientLayerMeta[] = AMBIENT_LAYERS_CATALOG;
export { EQ_PROFILES };

export const QUICK_STUDY_MODES: QuickStudyMode[] = [
  {
    id: 'deep-focus',
    title: 'Concentración máxima',
    subtitle: 'Alfa 10Hz + lluvia suave + ruido marrón',
    playlistSlug: 'focus-session',
    trackSlug: 'focus-alpha-waves',
    eqPreset: 'balanced',
    musicVolume: 48,
    masterAmbientVolume: 75,
    ambientMix: { 'rain-soft': 35, 'brown-noise': 30 },
    accent: '#2563EB',
  },
  {
    id: 'memorize-notes',
    title: 'Memorizar apuntes',
    subtitle: 'Piano minimalista + Ondas Gamma 40Hz',
    playlistSlug: 'binaural-neuro',
    trackSlug: 'piano-glass-etude',
    eqPreset: 'clarity',
    musicVolume: 46,
    masterAmbientVolume: 72,
    ambientMix: { 'gamma-focus': 28, 'library-night': 38 },
    accent: '#4F46E5',
  },
  {
    id: 'cozy-reading',
    title: 'Lectura tranquila',
    subtitle: 'Lo-fi nocturno + chimenea + lluvia cálida',
    playlistSlug: 'rainy-study',
    trackSlug: 'lofi-coffee-rain',
    eqPreset: 'warm',
    musicVolume: 42,
    masterAmbientVolume: 78,
    ambientMix: { 'rain-soft': 45, fireplace: 35 },
    accent: '#0284C7',
  },
  {
    id: 'pomodoro-sprint',
    title: 'Sprint Pomodoro',
    subtitle: 'Synth rítmico + reloj analógico sutil',
    playlistSlug: 'pomodoro-mix',
    trackSlug: 'synth-deep-architecture',
    eqPreset: 'deep',
    musicVolume: 50,
    masterAmbientVolume: 70,
    ambientMix: { 'study-clock': 34, 'pink-noise': 18 },
    accent: '#0EA5E9',
  },
  {
    id: 'calm-reset',
    title: 'Calma antes del examen',
    subtitle: 'Ambient polar + bosque + arroyo',
    playlistSlug: 'calm-mind',
    trackSlug: 'ambient-aurora-calm',
    eqPreset: 'warm',
    musicVolume: 40,
    masterAmbientVolume: 80,
    ambientMix: { 'forest-birds': 42, 'river-stream': 30 },
    accent: '#0F766E',
  },
];

export const BUILTIN_PRO_PRESETS: BuiltinProMixPreset[] = [
  {
    id: 'pro-library-rain',
    name: 'Biblioteca bajo lluvia',
    description: 'Lluvia en cristal, sala silenciosa y reloj de estudio.',
    icon: 'cloud-rain',
    eqPreset: 'warm',
    masterAmbientVolume: 82,
    ambientMix: { 'rain-soft': 58, 'library-night': 42, 'study-clock': 22 },
  },
  {
    id: 'pro-autumn-cafe',
    name: 'Cafetería & Apuntes',
    description: 'Murmullo suave de cafetería con lluvia ligera exterior.',
    icon: 'coffee',
    eqPreset: 'warm',
    masterAmbientVolume: 80,
    ambientMix: { 'cafe-ambience': 55, 'rain-soft': 28 },
  },
  {
    id: 'pro-neuro-40hz',
    name: 'Neuro-Focus 40Hz',
    description: 'Ondas Gamma 40Hz con colchón de ruido marrón aislante.',
    icon: 'brain',
    eqPreset: 'clarity',
    masterAmbientVolume: 76,
    ambientMix: { 'gamma-focus': 42, 'brown-noise': 48 },
  },
  {
    id: 'pro-cozy-cabin',
    name: 'Cabaña con Chimenea',
    description: 'Leña crepitando y tormenta lejana relajante.',
    icon: 'flame',
    eqPreset: 'deep',
    masterAmbientVolume: 84,
    ambientMix: { fireplace: 62, 'thunder-distant': 36, 'wind-breeze': 20 },
  },
  {
    id: 'pro-zen-valley',
    name: 'Bosque & Arroyo Zen',
    description: 'Aire fresco de bosque con agua corriente de montaña.',
    icon: 'trees',
    eqPreset: 'balanced',
    masterAmbientVolume: 80,
    ambientMix: { 'forest-birds': 52, 'river-stream': 48 },
  },
  {
    id: 'pro-total-isolation',
    name: 'Aislamiento Total',
    description: 'Ruido marrón + ruido rosa + Alfa 10Hz contra distracciones.',
    icon: 'radio',
    eqPreset: 'deep',
    masterAmbientVolume: 85,
    ambientMix: { 'brown-noise': 64, 'pink-noise': 32, 'alpha-binaural': 26 },
  },
];

const FALLBACK_TRACKS: AudioTrackItem[] = [
  {
    id: 'builtin-lofi-midnight-campus',
    slug: 'lofi-midnight-campus',
    title: 'Medianoche en el Campus',
    artist: 'MyStudent Sound Lab',
    category: 'Lo-fi',
    sourceUrl: 'synth://lofi-midnight-campus',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Composición evolutiva original de MyStudent libre de derechos',
    durationSeconds: 270,
    bpm: 74,
    energyLevel: 2,
    recommendedMode: 'study',
    isActive: true,
    isFeatured: true,
    displayOrder: 1,
    playCount: 0,
  },
  {
    id: 'builtin-lofi-sunlit-notebook',
    slug: 'lofi-sunlit-notebook',
    title: 'Cuaderno al Sol',
    artist: 'MyStudent Sound Lab',
    category: 'Lo-fi',
    sourceUrl: 'synth://lofi-sunlit-notebook',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Composición evolutiva original de MyStudent libre de derechos',
    durationSeconds: 255,
    bpm: 82,
    energyLevel: 3,
    recommendedMode: 'study',
    isActive: true,
    isFeatured: false,
    displayOrder: 2,
    playCount: 0,
  },
  {
    id: 'builtin-lofi-coffee-rain',
    slug: 'lofi-coffee-rain',
    title: 'Cafetería de Otoño',
    artist: 'MyStudent Sound Lab',
    category: 'Lo-fi',
    sourceUrl: 'synth://lofi-coffee-rain',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Composición evolutiva original de MyStudent libre de derechos',
    durationSeconds: 300,
    bpm: 72,
    energyLevel: 2,
    recommendedMode: 'study',
    isActive: true,
    isFeatured: true,
    displayOrder: 3,
    playCount: 0,
  },
  {
    id: 'builtin-lofi-velvet-vinyl',
    slug: 'lofi-velvet-vinyl',
    title: 'Vinilo y Apuntes Nocturnos',
    artist: 'MyStudent Sound Lab',
    category: 'Lo-fi',
    sourceUrl: 'synth://lofi-velvet-vinyl',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Composición evolutiva original de MyStudent libre de derechos',
    durationSeconds: 285,
    bpm: 78,
    energyLevel: 2,
    recommendedMode: 'study',
    isActive: true,
    isFeatured: false,
    displayOrder: 4,
    playCount: 0,
  },
  {
    id: 'builtin-piano-soft-nocturne',
    slug: 'piano-soft-nocturne',
    title: 'Nocturno de Estudio Suave',
    artist: 'MyStudent Sound Lab',
    category: 'Piano',
    sourceUrl: 'synth://piano-soft-nocturne',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Composición evolutiva original de MyStudent libre de derechos',
    durationSeconds: 260,
    bpm: 64,
    energyLevel: 1,
    recommendedMode: 'study',
    isActive: true,
    isFeatured: true,
    displayOrder: 5,
    playCount: 0,
  },
  {
    id: 'builtin-piano-felt-morning',
    slug: 'piano-felt-morning',
    title: 'Mañana de Fieltro',
    artist: 'MyStudent Sound Lab',
    category: 'Piano',
    sourceUrl: 'synth://piano-felt-morning',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Composición evolutiva original de MyStudent libre de derechos',
    durationSeconds: 290,
    bpm: 68,
    energyLevel: 1,
    recommendedMode: 'rest',
    isActive: true,
    isFeatured: false,
    displayOrder: 6,
    playCount: 0,
  },
  {
    id: 'builtin-piano-glass-etude',
    slug: 'piano-glass-etude',
    title: 'Estudio Minimalista en Do',
    artist: 'MyStudent Sound Lab',
    category: 'Piano',
    sourceUrl: 'synth://piano-glass-etude',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Composición evolutiva original de MyStudent libre de derechos',
    durationSeconds: 310,
    bpm: 76,
    energyLevel: 2,
    recommendedMode: 'focus',
    isActive: true,
    isFeatured: true,
    displayOrder: 7,
    playCount: 0,
  },
  {
    id: 'builtin-classic-warm-strings',
    slug: 'classic-warm-strings',
    title: 'Cuerdas de Biblioteca',
    artist: 'MyStudent Chamber',
    category: 'Clásica',
    sourceUrl: 'synth://classic-warm-strings',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Composición instrumental original de MyStudent libre de derechos',
    durationSeconds: 330,
    bpm: 60,
    energyLevel: 2,
    recommendedMode: 'study',
    isActive: true,
    isFeatured: false,
    displayOrder: 8,
    playCount: 0,
  },
  {
    id: 'builtin-classic-baroque-focus',
    slug: 'classic-baroque-focus',
    title: 'Adagio de Concentración',
    artist: 'MyStudent Chamber',
    category: 'Clásica',
    sourceUrl: 'synth://classic-baroque-focus',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Composición instrumental original de MyStudent libre de derechos',
    durationSeconds: 300,
    bpm: 66,
    energyLevel: 2,
    recommendedMode: 'focus',
    isActive: true,
    isFeatured: false,
    displayOrder: 9,
    playCount: 0,
  },
  {
    id: 'builtin-ambient-deep-horizon',
    slug: 'ambient-deep-horizon',
    title: 'Horizonte Profundo',
    artist: 'MyStudent Sound Lab',
    category: 'Ambient',
    sourceUrl: 'synth://ambient-deep-horizon',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Paisaje armónico evolutivo de MyStudent libre de derechos',
    durationSeconds: 360,
    bpm: null,
    energyLevel: 1,
    recommendedMode: 'focus',
    isActive: true,
    isFeatured: true,
    displayOrder: 10,
    playCount: 0,
  },
  {
    id: 'builtin-ambient-orbital-drift',
    slug: 'ambient-orbital-drift',
    title: 'Deriva Orbital',
    artist: 'MyStudent Sound Lab',
    category: 'Ambient',
    sourceUrl: 'synth://ambient-orbital-drift',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Paisaje armónico evolutivo de MyStudent libre de derechos',
    durationSeconds: 390,
    bpm: null,
    energyLevel: 1,
    recommendedMode: 'focus',
    isActive: true,
    isFeatured: false,
    displayOrder: 11,
    playCount: 0,
  },
  {
    id: 'builtin-ambient-aurora-calm',
    slug: 'ambient-aurora-calm',
    title: 'Aurora Polar',
    artist: 'MyStudent Sound Lab',
    category: 'Ambient',
    sourceUrl: 'synth://ambient-aurora-calm',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Paisaje armónico evolutivo de MyStudent libre de derechos',
    durationSeconds: 340,
    bpm: null,
    energyLevel: 1,
    recommendedMode: 'rest',
    isActive: true,
    isFeatured: false,
    displayOrder: 12,
    playCount: 0,
  },
  {
    id: 'builtin-energy-pomodoro-pulse',
    slug: 'energy-pomodoro-pulse',
    title: 'Pulso Pomodoro Dinámico',
    artist: 'MyStudent Sound Lab',
    category: 'Synth Focus',
    sourceUrl: 'synth://energy-pomodoro-pulse',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Secuencia rítmica original de MyStudent libre de derechos',
    durationSeconds: 240,
    bpm: 108,
    energyLevel: 4,
    recommendedMode: 'focus',
    isActive: true,
    isFeatured: false,
    displayOrder: 13,
    playCount: 0,
  },
  {
    id: 'builtin-synth-deep-architecture',
    slug: 'synth-deep-architecture',
    title: 'Arquitectura Mental',
    artist: 'MyStudent Sound Lab',
    category: 'Synth Focus',
    sourceUrl: 'synth://synth-deep-architecture',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Secuencia modular original de MyStudent libre de derechos',
    durationSeconds: 315,
    bpm: 96,
    energyLevel: 3,
    recommendedMode: 'focus',
    isActive: true,
    isFeatured: true,
    displayOrder: 14,
    playCount: 0,
  },
  {
    id: 'builtin-synth-analog-sunrise',
    slug: 'synth-analog-sunrise',
    title: 'Amanecer Analógico',
    artist: 'MyStudent Sound Lab',
    category: 'Synth Focus',
    sourceUrl: 'synth://synth-analog-sunrise',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Secuencia cálida original de MyStudent libre de derechos',
    durationSeconds: 280,
    bpm: 90,
    energyLevel: 3,
    recommendedMode: 'study',
    isActive: true,
    isFeatured: false,
    displayOrder: 15,
    playCount: 0,
  },
  {
    id: 'builtin-rain-library-window',
    slug: 'rain-library-window',
    title: 'Lluvia y Piano en Ventana',
    artist: 'MyStudent Sound Lab',
    category: 'Naturaleza',
    sourceUrl: 'synth://rain-library-window',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Paisaje orgánico y piano original de MyStudent libre de derechos',
    durationSeconds: 360,
    bpm: 62,
    energyLevel: 1,
    recommendedMode: 'rest',
    isActive: true,
    isFeatured: false,
    displayOrder: 16,
    playCount: 0,
  },
  {
    id: 'builtin-nature-forest-breeze',
    slug: 'nature-forest-breeze',
    title: 'Brisa del Bosque y Acordes',
    artist: 'MyStudent Sound Lab',
    category: 'Naturaleza',
    sourceUrl: 'synth://nature-forest-breeze',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Paisaje sonoro original de MyStudent libre de derechos',
    durationSeconds: 360,
    bpm: null,
    energyLevel: 1,
    recommendedMode: 'rest',
    isActive: true,
    isFeatured: false,
    displayOrder: 17,
    playCount: 0,
  },
  {
    id: 'builtin-focus-alpha-waves',
    slug: 'focus-alpha-waves',
    title: 'Ondas Alfa 10Hz Focus',
    artist: 'MyStudent Neuro Lab',
    category: 'Binaural',
    sourceUrl: 'synth://focus-alpha-waves',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Audio binaural armónico original de MyStudent libre de derechos',
    durationSeconds: 420,
    bpm: null,
    energyLevel: 2,
    recommendedMode: 'focus',
    isActive: true,
    isFeatured: true,
    displayOrder: 18,
    playCount: 0,
  },
  {
    id: 'builtin-focus-gamma-memory',
    slug: 'focus-gamma-memory',
    title: 'Ondas Gamma 40Hz Memoria',
    artist: 'MyStudent Neuro Lab',
    category: 'Binaural',
    sourceUrl: 'synth://focus-gamma-memory',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Audio binaural de alto enfoque original de MyStudent',
    durationSeconds: 360,
    bpm: null,
    energyLevel: 3,
    recommendedMode: 'focus',
    isActive: true,
    isFeatured: false,
    displayOrder: 19,
    playCount: 0,
  },
  {
    id: 'builtin-focus-theta-creativity',
    slug: 'focus-theta-creativity',
    title: 'Ondas Theta 6Hz Lectura Serena',
    artist: 'MyStudent Neuro Lab',
    category: 'Binaural',
    sourceUrl: 'synth://focus-theta-creativity',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Audio binaural relajante original de MyStudent',
    durationSeconds: 360,
    bpm: null,
    energyLevel: 1,
    recommendedMode: 'rest',
    isActive: true,
    isFeatured: false,
    displayOrder: 20,
    playCount: 0,
  },
];

const FALLBACK_PLAYLISTS: AudioPlaylistItem[] = [
  {
    id: 'builtin-pl-focus-session',
    slug: 'focus-session',
    title: 'Concentración Máxima',
    description: 'Bloques largos sin distracciones para estudiar a fondo y memorizar.',
    category: 'Concentración',
    accentColor: '#2563EB',
    isOfficial: true,
    isActive: true,
    displayOrder: 1,
    trackSlugs: ['focus-alpha-waves', 'piano-glass-etude', 'ambient-deep-horizon', 'synth-deep-architecture', 'classic-baroque-focus'],
  },
  {
    id: 'builtin-pl-deep-study',
    slug: 'deep-study',
    title: 'Estudio Nocturno Lo-Fi',
    description: 'Acordes cálidos lo-fi y piano suave para sesiones de noche.',
    category: 'Lo-fi',
    accentColor: '#1D4ED8',
    isOfficial: true,
    isActive: true,
    displayOrder: 2,
    trackSlugs: ['lofi-midnight-campus', 'lofi-velvet-vinyl', 'lofi-coffee-rain', 'piano-soft-nocturne', 'lofi-sunlit-notebook'],
  },
  {
    id: 'builtin-pl-piano-solo',
    slug: 'piano-solo',
    title: 'Piano & Clásica de Examen',
    description: 'Piano de fieltro, minimalismo y cuerdas cálidas para repaso sereno.',
    category: 'Piano',
    accentColor: '#0369A1',
    isOfficial: true,
    isActive: true,
    displayOrder: 3,
    trackSlugs: ['piano-soft-nocturne', 'piano-felt-morning', 'piano-glass-etude', 'classic-warm-strings', 'classic-baroque-focus'],
  },
  {
    id: 'builtin-pl-pomodoro-mix',
    slug: 'pomodoro-mix',
    title: 'Sprint Pomodoro',
    description: 'Selección equilibrada para bloques de 25 o 50 minutos.',
    category: 'Synth Focus',
    accentColor: '#0EA5E9',
    isOfficial: true,
    isActive: true,
    displayOrder: 4,
    trackSlugs: ['synth-deep-architecture', 'lofi-midnight-campus', 'focus-alpha-waves', 'energy-pomodoro-pulse', 'synth-analog-sunrise'],
  },
  {
    id: 'builtin-pl-rainy-study',
    slug: 'rainy-study',
    title: 'Tarde de Lluvia y Café',
    description: 'Lluvia suave, piano tranquilo y beats acolchados de cafetería.',
    category: 'Naturaleza',
    accentColor: '#3B82F6',
    isOfficial: true,
    isActive: true,
    displayOrder: 5,
    trackSlugs: ['rain-library-window', 'lofi-coffee-rain', 'piano-felt-morning', 'lofi-midnight-campus'],
  },
  {
    id: 'builtin-pl-binaural-neuro',
    slug: 'binaural-neuro',
    title: 'Neuro-Focus Binaural',
    description: 'Frecuencias Alfa 10Hz y Gamma 40Hz con colchón armónico suave.',
    category: 'Binaural',
    accentColor: '#4F46E5',
    isOfficial: true,
    isActive: true,
    displayOrder: 6,
    trackSlugs: ['focus-alpha-waves', 'focus-gamma-memory', 'ambient-deep-horizon', 'focus-theta-creativity'],
  },
  {
    id: 'builtin-pl-calm-mind',
    slug: 'calm-mind',
    title: 'Mente Serena y Anti-Estrés',
    description: 'Atmósfera suave para bajar pulsaciones antes de un examen.',
    category: 'Ambient',
    accentColor: '#0284C7',
    isOfficial: true,
    isActive: true,
    displayOrder: 7,
    trackSlugs: ['ambient-aurora-calm', 'nature-forest-breeze', 'piano-felt-morning', 'ambient-orbital-drift'],
  },
  {
    id: 'builtin-pl-energy-mode',
    slug: 'energy-mode',
    title: 'Productividad Alta',
    description: 'Pulso constante y progresivo para resolver problemas y tests.',
    category: 'Synth Focus',
    accentColor: '#6366F1',
    isOfficial: true,
    isActive: true,
    displayOrder: 8,
    trackSlugs: ['energy-pomodoro-pulse', 'synth-deep-architecture', 'synth-analog-sunrise', 'lofi-sunlit-notebook'],
  },
];

const DEFAULT_PREFS: UserAudioPreferences = {
  musicVolume: 45,
  masterAmbientVolume: 80,
  eqPreset: 'balanced',
  sfxEnabled: true,
  sfxVolume: 40,
  autoSyncPomodoro: false,
  voiceCoexistenceMode: 'DUCK',
  shuffleEnabled: false,
  repeatMode: 'ALL',
  lastTrackSlug: 'lofi-midnight-campus',
  lastPlaylistSlug: 'focus-session',
  ambientMixJson: {},
  savedPresetsJson: [],
};

const LOCAL_PREF_KEY = 'mystudent_audio_prefs_cache';

interface GlobalAudioContextValue {
  tracks: AudioTrackItem[];
  playlists: AudioPlaylistItem[];
  preferences: UserAudioPreferences;
  currentTrack: AudioTrackItem | null;
  currentPlaylist: AudioPlaylistItem | null;
  isPlaying: boolean;
  hasActiveSession: boolean;
  pausedByVoice: boolean;
  isDuckingForVoice: boolean;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  currentTimeSec: number;
  durationSec: number;
  seekTo: (seconds: number) => void;
  soloAmbientSlug: string | null;
  setSoloAmbientSlug: (slug: string | null) => void;
  sleepTimerMinutes: number | null;
  sleepTimerRemainingSec: number | null;
  setSleepTimerMinutes: (minutes: number | null) => void;
  togglePlayPause: () => Promise<void>;
  playTrack: (slug: string, playlistSlug?: string | null) => Promise<void>;
  playPlaylist: (playlistSlug: string) => Promise<void>;
  playNext: () => Promise<void>;
  playPrev: () => Promise<void>;
  stopAllAudio: () => void;
  updatePreferences: (patch: Partial<UserAudioPreferences>) => void;
  setAmbientLevel: (slug: string, level: number) => void;
  activateQuickMode: (mode: QuickStudyMode) => Promise<void>;
  applyAmbientPreset: (preset: BuiltinProMixPreset | SavedAudioPresetItem) => Promise<void>;
  saveCustomPreset: (opts: { name: string; icon?: string; includeMusic?: boolean }) => Promise<SavedAudioPresetItem | null>;
  updateCustomPreset: (id: string) => Promise<void>;
  deleteCustomPreset: (id: string) => Promise<void>;
  getSpectrumBands: (count?: number) => number[];
  reloadCatalog: () => Promise<void>;
}

const GlobalAudioContext = createContext<GlobalAudioContextValue | null>(null);

export function GlobalAudioProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const { inVoice } = useVoiceCall();

  const [tracks, setTracks] = useState<AudioTrackItem[]>(FALLBACK_TRACKS);
  const [playlists, setPlaylists] = useState<AudioPlaylistItem[]>(FALLBACK_PLAYLISTS);
  const [preferences, setPreferences] = useState<UserAudioPreferences>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_PREF_KEY);
      if (saved) {
        return { ...DEFAULT_PREFS, ...(JSON.parse(saved) as Partial<UserAudioPreferences>) };
      }
    } catch {
      // ignore storage failure
    }
    return DEFAULT_PREFS;
  });

  const [currentTrackSlug, setCurrentTrackSlug] = useState<string>(
    preferences.lastTrackSlug || FALLBACK_TRACKS[0].slug
  );
  const [currentPlaylistSlug, setCurrentPlaylistSlug] = useState<string | null>(
    preferences.lastPlaylistSlug || FALLBACK_PLAYLISTS[0].slug
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasActiveSession, setHasActiveSession] = useState(false);
  const [aiVoiceActive, setAiVoiceActive] = useState(false);
  const [pausedByVoice, setPausedByVoice] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(270);
  const [soloAmbientSlug, setSoloAmbientSlug] = useState<string | null>(null);

  const [sleepTimerMinutes, setSleepTimerMinutesState] = useState<number | null>(null);
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<number | null>(null);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const pausedByVoiceRef = useRef(pausedByVoice);
  pausedByVoiceRef.current = pausedByVoice;
  const voiceActive = inVoice || aiVoiceActive;
  const inVoiceRef = useRef(voiceActive);
  inVoiceRef.current = voiceActive;
  const playNextRef = useRef<() => Promise<void>>(async () => {});

  const currentTrack = useMemo(
    () => tracks.find((t) => t.slug === currentTrackSlug) || tracks[0] || null,
    [tracks, currentTrackSlug]
  );

  const currentPlaylist = useMemo(
    () => (currentPlaylistSlug ? playlists.find((p) => p.slug === currentPlaylistSlug) || null : null),
    [playlists, currentPlaylistSlug]
  );

  // Sync duration readout when selecting track
  useEffect(() => {
    if (currentTrack) {
      setDurationSec(currentTrack.durationSeconds || 240);
    }
  }, [currentTrack]);

  const persistPrefsDebounced = useCallback(
    (next: UserAudioPreferences) => {
      try {
        localStorage.setItem(LOCAL_PREF_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      if (!profile?.id) return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        void apiFetch('/api/audio/preferences', {
          method: 'PUT',
          body: JSON.stringify(next),
        }).catch(() => {});
      }, 450);
    },
    [profile?.id]
  );

  const updatePreferences = useCallback(
    (patch: Partial<UserAudioPreferences>) => {
      setPreferences((prev) => {
        const next: UserAudioPreferences = { ...prev, ...patch };
        configureUiSfx({ enabled: next.sfxEnabled, volume: next.sfxVolume });
        persistPrefsDebounced(next);
        return next;
      });
    },
    [persistPrefsDebounced]
  );

  const setAmbientLevel = useCallback(
    (slug: string, level: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(level)));
      setPreferences((prev) => {
        const nextMix = { ...(prev.ambientMixJson || {}) };
        if (clamped <= 0) delete nextMix[slug];
        else nextMix[slug] = clamped;
        const next = { ...prev, ambientMixJson: nextMix };
        persistPrefsDebounced(next);
        return next;
      });
    },
    [persistPrefsDebounced]
  );

  const reloadCatalog = useCallback(async () => {
    if (!profile?.id) return;
    try {
      const res = await apiFetch<{
        tracks?: AudioTrackItem[];
        playlists?: AudioPlaylistItem[];
        preferences?: Partial<UserAudioPreferences>;
      }>('/api/audio/catalog');
      if (Array.isArray(res.tracks) && res.tracks.length > 0) {
        setTracks(res.tracks);
      }
      if (Array.isArray(res.playlists) && res.playlists.length > 0) {
        setPlaylists(res.playlists);
      }
      if (res.preferences) {
        const merged: UserAudioPreferences = {
          ...DEFAULT_PREFS,
          ...res.preferences,
          savedPresetsJson: Array.isArray(res.preferences.savedPresetsJson)
            ? res.preferences.savedPresetsJson
            : [],
        };
        setPreferences(merged);
        configureUiSfx({ enabled: merged.sfxEnabled, volume: merged.sfxVolume });
        if (merged.lastTrackSlug) setCurrentTrackSlug(merged.lastTrackSlug);
        if (merged.lastPlaylistSlug !== undefined) setCurrentPlaylistSlug(merged.lastPlaylistSlug);
      }
    } catch {
      // keep resilient builtin catalog
    }
  }, [profile?.id]);

  useEffect(() => {
    configureUiSfx({ enabled: preferences.sfxEnabled, volume: preferences.sfxVolume });
  }, [preferences.sfxEnabled, preferences.sfxVolume]);

  // Logout cleanup
  useEffect(() => {
    if (!profile?.id) {
      soundEngine.pauseMusic();
      soundEngine.stopAllAmbients();
      setIsPlaying(false);
      setHasActiveSession(false);
      setPausedByVoice(false);
      setCurrentTimeSec(0);
      setSleepTimerMinutesState(null);
      setSleepTimerRemainingSec(null);
      return;
    }
    void reloadCatalog();
  }, [profile?.id, reloadCatalog]);

  // Listen for shell / quick trigger to open the audio drawer
  useEffect(() => {
    const onOpen = () => setDrawerOpen(true);
    window.addEventListener('mystudent:open-audio-player', onOpen);
    return () => window.removeEventListener('mystudent:open-audio-player', onOpen);
  }, []);

  // Coordinate music ducking/pausing with MyStudent AI Voice Mode
  useEffect(() => {
    const onAiVoice = (evt: Event) => {
      const detail = (evt as CustomEvent<{ active?: boolean }>).detail;
      setAiVoiceActive(Boolean(detail?.active));
    };
    window.addEventListener('mystudent:ai-voice-activity', onAiVoice as EventListener);
    return () =>
      window.removeEventListener('mystudent:ai-voice-activity', onAiVoice as EventListener);
  }, []);

  // Register soundEngine progress & end callbacks
  useEffect(() => {
    soundEngine.setCallbacks({
      onProgress: (cur, dur) => {
        setCurrentTimeSec(cur);
        if (dur > 0) setDurationSec(dur);
      },
      onEnded: () => {
        if (prefsRef.current.repeatMode === 'ONE') {
          soundEngine.seekTo(0);
          void soundEngine.resumeMusic();
        } else {
          void playNextRef.current();
        }
      },
    });
    return () => {
      soundEngine.pauseMusic();
      soundEngine.stopAllAmbients();
    };
  }, []);

  // Voice coexistence & Sleep Timer volume fade
  const isDuckingForVoice = voiceActive && preferences.voiceCoexistenceMode === 'DUCK';
  const sleepFadeMultiplier =
    sleepTimerRemainingSec !== null && sleepTimerRemainingSec <= 12
      ? Math.max(0.05, sleepTimerRemainingSec / 12)
      : 1;
  const duckMultiplier = (isDuckingForVoice ? 0.24 : 1) * sleepFadeMultiplier;
  const mutedByVoice = voiceActive && preferences.voiceCoexistenceMode === 'PAUSE';

  useEffect(() => {
    soundEngine.setVolumes({
      musicVolume: preferences.musicVolume,
      masterAmbientVolume: preferences.masterAmbientVolume,
      duckMultiplier,
      voiceMuted: mutedByVoice,
    });
    soundEngine.setLoopSingle(preferences.repeatMode === 'ONE');
  }, [
    preferences.musicVolume,
    preferences.masterAmbientVolume,
    preferences.repeatMode,
    duckMultiplier,
    mutedByVoice,
  ]);

  useEffect(() => {
    soundEngine.setEqPreset(preferences.eqPreset || 'balanced');
  }, [preferences.eqPreset]);

  // Voice coexistence: pause/resume seamlessly when joining/leaving voice if mode === 'PAUSE'
  useEffect(() => {
    if (voiceActive && preferences.voiceCoexistenceMode === 'PAUSE') {
      if (isPlayingRef.current) {
        soundEngine.pauseMusic();
        setIsPlaying(false);
        setPausedByVoice(true);
      }
    } else if (!voiceActive && pausedByVoiceRef.current) {
      setPausedByVoice(false);
      void soundEngine.resumeMusic().then((ok) => {
        if (ok) setIsPlaying(true);
      });
    }
  }, [voiceActive, preferences.voiceCoexistenceMode]);

  // Ambient soundscape layers sync (14 channels + solo)
  useEffect(() => {
    if (typeof window === 'undefined' || !profile?.id) return;
    if (mutedByVoice) {
      soundEngine.stopAllAmbients();
      return;
    }
    soundEngine.syncAmbientMix(preferences.ambientMixJson || {}, soloAmbientSlug);
  }, [preferences.ambientMixJson, soloAmbientSlug, mutedByVoice, profile?.id]);

  // Sleep Timer countdown
  const setSleepTimerMinutes = useCallback((minutes: number | null) => {
    if (!minutes || minutes <= 0) {
      setSleepTimerMinutesState(null);
      setSleepTimerRemainingSec(null);
      return;
    }
    setSleepTimerMinutesState(minutes);
    setSleepTimerRemainingSec(minutes * 60);
  }, []);

  useEffect(() => {
    if (sleepTimerRemainingSec === null) return;
    const iv = setInterval(() => {
      setSleepTimerRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          soundEngine.pauseMusic();
          soundEngine.stopAllAmbients();
          setIsPlaying(false);
          setSleepTimerMinutesState(null);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, [sleepTimerRemainingSec !== null]);

  const startTrackElement = useCallback(
    async (track: AudioTrackItem, playlistSlug: string | null) => {
      setCurrentTrackSlug(track.slug);
      setCurrentPlaylistSlug(playlistSlug);
      setHasActiveSession(true);
      setPausedByVoice(false);
      setCurrentTimeSec(0);
      setDurationSec(track.durationSeconds || 240);

      if (inVoiceRef.current && prefsRef.current.voiceCoexistenceMode === 'PAUSE') {
        setPausedByVoice(true);
        setIsPlaying(false);
        await soundEngine.loadAndPlayTrack({
          slug: track.slug,
          sourceUrl: track.sourceUrl,
          durationSeconds: track.durationSeconds,
          autoPlay: false,
        });
      } else {
        const started = await soundEngine.loadAndPlayTrack({
          slug: track.slug,
          sourceUrl: track.sourceUrl,
          durationSeconds: track.durationSeconds,
          autoPlay: true,
        });
        setIsPlaying(started);
      }

      updatePreferences({
        lastTrackSlug: track.slug,
        lastPlaylistSlug: playlistSlug,
      });

      if (profile?.id) {
        void apiFetch(`/api/audio/tracks/${encodeURIComponent(track.slug)}/play`, {
          method: 'POST',
        }).catch(() => {});
      }
    },
    [profile?.id, updatePreferences]
  );

  const getActiveQueue = useCallback((): AudioTrackItem[] => {
    if (currentPlaylist && currentPlaylist.trackSlugs.length > 0) {
      const mapped = currentPlaylist.trackSlugs
        .map((s) => tracks.find((t) => t.slug === s))
        .filter((t): t is AudioTrackItem => Boolean(t));
      if (mapped.length > 0) return mapped;
    }
    return tracks;
  }, [currentPlaylist, tracks]);

  const playTrack = useCallback(
    async (slug: string, playlistSlug?: string | null) => {
      const track = tracks.find((t) => t.slug === slug);
      if (!track) return;
      const nextPl = playlistSlug === undefined ? currentPlaylistSlug : playlistSlug;
      await startTrackElement(track, nextPl);
    },
    [tracks, currentPlaylistSlug, startTrackElement]
  );

  const playPlaylist = useCallback(
    async (playlistSlug: string) => {
      const pl = playlists.find((p) => p.slug === playlistSlug);
      if (!pl) return;
      const firstSlug = pl.trackSlugs[0];
      const track = tracks.find((t) => t.slug === firstSlug) || tracks[0];
      if (!track) return;
      await startTrackElement(track, pl.slug);
    },
    [playlists, tracks, startTrackElement]
  );

  const playNext = useCallback(async () => {
    const queue = getActiveQueue();
    if (queue.length === 0) return;
    if (preferences.shuffleEnabled && queue.length > 1) {
      const pool = queue.filter((t) => t.slug !== currentTrackSlug);
      const pick = pool[Math.floor(Math.random() * pool.length)] || queue[0];
      await startTrackElement(pick, currentPlaylistSlug);
      return;
    }
    const idx = queue.findIndex((t) => t.slug === currentTrackSlug);
    const nextIdx = idx >= 0 ? idx + 1 : 0;
    if (nextIdx >= queue.length) {
      if (preferences.repeatMode === 'OFF') {
        soundEngine.pauseMusic();
        setIsPlaying(false);
        return;
      }
      await startTrackElement(queue[0], currentPlaylistSlug);
      return;
    }
    await startTrackElement(queue[nextIdx], currentPlaylistSlug);
  }, [
    getActiveQueue,
    preferences.shuffleEnabled,
    preferences.repeatMode,
    currentTrackSlug,
    currentPlaylistSlug,
    startTrackElement,
  ]);

  playNextRef.current = playNext;

  const playPrev = useCallback(async () => {
    const queue = getActiveQueue();
    if (queue.length === 0) return;
    const idx = queue.findIndex((t) => t.slug === currentTrackSlug);
    const prevIdx = idx > 0 ? idx - 1 : queue.length - 1;
    await startTrackElement(queue[prevIdx], currentPlaylistSlug);
  }, [getActiveQueue, currentTrackSlug, currentPlaylistSlug, startTrackElement]);

  const togglePlayPause = useCallback(async () => {
    if (isPlayingRef.current) {
      soundEngine.pauseMusic();
      setIsPlaying(false);
      setPausedByVoice(false);
      return;
    }
    const target = currentTrack || tracks[0];
    if (!target) return;
    if (hasActiveSession && currentTrackSlug === target.slug) {
      const ok = await soundEngine.resumeMusic();
      setIsPlaying(ok);
      setPausedByVoice(false);
      return;
    }
    await startTrackElement(target, currentPlaylistSlug);
  }, [currentTrack, tracks, hasActiveSession, currentTrackSlug, currentPlaylistSlug, startTrackElement]);

  const seekTo = useCallback((seconds: number) => {
    soundEngine.seekTo(seconds);
    setCurrentTimeSec(Math.max(0, Math.floor(seconds)));
  }, []);

  const stopAllAudio = useCallback(() => {
    soundEngine.pauseMusic();
    soundEngine.stopAllAmbients();
    setIsPlaying(false);
    setHasActiveSession(false);
    setPausedByVoice(false);
    setCurrentTimeSec(0);
    setSoloAmbientSlug(null);
    setSleepTimerMinutesState(null);
    setSleepTimerRemainingSec(null);
    if (Object.keys(prefsRef.current.ambientMixJson || {}).length > 0) {
      updatePreferences({ ambientMixJson: {} });
    }
  }, [updatePreferences]);

  const activateQuickMode = useCallback(
    async (mode: QuickStudyMode) => {
      setSoloAmbientSlug(null);
      updatePreferences({
        musicVolume: mode.musicVolume,
        masterAmbientVolume: mode.masterAmbientVolume,
        eqPreset: mode.eqPreset,
        ambientMixJson: mode.ambientMix,
      });
      const target = tracks.find((t) => t.slug === mode.trackSlug) || tracks[0];
      if (target) {
        await startTrackElement(target, mode.playlistSlug);
      }
    },
    [tracks, startTrackElement, updatePreferences]
  );

  const applyAmbientPreset = useCallback(
    async (preset: BuiltinProMixPreset | SavedAudioPresetItem) => {
      setSoloAmbientSlug(null);
      const isSaved = 'createdAt' in preset;
      const patch: Partial<UserAudioPreferences> = {
        ambientMixJson: { ...preset.ambientMix },
        masterAmbientVolume: preset.masterAmbientVolume,
        eqPreset: preset.eqPreset,
      };
      if (isSaved && typeof preset.musicVolume === 'number') {
        patch.musicVolume = preset.musicVolume;
      }
      updatePreferences(patch);

      if (isSaved && preset.trackSlug) {
        const tr = tracks.find((t) => t.slug === preset.trackSlug);
        if (tr) {
          await startTrackElement(tr, preset.playlistSlug);
        }
      }
    },
    [tracks, startTrackElement, updatePreferences]
  );

  const saveCustomPreset = useCallback(
    async ({
      name,
      icon = 'sparkles',
      includeMusic = true,
    }: {
      name: string;
      icon?: string;
      includeMusic?: boolean;
    }): Promise<SavedAudioPresetItem | null> => {
      const cleanName = name.trim().slice(0, 60);
      if (!cleanName) return null;

      const preset: SavedAudioPresetItem = {
        id: `mix-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        icon,
        trackSlug: includeMusic ? currentTrack?.slug || null : null,
        playlistSlug: includeMusic ? currentPlaylistSlug : null,
        musicVolume: prefsRef.current.musicVolume,
        masterAmbientVolume: prefsRef.current.masterAmbientVolume,
        eqPreset: prefsRef.current.eqPreset,
        ambientMix: { ...(prefsRef.current.ambientMixJson || {}) },
        createdAt: new Date().toISOString(),
      };

      const nextList = [preset, ...(prefsRef.current.savedPresetsJson || [])].slice(0, 30);
      setPreferences((prev) => {
        const next = { ...prev, savedPresetsJson: nextList };
        try {
          localStorage.setItem(LOCAL_PREF_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });

      if (profile?.id) {
        try {
          const res = await apiFetch<{ savedPresetsJson?: SavedAudioPresetItem[] }>(
            '/api/audio/presets',
            {
              method: 'POST',
              body: JSON.stringify(preset),
            }
          );
          if (Array.isArray(res.savedPresetsJson)) {
            setPreferences((prev) => ({ ...prev, savedPresetsJson: res.savedPresetsJson! }));
          }
        } catch {
          // keep local optimistic copy
        }
      }
      return preset;
    },
    [currentTrack?.slug, currentPlaylistSlug, profile?.id]
  );

  const updateCustomPreset = useCallback(
    async (id: string) => {
      const existing = (prefsRef.current.savedPresetsJson || []).find((p) => p.id === id);
      if (!existing) return;
      const updated: SavedAudioPresetItem = {
        ...existing,
        trackSlug: existing.trackSlug ? currentTrack?.slug || existing.trackSlug : null,
        playlistSlug: existing.trackSlug ? currentPlaylistSlug : null,
        musicVolume: prefsRef.current.musicVolume,
        masterAmbientVolume: prefsRef.current.masterAmbientVolume,
        eqPreset: prefsRef.current.eqPreset,
        ambientMix: { ...(prefsRef.current.ambientMixJson || {}) },
      };
      const nextList = (prefsRef.current.savedPresetsJson || []).map((p) =>
        p.id === id ? updated : p
      );
      setPreferences((prev) => ({ ...prev, savedPresetsJson: nextList }));
      if (profile?.id) {
        try {
          await apiFetch('/api/audio/presets', {
            method: 'POST',
            body: JSON.stringify(updated),
          });
        } catch {
          // ignore
        }
      }
    },
    [currentTrack?.slug, currentPlaylistSlug, profile?.id]
  );

  const deleteCustomPreset = useCallback(
    async (id: string) => {
      const nextList = (prefsRef.current.savedPresetsJson || []).filter((p) => p.id !== id);
      setPreferences((prev) => {
        const next = { ...prev, savedPresetsJson: nextList };
        try {
          localStorage.setItem(LOCAL_PREF_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      if (profile?.id) {
        try {
          await apiFetch(`/api/audio/presets/${encodeURIComponent(id)}`, {
            method: 'DELETE',
          });
        } catch {
          // ignore
        }
      }
    },
    [profile?.id]
  );

  const getSpectrumBands = useCallback((count = 16) => soundEngine.getSpectrumBands(count), []);

  // Sync automatically with StudyView sessions if user enabled autoSyncPomodoro
  useEffect(() => {
    const handler = (evt: Event) => {
      const custom = evt as CustomEvent<{ state?: 'STARTED' | 'RESUMED' | 'PAUSED' | 'FINISHED' }>;
      if (!prefsRef.current.autoSyncPomodoro) return;
      const st = custom.detail?.state;
      if (st === 'STARTED' || st === 'RESUMED') {
        if (!isPlayingRef.current && currentTrack) {
          void startTrackElement(currentTrack, currentPlaylistSlug);
        }
      } else if (st === 'PAUSED' || st === 'FINISHED') {
        if (isPlayingRef.current) {
          soundEngine.pauseMusic();
          setIsPlaying(false);
        }
      }
    };
    window.addEventListener('mystudent:pomodoro-state', handler as EventListener);
    return () => window.removeEventListener('mystudent:pomodoro-state', handler as EventListener);
  }, [currentTrack, currentPlaylistSlug, startTrackElement]);

  return (
    <GlobalAudioContext.Provider
      value={{
        tracks,
        playlists,
        preferences,
        currentTrack,
        currentPlaylist,
        isPlaying,
        hasActiveSession,
        pausedByVoice,
        isDuckingForVoice,
        drawerOpen,
        setDrawerOpen,
        currentTimeSec,
        durationSec,
        seekTo,
        soloAmbientSlug,
        setSoloAmbientSlug,
        sleepTimerMinutes,
        sleepTimerRemainingSec,
        setSleepTimerMinutes,
        togglePlayPause,
        playTrack,
        playPlaylist,
        playNext,
        playPrev,
        stopAllAudio,
        updatePreferences,
        setAmbientLevel,
        activateQuickMode,
        applyAmbientPreset,
        saveCustomPreset,
        updateCustomPreset,
        deleteCustomPreset,
        getSpectrumBands,
        reloadCatalog,
      }}
    >
      {children}
    </GlobalAudioContext.Provider>
  );
}

export function useGlobalAudio() {
  const ctx = useContext(GlobalAudioContext);
  if (!ctx) {
    throw new Error('useGlobalAudio must be used inside GlobalAudioProvider');
  }
  return ctx;
}
