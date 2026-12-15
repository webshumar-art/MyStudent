import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Check,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Select } from '../../components/ui/FormControls.tsx';

interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  category: string;
  priority: string;
  targetType: string;
  displayMode?: string;
  requiresAck?: boolean;
  ctaLabel?: string;
  ctaPath?: string;
  sentAt: string;
  expiresAt?: string | null;
  authorName?: string | null;
  stats?: { total: number; readCount: number };
}

interface SelectableUser {
  id: string;
  displayName: string;
  username: string | null;
  email: string;
  role: string;
}

export function AdminTargetedAlertsPanel({
  preselectedUserId,
  onConsumedPreselect,
}: {
  preselectedUserId?: string | null;
  onConsumedPreselect?: () => void;
}) {
  const { showToast } = useToast();

  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [usersList, setUsersList] = useState<SelectableUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const [targetMode, setTargetMode] = useState<'ALL' | 'STAFF' | 'SPECIFIC_USERS'>('ALL');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState<'NORMAL' | 'IMPORTANT' | 'URGENT'>('IMPORTANT');
  const [category, setCategory] = useState('SYSTEM');
  const [displayMode, setDisplayMode] = useState<'MODAL' | 'BOTH' | 'BANNER'>('MODAL');
  const [requiresAck, setRequiresAck] = useState(true);
  const [ctaLabel, setCtaLabel] = useState('');
  const [ctaPath, setCtaPath] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [annRes, usersRes] = await Promise.all([
        apiFetch<{ announcements?: AnnouncementItem[] }>('/api/admin/announcements'),
        apiFetch<{ users?: SelectableUser[] }>('/api/admin/users'),
      ]);
      setAnnouncements(Array.isArray(annRes.announcements) ? annRes.announcements : []);
      setUsersList(Array.isArray(usersRes.users) ? usersRes.users : []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (preselectedUserId) {
      setTargetMode('SPECIFIC_USERS');
      setSelectedUserIds((prev) =>
        prev.includes(preselectedUserId) ? prev : [...prev, preselectedUserId]
      );
      onConsumedPreselect?.();
    }
  }, [preselectedUserId, onConsumedPreselect]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return usersList.slice(0, 40);
    return usersList
      .filter(
        (u) =>
          u.displayName.toLowerCase().includes(q) ||
          (u.username || '').toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [usersList, userSearch]);

  const toggleUserId = (id: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      showToast('Completa el título y el mensaje de la alerta.', 'error');
      return;
    }
    if (targetMode === 'SPECIFIC_USERS' && selectedUserIds.length === 0) {
      showToast('Selecciona al menos un usuario destinatario.', 'error');
      return;
    }

    setSending(true);
    try {
      const payload =
        targetMode === 'STAFF'
          ? {
              targetType: 'ROLE',
              targetCriteria: { roles: ['SUPERADMIN', 'ADMIN', 'MODERATOR'] },
            }
          : targetMode === 'SPECIFIC_USERS'
          ? {
              targetType: 'SPECIFIC_USERS',
              targetCriteria: { userIds: selectedUserIds },
            }
          : {
              targetType: 'ALL',
              targetCriteria: {},
            };

      const res = await apiFetch<{ recipientsCount?: number }>('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          title: title.trim(),
          message: message.trim(),
          category,
          priority,
          displayMode,
          requiresAck,
          ctaLabel: ctaLabel.trim(),
          ctaPath: ctaPath.trim(),
        }),
      });

      showToast(
        `Alerta emitida en tiempo real a ${res.recipientsCount || 0} destinatarios.`,
        'success'
      );
      setTitle('');
      setMessage('');
      setCtaLabel('');
      setCtaPath('');
      void loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo enviar la alerta.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/admin/announcements/${id}`, { method: 'DELETE' });
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
      showToast('Alerta eliminada del historial.', 'success');
    } catch {
      showToast('No se pudo eliminar la alerta.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Composer */}
        <section className="lg:col-span-6 rounded-3xl ms-surface p-6 space-y-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
              <BellRing className="w-4 h-4" />
              <span>Alertas Emergentes en Tiempo Real</span>
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
              Emitir aviso o modal dirigido
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Los usuarios conectados verán el modal emergente al instante sin recargar; quienes estén desconectados lo recibirán en cuanto inicien sesión.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {/* Audience selector */}
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-200 block">
                Destinatarios
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['ALL', 'Todos los usuarios', Users],
                    ['STAFF', 'Solo Admins / Staff', ShieldAlert],
                    ['SPECIFIC_USERS', 'Usuarios concretos', Search],
                  ] as const
                ).map(([mode, label, Icon]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setTargetMode(mode)}
                    className={`rounded-xl px-3 py-2.5 font-semibold flex items-center justify-center gap-1.5 border transition-colors ${
                      targetMode === mode
                        ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {targetMode === 'SPECIFIC_USERS' && (
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Seleccionados: {selectedUserIds.length}
                  </span>
                  {selectedUserIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedUserIds([])}
                      className="text-[11px] font-semibold text-rose-600"
                    >
                      Limpiar selección
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Filtrar por nombre, @usuario o email..."
                  className="w-full rounded-xl ms-surface-inset px-3 py-2 text-xs"
                />
                <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredUsers.map((u) => {
                    const checked = selectedUserIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleUserId(u.id)}
                        className="w-full py-2 px-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {u.displayName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {u.username ? `@${u.username}` : u.email} · {u.role}
                          </p>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-md flex items-center justify-center border ${
                            checked
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Select
                label="Prioridad"
                value={priority}
                onChange={(val) => setPriority(val as 'NORMAL' | 'IMPORTANT' | 'URGENT')}
                options={[
                  { value: 'NORMAL', label: 'Informativa' },
                  { value: 'IMPORTANT', label: 'Importante' },
                  { value: 'URGENT', label: 'Urgente / Crítica' },
                ]}
              />

              <Select
                label="Presentación"
                value={displayMode}
                onChange={(val) => setDisplayMode(val as 'MODAL' | 'BOTH' | 'BANNER')}
                options={[
                  { value: 'MODAL', label: 'Modal en tiempo real' },
                  { value: 'BOTH', label: 'Modal + Bandeja de avisos' },
                  { value: 'BANNER', label: 'Solo bandeja / aviso' },
                ]}
              />

              <Select
                label="Categoría"
                value={category}
                onChange={setCategory}
                options={[
                  { value: 'SYSTEM', label: 'Sistema' },
                  { value: 'MAINTENANCE', label: 'Mantenimiento' },
                  { value: 'SECURITY', label: 'Seguridad' },
                  { value: 'ACADEMIC', label: 'Académico' },
                  { value: 'LEGAL', label: 'Normativa' },
                ]}
              />
            </div>

            <label className="space-y-1 block">
              <span className="font-semibold text-slate-700 dark:text-slate-200 block">
                Título de la alerta
              </span>
              <input
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej: Aviso importante sobre mantenimiento o normativa"
                className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-slate-700 dark:text-slate-200 block">
                Mensaje completo
              </span>
              <textarea
                rows={4}
                required
                maxLength={1500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Redacta el aviso que aparecerá en el modal emergente..."
                className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-200 block">
                  Botón de acción (opcional)
                </span>
                <input
                  type="text"
                  value={ctaLabel}
                  onChange={(e) => setCtaLabel(e.target.value)}
                  placeholder="Ej: Ir a Study Rooms"
                  className="w-full rounded-xl ms-surface-inset px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-200 block">
                  Ruta destino (opcional)
                </span>
                <input
                  type="text"
                  value={ctaPath}
                  onChange={(e) => setCtaPath(e.target.value)}
                  placeholder="Ej: /estudio/study-rooms"
                  className="w-full rounded-xl ms-surface-inset px-3 py-2"
                />
              </label>
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={requiresAck}
                onChange={(e) => setRequiresAck(e.target.checked)}
              />
              <span className="text-slate-700 dark:text-slate-200">
                Exigir confirmación explícita («Confirmar lectura») antes de cerrar el modal
              </span>
            </label>

            <button
              type="submit"
              disabled={sending}
              className="w-full rounded-2xl bg-blue-600 hover:bg-blue-700 text-white py-3 font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>{sending ? 'Enviando en tiempo real...' : 'Emitir alerta ahora'}</span>
            </button>
          </form>
        </section>

        {/* Sent Alerts History */}
        <section className="lg:col-span-6 rounded-3xl ms-surface p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Historial de alertas y confirmaciones
            </h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {announcements.length} enviadas
            </span>
          </div>

          {loading ? (
            <LoadingState rows={4} label="Cargando historial de alertas" />
          ) : announcements.length === 0 ? (
            <EmptyState
              icon={<BellRing className="w-5 h-5" />}
              title="No hay alertas emitidas"
              description="Las alertas globales, para admins o para usuarios específicos aparecerán aquí con su tasa de lectura."
            />
          ) : (
            <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
              {announcements.map((a) => {
                const isUrgent = a.priority === 'URGENT';
                const total = a.stats?.total || 0;
                const read = a.stats?.readCount || 0;
                return (
                  <div
                    key={a.id}
                    className="rounded-2xl border border-slate-200/70 dark:border-white/10 bg-white/60 dark:bg-slate-900/60 p-4 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-bold ${
                              isUrgent
                                ? 'text-rose-600 dark:text-rose-400'
                                : a.priority === 'IMPORTANT'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-blue-600 dark:text-blue-400'
                            }`}
                          >
                            {isUrgent && <AlertTriangle className="w-3.5 h-3.5 inline mr-1" />}
                            {a.priority}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {a.displayMode || 'MODAL'} · {a.targetType}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {new Date(a.sentAt).toLocaleString('es-ES')}
                          </span>
                        </div>
                        <p className="mt-1 font-semibold text-sm text-slate-900 dark:text-white">
                          {a.title}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleDelete(a.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        title="Eliminar alerta"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <p className="text-slate-600 dark:text-slate-300 line-clamp-3">{a.message}</p>

                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 tabular-nums">
                      <span>Autor: {a.authorName || 'Administración'}</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Confirmadas: {read} / {total}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
