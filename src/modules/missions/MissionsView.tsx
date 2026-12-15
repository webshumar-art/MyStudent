import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  Gift,
  HelpCircle,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';

interface DynamicMission {
  id: string;
  code: string;
  title: string;
  description: string;
  category: 'DAILY' | 'WEEKLY' | 'SPECIAL' | 'SEASONAL' | 'EVENT' | 'QUIZ_ARENA' | 'ACADEMIC';
  frequency: 'DAILY' | 'WEEKLY' | 'SPECIAL' | 'SEASONAL' | 'ONCE';
  targetCount: number;
  xpReward: number;
  coinsReward: number;
  seasonPointsReward: number;
  progress: number;
  periodKey?: string;
  isCompleted: boolean;
  isClaimed: boolean;
  canClaim: boolean;
}

interface MissionsOverviewResponse {
  missions: DynamicMission[];
  summary: {
    totalCompleted: number;
    totalClaimable: number;
    totalClaimed: number;
  };
  resetCountdowns?: {
    dailySecondsLeft?: number;
    weeklySecondsLeft?: number;
  };
}

const CATEGORY_FILTERS = [
  { key: 'ALL', label: 'Todas' },
  { key: 'DAILY', label: 'Diarias' },
  { key: 'WEEKLY', label: 'Semanales' },
  { key: 'SEASONAL', label: 'De Temporada' },
  { key: 'QUIZ_ARENA', label: 'Quiz Arena' },
  { key: 'ACADEMIC', label: 'Académicas' },
  { key: 'SPECIAL', label: 'Especiales' },
];

export const MissionsView: React.FC = () => {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [data, setData] = useState<MissionsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [claimingId, setClaimingId] = useState<string | null>(null);

  // Fetch missions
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
    fetchMissions();
  }, [fetchMissions]);

  // Claim handler
  const handleClaimMission = async (mission: DynamicMission) => {
    setClaimingId(mission.id);
    try {
      const res = await apiFetch<{
        success: boolean;
        data?: { xpAwarded: number; coinsAwarded: number; seasonPointsAwarded: number };
      }>(`/api/missions/${mission.id}/claim`, {
        method: 'POST',
        body: JSON.stringify({ periodKey: mission.periodKey }),
      });

      if (res && res.success) {
        addToast(
          `¡Recompensa reclamada! +${res.data?.xpAwarded ?? mission.xpReward} XP, +${
            res.data?.coinsAwarded ?? mission.coinsReward
          } Monedas`,
          'success'
        );
        fetchMissions();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al reclamar la misión';
      addToast(msg, 'error');
    } finally {
      setClaimingId(null);
    }
  };

  // Filtered list
  const filteredMissions = useMemo(() => {
    if (!data?.missions) return [];
    if (activeFilter === 'ALL') return data.missions;
    return data.missions.filter((m) => {
      if (activeFilter === 'DAILY') return m.frequency === 'DAILY';
      if (activeFilter === 'WEEKLY') return m.frequency === 'WEEKLY';
      if (activeFilter === 'SEASONAL') return m.frequency === 'SEASONAL';
      return m.category === activeFilter;
    });
  }, [data, activeFilter]);

  const claimableCount = data?.summary?.totalClaimable || 0;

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
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 text-xs font-mono font-bold tracking-wider uppercase w-fit">
            <Target className="w-3.5 h-3.5" />
            Misiones Dinámicas MyStudent
          </div>
          <h1 className="text-2xl sm:text-4xl font-black tracking-tight">
            Desafíos Diarios y Académicos
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Completa tareas, practica en la arena de quizzes y gana XP, monedas y puntos para avanzar en la temporada actual.
          </p>
        </div>

        {/* Claimable Banner / Summary */}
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

      {/* Missions Grid */}
      {filteredMissions.length === 0 ? (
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
                    : m.isClaimed
                    ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-900 opacity-80'
                    : 'bg-white/80 dark:bg-slate-900/80 border-slate-200/80 dark:border-slate-800 shadow-sm'
                }`}
              >
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[11px] font-bold uppercase">
                      {m.frequency}
                    </span>

                    {/* Rewards pill list */}
                    <div className="flex items-center gap-1.5 font-mono text-xs">
                      {m.xpReward > 0 && (
                        <span className="text-indigo-600 dark:text-indigo-400 font-bold">
                          +{m.xpReward} XP
                        </span>
                      )}
                      {m.coinsReward > 0 && (
                        <span className="text-amber-500 font-bold">
                          +{m.coinsReward} 🪙
                        </span>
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

                {/* Progress bar & Claim button */}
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
                          : m.isClaimed
                          ? 'bg-emerald-500'
                          : 'bg-indigo-600'
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-end mt-1">
                    {m.isClaimed ? (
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
                      <span className="text-xs text-slate-400 font-mono py-1">
                        En curso
                      </span>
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
