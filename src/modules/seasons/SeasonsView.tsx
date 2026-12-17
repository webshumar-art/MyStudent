import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Gamepad2,
  History,
  Lightbulb,
  Lock,
  Plus,
  Send,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, uploadFileToServer } from '../../lib/api.ts';
import { sanitizeSafeHttpOrAppUrl } from '../../lib/urlSafety.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import {
  GlobalModal,
  ModalFormField,
  ModalStepIndicator,
  useModalWizardState,
} from '../../components/ui/GlobalModalSystem.tsx';

interface SeasonRewardItem {
  id: string;
  seasonId: string;
  tierLevel: number;
  requiredPoints: number;
  rewardType: 'FRAME' | 'BADGE' | 'TITLE' | 'CARD_BG' | 'AVATAR' | 'ACCESSORY';
  rewardSlug: string;
  title: string;
  description: string;
  xpAmount: number;
  coinAmount: number;
  unlocked: boolean;
  claimed: boolean;
}

interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  level: number;
  equippedFrameId: string | null;
  equippedBadgeId: string | null;
  equippedTitle: string | null;
  seasonPoints: number;
  seasonLevel: number;
  xpEarned: number;
  quizzesPlayed: number;
  missionsCompleted: number;
}

interface SeasonProposalItem {
  id: string;
  title: string;
  description: string;
  themeKey: string;
  generalIdea: string;
  suggestedActivities: string;
  suggestedMissionsJson: Array<{ title: string; description?: string; targetCount?: number }>;
  suggestedQuizIdeas: string;
  suggestedEventsJson: Array<{ title: string; description?: string }>;
  suggestedRewardsJson: Array<{ title: string; rewardType?: string; tierLevel?: number }>;
  referenceImageUrl: string | null;
  rationale: string;
  status: 'PENDING' | 'IN_REVIEW' | 'NEEDS_CHANGES' | 'APPROVED' | 'REJECTED' | 'CONVERTED';
  adminPublicComment: string;
  rejectionReason: string;
  convertedSeasonId: string | null;
  createdAt: string;
}

interface SeasonsOverviewResponse {
  active: {
    season: {
      id: string;
      slug: string;
      name: string;
      description: string;
      themeKey: string;
      coverImageUrl: string | null;
      bannerUrl: string | null;
      iconKey: string;
      colorAccent: string;
      startsAt: string;
      endsAt: string;
      status: string;
      isPaused: boolean;
      collectiveGoalTarget: number;
      collectiveGoalProgress: number;
      proposalId?: string | null;
    };
    linkedQuizzes: Array<{ id: string; title: string; subject: string; playCount: number }>;
    myStanding: {
      xpEarned: number;
      seasonPoints: number;
      seasonLevel: number;
      studyMinutes: number;
      tasksCompleted: number;
      quizzesPlayed: number;
      missionsCompleted: number;
      resourcesShared: number;
      rankPosition: number | null;
    };
    rewards: SeasonRewardItem[];
    standings: LeaderboardEntry[];
    seasonalMissions: Array<{
      id: string;
      title: string;
      description: string;
      targetCount: number;
      progress: number;
      completed: boolean;
      claimed: boolean;
      xpReward: number;
      coinReward: number;
      seasonPointsReward: number;
    }>;
  } | null;
  upcoming: Array<{
    id: string;
    name: string;
    description: string;
    themeKey: string;
    startsAt: string;
    endsAt: string;
    colorAccent: string;
  }>;
  past: Array<{
    id: string;
    name: string;
    description: string;
    themeKey: string;
    startsAt: string;
    endsAt: string;
    myResult?: { seasonPoints: number; seasonLevel: number; rankPosition: number | null } | null;
  }>;
  equipped: {
    equippedFrameId: string | null;
    equippedBadgeId: string | null;
    equippedThemeId: string | null;
    equippedTitle: string | null;
    equippedAvatarId: string | null;
    equippedAccessoryId: string | null;
  } | null;
  myProposals: SeasonProposalItem[];
}

const PROPOSAL_STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  PENDING: { label: 'Pendiente', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
  IN_REVIEW: { label: 'En revisión', cls: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300' },
  NEEDS_CHANGES: { label: 'Requiere cambios', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  APPROVED: { label: 'Aprobada', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  REJECTED: { label: 'Rechazada', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' },
  CONVERTED: { label: '¡Convertida en Temporada!', cls: 'bg-indigo-600 text-white' },
};

export const SeasonsView: React.FC = () => {
  const { showToast } = useToast();

  const [data, setData] = useState<SeasonsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [equippingId, setEquippingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'TRACK' | 'STANDINGS' | 'ARCHIVE' | 'PROPOSALS'>('TRACK');
  const [timeLeftStr, setTimeLeftStr] = useState('');

  // Proposal form modal state
  const [proposalModalOpen, setProposalModalOpen] = useState(false);
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pTheme, setPTheme] = useState('ciencia-espacial');
  const [pDesc, setPDesc] = useState('');
  const [pGeneralIdea, setPGeneralIdea] = useState('');
  const [pActivities, setPActivities] = useState('');
  const [pQuizIdeas, setPQuizIdeas] = useState('');
  const [pRationale, setPRationale] = useState('');
  const [pRefImage, setPRefImage] = useState('');
  const [pMissions, setPMissions] = useState<Array<{ title: string; description: string; targetCount: number }>>([
    { title: '', description: '', targetCount: 3 },
  ]);
  const [pRewards, setPRewards] = useState<Array<{ title: string; rewardType: string; tierLevel: number }>>([
    { title: '', rewardType: 'BADGE', tierLevel: 1 },
  ]);
  const [uploadingRef, setUploadingRef] = useState(false);
  const [submittingProposal, setSubmittingProposal] = useState(false);

  const fetchSeasons = useCallback(async () => {
    try {
      const res = await apiFetch<SeasonsOverviewResponse>('/api/seasons/overview');
      if (res) setData(res);
    } catch (err) {
      console.error('Error fetching seasons:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSeasons();
  }, [fetchSeasons]);

  useEffect(() => {
    if (!data?.active?.season?.endsAt) return;
    const updateCountdown = () => {
      const endsAt = new Date(data.active!.season.endsAt).getTime();
      const diff = Math.max(0, endsAt - Date.now());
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
  }, [data?.active?.season?.endsAt]);

  const handleClaimReward = async (rewardId: string) => {
    setClaimingId(rewardId);
    try {
      const res = await apiFetch<{ xpGranted: number; coinsGranted: number }>(
        `/api/seasons/rewards/${rewardId}/claim`,
        { method: 'POST' }
      );
      showToast(
        `¡Recompensa reclamada! +${res.xpGranted || 0} XP, +${res.coinsGranted || 0} monedas`,
        'success'
      );
      void fetchSeasons();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Error al reclamar', 'error');
    } finally {
      setClaimingId(null);
    }
  };

  const handleEquipCosmetic = async (rewardId: string) => {
    setEquippingId(rewardId);
    try {
      await apiFetch(`/api/seasons/rewards/${rewardId}/equip`, { method: 'POST' });
      showToast('¡Cosmético equipado en tu perfil!', 'success');
      void fetchSeasons();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Error al equipar', 'error');
    } finally {
      setEquippingId(null);
    }
  };

  const openNewProposalModal = () => {
    setEditingProposalId(null);
    setPTitle('');
    setPTheme('ciencia-espacial');
    setPDesc('');
    setPGeneralIdea('');
    setPActivities('');
    setPQuizIdeas('');
    setPRationale('');
    setPRefImage('');
    setPMissions([{ title: '', description: '', targetCount: 3 }]);
    setPRewards([{ title: '', rewardType: 'BADGE', tierLevel: 1 }]);
    setProposalModalOpen(true);
  };

  const openEditProposalModal = (p: SeasonProposalItem) => {
    setEditingProposalId(p.id);
    setPTitle(p.title);
    setPTheme(p.themeKey || 'custom');
    setPDesc(p.description || '');
    setPGeneralIdea(p.generalIdea || '');
    setPActivities(p.suggestedActivities || '');
    setPQuizIdeas(p.suggestedQuizIdeas || '');
    setPRationale(p.rationale || '');
    setPRefImage(p.referenceImageUrl || '');
    setPMissions(
      p.suggestedMissionsJson?.length
        ? p.suggestedMissionsJson.map((m) => ({
            title: m.title,
            description: m.description || '',
            targetCount: m.targetCount || 1,
          }))
        : [{ title: '', description: '', targetCount: 3 }]
    );
    setPRewards(
      p.suggestedRewardsJson?.length
        ? p.suggestedRewardsJson.map((r, i) => ({
            title: r.title,
            rewardType: r.rewardType || 'BADGE',
            tierLevel: r.tierLevel || i + 1,
          }))
        : [{ title: '', rewardType: 'BADGE', tierLevel: 1 }]
    );
    setProposalModalOpen(true);
  };

  const handleUploadProposalImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingRef(true);
    try {
      const uploaded = await uploadFileToServer(file, 'groups');
      setPRefImage(uploaded.url);
      showToast('Imagen subida correctamente', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No se pudo subir la imagen', 'error');
    } finally {
      setUploadingRef(false);
    }
  };

  const handleSubmitProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pTitle.trim().length < 4) {
      showToast('El título debe tener al menos 4 caracteres.', 'error');
      return;
    }
    setSubmittingProposal(true);
    try {
      const body = {
        title: pTitle.trim(),
        description: pDesc.trim(),
        themeKey: pTheme.trim() || 'custom',
        generalIdea: pGeneralIdea.trim(),
        suggestedActivities: pActivities.trim(),
        suggestedQuizIdeas: pQuizIdeas.trim(),
        suggestedMissions: pMissions.filter((m) => m.title.trim()),
        suggestedRewards: pRewards.filter((r) => r.title.trim()),
        referenceImageUrl: sanitizeSafeHttpOrAppUrl(pRefImage) || null,
        rationale: pRationale.trim(),
      };
      if (editingProposalId) {
        await apiFetch(`/api/seasons/proposals/${editingProposalId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        showToast('Propuesta actualizada y reenviada a revisión.', 'success');
      } else {
        await apiFetch('/api/seasons/proposals', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        showToast('¡Propuesta enviada! Nuestro equipo la revisará pronto.', 'success');
      }
      setProposalModalOpen(false);
      setActiveTab('PROPOSALS');
      void fetchSeasons();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar la propuesta', 'error');
    } finally {
      setSubmittingProposal(false);
    }
  };

  const handleWithdrawProposal = async (proposalId: string) => {
    try {
      await apiFetch(`/api/seasons/proposals/${proposalId}`, { method: 'DELETE' });
      showToast('Propuesta retirada.', 'info');
      void fetchSeasons();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No se pudo retirar la propuesta', 'error');
    }
  };

  if (loading && !data) {
    return (
      <div className="min-h-[400px] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const active = data?.active || null;
  const season = active?.season || null;
  const myStanding = active?.myStanding || null;
  const rewards = active?.rewards || [];
  const standings = active?.standings || [];
  const linkedQuizzes = active?.linkedQuizzes || [];
  const seasonalMissions = active?.seasonalMissions || [];
  const myProposals = data?.myProposals || [];

  const goalPct =
    season && season.collectiveGoalTarget > 0
      ? Math.min(100, Math.round((season.collectiveGoalProgress / season.collectiveGoalTarget) * 100))
      : 0;

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-8 px-4 py-6 sm:px-6">
      {/* Active Season Hero Card */}
      {season ? (
        <div className="rounded-3xl p-6 sm:p-10 bg-gradient-to-br from-indigo-950 via-slate-900 to-amber-950 text-white shadow-2xl relative overflow-hidden border border-indigo-900/60 flex flex-col gap-6">
          <div
            className="absolute -right-20 -top-20 w-80 h-80 rounded-full opacity-25 blur-3xl pointer-events-none"
            style={{ backgroundColor: season.colorAccent || '#f59e0b' }}
          />

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30 text-xs font-mono font-bold uppercase tracking-wider">
                {season.isPaused ? 'Temporada en Pausa' : 'Temporada Activa'}
              </span>
              <span className="text-xs text-indigo-200 font-medium capitalize">
                Tema: {season.themeKey}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/10 text-white text-xs font-mono font-semibold border border-white/15">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                {timeLeftStr || 'En curso'}
              </div>
              <button
                type="button"
                onClick={openNewProposalModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow"
              >
                <Lightbulb className="w-3.5 h-3.5" />
                Proponer Temporada
              </button>
            </div>
          </div>

          <div className="relative z-10 flex flex-col gap-2 max-w-2xl">
            <h1 className="text-3xl sm:text-5xl font-black tracking-tight">{season.name}</h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              {season.description}
            </p>
          </div>

          {/* Collective Goal Bar */}
          {season.collectiveGoalTarget > 0 && (
            <div className="relative z-10 rounded-2xl p-4 bg-white/5 border border-white/10 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="font-bold text-amber-200 flex items-center gap-1.5">
                  <Target className="w-4 h-4 text-amber-400" />
                  Meta Colectiva de la Comunidad
                </span>
                <span>
                  {season.collectiveGoalProgress.toLocaleString()} /{' '}
                  {season.collectiveGoalTarget.toLocaleString()} pts ({goalPct}%)
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
                  style={{ width: `${goalPct}%` }}
                />
              </div>
            </div>
          )}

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

              <div className="flex items-center gap-6 text-xs font-mono">
                <div className="text-right">
                  <div className="text-slate-400">Quizzes / Misiones</div>
                  <div className="font-bold text-white">
                    {myStanding.quizzesPlayed} / {myStanding.missionsCompleted}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-slate-400">Ranking</div>
                  <div className="text-base font-bold text-amber-400">
                    {myStanding.rankPosition ? `#${myStanding.rankPosition}` : 'Sin puesto'}
                  </div>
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
          <p className="text-xs text-slate-500 max-w-md">
            Mientras preparamos la siguiente temporada oficial, puedes enviar tu propia propuesta para que la comunidad disfrute de tu idea.
          </p>
          <button
            type="button"
            onClick={openNewProposalModal}
            className="mt-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-2"
          >
            <Lightbulb className="w-4 h-4" />
            Proponer Temporada
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('TRACK')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
            activeTab === 'TRACK'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Pase de Recompensas ({rewards.length})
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
        <button
          type="button"
          onClick={() => setActiveTab('PROPOSALS')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center gap-1.5 ${
            activeTab === 'PROPOSALS'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Lightbulb className="w-4 h-4" />
          Propuestas de Temporadas ({myProposals.length})
        </button>
      </div>

      {/* TAB 1: Rewards & Linked Quizzes */}
      {activeTab === 'TRACK' && (
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              Desbloquea recompensas acumulando puntos en Quiz Arena, misiones y sesiones de estudio.
            </span>
            <span className="font-mono font-semibold">
              {rewards.filter((r) => r.claimed).length} / {rewards.length} Reclamadas
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {rewards.map((r) => {
              const isEquipable = ['FRAME', 'BADGE', 'TITLE', 'CARD_BG', 'AVATAR', 'ACCESSORY'].includes(
                r.rewardType
              );
              const isCurrentlyEquipped =
                data?.equipped &&
                ((r.rewardType === 'FRAME' && data.equipped.equippedFrameId === r.rewardSlug) ||
                  (r.rewardType === 'BADGE' && data.equipped.equippedBadgeId === r.rewardSlug) ||
                  (r.rewardType === 'CARD_BG' && data.equipped.equippedThemeId === r.rewardSlug) ||
                  (r.rewardType === 'AVATAR' && data.equipped.equippedAvatarId === r.rewardSlug) ||
                  (r.rewardType === 'ACCESSORY' && data.equipped.equippedAccessoryId === r.rewardSlug) ||
                  (r.rewardType === 'TITLE' && data.equipped.equippedTitle === r.title));

              return (
                <div
                  key={r.id}
                  className={`rounded-3xl p-5 border transition-all flex flex-col justify-between gap-4 ${
                    r.claimed
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800/60'
                      : r.unlocked
                      ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800/80 shadow-md ring-1 ring-amber-400/30'
                      : 'bg-white/60 dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800 opacity-85'
                  }`}
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[11px] font-bold">
                        Nivel {r.tierLevel} · {r.rewardType}
                      </span>
                      <span className="text-xs font-mono text-slate-400">
                        {r.requiredPoints} pts
                      </span>
                    </div>

                    <div className="flex items-center gap-3 mt-1">
                      <div
                        className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                          r.claimed
                            ? 'bg-emerald-500 text-white'
                            : r.unlocked
                            ? 'bg-amber-500 text-slate-900'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-400'
                        }`}
                      >
                        {r.claimed ? (
                          <CheckCircle2 className="w-6 h-6" />
                        ) : r.unlocked ? (
                          <Sparkles className="w-6 h-6" />
                        ) : (
                          <Lock className="w-5 h-5" />
                        )}
                      </div>

                      <div className="flex flex-col min-w-0">
                        <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          {r.title}
                        </h4>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                          {r.description}
                        </span>
                        {(r.xpAmount > 0 || r.coinAmount > 0) && (
                          <span className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">
                            {r.xpAmount > 0 ? `+${r.xpAmount} XP ` : ''}
                            {r.coinAmount > 0 ? `+${r.coinAmount} monedas` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between gap-2">
                    {r.claimed ? (
                      <div className="flex items-center justify-between w-full">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                          <Check className="w-3.5 h-3.5" /> Reclamado
                        </span>
                        {isEquipable && (
                          <button
                            type="button"
                            onClick={() => handleEquipCosmetic(r.id)}
                            disabled={equippingId === r.id || Boolean(isCurrentlyEquipped)}
                            className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 text-slate-800 dark:text-slate-200 text-xs font-semibold transition-colors"
                          >
                            {isCurrentlyEquipped ? 'Equipado' : 'Equipar'}
                          </button>
                        )}
                      </div>
                    ) : r.unlocked ? (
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

          {/* Linked Quizzes & Seasonal Missions */}
          {(linkedQuizzes.length > 0 || seasonalMissions.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-2">
              {linkedQuizzes.length > 0 && (
                <div className="rounded-3xl p-5 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 flex flex-col gap-3">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <Gamepad2 className="w-4 h-4 text-indigo-600" />
                    Quizzes Vinculados a esta Temporada
                  </h3>
                  <div className="flex flex-col gap-2">
                    {linkedQuizzes.map((q) => (
                      <div
                        key={q.id}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-bold text-slate-800 dark:text-slate-100">{q.title}</div>
                          <div className="text-[11px] text-slate-400">{q.subject}</div>
                        </div>
                        <span className="font-mono text-slate-500">{q.playCount} partidas</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {seasonalMissions.length > 0 && (
                <div className="rounded-3xl p-5 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 flex flex-col gap-3">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <Award className="w-4 h-4 text-amber-500" />
                    Misiones de Temporada
                  </h3>
                  <div className="flex flex-col gap-2">
                    {seasonalMissions.map((m) => (
                      <div
                        key={m.id}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-bold text-slate-800 dark:text-slate-100">{m.title}</div>
                          <div className="text-[11px] text-slate-400">
                            Progreso: {Math.min(m.targetCount, m.progress)} / {m.targetCount}
                          </div>
                        </div>
                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                          +{m.seasonPointsReward} pts
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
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
            {standings.length > 0 ? (
              standings.map((entry, idx) => (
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
                      #{entry.rank}
                    </span>

                    <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white font-bold text-xs flex items-center justify-center overflow-hidden">
                      {entry.avatarUrl ? (
                        <img
                          src={entry.avatarUrl}
                          alt={entry.displayName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        entry.displayName.slice(0, 2).toUpperCase()
                      )}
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
          <div className="rounded-3xl p-6 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
            <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="w-5 h-5 text-indigo-600" />
              Próximas Temporadas
            </h3>
            {data?.upcoming && data.upcoming.length > 0 ? (
              data.upcoming.map((s) => (
                <div
                  key={s.id}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 flex flex-col gap-1"
                >
                  <span className="font-bold text-sm text-slate-900 dark:text-white">{s.name}</span>
                  <span className="text-xs text-slate-500">Temática: {s.themeKey}</span>
                  <span className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400 mt-1">
                    Inicia el {new Date(s.startsAt).toLocaleDateString()}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-400">No hay temporadas programadas próximamente.</p>
            )}
          </div>

          <div className="rounded-3xl p-6 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
            <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <History className="w-5 h-5 text-slate-500" />
              Temporadas Pasadas
            </h3>
            {data?.past && data.past.length > 0 ? (
              data.past.map((s) => (
                <div
                  key={s.id}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 flex flex-col gap-1"
                >
                  <span className="font-bold text-sm text-slate-900 dark:text-white">{s.name}</span>
                  <span className="text-xs text-slate-500">Temática: {s.themeKey}</span>
                  <span className="text-[11px] font-mono text-slate-400 mt-1">
                    Finalizó el {new Date(s.endsAt).toLocaleDateString()}
                    {s.myResult ? ` · Tu puntuación: ${s.myResult.seasonPoints} pts` : ''}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-400">Aún no hay temporadas finalizadas.</p>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: User Season Proposals */}
      {activeTab === 'PROPOSALS' && (
        <div className="flex flex-col gap-5">
          <div className="rounded-3xl p-6 bg-gradient-to-r from-indigo-50 to-amber-50 dark:from-indigo-950/40 dark:to-amber-950/30 border border-indigo-200/70 dark:border-indigo-900/50 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                ¡Diseña la próxima Temporada de MyStudent!
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-2xl">
                Envía tu temática, misiones, ideas de quizzes y recompensas. Si el equipo convierte tu propuesta en una temporada oficial, recibirás reconocimiento, XP y el logro exclusivo Arquitecto de Temporadas.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewProposalModal}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Nueva Propuesta
            </button>
          </div>

          {myProposals.length === 0 ? (
            <div className="rounded-3xl p-10 bg-white/70 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
              Todavía no has enviado ninguna propuesta de temporada. ¡Anímate a crear la primera!
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myProposals.map((p) => {
                const badge = PROPOSAL_STATUS_BADGE[p.status] || PROPOSAL_STATUS_BADGE.PENDING;
                const canEdit = p.status === 'NEEDS_CHANGES' || p.status === 'PENDING';
                return (
                  <div
                    key={p.id}
                    className="rounded-3xl p-5 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-3"
                  >
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          {new Date(p.createdAt).toLocaleDateString()}
                        </span>
                      </div>

                      <h4 className="font-bold text-base text-slate-900 dark:text-white">{p.title}</h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {p.description || p.generalIdea}
                      </p>

                      {(p.adminPublicComment || p.rejectionReason) && (
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs">
                          <span className="font-bold text-slate-700 dark:text-slate-200">
                            Respuesta del equipo:{' '}
                          </span>
                          <span className="text-slate-600 dark:text-slate-300">
                            {p.adminPublicComment || p.rejectionReason}
                          </span>
                        </div>
                      )}
                    </div>

                    {canEdit && (
                      <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => handleWithdrawProposal(p.id)}
                          className="px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Retirar
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditProposalModal(p)}
                          className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          {p.status === 'NEEDS_CHANGES' ? 'Corregir y Reenviar' : 'Editar'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Proposal Builder Modal */}
      <SeasonProposalWizardModal
        open={proposalModalOpen}
        onClose={() => setProposalModalOpen(false)}
        editingProposalId={editingProposalId}
        pTitle={pTitle}
        setPTitle={setPTitle}
        pTheme={pTheme}
        setPTheme={setPTheme}
        pDesc={pDesc}
        setPDesc={setPDesc}
        pGeneralIdea={pGeneralIdea}
        setPGeneralIdea={setPGeneralIdea}
        pActivities={pActivities}
        setPActivities={setPActivities}
        pQuizIdeas={pQuizIdeas}
        setPQuizIdeas={setPQuizIdeas}
        pMissions={pMissions}
        setPMissions={setPMissions}
        pRewards={pRewards}
        setPRewards={setPRewards}
        pRefImage={pRefImage}
        setPRefImage={setPRefImage}
        uploadingRef={uploadingRef}
        handleUploadProposalImage={handleUploadProposalImage}
        pRationale={pRationale}
        setPRationale={setPRationale}
        submittingProposal={submittingProposal}
        handleSubmitProposal={handleSubmitProposal}
      />
    </div>
  );
};

function SeasonProposalWizardModal({
  open,
  onClose,
  editingProposalId,
  pTitle,
  setPTitle,
  pTheme,
  setPTheme,
  pDesc,
  setPDesc,
  pGeneralIdea,
  setPGeneralIdea,
  pActivities,
  setPActivities,
  pQuizIdeas,
  setPQuizIdeas,
  pMissions,
  setPMissions,
  pRewards,
  setPRewards,
  pRefImage,
  setPRefImage,
  uploadingRef,
  handleUploadProposalImage,
  pRationale,
  setPRationale,
  submittingProposal,
  handleSubmitProposal,
}: {
  open: boolean;
  onClose: () => void;
  editingProposalId: string | null;
  pTitle: string;
  setPTitle: (v: string) => void;
  pTheme: string;
  setPTheme: (v: string) => void;
  pDesc: string;
  setPDesc: (v: string) => void;
  pGeneralIdea: string;
  setPGeneralIdea: (v: string) => void;
  pActivities: string;
  setPActivities: (v: string) => void;
  pQuizIdeas: string;
  setPQuizIdeas: (v: string) => void;
  pMissions: Array<{ title: string; description: string; targetCount: number }>;
  setPMissions: React.Dispatch<
    React.SetStateAction<Array<{ title: string; description: string; targetCount: number }>>
  >;
  pRewards: Array<{ title: string; rewardType: string; tierLevel: number }>;
  setPRewards: React.Dispatch<
    React.SetStateAction<Array<{ title: string; rewardType: string; tierLevel: number }>>
  >;
  pRefImage: string;
  setPRefImage: (v: string) => void;
  uploadingRef: boolean;
  handleUploadProposalImage: (e: React.ChangeEvent<HTMLInputElement>) => void;
  pRationale: string;
  setPRationale: (v: string) => void;
  submittingProposal: boolean;
  handleSubmitProposal: (e: React.FormEvent) => void;
}) {
  const wizard = useModalWizardState(3);

  useEffect(() => {
    if (open) wizard.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const isDirty = Boolean(pTitle.trim() || pDesc.trim() || pGeneralIdea.trim());

  return (
    <GlobalModal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      icon={<Lightbulb className="w-5 h-5 text-amber-500" />}
      eyebrow="Temporadas comunitarias"
      title={editingProposalId ? 'Editar Propuesta de Temporada' : 'Proponer Nueva Temporada'}
      subtitle="Diseña la temática, misiones y recompensas de la próxima temporada de MyStudent."
      isDirty={isDirty}
    >
      <form onSubmit={handleSubmitProposal} className="space-y-4">
        <ModalStepIndicator
          steps={[
            { id: 'theme', title: 'Idea y temática' },
            { id: 'gameplay', title: 'Misiones y retos' },
            { id: 'polish', title: 'Detalles y envío' },
          ]}
          currentStep={wizard.step}
          onSelectStep={wizard.goTo}
          maxReachableStep={pTitle.trim() ? 2 : 0}
        />

        {wizard.step === 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <ModalFormField label="Título de la Temporada" required>
              <input
                type="text"
                required
                value={pTitle}
                onChange={(e) => setPTitle(e.target.value)}
                placeholder="Ej: Odisea Científica 2026"
                className="w-full px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              />
            </ModalFormField>
            <ModalFormField label="Temática / Estilo">
              <input
                type="text"
                value={pTheme}
                onChange={(e) => setPTheme(e.target.value)}
                placeholder="Ej: ciencia-espacial, primavera, retro"
                className="w-full px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              />
            </ModalFormField>
            <div className="sm:col-span-2">
              <ModalFormField label="Descripción corta">
                <textarea
                  rows={2}
                  value={pDesc}
                  onChange={(e) => setPDesc(e.target.value)}
                  placeholder="Resume en pocas líneas de qué trata esta temporada..."
                  className="w-full px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
                />
              </ModalFormField>
            </div>
            <div className="sm:col-span-2">
              <ModalFormField label="Idea general y dinámica">
                <textarea
                  rows={2}
                  value={pGeneralIdea}
                  onChange={(e) => setPGeneralIdea(e.target.value)}
                  placeholder="¿Cómo participarían los estudiantes cada semana?"
                  className="w-full px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
                />
              </ModalFormField>
            </div>
          </div>
        )}

        {wizard.step === 1 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <ModalFormField label="Actividades sugeridas">
              <textarea
                rows={2}
                value={pActivities}
                onChange={(e) => setPActivities(e.target.value)}
                placeholder="Retos de estudio, torneos..."
                className="w-full px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]"
              />
            </ModalFormField>
            <ModalFormField label="Ideas de Quizzes para Quiz Arena">
              <textarea
                rows={2}
                value={pQuizIdeas}
                onChange={(e) => setPQuizIdeas(e.target.value)}
                placeholder="Temas y formatos de preguntas..."
                className="w-full px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]"
              />
            </ModalFormField>

            <div className="sm:col-span-2 space-y-2">
              <label className="font-semibold text-[var(--ms-text)] block">
                Misiones sugeridas
              </label>
              <div className="flex flex-col gap-2">
                {pMissions.map((m, i) => (
                  <div key={i} className="flex gap-2">
                    <input
                      type="text"
                      value={m.title}
                      onChange={(e) => {
                        const next = [...pMissions];
                        next[i].title = e.target.value;
                        setPMissions(next);
                      }}
                      placeholder="Ej: Completar 3 quizzes de física"
                      className="flex-1 px-3 py-1.5 rounded-xl ms-surface-inset text-[var(--ms-text)]"
                    />
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={m.targetCount}
                      onChange={(e) => {
                        const next = [...pMissions];
                        next[i].targetCount = Number(e.target.value);
                        setPMissions(next);
                      }}
                      className="w-20 px-2 py-1.5 rounded-xl ms-surface-inset text-[var(--ms-text)] tabular-nums"
                    />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setPMissions((prev) => [...prev, { title: '', description: '', targetCount: 3 }])
                  }
                  className="text-[var(--ms-electric)] font-semibold w-fit text-[11px]"
                >
                  + Añadir misión sugerida
                </button>
              </div>
            </div>

            <div className="sm:col-span-2 space-y-2">
              <label className="font-semibold text-[var(--ms-text)] block">
                Recompensas sugeridas
              </label>
              <div className="flex flex-col gap-2">
                {pRewards.map((rw, i) => (
                  <div key={i} className="flex gap-2">
                    <input
                      type="text"
                      value={rw.title}
                      onChange={(e) => {
                        const next = [...pRewards];
                        next[i].title = e.target.value;
                        setPRewards(next);
                      }}
                      placeholder="Ej: Insignia Explorador Estelar"
                      className="flex-1 px-3 py-1.5 rounded-xl ms-surface-inset text-[var(--ms-text)]"
                    />
                    <select
                      value={rw.rewardType}
                      onChange={(e) => {
                        const next = [...pRewards];
                        next[i].rewardType = e.target.value;
                        setPRewards(next);
                      }}
                      className="px-2 py-1.5 rounded-xl ms-surface-inset text-[var(--ms-text)]"
                    >
                      <option value="BADGE">Insignia</option>
                      <option value="FRAME">Marco</option>
                      <option value="TITLE">Título</option>
                      <option value="CARD_BG">Fondo</option>
                    </select>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setPRewards((prev) => [
                      ...prev,
                      { title: '', rewardType: 'FRAME', tierLevel: prev.length + 1 },
                    ])
                  }
                  className="text-[var(--ms-electric)] font-semibold w-fit text-[11px]"
                >
                  + Añadir recompensa sugerida
                </button>
              </div>
            </div>
          </div>
        )}

        {wizard.step === 2 && (
          <div className="space-y-3 text-xs">
            <ModalFormField label="Imagen de referencia o enlace (opcional)">
              <div className="flex gap-2 items-center">
                <input
                  type="text"
                  value={pRefImage}
                  onChange={(e) => setPRefImage(e.target.value)}
                  placeholder="https://... o sube una imagen"
                  className="flex-1 px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]"
                />
                <label className="px-3 py-2 rounded-xl ms-surface cursor-pointer flex items-center gap-1.5 font-semibold text-[var(--ms-text)]">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingRef ? 'Subiendo...' : 'Subir'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadProposalImage}
                    className="hidden"
                  />
                </label>
              </div>
            </ModalFormField>

            <ModalFormField label="¿Por qué sería divertida y motivadora?">
              <textarea
                rows={3}
                value={pRationale}
                onChange={(e) => setPRationale(e.target.value)}
                placeholder="Explica qué engancharía a otros estudiantes..."
                className="w-full px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]"
              />
            </ModalFormField>

            <div className="rounded-2xl ms-surface-inset p-3.5 text-xs space-y-1">
              <p className="font-semibold text-[var(--ms-text)]">
                Resumen: {pTitle || 'Sin título'} {pTheme ? `· ${pTheme}` : ''}
              </p>
              <p className="text-[var(--ms-text-muted)]">
                {pMissions.filter((m) => m.title.trim()).length} misiones · {pRewards.filter((r) => r.title.trim()).length} recompensas sugeridas
              </p>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-3 border-t ms-hairline">
          <button
            type="button"
            onClick={wizard.isFirst ? onClose : wizard.prev}
            className="px-4 py-2 rounded-xl ms-surface text-xs font-semibold text-[var(--ms-text)]"
          >
            {wizard.isFirst ? 'Cancelar' : 'Anterior'}
          </button>

          {!wizard.isLast ? (
            <button
              type="button"
              disabled={wizard.step === 0 && !pTitle.trim()}
              onClick={wizard.next}
              className="px-5 py-2.5 rounded-xl liquid-btn-primary disabled:opacity-50 text-white font-bold text-xs"
            >
              Continuar
            </button>
          ) : (
            <button
              type="submit"
              disabled={submittingProposal || !pTitle.trim()}
              className="px-5 py-2.5 rounded-xl liquid-btn-primary disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              {submittingProposal ? 'Enviando...' : 'Enviar Propuesta'}
            </button>
          )}
        </div>
      </form>
    </GlobalModal>
  );
}
