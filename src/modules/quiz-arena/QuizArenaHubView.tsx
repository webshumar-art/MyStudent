import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Flame,
  Gamepad2,
  Globe,
  Hash,
  HelpCircle,
  History,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import type { QuizArenaMode, QuizArenaRoomSnapshot } from '../../types/quizArena.ts';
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
  hostName: string;
  playersCount: number;
  maxPlayers: number;
  createdAt: string;
}

interface OverviewData {
  stats: {
    totalMatches: number;
    totalWins: number;
    winRate: number;
    bestStreak: number;
    totalScore: number;
    favoriteMode: string;
  };
  recentMatches: Array<{
    id: string;
    mode: QuizArenaMode;
    quizTitle: string;
    placement: number;
    score: number;
    createdAt: string;
  }>;
  leaderboard: Array<{
    userId: string;
    displayName: string;
    avatarColor: string;
    totalScore: number;
    totalWins: number;
    matchesPlayed: number;
    rank: number;
  }>;
}

export const QuizArenaHubView: React.FC = () => {
  const { user } = useAuth();
  const { addToast } = useToast();

  // Navigation inside Quiz Arena
  const [activeTab, setActiveTab] = useState<'ARCADE' | 'LIBRARY' | 'LEADERBOARD' | 'STATS'>('ARCADE');

  // Active room state
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  // Data states
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [publicRooms, setPublicRooms] = useState<PublicRoomItem[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  // Join by code modal
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [inputCode, setInputCode] = useState('');
  const [joining, setJoining] = useState(false);

  // Quick match / Create room loading
  const [actionLoading, setActionLoading] = useState(false);

  // Check URL params for join code
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    const joinCode = urlParams.get('join');
    if (joinCode) {
      setInputCode(joinCode.toUpperCase().trim());
      setJoinModalOpen(true);
    }
  }, []);

  // Fetch overview data (stats + leaderboard)
  const fetchOverview = useCallback(async () => {
    try {
      const res = await apiFetch<{ success: boolean; data: OverviewData }>('/api/quiz-arena/overview');
      if (res && res.success && res.data) {
        setOverview(res.data);
      }
    } catch {
      // ignore
    }
  }, []);

  // Fetch public rooms
  const fetchPublicRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const res = await apiFetch<{ success: boolean; data: PublicRoomItem[] }>('/api/quiz-arena/rooms');
      if (res && res.success && Array.isArray(res.data)) {
        setPublicRooms(res.data);
      }
    } catch {
      // ignore
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
    fetchPublicRooms();
  }, [fetchOverview, fetchPublicRooms]);

  // Join Room by Code
  const handleJoinByCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = inputCode.trim().toUpperCase();
    if (!clean) return;

    setJoining(true);
    try {
      const res = await apiFetch<{ success: boolean; data: { roomId: string; code: string } }>(
        '/api/quiz-arena/rooms/join-by-code',
        {
          method: 'POST',
          body: JSON.stringify({ code: clean }),
        }
      );

      if (res && res.success && res.data.roomId) {
        setJoinModalOpen(false);
        setInputCode('');
        setActiveRoomId(res.data.roomId);
        setIsPlaying(false);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Código de sala no válido o sala llena';
      addToast(msg, 'error');
    } finally {
      setJoining(false);
    }
  };

  // Quick Play Matchmaking
  const handleQuickPlay = async () => {
    setActionLoading(true);
    try {
      // Look for an existing open public room first
      if (publicRooms.length > 0) {
        const target = publicRooms[0];
        const res = await apiFetch<{ success: boolean; data: { roomId: string } }>(
          `/api/quiz-arena/rooms/${target.id}/join`,
          { method: 'POST' }
        );
        if (res && res.success) {
          setActiveRoomId(target.id);
          setIsPlaying(false);
          return;
        }
      }

      // Otherwise create a fresh Quick Match room with official quiz
      const res = await apiFetch<{ success: boolean; data: { roomId: string } }>(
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

      if (res && res.success && res.data.roomId) {
        setActiveRoomId(res.data.roomId);
        setIsPlaying(false);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo iniciar la partida rápida';
      addToast(msg, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Create room with specific quiz and mode
  const handleCreateRoomWithQuiz = async (quizId: string, mode: QuizArenaMode) => {
    setActionLoading(true);
    try {
      const res = await apiFetch<{ success: boolean; data: { roomId: string } }>(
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

      if (res && res.success && res.data.roomId) {
        setActiveRoomId(res.data.roomId);
        setIsPlaying(false);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al crear la sala';
      addToast(msg, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // If in active room & playing
  if (activeRoomId && isPlaying) {
    return (
      <QuizArenaPlayView
        roomId={activeRoomId}
        onExit={() => {
          setActiveRoomId(null);
          setIsPlaying(false);
          fetchOverview();
        }}
        onReturnToLobby={() => {
          setIsPlaying(false);
        }}
      />
    );
  }

  // If in active room lobby
  if (activeRoomId && !isPlaying) {
    return (
      <QuizArenaLobbyView
        roomId={activeRoomId}
        onGameStarted={() => setIsPlaying(true)}
        onLeaveRoom={() => {
          setActiveRoomId(null);
          fetchPublicRooms();
          fetchOverview();
        }}
      />
    );
  }

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-8 px-4 py-6 sm:px-6">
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
            Compite con hasta 12 compañeros en 5 modos multijugador: Clásico, Carrera 2D, Batalla por Equipos y Supervivencia. Sin esperas, en tiempo real.
          </p>
        </div>

        {/* 4 Action Cards */}
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          {/* 1: Quick Play */}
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

          {/* 2: Join by Code */}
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

          {/* 3: Explore Quizzes */}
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
              <div className="text-xs text-slate-300 mt-0.5">Oficiales y de la comunidad</div>
            </div>
          </button>

          {/* 4: Leaderboard */}
          <button
            type="button"
            onClick={() => setActiveTab('LEADERBOARD')}
            className="p-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-md text-white transition-all text-left flex flex-col justify-between gap-3 group"
          >
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center">
              <Trophy className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="font-bold text-base flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                Clasificación
                <ChevronRight className="w-4 h-4" />
              </div>
              <div className="text-xs text-slate-300 mt-0.5">Top campeones de la arena</div>
            </div>
          </button>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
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

      {/* Tab: ARCADE HUB (Salas públicas + Estadísticas) */}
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
                  onClick={handleQuickPlay}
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
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-mono font-bold uppercase">
                          {room.mode.replace('QUIZ_', '').replace('_', ' ')}
                        </span>
                        <span className="text-[11px] font-mono font-semibold text-slate-500 flex items-center gap-1">
                          <Users className="w-3.5 h-3.5" />
                          {room.playersCount} / {room.maxPlayers}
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
                        onClick={async () => {
                          try {
                            const res = await apiFetch<{ success: boolean; data: { roomId: string } }>(
                              `/api/quiz-arena/rooms/${room.id}/join`,
                              { method: 'POST' }
                            );
                            if (res && res.success) {
                              setActiveRoomId(room.id);
                              setIsPlaying(false);
                            }
                          } catch (err: unknown) {
                            const msg = err instanceof Error ? err.message : 'No se pudo unir';
                            addToast(msg, 'error');
                          }
                        }}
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
            {/* Stats Card */}
            <div className="rounded-3xl p-5 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col gap-4">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Flame className="w-4 h-4 text-amber-500" />
                Tus Estadísticas en la Arena
              </h3>

              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 font-medium">Partidas</div>
                  <div className="text-xl font-bold font-mono text-slate-900 dark:text-white">
                    {overview?.stats.totalMatches ?? 0}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 font-medium">Victorias</div>
                  <div className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                    {overview?.stats.totalWins ?? 0}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 font-medium">Tasa de Victoria</div>
                  <div className="text-xl font-bold font-mono text-indigo-600 dark:text-indigo-400">
                    {overview?.stats.winRate ? `${overview.stats.winRate}%` : '0%'}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 font-medium">Mejor Racha</div>
                  <div className="text-xl font-bold font-mono text-amber-500">
                    {overview?.stats.bestStreak ?? 0} 🔥
                  </div>
                </div>
              </div>
            </div>

            {/* Recent Match History */}
            <div className="rounded-3xl p-5 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col gap-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-600" />
                Historial Reciente
              </h3>

              {!overview?.recentMatches || overview.recentMatches.length === 0 ? (
                <div className="text-xs text-slate-400 text-center py-4">
                  Aún no has jugado partidas. ¡Comienza una hoy!
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {overview.recentMatches.slice(0, 4).map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 text-xs"
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                          {m.quizTitle}
                        </span>
                        <span className="text-[10px] text-slate-400 uppercase font-mono">
                          {m.mode.replace('QUIZ_', '')}
                        </span>
                      </div>
                      <div className="text-right font-mono">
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

                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center font-bold text-white text-xs"
                      style={{ backgroundColor: item.avatarColor || '#6366f1' }}
                    >
                      {item.displayName.slice(0, 2).toUpperCase()}
                    </div>

                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {item.displayName}
                    </span>
                  </div>

                  <div className="flex items-center gap-6 font-mono text-xs">
                    <span className="text-slate-500">{item.totalWins} victorias</span>
                    <span className="font-bold text-indigo-600 dark:text-indigo-400">
                      {item.totalScore.toLocaleString()} pts
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-xs text-slate-400 text-center py-8">
                Aún no hay puntuaciones registradas esta semana.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Join By Code Modal */}
      {joinModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleJoinByCode}
            className="w-full max-w-sm rounded-3xl p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col gap-4 text-center"
          >
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
              <Hash className="w-6 h-6" />
            </div>

            <div>
              <h3 className="font-bold text-lg text-slate-900 dark:text-white">
                Unirse a una Sala
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Ingresa el código de 6 letras que te ha compartido tu compañero.
              </p>
            </div>

            <input
              type="text"
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value.toUpperCase())}
              placeholder="CÓDIGO (EJ: AB12CD)"
              maxLength={8}
              autoFocus
              className="w-full text-center tracking-widest font-mono text-xl font-bold py-3 px-4 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 uppercase"
            />

            <div className="flex items-center gap-2 mt-2">
              <button
                type="button"
                onClick={() => setJoinModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!inputCode.trim() || joining}
                className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs shadow-md transition-all"
              >
                {joining ? 'Entrando...' : 'Entrar a Sala'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
