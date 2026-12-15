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

export const BUILTIN_AUDIO_PLAYLISTS: SeedAudioPlaylist[] = [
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
    trackSlugs: [
      'focus-alpha-waves',
      'piano-glass-etude',
      'ambient-deep-horizon',
      'synth-deep-architecture',
      'classic-baroque-focus',
    ],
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
    trackSlugs: [
      'lofi-midnight-campus',
      'lofi-velvet-vinyl',
      'lofi-coffee-rain',
      'piano-soft-nocturne',
      'lofi-sunlit-notebook',
    ],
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
    trackSlugs: [
      'piano-soft-nocturne',
      'piano-felt-morning',
      'piano-glass-etude',
      'classic-warm-strings',
      'classic-baroque-focus',
    ],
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
    trackSlugs: [
      'synth-deep-architecture',
      'lofi-midnight-campus',
      'focus-alpha-waves',
      'energy-pomodoro-pulse',
      'synth-analog-sunrise',
    ],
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
    trackSlugs: [
      'rain-library-window',
      'lofi-coffee-rain',
      'piano-felt-morning',
      'lofi-midnight-campus',
    ],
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
    trackSlugs: [
      'focus-alpha-waves',
      'focus-gamma-memory',
      'ambient-deep-horizon',
      'focus-theta-creativity',
    ],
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
    trackSlugs: [
      'ambient-aurora-calm',
      'nature-forest-breeze',
      'piano-felt-morning',
      'ambient-orbital-drift',
    ],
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
    trackSlugs: [
      'energy-pomodoro-pulse',
      'synth-deep-architecture',
      'synth-analog-sunrise',
      'lofi-sunlit-notebook',
    ],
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
          .select({
            id: audioTracks.id,
            slug: audioTracks.slug,
            sourceUrl: audioTracks.sourceUrl,
            durationSeconds: audioTracks.durationSeconds,
          })
          .from(audioTracks);
        const existingMap = new Map(existingTracks.map((t) => [t.slug, t]));

        for (const t of BUILTIN_AUDIO_TRACKS) {
          const existing = existingMap.get(t.slug);
          if (!existing) {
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
          } else if (
            existing.sourceUrl.startsWith('/audio/') ||
            existing.durationSeconds < 60
          ) {
            // Upgrade legacy 16s builtin MP3 tracks to multi-minute procedural studio compositions
            await db
              .update(audioTracks)
              .set({
                title: t.title,
                category: t.category,
                sourceUrl: t.sourceUrl,
                durationSeconds: t.durationSeconds,
                bpm: t.bpm,
                energyLevel: t.energyLevel,
                licenseNote: t.licenseNote,
                displayOrder: t.displayOrder,
                updatedAt: new Date(),
              })
              .where(eq(audioTracks.id, existing.id));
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
