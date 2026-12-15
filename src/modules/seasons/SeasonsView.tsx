import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  Flame,
  HelpCircle,
  History,
  Lock,
  RefreshCw,
  Shield,
  Sparkles,
  Star,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';

interface SeasonRewardItem {
  id: string;
  seasonId: string;
  tierLevel: number;
  requiredPoints: number;
  rewardType: 'COSMETIC_FRAME' | 'COSMETIC_BADGE' | 'COSMETIC_TITLE' | 'COSMETIC_THEME' | 'COINS' | 'XP';
  title: string;
  description: string;
  assetKey: string | null;
  xpAmount: number;
  coinsAmount: number;
  isUnlocked: boolean;
  isClaimed: boolean;
  canClaim: boolean;
}

interface LeaderboardEntry {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  level: number;
  equippedFrameId: string | null;
  equippedBadgeId: string | null;
  equippedTitle: string | null;
  seasonPoints: number;
  seasonLevel: number;
  rank: number;
}

interface SeasonsOverviewResponse {
  activeSeason: {
    id: string;
    number: number;
    title: string;
    theme: string;
    description: string;
    bannerUrl: string | null;
    startsAt: string;
    endsAt: string;
    totalTiers: number;
    rewards: SeasonRewardItem[];
    myStanding: {
      seasonPoints: number;
      seasonLevel: number;
      rank: number | null;
      xpEarned: number;
    };
    leaderboard: LeaderboardEntry[];
  } | null;
  upcomingSeasons: Array<{
    id: string;
    number: number;
    title: string;
    theme: string;
    startsAt: string;
  }>;
  pastSeasons: Array<{
    id: string;
    number: number;
    title: string;
    theme: string;
    endsAt: string;
  }>;
}

export const SeasonsView: React.FC = () => {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [data, setData] = useState<SeasonsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [equippingId, setEquippingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'TRACK' | 'STANDINGS' | 'ARCHIVE'>('TRACK');

  // Countdown timer to season end
  const [timeLeftStr, setTimeLeftStr] = useState('');

  const fetchSeasons = useCallback(async () => {
    try {
      const res = await apiFetch<SeasonsOverviewResponse>('/api/seasons/overview');
      if (res) {
        setData(res);
      }
    } catch (err) {
      console.error('Error fetching seasons:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSeasons();
  }, [fetchSeasons]);

  // Compute countdown timer
  useEffect(() => {
    if (!data?.activeSeason?.endsAt) return;
    const updateCountdown = () => {
      const endsAt = new Date(data.activeSeason!.endsAt).getTime();
      const now = Date.now();
      const diff = Math.max(0, endsAt - now);

      if (diff <= 0) {
        setTimeLeftStr('Temporada finalizada');
        return;
      }

      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
      const minutes = Math.floor((diff / (1000 * 60)) % 60);

      setTimeLeftStr(`${days}d ${hours}h ${minutes}m restantes`);
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 60000);
    return () => clearInterval(interval);
  }, [data?.activeSeason?.endsAt]);

  // Claim reward handler
  const handleClaimReward = async (rewardId: string) => {
    setClaimingId(rewardId);
    try {
      await apiFetch(`/api/seasons/rewards/${rewardId}/claim`, { method: 'POST' });
      addToast('¡Recompensa de temporada reclamada!', 'success');
      fetchSeasons();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al reclamar';
      addToast(msg, 'error');
    } finally {
      setClaimingId(null);
    }
  };

  // Equip cosmetic handler
  const handleEquipCosmetic = async (rewardId: string) => {
    setEquippingId(rewardId);
    try {
      await apiFetch(`/api/seasons/rewards/${rewardId}/equip`, { method: 'POST' });
      addToast('¡Cosmético equipado en tu perfil!', 'success');
      fetchSeasons();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al equipar';
      addToast(msg, 'error');
    } finally {
      setEquippingId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="min-h-[400px] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const season = data?.activeSeason;
  const myStanding = season?.myStanding;
  const rewards = season?.rewards || [];

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-8 px-4 py-6 sm:px-6">
      {/* Active Season Hero Card */}
      {season ? (
        <div className="rounded-3xl p-6 sm:p-10 bg-gradient-to-br from-indigo-950 via-slate-900 to-amber-950 text-white shadow-2xl relative overflow-hidden border border-indigo-900/60 flex flex-col gap-6">
          <div className="absolute -right-20 -top-20 w-80 h-80 rounded-full bg-amber-500/15 blur-3xl pointer-events-none" />
          <div className="absolute -left-20 -bottom-20 w-80 h-80 rounded-full bg-indigo-500/15 blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30 text-xs font-mono font-bold uppercase tracking-wider">
                Temporada {season.number} Activa
              </span>
              <span className="text-slate-400">·</span>
              <span className="text-xs text-indigo-200 font-medium">{season.theme}</span>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/10 text-white text-xs font-mono font-semibold border border-white/15">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              {timeLeftStr || 'En curso'}
            </div>
          </div>

          <div className="relative z-10 flex flex-col gap-2 max-w-2xl">
            <h1 className="text-3xl sm:text-5xl font-black tracking-tight">{season.title}</h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              {season.description}
            </p>
          </div>

          {/* Student Season Level & Points Status Bar */}
          {myStanding && (
            <div className="relative z-10 rounded-2xl p-5 bg-white/10 border border-white/15 backdrop-blur-md flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-yellow-400 text-slate-900 flex items-center justify-center font-black text-lg shadow-lg">
                  {myStanding.seasonLevel}
                </div>
                <div className="flex flex-col">
                  <span className="text-xs uppercase font-mono tracking-wider text-amber-300 font-bold">
                    Nivel de Temporada
                  </span>
                  <span className="text-base font-extrabold text-white">
                    {myStanding.seasonPoints.toLocaleString()} Puntos de Temporada
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-4 text-xs font-mono">
                <div className="flex flex-col text-right">
                  <span className="text-slate-400">Puesto en Ranking</span>
                  <span className="text-base font-bold text-amber-400">
                    {myStanding.rank ? `#${myStanding.rank}` : 'Top 100'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-3xl p-8 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 text-center flex flex-col items-center gap-3">
          <Calendar className="w-12 h-12 text-slate-400" />
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            No hay una temporada activa en este momento
          </h2>
          <p className="text-xs text-slate-500 max-w-sm">
            Las temporadas se activan periódicamente con nuevas recompensas cosméticas y desafíos.
          </p>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('TRACK')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
            activeTab === 'TRACK'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Pase de Recompensas (Tiers 1–{rewards.length || 7})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('STANDINGS')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
            activeTab === 'STANDINGS'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Tabla de Clasificación
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ARCHIVE')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
            activeTab === 'ARCHIVE'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Historial y Próximas
        </button>
      </div>

      {/* TAB 1: Rewards Progression Track */}
      {activeTab === 'TRACK' && (
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              Desbloquea recompensas exclusivas acumulando puntos en Quiz Arena y completando misiones.
            </span>
            <span className="font-mono font-semibold">
              {rewards.filter((r) => r.isClaimed).length} / {rewards.length} Reclamadas
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {rewards.map((r) => {
              const isCosmetic = r.rewardType.startsWith('COSMETIC_');

              return (
                <div
                  key={r.id}
                  className={`rounded-3xl p-5 border transition-all flex flex-col justify-between gap-4 ${
                    r.isClaimed
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800/60'
                      : r.isUnlocked
                      ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800/80 shadow-md ring-1 ring-amber-400/30'
                      : 'bg-white/60 dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800 opacity-80'
                  }`}
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[11px] font-bold">
                        Tier {r.tierLevel}
                      </span>
                      <span className="text-xs font-mono text-slate-400">
                        {r.requiredPoints} pts
                      </span>
                    </div>

                    <div className="flex items-center gap-3 mt-1">
                      <div
                        className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                          r.isClaimed
                            ? 'bg-emerald-500 text-white'
                            : r.isUnlocked
                            ? 'bg-amber-500 text-slate-900'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-400'
                        }`}
                      >
                        {r.isClaimed ? (
                          <CheckCircle2 className="w-6 h-6" />
                        ) : r.isUnlocked ? (
                          <Sparkles className="w-6 h-6" />
                        ) : (
                          <Lock className="w-5 h-5" />
                        )}
                      </div>

                      <div className="flex flex-col min-w-0">
                        <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          {r.title}
                        </h4>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {r.description}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Actions: Claim / Equip */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between gap-2">
                    {r.isClaimed ? (
                      <div className="flex items-center justify-between w-full">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                          <Check className="w-3.5 h-3.5" /> Reclamado
                        </span>
                        {isCosmetic && (
                          <button
                            type="button"
                            onClick={() => handleEquipCosmetic(r.id)}
                            disabled={equippingId === r.id}
                            className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold transition-colors"
                          >
                            Equipar
                          </button>
                        )}
                      </div>
                    ) : r.isUnlocked ? (
                      <button
                        type="button"
                        onClick={() => handleClaimReward(r.id)}
                        disabled={claimingId === r.id}
                        className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2"
                      >
                        <Sparkles className="w-4 h-4 fill-slate-950" />
                        {claimingId === r.id ? 'Reclamando...' : 'Reclamar Recompensa'}
                      </button>
                    ) : (
                      <div className="w-full py-2 text-center text-xs font-mono text-slate-400 flex items-center justify-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        Requiere {r.requiredPoints} pts
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: Live Leaderboard */}
      {activeTab === 'STANDINGS' && (
        <div className="rounded-3xl p-6 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-500" />
              Clasificación Oficial de la Temporada
            </h3>
            <span className="text-xs text-slate-400 font-mono">Top 30</span>
          </div>

          <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
            {season?.leaderboard && season.leaderboard.length > 0 ? (
              season.leaderboard.map((entry, idx) => (
                <div
                  key={entry.userId}
                  className="py-3 px-2 flex items-center justify-between text-xs sm:text-sm hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-xl transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`w-6 text-center font-mono font-bold ${
                        idx === 0
                          ? 'text-amber-500 text-base'
                          : idx === 1
                          ? 'text-slate-400 text-base'
                          : idx === 2
                          ? 'text-amber-700 text-base'
                          : 'text-slate-500'
                      }`}
                    >
                      #{idx + 1}
                    </span>

                    <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white font-bold text-xs flex items-center justify-center">
                      {entry.displayName.slice(0, 2).toUpperCase()}
                    </div>

                    <div className="flex flex-col">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {entry.displayName}
                      </span>
                      {entry.equippedTitle && (
                        <span className="text-[10px] text-slate-400">{entry.equippedTitle}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-6 font-mono text-xs">
                    <span className="text-slate-400">Nivel {entry.seasonLevel}</span>
                    <span className="font-bold text-amber-600 dark:text-amber-400">
                      {entry.seasonPoints.toLocaleString()} pts
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-xs text-slate-400 text-center py-8">
                Aún no hay puntuaciones en el ranking esta temporada.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Archive & Upcoming */}
      {activeTab === 'ARCHIVE' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Upcoming */}
          <div className="rounded-3xl p-6 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
            <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="w-5 h-5 text-indigo-600" />
              Próximas Temporadas
            </h3>
            {data?.upcomingSeasons && data.upcomingSeasons.length > 0 ? (
              data.upcomingSeasons.map((s) => (
                <div
                  key={s.id}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 flex flex-col gap-1"
                >
                  <span className="font-bold text-sm text-slate-900 dark:text-white">
                    Temporada {s.number}: {s.title}
                  </span>
                  <span className="text-xs text-slate-500">Temática: {s.theme}</span>
                  <span className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400 mt-1">
                    Inicia el {new Date(s.startsAt).toLocaleDateString()}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-400">No hay temporadas anunciadas próximamente.</p>
            )}
          </div>

          {/* Past */}
          <div className="rounded-3xl p-6 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
            <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <History className="w-5 h-5 text-slate-500" />
              Temporadas Pasadas
            </h3>
            {data?.pastSeasons && data.pastSeasons.length > 0 ? (
              data.pastSeasons.map((s) => (
                <div
                  key={s.id}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 flex flex-col gap-1"
                >
                  <span className="font-bold text-sm text-slate-900 dark:text-white">
                    Temporada {s.number}: {s.title}
                  </span>
                  <span className="text-xs text-slate-500">Temática: {s.theme}</span>
                  <span className="text-[11px] font-mono text-slate-400 mt-1">
                    Finalizó el {new Date(s.endsAt).toLocaleDateString()}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-400">Esta es la primera temporada registrada.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
