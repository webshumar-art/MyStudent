import React, { Suspense, lazy } from 'react';
import { Maximize2, Mic, MicOff, PhoneOff } from 'lucide-react';
import { useVoiceMode } from './VoiceProvider.tsx';
import { VoiceOrb } from './components/VoiceOrb.tsx';

const VoiceModalBody = lazy(() =>
  import('./components/VoiceModalBody.tsx').then((m) => ({ default: m.VoiceModalBody }))
);

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function VoiceOverlay() {
  const {
    isModalOpen,
    isMinimized,
    isSessionActive,
    uiState,
    micEnabled,
    micLevel,
    outputLevel,
    elapsedSeconds,
    contextSnapshot,
    expandVoice,
    toggleMic,
    endSession,
  } = useVoiceMode();

  const onGamesRoute = contextSnapshot.route === 'games';
  const dockSurface = onGamesRoute
    ? 'bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 shadow-xl'
    : 'ms-spotlight-glass border border-blue-200/80 dark:border-slate-700/80';

  return (
    <>
      {isMinimized && isSessionActive && !isModalOpen && (
        <div
          role="region"
          aria-label="Sesión activa de MyStudent Voice"
          className={`fixed bottom-[72px] inset-x-3 lg:inset-x-auto lg:bottom-5 lg:right-5 lg:w-[330px] z-40 rounded-2xl ${dockSurface} px-3 py-2 flex items-center justify-between gap-2.5`}
        >
          <button
            type="button"
            onClick={expandVoice}
            className="flex items-center gap-2.5 min-w-0 text-left flex-1"
          >
            <VoiceOrb
              state={uiState}
              micLevel={micLevel}
              outputLevel={outputLevel}
              compact
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                MyStudent Voice
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                {uiState === 'speaking'
                  ? 'Hablando…'
                  : uiState === 'thinking'
                  ? 'Pensando…'
                  : 'Escuchando'}{' '}
                · {formatClock(elapsedSeconds)}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void toggleMic()}
              aria-label={micEnabled ? 'Silenciar micrófono' : 'Activar micrófono'}
              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                micEnabled
                  ? 'bg-blue-600 text-white'
                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800'
              }`}
            >
              {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={expandVoice}
              aria-label="Abrir panel de voz"
              className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
            >
              <Maximize2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => void endSession()}
              aria-label="Finalizar sesión de voz"
              className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white flex items-center justify-center transition-colors"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {isModalOpen && (
        <Suspense fallback={null}>
          <VoiceModalBody />
        </Suspense>
      )}
    </>
  );
}
