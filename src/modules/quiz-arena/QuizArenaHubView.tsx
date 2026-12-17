import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Gamepad2,
  Globe,
  Hash,
  History,
  ListOrdered,
  Play,
  Plus,
  RefreshCw,
  Shuffle,
  Sliders,
  Sparkles,
  Trophy,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import {
  GlobalModal,
  ModalFormField,
  ModalOptionCard,
  ModalSelect,
  ModalStepIndicator,
} from '../../components/ui/GlobalModalSystem.tsx';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { useGlobalActivities } from '../../services/activityPersistence/GlobalActivityManager.tsx';
import {
  DEFAULT_NICKNAME_RULES,
  validateAndModerateNickname,
} from '../../services/quizArena/QuizCompetitiveEngine.ts';
import type {
  QuizArenaMode,
  QuizArenaRoomSnapshot,
  QuizNicknameRules,
  QuizQuestionOrder,
} from '../../types/quizArena.ts';
import { QuizArenaLobbyView } from './QuizArenaLobbyView.tsx';
import { QuizArenaPlayView } from './QuizArenaPlayView.tsx';
import { QuizLibraryAndEditorView } from './QuizLibraryAndEditorView.tsx';

interface PublicRoomItem {
  id: string;
  code: string;
  title: string;
  quizTitle: string;
  quizSubject: string;
  mode: QuizArenaMode;
  status: 'LOBBY' | 'ACTIVE';
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  createdAt: string;
}

interface FeaturedQuizOption {
  id: string;
  title: string;
  subject: string;
  questionCount: number;
}

interface OverviewData {
  stats: {
    matchesPlayed: number;
    wins: number;
    winRate: number;
    totalScore: number;
    bestStreak: number;
  };
  history: Array<{
    id: string;
    quizId: string;
    quizTitle: string;
    mode: QuizArenaMode;
    score: number;
    correctCount: number;
    placement: number;
    isWinner: boolean;
    xpEarned: number;
    coinsEarned: number;
    seasonPointsEarned: number;
    createdAt: string;
  }>;
  activeRoomId: string | null;
  featuredQuizzes: FeaturedQuizOption[];
  publicRooms: PublicRoomItem[];
  leaderboard: Array<{
    userId: string;
    displayName: string;
    avatarUrl: string | null;
    level: number;
    totalScore: number;
    wins: number;
    matchesPlayed: number;
  }>;
  nicknameRules?: QuizNicknameRules;
}

interface QuizArenaHubViewProps {
  initialRoomId?: string | null;
  initialJoinCode?: string | null;
  onConsumedDeepLink?: () => void;
}

export const QuizArenaHubView: React.FC<QuizArenaHubViewProps> = ({
  initialRoomId = null,
  initialJoinCode = null,
  onConsumedDeepLink,
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const {
    activeQuizArenaRoomId,
    registerQuizArenaRoom,
  } = useGlobalActivities();

  const [activeTab, setActiveTab] = useState<'ARCADE' | 'LIBRARY' | 'LEADERBOARD'>('ARCADE');

  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [publicRooms, setPublicRooms] = useState<PublicRoomItem[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  // Join by code modal
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [inputCode, setInputCode] = useState('');
  const [joinNickname, setJoinNickname] = useState('');
  const [joining, setJoining] = useState(false);

  // Create custom room modal (3-step wizard)
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createStep, setCreateStep] = useState(0);
  const [createTitle, setCreateTitle] = useState('');
  const [createQuizId, setCreateQuizId] = useState<string>('QUICK');
  const [createMode, setCreateMode] = useState<QuizArenaMode>('QUIZ_CLASSIC');
  const [createVisibility, setCreateVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [createMaxPlayers, setCreateMaxPlayers] = useState<number>(8);
  const [createPowerups, setCreatePowerups] = useState(true);
  const [createAutoEvents, setCreateAutoEvents] = useState(true);
  const [createQuestionCountLimit, setCreateQuestionCountLimit] = useState<string>('ALL');
  const [createQuestionDurationSec, setCreateQuestionDurationSec] = useState<string>('DEFAULT');
  const [createLeaderboardDurationSec, setCreateLeaderboardDurationSec] = useState<number>(5);
  const [createQuestionOrder, setCreateQuestionOrder] = useState<QuizQuestionOrder>('ORIGINAL');
  const [createAllowAnswerChange, setCreateAllowAnswerChange] = useState(false);
  const [createAllowCustomNicknames, setCreateAllowCustomNicknames] = useState(false);
  const [createHostNickname, setCreateHostNickname] = useState('');

  const [actionLoading, setActionLoading] = useState(false);

  const enterSnapshotRoom = useCallback(
    (snap: QuizArenaRoomSnapshot) => {
      registerQuizArenaRoom(snap.room.id, {
        title: snap.room.title,
        subtitle: snap.room.quizTitle,
        code: snap.room.code,
        status: snap.room.status,
      });
      setActiveRoomId(snap.room.id);
      setIsPlaying(snap.room.status === 'ACTIVE');
    },
    [registerQuizArenaRoom]
  );

  // Handle deep-linked roomId or joinCode (from GlobalActivityManager or URL ?join=...)
  useEffect(() => {
    if (initialRoomId) {
      let active = true;
      void apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
        `/api/quiz-arena/rooms/${initialRoomId}/snapshot`
      )
        .then((res) => {
          if (active && res?.snapshot && ['LOBBY', 'ACTIVE'].includes(res.snapshot.room.status)) {
            enterSnapshotRoom(res.snapshot);
          }
        })
        .catch(() => {})
        .finally(() => {
          onConsumedDeepLink?.();
        });
      return () => {
        active = false;
      };
    }
    if (initialJoinCode) {
      setInputCode(initialJoinCode.toUpperCase().trim());
      setJoinModalOpen(true);
      onConsumedDeepLink?.();
    }
  }, [initialRoomId, initialJoinCode, onConsumedDeepLink, enterSnapshotRoom]);

  const fetchOverview = useCallback(async () => {
    try {
      const res = await apiFetch<OverviewData>('/api/quiz-arena/overview');
      if (res) {
        setOverview(res);
        if (Array.isArray(res.publicRooms)) {
          setPublicRooms(res.publicRooms);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchPublicRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const res = await apiFetch<{ rooms: PublicRoomItem[] }>('/api/quiz-arena/rooms/public');
      if (res && Array.isArray(res.rooms)) {
        setPublicRooms(res.rooms);
      }
    } catch {
      // ignore
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    void fetchOverview();
    void fetchPublicRooms();
  }, [fetchOverview, fetchPublicRooms]);

  const nicknameRules = overview?.nicknameRules || DEFAULT_NICKNAME_RULES;

  const handleJoinByCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = inputCode.trim().toUpperCase();
    if (!clean) return;

    if (joinNickname.trim()) {
      const nickCheck = validateAndModerateNickname(joinNickname, nicknameRules, [], user?.id);
      if (!nickCheck.valid) {
        showToast(nickCheck.error || 'Apodo no válido', 'error');
        return;
      }
    }

    setJoining(true);
    try {
      const res = await apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
        '/api/quiz-arena/rooms/join',
        {
          method: 'POST',
          body: JSON.stringify({
            code: clean,
            customNickname: joinNickname.trim() || undefined,
          }),
        }
      );

      if (res?.snapshot) {
        setJoinModalOpen(false);
        setInputCode('');
        setJoinNickname('');
        enterSnapshotRoom(res.snapshot);
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Código de sala no válido o sala llena', 'error');
    } finally {
      setJoining(false);
    }
  };

  const handleJoinRoomById = async (roomId: string) => {
    try {
      const res = await apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
        '/api/quiz-arena/rooms/join',
        {
          method: 'POST',
          body: JSON.stringify({ roomId }),
        }
      );
      if (res?.snapshot) {
        enterSnapshotRoom(res.snapshot);
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No se pudo unir a la sala', 'error');
    }
  };

  const handleQuickPlay = async () => {
    setActionLoading(true);
    try {
      const joinable = publicRooms.find(
        (r) => r.status === 'LOBBY' && r.playerCount < r.maxPlayers
      );
      if (joinable) {
        const res = await apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
          '/api/quiz-arena/rooms/join',
          {
            method: 'POST',
            body: JSON.stringify({ roomId: joinable.id }),
          }
        );
        if (res?.snapshot) {
          enterSnapshotRoom(res.snapshot);
          return;
        }
      }

      const res = await apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
        '/api/quiz-arena/rooms',
        {
          method: 'POST',
          body: JSON.stringify({
            title: `Partida Rápida de ${user?.displayName || 'Estudiante'}`,
            mode: 'QUIZ_CLASSIC',
            visibility: 'PUBLIC',
            maxPlayers: 8,
          }),
        }
      );

      if (res?.snapshot) {
        enterSnapshotRoom(res.snapshot);
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No se pudo iniciar la partida rápida', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const createNickValidation = createAllowCustomNicknames
    ? validateAndModerateNickname(createHostNickname, nicknameRules, [], user?.id)
    : { valid: true, cleaned: null };

  const handleCreateCustomRoom = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (createAllowCustomNicknames && !createNickValidation.valid) {
      showToast(createNickValidation.error || 'Apodo de anfitrión no válido', 'error');
      return;
    }

    setActionLoading(true);
    try {
      const res = await apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
        '/api/quiz-arena/rooms',
        {
          method: 'POST',
          body: JSON.stringify({
            quizId: createQuizId === 'QUICK' ? undefined : createQuizId,
            title: createTitle.trim() || undefined,
            mode: createMode,
            visibility: createVisibility,
            maxPlayers: createMaxPlayers,
            powerupsEnabled: createPowerups,
            autoEventsEnabled: createAutoEvents,
            customNickname: createAllowCustomNicknames ? createHostNickname.trim() || undefined : undefined,
            config: {
              questionCountLimit:
                createQuestionCountLimit === 'ALL' ? null : Number(createQuestionCountLimit),
              questionDurationSec:
                createQuestionDurationSec === 'DEFAULT' ? null : Number(createQuestionDurationSec),
              leaderboardDurationSec: createLeaderboardDurationSec,
              allowCustomNicknames: createAllowCustomNicknames,
              allowAnswerChange: createAllowAnswerChange,
              questionOrder: createQuestionOrder,
            },
          }),
        }
      );
      if (res?.snapshot) {
        setCreateModalOpen(false);
        setCreateStep(0);
        setCreateTitle('');
        setCreateHostNickname('');
        enterSnapshotRoom(res.snapshot);
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Error al crear la sala', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateRoomWithQuiz = async (quizId: string, mode: QuizArenaMode) => {
    setActionLoading(true);
    try {
      const res = await apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
        '/api/quiz-arena/rooms',
        {
          method: 'POST',
          body: JSON.stringify({
            quizId,
            mode,
            visibility: 'PUBLIC',
            maxPlayers: 8,
          }),
        }
      );

      if (res?.snapshot) {
        enterSnapshotRoom(res.snapshot);
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Error al crear la sala', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  if (activeRoomId && isPlaying) {
    return (
      <QuizArenaPlayView
        roomId={activeRoomId}
        onExit={() => {
          setActiveRoomId(null);
          setIsPlaying(false);
          void fetchOverview();
          void fetchPublicRooms();
        }}
        onReturnToLobby={() => {
          setIsPlaying(false);
        }}
      />
    );
  }

  if (activeRoomId && !isPlaying) {
    return (
      <QuizArenaLobbyView
        roomId={activeRoomId}
        onGameStarted={() => setIsPlaying(true)}
        onLeaveRoom={() => {
          setActiveRoomId(null);
          void fetchPublicRooms();
          void fetchOverview();
        }}
      />
    );
  }

  const recoverableRoomId = activeQuizArenaRoomId || overview?.activeRoomId || null;

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-8 px-4 py-6 sm:px-6">
      {/* Reconnect Banner for active room */}
      {recoverableRoomId && (
        <div className="rounded-2xl p-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Play className="w-5 h-5 fill-white shrink-0" />
            <div>
              <div className="font-bold text-sm">Tienes una sala de Quiz Arena activa</div>
              <div className="text-xs text-emerald-100">
                Puedes retomar tu partida o lobby exactamente donde lo dejaste.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleJoinRoomById(recoverableRoomId)}
            className="px-4 py-2 rounded-xl bg-white text-emerald-700 font-bold text-xs shadow-sm hover:bg-emerald-50 flex items-center gap-1.5"
          >
            Reincorporarse
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Hero Arcade Banner */}
      <div className="rounded-3xl p-6 sm:p-10 bg-gradient-to-br from-indigo-950 via-slate-900 to-violet-950 text-white shadow-2xl relative overflow-hidden border border-indigo-900/50 flex flex-col gap-6">
        <div className="absolute -right-16 -top-16 w-80 h-80 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />
        <div className="absolute -left-16 -bottom-16 w-80 h-80 rounded-full bg-violet-500/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col gap-3 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-xs font-mono font-bold tracking-wider uppercase w-fit">
            <Gamepad2 className="w-3.5 h-3.5" />
            Quiz Arena Arcade 2.0
          </div>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight">
            Duelos de conocimiento en directo.
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Compite con hasta 12 compañeros en 5 modos multijugador: Clásico, Carrera 2D, Batalla por Equipos, Supervivencia y Random Show. Sin esperas, en tiempo real.
          </p>
        </div>

        {/* 4 Action Cards */}
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <button
            type="button"
            onClick={handleQuickPlay}
            disabled={actionLoading}
            className="p-4 rounded-2xl bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 text-white shadow-lg shadow-indigo-600/30 transition-all text-left flex flex-col justify-between gap-3 group"
          >
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
              <Zap className="w-5 h-5 text-white fill-white" />
            </div>
            <div>
              <div className="font-black text-base flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                Partida Rápida
                <ChevronRight className="w-4 h-4" />
              </div>
              <div className="text-xs text-indigo-200 mt-0.5">Emparejamiento en 1 clic</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md text-white transition-all text-left flex flex-col justify-between gap-3 group"
          >
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center">
              <Plus className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <div className="font-bold text-base flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                Crear Sala
                <ChevronRight className="w-4 h-4" />
              </div>
              <div className="text-xs text-slate-300 mt-0.5">Elige modo, quiz y reglas</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setJoinModalOpen(true)}
            className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md text-white transition-all text-left flex flex-col justify-between gap-3 group"
          >
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center">
              <Hash className="w-5 h-5 text-indigo-300" />
            </div>
            <div>
              <div className="font-bold text-base flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                Unirse con Código
                <ChevronRight className="w-4 h-4" />
              </div>
              <div className="text-xs text-slate-300 mt-0.5">Entra a la sala de un amigo</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('LIBRARY')}
            className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md text-white transition-all text-left flex flex-col justify-between gap-3 group"
          >
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center">
              <BookOpen className="w-5 h-5 text-teal-300" />
            </div>
            <div>
              <div className="font-bold text-base flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                Biblioteca de Quizzes
                <ChevronRight className="w-4 h-4" />
              </div>
              <div className="text-xs text-slate-300 mt-0.5">Oficiales y comunidad</div>
            </div>
          </button>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('ARCADE')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
            activeTab === 'ARCADE'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Salas en Vivo & Hub
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('LIBRARY')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
            activeTab === 'LIBRARY'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Biblioteca y Editor
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('LEADERBOARD')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
            activeTab === 'LEADERBOARD'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Ranking Global
        </button>
      </div>

      {/* Tab: ARCADE HUB */}
      {activeTab === 'ARCADE' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: Public Rooms Explorer */}
          <div className="lg:col-span-2 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Globe className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <h2 className="font-bold text-slate-900 dark:text-white text-base">
                  Salas Públicas Abiertas
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
                  {publicRooms.length}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nueva Sala
                </button>
                <button
                  type="button"
                  onClick={fetchPublicRooms}
                  disabled={loadingRooms}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  title="Actualizar salas"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingRooms ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {publicRooms.length === 0 ? (
              <div className="rounded-3xl p-8 bg-white/60 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 flex flex-col items-center justify-center text-center gap-3">
                <Users className="w-10 h-10 text-slate-400" />
                <div>
                  <p className="font-bold text-slate-800 dark:text-slate-200 text-sm">
                    No hay salas públicas abiertas en este momento
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    ¡Sé el primero! Crea una sala para jugar con tus amigos.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(true)}
                  className="mt-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md transition-all flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  Crear Nueva Sala
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {publicRooms.map((room) => (
                  <div
                    key={room.id}
                    className="p-4 rounded-2xl bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-3 hover:border-indigo-400 transition-all group"
                  >
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-mono font-bold uppercase">
                            {room.mode.replace('QUIZ_', '').replace('_', ' ')}
                          </span>
                          {room.status === 'ACTIVE' && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                              En curso
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-mono font-semibold text-slate-500 flex items-center gap-1">
                          <Users className="w-3.5 h-3.5" />
                          {room.playerCount} / {room.maxPlayers}
                        </span>
                      </div>

                      <h3 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1 group-hover:text-indigo-600 transition-colors">
                        {room.title}
                      </h3>
                      <p className="text-xs text-slate-500 line-clamp-1">
                        Quiz: {room.quizTitle}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <span className="text-slate-400">Por {room.hostName}</span>
                      <button
                        type="button"
                        onClick={() => handleJoinRoomById(room.id)}
                        className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs shadow-sm transition-all"
                      >
                        Unirse
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Col: Personal Stats & Recent Matches */}
          <div className="flex flex-col gap-4">
            <div className="rounded-3xl p-5 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col gap-4">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Flame className="w-4 h-4 text-amber-500" />
                Tus Estadísticas en la Arena
              </h3>

              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 font-medium">Partidas</div>
                  <div className="text-xl font-bold font-mono text-slate-900 dark:text-white">
                    {overview?.stats?.matchesPlayed ?? 0}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 font-medium">Victorias</div>
                  <div className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                    {overview?.stats?.wins ?? 0}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 font-medium">Tasa de Victoria</div>
                  <div className="text-xl font-bold font-mono text-indigo-600 dark:text-indigo-400">
                    {overview?.stats?.winRate ? `${overview.stats.winRate}%` : '0%'}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 font-medium">Mejor Racha</div>
                  <div className="text-xl font-bold font-mono text-amber-500">
                    {overview?.stats?.bestStreak ?? 0}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-3xl p-5 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col gap-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-600" />
                Historial Reciente
              </h3>

              {!overview?.history || overview.history.length === 0 ? (
                <div className="text-xs text-slate-400 text-center py-4">
                  Aún no has jugado partidas. ¡Comienza una hoy!
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {overview.history.slice(0, 5).map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 text-xs"
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                          {m.quizTitle}
                        </span>
                        <span className="text-[10px] text-slate-400 uppercase font-mono">
                          {m.mode.replace('QUIZ_', '')} · +{m.xpEarned} XP
                        </span>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <span
                          className={`font-bold ${
                            m.placement === 1
                              ? 'text-amber-500'
                              : m.placement === 2
                              ? 'text-slate-400'
                              : 'text-indigo-600 dark:text-indigo-400'
                          }`}
                        >
                          #{m.placement}
                        </span>
                        <div className="text-[10px] text-slate-400">{m.score} pts</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab: LIBRARY & CREATOR */}
      {activeTab === 'LIBRARY' && (
        <QuizLibraryAndEditorView onPlayQuiz={handleCreateRoomWithQuiz} />
      )}

      {/* Tab: LEADERBOARD */}
      {activeTab === 'LEADERBOARD' && (
        <div className="rounded-3xl p-6 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-500" />
              Ranking de Campeones de la Arena
            </h2>
            <span className="text-xs text-slate-400">Actualizado en vivo</span>
          </div>

          <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800">
            {overview?.leaderboard && overview.leaderboard.length > 0 ? (
              overview.leaderboard.map((item, idx) => (
                <div
                  key={item.userId}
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

                    <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center font-bold text-white text-xs overflow-hidden">
                      {item.avatarUrl ? (
                        <img
                          src={item.avatarUrl}
                          alt={item.displayName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        item.displayName.slice(0, 2).toUpperCase()
                      )}
                    </div>

                    <div>
                      <div className="font-bold text-slate-800 dark:text-slate-200">
                        {item.displayName}
                      </div>
                      <div className="text-[11px] text-slate-400">Nivel {item.level}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 font-mono text-xs">
                    <span className="text-slate-500">{item.wins} victorias</span>
                    <span className="font-bold text-indigo-600 dark:text-indigo-400">
                      {item.totalScore.toLocaleString()} pts
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-xs text-slate-400 text-center py-8">
                Aún no hay puntuaciones registradas todavía.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Join By Code Modal (Global Portal + Onboarding style) */}
      <GlobalModal
        open={joinModalOpen}
        onClose={() => {
          setJoinModalOpen(false);
          setInputCode('');
          setJoinNickname('');
        }}
        title="Unirse a una Sala"
        subtitle="Ingresa el código compartido por el anfitrión y entra al lobby en directo."
        eyebrow="QUIZ ARENA"
        icon={<Hash className="w-5 h-5" />}
        maxWidthClass="max-w-md"
        isDirty={Boolean(inputCode.trim() || joinNickname.trim())}
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setJoinModalOpen(false)}
              className="px-4 py-2.5 rounded-2xl border border-[var(--ms-border)] text-xs font-semibold text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="qa-join-code-form"
              disabled={!inputCode.trim() || joining}
              className="px-5 py-2.5 rounded-2xl bg-[var(--ms-electric)] hover:opacity-95 disabled:opacity-50 text-white font-bold text-xs shadow-md transition-all whitespace-nowrap shrink-0"
            >
              {joining ? 'Entrando...' : 'Entrar a la Sala'}
            </button>
          </div>
        }
      >
        <form id="qa-join-code-form" onSubmit={handleJoinByCode} className="space-y-4">
          <ModalFormField label="Código de sala" required>
            <input
              type="text"
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value.toUpperCase())}
              placeholder="EJ: QA12AB"
              maxLength={10}
              autoFocus
              className="w-full text-center tracking-widest font-mono text-2xl font-bold py-3.5 px-4 rounded-2xl ms-surface-inset border border-[var(--ms-border)] text-[var(--ms-text)] focus:outline-none focus:ring-2 focus:ring-[var(--ms-electric)] uppercase"
            />
          </ModalFormField>

          <ModalFormField
            label="Apodo temporal de partida (opcional)"
            hint={`Solo se usará si el anfitrión permite apodos (${nicknameRules.minLength}-${nicknameRules.maxLength} car.).`}
          >
            <input
              type="text"
              value={joinNickname}
              onChange={(e) => setJoinNickname(e.target.value)}
              placeholder={user?.displayName || 'Tu apodo para esta partida'}
              maxLength={nicknameRules.maxLength}
              className="w-full px-3.5 py-2.5 rounded-2xl ms-surface-inset border border-[var(--ms-border)] text-sm text-[var(--ms-text)] focus:outline-none focus:ring-2 focus:ring-[var(--ms-electric)]"
            />
          </ModalFormField>
        </form>
      </GlobalModal>

      {/* Create Custom Room 3-Step Onboarding Modal */}
      <GlobalModal
        open={createModalOpen}
        onClose={() => {
          setCreateModalOpen(false);
          setCreateStep(0);
        }}
        title="Crear Sala Competitiva"
        subtitle="Configura el quiz, los tiempos de ronda, la clasificación y los apodos."
        eyebrow="QUIZ ARENA"
        icon={<Gamepad2 className="w-5 h-5" />}
        maxWidthClass="max-w-2xl"
        isDirty={Boolean(createTitle.trim() || createStep > 0 || createHostNickname.trim())}
        footer={
          <div className="flex items-center justify-between gap-3 w-full">
            {createStep > 0 ? (
              <button
                type="button"
                onClick={() => setCreateStep((s) => Math.max(0, s - 1))}
                className="px-4 py-2.5 rounded-2xl border border-[var(--ms-border)] text-xs font-semibold text-[var(--ms-text)] hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
                Anterior
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="px-4 py-2.5 rounded-2xl border border-[var(--ms-border)] text-xs font-semibold text-[var(--ms-text-muted)] whitespace-nowrap shrink-0"
              >
                Cancelar
              </button>
            )}

            {createStep < 2 ? (
              <button
                type="button"
                onClick={() => setCreateStep((s) => Math.min(2, s + 1))}
                className="px-5 py-2.5 rounded-2xl bg-[var(--ms-electric)] hover:opacity-95 text-white font-bold text-xs shadow-md flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                Siguiente
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleCreateCustomRoom()}
                disabled={actionLoading || (createAllowCustomNicknames && !createNickValidation.valid)}
                className="px-5 py-2.5 rounded-2xl bg-[var(--ms-electric)] hover:opacity-95 disabled:opacity-50 text-white font-bold text-xs shadow-md flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-4 h-4" />
                {actionLoading ? 'Abriendo sala...' : 'Abrir Sala Ahora'}
              </button>
            )}
          </div>
        }
      >
        <div className="space-y-5">
          <ModalStepIndicator
            currentStep={createStep}
            maxReachableStep={2}
            onSelectStep={setCreateStep}
            steps={[
              { id: 'quiz-mode', title: 'Quiz y modo' },
              { id: 'timing-rules', title: 'Reglas y tiempos' },
              { id: 'access-nick', title: 'Sala y nombres' },
            ]}
          />

          {createStep === 0 && (
            <div className="space-y-4">
              <ModalFormField label="Nombre de la sala (opcional)">
                <input
                  type="text"
                  value={createTitle}
                  onChange={(e) => setCreateTitle(e.target.value)}
                  placeholder={`Sala de ${user?.displayName || 'Estudio'}`}
                  maxLength={80}
                  className="w-full px-3.5 py-2.5 rounded-2xl ms-surface-inset border border-[var(--ms-border)] text-sm text-[var(--ms-text)]"
                />
              </ModalFormField>

              <ModalSelect
                label="Quiz seleccionado"
                value={createQuizId}
                onChange={setCreateQuizId}
                options={[
                  { value: 'QUICK', label: 'Quiz oficial popular (automático)' },
                  ...(overview?.featuredQuizzes || []).map((q) => ({
                    value: q.id,
                    label: `${q.title} · ${q.subject} (${q.questionCount} preg.)`,
                  })),
                ]}
              />

              <ModalFormField label="Modo de juego">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <ModalOptionCard
                    selected={createMode === 'QUIZ_CLASSIC'}
                    onClick={() => setCreateMode('QUIZ_CLASSIC')}
                    icon={<Trophy className="w-4 h-4" />}
                    title="Clásico"
                    description="Rondas competitivas con velocidad, racha y clasificación tras cada pregunta."
                  />
                  <ModalOptionCard
                    selected={createMode === 'QUIZ_RACE'}
                    onClick={() => setCreateMode('QUIZ_RACE')}
                    icon={<Zap className="w-4 h-4" />}
                    title="Carrera 2D"
                    description="Acierta rápido para impulsar tu avatar hasta la meta."
                  />
                  <ModalOptionCard
                    selected={createMode === 'TEAM_BATTLE'}
                    onClick={() => setCreateMode('TEAM_BATTLE')}
                    icon={<Users className="w-4 h-4" />}
                    title="Batalla por Equipos"
                    description="Azul vs Naranja sumando puntos colectivos y retos por equipo."
                  />
                  <ModalOptionCard
                    selected={createMode === 'SURVIVAL_QUIZ'}
                    onClick={() => setCreateMode('SURVIVAL_QUIZ')}
                    icon={<Flame className="w-4 h-4" />}
                    title="Supervivencia"
                    description="Cada jugador inicia con 3 vidas. Quien falla pierde una vida."
                  />
                  <ModalOptionCard
                    selected={createMode === 'RANDOM_SHOW'}
                    onClick={() => setCreateMode('RANDOM_SHOW')}
                    icon={<Sparkles className="w-4 h-4" />}
                    title="Random Show"
                    description="Eventos dinámicos y variación de ritmo en cada ronda."
                    className="sm:col-span-2"
                  />
                </div>
              </ModalFormField>
            </div>
          )}

          {createStep === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <ModalSelect
                  label="Número de preguntas"
                  value={createQuestionCountLimit}
                  onChange={setCreateQuestionCountLimit}
                  options={[
                    { value: 'ALL', label: 'Todas las del quiz' },
                    { value: '5', label: '5 preguntas (Exprés)' },
                    { value: '10', label: '10 preguntas (Estándar)' },
                    { value: '15', label: '15 preguntas (Larga)' },
                    { value: '20', label: '20 preguntas (Maratón)' },
                  ]}
                />

                <ModalSelect
                  label="Tiempo por pregunta"
                  value={createQuestionDurationSec}
                  onChange={setCreateQuestionDurationSec}
                  options={[
                    { value: 'DEFAULT', label: 'Original del quiz' },
                    { value: '10', label: '10s (Relámpago)' },
                    { value: '15', label: '15s (Ágil)' },
                    { value: '20', label: '20s (Clásico)' },
                    { value: '30', label: '30s (Reflexivo)' },
                    { value: '45', label: '45s (Cálculo)' },
                  ]}
                />

                <ModalSelect
                  label="Duración clasificación"
                  value={String(createLeaderboardDurationSec)}
                  onChange={(v) => setCreateLeaderboardDurationSec(Number(v) || 5)}
                  options={[
                    { value: '3', label: '3 segundos' },
                    { value: '5', label: '5 segundos (Rec.)' },
                    { value: '7', label: '7 segundos' },
                    { value: '10', label: '10 segundos' },
                  ]}
                />
              </div>

              <ModalFormField label="Orden de las preguntas">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <ModalOptionCard
                    selected={createQuestionOrder === 'ORIGINAL'}
                    onClick={() => setCreateQuestionOrder('ORIGINAL')}
                    icon={<ListOrdered className="w-4 h-4" />}
                    title="Orden original"
                    description="Mantiene la secuencia creada en el quiz."
                  />
                  <ModalOptionCard
                    selected={createQuestionOrder === 'SHUFFLED'}
                    onClick={() => setCreateQuestionOrder('SHUFFLED')}
                    icon={<Shuffle className="w-4 h-4" />}
                    title="Orden aleatorio"
                    description="Mezcla las preguntas al iniciar la partida."
                  />
                </div>
              </ModalFormField>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <label className="rounded-2xl p-3 ms-surface-inset border border-[var(--ms-border)] flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createAllowAnswerChange}
                    onChange={(e) => setCreateAllowAnswerChange(e.target.checked)}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-[var(--ms-text)]">Permitir cambiar respuesta</div>
                    <div className="text-[11px] text-[var(--ms-text-muted)]">Antes de que expire el reloj</div>
                  </div>
                </label>

                <label className="rounded-2xl p-3 ms-surface-inset border border-[var(--ms-border)] flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createPowerups}
                    onChange={(e) => setCreatePowerups(e.target.checked)}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-[var(--ms-text)]">Potenciadores activos</div>
                    <div className="text-[11px] text-[var(--ms-text-muted)]">Pista, Escudo, 2x XP, 2ª Op.</div>
                  </div>
                </label>

                <label className="rounded-2xl p-3 ms-surface-inset border border-[var(--ms-border)] flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createAutoEvents}
                    onChange={(e) => setCreateAutoEvents(e.target.checked)}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-[var(--ms-text)]">Eventos de ronda</div>
                    <div className="text-[11px] text-[var(--ms-text-muted)]">Puntos x2, ronda veloz...</div>
                  </div>
                </label>
              </div>
            </div>
          )}

          {createStep === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <ModalFormField label="Visibilidad">
                  <div className="grid grid-cols-2 gap-2">
                    <ModalOptionCard
                      selected={createVisibility === 'PUBLIC'}
                      onClick={() => setCreateVisibility('PUBLIC')}
                      icon={<Globe className="w-4 h-4" />}
                      title="Pública"
                    />
                    <ModalOptionCard
                      selected={createVisibility === 'PRIVATE'}
                      onClick={() => setCreateVisibility('PRIVATE')}
                      icon={<Hash className="w-4 h-4" />}
                      title="Privada"
                    />
                  </div>
                </ModalFormField>

                <ModalFormField label="Máximo de jugadores (2-12)" hint="Capacidad máxima de la sala.">
                  <input
                    type="number"
                    min={2}
                    max={12}
                    value={createMaxPlayers}
                    onChange={(e) =>
                      setCreateMaxPlayers(Math.max(2, Math.min(12, Number(e.target.value) || 2)))
                    }
                    className="w-full px-3.5 py-2.5 rounded-2xl ms-surface-inset border border-[var(--ms-border)] text-sm text-[var(--ms-text)] font-mono tabular-nums"
                  />
                </ModalFormField>
              </div>

              <ModalOptionCard
                selected={createAllowCustomNicknames}
                onClick={() => setCreateAllowCustomNicknames((v) => !v)}
                icon={<UserCheck className="w-4 h-4" />}
                title="Permitir apodos personalizados en la partida"
                description={`Cada participante podrá elegir un nombre temporal (${nicknameRules.minLength}-${nicknameRules.maxLength} car.) con moderación automática, sin modificar su perfil real.`}
              />

              {createAllowCustomNicknames && (
                <ModalFormField
                  label="Tu apodo en esta partida (opcional)"
                  rightMeta={
                    <span className="text-[11px] font-mono text-[var(--ms-text-muted)] tabular-nums">
                      {createHostNickname.trim().length}/{nicknameRules.maxLength}
                    </span>
                  }
                  error={!createNickValidation.valid ? createNickValidation.error : undefined}
                  hint="Si lo dejas vacío se mostrará tu nombre de perfil."
                >
                  <input
                    type="text"
                    value={createHostNickname}
                    onChange={(e) => setCreateHostNickname(e.target.value)}
                    placeholder={user?.displayName || 'Ej: RayoMatemático'}
                    maxLength={nicknameRules.maxLength}
                    className="w-full px-3.5 py-2.5 rounded-2xl ms-surface-inset border border-[var(--ms-border)] text-sm text-[var(--ms-text)]"
                  />
                </ModalFormField>
              )}

              <div className="rounded-2xl p-3.5 ms-surface border border-[var(--ms-border)] flex items-center gap-3 text-xs text-[var(--ms-text-muted)]">
                <Sliders className="w-4 h-4 text-[var(--ms-electric)] shrink-0" />
                <span>
                  El anfitrión podrá ajustar o bloquear estas reglas desde el lobby antes de iniciar la partida.
                </span>
              </div>
            </div>
          )}
        </div>
      </GlobalModal>
    </div>
  );
};
