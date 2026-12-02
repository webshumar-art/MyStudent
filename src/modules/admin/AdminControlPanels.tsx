import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Database,
  HardDrive,
  Lock,
  Mail,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';

export interface NotificationCenterData {
  pushStatus: {
    configured: boolean;
    publicKey: string | null;
    subject: string | null;
    missingVars: string[];
  };
  emailStatus: {
    configured: boolean;
    provider: string;
    fromAddress: string | null;
    missingVars: string[];
  };
  stats: {
    activePushSubscriptions: number;
    inactivePushSubscriptions: number;
    pushOptInUsers: number;
    pushSent30d: number;
    pushFailed30d: number;
    emailsSent30d: number;
    emailsFailed30d: number;
  };
  emailLogs: Array<{
    id: string;
    recipientEmailMasked: string;
    templateKey: string;
    subject: string;
    provider: string;
    status: string;
    errorMessage: string | null;
    attemptCount: number;
    createdAt: string;
    updatedAt: string;
  }>;
  deliveries: Array<{
    id: string;
    channel: string;
    category: string;
    status: string;
    providerMessageId: string | null;
    errorMessage: string | null;
    createdAt: string;
  }>;
  templates: Array<{
    key: string;
    label: string;
    category: string;
  }>;
}

export interface SystemHealthData {
  checkedAt: string;
  uptimeSeconds: number;
  services: {
    database: {
      ok: boolean;
      provider: string;
      latencyMs: number;
      error: string | null;
      diagnostics: {
        host?: string | null;
        port?: number;
        database?: string;
        hint?: string;
      };
    };
    supabaseAuth: {
      ok: boolean;
      adminClientReady: boolean;
      realtimeMode: string;
    };
    storage: {
      ok: boolean;
      filesCount: number;
      totalBytes: number;
    };
    email: NotificationCenterData['emailStatus'];
    webPush: NotificationCenterData['pushStatus'];
  };
  migrationsApplied: Array<{ filename: string; applied_at: string }>;
  incidents: Array<{
    id: string;
    severity: string;
    source: string;
    title: string;
    details: string;
    status: string;
    createdAt: string;
    resolvedAt: string | null;
  }>;
}

export interface SecurityAuditData {
  viewerIsSuperAdmin: boolean;
  rlsSummary: {
    totalTables: number;
    protectedTables: number;
    unprotectedTables: string[];
    profilePrivilegeTriggerActive: boolean;
  };
  rlsTables: Array<{
    tableName: string;
    rlsEnabled: boolean;
    policyCount: number;
  }>;
  protections: Array<{
    name: string;
    active: boolean;
    detail: string;
  }>;
  logs: Array<{
    id: string;
    actorRole: string;
    action: string;
    targetType: string;
    targetId: string;
    result: string;
    metadata: Record<string, unknown>;
    contextInfo: Record<string, unknown>;
    createdAt: string;
    actorName: string;
  }>;
}

export interface BackupsData {
  provider: string;
  automatedSnapshotNote: string;
  migrationsCount: number;
  migrations: Array<{ filename: string; applied_at: string }>;
  topTables: Array<{ tableName: string; approxRows: number }>;
  recoveryChecklist: string[];
}

export interface FullPlatformSettings {
  platformName: string;
  allowRegistration: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  maxUploadSizeMb: number;
  defaultLocale: string;
  modulesEnabled: Record<string, boolean>;
  notificationsConfig: {
    pushEnabledGlobally: boolean;
    emailEnabledGlobally: boolean;
    digestEnabled: boolean;
  };
  securityConfig: {
    requireVerifiedEmailForSensitive: boolean;
    strictRateLimiting: boolean;
    auditRetentionDays: number;
  };
  operationalLimits: {
    maxPostsPerHour: number;
    maxInvitesPerDay: number;
    maxGroupMembers: number;
  };
}

export interface SeasonRow {
  id: string;
  name: string;
  description: string;
  startsAt: string;
  endsAt: string;
  status: 'UPCOMING' | 'ACTIVE' | 'ENDED';
  participantCount: number;
}

export function NotificationsControlPanel({
  data,
  loading,
  onRefresh,
  onBroadcast,
  onRetryEmail,
}: {
  data: NotificationCenterData | null;
  loading: boolean;
  onRefresh: () => void;
  onBroadcast: (payload: {
    title: string;
    body: string;
    targetGroup: 'ALL_ACTIVE' | 'STAFF_ONLY';
    sendPush: boolean;
    sendEmail: boolean;
  }) => Promise<void>;
  onRetryEmail: (id: string) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetGroup, setTargetGroup] = useState<'ALL_ACTIVE' | 'STAFF_ONLY'>('ALL_ACTIVE');
  const [sendPush, setSendPush] = useState(true);
  const [sendEmail, setSendEmail] = useState(false);
  const [sending, setSending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  if (loading && !data) {
    return <LoadingState rows={4} label="Cargando centro de notificaciones y correo" />;
  }
  if (!data) return null;

  const handleConfirmSend = async () => {
    setSending(true);
    try {
      await onBroadcast({ title, body, targetGroup, sendPush, sendEmail });
      setTitle('');
      setBody('');
      setConfirmOpen(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Notificaciones Push y Correo Transaccional
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Estado real de proveedores, estadísticas de entrega de los últimos 30 días y difusión controlada.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualizar estado</span>
        </button>
      </div>

      {/* Provider readiness + KPI strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <p className="text-xs text-slate-500">Web Push (VAPID)</p>
          <p
            className={`text-sm font-semibold ${
              data.pushStatus.configured
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {data.pushStatus.configured ? 'Configurado y listo' : 'Pendiente de claves VAPID'}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {data.stats.activePushSubscriptions} activas · {data.stats.pushOptInUsers} usuarios opt-in
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <p className="text-xs text-slate-500">Email transaccional ({data.emailStatus.provider})</p>
          <p
            className={`text-sm font-semibold ${
              data.emailStatus.configured
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {data.emailStatus.configured ? 'Operativo' : 'Pendiente de API key'}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {data.emailStatus.fromAddress ||
              (data.emailStatus.missingVars?.length
                ? `Falta: ${data.emailStatus.missingVars.join(', ')}`
                : 'RESEND_API_KEY / EMAIL_FROM no definidas')}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <p className="text-xs text-slate-500">Entregas Push (30 días)</p>
          <p className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
            {data.stats.pushSent30d}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {data.stats.pushFailed30d} fallidas · {data.stats.inactivePushSubscriptions} revocadas
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <p className="text-xs text-slate-500">Correos enviados (30 días)</p>
          <p className="text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
            {data.stats.emailsSent30d}
          </p>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {data.stats.emailsFailed30d} fallidos
          </p>
        </div>
      </div>

      {/* Broadcast + Templates */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Enviar aviso oficial de plataforma
            </h3>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Destinatarios
              </label>
              <select
                value={targetGroup}
                onChange={(e) =>
                  setTargetGroup(e.target.value === 'STAFF_ONLY' ? 'STAFF_ONLY' : 'ALL_ACTIVE')
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="ALL_ACTIVE">Todos los usuarios activos (máx. 500 por lote)</option>
                <option value="STAFF_ONLY">Solo equipo de administración y moderación</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Título del aviso
              </label>
              <input
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Novedades académicas y mantenimiento previsto"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Mensaje
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Contenido claro del comunicado..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={sendPush}
                  onChange={(e) => setSendPush(e.target.checked)}
                />
                <span>
                  Enviar también por Web Push{' '}
                  {!data.pushStatus.configured && '(requiere claves VAPID)'}
                </span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={sendEmail}
                  onChange={(e) => setSendEmail(e.target.checked)}
                />
                <span>
                  Enviar también por correo{' '}
                  {!data.emailStatus.configured && '(requiere RESEND_API_KEY)'}
                </span>
              </label>
            </div>

            <button
              type="button"
              disabled={!title.trim() || !body.trim()}
              onClick={() => setConfirmOpen(true)}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Revisar y enviar aviso
            </button>
          </div>
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-slate-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Plantillas de correo registradas
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.templates.map((tpl) => (
              <div key={tpl.key} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-800 dark:text-slate-200">{tpl.label}</span>
                <span className="font-mono text-slate-500">{tpl.key}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Email logs + Recent push/email delivery log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Historial de correos ({data.emailLogs.length})
          </h3>
          {data.emailLogs.length === 0 ? (
            <EmptyState
              icon={<Mail className="w-5 h-5" />}
              title="Sin envíos registrados"
              description="Los correos de soporte, alertas de seguridad o comunicados aparecerán aquí."
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {data.emailLogs.map((log) => (
                <div key={log.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-white truncate">{log.subject}</p>
                    <p className="text-slate-500 truncate">
                      {log.recipientEmailMasked} · {log.templateKey} · {log.provider}
                    </p>
                    {log.errorMessage && (
                      <p className="text-red-600 dark:text-red-400 mt-0.5">{log.errorMessage}</p>
                    )}
                    <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                      {new Date(log.createdAt).toLocaleString('es-ES')} · Intentos: {log.attemptCount}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span
                      className={`font-semibold ${
                        log.status === 'SENT'
                          ? 'text-emerald-600'
                          : log.status === 'FAILED'
                          ? 'text-red-600'
                          : 'text-amber-600'
                      }`}
                    >
                      {log.status}
                    </span>
                    {log.status !== 'SENT' && (
                      <button
                        type="button"
                        disabled={retryingId === log.id}
                        onClick={async () => {
                          setRetryingId(log.id);
                          try {
                            await onRetryEmail(log.id);
                          } finally {
                            setRetryingId(null);
                          }
                        }}
                        className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {retryingId === log.id ? 'Reintentando...' : 'Reintentar'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Entregas multicanal recientes ({data.deliveries.length})
          </h3>
          {data.deliveries.length === 0 ? (
            <EmptyState
              icon={<Bell className="w-5 h-5" />}
              title="Sin entregas registradas"
              description="Cuando se envíen notificaciones Push o Email aparecerá su trazabilidad real."
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {data.deliveries.map((d) => (
                <div key={d.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-white truncate">
                      {d.channel} · {d.category}
                    </p>
                    <p className="text-slate-500 truncate">
                      {d.errorMessage || d.providerMessageId || 'Registro de entrega'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`font-semibold ${
                        d.status === 'SENT'
                          ? 'text-emerald-600'
                          : d.status === 'FAILED'
                          ? 'text-red-600'
                          : 'text-amber-600'
                      }`}
                    >
                      {d.status}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {new Date(d.createdAt).toLocaleString('es-ES')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirmar difusión global"
        subtitle="Esta acción creará notificaciones en la app y enviará por los canales seleccionados."
      >
        <div className="space-y-4 text-sm">
          <p className="text-slate-600 dark:text-slate-300">
            Destinatarios:{' '}
            <strong>
              {targetGroup === 'STAFF_ONLY'
                ? 'Solo staff (administración y moderación)'
                : 'Todos los usuarios activos'}
            </strong>
          </p>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1 text-xs">
            <p className="font-semibold text-slate-900 dark:text-white">{title}</p>
            <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{body}</p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={handleConfirmSend}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {sending ? 'Enviando...' : 'Confirmar envío'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function SystemHealthControlPanel({
  data,
  loading,
  onRefresh,
  onUpdateIncident,
}: {
  data: SystemHealthData | null;
  loading: boolean;
  onRefresh: () => void;
  onUpdateIncident: (id: string, status: 'ACKNOWLEDGED' | 'RESOLVED') => Promise<void>;
}) {
  if (loading && !data) {
    return <LoadingState rows={4} label="Comprobando estado de servicios e infraestructura" />;
  }
  if (!data) return null;

  const totalMb = (data.services.storage.totalBytes / (1024 * 1024)).toFixed(2);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Estado del sistema en tiempo real
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Última comprobación: {new Date(data.checkedAt).toLocaleString('es-ES')} · Uptime del proceso:{' '}
            {Math.floor(data.uptimeSeconds / 60)} min
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Ejecutar health check</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <p className="text-xs text-slate-500">PostgreSQL ({data.services.database.provider})</p>
          <p
            className={`text-sm font-semibold ${
              data.services.database.ok ? 'text-emerald-600' : 'text-red-600'
            }`}
          >
            {data.services.database.ok ? 'Conectado' : 'Sin conexión'}
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-500 truncate">
            Latencia: {data.services.database.latencyMs} ms ·{' '}
            {data.services.database.diagnostics?.host || 'Postgres'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <p className="text-xs text-slate-500">Supabase Auth & Realtime</p>
          <p
            className={`text-sm font-semibold ${
              data.services.supabaseAuth.ok ? 'text-emerald-600' : 'text-amber-600'
            }`}
          >
            {data.services.supabaseAuth.ok ? 'Activo' : 'Desconectado'}
          </p>
          <p className="text-xs text-slate-500">
            Admin SDK: {data.services.supabaseAuth.adminClientReady ? 'Listo' : 'No configurado'} ·{' '}
            {data.services.supabaseAuth.realtimeMode}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <p className="text-xs text-slate-500">Almacenamiento de archivos</p>
          <p className="text-sm font-semibold text-emerald-600">Operativo</p>
          <p className="text-xs font-mono tabular-nums text-slate-500">
            {data.services.storage.filesCount} archivos · {totalMb} MB
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <p className="text-xs text-slate-500">Proveedor de correo</p>
          <p
            className={`text-sm font-semibold ${
              data.services.email.configured ? 'text-emerald-600' : 'text-amber-600'
            }`}
          >
            {data.services.email.configured ? 'Configurado' : 'Sin API Key'}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {data.services.email.provider} · {data.services.email.fromAddress || 'No definido'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <p className="text-xs text-slate-500">Web Push (VAPID)</p>
          <p
            className={`text-sm font-semibold ${
              data.services.webPush.configured ? 'text-emerald-600' : 'text-amber-600'
            }`}
          >
            {data.services.webPush.configured ? 'Configurado' : 'Sin claves VAPID'}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {data.services.webPush.subject || 'Falta VAPID_PUBLIC_KEY / PRIVATE'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Incidencias técnicas recientes ({data.incidents.length})
            </h3>
          </div>
          {data.incidents.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="w-5 h-5" />}
              title="Sin incidencias registradas"
              description="Los errores internos de servidor o fallos de envío se registrarán aquí automáticamente."
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {data.incidents.map((inc) => (
                <div key={inc.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-white">
                      [{inc.severity}] {inc.source} · {inc.title}
                    </p>
                    {inc.details && (
                      <p className="text-slate-600 dark:text-slate-300 break-words mt-0.5">
                        {inc.details}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                      {new Date(inc.createdAt).toLocaleString('es-ES')} · Estado: {inc.status}
                    </p>
                  </div>
                  {inc.status !== 'RESOLVED' && (
                    <div className="flex gap-1.5 shrink-0">
                      {inc.status === 'OPEN' && (
                        <button
                          type="button"
                          onClick={() => onUpdateIncident(inc.id, 'ACKNOWLEDGED')}
                          className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium"
                        >
                          Revisando
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onUpdateIncident(inc.id, 'RESOLVED')}
                        className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white"
                      >
                        Resolver
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Migraciones SQL aplicadas ({data.migrationsApplied.length})
            </h3>
          </div>
          {data.migrationsApplied.length === 0 ? (
            <p className="text-xs text-slate-500">Sin registro de migraciones detectado.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {data.migrationsApplied.map((m) => (
                <div key={m.filename} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-slate-800 dark:text-slate-200 truncate">
                    {m.filename}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                    {new Date(m.applied_at).toLocaleDateString('es-ES')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function SecurityAuditControlPanel({
  data,
  loading,
  onRefresh,
}: {
  data: SecurityAuditData | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  if (loading && !data) {
    return <LoadingState rows={4} label="Auditando políticas RLS y registros administrativos" />;
  }
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Seguridad, RLS en Supabase y Auditoría Inmutable
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Verificación directa contra pg_tables y pg_policies en tiempo real.
            {!data.viewerIsSuperAdmin &&
              ' Las acciones críticas de seguridad y contexto técnico completo son visibles solo para SUPERADMIN.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Verificar RLS</span>
        </button>
      </div>

      {/* Active protection summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {data.protections.map((p) => (
          <div
            key={p.name}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1"
          >
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">{p.name}</p>
            <p
              className={`text-sm font-semibold ${
                p.active ? 'text-emerald-600' : 'text-red-600'
              }`}
            >
              {p.active ? 'Verificado y activo' : 'Requiere revisión'}
            </p>
            <p className="text-xs text-slate-500">{p.detail}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Estado RLS por tabla ({data.rlsSummary.protectedTables}/{data.rlsSummary.totalTables})
              </h3>
            </div>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
            {data.rlsTables.map((t) => (
              <div key={t.tableName} className="py-2 flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-slate-800 dark:text-slate-200 truncate">
                  {t.tableName}
                </span>
                <span
                  className={`font-mono tabular-nums shrink-0 ${
                    t.rlsEnabled ? 'text-emerald-600' : 'text-red-600'
                  }`}
                >
                  {t.rlsEnabled ? `RLS OK · ${t.policyCount} pol.` : 'SIN RLS'}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Registro de auditoría administrativa ({data.logs.length})
            </h3>
          </div>
          {data.logs.length === 0 ? (
            <p className="text-xs text-slate-500">No hay eventos administrativos registrados todavía.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
              {data.logs.map((l) => (
                <div key={l.id} className="py-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-slate-900 dark:text-white">
                      {l.action} · {l.targetType}
                      {l.targetId ? ` (${l.targetId.slice(0, 8)}...)` : ''}
                    </p>
                    <span className="font-mono tabular-nums text-slate-400 shrink-0">
                      {new Date(l.createdAt).toLocaleString('es-ES')}
                    </span>
                  </div>
                  <p className="text-slate-500">
                    Actor: {l.actorName} ({l.actorRole}) · Resultado:{' '}
                    <span className={l.result === 'DENIED' ? 'text-red-600 font-semibold' : ''}>
                      {l.result}
                    </span>
                  </p>
                  {data.viewerIsSuperAdmin &&
                    l.contextInfo &&
                    Object.keys(l.contextInfo).length > 0 && (
                      <p className="font-mono text-[11px] text-slate-400">
                        Contexto: {JSON.stringify(l.contextInfo)}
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

export function BackupsControlPanel({
  data,
  loading,
  onRefresh,
}: {
  data: BackupsData | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  if (loading && !data) {
    return <LoadingState rows={4} label="Consultando estado de copias y recuperación" />;
  }
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Backups, migraciones y plan de recuperación
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Estado real de la infraestructura de base de datos en {data.provider}.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualizar datos</span>
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-start gap-3">
        <HardDrive className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
          <p className="font-semibold text-slate-900 dark:text-white">
            Política honesta de copias de seguridad (Supabase Cloud)
          </p>
          <p>{data.automatedSnapshotNote}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Volumen real estimado por tabla
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
            {data.topTables.map((t) => (
              <div key={t.tableName} className="py-2 flex items-center justify-between text-xs">
                <span className="font-mono text-slate-800 dark:text-slate-200">{t.tableName}</span>
                <span className="font-mono tabular-nums text-slate-500">
                  {t.approxRows.toLocaleString('es-ES')} filas
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Procedimiento operativo de recuperación ante fallos
          </h3>
          <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
            {data.recoveryChecklist.map((step) => (
              <li key={step} className="leading-relaxed">
                {step}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}

const MODULE_LABELS: Array<{ key: string; label: string }> = [
  { key: 'academic', label: 'Módulo Académico (asignaturas, tareas, exámenes, apuntes)' },
  { key: 'schedule', label: 'Horario semanal' },
  { key: 'study', label: 'Temporizador y sesiones de estudio' },
  { key: 'reminders', label: 'Recordatorios inteligentes' },
  { key: 'classes', label: 'Clases y grupos colaborativos' },
  { key: 'social', label: 'Comunidad y amigos' },
  { key: 'messages', label: 'Mensajería directa' },
  { key: 'gamification', label: 'Gamificación, niveles y temporadas' },
  { key: 'sanctuary3d', label: 'Sala de estudio 3D' },
  { key: 'support', label: 'Centro de soporte técnico' },
];

export function SettingsControlPanel({
  settings,
  viewerIsSuperAdmin,
  seasonsList,
  onSaveSettings,
  onCreateSeason,
  onActivateSeason,
  onFinalizeSeason,
}: {
  settings: FullPlatformSettings | null;
  viewerIsSuperAdmin: boolean;
  seasonsList: SeasonRow[];
  onSaveSettings: (next: FullPlatformSettings) => Promise<void>;
  onCreateSeason: (payload: {
    name: string;
    description: string;
    endsAt: string;
    activateNow: boolean;
  }) => Promise<void>;
  onActivateSeason: (id: string) => Promise<void>;
  onFinalizeSeason: (id: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<FullPlatformSettings | null>(settings);
  const [saving, setSaving] = useState(false);
  const [confirmCriticalOpen, setConfirmCriticalOpen] = useState(false);

  const [newSeasonName, setNewSeasonName] = useState('');
  const [newSeasonDesc, setNewSeasonDesc] = useState('');
  const [newSeasonEnds, setNewSeasonEnds] = useState(() =>
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );
  const [activateImmediately, setActivateImmediately] = useState(true);

  React.useEffect(() => {
    setDraft(settings);
  }, [settings]);

  if (!draft) {
    return <LoadingState rows={4} label="Cargando configuración global" />;
  }

  const doSave = async () => {
    setSaving(true);
    try {
      await onSaveSettings(draft);
      setConfirmCriticalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.maintenanceMode && !settings?.maintenanceMode) {
      setConfirmCriticalOpen(true);
      return;
    }
    void doSave();
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Parámetros generales y acceso
            </h2>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nombre público de la plataforma
            </label>
            <input
              type="text"
              value={draft.platformName}
              onChange={(e) => setDraft({ ...draft, platformName: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-sm">
            <div>
              <p className="font-medium text-slate-900 dark:text-white">Permitir nuevos registros</p>
              <p className="text-xs text-slate-500">Habilita o cierra el alta pública de estudiantes.</p>
            </div>
            <input
              type="checkbox"
              checked={draft.allowRegistration}
              onChange={(e) => setDraft({ ...draft, allowRegistration: e.target.checked })}
            />
          </label>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3 text-sm">
            <label className="flex items-center justify-between gap-4">
              <div>
                <p className="font-medium text-slate-900 dark:text-white">
                  Modo mantenimiento {!viewerIsSuperAdmin && '(solo SUPERADMIN)'}
                </p>
                <p className="text-xs text-slate-500">
                  Muestra aviso global de mantenimiento a todos los estudiantes.
                </p>
              </div>
              <input
                type="checkbox"
                disabled={!viewerIsSuperAdmin}
                checked={draft.maintenanceMode}
                onChange={(e) => setDraft({ ...draft, maintenanceMode: e.target.checked })}
              />
            </label>
            <input
              type="text"
              disabled={!viewerIsSuperAdmin}
              value={draft.maintenanceMessage}
              onChange={(e) => setDraft({ ...draft, maintenanceMessage: e.target.value })}
              placeholder="Mensaje informativo durante mantenimiento..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Límite subida (MB)
              </label>
              <input
                type="number"
                min={1}
                max={5}
                value={draft.maxUploadSizeMb}
                onChange={(e) =>
                  setDraft({ ...draft, maxUploadSizeMb: Number(e.target.value) || 2 })
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Posts/hora máx.
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={draft.operationalLimits.maxPostsPerHour}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    operationalLimits: {
                      ...draft.operationalLimits,
                      maxPostsPerHour: Number(e.target.value) || 20,
                    },
                  })
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Invitaciones/día
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={draft.operationalLimits.maxInvitesPerDay}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    operationalLimits: {
                      ...draft.operationalLimits,
                      maxInvitesPerDay: Number(e.target.value) || 25,
                    },
                  })
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Miembros/grupo
              </label>
              <input
                type="number"
                min={5}
                max={1000}
                value={draft.operationalLimits.maxGroupMembers}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    operationalLimits: {
                      ...draft.operationalLimits,
                      maxGroupMembers: Number(e.target.value) || 150,
                    },
                  })
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <p className="font-semibold text-slate-800 dark:text-slate-200">
              Seguridad y canales globales {!viewerIsSuperAdmin && '(lectura para ADMIN)'}
            </p>
            <label className="flex items-center justify-between gap-2">
              <span>Notificaciones Push habilitadas globalmente</span>
              <input
                type="checkbox"
                disabled={!viewerIsSuperAdmin}
                checked={draft.notificationsConfig.pushEnabledGlobally}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    notificationsConfig: {
                      ...draft.notificationsConfig,
                      pushEnabledGlobally: e.target.checked,
                    },
                  })
                }
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>Correos transaccionales habilitados globalmente</span>
              <input
                type="checkbox"
                disabled={!viewerIsSuperAdmin}
                checked={draft.notificationsConfig.emailEnabledGlobally}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    notificationsConfig: {
                      ...draft.notificationsConfig,
                      emailEnabledGlobally: e.target.checked,
                    },
                  })
                }
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>Rate limiting estricto en endpoints públicos/sociales</span>
              <input
                type="checkbox"
                disabled={!viewerIsSuperAdmin}
                checked={draft.securityConfig.strictRateLimiting}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    securityConfig: {
                      ...draft.securityConfig,
                      strictRateLimiting: e.target.checked,
                    },
                  })
                }
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {saving ? 'Guardando...' : 'Guardar configuración global'}
          </button>
        </section>

        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Activación de módulos funcionales
          </h2>
          <p className="text-xs text-slate-500">
            Controla qué bloques de la plataforma están habilitados para los estudiantes.
          </p>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {MODULE_LABELS.map((m) => (
              <label
                key={m.key}
                className="py-2.5 flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-200"
              >
                <span>{m.label}</span>
                <input
                  type="checkbox"
                  checked={draft.modulesEnabled[m.key] !== false}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      modulesEnabled: {
                        ...draft.modulesEnabled,
                        [m.key]: e.target.checked,
                      },
                    })
                  }
                />
              </label>
            ))}
          </div>
        </section>
      </form>

      {/* Competitive Seasons Management preserved cleanly */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Nueva temporada competitiva
            </h3>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onCreateSeason({
                name: newSeasonName.trim(),
                description: newSeasonDesc.trim(),
                endsAt: new Date(`${newSeasonEnds}T23:59:59`).toISOString(),
                activateNow: activateImmediately,
              });
              setNewSeasonName('');
              setNewSeasonDesc('');
            }}
            className="space-y-3 text-xs"
          >
            <div>
              <label className="block font-medium mb-1">Nombre</label>
              <input
                type="text"
                required
                value={newSeasonName}
                onChange={(e) => setNewSeasonName(e.target.value)}
                placeholder="Temporada Primavera Académica"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Descripción</label>
              <input
                type="text"
                value={newSeasonDesc}
                onChange={(e) => setNewSeasonDesc(e.target.value)}
                placeholder="Competición mensual de XP y estudio"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Fecha de cierre</label>
              <input
                type="date"
                required
                value={newSeasonEnds}
                onChange={(e) => setNewSeasonEnds(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={activateImmediately}
                onChange={(e) => setActivateImmediately(e.target.checked)}
              />
              <span>Activar inmediatamente</span>
            </label>
            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700"
            >
              Crear temporada
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Temporadas registradas ({seasonsList.length})
          </h3>
          {seasonsList.length === 0 ? (
            <p className="text-xs text-slate-500">No hay temporadas creadas todavía.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {seasonsList.map((s) => (
                <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{s.name}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {s.status} · {s.participantCount} participantes · Hasta{' '}
                      {new Date(s.endsAt).toLocaleDateString('es-ES')}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {s.status === 'UPCOMING' && (
                      <button
                        type="button"
                        onClick={() => onActivateSeason(s.id)}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Activar
                      </button>
                    )}
                    {s.status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => onFinalizeSeason(s.id)}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Finalizar y premiar
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <Modal
        open={confirmCriticalOpen}
        onClose={() => setConfirmCriticalOpen(false)}
        title="Confirmar activación de modo mantenimiento"
        subtitle="Acción crítica de SUPERADMIN"
      >
        <div className="space-y-4 text-xs text-slate-600 dark:text-slate-300">
          <p>
            Al activar el modo mantenimiento se mostrará el banner informativo a toda la plataforma:{' '}
            <strong>{draft.maintenanceMessage}</strong>
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmCriticalOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={doSave}
              className="rounded-lg bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700"
            >
              {saving ? 'Guardando...' : 'Activar mantenimiento'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
