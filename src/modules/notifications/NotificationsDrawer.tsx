import { useCallback, useEffect, useState } from 'react';
import { Bell, Check, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { Button, SegmentedControl } from '../../components/ui/FormControls.tsx';
import type { AnyAppRoute, NotificationItem } from '../../types/mystudent.ts';

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  onUnreadCountChange: (count: number) => void;
  onNavigate: (route: AnyAppRoute, subTab?: string) => void;
}

export function NotificationsDrawer({
  open,
  onClose,
  onUnreadCountChange,
  onNavigate,
}: NotificationsDrawerProps) {
  const { subscribeRealtime } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>(
        '/api/notifications'
      );
      setItems(res.notifications);
      onUnreadCountChange(res.unreadCount);
    } catch {
      // ignore transient load failure
    } finally {
      setLoading(false);
    }
  }, [onUnreadCountChange]);

  useEffect(() => {
    loadNotifications();
    const unsub = subscribeRealtime((evt) => {
      if (evt.type === 'notification:new' || evt.type === 'message:new') {
        loadNotifications();
      }
    });
    return unsub;
  }, [loadNotifications, subscribeRealtime]);

  const markRead = async (id: string) => {
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      setItems((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
        onUnreadCountChange(next.filter((n) => !n.isRead).length);
        return next;
      });
    } catch {
      showToast('No se pudo marcar como leída.', 'error');
    }
  };

  const markAllRead = async () => {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      onUnreadCountChange(0);
    } catch {
      showToast('No se pudieron marcar las notificaciones.', 'error');
    }
  };

  const deleteNotif = async (id: string) => {
    try {
      await apiFetch(`/api/notifications/${id}`, { method: 'DELETE' });
      setItems((prev) => {
        const next = prev.filter((n) => n.id !== id);
        onUnreadCountChange(next.filter((n) => !n.isRead).length);
        return next;
      });
    } catch {
      showToast('No se pudo eliminar la notificación.', 'error');
    }
  };

  if (!open) return null;

  const routeFromLink = (
    linkPath: string | null
  ): { route: AnyAppRoute; subTab?: string } | null => {
    if (!linkPath) return null;
    if (linkPath.includes('study-rooms') || linkPath.includes('study_rooms')) {
      return { route: 'study', subTab: 'study_rooms' };
    }
    if (linkPath.includes('messages') || linkPath.includes('mensajes')) {
      return { route: 'community', subTab: 'messages' };
    }
    if (linkPath.includes('classes') || linkPath.includes('clases')) {
      return { route: 'community', subTab: 'classes' };
    }
    if (linkPath.includes('social') || linkPath.includes('groups') || linkPath.includes('comunidad')) {
      return { route: 'community', subTab: 'social' };
    }
    if (linkPath.includes('gamification') || linkPath.includes('progreso')) {
      return { route: 'study', subTab: 'gamification' };
    }
    if (linkPath.includes('support') || linkPath.includes('soporte')) {
      return { route: 'profile', subTab: 'support' };
    }
    if (linkPath.includes('legal')) {
      return { route: 'profile', subTab: 'legal' };
    }
    if (linkPath.includes('reminders') || linkPath.includes('recordatorios')) {
      return { route: 'study', subTab: 'reminders' };
    }
    if (linkPath.includes('schedule') || linkPath.includes('horario')) {
      return { route: 'study', subTab: 'schedule' };
    }
    if (linkPath.includes('academy')) {
      return { route: 'study', subTab: 'academy' };
    }
    if (linkPath.includes('study') || linkPath.includes('temporizador')) {
      return { route: 'study', subTab: 'focus' };
    }
    if (linkPath.includes('academic') || linkPath.includes('estudio')) {
      return { route: 'study', subTab: 'tasks' };
    }
    if (linkPath.includes('recruitment') || linkPath.includes('postul')) {
      return { route: 'profile', subTab: 'recruitment' };
    }
    if (linkPath.includes('admin')) {
      return { route: 'admin' };
    }
    return { route: 'dashboard' };
  };

  const visibleItems = filterMode === 'unread' ? items.filter((n) => !n.isRead) : items;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="w-full max-w-md ms-spotlight-glass border-l border-[var(--ms-border)] h-full flex flex-col">
        <div className="border-b border-[var(--ms-border-subtle)] px-5 py-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--ms-text)]">Notificaciones</h2>
            <div className="flex items-center gap-2">
              {items.some((n) => !n.isRead) && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="text-xs font-semibold text-[var(--ms-electric)] hover:underline whitespace-nowrap"
                >
                  Marcar todas leídas
                </button>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onClose();
                  window.dispatchEvent(
                    new CustomEvent('mystudent:open-settings', { detail: { tab: 'notifications' } })
                  );
                }}
              >
                Preferencias
              </Button>
              <Button
                variant="icon"
                size="sm"
                onClick={onClose}
                aria-label="Cerrar notificaciones"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          </div>

          <SegmentedControl<'all' | 'unread'>
            size="sm"
            value={filterMode}
            onChange={setFilterMode}
            className="w-full grid grid-cols-2"
            options={[
              { value: 'all', label: `Todas (${items.length})` },
              {
                value: 'unread',
                label: `Sin leer (${items.filter((n) => !n.isRead).length})`,
              },
            ]}
          />
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {loading && items.length === 0 ? (
            <p className="text-sm text-[var(--ms-text-muted)] text-center py-8">
              Cargando notificaciones...
            </p>
          ) : visibleItems.length === 0 ? (
            <EmptyState
              icon={<Bell className="w-5 h-5" />}
              title={filterMode === 'unread' ? 'Sin notificaciones pendientes' : 'Sin notificaciones'}
              description="Aquí aparecerán solicitudes de amistad, mensajes, invitaciones y logros."
            />
          ) : (
            visibleItems.map((n) => (
              <div
                key={n.id}
                className={`rounded-2xl border p-3.5 transition-colors ${
                  n.isRead
                    ? 'ms-surface border-[var(--ms-border-subtle)]'
                    : 'border-[rgba(var(--ms-accent-rgb),0.45)] bg-[rgba(var(--ms-accent-rgb),0.08)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.isRead) markRead(n.id);
                      const dest = routeFromLink(n.linkPath);
                      if (dest) {
                        onNavigate(dest.route, dest.subTab);
                        onClose();
                      }
                    }}
                    className="text-left flex-1 min-w-0"
                  >
                    <p className="text-sm font-semibold text-[var(--ms-text)]">
                      {n.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--ms-text-muted)]">{n.body}</p>
                    <p className="mt-1 text-[11px] text-[var(--ms-text-muted)]/80 tabular-nums">
                      {new Date(n.createdAt).toLocaleString('es-ES', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => markRead(n.id)}
                        title="Marcar como leída"
                        className="rounded-lg p-1 text-[var(--ms-electric)] hover:bg-[rgba(var(--ms-accent-rgb),0.14)]"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteNotif(n.id)}
                      title="Eliminar"
                      className="rounded-lg p-1 text-[var(--ms-text-muted)] hover:text-rose-600 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
