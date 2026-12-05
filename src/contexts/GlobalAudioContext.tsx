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

export type VoiceCoexistenceMode = 'DUCK' | 'PAUSE' | 'INDEPENDENT';
export type AudioRepeatMode = 'OFF' | 'ONE' | 'ALL';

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

export interface UserAudioPreferences {
  musicVolume: number;
  sfxEnabled: boolean;
  sfxVolume: number;
  autoSyncPomodoro: boolean;
  voiceCoexistenceMode: VoiceCoexistenceMode;
  shuffleEnabled: boolean;
  repeatMode: AudioRepeatMode;
  lastTrackSlug: string | null;
  lastPlaylistSlug: string | null;
  ambientMixJson: Record<string, number>;
}

const FALLBACK_TRACKS: AudioTrackItem[] = [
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

const FALLBACK_PLAYLISTS: AudioPlaylistItem[] = [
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

const DEFAULT_PREFS: UserAudioPreferences = {
  musicVolume: 45,
  sfxEnabled: true,
  sfxVolume: 40,
  autoSyncPomodoro: false,
  voiceCoexistenceMode: 'DUCK',
  shuffleEnabled: false,
  repeatMode: 'ALL',
  lastTrackSlug: 'lofi-midnight-campus',
  lastPlaylistSlug: 'focus-session',
  ambientMixJson: {},
};

export const AMBIENT_LAYERS: Array<{ slug: string; label: string; src: string }> = [
  { slug: 'rain-library-window', label: 'Lluvia suave', src: '/audio/rain_library_window.mp3' },
  { slug: 'nature-forest-breeze', label: 'Bosque tranquilo', src: '/audio/nature_forest_breeze.mp3' },
  { slug: 'ambient-deep-horizon', label: 'Horizonte ambiental', src: '/audio/ambient_deep_horizon.mp3' },
  { slug: 'focus-alpha-waves', label: 'Ondas Alfa 10Hz', src: '/audio/focus_alpha_waves.mp3' },
];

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
  togglePlayPause: () => Promise<void>;
  playTrack: (slug: string, playlistSlug?: string | null) => Promise<void>;
  playPlaylist: (playlistSlug: string) => Promise<void>;
  playNext: () => Promise<void>;
  playPrev: () => Promise<void>;
  stopAllAudio: () => void;
  updatePreferences: (patch: Partial<UserAudioPreferences>) => void;
  setAmbientLevel: (slug: string, level: number) => void;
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
  const [pausedByVoice, setPausedByVoice] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const mainAudioRef = useRef<HTMLAudioElement | null>(null);
  const ambientAudiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const pausedByVoiceRef = useRef(pausedByVoice);
  pausedByVoiceRef.current = pausedByVoice;
  const inVoiceRef = useRef(inVoice);
  inVoiceRef.current = inVoice;
  const playNextRef = useRef<() => Promise<void>>(async () => {});

  const currentTrack = useMemo(
    () => tracks.find((t) => t.slug === currentTrackSlug) || tracks[0] || null,
    [tracks, currentTrackSlug]
  );

  const currentPlaylist = useMemo(
    () => (currentPlaylistSlug ? playlists.find((p) => p.slug === currentPlaylistSlug) || null : null),
    [playlists, currentPlaylistSlug]
  );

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
        const merged = { ...DEFAULT_PREFS, ...res.preferences };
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

  useEffect(() => {
    if (!profile?.id) {
      // Stop playback on logout
      if (mainAudioRef.current) {
        mainAudioRef.current.pause();
        mainAudioRef.current.src = '';
      }
      for (const el of ambientAudiosRef.current.values()) {
        el.pause();
        el.src = '';
      }
      ambientAudiosRef.current.clear();
      setIsPlaying(false);
      setHasActiveSession(false);
      setPausedByVoice(false);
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

  // Build persistent main <audio> element once
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const audio = new Audio();
    audio.preload = 'auto';
    audio.onended = () => {
      if (prefsRef.current.repeatMode === 'ONE') {
        audio.currentTime = 0;
        void audio.play().catch(() => {});
      } else {
        void playNextRef.current();
      }
    };
    mainAudioRef.current = audio;

    return () => {
      audio.pause();
      audio.src = '';
      mainAudioRef.current = null;
      for (const el of ambientAudiosRef.current.values()) {
        el.pause();
        el.src = '';
      }
      ambientAudiosRef.current.clear();
    };
  }, []);

  // Sync effective volume and loop flag dynamically (including voice ducking!)
  const isDuckingForVoice = inVoice && preferences.voiceCoexistenceMode === 'DUCK';
  const duckMultiplier = isDuckingForVoice ? 0.24 : 1;

  useEffect(() => {
    const el = mainAudioRef.current;
    if (!el) return;
    const rawVol = Math.max(0, Math.min(1, (preferences.musicVolume / 100) * duckMultiplier));
    el.volume = inVoice && preferences.voiceCoexistenceMode === 'PAUSE' ? 0 : rawVol;
    el.loop = preferences.repeatMode === 'ONE';
  }, [preferences.musicVolume, preferences.repeatMode, preferences.voiceCoexistenceMode, inVoice, duckMultiplier]);

  // Voice coexistence: pause/resume seamlessly when joining/leaving voice if mode === 'PAUSE'
  useEffect(() => {
    if (inVoice && preferences.voiceCoexistenceMode === 'PAUSE') {
      if (isPlayingRef.current) {
        mainAudioRef.current?.pause();
        setIsPlaying(false);
        setPausedByVoice(true);
      }
    } else if (!inVoice && pausedByVoiceRef.current) {
      setPausedByVoice(false);
      if (mainAudioRef.current && mainAudioRef.current.src) {
        void mainAudioRef.current
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => {});
      }
    }
  }, [inVoice, preferences.voiceCoexistenceMode]);

  // Ambient soundscape layers sync
  useEffect(() => {
    if (typeof window === 'undefined' || !profile?.id) return;
    const mix = preferences.ambientMixJson || {};
    const mutedByVoice = inVoice && preferences.voiceCoexistenceMode === 'PAUSE';

    for (const layer of AMBIENT_LAYERS) {
      const level = Number(mix[layer.slug] || 0);
      let el = ambientAudiosRef.current.get(layer.slug);
      if (level > 0 && !mutedByVoice) {
        if (!el) {
          el = new Audio(layer.src);
          el.loop = true;
          el.preload = 'auto';
          ambientAudiosRef.current.set(layer.slug, el);
        }
        el.volume = Math.max(0, Math.min(1, (level / 100) * 0.75 * duckMultiplier));
        if (el.paused) {
          void el.play().catch(() => {});
        }
      } else if (el) {
        el.pause();
      }
    }
  }, [preferences.ambientMixJson, preferences.voiceCoexistenceMode, inVoice, duckMultiplier, profile?.id]);

  const startTrackElement = useCallback(
    async (track: AudioTrackItem, playlistSlug: string | null) => {
      const el = mainAudioRef.current;
      if (!el) return;
      setCurrentTrackSlug(track.slug);
      setCurrentPlaylistSlug(playlistSlug);
      setHasActiveSession(true);
      setPausedByVoice(false);

      if (!el.src.endsWith(track.sourceUrl)) {
        el.src = track.sourceUrl;
      }
      el.loop = prefsRef.current.repeatMode === 'ONE';

      if (inVoiceRef.current && prefsRef.current.voiceCoexistenceMode === 'PAUSE') {
        setPausedByVoice(true);
        setIsPlaying(false);
      } else {
        try {
          await el.play();
          setIsPlaying(true);
        } catch {
          setIsPlaying(false);
        }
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
        setIsPlaying(false);
        return;
      }
      await startTrackElement(queue[0], currentPlaylistSlug);
      return;
    }
    await startTrackElement(queue[nextIdx], currentPlaylistSlug);
  }, [getActiveQueue, preferences.shuffleEnabled, preferences.repeatMode, currentTrackSlug, currentPlaylistSlug, startTrackElement]);

  playNextRef.current = playNext;

  const playPrev = useCallback(async () => {
    const queue = getActiveQueue();
    if (queue.length === 0) return;
    const idx = queue.findIndex((t) => t.slug === currentTrackSlug);
    const prevIdx = idx > 0 ? idx - 1 : queue.length - 1;
    await startTrackElement(queue[prevIdx], currentPlaylistSlug);
  }, [getActiveQueue, currentTrackSlug, currentPlaylistSlug, startTrackElement]);

  const togglePlayPause = useCallback(async () => {
    const el = mainAudioRef.current;
    if (!el) return;
    if (isPlayingRef.current) {
      el.pause();
      setIsPlaying(false);
      setPausedByVoice(false);
      return;
    }
    const target = currentTrack || tracks[0];
    if (!target) return;
    await startTrackElement(target, currentPlaylistSlug);
  }, [currentTrack, tracks, currentPlaylistSlug, startTrackElement]);

  const stopAllAudio = useCallback(() => {
    if (mainAudioRef.current) {
      mainAudioRef.current.pause();
      mainAudioRef.current.currentTime = 0;
    }
    for (const el of ambientAudiosRef.current.values()) {
      el.pause();
    }
    setIsPlaying(false);
    setHasActiveSession(false);
    setPausedByVoice(false);
    if (Object.keys(prefsRef.current.ambientMixJson || {}).length > 0) {
      updatePreferences({ ambientMixJson: {} });
    }
  }, [updatePreferences]);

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
        if (isPlayingRef.current && mainAudioRef.current) {
          mainAudioRef.current.pause();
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
        togglePlayPause,
        playTrack,
        playPlaylist,
        playNext,
        playPrev,
        stopAllAudio,
        updatePreferences,
        setAmbientLevel,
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
