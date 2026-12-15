import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Award,
  Coins,
  Eye,
  FileWarning,
  Gamepad2,
  Plus,
  RefreshCw,
  Save,
  ScrollText,
  Search,
  Settings2,
  ShieldAlert,
  Users,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { getSupabaseBrowserClient } from '../../lib/supabase.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import { BarComparisonChart, LineTrendChart } from '../../components/charts/AnalyticsCharts.tsx';
import {
  ConfirmPartyRoomActionModal,
  EconomyAdjustModal,
  IssuePartySanctionModal,
  PartyPlayerDetailModal,
  PartyRoomDetailModal,
  ResolvePartyReportModal,
} from './AdminPartyModals.tsx';
import type {
  AdminPartyDashboardData,
  AdminPartyGameConfigRow,
  AdminPartyGlobalConfig,
  AdminPartyPlayerRow,
  AdminPartyReportRow,
  AdminPartyRewardRuleRow,
  AdminPartyRoomRow,
  PartyGameType,
} from '../../types/party.ts';

type PartyAdminSection =
  | 'overview'
  | 'games'
  | 'rooms'
  | 'players'
  | 'moderation'
  | 'economy'
  | 'config'
  | 'logs';

interface PartyEconomyResponse {
  economyConfig: AdminPartyGlobalConfig['economyConfigJson'];
  rules: AdminPartyRewardRuleRow[];
  cosmetics: Array<{
    id: string;
    slug: string;
    category: string;
    name: string;
    priceCoins: number;
    isActive: boolean;
  }>;
  recentTransactions: Array<{
    id: string;
    displayName: string;
    amount: number;
    sourceType: string;
    description: string;
    createdAt: string;
  }>;
  seasons: Array<{
    id: string;
    name: string;
    status: string;
    startsAt: string;
    endsAt: string;
  }>;
}

interface PartyLogsResponse {
  events: Array<{
    id: string;
    category: string;
    severity: string;
    gameType: string | null;
    roomId: string | null;
    actorName: string;
    targetUserName: string | null;
    message: string;
    createdAt: string;
  }>;
}

export function AdminPartyPanel({ isAdmin }: { isAdmin: boolean }) {
  const { showToast } = useToast();
  const [section, setSection] = useState<PartyAdminSection>('overview');
  const [loading, setLoading] = useState(false);
  const [realtimeLive, setRealtimeLive] = useState(false);
  const sectionRef = useRef<PartyAdminSection>(section);
  sectionRef.current = section;

  // 1. Overview
  const [periodDays, setPeriodDays] = useState<7 | 30 | 90>(30);
  const [dashboard, setDashboard] = useState<AdminPartyDashboardData | null>(null);

  // 2. Minigames
  const [games, setGames] = useState<AdminPartyGameConfigRow[]>([]);
  const [savingGame, setSavingGame] = useState<PartyGameType | null>(null);

  // 3. Rooms
  const [rooms, setRooms] = useState<AdminPartyRoomRow[]>([]);
  const [roomSearch, setRoomSearch] = useState('');
  const [debouncedRoomSearch, setDebouncedRoomSearch] = useState('');
  const [roomStatusFilter, setRoomStatusFilter] = useState('ALL');
  const [roomVisFilter, setRoomVisFilter] = useState('ALL');
  const [inspectRoomId, setInspectRoomId] = useState<string | null>(null);
  const [confirmRoomAction, setConfirmRoomAction] = useState<{
    room: AdminPartyRoomRow;
    action: 'close' | 'finish';
  } | null>(null);

  // 4. Players
  const [players, setPlayers] = useState<AdminPartyPlayerRow[]>([]);
  const [playerQuery, setPlayerQuery] = useState('');
  const [debouncedPlayerQuery, setDebouncedPlayerQuery] = useState('');
  const [inspectPlayerId, setInspectPlayerId] = useState<string | null>(null);
  const [sanctionTarget, setSanctionTarget] = useState<{ userId: string; displayName: string } | null>(null);
  const [economyAdjustTarget, setEconomyAdjustTarget] = useState<{
    userId: string;
    displayName: string;
  } | null>(null);

  // 5. Moderation
  const [reports, setReports] = useState<AdminPartyReportRow[]>([]);
  const [reportFilter, setReportFilter] = useState('ALL');
  const [activeReport, setActiveReport] = useState<AdminPartyReportRow | null>(null);

  // 6. Economy & Rewards
  const [economy, setEconomy] = useState<PartyEconomyResponse | null>(null);
  const [newRuleSlug, setNewRuleSlug] = useState('');
  const [newRuleTitle, setNewRuleTitle] = useState('');
  const [newRuleType, setNewRuleType] = useState<'ACHIEVEMENT' | 'MISSION' | 'SEASON_BONUS'>('ACHIEVEMENT');
  const [newRuleMetric, setNewRuleMetric] = useState<'MATCHES' | 'WINS' | 'MVPS' | 'POINTS'>('MATCHES');
  const [newRuleTarget, setNewRuleTarget] = useState(5);
  const [newRuleXp, setNewRuleXp] = useState(50);
  const [newRuleCoins, setNewRuleCoins] = useState(20);

  // 7. Global Config
  const [globalConfig, setGlobalConfig] = useState<AdminPartyGlobalConfig | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  // 8. Logs
  const [logs, setLogs] = useState<PartyLogsResponse['events']>([]);
  const [logCatFilter, setLogCatFilter] = useState('ALL');
  const [logSevFilter, setLogSevFilter] = useState('ALL');
  const [logGameFilter, setLogGameFilter] = useState('ALL');
  const [logQuery, setLogQuery] = useState('');
  const [debouncedLogQuery, setDebouncedLogQuery] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedRoomSearch(roomSearch), 280);
    return () => clearTimeout(t);
  }, [roomSearch]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedPlayerQuery(playerQuery), 280);
    return () => clearTimeout(t);
  }, [playerQuery]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedLogQuery(logQuery), 280);
    return () => clearTimeout(t);
  }, [logQuery]);

  const loadSectionData = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoading(true);
      try {
        if (section === 'overview') {
          const res = await apiFetch<AdminPartyDashboardData>(
            `/api/admin/party/dashboard?days=${periodDays}`
          );
          setDashboard(res);
        } else if (section === 'games') {
          const res = await apiFetch<{ games: AdminPartyGameConfigRow[] }>('/api/admin/party/games');
          setGames(res.games);
        } else if (section === 'rooms') {
          const qs = new URLSearchParams({
            status: roomStatusFilter,
            visibility: roomVisFilter,
            q: debouncedRoomSearch,
          });
          const res = await apiFetch<{ rooms: AdminPartyRoomRow[] }>(`/api/admin/party/rooms?${qs}`);
          setRooms(res.rooms);
        } else if (section === 'players') {
          const qs = new URLSearchParams({ q: debouncedPlayerQuery });
          const res = await apiFetch<{ players: AdminPartyPlayerRow[] }>(
            `/api/admin/party/players?${qs}`
          );
          setPlayers(res.players);
        } else if (section === 'moderation') {
          const res = await apiFetch<{ reports: AdminPartyReportRow[] }>(
            `/api/admin/party/moderation?status=${reportFilter}`
          );
          setReports(res.reports);
        } else if (section === 'economy') {
          const res = await apiFetch<PartyEconomyResponse>('/api/admin/party/economy');
          setEconomy(res);
        } else if (section === 'config') {
          const res = await apiFetch<{ config: AdminPartyGlobalConfig }>('/api/admin/party/config');
          setGlobalConfig(res.config);
        } else if (section === 'logs') {
          const qs = new URLSearchParams({
            category: logCatFilter,
            severity: logSevFilter,
            gameType: logGameFilter,
            q: debouncedLogQuery,
          });
          const res = await apiFetch<PartyLogsResponse>(`/api/admin/party/logs?${qs}`);
          setLogs(res.events);
        }
      } catch (err) {
        if (!opts?.silent) {
          showToast(err instanceof Error ? err.message : 'Error cargando datos de Party.', 'error');
        }
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [
      section,
      periodDays,
      roomStatusFilter,
      roomVisFilter,
      debouncedRoomSearch,
      debouncedPlayerQuery,
      reportFilter,
      logCatFilter,
      logSevFilter,
      logGameFilter,
      debouncedLogQuery,
      showToast,
    ]
  );

  const loadSectionDataRef = useRef(loadSectionData);
  loadSectionDataRef.current = loadSectionData;

  useEffect(() => {
    void loadSectionData();
  }, [loadSectionData]);

  // Real-time subscription for Admin Party live telemetry, rooms, reports, sanctions & logs
  useEffect(() => {
    let cancelled = false;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let channel: { unsubscribe: () => void } | null = null;

    const triggerSilentRefresh = (relevantSections?: PartyAdminSection[]) => {
      if (cancelled) return;
      if (relevantSections && !relevantSections.includes(sectionRef.current)) {
        return;
      }
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (!cancelled) {
          void loadSectionDataRef.current({ silent: true });
        }
      }, 280);
    };

    void getSupabaseBrowserClient().then((sb) => {
      if (!sb || cancelled) return;
      const ch = sb.channel('mystudent-party-admin');
      ch.on('broadcast', { event: 'mystudent_event' }, (msg) => {
        const evt = msg?.payload as { type?: string; payload?: Record<string, unknown> } | undefined;
        if (!evt?.type) return;
        const scope = String(evt.payload?.scope || '');
        if (evt.type === 'party:admin_update' || evt.type === 'party:runtime_updated') {
          if (scope === 'rooms') {
            triggerSilentRefresh(['overview', 'rooms']);
          } else if (scope === 'reports' || scope === 'moderation') {
            triggerSilentRefresh(['overview', 'moderation', 'players']);
          } else if (scope === 'logs') {
            triggerSilentRefresh(['overview', 'logs']);
          } else if (scope === 'games') {
            triggerSilentRefresh(['overview', 'games']);
          } else if (scope === 'config') {
            triggerSilentRefresh(['overview', 'config']);
          } else if (scope === 'economy') {
            triggerSilentRefresh(['overview', 'economy', 'players']);
          } else {
            triggerSilentRefresh(['overview', 'rooms', 'moderation', 'logs', 'players', 'economy']);
          }
        }
      })
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'party_rooms' },
          () => triggerSilentRefresh(['overview', 'rooms'])
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'party_reports' },
          () => triggerSilentRefresh(['overview', 'moderation', 'players'])
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'party_player_sanctions' },
          () => triggerSilentRefresh(['overview', 'moderation', 'players'])
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'party_system_events' },
          () => triggerSilentRefresh(['overview', 'logs'])
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'party_global_config' },
          () => triggerSilentRefresh(['overview', 'config'])
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'party_game_configs' },
          () => triggerSilentRefresh(['overview', 'games'])
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'party_rewards_rules' },
          () => triggerSilentRefresh(['economy'])
        )
        .subscribe((status) => {
          if (!cancelled) {
            setRealtimeLive(status === 'SUBSCRIBED');
          }
        });
      channel = ch;
    });

    return () => {
      cancelled = true;
      setRealtimeLive(false);
      if (debounceTimer) clearTimeout(debounceTimer);
      if (channel) {
        try {
          channel.unsubscribe();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const handleSaveGame = async (game: AdminPartyGameConfigRow) => {
    setSavingGame(game.gameType);
    try {
      await apiFetch(`/api/admin/party/games/${game.gameType}`, {
        method: 'PATCH',
        body: JSON.stringify({
          isEnabled: game.isEnabled,
          matchmakingEnabled: game.matchmakingEnabled,
          publicEnabled: game.publicEnabled,
          privateEnabled: game.privateEnabled,
          minPlayers: game.minPlayers,
          minDurationSec: game.minDurationSec,
          maxDurationSec: game.maxDurationSec,
          defaultDurationSec: game.defaultDurationSec,
          xpMultiplier: game.xpMultiplier,
          coinsMultiplier: game.coinsMultiplier,
        }),
      });
      showToast(`${game.shortTitle} actualizado.`, 'success');
      void loadSectionData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar.', 'error');
    } finally {
      setSavingGame(null);
    }
  };

  const handleSaveGlobalConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!globalConfig) return;
    setSavingConfig(true);
    try {
      const res = await apiFetch<{ config: AdminPartyGlobalConfig }>('/api/admin/party/config', {
        method: 'PATCH',
        body: JSON.stringify(globalConfig),
      });
      setGlobalConfig(res.config);
      showToast('Configuración global de MyStudent Party guardada.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar la configuración.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleCreateRewardRule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/party/economy/rules', {
        method: 'POST',
        body: JSON.stringify({
          slug: newRuleSlug,
          ruleType: newRuleType,
          title: newRuleTitle,
          targetMetric: newRuleMetric,
          targetValue: newRuleTarget,
          xpReward: newRuleXp,
          coinsReward: newRuleCoins,
          isActive: true,
        }),
      });
      showToast('Regla de recompensa guardada.', 'success');
      setNewRuleSlug('');
      setNewRuleTitle('');
      void loadSectionData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar la regla.', 'error');
    }
  };

  const subTabs: Array<{ id: PartyAdminSection; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Resumen', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'games', label: 'Minijuegos', icon: <Gamepad2 className="w-3.5 h-3.5" /> },
    { id: 'rooms', label: 'Salas y partidas', icon: <Eye className="w-3.5 h-3.5" /> },
    { id: 'players', label: 'Jugadores', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'moderation', label: 'Moderación', icon: <ShieldAlert className="w-3.5 h-3.5" /> },
    { id: 'economy', label: 'Recompensas', icon: <Coins className="w-3.5 h-3.5" /> },
    { id: 'config', label: 'Configuración', icon: <Settings2 className="w-3.5 h-3.5" /> },
    { id: 'logs', label: 'Registros', icon: <ScrollText className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Section Selector */}
      <section className="ms-surface rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Administración de MyStudent Party
            </p>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Control operativo, minijuegos, salas, economía y moderación
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <span
                className={`w-2 h-2 rounded-full ${
                  realtimeLive ? 'bg-emerald-500' : 'bg-slate-400'
                }`}
              />
              <span>{realtimeLive ? 'En vivo' : 'Sincronizado'}</span>
            </span>
            <button
              type="button"
              onClick={() => void loadSectionData()}
              className="ms-surface-inset rounded-xl px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-blue-600' : ''}`} />
              <span>{loading ? 'Actualizando...' : 'Actualizar'}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-5 border-b border-[var(--ms-border-subtle)] overflow-x-auto" role="tablist">
          {subTabs.map((t) => {
            const active = section === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSection(t.id)}
                className={`relative inline-flex items-center gap-1.5 pb-2.5 pt-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-[var(--ms-electric)]'
                    : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {active && (
                  <span className="pointer-events-none absolute left-0 right-0 -bottom-px h-[2px] rounded-full bg-[var(--ms-electric)]" />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {loading &&
      ((section === 'overview' && !dashboard) ||
        (section === 'games' && games.length === 0) ||
        (section === 'economy' && !economy) ||
        (section === 'config' && !globalConfig)) ? (
        <LoadingState rows={4} label="Cargando administración de MyStudent Party..." />
      ) : null}

      {/* 3.1 DASHBOARD GENERAL */}
      {section === 'overview' && dashboard && (
        <div className="space-y-6">
          <div className="flex items-center justify-end gap-1.5">
            {([7, 30, 90] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setPeriodDays(days)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                  periodDays === days
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'ms-surface-inset text-slate-600 dark:text-slate-300'
                }`}
              >
                {days} días
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
            <MetricTile label="Jugadores conectados" value={dashboard.metrics.connectedPlayers} />
            <MetricTile label="Partidas activas" value={dashboard.metrics.activeMatches} accent="blue" />
            <MetricTile label="Salas públicas abiertas" value={dashboard.metrics.openPublicRooms} />
            <MetricTile label="Salas privadas activas" value={dashboard.metrics.activePrivateRooms} />
            <MetricTile label="Partidas finalizadas" value={dashboard.metrics.finishedMatches} />
            <MetricTile label={`Partidas (${periodDays}d)`} value={dashboard.metrics.matchesInPeriod} />
            <MetricTile
              label={`Jugadores activos (${periodDays}d)`}
              value={dashboard.metrics.activePartyUsersPeriod}
            />
            <MetricTile
              label="Reportes pendientes"
              value={dashboard.metrics.pendingReports}
              accent={dashboard.metrics.pendingReports > 0 ? 'amber' : undefined}
            />
            <MetricTile label="Sanciones activas" value={dashboard.metrics.activeSanctions} />
            <MetricTile
              label={`Errores (${periodDays}d)`}
              value={dashboard.metrics.errorsInPeriod}
              accent={dashboard.metrics.errorsInPeriod > 0 ? 'rose' : undefined}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-7 ms-surface rounded-3xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Actividad diaria: partidas iniciadas vs incidencias
              </h3>
              <LineTrendChart
                data={dashboard.trendSeries.map((pt) => ({
                  label: pt.label,
                  value: pt.matches,
                  secondaryValue: pt.errors,
                }))}
                primaryLabel="Partidas iniciadas"
                secondaryLabel="Errores técnicos"
                secondaryColor="#E11D48"
              />
            </section>

            <section className="lg:col-span-5 ms-surface rounded-3xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Minijuegos más jugados ({periodDays}d)
              </h3>
              <BarComparisonChart
                items={dashboard.topMinigames.map((g) => ({
                  label: g.title,
                  value: g.roundsCount,
                }))}
              />
            </section>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="ms-surface rounded-3xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Actividad reciente de Party
              </h3>
              <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
                {dashboard.recentActivity.length === 0 ? (
                  <p className="text-slate-400">Sin eventos recientes registrados.</p>
                ) : (
                  dashboard.recentActivity.map((ev) => (
                    <div key={ev.id} className="rounded-2xl bg-white/60 dark:bg-slate-900/50 px-3.5 py-2.5">
                      <p className="font-medium text-slate-800 dark:text-slate-100">{ev.message}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {ev.category} · {new Date(ev.createdAt).toLocaleString('es-ES')}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="ms-surface rounded-3xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Errores e incidencias recientes
              </h3>
              <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
                {dashboard.recentErrors.length === 0 ? (
                  <p className="text-emerald-600 dark:text-emerald-400 font-medium">
                    Sin errores técnicos registrados recientemente.
                  </p>
                ) : (
                  dashboard.recentErrors.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 py-2.5"
                    >
                      <p className="font-semibold text-rose-800 dark:text-rose-200">{ev.message}</p>
                      <p className="text-[11px] text-rose-600/80 dark:text-rose-400 mt-0.5">
                        {ev.category} {ev.gameType ? `· ${ev.gameType}` : ''} ·{' '}
                        {new Date(ev.createdAt).toLocaleString('es-ES')}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* 3.2 GESTIÓN DE MINIJUEGOS */}
      {section === 'games' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {games.map((g) => (
            <section key={g.gameType} className="ms-surface rounded-3xl p-5 space-y-4 text-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400 tabular-nums">
                    {g.roundsPlayedTotal} rondas jugadas · {g.errorsCount7d} errores (7d)
                  </p>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {g.title}
                  </h3>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">{g.description}</p>
                </div>
                <span
                  className={`rounded-xl px-2.5 py-1 font-semibold ${
                    g.isEnabled
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {g.isEnabled ? 'Activo' : 'Desactivado'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={g.isEnabled}
                    onChange={(e) =>
                      setGames((prev) =>
                        prev.map((row) =>
                          row.gameType === g.gameType ? { ...row, isEnabled: e.target.checked } : row
                        )
                      )
                    }
                  />
                  <span>Habilitado</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={g.matchmakingEnabled}
                    onChange={(e) =>
                      setGames((prev) =>
                        prev.map((row) =>
                          row.gameType === g.gameType
                            ? { ...row, matchmakingEnabled: e.target.checked }
                            : row
                        )
                      )
                    }
                  />
                  <span>Matchmaking</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={g.publicEnabled}
                    onChange={(e) =>
                      setGames((prev) =>
                        prev.map((row) =>
                          row.gameType === g.gameType
                            ? { ...row, publicEnabled: e.target.checked }
                            : row
                        )
                      )
                    }
                  />
                  <span>Públicas</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={g.privateEnabled}
                    onChange={(e) =>
                      setGames((prev) =>
                        prev.map((row) =>
                          row.gameType === g.gameType
                            ? { ...row, privateEnabled: e.target.checked }
                            : row
                        )
                      )
                    }
                  />
                  <span>Privadas</span>
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-slate-500">Mín. jugadores</span>
                  <input
                    type="number"
                    min={2}
                    max={8}
                    disabled={!isAdmin}
                    value={g.minPlayers}
                    onChange={(e) =>
                      setGames((prev) =>
                        prev.map((row) =>
                          row.gameType === g.gameType
                            ? { ...row, minPlayers: Number(e.target.value) }
                            : row
                        )
                      )
                    }
                    className="w-full rounded-xl ms-surface-inset px-3 py-1.5 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Duración def. (s)</span>
                  <input
                    type="number"
                    min={20}
                    max={300}
                    disabled={!isAdmin}
                    value={g.defaultDurationSec}
                    onChange={(e) =>
                      setGames((prev) =>
                        prev.map((row) =>
                          row.gameType === g.gameType
                            ? { ...row, defaultDurationSec: Number(e.target.value) }
                            : row
                        )
                      )
                    }
                    className="w-full rounded-xl ms-surface-inset px-3 py-1.5 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Multiplicador XP (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    disabled={!isAdmin}
                    value={g.xpMultiplier}
                    onChange={(e) =>
                      setGames((prev) =>
                        prev.map((row) =>
                          row.gameType === g.gameType
                            ? { ...row, xpMultiplier: Number(e.target.value) }
                            : row
                        )
                      )
                    }
                    className="w-full rounded-xl ms-surface-inset px-3 py-1.5 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Multiplicador Coins (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    disabled={!isAdmin}
                    value={g.coinsMultiplier}
                    onChange={(e) =>
                      setGames((prev) =>
                        prev.map((row) =>
                          row.gameType === g.gameType
                            ? { ...row, coinsMultiplier: Number(e.target.value) }
                            : row
                        )
                      )
                    }
                    className="w-full rounded-xl ms-surface-inset px-3 py-1.5 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Mín. seg</span>
                  <input
                    type="number"
                    min={20}
                    max={180}
                    disabled={!isAdmin}
                    value={g.minDurationSec}
                    onChange={(e) =>
                      setGames((prev) =>
                        prev.map((row) =>
                          row.gameType === g.gameType
                            ? { ...row, minDurationSec: Number(e.target.value) }
                            : row
                        )
                      )
                    }
                    className="w-full rounded-xl ms-surface-inset px-3 py-1.5 tabular-nums"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Máx. seg</span>
                  <input
                    type="number"
                    min={30}
                    max={300}
                    disabled={!isAdmin}
                    value={g.maxDurationSec}
                    onChange={(e) =>
                      setGames((prev) =>
                        prev.map((row) =>
                          row.gameType === g.gameType
                            ? { ...row, maxDurationSec: Number(e.target.value) }
                            : row
                        )
                      )
                    }
                    className="w-full rounded-xl ms-surface-inset px-3 py-1.5 tabular-nums"
                  />
                </label>
              </div>

              {isAdmin && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingGame === g.gameType}
                    onClick={() => void handleSaveGame(g)}
                    className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingGame === g.gameType ? 'Guardando...' : 'Guardar minijuego'}</span>
                  </button>
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* 3.3 GESTIÓN DE SALAS Y PARTIDAS */}
      {section === 'rooms' && (
        <section className="ms-surface rounded-3xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Salas y partidas ({rooms.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={roomSearch}
                onChange={(e) => setRoomSearch(e.target.value)}
                placeholder="Buscar por código, sala o host..."
                className="rounded-xl ms-surface-inset px-3 py-2 w-52"
              />
              <Select
                value={roomStatusFilter}
                onChange={setRoomStatusFilter}
                className="min-w-[148px]"
                options={[
                  { value: 'ALL', label: 'Todos estados' },
                  { value: 'LOBBY', label: 'LOBBY' },
                  { value: 'IN_GAME', label: 'IN_GAME' },
                  { value: 'ROUND_RESULTS', label: 'ROUND_RESULTS' },
                  { value: 'FINISHED', label: 'FINISHED' },
                  { value: 'CLOSED', label: 'CLOSED' },
                ]}
              />
              <Select
                value={roomVisFilter}
                onChange={setRoomVisFilter}
                className="min-w-[165px]"
                options={[
                  { value: 'ALL', label: 'Todas visibilidades' },
                  { value: 'PUBLIC', label: 'Públicas' },
                  { value: 'PRIVATE', label: 'Privadas' },
                ]}
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3">Sala / Código</th>
                  <th className="py-2 pr-3">Estado</th>
                  <th className="py-2 pr-3">Juego / Ronda</th>
                  <th className="py-2 pr-3">Jugadores</th>
                  <th className="py-2 pr-3">Host</th>
                  <th className="py-2 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rooms.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{r.name}</p>
                      <p className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                        {r.code} · {r.visibility}
                        {r.isStalled && (
                          <span className="ml-2 text-amber-600 font-semibold">· Estancada</span>
                        )}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{r.status}</td>
                    <td className="py-2.5 pr-3 tabular-nums">
                      {r.currentGame || '—'} · R{r.currentRound}/{r.totalRounds}
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums">
                      {r.connectedCount}/{r.playerCount} (máx {r.maxPlayers})
                    </td>
                    <td className="py-2.5 pr-3">{r.hostName}</td>
                    <td className="py-2.5 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => setInspectRoomId(r.id)}
                        className="ms-surface-inset rounded-xl px-2.5 py-1.5 font-semibold"
                      >
                        Detalle
                      </button>
                      {isAdmin && (r.status === 'IN_GAME' || r.status === 'ROUND_RESULTS') && (
                        <button
                          type="button"
                          onClick={() => setConfirmRoomAction({ room: r, action: 'finish' })}
                          className="rounded-xl bg-amber-600 text-white px-2.5 py-1.5 font-semibold"
                        >
                          Finalizar
                        </button>
                      )}
                      {r.status !== 'CLOSED' && (
                        <button
                          type="button"
                          onClick={() => setConfirmRoomAction({ room: r, action: 'close' })}
                          className="rounded-xl bg-rose-600 text-white px-2.5 py-1.5 font-semibold"
                        >
                          Cerrar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 3.4 GESTIÓN DE JUGADORES */}
      {section === 'players' && (
        <section className="ms-surface rounded-3xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Jugadores de MyStudent Party ({players.length})
            </h3>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={playerQuery}
                onChange={(e) => setPlayerQuery(e.target.value)}
                placeholder="Buscar jugador por nombre, usuario o email..."
                className="rounded-xl ms-surface-inset px-3 py-2 w-64"
              />
              <button
                type="button"
                onClick={() => void loadSectionData()}
                className="liquid-btn-primary rounded-xl px-3.5 py-2 font-semibold inline-flex items-center gap-1"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Buscar</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3">Estudiante</th>
                  <th className="py-2 pr-3">Partidas / V / MVP</th>
                  <th className="py-2 pr-3">Puntos / Coins</th>
                  <th className="py-2 pr-3">Reportes / Sanciones</th>
                  <th className="py-2 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {players.map((p) => (
                  <tr key={p.userId}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900 dark:text-white">{p.displayName}</p>
                      <p className="text-[11px] text-slate-500">
                        @{p.username || 'sin-usuario'} · Nv. {p.level} ({p.xp} XP)
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums">
                      {p.totalMatches} / {p.totalWins} / {p.totalMvp}
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums">
                      {p.totalPoints} pts · {p.studyCoins} Coins
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums">
                      <span className={p.reportsReceivedCount > 0 ? 'text-amber-600 font-semibold' : ''}>
                        {p.reportsReceivedCount} rep
                      </span>{' '}
                      ·{' '}
                      <span className={p.activeSanctionsCount > 0 ? 'text-rose-600 font-semibold' : ''}>
                        {p.activeSanctionsCount} sanc.
                      </span>
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => setInspectPlayerId(p.userId)}
                        className="ms-surface-inset rounded-xl px-2.5 py-1.5 font-semibold"
                      >
                        Ficha
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSanctionTarget({ userId: p.userId, displayName: p.displayName })
                        }
                        className="rounded-xl bg-rose-600 text-white px-2.5 py-1.5 font-semibold"
                      >
                        Sancionar
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            setEconomyAdjustTarget({ userId: p.userId, displayName: p.displayName })
                          }
                          className="rounded-xl bg-blue-600 text-white px-2.5 py-1.5 font-semibold"
                        >
                          XP / Coins
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 3.5 MODERACIÓN Y SEGURIDAD */}
      {section === 'moderation' && (
        <section className="ms-surface rounded-3xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Reportes de MyStudent Party ({reports.length})
            </h3>
            <Select
              value={reportFilter}
              onChange={setReportFilter}
              className="min-w-[165px]"
              options={[
                { value: 'ALL', label: 'Todos los estados' },
                { value: 'OPEN', label: 'Abiertos' },
                { value: 'IN_REVIEW', label: 'En revisión' },
                { value: 'RESOLVED', label: 'Resueltos' },
                { value: 'DISMISSED', label: 'Desestimados' },
              ]}
            />
          </div>

          {reports.length === 0 ? (
            <p className="text-slate-400 py-6 text-center">No hay reportes en este filtro.</p>
          ) : (
            <div className="space-y-2.5">
              {reports.map((rp) => (
                <div
                  key={rp.id}
                  className="ms-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                        {rp.status}
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {rp.targetType} · {rp.reason}
                      </span>
                    </div>
                    {rp.details && <p className="text-slate-600 dark:text-slate-300">{rp.details}</p>}
                    <p className="text-[11px] text-slate-500">
                      Reporta: {rp.reporterName}
                      {rp.targetUserName ? ` · Señalado: ${rp.targetUserName}` : ''}
                      {rp.roomCode ? ` · Sala: ${rp.roomName} (${rp.roomCode})` : ''}
                      {' · '}
                      {new Date(rp.createdAt).toLocaleString('es-ES')}
                    </p>
                    {rp.resolutionNote && (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                        Resolución: {rp.resolutionNote}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveReport(rp)}
                    className="liquid-btn-primary rounded-xl px-4 py-2 font-semibold"
                  >
                    Gestionar
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3.6 RECOMPENSAS Y PROGRESIÓN */}
      {section === 'economy' && economy && (
        <div className="space-y-6 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="ms-surface rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Reglas de logros y bonificaciones Party ({economy.rules.length})
                </h3>
                <Award className="w-4 h-4 text-blue-600" />
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto">
                {economy.rules.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl bg-white/60 dark:bg-slate-900/50 p-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {r.title} <span className="font-mono text-[10px] text-slate-400">({r.slug})</span>
                      </p>
                      <p className="text-slate-500">
                        Meta: {r.targetValue} {r.targetMetric} · +{r.xpReward} XP · +{r.coinsReward} Coins
                      </p>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch('/api/admin/party/economy/rules', {
                            method: 'POST',
                            body: JSON.stringify({ ...r, isActive: !r.isActive }),
                          });
                          void loadSectionData();
                        }}
                        className={`rounded-xl px-3 py-1.5 font-semibold ${
                          r.isActive
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : 'ms-surface-inset text-slate-500'
                        }`}
                      >
                        {r.isActive ? 'Activa' : 'Pausada'}
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {isAdmin && (
                <form onSubmit={handleCreateRewardRule} className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2.5">
                  <p className="font-semibold text-slate-700 dark:text-slate-200">Nueva regla automática</p>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={newRuleSlug}
                      onChange={(e) => setNewRuleSlug(e.target.value)}
                      placeholder="slug (ej: mvp-pro)"
                      className="rounded-xl ms-surface-inset px-3 py-2"
                    />
                    <input
                      type="text"
                      required
                      value={newRuleTitle}
                      onChange={(e) => setNewRuleTitle(e.target.value)}
                      placeholder="Título visible"
                      className="rounded-xl ms-surface-inset px-3 py-2"
                    />
                    <Select
                      value={newRuleType}
                      onChange={(val) => setNewRuleType(val as 'ACHIEVEMENT' | 'MISSION' | 'SEASON_BONUS')}
                      options={[
                        { value: 'ACHIEVEMENT', label: 'Logro' },
                        { value: 'MISSION', label: 'Misión' },
                        { value: 'SEASON_BONUS', label: 'Bonus temporada' },
                      ]}
                    />
                    <Select
                      value={newRuleMetric}
                      onChange={(val) => setNewRuleMetric(val as 'MATCHES' | 'WINS' | 'MVPS' | 'POINTS')}
                      options={[
                        { value: 'MATCHES', label: 'Partidas jugadas' },
                        { value: 'WINS', label: 'Victorias' },
                        { value: 'MVPS', label: 'MVPs' },
                        { value: 'POINTS', label: 'Puntos acumulados' },
                      ]}
                    />
                    <input
                      type="number"
                      min={1}
                      value={newRuleTarget}
                      onChange={(e) => setNewRuleTarget(Number(e.target.value))}
                      placeholder="Meta"
                      className="rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        min={0}
                        value={newRuleXp}
                        onChange={(e) => setNewRuleXp(Number(e.target.value))}
                        placeholder="XP"
                        className="rounded-xl ms-surface-inset px-2.5 py-2 tabular-nums"
                      />
                      <input
                        type="number"
                        min={0}
                        value={newRuleCoins}
                        onChange={(e) => setNewRuleCoins(Number(e.target.value))}
                        placeholder="Coins"
                        className="rounded-xl ms-surface-inset px-2.5 py-2 tabular-nums"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="liquid-btn-primary rounded-xl px-4 py-2 font-semibold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Crear regla</span>
                  </button>
                </form>
              )}
            </section>

            <section className="ms-surface rounded-3xl p-5 space-y-4">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Catálogo de cosméticos 2D ({economy.cosmetics.length})
              </h3>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {economy.cosmetics.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-2xl bg-white/60 dark:bg-slate-900/50 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{c.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {c.category} · {c.priceCoins} Study Coins
                      </p>
                    </div>
                    {isAdmin && (
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={5000}
                          defaultValue={c.priceCoins}
                          onBlur={async (e) => {
                            const val = Number(e.target.value);
                            if (val === c.priceCoins) return;
                            await apiFetch(`/api/admin/party/economy/cosmetics/${c.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ priceCoins: val }),
                            });
                            showToast(`Precio de ${c.name} actualizado.`, 'success');
                            void loadSectionData();
                          }}
                          className="w-20 rounded-xl ms-surface-inset px-2 py-1 tabular-nums text-right"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/party/economy/cosmetics/${c.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ isActive: !c.isActive }),
                            });
                            void loadSectionData();
                          }}
                          className={`rounded-xl px-2.5 py-1 font-semibold ${
                            c.isActive
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700'
                              : 'ms-surface-inset text-slate-500'
                          }`}
                        >
                          {c.isActive ? 'Activo' : 'Oculto'}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="ms-surface rounded-3xl p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Movimientos recientes de Study Coins en Party
            </h3>
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {economy.recentTransactions.map((tx) => (
                <div
                  key={tx.id}
                  className="rounded-xl bg-white/60 dark:bg-slate-900/50 px-3.5 py-2 flex items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-white">{tx.displayName}</span>
                    <span className="text-slate-500"> · {tx.description}</span>
                  </div>
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      tx.amount >= 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} Coins
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* 3.7 CONFIGURACIÓN GLOBAL */}
      {section === 'config' && globalConfig && (
        <form onSubmit={handleSaveGlobalConfig} className="ms-surface rounded-3xl p-6 space-y-6 text-xs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Configuración global dinámica de MyStudent Party
              </h3>
              <p className="text-slate-500">
                Los cambios se aplican en vivo sin reconstruir ni reiniciar la aplicación.
              </p>
            </div>
            {isAdmin && (
              <button
                type="submit"
                disabled={savingConfig}
                className="liquid-btn-primary rounded-xl px-5 py-2.5 font-semibold inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingConfig ? 'Guardando...' : 'Guardar configuración'}</span>
              </button>
            )}
          </div>

          <div className="rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/20 p-4 space-y-3">
            <label className="inline-flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-100 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={globalConfig.maintenanceMode}
                onChange={(e) =>
                  setGlobalConfig({ ...globalConfig, maintenanceMode: e.target.checked })
                }
              />
              <span>Activar modo mantenimiento en MyStudent Party</span>
            </label>
            <input
              type="text"
              disabled={!isAdmin}
              value={globalConfig.maintenanceMessage}
              onChange={(e) =>
                setGlobalConfig({ ...globalConfig, maintenanceMessage: e.target.value })
              }
              className="w-full rounded-xl ms-surface-inset px-3.5 py-2"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {(
              [
                ['publicRoomsEnabled', 'Salas públicas'],
                ['privateRoomsEnabled', 'Salas privadas'],
                ['matchmakingEnabled', 'Matchmaking automático'],
                ['chatEnabled', 'Chat de salas'],
                ['voiceEnabled', 'Canal de voz WebRTC'],
                ['strictSafetyFilter', 'Filtro estricto'],
                ['quickSwitchEnabled', 'Quick Switch en Party'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="ms-surface rounded-2xl p-3 flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={globalConfig[key]}
                  onChange={(e) => setGlobalConfig({ ...globalConfig, [key]: e.target.checked })}
                />
                <span className="font-semibold text-slate-800 dark:text-slate-100">{label}</span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <label className="space-y-1">
              <span className="text-slate-500">Máx. jugadores/sala</span>
              <input
                type="number"
                min={2}
                max={8}
                disabled={!isAdmin}
                value={globalConfig.maxPlayersPerRoom}
                onChange={(e) =>
                  setGlobalConfig({ ...globalConfig, maxPlayersPerRoom: Number(e.target.value) })
                }
                className="w-full rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Duración base (seg)</span>
              <input
                type="number"
                min={30}
                max={300}
                disabled={!isAdmin}
                value={globalConfig.defaultRoundDurationSec}
                onChange={(e) =>
                  setGlobalConfig({
                    ...globalConfig,
                    defaultRoundDurationSec: Number(e.target.value),
                  })
                }
                className="w-full rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Duración máx. (seg)</span>
              <input
                type="number"
                min={30}
                max={300}
                disabled={!isAdmin}
                value={globalConfig.maxRoundDurationSec}
                onChange={(e) =>
                  setGlobalConfig({ ...globalConfig, maxRoundDurationSec: Number(e.target.value) })
                }
                className="w-full rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Máx. rondas</span>
              <input
                type="number"
                min={1}
                max={20}
                disabled={!isAdmin}
                value={globalConfig.maxTotalRounds}
                onChange={(e) =>
                  setGlobalConfig({ ...globalConfig, maxTotalRounds: Number(e.target.value) })
                }
                className="w-full rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Cooldown matchmaking (s)</span>
              <input
                type="number"
                min={0}
                max={60}
                disabled={!isAdmin}
                value={globalConfig.matchmakingCooldownSec}
                onChange={(e) =>
                  setGlobalConfig({
                    ...globalConfig,
                    matchmakingCooldownSec: Number(e.target.value),
                  })
                }
                className="w-full rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
              />
            </label>
          </div>

          <div className="space-y-2">
            <h4 className="font-semibold text-slate-800 dark:text-slate-100">
              Parámetros globales de recompensas (XP y Study Coins)
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
              <label className="space-y-1">
                <span className="text-slate-500">XP base</span>
                <input
                  type="number"
                  min={0}
                  disabled={!isAdmin}
                  value={globalConfig.economyConfigJson.baseXp}
                  onChange={(e) =>
                    setGlobalConfig({
                      ...globalConfig,
                      economyConfigJson: {
                        ...globalConfig.economyConfigJson,
                        baseXp: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Bonus ganador XP</span>
                <input
                  type="number"
                  min={0}
                  disabled={!isAdmin}
                  value={globalConfig.economyConfigJson.winnerXpBonus}
                  onChange={(e) =>
                    setGlobalConfig({
                      ...globalConfig,
                      economyConfigJson: {
                        ...globalConfig.economyConfigJson,
                        winnerXpBonus: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Bonus MVP XP</span>
                <input
                  type="number"
                  min={0}
                  disabled={!isAdmin}
                  value={globalConfig.economyConfigJson.mvpXpBonus}
                  onChange={(e) =>
                    setGlobalConfig({
                      ...globalConfig,
                      economyConfigJson: {
                        ...globalConfig.economyConfigJson,
                        mvpXpBonus: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Coins #1</span>
                <input
                  type="number"
                  min={0}
                  disabled={!isAdmin}
                  value={globalConfig.economyConfigJson.rank1Coins}
                  onChange={(e) =>
                    setGlobalConfig({
                      ...globalConfig,
                      economyConfigJson: {
                        ...globalConfig.economyConfigJson,
                        rank1Coins: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Mult. XP (%)</span>
                <input
                  type="number"
                  min={0}
                  max={400}
                  disabled={!isAdmin}
                  value={globalConfig.economyConfigJson.globalXpMultiplier}
                  onChange={(e) =>
                    setGlobalConfig({
                      ...globalConfig,
                      economyConfigJson: {
                        ...globalConfig.economyConfigJson,
                        globalXpMultiplier: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Mult. Coins (%)</span>
                <input
                  type="number"
                  min={0}
                  max={400}
                  disabled={!isAdmin}
                  value={globalConfig.economyConfigJson.globalCoinsMultiplier}
                  onChange={(e) =>
                    setGlobalConfig({
                      ...globalConfig,
                      economyConfigJson: {
                        ...globalConfig.economyConfigJson,
                        globalCoinsMultiplier: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full rounded-xl ms-surface-inset px-3 py-2 tabular-nums"
                />
              </label>
            </div>
          </div>
        </form>
      )}

      {/* 3.8 REGISTROS Y AUDITORÍA */}
      {section === 'logs' && (
        <section className="ms-surface rounded-3xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Registros inmutables y auditoría de MyStudent Party ({logs.length})
              </h3>
              <p className="text-slate-500">Historial de solo lectura con errores técnicos y acciones administrativas.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={logQuery}
                onChange={(e) => setLogQuery(e.target.value)}
                placeholder="Filtrar texto..."
                className="rounded-xl ms-surface-inset px-3 py-2 w-44"
              />
              <Select
                value={logCatFilter}
                onChange={setLogCatFilter}
                className="min-w-[165px]"
                options={[
                  { value: 'ALL', label: 'Todas categorías' },
                  { value: 'ADMIN_ACTION', label: 'ADMIN_ACTION' },
                  { value: 'CONFIG_CHANGE', label: 'CONFIG_CHANGE' },
                  { value: 'MODERATION', label: 'MODERATION' },
                  { value: 'ECONOMY', label: 'ECONOMY' },
                  { value: 'MATCH_EVENT', label: 'MATCH_EVENT' },
                  { value: 'GAME_ERROR', label: 'GAME_ERROR' },
                  { value: 'MATCHMAKING_ERROR', label: 'MATCHMAKING_ERROR' },
                  { value: 'SYNC_ERROR', label: 'SYNC_ERROR' },
                ]}
              />
              <Select
                value={logSevFilter}
                onChange={setLogSevFilter}
                className="min-w-[148px]"
                options={[
                  { value: 'ALL', label: 'Todas severidades' },
                  { value: 'INFO', label: 'INFO' },
                  { value: 'WARN', label: 'WARN' },
                  { value: 'ERROR', label: 'ERROR' },
                ]}
              />
              <Select
                value={logGameFilter}
                onChange={setLogGameFilter}
                className="min-w-[155px]"
                options={[
                  { value: 'ALL', label: 'Todos juegos' },
                  { value: 'IMPOSTOR', label: 'IMPOSTOR' },
                  { value: 'DRAW_GUESS', label: 'DRAW_GUESS' },
                  { value: 'GUESS_PLAYER', label: 'GUESS_PLAYER' },
                  { value: 'GUESS_COUNTRY', label: 'GUESS_COUNTRY' },
                  { value: 'MOST_LIKELY', label: 'MOST_LIKELY' },
                  { value: 'TRUTH_OR_LIE', label: 'TRUTH_OR_LIE' },
                ]}
              />
            </div>
          </div>

          <div className="space-y-2 max-h-[540px] overflow-y-auto">
            {logs.length === 0 ? (
              <p className="text-slate-400 py-8 text-center">No hay registros que coincidan con el filtro.</p>
            ) : (
              logs.map((ev) => (
                <div
                  key={ev.id}
                  className={`rounded-2xl px-4 py-3 border ${
                    ev.severity === 'ERROR'
                      ? 'border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/25'
                      : ev.severity === 'WARN'
                      ? 'border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/20'
                      : 'border-slate-200/70 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[11px] text-blue-600 dark:text-blue-400">
                      {ev.severity} · {ev.category}
                      {ev.gameType ? ` · ${ev.gameType}` : ''}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {new Date(ev.createdAt).toLocaleString('es-ES')}
                    </span>
                  </div>
                  <p className="font-medium text-slate-900 dark:text-white mt-1">{ev.message}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Actor: {ev.actorName}
                    {ev.targetUserName ? ` · Usuario: ${ev.targetUserName}` : ''}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Modals */}
      <PartyRoomDetailModal roomId={inspectRoomId} onClose={() => setInspectRoomId(null)} />
      <ConfirmPartyRoomActionModal
        target={confirmRoomAction}
        onClose={() => setConfirmRoomAction(null)}
        onCompleted={() => void loadSectionData()}
      />
      <PartyPlayerDetailModal
        userId={inspectPlayerId}
        isAdmin={isAdmin}
        onClose={() => setInspectPlayerId(null)}
        onOpenSanction={(userId, displayName) => setSanctionTarget({ userId, displayName })}
        onUpdated={() => void loadSectionData()}
      />
      <IssuePartySanctionModal
        target={sanctionTarget}
        isAdmin={isAdmin}
        onClose={() => setSanctionTarget(null)}
        onIssued={() => void loadSectionData()}
      />
      <EconomyAdjustModal
        target={economyAdjustTarget}
        onClose={() => setEconomyAdjustTarget(null)}
        onSaved={() => void loadSectionData()}
      />
      <ResolvePartyReportModal
        report={activeReport}
        isAdmin={isAdmin}
        onClose={() => setActiveReport(null)}
        onResolved={() => void loadSectionData()}
      />
    </div>
  );
}

function MetricTile({
  label,
  value,
  accent,
}: {
  label: string;
  value: number;
  accent?: 'blue' | 'amber' | 'rose';
}) {
  const color =
    accent === 'blue'
      ? 'text-blue-600 dark:text-blue-400'
      : accent === 'amber'
      ? 'text-amber-600 dark:text-amber-400'
      : accent === 'rose'
      ? 'text-rose-600 dark:text-rose-400'
      : 'text-slate-900 dark:text-white';
  return (
    <div className="ms-surface rounded-2xl p-4">
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${color}`}>
        {value.toLocaleString('es-ES')}
      </p>
    </div>
  );
}
