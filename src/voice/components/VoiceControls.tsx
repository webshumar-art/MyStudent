import React from 'react';
import {
  Hand,
  Languages,
  Mic,
  MicOff,
  PhoneOff,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Select } from '../../components/ui/FormControls.tsx';
import type {
  VoiceContextSnapshot,
  VoiceInputMode,
  VoicePreferencesState,
  VoiceUiState,
} from '../types.ts';

const PRACTICE_LANGUAGES = [
  { code: 'es', label: 'Español' },
  { code: 'en', label: 'Inglés' },
  { code: 'ca', label: 'Catalán' },
  { code: 'fr', label: 'Francés' },
  { code: 'de', label: 'Alemán' },
];

export function VoiceControls({
  isSessionActive,
  uiState,
  micEnabled,
  pttActive,
  preferences,
  contextSnapshot,
  onStartSession,
  onEndSession,
  onToggleMic,
  onStartPtt,
  onStopPtt,
  onInterrupt,
  onUpdatePreferences,
  onUpdateContext,
}: {
  isSessionActive: boolean;
  uiState: VoiceUiState;
  micEnabled: boolean;
  pttActive: boolean;
  preferences: VoicePreferencesState;
  contextSnapshot: VoiceContextSnapshot;
  onStartSession: () => void;
  onEndSession: () => void;
  onToggleMic: () => void;
  onStartPtt: () => void;
  onStopPtt: () => void;
  onInterrupt: () => void;
  onUpdatePreferences: (patch: Partial<VoicePreferencesState>) => void;
  onUpdateContext: (patch: Partial<VoiceContextSnapshot>) => void;
}) {
  const inputModes: Array<{ id: VoiceInputMode; label: string }> = [
    { id: 'VAD', label: 'Automático (VAD)' },
    { id: 'PUSH_TO_TALK', label: 'Pulsar para hablar' },
    { id: 'CONTINUOUS', label: 'Continuo' },
  ];

  return (
    <div className="space-y-3">
      {/* Primary Call / Mic Controls */}
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        {!isSessionActive ? (
          <button
            type="button"
            onClick={onStartSession}
            className="liquid-btn-primary inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-semibold min-h-[44px]"
          >
            <Mic className="w-4 h-4" />
            <span>Iniciar conversación por voz</span>
          </button>
        ) : preferences.inputMode === 'PUSH_TO_TALK' ? (
          <button
            type="button"
            onPointerDown={onStartPtt}
            onPointerUp={onStopPtt}
            onPointerCancel={onStopPtt}
            onPointerLeave={onStopPtt}
            className={`inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-semibold min-h-[44px] transition-colors select-none ${
              pttActive
                ? 'bg-emerald-600 text-white shadow-md'
                : 'liquid-btn-primary text-white'
            }`}
          >
            <Hand className="w-4 h-4" />
            <span>{pttActive ? 'Suelta para enviar' : 'Mantén pulsado (o Espacio)'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleMic}
            className={`inline-flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-semibold min-h-[44px] transition-colors ${
              micEnabled
                ? 'bg-blue-600 text-white shadow-sm hover:bg-blue-700'
                : 'ms-surface-inset text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
            }`}
          >
            {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            <span>{micEnabled ? 'Micrófono activo' : 'Micrófono silenciado'}</span>
          </button>
        )}

        {isSessionActive && uiState === 'speaking' && (
          <button
            type="button"
            onClick={onInterrupt}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-100"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Interrumpir</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onUpdatePreferences({ autoPlayAudio: !preferences.autoPlayAudio })}
          title={preferences.autoPlayAudio ? 'Silenciar voz del tutor' : 'Activar voz del tutor'}
          aria-label={preferences.autoPlayAudio ? 'Silenciar voz del tutor' : 'Activar voz del tutor'}
          className={`inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2.5 min-h-[44px] text-xs font-medium ${
            preferences.autoPlayAudio
              ? 'ms-surface-inset text-slate-700 dark:text-slate-200'
              : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
          }`}
        >
          {preferences.autoPlayAudio ? (
            <Volume2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          ) : (
            <VolumeX className="w-4 h-4" />
          )}
          <span className="hidden sm:inline">
            {preferences.autoPlayAudio ? 'Audio activo' : 'Solo texto'}
          </span>
        </button>

        {isSessionActive && (
          <button
            type="button"
            onClick={onEndSession}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white transition-colors"
          >
            <PhoneOff className="w-4 h-4" />
            <span>Finalizar</span>
          </button>
        )}
      </div>

      {/* Mode Switcher & Language Practice */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10 text-xs">
        <div className="inline-flex rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/70 dark:bg-slate-900/70 p-0.5 gap-0.5">
          {inputModes.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onUpdatePreferences({ inputMode: m.id })}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                preferences.inputMode === m.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onUpdateContext({
                practiceMode: !contextSnapshot.practiceMode,
                learningLanguage: contextSnapshot.learningLanguage || 'en',
              })
            }
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold border transition-colors ${
              contextSnapshot.practiceMode
                ? 'border-blue-400 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Languages className="w-3.5 h-3.5" />
            <span>Práctica de idioma</span>
          </button>

          {contextSnapshot.practiceMode && (
            <div className="min-w-[130px]">
              <Select
                value={contextSnapshot.learningLanguage || 'en'}
                onChange={(val) => onUpdateContext({ learningLanguage: val })}
                options={PRACTICE_LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
