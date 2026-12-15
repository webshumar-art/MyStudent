import React from 'react';
import { AlertCircle, Loader2, Mic, Pause, Volume2 } from 'lucide-react';
import type { VoiceUiState } from '../types.ts';

const STATE_LABELS: Record<VoiceUiState, { label: string; toneClass: string }> = {
  idle: {
    label: 'Listo para conversar',
    toneClass: 'text-slate-600 dark:text-slate-300',
  },
  connecting: {
    label: 'Conectando canal seguro',
    toneClass: 'text-sky-700 dark:text-sky-300',
  },
  listening: {
    label: 'Escuchando',
    toneClass: 'text-blue-700 dark:text-blue-300',
  },
  thinking: {
    label: 'Pensando respuesta',
    toneClass: 'text-indigo-700 dark:text-indigo-300',
  },
  speaking: {
    label: 'Hablando',
    toneClass: 'text-emerald-700 dark:text-emerald-300',
  },
  interrupted: {
    label: 'Interrumpido · Escuchando',
    toneClass: 'text-amber-700 dark:text-amber-300',
  },
  error: {
    label: 'Error de conexión',
    toneClass: 'text-rose-700 dark:text-rose-300',
  },
};

export function VoiceOrb({
  state,
  micLevel,
  outputLevel,
  compact = false,
}: {
  state: VoiceUiState;
  micLevel: number;
  outputLevel: number;
  compact?: boolean;
}) {
  const energy = state === 'speaking' ? outputLevel : state === 'listening' ? micLevel : 0;
  const scale = 1 + Math.min(0.24, energy * 0.28);
  const meta = STATE_LABELS[state] || STATE_LABELS.idle;

  const orbGradient =
    state === 'speaking'
      ? 'from-emerald-500 via-teal-500 to-sky-500 shadow-[0_18px_40px_-10px_rgba(16,185,129,0.5)]'
      : state === 'thinking'
      ? 'from-indigo-600 via-blue-600 to-cyan-500 shadow-[0_18px_40px_-10px_rgba(79,70,229,0.5)]'
      : state === 'error'
      ? 'from-rose-600 via-red-500 to-orange-500 shadow-[0_18px_40px_-10px_rgba(225,29,72,0.45)]'
      : state === 'listening' || state === 'interrupted'
      ? 'from-blue-600 via-sky-500 to-cyan-400 shadow-[0_18px_40px_-10px_rgba(37,99,235,0.55)]'
      : 'from-slate-600 via-blue-700 to-slate-800 shadow-[0_14px_30px_-12px_rgba(15,23,42,0.35)]';

  const icon =
    state === 'connecting' || state === 'thinking' ? (
      <Loader2 className={`${compact ? 'w-5 h-5' : 'w-8 h-8'} animate-spin text-white`} />
    ) : state === 'speaking' ? (
      <Volume2 className={`${compact ? 'w-5 h-5' : 'w-8 h-8'} text-white`} />
    ) : state === 'error' ? (
      <AlertCircle className={`${compact ? 'w-5 h-5' : 'w-8 h-8'} text-white`} />
    ) : state === 'interrupted' ? (
      <Pause className={`${compact ? 'w-5 h-5' : 'w-8 h-8'} text-white`} />
    ) : (
      <Mic className={`${compact ? 'w-5 h-5' : 'w-8 h-8'} text-white`} />
    );

  if (compact) {
    return (
      <div
        className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${orbGradient} flex items-center justify-center shrink-0 transition-transform duration-150 motion-reduce:transform-none`}
        style={{ transform: `scale(${scale.toFixed(3)})` }}
        aria-hidden="true"
      >
        {icon}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3 select-none">
      <div className="relative flex items-center justify-center w-28 h-28">
        <div
          className="absolute inset-0 rounded-full bg-blue-400/20 dark:bg-sky-400/15 transition-transform duration-150 motion-reduce:transform-none"
          style={{ transform: `scale(${(1 + energy * 0.45).toFixed(3)})` }}
        />
        <div
          className={`relative w-20 h-20 rounded-full bg-gradient-to-br ${orbGradient} flex items-center justify-center border border-white/35 transition-transform duration-150 motion-reduce:transform-none`}
          style={{ transform: `scale(${scale.toFixed(3)})` }}
        >
          {icon}
        </div>
      </div>
      <p className={`text-xs font-semibold tracking-tight ${meta.toneClass}`}>{meta.label}</p>
    </div>
  );
}
