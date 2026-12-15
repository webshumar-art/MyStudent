import React from 'react';
import type { VoiceUiState } from '../types.ts';

const BAR_WEIGHTS = [0.35, 0.55, 0.78, 0.95, 1.0, 0.88, 1.0, 0.92, 0.72, 0.52, 0.36];

export function VoiceVisualizer({
  state,
  micLevel,
  outputLevel,
}: {
  state: VoiceUiState;
  micLevel: number;
  outputLevel: number;
}) {
  const activeEnergy =
    state === 'speaking'
      ? Math.max(0.18, outputLevel)
      : state === 'listening'
      ? Math.max(0.12, micLevel)
      : state === 'thinking' || state === 'connecting'
      ? 0.25
      : 0.06;

  const barTone =
    state === 'speaking'
      ? 'bg-emerald-500 dark:bg-emerald-400'
      : state === 'error'
      ? 'bg-rose-500'
      : state === 'thinking'
      ? 'bg-indigo-500 dark:bg-indigo-400'
      : 'bg-blue-600 dark:bg-blue-400';

  return (
    <div
      className="h-9 flex items-center justify-center gap-1.5 px-3"
      role="img"
      aria-label={`Indicador de nivel de audio: ${state}`}
    >
      {BAR_WEIGHTS.map((weight, idx) => {
        const heightPx = Math.round(6 + activeEnergy * weight * 26);
        return (
          <span
            key={idx}
            className={`w-1.5 rounded-full transition-[height] duration-100 motion-reduce:transition-none ${barTone}`}
            style={{ height: `${heightPx}px` }}
          />
        );
      })}
    </div>
  );
}
