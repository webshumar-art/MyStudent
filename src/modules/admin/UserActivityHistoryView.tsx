import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bot,
  Calendar,
  Clock,
  Compass,
  Gamepad2,
  GraduationCap,
  History,
  LogIn,
  LogOut,
  MapPin,
  Monitor,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';

export interface ActivityTimelineEntry {
  id: string;
  source: 'LIVE_LOG' | 'ACADEMIC_RECORD';
  eventType: string;
  route: string;
  routeLabel: string;
  subTab: string;
  activity: string;
  roomContext: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface UserActivityHistoryResponse {
  user: {
    id: string;
    displayName: string;
    username: string | null;
    email: string;
    avatarUrl: string | null;
    role: string;
    status: string;
    lastSeenAt: string | null;
    lastRoute: string;
    lastSubTab: string;
    currentActivity: string;
  };
  rangeDays: number;
  maxRetentionDays: number;
  sinceIso: string;
  untilIso: string;
  summary: {
    totalEvents: number;
    activeDaysCount: number;
    distinctRoutesCount: number;
    roomsVisited: string[];
    routeBreakdown: Array<{
      route: string;
      label: string;
      count: number;
      percentage: number;
    }>;
  };
  timeline: ActivityTimelineEntry[];
}

const DAY_PRESETS = [
  { days: 1, label: 'Últimas 24h' },
  { days: 7, label: 'Última semana (7d)' },
  { days: 14, label: '14 días' },
  { days: 30, label: 'Último mes (máx. 30d)' },
] as const;

const ROUTE_FILTERS = [
  { key: '', label: 'Todas las secciones' },
  { key: 'dashboard', label: 'Inicio' },
  { key: 'study', label: 'Estudio' },
  { key: 'ai', label: 'MyStudent AI' },
  { key: 'community', label: 'Comunidad' },
  { key: 'calendar', label: 'Calendario' },
  { key: 'party', label: 'Party' },
  { key: 'games', label: 'Hide & Seek 3D' },
  { key: 'profile', label: 'Perfil' },
] as const;

function getEventBadgeInfo(eventType: string): {
  label: string;
  cls: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  switch (eventType) {
    case 'SESSION_START':
      return {
        label: 'Conexión',
        cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
        Icon: LogIn,
      };
    case 'SESSION_END':
      return {
        label: 'Desconexión',
        cls: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
        Icon: LogOut,
      };
    case 'NAVIGATION':
    case 'ACTIVITY_HINT':
      return {
        label: 'Ubicación',
        cls: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
        Icon: Compass,
      };
    case 'ACADEMIC_ACTION':
    case 'STUDY_ACTION':
      return {
        label: 'Estudio',
        cls: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
        Icon: GraduationCap,
      };
    case 'AI_ACTION':
      return {
        label: 'IA',
        cls: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30',
        Icon: Bot,
      };
    case 'COMMUNITY_ACTION':
      return {
        label: 'Comunidad',
        cls: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
        Icon: Users,
      };
    case 'PARTY_ACTION':
    case 'GAME_ACTION':
      return {
        label: 'Juego / Party',
        cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
        Icon: Gamepad2,
      };
    case 'ROOM_JOIN':
    case 'VOICE_JOIN':
      return {
        label: 'Sala / Voz',
        cls: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30',
        Icon: Activity,
      };
    case 'SCREEN_SHARE':
      return {
        label: 'Pantalla',
        cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
        Icon: Monitor,
      };
    default:
      return {
        label: 'Actividad',
        cls: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
        Icon: Activity,
      };
  }
}

function formatDayHeading(iso: string): string {
  const target = new Date(iso);
  const now = new Date();
  const todayKey = now.toISOString().slice(0, 10);
  const yesterday = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  const targetKey = target.toISOString().slice(0, 10);
  if (targetKey === todayKey) return 'Hoy';
  if (targetKey === yesterday) return 'Ayer';
  return target.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
}

export function UserActivityHistoryView({
  userId,
  compact = false,
}: {
  userId: string;
  compact?: boolean;
}) {
  const [days, setDays] = useState<number>(7);
  const [routeFilter, setRouteFilter] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<UserActivityHistoryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadHistory = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('days', String(days));
      if (routeFilter) params.set('route', routeFilter);
      if (debouncedQuery) params.set('q', debouncedQuery);
      params.set('limit', '350');
      const res = await apiFetch<UserActivityHistoryResponse>(
        `/api/admin/users/${encodeURIComponent(userId)}/history?${params.toString()}`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el historial.');
    } finally {
      setLoading(false);
    }
  }, [userId, days, routeFilter, debouncedQuery]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const groupedByDay = useMemo(() => {
    if (!data?.timeline) return [];
    const groups: Array<{ dayKey: string; label: string; items: ActivityTimelineEntry[] }> = [];
    const map = new Map<string, { dayKey: string; label: string; items: ActivityTimelineEntry[] }>();
    for (const item of data.timeline) {
      const dayKey = item.createdAt.slice(0, 10);
      let group = map.get(dayKey);
      if (!group) {
        group = {
          dayKey,
          label: formatDayHeading(item.createdAt),
          items: [],
        };
        map.set(dayKey, group);
        groups.push(group);
      }
      group.items.push(item);
    }
    return groups;
  }, [data]);

  return (
    <div className="space-y-4">
      {/* Range Selector + Search Toolbar */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-slate-900/60 p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {DAY_PRESETS.map((preset) => (
              <button
                key={preset.days}
                type="button"
                onClick={() => setDays(preset.days)}
                className={`rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-semibold transition-colors ${
                  days === preset.days
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              Máximo 30 días
            </span>
            <button
              type="button"
              onClick={() => void loadHistory()}
              className="rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Actualizar</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar acción, apunte, tarea, sala o ruta..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 min-h-[40px] text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {ROUTE_FILTERS.map((rf) => (
              <button
                key={rf.key || 'all'}
                type="button"
                onClick={() => setRouteFilter(rf.key)}
                className={`rounded-lg px-2.5 py-1.5 min-h-[36px] text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  routeFilter === rf.key
                    ? 'bg-slate-900 text-white dark:bg-blue-500/20 dark:text-blue-300 dark:border dark:border-blue-500/40'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700'
                }`}
              >
                {rf.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <LoadingState rows={compact ? 3 : 5} label="Cargando historial de actividad y ubicaciones" />
      ) : error ? (
        <div className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-4 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      ) : !data ? null : (
        <>
          {/* Summary KPIs + "Dónde ha estado" Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-5 grid grid-cols-3 gap-2">
              <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900/70 p-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Eventos</p>
                <p className="mt-1 text-lg sm:text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {data.summary.totalEvents}
                </p>
                <p className="text-[10px] text-slate-400">Últimos {data.rangeDays}d</p>
              </div>
              <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900/70 p-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Días activos</p>
                <p className="mt-1 text-lg sm:text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {data.summary.activeDaysCount}
                </p>
                <p className="text-[10px] text-slate-400">De {data.rangeDays} posibles</p>
              </div>
              <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900/70 p-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Secciones</p>
                <p className="mt-1 text-lg sm:text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {data.summary.distinctRoutesCount}
                </p>
                <p className="text-[10px] text-slate-400">Visitadas</p>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900/70 p-3 sm:p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-blue-500" />
                  <span>Dónde ha estado ({data.rangeDays === 1 ? '24h' : `${data.rangeDays} días`})</span>
                </h4>
                {data.summary.roomsVisited.length > 0 && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {data.summary.roomsVisited.length} salas visitadas
                  </span>
                )}
              </div>

              {data.summary.routeBreakdown.length === 0 ? (
                <p className="text-xs text-slate-400">Sin ubicaciones registradas en este periodo.</p>
              ) : (
                <div className="space-y-1.5">
                  {data.summary.routeBreakdown.slice(0, 5).map((item) => (
                    <div key={item.route} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {item.label}
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {item.count} ({item.percentage}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                          style={{ width: `${Math.max(4, item.percentage)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {data.summary.roomsVisited.length > 0 && (
                <div className="pt-1.5 border-t border-slate-100 dark:border-white/10 flex flex-wrap gap-1.5">
                  {data.summary.roomsVisited.slice(0, 6).map((room) => (
                    <span
                      key={room}
                      className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-mono text-slate-600 dark:text-slate-300"
                    >
                      {room}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Chronological Day-by-Day Timeline ("Todo lo que ha hecho") */}
          {groupedByDay.length === 0 ? (
            <EmptyState
              icon={<History className="w-5 h-5" />}
              title="Sin actividad en este periodo"
              description={`No se encontraron movimientos ni acciones en los últimos ${data.rangeDays} días.`}
            />
          ) : (
            <div className="space-y-4">
              {groupedByDay.map((group) => (
                <div
                  key={group.dayKey}
                  className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900/70 overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 bg-slate-50/90 dark:bg-slate-900 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between">
                    <span className="text-xs font-bold capitalize text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-blue-500" />
                      {group.label}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {group.items.length} registros
                    </span>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-white/5">
                    {group.items.map((item) => {
                      const badge = getEventBadgeInfo(item.eventType);
                      const BadgeIcon = badge.Icon;
                      return (
                        <div
                          key={item.id}
                          className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/60 dark:hover:bg-slate-800/30 text-xs"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className={`mt-0.5 inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold shrink-0 ${badge.cls}`}
                            >
                              <BadgeIcon className="w-3 h-3" />
                              <span>{badge.label}</span>
                            </span>
                            <div className="min-w-0">
                              <p className="font-medium text-slate-800 dark:text-slate-100 leading-snug">
                                {item.activity}
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                <span className="font-semibold text-blue-600 dark:text-blue-400">
                                  {item.routeLabel}
                                </span>
                                {item.roomContext && (
                                  <span className="font-mono text-amber-600 dark:text-amber-300">
                                    · {item.roomContext}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0 pl-8 sm:pl-0">
                            {new Date(item.createdAt).toLocaleTimeString('es-ES', {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function UserActivityHistoryModal({
  user,
  onClose,
  onOpenDossier,
}: {
  user: {
    id: string;
    displayName: string;
    username?: string | null;
    email?: string;
    avatarUrl?: string | null;
    isOnline?: boolean;
  } | null;
  onClose: () => void;
  onOpenDossier?: (userId: string) => void;
}) {
  if (!user) return null;

  return (
    <div
      className="fixed inset-0 z-[92] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-4xl max-h-[93dvh] flex flex-col overflow-hidden rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-2xl">
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/90 dark:bg-slate-900/90">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar name={user.displayName} src={user.avatarUrl || null} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm sm:text-base font-bold truncate">
                  Historial de actividad · {user.displayName}
                </h2>
                {user.isOnline !== undefined && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${
                      user.isOnline
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {user.isOnline ? 'En línea' : 'Desconectado'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Dónde ha estado y qué ha hecho · Última semana por defecto (máx. 30 días)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenDossier && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDossier(user.id);
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 min-h-[38px] text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 hidden sm:inline-flex items-center"
              >
                Abrir expediente
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 min-w-[38px] min-h-[38px] flex items-center justify-center"
              aria-label="Cerrar historial"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5">
          <UserActivityHistoryView userId={user.id} />
        </div>
      </div>
    </div>
  );
}
