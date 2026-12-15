import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  Brain,
  Clock,
  CloudLightning,
  CloudRain,
  Coffee,
  Disc3,
  Droplets,
  ExternalLink,
  Flame,
  Headphones,
  ListMusic,
  Loader2,
  Music2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Timer,
  Trash2,
  Trees,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import {
  AMBIENT_LAYERS,
  BUILTIN_PRO_PRESETS,
  EQ_PROFILES,
  QUICK_STUDY_MODES,
  useGlobalAudio,
  type AudioRepeatMode,
  type EqPresetId,
  type VoiceCoexistenceMode,
} from '../../contexts/GlobalAudioContext.tsx';
import type { AmbientCategory } from '../../services/audio/soundEngine.ts';
import { Modal } from '../ui/Modal.tsx';
import { Select } from '../ui/FormControls.tsx';
import { playUiSfx } from '../../services/sfx.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { apiFetch } from '../../lib/api.ts';
import { connectExternalOAuthPopup } from '../../lib/googleWorkspaceAuth.ts';
import type { ImportedPlaylistItem, RemoteSpotifyPlaylist } from '../../modules/connect/types.ts';

type AudioStudioTab = 'library' | 'ambient' | 'spotify' | 'settings';
type MixerCategoryFilter = 'all' | AmbientCategory;

function formatTimeMMSS(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function renderLayerIcon(iconName: string, className = 'w-4 h-4') {
  switch (iconName) {
    case 'cloud-rain':
      return <CloudRain className={className} />;
    case 'cloud-lightning':
      return <CloudLightning className={className} />;
    case 'waves':
      return <Waves className={className} />;
    case 'droplets':
      return <Droplets className={className} />;
    case 'trees':
      return <Trees className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'coffee':
      return <Coffee className={className} />;
    case 'book-open':
      return <BookOpen className={className} />;
    case 'wind':
      return <Wind className={className} />;
    case 'radio':
      return <Radio className={className} />;
    case 'audio-lines':
      return <AudioLines className={className} />;
    case 'brain':
      return <Brain className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'clock':
      return <Clock className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

export function GlobalAudioPlayer() {
  const { showToast } = useToast();
  const {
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
  } = useGlobalAudio();

  const [tab, setTab] = useState<AudioStudioTab>('library');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todas');
  const [trackSearch, setTrackSearch] = useState('');
  const [mixerFilter, setMixerFilter] = useState<MixerCategoryFilter>('all');

  // Save custom mix form
  const [presetName, setPresetName] = useState('');
  const [includeMusicInPreset, setIncludeMusicInPreset] = useState(true);
  const [savingPreset, setSavingPreset] = useState(false);

  // Spotify "Mis listas" state
  const [importedPlaylists, setImportedPlaylists] = useState<ImportedPlaylistItem[]>([]);
  const [loadingSpotify, setLoadingSpotify] = useState(false);
  const [spotifySearch, setSpotifySearch] = useState('');
  const [spotifySort, setSpotifySort] = useState<'recent' | 'title' | 'tracks'>('recent');
  const [spotifyImportInput, setSpotifyImportInput] = useState('');
  const [spotifyImportCat, setSpotifyImportCat] = useState('estudio');
  const [remoteSpotifyList, setRemoteSpotifyList] = useState<RemoteSpotifyPlaylist[]>([]);
  const [spotifyBusy, setSpotifyBusy] = useState(false);
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);
  const [confirmDeletePlId, setConfirmDeletePlId] = useState<string | null>(null);

  // Live spectrum bars (updated smoothly via RAF only while modal open & playing)
  const [spectrum, setSpectrum] = useState<number[]>(() => Array.from({ length: 14 }, () => 0.08));
  const rafRef = useRef<number | null>(null);

  const activeAmbientCount = Object.values(preferences.ambientMixJson || {}).filter(
    (v) => Number(v) > 0
  ).length;

  useEffect(() => {
    if (!drawerOpen || (!isPlaying && activeAmbientCount === 0)) {
      setSpectrum(Array.from({ length: 14 }, () => 0.08));
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    let lastUpdate = 0;
    const loop = (ts: number) => {
      if (ts - lastUpdate > 60) {
        lastUpdate = ts;
        setSpectrum(getSpectrumBands(14));
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [drawerOpen, isPlaying, activeAmbientCount, getSpectrumBands]);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(tracks.map((t) => t.category)));
    return ['Todas', ...cats];
  }, [tracks]);

  const visibleTracks = useMemo(() => {
    const q = trackSearch.trim().toLowerCase();
    return tracks.filter((t) => {
      if (selectedCategory !== 'Todas' && t.category !== selectedCategory) return false;
      if (q) {
        return (
          t.title.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [tracks, selectedCategory, trackSearch]);

  const visibleLayers = useMemo(() => {
    if (mixerFilter === 'all') return AMBIENT_LAYERS;
    return AMBIENT_LAYERS.filter((l) => l.category === mixerFilter);
  }, [mixerFilter]);

  const loadSpotifyPlaylists = async () => {
    setLoadingSpotify(true);
    try {
      const res = await apiFetch<{ playlists: ImportedPlaylistItem[] }>('/api/connect/spotify/playlists');
      setImportedPlaylists(res.playlists || []);
    } catch {
      // non-blocking
    } finally {
      setLoadingSpotify(false);
    }
  };

  useEffect(() => {
    if (drawerOpen && tab === 'spotify') {
      void loadSpotifyPlaylists();
    }
  }, [drawerOpen, tab]);

  const filteredSpotifyPlaylists = useMemo(() => {
    const q = spotifySearch.trim().toLowerCase();
    const list = importedPlaylists.filter((pl) => {
      if (!q) return true;
      return (
        pl.title.toLowerCase().includes(q) ||
        pl.ownerName.toLowerCase().includes(q) ||
        pl.category.toLowerCase().includes(q) ||
        pl.tracks.some((tr) => tr.title.toLowerCase().includes(q) || tr.artists.toLowerCase().includes(q))
      );
    });
    return [...list].sort((a, b) => {
      if (spotifySort === 'title') return a.title.localeCompare(b.title);
      if (spotifySort === 'tracks') return b.trackCount - a.trackCount;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [importedPlaylists, spotifySearch, spotifySort]);

  const handleImportSpotifyFromPlayer = async (urlOrId: string) => {
    if (!urlOrId.trim()) return;
    setSpotifyBusy(true);
    try {
      const res = await apiFetch<{ playlist: ImportedPlaylistItem }>('/api/connect/spotify/import', {
        method: 'POST',
        body: JSON.stringify({
          playlistUrlOrId: urlOrId.trim(),
          category: spotifyImportCat,
        }),
      });
      setSpotifyImportInput('');
      await loadSpotifyPlaylists();
      showToast(`Lista "${res.playlist.title}" guardada en Mis listas.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo importar la lista.', 'error');
    } finally {
      setSpotifyBusy(false);
    }
  };

  const handleLoadRemoteSpotifyFromPlayer = async () => {
    setSpotifyBusy(true);
    try {
      const res = await apiFetch<{ playlists: RemoteSpotifyPlaylist[] }>('/api/connect/spotify/remote-playlists');
      setRemoteSpotifyList(res.playlists || []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Conecta Spotify primero.';
      if (msg.toLowerCase().includes('conecta') || msg.toLowerCase().includes('token')) {
        try {
          const authRes = await connectExternalOAuthPopup('spotify');
          if (authRes.success) {
            const retry = await apiFetch<{ playlists: RemoteSpotifyPlaylist[] }>(
              '/api/connect/spotify/remote-playlists'
            );
            setRemoteSpotifyList(retry.playlists || []);
            return;
          }
          if (authRes.error) showToast(authRes.error, 'error');
        } catch (popErr) {
          showToast(popErr instanceof Error ? popErr.message : msg, 'error');
        }
      } else {
        showToast(msg, 'error');
      }
    } finally {
      setSpotifyBusy(false);
    }
  };

  const handleUpdateSpotifyCategory = async (playlistId: string, category: string) => {
    try {
      const res = await apiFetch<{ playlist: ImportedPlaylistItem }>(`/api/connect/spotify/playlists/${playlistId}`, {
        method: 'PATCH',
        body: JSON.stringify({ category }),
      });
      setImportedPlaylists((prev) => prev.map((p) => (p.id === playlistId ? { ...p, category: res.playlist.category } : p)));
      showToast('Categoría actualizada.', 'success');
    } catch {
      showToast('No se pudo actualizar la categoría.', 'error');
    }
  };

  const handleDeleteSpotifyPlaylist = async (playlistId: string) => {
    try {
      await apiFetch(`/api/connect/spotify/playlists/${playlistId}`, { method: 'DELETE' });
      setConfirmDeletePlId(null);
      setImportedPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      showToast('Lista eliminada de Mis listas.', 'success');
    } catch {
      showToast('No se pudo eliminar la lista.', 'error');
    }
  };

  const showFloatingMini = hasActiveSession || activeAmbientCount > 0;
  const progressPct = durationSec > 0 ? Math.min(100, Math.round((currentTimeSec / durationSec) * 100)) : 0;

  const cycleRepeat = () => {
    const order: AudioRepeatMode[] = ['ALL', 'ONE', 'OFF'];
    const next = order[(order.indexOf(preferences.repeatMode) + 1) % order.length];
    playUiSfx('toggle');
    updatePreferences({ repeatMode: next });
  };

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = presetName.trim();
    if (!clean) {
      showToast('Escribe un nombre para guardar tu combinación.', 'error');
      return;
    }
    setSavingPreset(true);
    try {
      const saved = await saveCustomPreset({
        name: clean,
        icon: activeAmbientCount > 0 ? 'sparkles' : 'headphones',
        includeMusic: includeMusicInPreset,
      });
      if (saved) {
        setPresetName('');
        playUiSfx('complete');
        showToast(`Combinación "${saved.name}" guardada.`, 'success');
      }
    } finally {
      setSavingPreset(false);
    }
  };

  return (
    <>
      {/* Sleek Persistent Floating Mini-Player */}
      {showFloatingMini && !drawerOpen && (
        <div
          role="region"
          aria-label="Reproductor de música de estudio"
          className="fixed bottom-20 left-3 lg:bottom-4 lg:left-[256px] z-30 w-[calc(100%-1.5rem)] sm:w-[348px] rounded-2xl ms-spotlight-glass border border-[var(--ms-border)] overflow-hidden shadow-[0_14px_34px_rgba(15,23,42,0.14)] backdrop-blur-2xl"
        >
          {/* Thin track progress strip */}
          <div className="h-[2px] w-full bg-slate-200/60 dark:bg-slate-800">
            <div
              className="h-full bg-blue-600 transition-[width] duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="px-3 py-2.5 flex items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => {
                playUiSfx('click');
                setDrawerOpen(true);
              }}
              className="flex items-center gap-2.5 min-w-0 text-left flex-1"
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  isPlaying
                    ? 'bg-blue-600 text-white'
                    : 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                }`}
              >
                <Disc3
                  className={`w-4 h-4 ${isPlaying ? 'animate-spin' : ''}`}
                  style={{ animationDuration: '6s' }}
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {currentTrack?.title || 'Estudio Sonoro'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                  {pausedByVoice
                    ? 'Pausado por llamada de voz'
                    : isDuckingForVoice
                    ? 'Atenuado durante llamada'
                    : `${formatTimeMMSS(currentTimeSec)} / ${formatTimeMMSS(durationSec)}${
                        activeAmbientCount > 0 ? ` · ${activeAmbientCount} capas` : ''
                      }${
                        sleepTimerRemainingSec !== null
                          ? ` · ${formatTimeMMSS(sleepTimerRemainingSec)}`
                          : ''
                      }`}
                </p>
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playUiSfx('click');
                  void playPrev();
                }}
                aria-label="Pista anterior"
                className="w-8 h-8 rounded-xl ms-surface-inset flex items-center justify-center text-slate-600 dark:text-slate-300"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  playUiSfx('toggle');
                  void togglePlayPause();
                }}
                aria-label={isPlaying ? 'Pausar música' : 'Reproducir música'}
                className="w-9 h-9 rounded-xl liquid-btn-primary flex items-center justify-center"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4 ml-0.5 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  playUiSfx('click');
                  void playNext();
                }}
                aria-label="Siguiente pista"
                className="w-8 h-8 rounded-xl ms-surface-inset flex items-center justify-center text-slate-600 dark:text-slate-300"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  playUiSfx('click');
                  stopAllAudio();
                }}
                title="Detener y ocultar reproductor"
                aria-label="Detener audio"
                className="w-8 h-8 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center justify-center transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full MyStudent Sound Studio Modal */}
      <Modal
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Estudio de Música y Mezclador"
        subtitle="Composiciones largas de 4 a 7 min, 14 paisajes sonoros combinables y tus mezclas guardadas"
        maxWidthClass="max-w-4xl"
      >
        <div className="space-y-4">
          {/* Active Studio Deck */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
                    isPlaying
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400'
                  }`}
                >
                  <Headphones className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5">
                    <p className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                      {currentTrack?.title || 'Selecciona una pista'}
                    </p>
                    {/* Live audio spectrum bars */}
                    <div className="hidden sm:flex items-end gap-[2px] h-4 shrink-0" aria-hidden="true">
                      {spectrum.slice(0, 10).map((val, idx) => (
                        <span
                          key={idx}
                          className={`w-[2.5px] rounded-full transition-[height] duration-75 ${
                            isPlaying || activeAmbientCount > 0
                              ? 'bg-blue-500 dark:bg-blue-400'
                              : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                          style={{
                            height: `${Math.max(20, Math.round(val * 100))}%`,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                    {currentTrack?.category || 'Focus'} · {currentTrack?.artist || 'MyStudent Sound Lab'}
                    {currentTrack?.bpm ? ` · ${currentTrack.bpm} BPM` : ''}
                    {currentPlaylist ? ` · ${currentPlaylist.title}` : ''}
                    {sleepTimerRemainingSec !== null
                      ? ` · Apagado en ${formatTimeMMSS(sleepTimerRemainingSec)}`
                      : ''}
                  </p>
                </div>
              </div>

              {/* Transport Controls */}
              <div className="flex items-center justify-between sm:justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    playUiSfx('toggle');
                    updatePreferences({ shuffleEnabled: !preferences.shuffleEnabled });
                  }}
                  title="Orden aleatorio"
                  aria-label="Alternar aleatorio"
                  className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-colors ${
                    preferences.shuffleEnabled
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Shuffle className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    playUiSfx('click');
                    void playPrev();
                  }}
                  aria-label="Anterior"
                  className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                >
                  <SkipBack className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    playUiSfx('toggle');
                    void togglePlayPause();
                  }}
                  aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                  className="px-4 h-9 rounded-xl liquid-btn-primary inline-flex items-center gap-1.5 text-xs font-semibold"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-4 h-4" />
                      <span>Pausar</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>Reproducir</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    playUiSfx('click');
                    void playNext();
                  }}
                  aria-label="Siguiente"
                  className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                >
                  <SkipForward className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={cycleRepeat}
                  title={`Repetición: ${preferences.repeatMode}`}
                  aria-label="Cambiar modo de repetición"
                  className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-colors ${
                    preferences.repeatMode !== 'OFF'
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  {preferences.repeatMode === 'ONE' ? (
                    <Repeat1 className="w-4 h-4" />
                  ) : (
                    <Repeat className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Seek Timeline + Music Master Volume */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center pt-1">
              <div className="sm:col-span-7 flex items-center gap-2.5">
                <span className="font-mono text-[11px] tabular-nums text-slate-500 w-9">
                  {formatTimeMMSS(currentTimeSec)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, durationSec)}
                  value={Math.min(currentTimeSec, durationSec)}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  aria-label="Posición de la pista"
                  className="flex-1 accent-blue-600 cursor-pointer"
                />
                <span className="font-mono text-[11px] tabular-nums text-slate-500 w-9 text-right">
                  {formatTimeMMSS(durationSec)}
                </span>
              </div>

              <div className="sm:col-span-5 flex items-center gap-2.5">
                {preferences.musicVolume === 0 ? (
                  <VolumeX className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <Volume2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                )}
                <span className="text-[11px] text-slate-500 shrink-0">Música</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={preferences.musicVolume}
                  onChange={(e) => updatePreferences({ musicVolume: Number(e.target.value) })}
                  aria-label="Volumen de la música"
                  className="flex-1 accent-blue-600 cursor-pointer"
                />
                <span className="font-mono text-xs tabular-nums text-slate-500 w-9 text-right">
                  {preferences.musicVolume}%
                </span>
              </div>
            </div>
          </div>

          {/* Studio Sub-Navigation */}
          <div className="flex items-center gap-1.5 border-b border-slate-200/70 dark:border-slate-800 pb-3 overflow-x-auto">
            <button
              type="button"
              onClick={() => setTab('library')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === 'library'
                  ? 'liquid-btn-primary text-white'
                  : 'ms-surface-inset text-slate-600 dark:text-slate-300'
              }`}
            >
              <ListMusic className="w-3.5 h-3.5" />
              <span>Música y Modos ({tracks.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('ambient')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === 'ambient'
                  ? 'liquid-btn-primary text-white'
                  : 'ms-surface-inset text-slate-600 dark:text-slate-300'
              }`}
            >
              <CloudRain className="w-3.5 h-3.5" />
              <span>
                Mezclador Pro{activeAmbientCount > 0 ? ` (${activeAmbientCount} activas)` : ' (14)'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab('spotify')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === 'spotify'
                  ? 'liquid-btn-primary text-white'
                  : 'ms-surface-inset text-slate-600 dark:text-slate-300'
              }`}
            >
              <Music2 className="w-3.5 h-3.5 text-emerald-500" />
              <span>Mis listas ({importedPlaylists.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === 'settings'
                  ? 'liquid-btn-primary text-white'
                  : 'ms-surface-inset text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Ecualizador, Temporizador y Voz</span>
            </button>
          </div>

          {/* ==================== TAB 1: MUSIC & QUICK START ==================== */}
          {tab === 'library' && (
            <div className="space-y-5 max-h-[54vh] overflow-y-auto pr-1">
              {/* Quick Start in 1 Click */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Empezar en 1 clic según tu objetivo
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    Ajusta música + ambiente al instante
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                  {QUICK_STUDY_MODES.map((mode) => {
                    const isActive =
                      currentPlaylist?.slug === mode.playlistSlug &&
                      currentTrack?.slug === mode.trackSlug &&
                      isPlaying;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => {
                          playUiSfx('complete');
                          void activateQuickMode(mode);
                          showToast(`Modo "${mode.title}" activado.`, 'success');
                        }}
                        className={`rounded-2xl border p-3 text-left transition-all ${
                          isActive
                            ? 'border-blue-500 bg-blue-50/75 dark:bg-blue-950/35'
                            : 'border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                            {mode.title}
                          </span>
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: mode.accent }}
                          />
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
                          {mode.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Playlists */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Listas diseñadas para estudiar ({playlists.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {playlists.map((pl) => {
                    const active = currentPlaylist?.slug === pl.slug && isPlaying;
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => {
                          playUiSfx('click');
                          void playPlaylist(pl.slug);
                        }}
                        className={`rounded-2xl border p-3.5 text-left transition-all ${
                          active
                            ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/35'
                            : 'border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {pl.title}
                          </span>
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: pl.accentColor }}
                          />
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                          {pl.description}
                        </p>
                        <p className="mt-2 text-[11px] font-medium text-blue-600 dark:text-blue-400 tabular-nums">
                          {pl.category} · {pl.trackSlugs.length} pistas
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Full Searchable Catalog */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Catálogo completo ({visibleTracks.length})
                  </h3>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={trackSearch}
                      onChange={(e) => setTrackSearch(e.target.value)}
                      placeholder="Buscar música o estilo..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        selectedCategory === cat
                          ? 'bg-slate-900 text-white dark:bg-blue-600'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800">
                  {visibleTracks.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-slate-500">
                      No hay pistas que coincidan con tu búsqueda.
                    </p>
                  ) : (
                    visibleTracks.map((track) => {
                      const isCurrent = currentTrack?.slug === track.slug;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => {
                            playUiSfx('click');
                            if (isCurrent && isPlaying) {
                              void togglePlayPause();
                            } else {
                              void playTrack(track.slug, null);
                            }
                          }}
                          className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                            isCurrent
                              ? 'bg-blue-50/60 dark:bg-blue-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                isCurrent && isPlaying
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {isCurrent && isPlaying ? (
                                <Pause className="w-3.5 h-3.5" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                {track.title}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                                {track.category} · {track.artist}
                                {track.bpm ? ` · ${track.bpm} BPM` : ''} ·{' '}
                                {track.recommendedMode === 'focus'
                                  ? 'Enfoque profundo'
                                  : track.recommendedMode === 'rest'
                                  ? 'Relajación'
                                  : 'Estudio continuo'}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono text-xs tabular-nums text-slate-500 shrink-0">
                            {formatTimeMMSS(track.durationSeconds || 240)}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ==================== TAB 2: PRO MIXER & SAVED COMBINATIONS ==================== */}
          {tab === 'ambient' && (
            <div className="space-y-5 max-h-[54vh] overflow-y-auto pr-1">
              {/* Save & Load Combinations Section */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4 bg-slate-50/60 dark:bg-slate-950/40">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <BookmarkCheck className="w-4 h-4 text-blue-600" />
                      <span>Mis Combinaciones Guardadas ({preferences.savedPresetsJson.length})</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Guarda tu mezcla exacta de sonidos ambientales, volúmenes y ecualizador para usarla cuando quieras.
                    </p>
                  </div>
                  {activeAmbientCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSoloAmbientSlug(null);
                        updatePreferences({ ambientMixJson: {} });
                      }}
                      className="text-xs font-semibold text-red-600 hover:underline self-start sm:self-center shrink-0"
                    >
                      Silenciar ambiente
                    </button>
                  )}
                </div>

                {/* Save Form */}
                <form onSubmit={handleSavePreset} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Nombre de esta mezcla (ej. Repaso bajo lluvia)"
                    maxLength={60}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-300 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={includeMusicInPreset}
                      onChange={(e) => setIncludeMusicInPreset(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>Incluir pista actual</span>
                  </label>
                  <button
                    type="submit"
                    disabled={savingPreset}
                    className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    <span>{savingPreset ? 'Guardando...' : 'Guardar mezcla'}</span>
                  </button>
                </form>

                {/* User's Saved Presets List */}
                {preferences.savedPresetsJson.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {preferences.savedPresetsJson.map((preset) => {
                      const layersUsed = Object.keys(preset.ambientMix || {}).length;
                      return (
                        <div
                          key={preset.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              playUiSfx('complete');
                              void applyAmbientPreset(preset);
                              showToast(`Combinación "${preset.name}" cargada.`, 'success');
                            }}
                            className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                          >
                            <span className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                              <Sparkles className="w-4 h-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate notranslate" translate="no">
                                {preset.name}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate tabular-nums">
                                {layersUsed} {layersUsed === 1 ? 'capa' : 'capas'} · EQ{' '}
                                {EQ_PROFILES[preset.eqPreset]?.label || 'Equilibrado'}
                                {preset.trackSlug ? ' · Con pista' : ''}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                playUiSfx('toggle');
                                void updateCustomPreset(preset.id);
                                showToast(`"${preset.name}" actualizada con tus controles actuales.`, 'success');
                              }}
                              title="Sobrescribir con mezcla actual"
                              aria-label={`Actualizar ${preset.name}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                playUiSfx('click');
                                void deleteCustomPreset(preset.id);
                              }}
                              title="Eliminar combinación"
                              aria-label={`Eliminar ${preset.name}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Ready-to-use Pro Presets */}
                <div className="space-y-1.5 pt-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Combinaciones Pro listas para 1 clic
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {BUILTIN_PRO_PRESETS.map((pro) => (
                      <button
                        key={pro.id}
                        type="button"
                        onClick={() => {
                          playUiSfx('toggle');
                          void applyAmbientPreset(pro);
                          showToast(`Mezcla "${pro.name}" activada.`, 'success');
                        }}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 dark:hover:border-blue-600 p-2.5 text-left transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-blue-600 dark:text-blue-400 shrink-0">
                            {renderLayerIcon(pro.icon, 'w-3.5 h-3.5')}
                          </span>
                          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {pro.name}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
                          {pro.description}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Master Ambient Level + Category Tabs */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3">
                <div className="flex items-center gap-2.5 flex-1">
                  <Volume2 className="w-4 h-4 text-blue-600 shrink-0" />
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                    Volumen General Ambiente
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={preferences.masterAmbientVolume}
                    onChange={(e) => updatePreferences({ masterAmbientVolume: Number(e.target.value) })}
                    aria-label="Volumen general de sonidos ambientales"
                    className="flex-1 accent-blue-600 cursor-pointer"
                  />
                  <span className="font-mono text-xs tabular-nums text-slate-500 w-9 text-right">
                    {preferences.masterAmbientVolume}%
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'all', label: `Todos (${AMBIENT_LAYERS.length})` },
                      { id: 'weather', label: 'Clima y Agua' },
                      { id: 'spaces', label: 'Espacios' },
                      { id: 'neuro', label: 'Neuro-Focus' },
                    ] as Array<{ id: MixerCategoryFilter; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setMixerFilter(f.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        mixerFilter === f.id
                          ? 'bg-slate-900 text-white dark:bg-blue-600'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {soloAmbientSlug && (
                <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="text-blue-900 dark:text-blue-200">
                    Escuchando en <strong>Modo Solo</strong>:{' '}
                    {AMBIENT_LAYERS.find((l) => l.slug === soloAmbientSlug)?.label || soloAmbientSlug}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSoloAmbientSlug(null)}
                    className="font-semibold text-blue-700 dark:text-blue-300 hover:underline"
                  >
                    Quitar Solo
                  </button>
                </div>
              )}

              {/* 14 Ambient Channel Strips */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {visibleLayers.map((layer) => {
                  const val = Number(preferences.ambientMixJson?.[layer.slug] || 0);
                  const isSolo = soloAmbientSlug === layer.slug;
                  const isActive = val > 0 && (!soloAmbientSlug || isSolo);

                  return (
                    <div
                      key={layer.slug}
                      className={`rounded-2xl border p-3.5 space-y-2 transition-colors ${
                        isActive
                          ? 'border-blue-400/80 dark:border-blue-600/70 bg-blue-50/40 dark:bg-blue-950/20'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                              isActive
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {renderLayerIcon(layer.defaultIcon, 'w-4 h-4')}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {layer.label}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {layer.shortDesc}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {val > 0 && (
                            <button
                              type="button"
                              onClick={() => setSoloAmbientSlug(isSolo ? null : layer.slug)}
                              title="Escuchar solo esta capa"
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                                isSolo
                                  ? 'bg-amber-500 text-white'
                                  : 'border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              SOLO
                            </button>
                          )}
                          <span className="font-mono text-xs tabular-nums text-blue-600 dark:text-blue-400 w-10 text-right">
                            {val > 0 ? `${val}%` : 'Off'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-0.5">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={val}
                          onChange={(e) => setAmbientLevel(layer.slug, Number(e.target.value))}
                          aria-label={`Nivel de ${layer.label}`}
                          className="flex-1 accent-blue-600 cursor-pointer"
                        />
                        {val > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              if (isSolo) setSoloAmbientSlug(null);
                              setAmbientLevel(layer.slug, 0);
                            }}
                            aria-label={`Apagar ${layer.label}`}
                            className="p-1 rounded-lg text-slate-400 hover:text-red-500"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== TAB 2B: SPOTIFY "MIS LISTAS" ==================== */}
          {tab === 'spotify' && (
            <div className="space-y-4 max-h-[54vh] overflow-y-auto pr-1">
              <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/45 dark:bg-emerald-950/20 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Music2 className="w-4 h-4 text-emerald-600" />
                      <span>Importar listas desde Spotify</span>
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Organiza tus playlists por asignatura o enfoque y úsalas con MyStudent AI para planificar sesiones. La música de Spotify se abre directamente en Spotify.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={spotifyBusy}
                    onClick={() => void handleLoadRemoteSpotifyFromPlayer()}
                    className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {spotifyBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Ver mis playlists de Spotify</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Select
                    value={spotifyImportCat}
                    onChange={setSpotifyImportCat}
                    className="min-w-[140px]"
                    options={[
                      { value: 'estudio', label: 'Estudio' },
                      { value: 'concentracion', label: 'Concentración' },
                      { value: 'repaso', label: 'Repaso' },
                      { value: 'relajacion', label: 'Relajación' },
                    ]}
                  />
                  <input
                    type="text"
                    value={spotifyImportInput}
                    onChange={(e) => setSpotifyImportInput(e.target.value)}
                    placeholder="Pega enlace de playlist pública de Spotify..."
                    className="flex-1 min-w-[200px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={!spotifyImportInput.trim() || spotifyBusy}
                    onClick={() => void handleImportSpotifyFromPlayer(spotifyImportInput)}
                    className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    Importar enlace
                  </button>
                </div>

                {remoteSpotifyList.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 max-h-44 overflow-y-auto">
                    {remoteSpotifyList.map((pl) => (
                      <div
                        key={pl.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-medium text-slate-900 dark:text-white truncate notranslate" translate="no">
                          {pl.name}
                        </span>
                        <button
                          type="button"
                          disabled={spotifyBusy}
                          onClick={() => void handleImportSpotifyFromPlayer(pl.id)}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white shrink-0"
                        >
                          Importar ({pl.trackCount})
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Search & Sort for Saved Playlists */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={spotifySearch}
                    onChange={(e) => setSpotifySearch(e.target.value)}
                    placeholder="Buscar en Mis listas o canciones..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <Select
                  value={spotifySort}
                  onChange={(v) => setSpotifySort(v as 'recent' | 'title' | 'tracks')}
                  className="min-w-[155px]"
                  options={[
                    { value: 'recent', label: 'Más recientes' },
                    { value: 'title', label: 'Por nombre' },
                    { value: 'tracks', label: 'Más canciones' },
                  ]}
                />
              </div>

              {loadingSpotify ? (
                <p className="text-xs text-slate-400 py-6 text-center">Cargando Mis listas...</p>
              ) : filteredSpotifyPlaylists.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
                  Aún no has importado playlists desde Spotify. Conecta tu cuenta o pega un enlace público arriba.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredSpotifyPlaylists.map((pl) => {
                    const isExpanded = expandedPlaylistId === pl.id;
                    const isDeleting = confirmDeletePlId === pl.id;
                    return (
                      <div
                        key={pl.id}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/75 p-3.5 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            {pl.coverUrl ? (
                              <img
                                src={pl.coverUrl}
                                alt=""
                                className="w-12 h-12 rounded-xl object-cover shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                                <Music2 className="w-5 h-5" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900 dark:text-white truncate notranslate" translate="no">
                                {pl.title}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                <span className="notranslate" translate="no">{pl.ownerName}</span> · {pl.trackCount} canciones
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <Select
                              value={pl.category || 'estudio'}
                              onChange={(val) => void handleUpdateSpotifyCategory(pl.id, val)}
                              className="min-w-[135px]"
                              options={[
                                { value: 'estudio', label: 'Estudio' },
                                { value: 'concentracion', label: 'Concentración' },
                                { value: 'repaso', label: 'Repaso' },
                                { value: 'relajacion', label: 'Relajación' },
                              ]}
                            />
                            <button
                              type="button"
                              disabled={spotifyBusy}
                              onClick={() => void handleImportSpotifyFromPlayer(pl.externalPlaylistId)}
                              title="Actualizar canciones"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                            {pl.externalUrl && (
                              <a
                                href={pl.externalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Abrir en Spotify"
                                className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePlId(isDeleting ? null : pl.id)}
                              title="Eliminar lista"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {isDeleting && (
                          <div className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                            <span className="text-red-700 dark:text-red-300">
                              ¿Eliminar esta lista de Mis listas?
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePlId(null)}
                                className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteSpotifyPlaylist(pl.id)}
                                className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-semibold"
                              >
                                Eliminar
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setExpandedPlaylistId(isExpanded ? null : pl.id)}
                            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            {isExpanded ? 'Ocultar canciones' : `Ver canciones (${pl.tracks.length})`}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              try {
                                sessionStorage.setItem(
                                  'mystudent_ai_launch',
                                  JSON.stringify({
                                    tool: 'study_plan',
                                    spotifyPlaylistId: pl.id,
                                    prompt: `Sugiere un plan de bloques de estudio adaptado al ritmo de mi lista "${pl.title}".`,
                                  })
                                );
                              } catch {
                                // ignore storage errors
                              }
                              setDrawerOpen(false);
                              window.dispatchEvent(
                                new CustomEvent('mystudent:navigate', {
                                  detail: { route: 'ai' },
                                })
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-xl bg-blue-600/10 text-blue-700 dark:text-blue-300 px-3 py-1.5 text-xs font-semibold hover:bg-blue-600/20"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Crear plan de estudio con IA</span>
                          </button>
                        </div>

                        {isExpanded && pl.tracks.length > 0 && (
                          <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-100 dark:border-slate-800 max-h-48 overflow-y-auto text-xs">
                            {pl.tracks.map((tr, idx) => (
                              <div key={tr.id} className="px-3 py-2 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-medium text-slate-900 dark:text-white truncate notranslate" translate="no">
                                    {idx + 1}. {tr.title}
                                  </p>
                                  <p className="text-[11px] text-slate-500 truncate notranslate" translate="no">
                                    {tr.artists}
                                    {tr.album ? ` · ${tr.album}` : ''}
                                  </p>
                                </div>
                                <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                                  {formatTimeMMSS(Math.round((tr.durationMs || 0) / 1000))}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 3: EQ, SLEEP TIMER, VOICE & SFX ==================== */}
          {tab === 'settings' && (
            <div className="space-y-4 max-h-[54vh] overflow-y-auto pr-1">
              {/* Sleep / Study Auto-Fade Timer */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <Timer className="w-4 h-4 text-blue-600" />
                      <span>Temporizador de apagado suave</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Atenúa la música y los sonidos suavemente al acabar tu bloque de estudio o antes de dormir.
                    </p>
                  </div>
                  {sleepTimerRemainingSec !== null && (
                    <span className="font-mono text-sm font-bold tabular-nums text-blue-600 dark:text-blue-400">
                      {formatTimeMMSS(sleepTimerRemainingSec)}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {[null, 15, 25, 45, 60, 90].map((mins) => {
                    const active = sleepTimerMinutes === mins;
                    return (
                      <button
                        key={String(mins)}
                        type="button"
                        onClick={() => {
                          playUiSfx('toggle');
                          setSleepTimerMinutes(mins);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                          active
                            ? 'border-blue-500 bg-blue-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {mins === null ? 'Apagado' : `${mins} min`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Acoustic EQ Profiles */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Perfil acústico / Ecualizador inteligente
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ajusta la calidez y claridad de la música en tiempo real según tus auriculares o altavoces.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {(Object.keys(EQ_PROFILES) as EqPresetId[]).map((eqKey) => {
                    const prof = EQ_PROFILES[eqKey];
                    const selected = preferences.eqPreset === eqKey;
                    return (
                      <button
                        key={eqKey}
                        type="button"
                        onClick={() => {
                          playUiSfx('toggle');
                          updatePreferences({ eqPreset: eqKey });
                        }}
                        className={`rounded-xl border p-3 text-left transition-colors ${
                          selected
                            ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          {prof.label}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                          {prof.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Voice Coexistence */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Coexistencia con llamadas de voz en Study Rooms
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        id: 'DUCK',
                        title: 'Atenuar música',
                        desc: 'Baja el volumen suavemente mientras hablas.',
                      },
                      {
                        id: 'PAUSE',
                        title: 'Pausar automáticamente',
                        desc: 'Pausa el audio al entrar y lo retoma al salir.',
                      },
                      {
                        id: 'INDEPENDENT',
                        title: 'Mantener volumen',
                        desc: 'No modifica tu volumen al activar la voz.',
                      },
                    ] as Array<{ id: VoiceCoexistenceMode; title: string; desc: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        playUiSfx('toggle');
                        updatePreferences({ voiceCoexistenceMode: opt.id });
                      }}
                      className={`rounded-xl border p-3 text-left transition-colors ${
                        preferences.voiceCoexistenceMode === opt.id
                          ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {opt.title}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {opt.desc}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Sincronizar música con sesiones de estudio Pomodoro
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Inicia la reproducción al comenzar tu sesión de estudio y la pausa al terminar.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.autoSyncPomodoro}
                  onChange={(e) => {
                    playUiSfx('toggle');
                    updatePreferences({ autoSyncPomodoro: e.target.checked });
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
              </label>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      Sonidos sutiles de interfaz (SFX)
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Confirmaciones limpias al completar tareas, logros o sesiones.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.sfxEnabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      updatePreferences({ sfxEnabled: next });
                      if (next) setTimeout(() => playUiSfx('complete'), 40);
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-500 w-24 shrink-0">Volumen SFX</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    disabled={!preferences.sfxEnabled}
                    value={preferences.sfxVolume}
                    onChange={(e) => updatePreferences({ sfxVolume: Number(e.target.value) })}
                    aria-label="Volumen de efectos de sonido"
                    className="flex-1 accent-blue-600 disabled:opacity-40"
                  />
                  <span className="font-mono text-xs tabular-nums text-slate-500 w-10 text-right">
                    {preferences.sfxVolume}%
                  </span>
                  <button
                    type="button"
                    onClick={() => playUiSfx('achievement')}
                    disabled={!preferences.sfxEnabled}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    <span>Probar</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
