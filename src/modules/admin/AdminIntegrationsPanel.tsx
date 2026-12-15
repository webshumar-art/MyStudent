import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { refreshPublicRuntimeConfig } from '../../lib/supabase.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import type {
  AdminConnectOverview,
  AdminProviderDiagnostic,
  ConnectProvider,
} from '../connect/types.ts';
import type { FullPlatformSettings } from './AdminControlPanels.tsx';

const DEV_APP_ORIGIN = 'https://ais-dev-rel63nd7ilcnplfodtyfwf-674671909343.europe-west2.run.app';
const SHARED_APP_ORIGIN = 'https://ais-pre-rel63nd7ilcnplfodtyfwf-674671909343.europe-west2.run.app';

const MODULE_TOGGLES: Array<{
  key: keyof FullPlatformSettings['modulesEnabled'];
  provider: ConnectProvider;
  label: string;
}> = [
  { key: 'connectGoogleDrive', provider: 'google_drive', label: 'Google Drive' },
  { key: 'connectGoogleDocs', provider: 'google_docs', label: 'Google Docs' },
  { key: 'connectGoogleClassroom', provider: 'google_classroom', label: 'Google Classroom' },
  { key: 'connectSpotify', provider: 'spotify', label: 'Spotify Music Import' },
  { key: 'connectCanva', provider: 'canva', label: 'Canva Connect' },
  { key: 'connectYoutube', provider: 'youtube', label: 'YouTube & Media Analysis' },
];

const PROVIDER_SETUP_GUIDES: Record<
  ConnectProvider,
  {
    title: string;
    steps: string[];
    scopesLabel: string;
  }
> = {
  google_drive: {
    title: 'Google Cloud · Proyecto MyStudent Integrations',
    scopesLabel: 'drive.file, drive.metadata.readonly',
    steps: [
      'En Google Cloud Console selecciona el proyecto independiente «MyStudent Integrations» (nunca el proyecto de Firebase Auth).',
      'Habilita Google Drive API y Google Picker API en APIs y servicios.',
      'En Pantalla de consentimiento OAuth (Externo): si está en modo Testing, añade tu cuenta y las de prueba en Test users.',
      'Crea credenciales Web OAuth 2.0 (GOOGLE_WORKSPACE_CLIENT_ID) con los orígenes JS de Desarrollo y Producción, y una API Key restringida (GOOGLE_WORKSPACE_API_KEY).',
      'Configura GOOGLE_WORKSPACE_PROJECT_ID y GOOGLE_WORKSPACE_PROJECT_NUMBER (numérico, requerido para appId de Google Picker).',
    ],
  },
  google_docs: {
    title: 'Google Docs API · Proyecto MyStudent Integrations',
    scopesLabel: 'documents.readonly',
    steps: [
      'Habilita Google Docs API dentro del mismo proyecto «MyStudent Integrations».',
      'Comparte el mismo Client ID y la misma pantalla de consentimiento que Google Drive.',
      'Añade el scope de solo lectura https://www.googleapis.com/auth/documents.readonly en los permisos de datos de la app.',
    ],
  },
  google_classroom: {
    title: 'Google Classroom API · Proyecto MyStudent Integrations',
    scopesLabel:
      'classroom.courses.readonly, classroom.coursework.me.readonly, classroom.courseworkmaterials.readonly, classroom.announcements.readonly',
    steps: [
      'Habilita Google Classroom API dentro del proyecto «MyStudent Integrations».',
      'Añade los 4 scopes de solo lectura de Classroom en la pantalla de consentimiento OAuth.',
      'Para cuentas en modo Testing, verifica que la cuenta estudiante/profesor esté incluida en Test users.',
    ],
  },
  spotify: {
    title: 'Spotify Developer Dashboard',
    scopesLabel: 'playlist-read-private, playlist-read-collaborative',
    steps: [
      'Abre Spotify for Developers Dashboard y crea o selecciona la app de MyStudent.',
      'Registra exactamente las Redirect URIs de Desarrollo y Producción (/auth/callback/spotify).',
      'Copia Client ID y Client Secret en Settings → Secrets como SPOTIFY_CLIENT_ID y SPOTIFY_CLIENT_SECRET.',
      'En Development Mode, añade los emails de las cuentas reales en User Management antes de probar.',
    ],
  },
  canva: {
    title: 'Canva Developer Portal',
    scopesLabel: 'design:meta:read, design:content:read',
    steps: [
      'Abre Canva Developer Portal y crea la integración con flujo OAuth 2.0 + PKCE (S256).',
      'Registra las Redirect URIs exactas de Desarrollo y Producción (/auth/callback/canva).',
      'Activa exactamente los permisos de lectura design:meta:read y design:content:read.',
      'Guarda CANVA_CLIENT_ID y CANVA_CLIENT_SECRET en Settings → Secrets (nunca en código ni en frontend).',
    ],
  },
  youtube: {
    title: 'YouTube & Media Analysis',
    scopesLabel: 'oEmbed público + transcripción autorizada',
    steps: [
      'Funciona inmediatamente mediante oEmbed público y transcripciones autorizadas sin credenciales obligatorias.',
      'Opcionalmente, añade YOUTUBE_API_KEY en Settings → Secrets para enriquecer metadatos y capítulos.',
    ],
  },
};

function renderStatusPill(diag?: AdminProviderDiagnostic, fallbackConfigured?: boolean) {
  const label =
    diag?.statusLabel ||
    (fallbackConfigured ? 'Configurado' : 'Pendiente de credenciales');

  switch (label) {
    case 'Conectado':
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-3 h-3" />
          <span>Conectado</span>
        </span>
      );
    case 'Configurado':
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold bg-blue-500/12 text-blue-700 dark:text-blue-300">
          <CheckCircle2 className="w-3 h-3" />
          <span>Configurado</span>
        </span>
      );
    case 'Error de autorización':
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold bg-rose-500/12 text-rose-700 dark:text-rose-300">
          <ShieldAlert className="w-3 h-3" />
          <span>Error de autorización</span>
        </span>
      );
    case 'Error de permisos':
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold bg-orange-500/15 text-orange-700 dark:text-orange-300">
          <AlertTriangle className="w-3 h-3" />
          <span>Error de permisos</span>
        </span>
      );
    case 'Deshabilitado':
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
          <AlertCircle className="w-3 h-3" />
          <span>Deshabilitado</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300">
          <AlertCircle className="w-3 h-3" />
          <span>Pendiente de credenciales</span>
        </span>
      );
  }
}

export function AdminIntegrationsPanel() {
  const { showToast } = useToast();
  const [overview, setOverview] = useState<AdminConnectOverview | null>(null);
  const [settings, setSettings] = useState<FullPlatformSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState<string | null>(null);
  const [expandedGuides, setExpandedGuides] = useState<Record<string, boolean>>({});

  // Google Workspace (MyStudent Integrations) config state
  const [gwClientId, setGwClientId] = useState('');
  const [gwApiKey, setGwApiKey] = useState('');
  const [gwProjectId, setGwProjectId] = useState('');
  const [gwProjectNumber, setGwProjectNumber] = useState('');
  const [savingGwConfig, setSavingGwConfig] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [connectRes, settingsRes] = await Promise.all([
        apiFetch<AdminConnectOverview>('/api/connect/admin/overview'),
        apiFetch<{ settings: FullPlatformSettings }>('/api/admin/settings').catch(() => null),
      ]);
      setOverview(connectRes);
      if (connectRes?.googleWorkspaceConfig) {
        setGwClientId(connectRes.googleWorkspaceConfig.clientId || '');
        // Never prefill raw API Key from server response; leave blank so admin only pastes if rotating
        setGwApiKey('');
        setGwProjectId(connectRes.googleWorkspaceConfig.projectId || '');
        setGwProjectNumber(connectRes.googleWorkspaceConfig.projectNumber || '');
      }
      if (settingsRes?.settings) setSettings(settingsRes.settings);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error cargando estado de integraciones.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const handleSaveGoogleWorkspaceConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGwConfig(true);
    try {
      await apiFetch('/api/connect/admin/google-workspace-config', {
        method: 'POST',
        body: JSON.stringify({
          clientId: gwClientId.trim(),
          apiKey: gwApiKey.trim(),
          projectId: gwProjectId.trim(),
          projectNumber: gwProjectNumber.trim(),
        }),
      });
      setGwApiKey('');
      showToast('Configuración de Google Workspace (MyStudent Integrations) guardada.', 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error guardando configuración.', 'error');
    } finally {
      setSavingGwConfig(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleToggleModule = async (key: string) => {
    if (!settings) return;
    setSavingKey(key);
    try {
      const nextModules = {
        ...settings.modulesEnabled,
        [key]: settings.modulesEnabled[key] === false,
      };
      const res = await apiFetch<{ settings: FullPlatformSettings }>('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          modulesEnabled: nextModules,
        }),
      });
      setSettings(res.settings);
      await refreshPublicRuntimeConfig();
      await loadData();
      showToast('Estado de integración actualizado globalmente.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar el cambio.', 'error');
    } finally {
      setSavingKey(null);
    }
  };

  const copyUri = async (label: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedUri(label);
      setTimeout(() => setCopiedUri(null), 1600);
    } catch {
      showToast('No se pudo copiar la URL.', 'error');
    }
  };

  const toggleGuide = (provider: string) => {
    setExpandedGuides((prev) => ({ ...prev, [provider]: !prev[provider] }));
  };

  if (loading && !overview) {
    return <LoadingState rows={4} label="Cargando telemetría de MyStudent AI Connect..." />;
  }

  if (!overview) return null;

  const tokenEnc = overview.tokenEncryption;
  const gwDiag = overview.googleWorkspaceConfig?.diagnostics;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Link2 className="w-5 h-5 text-blue-600" />
            <span>MyStudent AI Connect · Integraciones y APIs</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Supervisa credenciales reales, estado de cifrado, errores de autorización o permisos e instrucciones por proveedor sin exponer Client Secrets ni tokens.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          className="ms-surface-inset rounded-xl px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualizar estado</span>
        </button>
      </div>

      {/* Aggregate KPI Cards (Zero PII) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="ms-surface rounded-2xl p-4">
          <p className="text-xs text-slate-500">Cuentas conectadas</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {overview.totals.connectedAccounts}
          </p>
        </div>
        <div className="ms-surface rounded-2xl p-4">
          <p className="text-xs text-slate-500">Recursos externos analizados</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {overview.totals.importedMedia}
          </p>
        </div>
        <div className="ms-surface rounded-2xl p-4">
          <p className="text-xs text-slate-500">Listas de Spotify importadas</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {overview.totals.importedPlaylists}
          </p>
        </div>
        <div className="ms-surface rounded-2xl p-4">
          <p className="text-xs text-slate-500">Trabajos con error</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {overview.totals.failedJobs}
          </p>
        </div>
      </div>

      {/* Token Encryption & Security Key Status */}
      <section className="ms-surface rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-slate-200/80 dark:border-slate-800/80">
        <div className="flex items-start gap-3">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              tokenEnc?.hasDedicatedConnectKey
                ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                : tokenEnc?.persistentKeyConfigured
                ? 'bg-blue-500/12 text-blue-600 dark:text-blue-400'
                : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
            }`}
          >
            <Lock className="w-4 h-4" />
          </div>
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Cifrado en reposo de tokens OAuth (AES-256-GCM)
              </h3>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  tokenEnc?.hasDedicatedConnectKey
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : tokenEnc?.persistentKeyConfigured
                    ? 'bg-blue-500/12 text-blue-700 dark:text-blue-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                <KeyRound className="w-3 h-3" />
                <span>
                  {tokenEnc?.hasDedicatedConnectKey
                    ? 'Configurado (CONNECT_TOKEN_ENCRYPTION_KEY)'
                    : tokenEnc?.persistentKeyConfigured
                    ? `Clave persistente heredada (${tokenEnc.keySource})`
                    : 'Pendiente de credenciales (clave temporal en memoria)'}
                </span>
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tokenEnc?.hasDedicatedConnectKey
                ? 'Los access tokens, refresh tokens y credenciales guardadas se cifran con CONNECT_TOKEN_ENCRYPTION_KEY y nunca se exponen al navegador.'
                : 'Añade una clave aleatoria de 32+ bytes en Settings → Secrets bajo el nombre CONNECT_TOKEN_ENCRYPTION_KEY para cifrado persistente dedicado entre reinicios.'}
            </p>
          </div>
        </div>
      </section>

      {/* Google Workspace (MyStudent Integrations) Central Configuration */}
      <section className="ms-surface rounded-2xl p-5 space-y-4 border border-blue-200/60 dark:border-blue-900/40">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center text-blue-600">
              <Link2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Google Workspace · Proyecto MyStudent Integrations
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Credenciales del proyecto independiente de Google Cloud para Drive, Docs, Classroom y Google Picker (independiente de Firebase Authentication).
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
              overview.googleWorkspaceConfig?.configured
                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
            }`}
          >
            {overview.googleWorkspaceConfig?.configured ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5" />
            )}
            <span>
              {overview.googleWorkspaceConfig?.configured
                ? 'Configurado'
                : 'Pendiente de credenciales'}
            </span>
          </span>
        </div>

        <form onSubmit={(e) => void handleSaveGoogleWorkspaceConfig(e)} className="space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                GOOGLE_WORKSPACE_CLIENT_ID
              </label>
              <input
                type="text"
                value={gwClientId}
                onChange={(e) => setGwClientId(e.target.value)}
                placeholder="1234567890-xxx.apps.googleusercontent.com"
                className="w-full ms-surface-inset rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-[10px] text-slate-400 mt-1">Client ID Web de Google Cloud</p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                GOOGLE_WORKSPACE_API_KEY
              </label>
              <input
                type="password"
                value={gwApiKey}
                onChange={(e) => setGwApiKey(e.target.value)}
                placeholder={
                  overview.googleWorkspaceConfig?.hasApiKey
                    ? `Guardada (${overview.googleWorkspaceConfig.apiKeyMasked || '••••'}) · pega para rotar`
                    : 'AIzaSy...'
                }
                autoComplete="off"
                className="w-full ms-surface-inset rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                {overview.googleWorkspaceConfig?.hasApiKey
                  ? 'Oculta por seguridad; deja vacío para conservar la actual'
                  : 'API Key con Picker y Drive habilitados'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                GOOGLE_WORKSPACE_PROJECT_ID
              </label>
              <input
                type="text"
                value={gwProjectId}
                onChange={(e) => setGwProjectId(e.target.value)}
                placeholder="mystudent-integrations"
                className="w-full ms-surface-inset rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-[10px] text-slate-400 mt-1">ID textual del proyecto</p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                GOOGLE_WORKSPACE_PROJECT_NUMBER
              </label>
              <input
                type="text"
                value={gwProjectNumber}
                onChange={(e) => setGwProjectNumber(e.target.value)}
                placeholder="123456789012"
                className="w-full ms-surface-inset rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-[10px] text-slate-400 mt-1">Número de proyecto para Picker appId</p>
            </div>
          </div>

          {gwDiag?.projectAlignmentMessage && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs flex items-start gap-2 ${
                gwDiag.projectAlignmentOk
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                  : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
              }`}
            >
              {gwDiag.projectAlignmentOk ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{gwDiag.projectAlignmentMessage}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {overview.googleWorkspaceConfig?.missingConfig &&
              overview.googleWorkspaceConfig.missingConfig.length > 0 ? (
                <span className="text-amber-600 dark:text-amber-400">
                  Pendiente: {overview.googleWorkspaceConfig.missingConfig.join(', ')}
                </span>
              ) : (
                <span className="text-emerald-600 dark:text-emerald-400">
                  Todas las credenciales requeridas de Google Workspace están configuradas.
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={savingGwConfig}
              className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {savingGwConfig ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>Guardar configuración de Google Workspace</span>
            </button>
          </div>
        </form>

        {/* Quick Reference Box for Google Cloud Console */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3.5 space-y-2.5 text-xs">
          <p className="font-semibold text-slate-800 dark:text-slate-200">
            Valores exactos para Google Cloud Console (MyStudent Integrations):
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
            <div className="space-y-1.5">
              <span className="text-slate-500 font-medium">
                Orígenes autorizados de JavaScript (Desarrollo y Compartida):
              </span>
              {[
                { id: 'gw-dev-origin', label: 'Dev', val: DEV_APP_ORIGIN },
                { id: 'gw-shared-origin', label: 'Shared', val: SHARED_APP_ORIGIN },
              ].map((item) => (
                <div key={item.id} className="flex items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase text-slate-400 w-11 shrink-0">
                    {item.label}
                  </span>
                  <code className="bg-white dark:bg-slate-900 px-2 py-1 rounded-md font-mono text-slate-800 dark:text-slate-200 truncate flex-1">
                    {item.val}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyUri(item.id, item.val)}
                    className="ms-surface-inset rounded-md px-2 py-1 text-[10px] font-semibold shrink-0"
                  >
                    {copiedUri === item.id ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <span className="text-slate-500 font-medium">APIs y scopes mínimos necesarios:</span>
              <p className="text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                Google Drive API, Google Docs API, Google Classroom API, Google Picker API
              </p>
              <p className="text-slate-500 dark:text-slate-400 text-[10px]">
                Scopes: drive.file, drive.metadata.readonly, documents.readonly, classroom.courses.readonly, classroom.coursework.me.readonly, classroom.courseworkmaterials.readonly, classroom.announcements.readonly
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* OAuth Callback URIs (Active + Dev + Shared) */}
      <section className="ms-surface rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <ShieldCheck className="w-4 h-4 text-blue-600" />
          <span>URLs de callback OAuth 2.0 (Spotify & Canva)</span>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Registra estas URLs exactas en Spotify Developer Dashboard y Canva Developer Portal. El servidor usa el dominio actual de <code className="font-mono">APP_URL</code> automáticamente.
        </p>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
          {[
            {
              id: 'spotify-active',
              label: 'Spotify Redirect URI (entorno activo)',
              url: overview.callbackUrls.spotify,
            },
            {
              id: 'canva-active',
              label: 'Canva Redirect URI (entorno activo)',
              url: overview.callbackUrls.canva,
            },
            {
              id: 'spotify-dev',
              label: 'Spotify Desarrollo (ais-dev)',
              url: `${DEV_APP_ORIGIN}/auth/callback/spotify`,
            },
            {
              id: 'canva-dev',
              label: 'Canva Desarrollo (ais-dev)',
              url: `${DEV_APP_ORIGIN}/auth/callback/canva`,
            },
            {
              id: 'spotify-shared',
              label: 'Spotify Compartida / Producción (ais-pre)',
              url: `${SHARED_APP_ORIGIN}/auth/callback/spotify`,
            },
            {
              id: 'canva-shared',
              label: 'Canva Compartida / Producción (ais-pre)',
              url: `${SHARED_APP_ORIGIN}/auth/callback/canva`,
            },
          ].map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500">{item.label}</p>
                <p className="font-mono text-xs text-slate-900 dark:text-slate-100 truncate">
                  {item.url}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyUri(item.id, item.url)}
                className="ms-surface-inset rounded-lg px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 shrink-0"
              >
                {copiedUri === item.id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedUri === item.id ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Capabilities, Diagnostics & Global Module Toggles */}
      <section className="ms-surface rounded-2xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Estado técnico, diagnóstico de errores y control por proveedor
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {MODULE_TOGGLES.map((item) => {
            const cap = overview.capabilities[item.provider];
            const diag = overview.providerDiagnostics?.[item.provider];
            const guide = PROVIDER_SETUP_GUIDES[item.provider];
            const enabled = settings ? settings.modulesEnabled[item.key] !== false : cap?.moduleEnabled;
            const isGuideOpen = Boolean(expandedGuides[item.provider]);

            return (
              <div
                key={item.key}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {item.label}
                      </span>
                      {renderStatusPill(diag, cap?.configured)}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{cap?.notes}</p>

                    {/* Real Connection & Error Counts */}
                    {diag && (
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-medium pt-0.5">
                        <span className="rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 tabular-nums">
                          Conectado: {diag.connectedCount}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 tabular-nums ${
                            diag.authErrorCount > 0
                              ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          Error autorización: {diag.authErrorCount}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 tabular-nums ${
                            diag.permissionErrorCount > 0
                              ? 'bg-orange-500/12 text-orange-700 dark:text-orange-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          Error permisos: {diag.permissionErrorCount}
                        </span>
                      </div>
                    )}

                    {cap && !cap.configured && cap.missingEnvVars.length > 0 && (
                      <p className="text-[11px] font-mono text-amber-700 dark:text-amber-300">
                        Pendiente de credenciales: {cap.missingEnvVars.join(', ')}
                      </p>
                    )}

                    {diag?.lastErrorSummary && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/30 rounded-lg px-2.5 py-1.5">
                        Último error registrado: {diag.lastErrorSummary}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={!settings || savingKey === item.key}
                    onClick={() => void handleToggleModule(String(item.key))}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors shrink-0 ${
                      enabled
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {savingKey === item.key ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : enabled ? (
                      'Habilitado'
                    ) : (
                      'Deshabilitado'
                    )}
                  </button>
                </div>

                {/* Setup Instructions Drawer */}
                <div className="border-t border-slate-100 dark:border-slate-800 pt-2">
                  <button
                    type="button"
                    onClick={() => toggleGuide(item.provider)}
                    className="w-full flex items-center justify-between text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <span>Instrucciones para completar la configuración ({guide.title})</span>
                    {isGuideOpen ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {isGuideOpen && (
                    <div className="mt-2 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50/80 dark:bg-slate-950/50 rounded-xl p-3">
                      <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        Scopes exactos: {guide.scopesLabel}
                      </p>
                      <ol className="list-decimal list-inside space-y-1">
                        {guide.steps.map((step, idx) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Recent Sync Logs (Zero tokens / zero PII) */}
      <section className="ms-surface rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Registro reciente de sincronización ({overview.recentLogs.length})
        </h3>
        {overview.recentLogs.length === 0 ? (
          <p className="text-xs text-slate-500">Sin eventos recientes de sincronización.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto text-xs">
            {overview.recentLogs.map((log) => (
              <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 dark:text-white">
                    {log.provider} · <span className="font-mono">{log.action}</span>
                  </p>
                  {log.details && (
                    <p className="text-slate-500 dark:text-slate-400 truncate">{log.details}</p>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <span
                    className={`font-semibold ${
                      log.status === 'SUCCESS' ? 'text-emerald-600' : 'text-red-600'
                    }`}
                  >
                    {log.status}
                  </span>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    {new Date(log.createdAt).toLocaleString('es-ES')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
