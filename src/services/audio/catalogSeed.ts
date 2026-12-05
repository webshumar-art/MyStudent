import { asc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { audioPlaylists, audioPlaylistTracks, audioTracks } from '../../db/schema.ts';
import { isAudioSchemaReady } from './audioSchema.ts';

export interface SeedAudioTrack {
  id: string;
  slug: string;
  title: string;
  artist: string;
  category: string;
  sourceUrl: string;
  coverUrl: string | null;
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

export interface SeedAudioPlaylist {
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

export const BUILTIN_AUDIO_TRACKS: SeedAudioTrack[] = [
  {
    id: 'builtin-lofi-midnight-campus',
    slug: 'lofi-midnight-campus',
    title: 'Medianoche en el Campus',
    artist: 'MyStudent Sound Lab',
    category: 'Lo-fi',
    sourceUrl: '/audio/lofi_midnight_campus.mp3',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Composición sintética original de MyStudent libre de derechos',
    durationSeconds: 16,
    bpm: 75,
    energyLevel: 2,
    recommendedMode: 'study',
    isActive: true,
    isFeatured: true,
    displayOrder: 1,
    playCount: 0,
  },
  {
    id: 'builtin-piano-soft-nocturne',
    slug: 'piano-soft-nocturne',
    title: 'Nocturno de Estudio Suave',
    artist: 'MyStudent Sound Lab',
    category: 'Piano',
    sourceUrl: '/audio/piano_soft_nocturne.mp3',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Composición sintética original de MyStudent libre de derechos',
    durationSeconds: 16,
    bpm: 64,
    energyLevel: 1,
    recommendedMode: 'study',
    isActive: true,
    isFeatured: true,
    displayOrder: 2,
    playCount: 0,
  },
  {
    id: 'builtin-ambient-deep-horizon',
    slug: 'ambient-deep-horizon',
    title: 'Horizonte Profundo',
    artist: 'MyStudent Sound Lab',
    category: 'Ambient',
    sourceUrl: '/audio/ambient_deep_horizon.mp3',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Composición sintética original de MyStudent libre de derechos',
    durationSeconds: 16,
    bpm: null,
    energyLevel: 1,
    recommendedMode: 'focus',
    isActive: true,
    isFeatured: true,
    displayOrder: 3,
    playCount: 0,
  },
  {
    id: 'builtin-rain-library-window',
    slug: 'rain-library-window',
    title: 'Lluvia en la Biblioteca',
    artist: 'MyStudent Sound Lab',
    category: 'Lluvia',
    sourceUrl: '/audio/rain_library_window.mp3',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Paisaje sonoro original de MyStudent libre de derechos',
    durationSeconds: 16,
    bpm: null,
    energyLevel: 1,
    recommendedMode: 'rest',
    isActive: true,
    isFeatured: false,
    displayOrder: 4,
    playCount: 0,
  },
  {
    id: 'builtin-nature-forest-breeze',
    slug: 'nature-forest-breeze',
    title: 'Brisa de Bosque Tranquilo',
    artist: 'MyStudent Sound Lab',
    category: 'Naturaleza',
    sourceUrl: '/audio/nature_forest_breeze.mp3',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Paisaje sonoro original de MyStudent libre de derechos',
    durationSeconds: 16,
    bpm: null,
    energyLevel: 1,
    recommendedMode: 'rest',
    isActive: true,
    isFeatured: false,
    displayOrder: 5,
    playCount: 0,
  },
  {
    id: 'builtin-focus-alpha-waves',
    slug: 'focus-alpha-waves',
    title: 'Ondas Alfa 10Hz Focus',
    artist: 'MyStudent Sound Lab',
    category: 'Concentración',
    sourceUrl: '/audio/focus_alpha_waves.mp3',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Audio binaural suave original de MyStudent libre de derechos',
    durationSeconds: 16,
    bpm: null,
    energyLevel: 2,
    recommendedMode: 'focus',
    isActive: true,
    isFeatured: true,
    displayOrder: 6,
    playCount: 0,
  },
  {
    id: 'builtin-energy-pomodoro-pulse',
    slug: 'energy-pomodoro-pulse',
    title: 'Pulso Pomodoro Dinámico',
    artist: 'MyStudent Sound Lab',
    category: 'Energía',
    sourceUrl: '/audio/energy_pomodoro_pulse.mp3',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Composición rítmica original de MyStudent libre de derechos',
    durationSeconds: 16,
    bpm: 108,
    energyLevel: 4,
    recommendedMode: 'focus',
    isActive: true,
    isFeatured: false,
    displayOrder: 7,
    playCount: 0,
  },
  {
    id: 'builtin-lofi-sunlit-notebook',
    slug: 'lofi-sunlit-notebook',
    title: 'Cuaderno al Sol',
    artist: 'MyStudent Sound Lab',
    category: 'Lo-fi',
    sourceUrl: '/audio/lofi_sunlit_notebook.mp3',
    coverUrl: null,
    licenseType: 'ORIGINAL_PLATFORM',
    licenseNote: 'Composición sintética original de MyStudent libre de derechos',
    durationSeconds: 16,
    bpm: 82,
    energyLevel: 3,
    recommendedMode: 'study',
    isActive: true,
    isFeatured: false,
    displayOrder: 8,
    playCount: 0,
  },
];

export const BUILTIN_AUDIO_PLAYLISTS: SeedAudioPlaylist[] = [
  {
    id: 'builtin-pl-focus-session',
    slug: 'focus-session',
    title: 'Focus Session',
    description: 'Concentración limpia sin distracciones para sesiones largas.',
    category: 'Concentración',
    accentColor: '#2563EB',
    isOfficial: true,
    isActive: true,
    displayOrder: 1,
    trackSlugs: ['focus-alpha-waves', 'ambient-deep-horizon', 'piano-soft-nocturne'],
  },
  {
    id: 'builtin-pl-deep-study',
    slug: 'deep-study',
    title: 'Deep Study',
    description: 'Acordes lo-fi suaves y piano cálido para lectura y apuntes.',
    category: 'Lo-fi',
    accentColor: '#1D4ED8',
    isOfficial: true,
    isActive: true,
    displayOrder: 2,
    trackSlugs: ['lofi-midnight-campus', 'piano-soft-nocturne', 'lofi-sunlit-notebook'],
  },
  {
    id: 'builtin-pl-calm-mind',
    slug: 'calm-mind',
    title: 'Calm Mind',
    description: 'Atmósfera serena para repasar antes de un examen.',
    category: 'Ambient',
    accentColor: '#0284C7',
    isOfficial: true,
    isActive: true,
    displayOrder: 3,
    trackSlugs: ['ambient-deep-horizon', 'nature-forest-breeze', 'piano-soft-nocturne'],
  },
  {
    id: 'builtin-pl-rainy-study',
    slug: 'rainy-study',
    title: 'Rainy Study',
    description: 'Lluvia suave en ventana con piano nocturno.',
    category: 'Lluvia',
    accentColor: '#3B82F6',
    isOfficial: true,
    isActive: true,
    displayOrder: 4,
    trackSlugs: ['rain-library-window', 'piano-soft-nocturne', 'lofi-midnight-campus'],
  },
  {
    id: 'builtin-pl-energy-mode',
    slug: 'energy-mode',
    title: 'Energy Mode',
    description: 'Ritmo constante para avanzar en ejercicios y tests.',
    category: 'Energía',
    accentColor: '#4F46E5',
    isOfficial: true,
    isActive: true,
    displayOrder: 5,
    trackSlugs: ['energy-pomodoro-pulse', 'lofi-sunlit-notebook', 'focus-alpha-waves'],
  },
  {
    id: 'builtin-pl-pomodoro-mix',
    slug: 'pomodoro-mix',
    title: 'Pomodoro Mix',
    description: 'Selección equilibrada para bloques de 25 minutos.',
    category: 'Concentración',
    accentColor: '#0EA5E9',
    isOfficial: true,
    isActive: true,
    displayOrder: 6,
    trackSlugs: ['lofi-midnight-campus', 'focus-alpha-waves', 'rain-library-window', 'energy-pomodoro-pulse'],
  },
];

let seedPromise: Promise<void> | null = null;

export async function ensureAudioCatalogSeeded(): Promise<boolean> {
  const ready = await isAudioSchemaReady();
  if (!ready) return false;

  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        const existingTracks = await db
          .select({ id: audioTracks.id, slug: audioTracks.slug })
          .from(audioTracks);
        const existingSlugs = new Set(existingTracks.map((t) => t.slug));

        for (const t of BUILTIN_AUDIO_TRACKS) {
          if (!existingSlugs.has(t.slug)) {
            await db
              .insert(audioTracks)
              .values({
                slug: t.slug,
                title: t.title,
                artist: t.artist,
                category: t.category,
                sourceUrl: t.sourceUrl,
                coverUrl: t.coverUrl,
                licenseType: t.licenseType,
                licenseNote: t.licenseNote,
                durationSeconds: t.durationSeconds,
                bpm: t.bpm,
                energyLevel: t.energyLevel,
                recommendedMode: t.recommendedMode,
                isActive: t.isActive,
                isFeatured: t.isFeatured,
                displayOrder: t.displayOrder,
              })
              .onConflictDoNothing();
          }
        }

        const allTracks = await db
          .select({ id: audioTracks.id, slug: audioTracks.slug })
          .from(audioTracks)
          .orderBy(asc(audioTracks.displayOrder));
        const trackIdBySlug = new Map(allTracks.map((r) => [r.slug, r.id]));

        const existingPls = await db
          .select({ id: audioPlaylists.id, slug: audioPlaylists.slug })
          .from(audioPlaylists);
        const existingPlMap = new Map(existingPls.map((p) => [p.slug, p.id]));

        for (const pl of BUILTIN_AUDIO_PLAYLISTS) {
          let plId = existingPlMap.get(pl.slug);
          if (!plId) {
            const [createdPl] = await db
              .insert(audioPlaylists)
              .values({
                slug: pl.slug,
                title: pl.title,
                description: pl.description,
                category: pl.category,
                accentColor: pl.accentColor,
                isOfficial: pl.isOfficial,
                isActive: pl.isActive,
                displayOrder: pl.displayOrder,
              })
              .onConflictDoNothing()
              .returning({ id: audioPlaylists.id });
            plId = createdPl?.id;
          }
          if (!plId) {
            const [refetched] = await db
              .select({ id: audioPlaylists.id })
              .from(audioPlaylists)
              .where(eq(audioPlaylists.slug, pl.slug))
              .limit(1);
            plId = refetched?.id;
          }
          if (plId) {
            for (let i = 0; i < pl.trackSlugs.length; i++) {
              const tid = trackIdBySlug.get(pl.trackSlugs[i]);
              if (tid) {
                await db
                  .insert(audioPlaylistTracks)
                  .values({
                    playlistId: plId,
                    trackId: tid,
                    position: i + 1,
                  })
                  .onConflictDoNothing();
              }
            }
          }
        }
      } catch (err) {
        console.warn('[AudioSeed] Seed check skipped:', err instanceof Error ? err.message : err);
      }
    })();
  }

  await seedPromise;
  return true;
}
