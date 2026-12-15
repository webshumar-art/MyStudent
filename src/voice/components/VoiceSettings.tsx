import React from 'react';
import { Select } from '../../components/ui/FormControls.tsx';
import type {
  VoiceCapabilities,
  VoicePrebuiltVoice,
  VoicePreferencesState,
  VoiceProviderMode,
  VoiceProviderPreference,
} from '../types.ts';

export function VoiceSettings({
  preferences,
  voices,
  capabilities,
  allowedProviders,
  onUpdate,
}: {
  preferences: VoicePreferencesState;
  voices: VoicePrebuiltVoice[];
  capabilities?: VoiceCapabilities;
  allowedProviders?: VoiceProviderMode[];
  onUpdate: (patch: Partial<VoicePreferencesState>) => void;
}) {
  const rawChoices: Array<{ id: VoiceProviderPreference; label: string; ready: boolean }> = [
    { id: 'auto', label: 'Automático (recomendado)', ready: true },
    {
      id: 'openai_realtime',
      label: 'OpenAI Realtime (WebRTC)',
      ready: Boolean(capabilities?.openaiRealtime),
    },
    {
      id: 'gemini_live',
      label: 'Gemini Live (Streaming bidireccional)',
      ready: Boolean(capabilities?.geminiLive),
    },
    {
      id: 'stt_tts_fallback',
      label: 'Modo estándar (Transcripción + Voz)',
      ready: true,
    },
  ];
  const providerChoices = rawChoices.filter(
    (item) =>
      item.id === 'auto' ||
      !allowedProviders ||
      allowedProviders.includes(item.id as VoiceProviderMode)
  );

  return (
    <div className="space-y-4 text-xs max-h-[340px] overflow-y-auto pr-1">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Select
          label="Voz del tutor"
          value={preferences.preferredVoice}
          onChange={(val) => onUpdate({ preferredVoice: val })}
          options={voices.map((v) => ({ value: v.id, label: v.label }))}
        />

        <Select
          label="Motor de voz en tiempo real"
          value={preferences.preferredProvider}
          onChange={(val) =>
            onUpdate({ preferredProvider: val as VoiceProviderPreference })
          }
          options={providerChoices.map((p) => ({
            value: p.id,
            label: `${p.label}${!p.ready ? ' (No configurado en servidor)' : ''}`,
            disabled: !p.ready,
          }))}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3">
        <label className="space-y-1.5 block">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Velocidad de habla
            </span>
            <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
              {preferences.speechRate.toFixed(2)}x
            </span>
          </div>
          <input
            type="range"
            min={0.8}
            max={1.35}
            step={0.05}
            value={preferences.speechRate}
            onChange={(e) => onUpdate({ speechRate: Number(e.target.value) })}
            className="w-full accent-blue-600"
          />
        </label>

        <label className="space-y-1.5 block">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Sensibilidad de voz (VAD)
            </span>
            <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
              {Math.round(preferences.vadSensitivity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.2}
            max={0.9}
            step={0.05}
            value={preferences.vadSensitivity}
            onChange={(e) => onUpdate({ vadSensitivity: Number(e.target.value) })}
            className="w-full accent-blue-600"
          />
        </label>
      </div>

      <Select
        label="Idioma preferido de conversación"
        value={preferences.languageOverride}
        onChange={(val) => onUpdate({ languageOverride: val })}
        options={[
          { value: 'auto', label: 'Automático (según MyStudent)' },
          { value: 'es', label: 'Español' },
          { value: 'ca', label: 'Catalán' },
          { value: 'en', label: 'Inglés' },
          { value: 'fr', label: 'Francés' },
          { value: 'de', label: 'Alemán' },
        ]}
      />

      <div className="space-y-2 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <div>
            <p className="font-semibold text-slate-800 dark:text-slate-100">
              Reproducción automática de audio
            </p>
            <p className="text-[11px] text-slate-500">
              Escucha las respuestas habladas del tutor automáticamente.
            </p>
          </div>
          <input
            type="checkbox"
            checked={preferences.autoPlayAudio}
            onChange={(e) => onUpdate({ autoPlayAudio: e.target.checked })}
          />
        </label>

        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <div>
            <p className="font-semibold text-slate-800 dark:text-slate-100">
              Supresión de ruido ambiental
            </p>
            <p className="text-[11px] text-slate-500">
              Filtra ruido de fondo del micrófono para mejorar precisión.
            </p>
          </div>
          <input
            type="checkbox"
            checked={preferences.noiseSuppression}
            onChange={(e) => onUpdate({ noiseSuppression: e.target.checked })}
          />
        </label>

        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <div>
            <p className="font-semibold text-slate-800 dark:text-slate-100">
              Guardar transcripciones en mi historial
            </p>
            <p className="text-[11px] text-slate-500">
              Solo almacenamos texto; nunca grabamos archivos de audio sin permiso.
            </p>
          </div>
          <input
            type="checkbox"
            checked={preferences.saveTranscripts}
            onChange={(e) => onUpdate({ saveTranscripts: e.target.checked })}
          />
        </label>
      </div>
    </div>
  );
}
