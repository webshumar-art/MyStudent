import React, { useCallback, useEffect, useState } from 'react';
import { Mic, RefreshCw, Save, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import type {
  VoiceCapabilities,
  VoiceProviderMode,
  VoiceProviderPreference,
} from '../../voice/types.ts';

interface VoiceAdminOverview {
  config: {
    schemaReady: boolean;
    enabled: boolean;
    defaultProvider: VoiceProviderPreference;
    allowedProviders: VoiceProviderMode[];
    maxSessionMinutes: number;
    creditCostPerTurn: number;
    creditCostPerMinute: number;
    allowStudyRoomShared: boolean;
    saveTranscriptsByDefault: boolean;
    retentionDays: number;
    updatedAt: string;
  };
  capabilities: VoiceCapabilities;
  today: {
    sessions: number;
    turns: number;
    creditsCharged: number;
    estimatedCostUsd: number;
  };
  byProvider: Array<{
    providerKey: string;
    turns: number;
    creditsCharged: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  }>;
  recentLogs: Array<{
    id: string;
    sessionId: string | null;
    userId: string | null;
    displayName: string | null;
    providerKey: string;
    eventType: string;
    latencyMs: number;
    errorCode: string;
    errorMessage: string;
    createdAt: string;
  }>;
}

const ALL_PROVIDER_OPTIONS: Array<{ key: VoiceProviderMode; label: string }> = [
  { key: 'openai_realtime', label: 'OpenAI Realtime (WebRTC)' },
  { key: 'gemini_live', label: 'Gemini Live (WebSocket)' },
  { key: 'stt_tts_fallback', label: 'STT + IA + TTS Estándar' },
];

export function AdminVoicePanel() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState<VoiceAdminOverview | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<VoiceAdminOverview>('/api/voice/admin/overview');
      setData(res);
    } catch {
      showToast('No se pudo cargar la configuración de Voice Mode.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ config: VoiceAdminOverview['config'] }>(
        '/api/voice/admin/config',
        {
          method: 'PATCH',
          body: JSON.stringify(data.config),
        }
      );
      setData((prev) => (prev ? { ...prev, config: res.config } : prev));
      showToast('Configuración de Voice Mode guardada.', 'success');
    } catch {
      showToast('No se pudo guardar la configuración de Voice Mode.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleAllowedProvider = (key: VoiceProviderMode) => {
    if (!data) return;
    const set = new Set(data.config.allowedProviders);
    if (set.has(key)) {
      if (set.size <= 1) return;
      set.delete(key);
    } else {
      set.add(key);
    }
    setData({
      ...data,
      config: { ...data.config, allowedProviders: Array.from(set) },
    });
  };

  if (loading) {
    return <LoadingState rows={3} label="Cargando telemetría de Voice Mode..." />;
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
        No se pudo obtener la configuración de Voice Mode.
      </div>
    );
  }

  const { config, capabilities, today, byProvider, recentLogs } = data;

  return (
    <div className="space-y-6 text-xs">
      {/* Capabilities + Today Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-slate-500">Sesiones hoy</p>
          <p className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            {today.sessions}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-slate-500">Turnos de voz hoy</p>
          <p className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            {today.turns}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-slate-500">Créditos consumidos hoy</p>
          <p className="font-display text-2xl font-bold text-blue-600 dark:text-blue-400 tabular-nums mt-1">
            {today.creditsCharged}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-slate-500">Coste estimado hoy</p>
          <p className="font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
            ${today.estimatedCostUsd.toFixed(4)}
          </p>
        </div>
      </div>

      {/* Server Capabilities Readiness (Non-secret booleans) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Estado de proveedores en servidor (sin exposición de claves)</span>
          </h3>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Actualizar</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {[
            { label: 'Gemini Live', ready: capabilities.geminiLive },
            { label: 'OpenAI Realtime', ready: capabilities.openaiRealtime },
            { label: 'Groq Whisper STT', ready: capabilities.groqStt },
            { label: 'Fallback STT/TTS', ready: capabilities.sttTtsFallback },
          ].map((cap) => (
            <div
              key={cap.label}
              className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2.5 flex items-center justify-between"
            >
              <span className="font-medium text-slate-700 dark:text-slate-200">{cap.label}</span>
              <span
                className={`font-semibold ${
                  cap.ready
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {cap.ready ? 'Listo' : 'No config.'}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Policy & Limits Form */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Mic className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Políticas, límites y costes de MyStudent Voice</span>
          </h3>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Guardando...' : 'Guardar configuración'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Select
            label="Proveedor predeterminado"
            value={config.defaultProvider}
            onChange={(val) =>
              setData({
                ...data,
                config: {
                  ...config,
                  defaultProvider: val as VoiceProviderPreference,
                },
              })
            }
            options={[
              { value: 'auto', label: 'Automático (cascada inteligente)' },
              { value: 'openai_realtime', label: 'OpenAI Realtime' },
              { value: 'gemini_live', label: 'Gemini Live' },
              { value: 'stt_tts_fallback', label: 'STT/TTS Estándar' },
            ]}
          />

          <label className="space-y-1 block">
            <span className="font-medium text-slate-700 dark:text-slate-200 block">
              Créditos por turno completado
            </span>
            <input
              type="number"
              min={0}
              max={25}
              value={config.creditCostPerTurn}
              onChange={(e) =>
                setData({
                  ...data,
                  config: { ...config, creditCostPerTurn: Number(e.target.value) },
                })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 tabular-nums"
            />
          </label>

          <label className="space-y-1 block">
            <span className="font-medium text-slate-700 dark:text-slate-200 block">
              Duración máx. sesión (min)
            </span>
            <input
              type="number"
              min={1}
              max={120}
              value={config.maxSessionMinutes}
              onChange={(e) =>
                setData({
                  ...data,
                  config: { ...config, maxSessionMinutes: Number(e.target.value) },
                })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 tabular-nums"
            />
          </label>

          <label className="space-y-1 block">
            <span className="font-medium text-slate-700 dark:text-slate-200 block">
              Retención transcripciones (días)
            </span>
            <input
              type="number"
              min={1}
              max={365}
              value={config.retentionDays}
              onChange={(e) =>
                setData({
                  ...data,
                  config: { ...config, retentionDays: Number(e.target.value) },
                })
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 tabular-nums"
            />
          </label>
        </div>

        <div className="space-y-2 pt-2">
          <p className="font-medium text-slate-700 dark:text-slate-200">Motores permitidos</p>
          <div className="flex flex-wrap gap-3">
            {ALL_PROVIDER_OPTIONS.map((opt) => (
              <label key={opt.key} className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.allowedProviders.includes(opt.key)}
                  onChange={() => toggleAllowedProvider(opt.key)}
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) =>
                setData({ ...data, config: { ...config, enabled: e.target.checked } })
              }
            />
            <span>Voice Mode habilitado globalmente</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.allowStudyRoomShared}
              onChange={(e) =>
                setData({
                  ...data,
                  config: { ...config, allowStudyRoomShared: e.target.checked },
                })
              }
            />
            <span>Permitir modo compartido en Study Rooms</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.saveTranscriptsByDefault}
              onChange={(e) =>
                setData({
                  ...data,
                  config: { ...config, saveTranscriptsByDefault: e.target.checked },
                })
              }
            />
            <span>Guardar transcripciones por defecto</span>
          </label>
        </div>
      </form>

      {/* Usage by Provider & Recent Provider Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h4 className="font-semibold text-slate-900 dark:text-white">Desglose por proveedor</h4>
          {byProvider.length === 0 ? (
            <p className="text-slate-500">Sin turnos de voz registrados todavía.</p>
          ) : (
            <div className="space-y-2">
              {byProvider.map((row) => (
                <div
                  key={row.providerKey}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between"
                >
                  <div>
                    <p className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {row.providerKey}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {row.turns} turnos · {row.inputTokens + row.outputTokens} tokens
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-semibold text-blue-600 dark:text-blue-400">
                      {row.creditsCharged} cr
                    </p>
                    <p className="text-[11px] text-slate-500">${row.estimatedCostUsd.toFixed(4)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h4 className="font-semibold text-slate-900 dark:text-white">Eventos recientes de voz</h4>
          {recentLogs.length === 0 ? (
            <p className="text-slate-500">Sin eventos recientes.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {recentLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {log.providerKey} · {log.eventType}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {new Date(log.createdAt).toLocaleTimeString('es-ES')}
                    </span>
                  </div>
                  {log.errorMessage && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5 truncate">
                      {log.errorCode ? `${log.errorCode}: ` : ''}
                      {log.errorMessage}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
