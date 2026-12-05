import { useMemo, useState } from 'react';
import {
  CloudRain,
  Disc3,
  Headphones,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AMBIENT_LAYERS,
  useGlobalAudio,
  type AudioRepeatMode,
  type VoiceCoexistenceMode,
} from '../../contexts/GlobalAudioContext.tsx';
import { Modal } from '../ui/Modal.tsx';
import { playUiSfx } from '../../services/sfx.ts';

type AudioStudioTab = 'library' | 'ambient' | 'settings';

export function GlobalAudioPlayer() {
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
    togglePlayPause,
    playTrack,
    playPlaylist,
    playNext,
    playPrev,
    stopAllAudio,
    updatePreferences,
    setAmbientLevel,
  } = useGlobalAudio();

  const [tab, setTab] = useState<AudioStudioTab>('library');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todas');

  const categories = useMemo(() => {
    const cats = Array.from(new Set(tracks.map((t) => t.category)));
    return ['Todas', ...cats];
  }, [tracks]);

  const visibleTracks = useMemo(() => {
    if (selectedCategory === 'Todas') return tracks;
    return tracks.filter((t) => t.category === selectedCategory);
  }, [tracks, selectedCategory]);

  const activeAmbientCount = Object.values(preferences.ambientMixJson || {}).filter(
    (v) => Number(v) > 0
  ).length;

  const showFloatingMini = hasActiveSession || activeAmbientCount > 0;

  const cycleRepeat = () => {
    const order: AudioRepeatMode[] = ['ALL', 'ONE', 'OFF'];
    const next = order[(order.indexOf(preferences.repeatMode) + 1) % order.length];
    playUiSfx('toggle');
    updatePreferences({ repeatMode: next });
  };

  return (
    <>
      {/* Subtle Persistent Floating Mini-Player when audio or ambient soundscape is active */}
      {showFloatingMini && !drawerOpen && (
        <div
          role="region"
          aria-label="Reproductor de música de estudio"
          className="fixed bottom-20 left-3 lg:bottom-4 lg:left-[256px] z-30 w-[calc(100%-1.5rem)] sm:w-[320px] rounded-2xl glass-floating border border-blue-200/75 dark:border-slate-700/80 px-3 py-2.5 shadow-[0_14px_34px_rgba(15,23,42,0.14)] backdrop-blur-2xl"
        >
          <div className="flex items-center justify-between gap-2.5">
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
                <Disc3 className={`w-4 h-4 ${isPlaying ? 'animate-spin' : ''}`} style={{ animationDuration: '6s' }} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {currentTrack?.title || 'Audio de Estudio'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {pausedByVoice
                    ? 'En pausa durante llamada de voz'
                    : isDuckingForVoice
                    ? 'Volumen atenuado por llamada'
                    : currentPlaylist
                    ? `${currentPlaylist.title}${activeAmbientCount > 0 ? ` · +${activeAmbientCount} ambiente` : ''}`
                    : currentTrack?.category || 'MyStudent Sound'}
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
                className="w-8 h-8 rounded-xl glass-control flex items-center justify-center text-slate-600 dark:text-slate-300"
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
                className="w-8 h-8 rounded-xl glass-control flex items-center justify-center text-slate-600 dark:text-slate-300"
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

      {/* Full Interactive Audio & Focus Soundscapes Studio */}
      <Modal
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Música de Estudio y Paisajes Sonoros"
        subtitle="Audio persistente sin copyright ni distracciones mientras navegas por MyStudent"
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-5">
          {/* Active Player Banner */}
          <div className="rounded-2xl border border-blue-200/70 dark:border-slate-800 bg-blue-50/55 dark:bg-slate-950/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                    isPlaying
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-blue-600'
                  }`}
                >
                  <Headphones className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                    {currentTrack?.title || 'Selecciona una pista'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {currentTrack?.artist || 'MyStudent Sound Lab'} · {currentTrack?.category || 'Focus'}
                    {currentPlaylist ? ` · Lista: ${currentPlaylist.title}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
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
                  onClick={() => void playPrev()}
                  aria-label="Anterior"
                  className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                >
                  <SkipBack className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => void togglePlayPause()}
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
                  onClick={() => void playNext()}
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

            <div className="flex items-center gap-3 pt-1">
              {preferences.musicVolume === 0 ? (
                <VolumeX className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <Volume2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              )}
              <input
                type="range"
                min={0}
                max={100}
                value={preferences.musicVolume}
                onChange={(e) => updatePreferences({ musicVolume: Number(e.target.value) })}
                aria-label="Volumen de la música"
                className="flex-1 accent-blue-600"
              />
              <span className="font-mono text-xs tabular-nums text-slate-500 w-10 text-right">
                {preferences.musicVolume}%
              </span>
            </div>
          </div>

          {/* Studio Sub-Navigation */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/70 dark:border-slate-800 pb-3">
            <button
              type="button"
              onClick={() => setTab('library')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'library'
                  ? 'liquid-btn-primary text-white'
                  : 'glass-control text-slate-600 dark:text-slate-300'
              }`}
            >
              <ListMusic className="w-3.5 h-3.5" />
              <span>Biblioteca y Playlists</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('ambient')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'ambient'
                  ? 'liquid-btn-primary text-white'
                  : 'glass-control text-slate-600 dark:text-slate-300'
              }`}
            >
              <CloudRain className="w-3.5 h-3.5" />
              <span>Mezclador ambiente{activeAmbientCount > 0 ? ` (${activeAmbientCount})` : ''}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'settings'
                  ? 'liquid-btn-primary text-white'
                  : 'glass-control text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Voz, Pomodoro y SFX</span>
            </button>
          </div>

          {/* TAB 1: LIBRARY & PLAYLISTS */}
          {tab === 'library' && (
            <div className="space-y-5 max-h-[52vh] overflow-y-auto pr-1">
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Listas diseñadas para estudiar
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Catálogo completo ({visibleTracks.length})
                  </h3>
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
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800">
                  {visibleTracks.map((track) => {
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
                        <span className="text-[11px] text-slate-400 shrink-0 hidden sm:inline">
                          Bucle continuo
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: AMBIENT MIXER */}
          {tab === 'ambient' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Combina sonidos ambientales suaves por encima de tu música o úsalos por separado para aislarte mientras estudias.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {AMBIENT_LAYERS.map((layer) => {
                  const val = Number(preferences.ambientMixJson?.[layer.slug] || 0);
                  return (
                    <div
                      key={layer.slug}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-slate-900 dark:text-white">
                          {layer.label}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-blue-600 dark:text-blue-400">
                          {val > 0 ? `${val}%` : 'Apagado'}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={val}
                        onChange={(e) => setAmbientLevel(layer.slug, Number(e.target.value))}
                        aria-label={`Nivel de ${layer.label}`}
                        className="w-full accent-blue-600"
                      />
                    </div>
                  );
                })}
              </div>

              {activeAmbientCount > 0 && (
                <button
                  type="button"
                  onClick={() => updatePreferences({ ambientMixJson: {} })}
                  className="text-xs font-semibold text-red-600 hover:underline"
                >
                  Silenciar todas las capas ambientales
                </button>
              )}
            </div>
          )}

          {/* TAB 3: VOICE COEXISTENCE, POMODORO & SFX */}
          {tab === 'settings' && (
            <div className="space-y-4">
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
                        desc: 'Pausa la música al entrar y la retoma al salir.',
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
                    Sincronizar música con sesiones de estudio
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
