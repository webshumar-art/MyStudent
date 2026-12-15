import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Coins,
  Crown,
  Flame,
  Lock,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { CalendarDatePicker } from '../../components/ui/CalendarDatePicker.tsx';
import { DataTable } from '../../components/ui/DataTable.tsx';
import {
  Button,
  Checkbox,
  Input,
  SegmentedControl,
  Select,
} from '../../components/ui/FormControls.tsx';
import type { LevelInfo } from '../../types/mystudent.ts';

interface AchievementItem {
  id: string;
  slug?: string;
  name?: string;
  title?: string;
  description: string;
  conditionType?: string;
  category?: string;
  xpReward: number;
  icon?: string;
  unlocked: boolean;
  unlockedAt: string | null;
}

interface MissionItem {
  id: string;
  title: string;
  description: string;
  frequency: 'DAILY' | 'WEEKLY' | 'SPECIAL';
  targetCount: number;
  xpReward: number;
  progress: number;
  completedAt: string | null;
}

interface XpHistoryItem {
  id: string;
  amount: number;
  sourceType: string;
  description: string;
  createdAt: string;
}

interface CoinTransactionItem {
  id: string;
  amount: number;
  txType: string;
  sourceType: string;
  description: string;
  balanceAfter: number;
  createdAt: string;
}

interface ActivityDayItem {
  activityDate: string;
  tasksCompleted: number;
  studyMinutes: number;
  notesCreated: number;
  eventsCreated: number;
}

interface EquippedState {
  frame: string | null;
  badge: string | null;
  theme: string | null;
  decoration: string | null;
}

interface OverviewResponse {
  levelInfo: LevelInfo;
  xp: number;
  streakDays: number;
  bestStreakDays: number;
  lastActivityDate: string | null;
  studyCoins: number;
  equipped: EquippedState;
  achievements: AchievementItem[];
  missions: MissionItem[];
  xpHistory: XpHistoryItem[];
  activityCalendar: ActivityDayItem[];
  coinHistory: CoinTransactionItem[];
}

interface StoreItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: 'FRAME' | 'BADGE' | 'THEME' | 'DECORATION';
  priceCoins: number;
  previewData: Record<string, string>;
}

interface StoreResponse {
  items: StoreItem[];
  ownedItemIds: string[];
  balance: number;
  equipped: EquippedState;
}

interface ChallengeParticipantItem {
  id: string;
  userId: string;
  inviteStatus: 'ACCEPTED' | 'INVITED' | 'DECLINED';
  progressValue: number;
  completedAt: string | null;
  user: {
    id: string;
    displayName: string;
    username: string | null;
    avatarUrl: string | null;
    equippedFrameId: string | null;
  } | null;
}

interface ChallengeItem {
  id: string;
  creatorId: string;
  title: string;
  description: string;
  metricType: 'STUDY_MINUTES' | 'TASKS_COMPLETED' | 'ACTIVE_DAYS';
  targetValue: number;
  rewardXp: number;
  rewardCoins: number;
  startsAt: string;
  endsAt: string;
  status: string;
  myInviteStatus: 'ACCEPTED' | 'INVITED' | 'DECLINED' | null;
  myProgress: number;
  participants: ChallengeParticipantItem[];
}

interface FriendMini {
  id: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  equippedFrameId: string | null;
}

interface SeasonInfo {
  id: string;
  name: string;
  description: string;
  startsAt: string;
  endsAt: string;
  status: string;
}

interface SeasonStandingRow {
  id: string;
  userId: string;
  xpEarned: number;
  studyMinutes: number;
  tasksCompleted: number;
  challengesCompleted: number;
  rankPosition: number | null;
  user: {
    id: string;
    displayName: string;
    username: string | null;
    avatarUrl: string | null;
    level: number;
    rankTitle: string;
    equippedFrameId: string | null;
    equippedBadgeId: string | null;
  } | null;
}

interface SeasonsResponse {
  activeSeason: SeasonInfo | null;
  activeStandings: SeasonStandingRow[];
  archivedSeasons: Array<SeasonInfo & { topStandings: SeasonStandingRow[] }>;
}

interface RankingEntry {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  course: string;
  educationLevel: string;
  xp: number;
  level: number;
  rankTitle: string;
  streakDays?: number;
  equippedFrameId?: string | null;
  equippedBadgeId?: string | null;
  achievementsCount: number;
  weeklyXp: number;
}

interface RankingsResponse {
  rankings: RankingEntry[];
  myClasses: Array<{ id: string; name: string }>;
}

const FREQUENCY_LABEL: Record<string, string> = {
  DAILY: 'Diaria',
  WEEKLY: 'Semanal',
  SPECIAL: 'Especial',
};

const SOURCE_LABEL: Record<string, string> = {
  TASK: 'Tarea',
  NOTE: 'Apunte',
  GRADE: 'Nota',
  MISSION: 'Misión',
  ACHIEVEMENT: 'Logro',
  FOCUS: 'Estudio',
  EVENT: 'Calendario',
  CHALLENGE: 'Reto',
  SEASON_REWARD: 'Temporada',
};

const METRIC_LABEL: Record<string, string> = {
  STUDY_MINUTES: 'Minutos de estudio',
  TASKS_COMPLETED: 'Tareas completadas',
  ACTIVE_DAYS: 'Días de actividad',
};

const CATEGORY_LABEL: Record<string, string> = {
  FRAME: 'Marcos',
  BADGE: 'Insignias',
  THEME: 'Temas',
  DECORATION: 'Decoración 3D',
};

const BADGE_NAMES: Record<string, string> = {
  'badge-scholar': 'Erudito',
  'badge-flame': 'Imparable',
  'badge-focus': 'Enfoque',
};

const THEME_GRADIENTS: Record<string, string> = {
  'theme-ocean': 'bg-gradient-to-br from-blue-600/10 via-white to-cyan-500/10 dark:from-blue-950/50 dark:via-slate-900 dark:to-cyan-950/30',
  'theme-forest': 'bg-gradient-to-br from-emerald-600/10 via-white to-teal-500/10 dark:from-emerald-950/50 dark:via-slate-900 dark:to-teal-950/30',
  'theme-sunset': 'bg-gradient-to-br from-amber-500/10 via-white to-rose-500/10 dark:from-amber-950/40 dark:via-slate-900 dark:to-rose-950/30',
};

export function GamificationView() {
  const { profile, refreshProfile, subscribeRealtime } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState<'overview' | 'missions' | 'achievements' | 'store' | 'challenges' | 'rankings'>('overview');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [rankingsData, setRankingsData] = useState<RankingsResponse | null>(null);
  const [storeData, setStoreData] = useState<StoreResponse | null>(null);
  const [challengesList, setChallengesList] = useState<ChallengeItem[]>([]);
  const [friendsList, setFriendsList] = useState<FriendMini[]>([]);
  const [seasonsData, setSeasonsData] = useState<SeasonsResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Store state
  const [storeCategory, setStoreCategory] = useState<'ALL' | 'FRAME' | 'BADGE' | 'THEME' | 'DECORATION'>('ALL');
  const [storeBusyId, setStoreBusyId] = useState<string | null>(null);

  // Challenge Modal state
  const [createChallengeOpen, setCreateChallengeOpen] = useState(false);
  const [chTitle, setChTitle] = useState('');
  const [chDesc, setChDesc] = useState('');
  const [chMetric, setChMetric] = useState<'STUDY_MINUTES' | 'TASKS_COMPLETED' | 'ACTIVE_DAYS'>('STUDY_MINUTES');
  const [chTarget, setChTarget] = useState('120');
  const [chEndsAt, setChEndsAt] = useState(() =>
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [chFriends, setChFriends] = useState<string[]>([]);

  // Rankings / Season Filters
  const [scope, setScope] = useState<'global' | 'class'>('global');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [metric, setMetric] = useState<'xp' | 'level' | 'achievements' | 'weekly'>('xp');
  const [seasonMetric, setSeasonMetric] = useState<'xp' | 'study' | 'tasks' | 'challenges'>('xp');
  const [loadingRankings, setLoadingRankings] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      setError(null);
      const data = await apiFetch<OverviewResponse>('/api/gamification/overview');
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar tu progreso.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadStore = useCallback(async () => {
    try {
      const data = await apiFetch<StoreResponse>('/api/gamification/store');
      setStoreData(data);
    } catch {
      // ignore transient error
    }
  }, []);

  const loadChallenges = useCallback(async () => {
    try {
      const data = await apiFetch<{ challenges: ChallengeItem[]; friends: FriendMini[] }>(
        '/api/gamification/challenges'
      );
      setChallengesList(data.challenges);
      setFriendsList(data.friends);
    } catch {
      // ignore transient error
    }
  }, []);

  const loadSeasons = useCallback(async () => {
    try {
      const data = await apiFetch<SeasonsResponse>(`/api/gamification/seasons?metric=${seasonMetric}`);
      setSeasonsData(data);
    } catch {
      // ignore transient error
    }
  }, [seasonMetric]);

  const loadRankings = useCallback(async () => {
    setLoadingRankings(true);
    try {
      const params = new URLSearchParams({ scope, metric });
      if (scope === 'class' && selectedClassId) {
        params.set('classId', selectedClassId);
      }
      const data = await apiFetch<RankingsResponse>(`/api/gamification/rankings?${params.toString()}`);
      setRankingsData(data);
      if (scope === 'class' && !selectedClassId && data.myClasses.length > 0) {
        setSelectedClassId(data.myClasses[0].id);
      }
    } catch {
      // keep previous rankings
    } finally {
      setLoadingRankings(false);
    }
  }, [scope, metric, selectedClassId]);

  useEffect(() => {
    loadOverview();
    const unsub = subscribeRealtime((evt) => {
      if (evt.type === 'gamification:updated') {
        loadOverview();
        loadStore();
        loadChallenges();
        loadSeasons();
      }
    });
    return unsub;
  }, [loadOverview, loadStore, loadChallenges, loadSeasons, subscribeRealtime]);

  useEffect(() => {
    if (tab === 'store') loadStore();
    if (tab === 'challenges') loadChallenges();
    if (tab === 'rankings') {
      loadRankings();
      loadSeasons();
    }
  }, [tab, loadStore, loadChallenges, loadRankings, loadSeasons]);

  // 35-day heatmap grid aligned from oldest to today
  const heatmapDays = useMemo(() => {
    const map = new Map<string, ActivityDayItem>();
    for (const d of overview?.activityCalendar || []) {
      map.set(d.activityDate, d);
    }
    const today = new Date();
    const out: Array<{ dateKey: string; total: number; detail: string }> = [];
    for (let i = 34; i >= 0; i--) {
      const dt = new Date(today.getTime() - i * 86400000);
      const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
      const row = map.get(key);
      const total = row
        ? row.tasksCompleted * 2 + Math.ceil(row.studyMinutes / 15) + row.notesCreated + row.eventsCreated
        : 0;
      const detail = row
        ? `${key}: ${row.tasksCompleted} tareas · ${row.studyMinutes} min estudio · ${row.notesCreated} apuntes`
        : `${key}: Sin actividad académica`;
      out.push({ dateKey: key, total, detail });
    }
    return out;
  }, [overview?.activityCalendar]);

  const purchaseItem = async (item: StoreItem) => {
    setStoreBusyId(item.id);
    try {
      const res = await apiFetch<{ ok: boolean; newBalance: number }>(`/api/gamification/store/${item.id}/purchase`, {
        method: 'POST',
      });
      showToast(`Adquiriste "${item.name}". Saldo: ${res.newBalance} Study Coins.`, 'success');
      await Promise.all([loadStore(), loadOverview(), refreshProfile()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo completar la compra.', 'error');
    } finally {
      setStoreBusyId(null);
    }
  };

  const toggleEquipItem = async (item: StoreItem, isCurrentlyEquipped: boolean) => {
    setStoreBusyId(item.id);
    try {
      await apiFetch(`/api/gamification/store/${item.id}/equip`, {
        method: 'POST',
        body: JSON.stringify({ unequip: isCurrentlyEquipped }),
      });
      showToast(
        isCurrentlyEquipped ? `"${item.name}" desequipado.` : `"${item.name}" equipado en tu perfil.`,
        'success'
      );
      await Promise.all([loadStore(), loadOverview(), refreshProfile()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo equipar.', 'error');
    } finally {
      setStoreBusyId(null);
    }
  };

  const submitChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/gamification/challenges', {
        method: 'POST',
        body: JSON.stringify({
          title: chTitle.trim(),
          description: chDesc.trim(),
          metricType: chMetric,
          targetValue: Number(chTarget),
          endsAt: new Date(`${chEndsAt}T23:59:59`).toISOString(),
          friendIds: chFriends,
        }),
      });
      showToast('Reto creado e invitaciones enviadas.', 'success');
      setCreateChallengeOpen(false);
      setChTitle('');
      setChDesc('');
      setChFriends([]);
      loadChallenges();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear el reto.', 'error');
    }
  };

  const respondChallenge = async (id: string, action: 'ACCEPT' | 'DECLINE') => {
    try {
      await apiFetch(`/api/gamification/challenges/${id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      showToast(action === 'ACCEPT' ? 'Te has unido al reto.' : 'Invitación rechazada.', 'info');
      loadChallenges();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo responder.', 'error');
    }
  };

  const syncChallenge = async (id: string) => {
    try {
      await apiFetch(`/api/gamification/challenges/${id}/sync`, { method: 'POST' });
      await Promise.all([loadChallenges(), loadOverview(), refreshProfile()]);
      showToast('Progreso verificado con la base de datos.', 'success');
    } catch {
      showToast('No se pudo sincronizar el reto.', 'error');
    }
  };

  if (loading) {
    return <LoadingState rows={5} label="Cargando progreso, tienda, retos y clasificaciones" />;
  }

  if (error || !overview || !profile) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-6 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-4">
        <span>{error || 'No se pudo cargar el módulo de progreso.'}</span>
        <button
          type="button"
          onClick={loadOverview}
          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
        >
          Reintentar
        </button>
      </div>
    );
  }

  const unlockedCount = overview.achievements.filter((a) => a.unlocked).length;
  const completedMissionsCount = overview.missions.filter((m) => Boolean(m.completedAt)).length;
  const { levelInfo } = overview;
  const equippedThemeClass =
    (overview.equipped?.theme && THEME_GRADIENTS[overview.equipped.theme]) ||
    'ms-surface';

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--ms-text)]">
            Progreso, Tienda y Competición
          </h1>
          <p className="mt-1 text-sm text-[var(--ms-text-muted)]">
            XP, Study Coins, rachas verificadas, retos con amigos y temporadas académicas reales.
          </p>
        </div>

        <SegmentedControl<typeof tab>
          size="sm"
          value={tab}
          onChange={setTab}
          className="overflow-x-auto"
          options={[
            { value: 'overview', label: 'Resumen' },
            { value: 'missions', label: 'Misiones' },
            { value: 'achievements', label: 'Logros' },
            { value: 'store', label: 'Tienda' },
            { value: 'challenges', label: 'Retos' },
            { value: 'rankings', label: 'Rankings y Temporadas' },
          ]}
        />
      </div>

      {/* Progression Header Card */}
      <section className={`rounded-2xl border border-[var(--ms-border)] p-6 ${equippedThemeClass}`}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 flex items-center gap-4">
            <Avatar
              name={profile.displayName}
              src={profile.avatarUrl}
              size="xl"
              frameSlug={overview.equipped?.frame}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--ms-electric)]">
                <span>Nivel {levelInfo.level}</span>
                <span aria-hidden="true">·</span>
                <span>{levelInfo.rankTitle}</span>
                {overview.equipped?.badge && BADGE_NAMES[overview.equipped.badge] && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[rgba(var(--ms-accent-rgb),0.12)] px-2 py-0.5 text-[11px] text-[var(--ms-electric)]">
                    <Sparkles className="w-3 h-3" />
                    {BADGE_NAMES[overview.equipped.badge]}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-4">
                <p className="font-mono text-2xl font-bold tabular-nums text-[var(--ms-text)]">
                  {overview.xp} XP
                </p>
                <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                  <Coins className="w-4 h-4" />
                  {overview.studyCoins} Coins
                </span>
              </div>
              <p className="text-xs text-[var(--ms-text-muted)] mt-0.5">
                {unlockedCount}/{overview.achievements.length} logros · {completedMissionsCount}/{overview.missions.length} misiones
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--ms-text)]">
                Siguiente nivel: Nivel {levelInfo.level + 1}
              </span>
              <span className="font-mono tabular-nums text-[var(--ms-text-muted)]">
                {overview.xp} / {levelInfo.nextLevelXp} XP ({levelInfo.progressPercent}%)
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--ms-pearl)] border border-[var(--ms-border-subtle)]">
              <div
                className="h-full rounded-full bg-[var(--ms-electric)] transition-all duration-300"
                style={{ width: `${levelInfo.progressPercent}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5 text-amber-500" />
                  <span>Racha actual: {overview.streakDays} días</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Trophy className="w-3.5 h-3.5 text-slate-400" />
                  <span>Mejor racha: {overview.bestStreakDays} días</span>
                </span>
              </div>
              <span className="tabular-nums">
                Faltan {Math.max(0, levelInfo.nextLevelXp - overview.xp)} XP
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* TAB: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {/* Verified 35-day Activity Heatmap */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Actividad académica verificada (últimos 35 días)
                </h2>
                <p className="text-xs text-slate-500">
                  La racha solo avanza al completar tareas, estudiar con cronómetro o crear apuntes/notas reales.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500">
                Último día activo: {overview.lastActivityDate || 'Ninguno aún'}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {heatmapDays.map((d) => {
                const bg =
                  d.total === 0
                    ? 'bg-slate-100 dark:bg-slate-800'
                    : d.total <= 2
                    ? 'bg-emerald-200 dark:bg-emerald-900/60'
                    : d.total <= 5
                    ? 'bg-emerald-400 dark:bg-emerald-700'
                    : 'bg-emerald-600 dark:bg-emerald-500';
                return (
                  <div
                    key={d.dateKey}
                    title={d.detail}
                    className={`w-6 h-6 rounded-md ${bg} border border-slate-200/40 dark:border-slate-700/40 transition-transform hover:scale-110`}
                  />
                );
              })}
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Historial de XP verificada
                </h2>
                <TrendingUp className="w-4 h-4 text-slate-400" />
              </div>
              {overview.xpHistory.length === 0 ? (
                <EmptyState
                  icon={<TrendingUp className="w-5 h-5" />}
                  title="Aún no has sumado XP"
                  description="Crea apuntes, completa tareas o finaliza sesiones de estudio para registrar tu progreso."
                />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                  {overview.xpHistory.map((item) => (
                    <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                          {item.description}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {SOURCE_LABEL[item.sourceType] || item.sourceType}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {new Date(item.createdAt).toLocaleString('es-ES', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </p>
                      </div>
                      <span className="font-mono text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                        +{item.amount} XP
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Movimientos de Study Coins
                </h2>
                <Coins className="w-4 h-4 text-amber-500" />
              </div>
              {overview.coinHistory.length === 0 ? (
                <EmptyState
                  icon={<Coins className="w-5 h-5" />}
                  title="Sin movimientos todavía"
                  description="Gana Study Coins completando tareas, sesiones de estudio, logros y misiones."
                />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                  {overview.coinHistory.map((c) => (
                    <div key={c.id} className="py-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                          {c.description}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                          Saldo tras movimiento: {c.balanceAfter} ·{' '}
                          {new Date(c.createdAt).toLocaleDateString('es-ES')}
                        </p>
                      </div>
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                          c.amount >= 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {c.amount >= 0 ? `+${c.amount}` : c.amount} Coins
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB: MISSIONS */}
      {tab === 'missions' && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {overview.missions.map((m) => {
            const completed = Boolean(m.completedAt);
            const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.targetCount)) * 100));
            return (
              <div
                key={m.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                          completed
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600'
                            : 'bg-blue-50 dark:bg-blue-950/40 text-blue-600'
                        }`}
                      >
                        {completed ? <CheckCircle2 className="w-5 h-5" /> : <Target className="w-5 h-5" />}
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{m.title}</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {FREQUENCY_LABEL[m.frequency] || m.frequency} · +{m.xpReward} XP · +10 Coins
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-medium ${
                        completed ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {completed ? 'Completada' : 'En curso'}
                    </span>
                  </div>
                  <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">{m.description}</p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>Progreso</span>
                    <span className="font-mono tabular-nums">
                      {m.progress} / {m.targetCount}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        completed ? 'bg-emerald-600' : 'bg-blue-600'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* TAB: ACHIEVEMENTS */}
      {tab === 'achievements' && (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {overview.achievements.map((ach) => {
            const achTitle = ach.name || ach.title || 'Logro académico';
            const achCat = ach.conditionType || ach.category || 'Académico';
            return (
              <div
                key={ach.id}
                className={`rounded-2xl border p-5 transition-colors ${
                  ach.unlocked
                    ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                    : 'border-slate-200/70 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/40 opacity-80'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                      ach.unlocked
                        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                        : 'bg-slate-200/70 dark:bg-slate-800 text-slate-400'
                    }`}
                  >
                    {ach.unlocked ? <Award className="w-5 h-5" /> : <Lock className="w-4 h-4" />}
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                    +{ach.xpReward} XP · +15 Coins
                  </span>
                </div>
                <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">{achTitle}</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{ach.description}</p>
                <p className="mt-3 text-[11px] text-slate-400 tabular-nums">
                  {ach.unlocked && ach.unlockedAt
                    ? `Desbloqueado el ${new Date(ach.unlockedAt).toLocaleDateString('es-ES', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}`
                    : `${achCat} · Bloqueado`}
                </p>
              </div>
            );
          })}
        </section>
      )}

      {/* TAB: STORE (COSMÉTICOS Y STUDY COINS) */}
      {tab === 'store' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Tienda cosmética estudiantil
                </h2>
                <p className="text-xs text-slate-500">
                  Canjea tus Study Coins ganadas estudiando por marcos, insignias, temas y decoración 3D.
                </p>
              </div>
            </div>
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 px-4 py-2 text-sm font-mono font-bold text-amber-700 dark:text-amber-300 flex items-center gap-2">
              <Coins className="w-4 h-4" />
              <span>{storeData?.balance ?? overview.studyCoins} Study Coins</span>
            </div>
          </div>

          <SegmentedControl<typeof storeCategory>
            size="sm"
            value={storeCategory}
            onChange={setStoreCategory}
            options={(['ALL', 'FRAME', 'BADGE', 'THEME', 'DECORATION'] as const).map((cat) => ({
              value: cat,
              label: cat === 'ALL' ? 'Todos' : CATEGORY_LABEL[cat],
            }))}
          />

          {!storeData ? (
            <LoadingState rows={3} label="Cargando tienda" />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {storeData.items
                .filter((it) => storeCategory === 'ALL' || it.category === storeCategory)
                .map((item) => {
                  const owned = storeData.ownedItemIds.includes(item.id);
                  const equippedSlug =
                    item.category === 'FRAME'
                      ? storeData.equipped.frame
                      : item.category === 'BADGE'
                      ? storeData.equipped.badge
                      : item.category === 'THEME'
                      ? storeData.equipped.theme
                      : storeData.equipped.decoration;
                  const isEquipped = equippedSlug === item.slug;
                  const canAfford = storeData.balance >= item.priceCoins;
                  const busy = storeBusyId === item.id;

                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            {CATEGORY_LABEL[item.category]}
                          </span>
                          <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
                            {item.priceCoins} Coins
                          </span>
                        </div>
                        <div className="mt-3 flex items-center gap-3">
                          {item.category === 'FRAME' ? (
                            <Avatar
                              name={profile.displayName}
                              src={profile.avatarUrl}
                              size="md"
                              frameSlug={item.slug}
                            />
                          ) : (
                            <div
                              className="w-9 h-9 rounded-xl flex items-center justify-center border border-slate-200 dark:border-slate-700"
                              style={{
                                backgroundColor: `${item.previewData?.accent || item.previewData?.color || '#2563EB'}18`,
                                color: item.previewData?.accent || item.previewData?.color || '#2563EB',
                              }}
                            >
                              <Sparkles className="w-4 h-4" />
                            </div>
                          )}
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                            {item.name}
                          </h3>
                        </div>
                        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                          {item.description}
                        </p>
                      </div>

                      {owned ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => toggleEquipItem(item, isEquipped)}
                          className={`w-full rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                            isEquipped
                              ? 'border border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-900 dark:bg-blue-600 text-white hover:opacity-90'
                          }`}
                        >
                          {isEquipped ? 'Equipado (Quitar)' : 'Equipar cosmético'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!canAfford || busy}
                          onClick={() => purchaseItem(item)}
                          className="w-full rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-45"
                        >
                          {busy
                            ? 'Comprando...'
                            : canAfford
                            ? `Comprar por ${item.priceCoins} Coins`
                            : `Te faltan ${item.priceCoins - storeData.balance} Coins`}
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* TAB: CHALLENGES (RETOS ENTRE AMIGOS) */}
      {tab === 'challenges' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Retos entre amigos
              </h2>
              <p className="text-xs text-slate-500">
                El progreso se calcula directamente desde tus sesiones reales de estudio, tareas y actividad diaria.
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={() => setCreateChallengeOpen(true)}
            >
              Nuevo reto
            </Button>
          </div>

          {challengesList.length === 0 ? (
            <EmptyState
              icon={<Swords className="w-5 h-5" />}
              title="No tienes retos activos"
              description="Desafía a tus amigos en minutos de estudio, tareas completadas o días activos."
              actionLabel="Crear primer reto"
              onAction={() => setCreateChallengeOpen(true)}
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {challengesList.map((ch) => (
                <div
                  key={ch.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-blue-50 dark:bg-blue-950/40 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                          {METRIC_LABEL[ch.metricType]}
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          Hasta {new Date(ch.endsAt).toLocaleDateString('es-ES')}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-white">
                        {ch.title}
                      </h3>
                      {ch.description && (
                        <p className="text-xs text-slate-500 mt-0.5">{ch.description}</p>
                      )}
                    </div>
                    <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      +{ch.rewardXp} XP · +{ch.rewardCoins} Coins
                    </span>
                  </div>

                  {ch.myInviteStatus === 'INVITED' ? (
                    <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 p-3 flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-blue-800 dark:text-blue-200">
                        Te han invitado a este reto (Meta: {ch.targetValue})
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => respondChallenge(ch.id, 'ACCEPT')}
                          className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white"
                        >
                          Aceptar
                        </button>
                        <button
                          type="button"
                          onClick={() => respondChallenge(ch.id, 'DECLINE')}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1 text-xs"
                        >
                          Rechazar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {ch.participants.map((p) => {
                        const pct = Math.min(100, Math.round((p.progressValue / Math.max(1, ch.targetValue)) * 100));
                        return (
                          <div key={p.id} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <Avatar
                                  name={p.user?.displayName || 'Estudiante'}
                                  src={p.user?.avatarUrl}
                                  size="sm"
                                  frameSlug={p.user?.equippedFrameId}
                                />
                                <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                  {p.user?.displayName || 'Estudiante'}
                                  {p.inviteStatus === 'INVITED' && (
                                    <span className="ml-1.5 text-[11px] text-amber-600">(Pendiente)</span>
                                  )}
                                </span>
                              </div>
                              <span className="font-mono tabular-nums text-slate-500">
                                {p.progressValue} / {ch.targetValue}
                                {p.completedAt ? ' ✓' : ''}
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  p.completedAt ? 'bg-emerald-600' : 'bg-blue-600'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => syncChallenge(ch.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Recalcular progreso real</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <Modal
            open={createChallengeOpen}
            onClose={() => setCreateChallengeOpen(false)}
            title="Crear reto entre amigos"
          >
            <form onSubmit={submitChallenge} className="space-y-4">
              <Input
                label="Título del reto"
                type="text"
                required
                value={chTitle}
                onChange={(e) => setChTitle(e.target.value)}
                placeholder="Maratón de repaso semanal"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Select
                  label="Métrica verificada"
                  value={chMetric}
                  onChange={(val) => setChMetric(val as typeof chMetric)}
                  options={[
                    { value: 'STUDY_MINUTES', label: 'Minutos de estudio' },
                    { value: 'TASKS_COMPLETED', label: 'Tareas completadas' },
                    { value: 'ACTIVE_DAYS', label: 'Días activos' },
                  ]}
                />
                <Input
                  label="Meta objetivo"
                  type="number"
                  min={1}
                  max={10000}
                  required
                  value={chTarget}
                  onChange={(e) => setChTarget(e.target.value)}
                />
                <CalendarDatePicker
                  label="Fecha límite"
                  value={chEndsAt}
                  onChange={setChEndsAt}
                  required
                />
              </div>
              <Input
                label="Descripción (opcional)"
                type="text"
                value={chDesc}
                onChange={(e) => setChDesc(e.target.value)}
              />
              <div>
                <label className="block text-xs font-semibold text-[var(--ms-text)] mb-2">
                  Invitar amigos ({friendsList.length} disponibles)
                </label>
                {friendsList.length === 0 ? (
                  <p className="text-xs text-amber-600">
                    Agrega amigos en Comunidad antes de crear un reto compartido.
                  </p>
                ) : (
                  <div className="max-h-44 overflow-y-auto space-y-2 ms-surface-inset rounded-xl p-3">
                    {friendsList.map((fr) => {
                      const checked = chFriends.includes(fr.id);
                      return (
                        <Checkbox
                          key={fr.id}
                          checked={checked}
                          onChange={(next) =>
                            setChFriends((prev) =>
                              next ? [...prev, fr.id] : prev.filter((x) => x !== fr.id)
                            )
                          }
                          label={
                            <span className="inline-flex items-center gap-2">
                              <Avatar name={fr.displayName} src={fr.avatarUrl} size="sm" frameSlug={fr.equippedFrameId} />
                              <span className="font-medium text-[var(--ms-text)]">{fr.displayName}</span>
                              <span className="text-[var(--ms-text-muted)]">@{fr.username}</span>
                            </span>
                          }
                        />
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setCreateChallengeOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={chFriends.length === 0}>
                  Lanzar reto
                </Button>
              </div>
            </form>
          </Modal>
        </div>
      )}

      {/* TAB: RANKINGS Y TEMPORADAS */}
      {tab === 'rankings' && (
        <div className="space-y-6">
          {/* Temporada Activa */}
          <section className="ms-surface rounded-2xl p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[var(--ms-text)]">
                    {seasonsData?.activeSeason
                      ? `Temporada activa: ${seasonsData.activeSeason.name}`
                      : 'Temporadas competitivas'}
                  </h2>
                  <p className="text-xs text-[var(--ms-text-muted)]">
                    {seasonsData?.activeSeason
                      ? `${seasonsData.activeSeason.description || 'Competición global académica'} · Cierra el ${new Date(
                          seasonsData.activeSeason.endsAt
                        ).toLocaleDateString('es-ES')}`
                      : 'No hay ninguna temporada activa ahora mismo. Un administrador puede iniciar una desde Administración.'}
                  </p>
                </div>
              </div>

              {seasonsData?.activeSeason && (
                <div className="w-full sm:w-56">
                  <Select
                    value={seasonMetric}
                    onChange={(val) => setSeasonMetric(val as typeof seasonMetric)}
                    options={[
                      { value: 'xp', label: 'Clasificación por XP' },
                      { value: 'study', label: 'Por minutos de estudio' },
                      { value: 'tasks', label: 'Por tareas completadas' },
                      { value: 'challenges', label: 'Por retos ganados' },
                    ]}
                  />
                </div>
              )}
            </div>

            {seasonsData?.activeSeason && (
              <DataTable<SeasonStandingRow>
                data={seasonsData.activeStandings}
                rowKey={(row) => row.id}
                emptyTitle="Sin puntuaciones en esta temporada"
                emptyDescription="Completa tareas o estudia para inaugurar la tabla de temporada."
                columns={[
                  {
                    key: 'rank',
                    header: '#',
                    render: (row) => (
                      <span className="font-mono font-semibold text-[var(--ms-text-muted)]">
                        {seasonsData.activeStandings.indexOf(row) + 1}
                      </span>
                    ),
                  },
                  {
                    key: 'student',
                    header: 'Estudiante',
                    render: (st) => (
                      <div className="flex items-center gap-2">
                        <Avatar
                          name={st.user?.displayName || 'Estudiante'}
                          src={st.user?.avatarUrl}
                          size="sm"
                          frameSlug={st.user?.equippedFrameId}
                        />
                        <span className="font-medium text-[var(--ms-text)]">
                          {st.user?.displayName || 'Estudiante'}
                        </span>
                      </div>
                    ),
                  },
                  {
                    key: 'study',
                    header: 'Estudio',
                    align: 'right',
                    sortable: true,
                    sortValue: (st) => st.studyMinutes,
                    render: (st) => <span className="font-mono tabular-nums">{st.studyMinutes} min</span>,
                  },
                  {
                    key: 'tasks',
                    header: 'Tareas',
                    align: 'right',
                    sortable: true,
                    sortValue: (st) => st.tasksCompleted,
                    render: (st) => <span className="font-mono tabular-nums">{st.tasksCompleted}</span>,
                  },
                  {
                    key: 'challenges',
                    header: 'Retos',
                    align: 'right',
                    sortable: true,
                    sortValue: (st) => st.challengesCompleted,
                    render: (st) => <span className="font-mono tabular-nums">{st.challengesCompleted}</span>,
                  },
                  {
                    key: 'xp',
                    header: 'XP Temporada',
                    align: 'right',
                    sortable: true,
                    sortValue: (st) => st.xpEarned,
                    render: (st) => (
                      <span className="font-mono font-semibold tabular-nums text-[var(--ms-electric)]">
                        {st.xpEarned} XP
                      </span>
                    ),
                  },
                ]}
              />
            )}

            {seasonsData && seasonsData.archivedSeasons.length > 0 && (
              <div className="pt-4 border-t border-[var(--ms-border-subtle)] space-y-2">
                <p className="text-xs font-semibold text-[var(--ms-text-muted)]">
                  Archivo de temporadas pasadas
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {seasonsData.archivedSeasons.map((arc) => (
                    <div key={arc.id} className="ms-surface-inset rounded-xl p-3 text-xs space-y-1.5">
                      <p className="font-semibold text-[var(--ms-text)]">{arc.name}</p>
                      {arc.topStandings.length === 0 ? (
                        <p className="text-[var(--ms-text-muted)]">Sin participantes</p>
                      ) : (
                        arc.topStandings.slice(0, 3).map((t) => (
                          <div key={t.id} className="flex justify-between text-[var(--ms-text-muted)]">
                            <span>
                              #{t.rankPosition || '—'} {t.user?.displayName || 'Estudiante'}
                            </span>
                            <span className="font-mono">{t.xpEarned} XP</span>
                          </div>
                        ))
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Rankings Históricos Global / Clase */}
          <section className="ms-surface rounded-2xl p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <SegmentedControl<'global' | 'class'>
                  size="sm"
                  value={scope}
                  onChange={(nextScope) => {
                    setScope(nextScope);
                    if (nextScope === 'class' && !selectedClassId && rankingsData?.myClasses.length) {
                      setSelectedClassId(rankingsData.myClasses[0].id);
                    }
                  }}
                  options={[
                    { value: 'global', label: 'Ranking global' },
                    { value: 'class', label: 'Por clase' },
                  ]}
                />

                {scope === 'class' && rankingsData && rankingsData.myClasses.length > 0 && (
                  <div className="w-52">
                    <Select
                      value={selectedClassId}
                      onChange={setSelectedClassId}
                      options={rankingsData.myClasses.map((c) => ({
                        value: c.id,
                        label: c.name,
                      }))}
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-[var(--ms-text-muted)] whitespace-nowrap">Ordenar por:</span>
                <div className="w-44">
                  <Select
                    value={metric}
                    onChange={(val) => setMetric(val as typeof metric)}
                    options={[
                      { value: 'xp', label: 'XP total' },
                      { value: 'weekly', label: 'XP semanal' },
                      { value: 'level', label: 'Nivel' },
                      { value: 'achievements', label: 'Logros' },
                    ]}
                  />
                </div>
              </div>
            </div>

            {loadingRankings && !rankingsData ? (
              <LoadingState rows={4} label="Cargando clasificación" />
            ) : scope === 'class' && (!rankingsData || rankingsData.myClasses.length === 0) ? (
              <EmptyState
                icon={<Trophy className="w-5 h-5" />}
                title="No perteneces a ninguna clase"
                description="Únete o crea una clase para comparar tu progreso semanal con tus compañeros."
              />
            ) : (
              <DataTable<RankingEntry>
                data={rankingsData?.rankings || []}
                rowKey={(entry) => entry.id}
                emptyTitle="Sin estudiantes en esta clasificación"
                emptyDescription="Cuando haya estudiantes activos registrados aparecerán aquí ordenados."
                columns={[
                  {
                    key: 'pos',
                    header: '#',
                    render: (entry) => (
                      <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ms-text-muted)]">
                        {(rankingsData?.rankings || []).indexOf(entry) + 1}
                      </span>
                    ),
                  },
                  {
                    key: 'student',
                    header: 'Estudiante',
                    render: (entry) => {
                      const isMe = entry.id === profile.id;
                      return (
                        <div className="flex items-center gap-3">
                          <Avatar
                            name={entry.displayName}
                            src={entry.avatarUrl}
                            size="sm"
                            frameSlug={entry.equippedFrameId}
                          />
                          <div className="min-w-0">
                            <p className="font-medium text-[var(--ms-text)] truncate">
                              {entry.displayName}
                              {isMe && (
                                <span className="ml-1.5 text-xs font-semibold text-[var(--ms-electric)]">
                                  (Tú)
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-[var(--ms-text-muted)] truncate">
                              @{entry.username} · {entry.educationLevel}
                            </p>
                          </div>
                        </div>
                      );
                    },
                  },
                  {
                    key: 'level',
                    header: 'Nivel',
                    sortable: true,
                    sortValue: (e) => e.level,
                    render: (entry) => (
                      <span className="text-xs text-[var(--ms-text-muted)]">
                        Nivel {entry.level} · {entry.rankTitle}
                      </span>
                    ),
                  },
                  {
                    key: 'weeklyXp',
                    header: 'XP semanal',
                    align: 'right',
                    sortable: true,
                    sortValue: (e) => e.weeklyXp,
                    render: (entry) => (
                      <span className="font-mono text-xs tabular-nums text-[var(--ms-text-muted)]">
                        +{entry.weeklyXp}
                      </span>
                    ),
                  },
                  {
                    key: 'achievements',
                    header: 'Logros',
                    align: 'right',
                    sortable: true,
                    sortValue: (e) => e.achievementsCount,
                    render: (entry) => (
                      <span className="font-mono text-xs tabular-nums text-[var(--ms-text-muted)]">
                        {entry.achievementsCount}
                      </span>
                    ),
                  },
                  {
                    key: 'xp',
                    header: 'XP total',
                    align: 'right',
                    sortable: true,
                    sortValue: (e) => e.xp,
                    render: (entry) => (
                      <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ms-electric)]">
                        {entry.xp} XP
                      </span>
                    ),
                  },
                ]}
              />
            )}
          </section>
        </div>
      )}
    </div>
  );
}
