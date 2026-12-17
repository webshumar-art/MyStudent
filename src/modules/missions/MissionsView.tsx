import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Gift,
  History,
  Sparkles,
  Target,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';

interface DynamicMission {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  frequency: 'DAILY' | 'WEEKLY' | 'SPECIAL' | 'SEASONAL' | 'EVENT';
  actionType: string;
  targetCount: number;
  xpReward: number;
  coinReward: number;
  seasonPointsReward: number;
  seasonId: string | null;
  periodKey: string;
  progress: number;
  completed: boolean;
  claimed: boolean;
  canClaim: boolean;
  endsAt: string | null;
}

interface MissionHistoryItem {
  id: string;
  missionId: string;
  periodKey: string;
  xpAwarded: number;
  coinsAwarded: number;
  claimedAt: string;
  missionTitle: string;
  missionCategory: string;
  missionFrequency: string;
}

interface MissionsOverviewResponse {
  missions: DynamicMission[];
  history: MissionHistoryItem[];
  activeSeasonId: string | null;
  activeSeasonName: string | null;
  dailyResetAt: string;
  weeklyResetAt: string;
}

const CATEGORY_FILTERS = [
  { key: 'ALL', label: 'Todas' },
  { key: 'DAILY', label: 'Diarias' },
  { key: 'WEEKLY', label: 'Semanales' },
  { key: 'SEASONAL', label: 'De Temporada' },
  { key: 'QUIZ_ARENA', label: 'Quiz Arena' },
  { key: 'STUDY', label: 'Estudio' },
  { key: 'HISTORY', label: 'Historial Reclamado' },
];

function formatCountdown(isoDate?: string): string {
  if (!isoDate) return '';
  const diff = Math.max(0, new Date(isoDate).getTime() - Date.now());
  const d = Math.floor(diff / 86_400_000);
  const h = Math.floor((diff / 3_600_000) % 24);
  const m = Math.floor((diff / 60_000) % 60);
  if (d > 0) return `${d}d ${h}h`;
  return `${h}h ${m}m`;
}

export const MissionsView: React.FC = () => {
  const { showToast } = useToast();

  const [data, setData] = useState<MissionsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const fetchMissions = useCallback(async () => {
    try {
      const res = await apiFetch<MissionsOverviewResponse>('/api/missions/overview');
      if (res && Array.isArray(res.missions)) {
        setData(res);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchMissions();
  }, [fetchMissions]);

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const handleClaimMission = async (mission: DynamicMission) => {
    setClaimingId(mission.id);
    try {
      const res = await apiFetch<{
        missionId: string;
        periodKey: string;
        xpAwarded: number;
        coinsAwarded: number;
      }>(`/api/missions/${mission.id}/claim`, {
        method: 'POST',
        body: JSON.stringify({ periodKey: mission.periodKey }),
      });

      showToast(
        `¡Misión reclamada! +${res?.xpAwarded ?? mission.xpReward} XP, +${
          res?.coinsAwarded ?? mission.coinReward
        } monedas y +${mission.seasonPointsReward} pts de temporada`,
        'success'
      );
      void fetchMissions();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Error al reclamar la misión', 'error');
    } finally {
      setClaimingId(null);
    }
  };

  const filteredMissions = useMemo(() => {
    if (!data?.missions) return [];
    if (activeFilter === 'ALL') return data.missions;
    if (activeFilter === 'HISTORY') return [];
    return data.missions.filter((m) => {
      if (['DAILY', 'WEEKLY', 'SEASONAL'].includes(activeFilter)) {
        return m.frequency === activeFilter;
      }
      return m.category === activeFilter;
    });
  }, [data, activeFilter]);

  const claimableCount = useMemo(
    () => (data?.missions || []).filter((m) => m.canClaim).length,
    [data]
  );

  // Trigger countdown recalculation on tick
  const dailyCountdown = useMemo(
    () => (nowTick ? formatCountdown(data?.dailyResetAt) : ''),
    [data?.dailyResetAt, nowTick]
  );
  const weeklyCountdown = useMemo(
    () => (nowTick ? formatCountdown(data?.weeklyResetAt) : ''),
    [data?.weeklyResetAt, nowTick]
  );

  if (loading && !data) {
    return (
      <div className="min-h-[400px] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-6 px-4 py-6 sm:px-6">
      {/* Hero Header */}
      <div className="rounded-3xl p-6 sm:p-8 bg-gradient-to-br from-indigo-950 via-slate-900 to-teal-950 text-white shadow-xl relative overflow-hidden flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
        <div className="flex flex-col gap-2 max-w-xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 text-xs font-mono font-bold tracking-wider uppercase w-fit">
              <Target className="w-3.5 h-3.5" />
              Misiones Dinámicas MyStudent
            </span>
            {data?.activeSeasonName && (
              <span className="px-3 py-1 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/30 text-xs font-semibold">
                {data.activeSeasonName}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-4xl font-black tracking-tight">
            Desafíos Diarios y Académicos
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Completa sesiones, practica en Quiz Arena y comparte recursos para ganar XP, monedas y puntos de temporada.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-mono text-slate-300">
            {dailyCountdown && (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-teal-400" />
                Reinicio diario: {dailyCountdown}
              </span>
            )}
            {weeklyCountdown && (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-indigo-400" />
                Reinicio semanal: {weeklyCountdown}
              </span>
            )}
          </div>
        </div>

        <div className="rounded-2xl p-4 bg-white/10 border border-white/15 backdrop-blur-md flex items-center gap-4 shrink-0">
          <div className="w-12 h-12 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold">
            <Gift className="w-6 h-6 fill-slate-950" />
          </div>
          <div className="flex flex-col">
            <span className="text-xs font-mono text-amber-300 font-semibold uppercase">
              Por Reclamar
            </span>
            <span className="text-xl font-black text-white">
              {claimableCount} {claimableCount === 1 ? 'Misión' : 'Misiones'}
            </span>
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 no-scrollbar border-b border-slate-200 dark:border-slate-800">
        {CATEGORY_FILTERS.map((cat) => (
          <button
            key={cat.key}
            type="button"
            onClick={() => setActiveFilter(cat.key)}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all ${
              activeFilter === cat.key
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Claimed History Tab */}
      {activeFilter === 'HISTORY' ? (
        <div className="rounded-3xl p-6 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
          <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
            <History className="w-5 h-5 text-indigo-600" />
            Historial de Recompensas Reclamadas
          </h3>
          {!data?.history || data.history.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              Aún no has reclamado recompensas de misiones.
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
              {data.history.map((h) => (
                <div
                  key={h.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-800 dark:text-slate-100">
                      {h.missionTitle}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {h.missionFrequency} · {new Date(h.claimedAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 font-mono font-bold">
                    <span className="text-indigo-600 dark:text-indigo-400">+{h.xpAwarded} XP</span>
                    <span className="text-amber-500">+{h.coinsAwarded} monedas</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : filteredMissions.length === 0 ? (
        <div className="rounded-3xl p-10 bg-white/60 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-center flex flex-col items-center gap-2">
          <Target className="w-10 h-10 text-slate-400 mb-1" />
          <h3 className="font-bold text-slate-800 dark:text-slate-200 text-base">
            No hay misiones disponibles en esta categoría
          </h3>
          <p className="text-xs text-slate-400">
            Revisa otras pestañas o vuelve tras el reinicio diario.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredMissions.map((m) => {
            const progress = Math.min(m.targetCount, m.progress || 0);
            const percent = Math.min(100, Math.round((progress / m.targetCount) * 100));

            return (
              <div
                key={m.id}
                className={`rounded-3xl p-5 border transition-all flex flex-col justify-between gap-4 ${
                  m.canClaim
                    ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800 ring-2 ring-amber-400/20'
                    : m.claimed
                    ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-900 opacity-80'
                    : 'bg-white/80 dark:bg-slate-900/80 border-slate-200/80 dark:border-slate-800 shadow-sm'
                }`}
              >
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[11px] font-bold uppercase">
                      {m.frequency}
                    </span>

                    <div className="flex items-center gap-2 font-mono text-xs">
                      {m.xpReward > 0 && (
                        <span className="text-indigo-600 dark:text-indigo-400 font-bold">
                          +{m.xpReward} XP
                        </span>
                      )}
                      {m.coinReward > 0 && (
                        <span className="text-amber-500 font-bold">+{m.coinReward} mon.</span>
                      )}
                      {m.seasonPointsReward > 0 && (
                        <span className="text-teal-600 dark:text-teal-400 font-bold">
                          +{m.seasonPointsReward} pts
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="font-bold text-base text-slate-900 dark:text-white">
                      {m.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      {m.description}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                  <div className="flex items-center justify-between text-xs font-mono text-slate-500">
                    <span>Progreso</span>
                    <span className="font-bold text-slate-700 dark:text-slate-300">
                      {progress} / {m.targetCount} ({percent}%)
                    </span>
                  </div>

                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 rounded-full ${
                        m.canClaim
                          ? 'bg-amber-500'
                          : m.claimed
                          ? 'bg-emerald-500'
                          : 'bg-indigo-600'
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-end mt-1">
                    {m.claimed ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 font-mono py-1">
                        <Check className="w-3.5 h-3.5" /> Reclamada
                      </span>
                    ) : m.canClaim ? (
                      <button
                        type="button"
                        onClick={() => handleClaimMission(m)}
                        disabled={claimingId === m.id}
                        className="py-2 px-5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-extrabold text-xs shadow-md transition-all flex items-center gap-1.5"
                      >
                        <Sparkles className="w-3.5 h-3.5 fill-slate-950" />
                        {claimingId === m.id ? 'Reclamando...' : '¡Reclamar Recompensa!'}
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400 font-mono py-1">En curso</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
