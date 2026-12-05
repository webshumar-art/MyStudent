import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Laptop,
  Mail,
  MoonStar,
  Send,
  Shield,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import {
  getBrowserPushState,
  subscribeBrowserToWebPush,
  unsubscribeBrowserFromWebPush,
  type BrowserPushState,
} from '../../lib/push-client.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import type { NotificationPreferencesData, PushDeviceItem } from '../../types/mystudent.ts';

interface PreferencesResponse {
  preferences: NotificationPreferencesData;
  devices: PushDeviceItem[];
  pushStatus: {
    configured: boolean;
    publicKey: string | null;
    missingVars: string[];
  };
  emailStatus: {
    configured: boolean;
  };
}

export function NotificationPreferencesPanel() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [subscribing, setSubscribing] = useState(false);
  const [testingPush, setTestingPush] = useState(false);

  const [prefs, setPrefs] = useState<NotificationPreferencesData | null>(null);
  const [devices, setDevices] = useState<PushDeviceItem[]>([]);
  const [pushConfigured, setPushConfigured] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [browserState, setBrowserState] = useState<BrowserPushState>({
    supported: false,
    permission: 'unsupported',
    hasActiveSubscription: false,
  });

  const loadPreferences = useCallback(async () => {
    try {
      const [res, bState] = await Promise.all([
        apiFetch<PreferencesResponse>('/api/notifications/preferences'),
        getBrowserPushState(),
      ]);
      setPrefs(res.preferences);
      setDevices(Array.isArray(res.devices) ? res.devices : []);
      setPushConfigured(Boolean(res.pushStatus?.configured));
      setVapidPublicKey(res.pushStatus?.publicKey || null);
      setEmailConfigured(Boolean(res.emailStatus?.configured));
      setBrowserState(bState);
    } catch {
      showToast('No se pudieron cargar tus preferencias de notificaciones.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadPreferences();
  }, [loadPreferences]);

  const togglePref = async (key: keyof NotificationPreferencesData) => {
    if (!prefs) return;
    const nextValue = !Boolean(prefs[key]);
    setSavingKey(key);
    try {
      const res = await apiFetch<{ preferences: NotificationPreferencesData }>(
        '/api/notifications/preferences',
        {
          method: 'PUT',
          body: JSON.stringify({ [key]: nextValue }),
        }
      );
      setPrefs(res.preferences);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar la preferencia.', 'error');
    } finally {
      setSavingKey(null);
    }
  };

  const updateQuietHours = async (start: string | null, end: string | null) => {
    if (!prefs) return;
    setSavingKey('quietHours');
    try {
      const timezone =
        typeof Intl !== 'undefined'
          ? Intl.DateTimeFormat().resolvedOptions().timeZone || prefs.timezone || 'Europe/Madrid'
          : 'Europe/Madrid';
      const res = await apiFetch<{ preferences: NotificationPreferencesData }>(
        '/api/notifications/preferences',
        {
          method: 'PUT',
          body: JSON.stringify({
            quietHoursStart: start,
            quietHoursEnd: end,
            timezone,
          }),
        }
      );
      setPrefs(res.preferences);
      showToast(
        start && end ? `Horario de silencio guardado (${start} – ${end}).` : 'Horario de silencio desactivado.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar el horario.', 'error');
    } finally {
      setSavingKey(null);
    }
  };

  const handleEnableBrowserPush = async () => {
    if (!vapidPublicKey) {
      showToast(
        'Faltan las claves VAPID en el servidor para activar notificaciones push reales.',
        'info'
      );
      return;
    }
    setSubscribing(true);
    try {
      await subscribeBrowserToWebPush(vapidPublicKey);
      showToast('Notificaciones push activadas en este dispositivo.', 'success');
      await loadPreferences();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo activar Web Push.', 'error');
      await loadPreferences();
    } finally {
      setSubscribing(false);
    }
  };

  const handleRemoveDevice = async (deviceId: string) => {
    try {
      await apiFetch(`/api/notifications/push/subscriptions/${deviceId}`, { method: 'DELETE' });
      await unsubscribeBrowserFromWebPush().catch(() => {});
      showToast('Dispositivo desconectado.', 'info');
      await loadPreferences();
    } catch {
      showToast('No se pudo eliminar el dispositivo.', 'error');
    }
  };

  const handleTestPush = async () => {
    setTestingPush(true);
    try {
      const res = await apiFetch<{ result: { sent: number; failed: number } }>(
        '/api/notifications/push/test',
        { method: 'POST' }
      );
      if (res.result.sent > 0) {
        showToast('Notificación de prueba enviada correctamente.', 'success');
      } else {
        showToast('No se pudo entregar la notificación de prueba.', 'error');
      }
      await loadPreferences();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al probar Web Push.', 'error');
    } finally {
      setTestingPush(false);
    }
  };

  if (loading) return <LoadingState rows={4} label="Cargando preferencias de notificaciones" />;
  if (!prefs) return null;

  const categoryRows: Array<{
    key: keyof NotificationPreferencesData;
    title: string;
    description: string;
    locked?: boolean;
  }> = [
    {
      key: 'academicReminders',
      title: 'Recordatorios académicos',
      description: 'Avisos de exámenes próximos, fechas de entrega de deberes y sesiones de estudio.',
    },
    {
      key: 'socialActivity',
      title: 'Actividad social y comunidad',
      description: 'Comentarios, reacciones en tus publicaciones y respuestas de compañeros.',
    },
    {
      key: 'invitations',
      title: 'Invitaciones',
      description: 'Invitaciones a clases académicas, grupos de estudio y solicitudes de amistad.',
    },
    {
      key: 'events',
      title: 'Eventos académicos y grupales',
      description: 'Recordatorios de eventos compartidos en clases, grupos y amistades.',
    },
    {
      key: 'challenges',
      title: 'Retos y progreso',
      description: 'Invitaciones a retos de estudio y avisos de metas completadas.',
    },
    {
      key: 'roomActivity',
      title: 'Salas de estudio (Study Rooms)',
      description: 'Invitaciones, actividad relevante y avisos dentro de tus salas colaborativas.',
    },
    {
      key: 'securityAlerts',
      title: 'Alertas de seguridad y cuenta',
      description: 'Cambios de rol, avisos de acceso y comunicaciones críticas de tu cuenta.',
      locked: true,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Web Push Opt-in Card */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Bell className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Notificaciones Push en este navegador
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Recibe avisos de exámenes, recordatorios y respuestas importantes aunque tengas la pestaña minimizada.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={savingKey === 'pushEnabled'}
            onClick={() => togglePref('pushEnabled')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 ${
              prefs.pushEnabled
                ? 'bg-blue-600 text-white'
                : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900'
            }`}
          >
            {prefs.pushEnabled ? 'Push activo' : 'Push desactivado'}
          </button>
        </div>

        {!pushConfigured ? (
          <p className="text-xs text-amber-700 dark:text-amber-300">
            El servidor aún no tiene configuradas las claves VAPID (`VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`). Puedes guardar tus preferencias ahora y quedarán listas en cuanto el administrador configure VAPID.
          </p>
        ) : !browserState.supported ? (
          <p className="text-xs text-slate-500">
            Este navegador no es compatible con Web Push / Service Workers.
          </p>
        ) : browserState.permission === 'denied' ? (
          <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400">
            <BellOff className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            <p>
              El permiso de notificaciones está bloqueado en los ajustes de tu navegador. No volveremos a solicitártelo automáticamente; si deseas activarlo, habilítalo en la configuración de permisos del sitio.
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {!browserState.hasActiveSubscription ? (
              <button
                type="button"
                disabled={subscribing}
                onClick={handleEnableBrowserPush}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>{subscribing ? 'Activando...' : 'Activar push en este dispositivo'}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>Este dispositivo ya está suscrito</span>
              </span>
            )}

            {devices.some((d) => d.isActive) && (
              <button
                type="button"
                disabled={testingPush}
                onClick={handleTestPush}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{testingPush ? 'Enviando...' : 'Enviar prueba push'}</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* Email Channel Card */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Mail className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Notificaciones por correo electrónico
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {emailConfigured
                  ? 'Servicio transaccional conectado. Los avisos de seguridad esenciales se envían siempre.'
                  : 'Proveedor de correo pendiente de configuración en el servidor. Tus preferencias se guardan correctamente.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={savingKey === 'emailEnabled'}
            onClick={() => togglePref('emailEnabled')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 ${
              prefs.emailEnabled
                ? 'bg-blue-600 text-white'
                : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            {prefs.emailEnabled ? 'Correos activos' : 'Correos pausados'}
          </button>
        </div>

        <label className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 cursor-pointer">
          <span className="text-xs text-slate-600 dark:text-slate-300">
            Darse de baja de correos opcionales y anuncios informativos (solo seguridad y soporte)
          </span>
          <input
            type="checkbox"
            checked={prefs.unsubscribedOptionalEmails}
            disabled={savingKey === 'unsubscribedOptionalEmails'}
            onChange={() => togglePref('unsubscribedOptionalEmails')}
            className="h-4 w-4 rounded border-slate-300 text-blue-600"
          />
        </label>
      </section>

      {/* Per-Category Toggles */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
        <div className="px-4 py-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Categorías de aviso
          </h3>
        </div>
        {categoryRows.map((cat) => {
          const checked = Boolean(prefs[cat.key]);
          return (
            <label
              key={cat.key}
              className="flex items-center justify-between gap-4 px-4 py-3 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span>{cat.title}</span>
                  {cat.locked && <Shield className="w-3.5 h-3.5 text-slate-400" />}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{cat.description}</p>
              </div>
              <input
                type="checkbox"
                checked={checked}
                disabled={Boolean(cat.locked) || savingKey === cat.key}
                onChange={() => togglePref(cat.key)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 shrink-0"
              />
            </label>
          );
        })}
      </section>

      {/* Quiet Hours */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <MoonStar className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Horario de silencio (No molestar)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Durante esta franja no enviaremos avisos push no urgentes (las alertas de seguridad siguen activas).
              </p>
            </div>
          </div>
          {(prefs.quietHoursStart || prefs.quietHoursEnd) && (
            <button
              type="button"
              disabled={savingKey === 'quietHours'}
              onClick={() => void updateQuietHours(null, null)}
              className="text-xs font-medium text-slate-500 hover:text-red-600"
            >
              Desactivar
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">Desde</span>
            <input
              type="time"
              value={prefs.quietHoursStart || ''}
              disabled={savingKey === 'quietHours'}
              onChange={(e) =>
                void updateQuietHours(
                  e.target.value || null,
                  prefs.quietHoursEnd || '07:30'
                )
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 py-2 text-xs tabular-nums"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">Hasta</span>
            <input
              type="time"
              value={prefs.quietHoursEnd || ''}
              disabled={savingKey === 'quietHours'}
              onChange={(e) =>
                void updateQuietHours(
                  prefs.quietHoursStart || '23:00',
                  e.target.value || null
                )
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 px-3 py-2 text-xs tabular-nums"
            />
          </label>
        </div>
      </section>

      {/* Connected Devices */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Dispositivos vinculados ({devices.length})
          </h3>
        </div>

        {devices.length === 0 ? (
          <p className="text-xs text-slate-500">
            Aún no hay dispositivos registrados para Web Push.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {devices.map((dev) => (
              <div key={dev.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Laptop className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                      {dev.deviceLabel || 'Navegador web'} ·{' '}
                      <span className={dev.isActive ? 'text-emerald-600' : 'text-slate-400'}>
                        {dev.isActive ? 'Activo' : 'Expirado/Inactivo'}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Registrado el {new Date(dev.createdAt).toLocaleDateString('es-ES')}
                      {dev.lastSuccessAt
                        ? ` · Último envío: ${new Date(dev.lastSuccessAt).toLocaleDateString('es-ES')}`
                        : ''}
                    </p>
                    {dev.lastErrorMessage && (
                      <p className="text-[11px] text-red-500 truncate">{dev.lastErrorMessage}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveDevice(dev.id)}
                  className="rounded-lg p-1.5 text-slate-400 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Desvincular dispositivo"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
