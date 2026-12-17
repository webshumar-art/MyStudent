import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Flame,
  Heart,
  HelpCircle,
  Home,
  LogOut,
  RotateCcw,
  Shield,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { useGlobalActivities } from '../../services/activityPersistence/GlobalActivityManager.tsx';
import type {
  QuizArenaRoomSnapshot,
  QuizPowerupKey,
} from '../../types/quizArena.ts';
import { QuizIntermissionLeaderboard } from './QuizIntermissionLeaderboard.tsx';
import { QuizQuestionRenderer } from './QuizQuestionRenderer.tsx';
import { QuizRaceTrackCanvas } from './QuizRaceTrackCanvas.tsx';
import { VictoryPodiumCanvas } from './VictoryPodiumCanvas.tsx';

class SoundFX {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private init() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  playCorrect() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.setValueAtTime(880, now + 0.1);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  playWrong() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.setValueAtTime(164.81, now + 0.12);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  playCountdown() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(440, now);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playFanfare() {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const now = this.ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.connect(gain);
      gain.connect(this.ctx!.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.15, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.4);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.4);
    });
  }
}

const sfx = new SoundFX();

interface QuizArenaPlayViewProps {
  roomId: string;
  onExit: () => void;
  onReturnToLobby: () => void;
}

export const QuizArenaPlayView: React.FC<QuizArenaPlayViewProps> = ({
  roomId,
  onExit,
  onReturnToLobby,
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { registerQuizArenaRoom, leaveQuizArenaRoom } = useGlobalActivities();

  const [snapshot, setSnapshot] = useState<QuizArenaRoomSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [hintClue, setHintClue] = useState<string | null>(null);
  const [eliminatedOptionIds, setEliminatedOptionIds] = useState<string[]>([]);
  const [localSubmittedAnswer, setLocalSubmittedAnswer] = useState<Record<string, unknown> | null>(null);
  const [secondChanceArmed, setSecondChanceArmed] = useState(false);
  const [secondChanceRetrying, setSecondChanceRetrying] = useState(false);

  const [timeRemainingSec, setTimeRemainingSec] = useState(15);

  const prevPhaseRef = useRef<string>('');
  const prevRoundRef = useRef<number>(-1);
  const clockSkewRef = useRef<number>(0);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    sfx.enabled = next;
  };

  const applySnapshot = useCallback(
    (nextSnap: QuizArenaRoomSnapshot) => {
      setSnapshot(nextSnap);
      if (nextSnap.match?.serverNow) {
        clockSkewRef.current = Date.parse(nextSnap.match.serverNow) - Date.now();
      }
      if (nextSnap.room.status === 'ACTIVE' || nextSnap.room.status === 'LOBBY') {
        registerQuizArenaRoom(roomId, {
          title: nextSnap.room.title,
          subtitle: `${nextSnap.room.quizTitle}${nextSnap.match ? ` · Ronda ${nextSnap.match.roundIndex + 1}/${nextSnap.match.totalRounds}` : ''}`,
          code: nextSnap.room.code,
          status: nextSnap.room.status,
        });
      }
    },
    [roomId, registerQuizArenaRoom]
  );

  const fetchRoomState = useCallback(async () => {
    try {
      const res = await apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
        `/api/quiz-arena/rooms/${roomId}/snapshot`
      );
      if (res?.snapshot) {
        applySnapshot(res.snapshot);
        if (res.snapshot.room.status === 'LOBBY' && !res.snapshot.match) {
          onReturnToLobby();
        }
      }
    } catch {
      // Ignore transient poll error
    } finally {
      setLoading(false);
    }
  }, [roomId, applySnapshot, onReturnToLobby]);

  useEffect(() => {
    let active = true;
    void apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
      `/api/quiz-arena/rooms/${roomId}/reconnect`,
      { method: 'POST' }
    )
      .then((res) => {
        if (active && res?.snapshot) {
          applySnapshot(res.snapshot);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) void fetchRoomState();
      });

    const interval = setInterval(fetchRoomState, 1200);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [roomId, fetchRoomState, applySnapshot]);

  // Real-time WebSocket connection to room channel
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    let ws: WebSocket | null = null;
    let keepAlive: ReturnType<typeof setInterval> | null = null;

    const connect = async () => {
      const token = await getAuthToken();
      if (!token || cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
      try {
        ws = new WebSocket(wsUrl);
        ws.onopen = () => {
          ws?.send(
            JSON.stringify({
              type: 'room:join',
              payload: { roomId: `quiz-arena:${roomId}` },
            })
          );
          keepAlive = setInterval(() => {
            if (ws?.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 25000);
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'quiz_arena:updated') {
              void fetchRoomState();
            } else if (msg.type === 'room:kicked') {
              showToast('Has sido expulsado de la sala.', 'error');
              void leaveQuizArenaRoom(roomId);
              onExit();
            }
          } catch {
            // ignore
          }
        };
      } catch {
        // fallback to polling
      }
    };

    void connect();

    return () => {
      cancelled = true;
      if (keepAlive) clearInterval(keepAlive);
      if (ws) ws.close();
    };
  }, [roomId, fetchRoomState, leaveQuizArenaRoom, onExit, showToast]);

  // Synchronize timer and sound triggers on phase changes
  useEffect(() => {
    if (!snapshot?.match) return;
    const match = snapshot.match;
    const currentPhase = match.phase;
    const currentRound = match.roundIndex;

    if (currentRound !== prevRoundRef.current) {
      prevRoundRef.current = currentRound;
      setHintClue(null);
      setEliminatedOptionIds([]);
      setLocalSubmittedAnswer(null);
      setSecondChanceRetrying(false);
    }

    if (currentPhase !== prevPhaseRef.current) {
      if (currentPhase === 'COUNTDOWN') {
        sfx.playCountdown();
      } else if (currentPhase === 'PODIUM') {
        sfx.playFanfare();
      } else if (currentPhase === 'ANSWER_REVEAL') {
        if (snapshot.myAnswer?.isCorrect === true) {
          sfx.playCorrect();
        } else if (snapshot.myAnswer?.isCorrect === false) {
          sfx.playWrong();
        }
      }
      prevPhaseRef.current = currentPhase;
    }

    const endsAt = new Date(match.phaseEndsAt).getTime();
    const updateTime = () => {
      const serverNowApprox = Date.now() + clockSkewRef.current;
      const diffMs = Math.max(0, endsAt - serverNowApprox);
      setTimeRemainingSec(diffMs / 1000);
    };

    updateTime();
    const timer = setInterval(updateTime, 150);
    return () => clearInterval(timer);
  }, [snapshot]);

  const myPlayer = useMemo(() => {
    if (!snapshot?.players || !user?.id) return null;
    return snapshot.players.find((p) => p.userId === user.id) || null;
  }, [snapshot, user]);

  useEffect(() => {
    if (myPlayer?.powerupsUsed) {
      setSecondChanceArmed(Boolean(myPlayer.powerupsUsed.SECOND_CHANCE_ARMED));
    }
  }, [myPlayer?.powerupsUsed]);

  // Submit Answer (never reveals correctness prematurely during ANSWERING)
  const handleSelectAnswer = async (answer: Record<string, unknown>) => {
    if (!snapshot?.match?.currentQuestion || !myPlayer) return;
    if (snapshot.match.phase !== 'ANSWERING') return;
    const prevSelection = localSubmittedAnswer;
    setLocalSubmittedAnswer(answer);

    try {
      const res = await apiFetch<{
        accepted?: boolean;
        retryAllowed?: boolean;
        answerUpdated?: boolean;
        message?: string;
        snapshot?: QuizArenaRoomSnapshot;
      }>(`/api/quiz-arena/rooms/${roomId}/answer`, {
        method: 'POST',
        body: JSON.stringify({
          roundIndex: snapshot.match.roundIndex,
          answer,
          useSecondChance: secondChanceArmed,
        }),
      });

      if (res?.answerUpdated) {
        showToast('Respuesta actualizada antes del fin del tiempo.', 'info');
      }
      setSecondChanceRetrying(false);
      if (res?.snapshot) {
        applySnapshot(res.snapshot);
      } else {
        void fetchRoomState();
      }
    } catch (err: unknown) {
      setLocalSubmittedAnswer(prevSelection);
      const msg = err instanceof Error ? err.message : 'Error al enviar respuesta';
      showToast(msg, 'error');
    }
  };

  // Use Power-up
  const handleUsePowerup = async (powerupKey: QuizPowerupKey) => {
    try {
      const res = await apiFetch<{
        powerupKey: QuizPowerupKey;
        effect?: {
          clueText?: string;
          eliminatedOptionIds?: string[];
          shieldActive?: boolean;
          doubleXpActive?: boolean;
          secondChanceArmed?: boolean;
        };
      }>(`/api/quiz-arena/rooms/${roomId}/powerup`, {
        method: 'POST',
        body: JSON.stringify({ powerupKey }),
      });

      if (res?.effect?.clueText) setHintClue(res.effect.clueText);
      if (res?.effect?.eliminatedOptionIds) setEliminatedOptionIds(res.effect.eliminatedOptionIds);
      if (res?.effect?.secondChanceArmed) {
        setSecondChanceArmed(true);
        showToast('Segunda Oportunidad activada para tu próxima respuesta.', 'success');
      } else if (powerupKey === 'SHIELD') {
        showToast('Escudo de racha activado.', 'success');
      } else if (powerupKey === 'DOUBLE_XP') {
        showToast('Doble XP activado para el podio final.', 'success');
      }
      void fetchRoomState();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo activar el potenciador';
      showToast(msg, 'error');
    }
  };

  const handleReturnToLobby = async () => {
    try {
      await apiFetch(`/api/quiz-arena/rooms/${roomId}/return-lobby`, {
        method: 'POST',
      });
      onReturnToLobby();
    } catch {
      onReturnToLobby();
    }
  };

  const handleExitMatch = async () => {
    await leaveQuizArenaRoom(roomId);
    onExit();
  };

  if (loading && !snapshot) {
    return (
      <div className="min-h-[500px] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-medium text-slate-500">Conectando a Quiz Arena...</p>
        </div>
      </div>
    );
  }

  if (!snapshot || !snapshot.match) {
    return (
      <div className="min-h-[400px] flex flex-col items-center justify-center text-center p-6">
        <AlertCircle className="w-12 h-12 text-amber-500 mb-3" />
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">Partida no disponible</h3>
        <p className="text-sm text-slate-500 max-w-sm mt-1">
          La partida ha finalizado o la sala ya no se encuentra activa.
        </p>
        <button
          type="button"
          onClick={handleExitMatch}
          className="mt-6 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm transition-all"
        >
          Volver al Hub
        </button>
      </div>
    );
  }

  const match = snapshot.match;
  const isPodium = match.phase === 'PODIUM' || match.phase === 'ENDED';
  const isCountdown = match.phase === 'COUNTDOWN';
  const isLeaderboardPhase = match.phase === 'LEADERBOARD';
  const isNextQuestionPhase = match.phase === 'NEXT_QUESTION';
  const effectiveMode = match.effectiveMode || match.mode;
  const isSurvival = match.mode === 'SURVIVAL_QUIZ' || effectiveMode === 'SURVIVAL_QUIZ';
  const isTeam = match.mode === 'TEAM_BATTLE' || snapshot.room.teamMode;
  const isRace = effectiveMode === 'QUIZ_RACE';
  const isEliminated = myPlayer?.status === 'ELIMINATED';

  const usedMap = myPlayer?.powerupsUsed || {};
  const myPodiumEntry = match.podium?.find((p) => p.userId === user?.id) || null;
  const sortedPlayers = [...snapshot.players].sort((a, b) => b.score - a.score);
  const podiumEntries =
    match.podium && match.podium.length > 0
      ? match.podium
      : sortedPlayers.map((p, idx) => ({
          userId: p.userId,
          displayName: p.displayName,
          accountDisplayName: p.accountDisplayName,
          isCustomNickname: p.isCustomNickname,
          avatarId: p.avatarId,
          avatarColor: p.avatarColor,
          avatarUrl: p.avatarUrl,
          teamKey: p.teamKey,
          score: p.score,
          correctCount: p.correctCount,
          maxStreak: p.maxStreak,
          placement: idx + 1,
          xpAwarded: Math.round(p.score * 0.15) + 50,
          coinsAwarded: idx === 0 ? 30 : idx === 1 ? 20 : 10,
          seasonPointsAwarded: idx === 0 ? 100 : idx === 1 ? 60 : 30,
        }));

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col gap-5 px-3 py-4 sm:px-6 select-none">
      {/* Top Match Bar / HUD */}
      <div className="rounded-2xl bg-white/75 dark:bg-slate-900/75 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="px-3 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-bold text-xs uppercase tracking-wider">
            {effectiveMode.replace('QUIZ_', '').replace('_', ' ')}
          </span>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Ronda {match.roundIndex + 1} / {match.totalRounds}
          </span>
          {myPlayer && myPlayer.isCustomNickname && (
            <span className="text-xs text-indigo-600 dark:text-indigo-300 font-semibold">
              Jugando como: {myPlayer.displayName}
            </span>
          )}
          {secondChanceArmed && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
              <Sparkles className="w-3 h-3" />
              2ª Oportunidad lista
            </span>
          )}
        </div>

        <div className="flex items-center gap-5">
          {isSurvival && myPlayer && (
            <div className="flex items-center gap-1.5 bg-rose-50 dark:bg-rose-950/40 px-3 py-1 rounded-xl border border-rose-200 dark:border-rose-900">
              {[1, 2, 3].map((heart) => (
                <Heart
                  key={heart}
                  className={`w-4 h-4 transition-transform duration-200 ${
                    heart <= (myPlayer.lives ?? 3)
                      ? 'text-rose-500 fill-rose-500 scale-100'
                      : 'text-slate-300 dark:text-slate-600 scale-90'
                  }`}
                />
              ))}
              <span className="text-xs font-bold text-rose-700 dark:text-rose-300 font-mono ml-1 tabular-nums">
                {myPlayer.lives}
              </span>
            </div>
          )}

          {isTeam && (
            <div className="flex items-center gap-3 text-xs font-bold font-mono tabular-nums">
              <span className="text-blue-600 dark:text-blue-400">
                Azul: {match.teamsScore?.TEAM_A || 0}
              </span>
              <span className="text-slate-400">vs</span>
              <span className="text-amber-600 dark:text-amber-400">
                Naranja: {match.teamsScore?.TEAM_B || 0}
              </span>
            </div>
          )}

          {myPlayer && (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1 font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                <Trophy className="w-4 h-4 text-amber-500" />
                <span>{myPlayer.score.toLocaleString('es-ES')}</span>
              </div>

              {myPlayer.streak > 1 && (
                <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-xs font-mono font-bold">
                  <Flame className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                  <span>x{myPlayer.streak}</span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleSound}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
            title={soundEnabled ? 'Silenciar sonidos' : 'Activar sonidos'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={handleExitMatch}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 text-slate-600 dark:text-slate-300 transition-colors"
            title="Abandonar partida y volver al Hub"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 2D Race Track Mode Visualization */}
      {isRace && !isPodium && (
        <div className="w-full">
          <QuizRaceTrackCanvas
            players={snapshot.players}
            currentUserId={user?.id || ''}
            isSpeedRound={match.activeEvent?.key === 'SPEED_ROUND'}
          />
        </div>
      )}

      {/* Main Stage View */}
      {isPodium ? (
        <div className="flex flex-col gap-6 items-center">
          <div className="w-full">
            <VictoryPodiumCanvas
              podium={podiumEntries}
              currentUserId={user?.id || ''}
              teamMode={isTeam}
            />
          </div>

          {/* Complete Final Standings Table */}
          <div className="w-full max-w-2xl rounded-3xl ms-surface border border-[var(--ms-border)] shadow-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--ms-border)] flex items-center justify-between">
              <h3 className="font-bold text-sm text-[var(--ms-text)] flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" />
                Clasificación final de la partida
              </h3>
              <span className="text-xs font-mono text-[var(--ms-text-muted)] tabular-nums">
                {podiumEntries.length} participantes
              </span>
            </div>
            <div className="divide-y divide-[var(--ms-border)]">
              {podiumEntries.map((entry) => (
                <div
                  key={entry.userId}
                  className={`px-5 py-3 flex items-center justify-between gap-3 ${
                    entry.userId === user?.id ? 'bg-[rgba(var(--ms-accent-rgb),0.09)]' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 font-mono font-black text-sm text-[var(--ms-text-muted)] tabular-nums">
                      #{entry.placement}
                    </span>
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center font-bold text-white text-xs shrink-0 overflow-hidden"
                      style={{ backgroundColor: entry.avatarColor || '#6366f1' }}
                    >
                      {entry.avatarUrl ? (
                        <img src={entry.avatarUrl} alt={entry.displayName} className="w-full h-full object-cover" />
                      ) : (
                        entry.displayName.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[var(--ms-text)] truncate">
                        {entry.displayName}
                      </div>
                      <div className="text-[11px] text-[var(--ms-text-muted)] font-mono tabular-nums">
                        {entry.correctCount} aciertos · racha máx. {entry.maxStreak}
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <div className="text-sm font-black text-[var(--ms-text)] tabular-nums">
                      {entry.score.toLocaleString('es-ES')} pts
                    </div>
                    <div className="text-[10px] text-emerald-600 dark:text-emerald-400 tabular-nums">
                      +{entry.xpAwarded} XP · +{entry.coinsAwarded} monedas
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {myPlayer && (
            <div className="w-full max-w-xl rounded-2xl p-5 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border border-slate-200 dark:border-slate-800 shadow-lg flex flex-col gap-4">
              <h3 className="font-bold text-base text-slate-900 dark:text-white text-center">
                Tus Recompensas de la Partida
              </h3>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800">
                  <div className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">XP Ganada</div>
                  <div className="text-lg font-bold font-mono text-indigo-700 dark:text-indigo-300 tabular-nums">
                    +{myPodiumEntry?.xpAwarded ?? Math.round(myPlayer.score * 0.15) + 50} XP
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800">
                  <div className="text-xs text-amber-600 dark:text-amber-400 font-medium">Monedas</div>
                  <div className="text-lg font-bold font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                    +{myPodiumEntry?.coinsAwarded ?? 15}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                  <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">Temporada</div>
                  <div className="text-lg font-bold font-mono text-emerald-700 dark:text-emerald-300 tabular-nums">
                    +{myPodiumEntry?.seasonPointsAwarded ?? 30} pts
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
                {myPlayer.isHost && (
                  <button
                    type="button"
                    onClick={handleReturnToLobby}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition-all shadow-md flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Volver a la Sala
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExitMatch}
                  className="px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-sm transition-all flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Home className="w-4 h-4" />
                  Ir al Arcade Hub
                </button>
              </div>
            </div>
          )}
        </div>
      ) : isCountdown ? (
        <div className="min-h-[420px] rounded-3xl bg-gradient-to-br from-indigo-900 via-slate-900 to-indigo-950 text-white p-8 flex flex-col items-center justify-center text-center shadow-2xl relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(99,102,241,0.25)_0,transparent_70%)]" />
          <div className="relative z-10 flex flex-col items-center gap-4">
            <span className="px-3.5 py-1 rounded-full bg-white/10 text-indigo-300 text-xs font-mono font-bold tracking-widest uppercase border border-white/15">
              Ronda {match.roundIndex + 1} de {match.totalRounds}
            </span>
            <h2 className="text-4xl sm:text-6xl font-black tracking-tight animate-bounce tabular-nums">
              {timeRemainingSec > 0.5 ? Math.ceil(timeRemainingSec) : '¡YA!'}
            </h2>
            <p className="text-sm sm:text-base text-slate-300 max-w-sm">
              Prepárate para competir. ¡Responde rápido y con precisión para escalar posiciones!
            </p>
          </div>
        </div>
      ) : isLeaderboardPhase && match.intermissionLeaderboard ? (
        <QuizIntermissionLeaderboard
          leaderboard={match.intermissionLeaderboard}
          currentUserId={user?.id || ''}
          timeRemainingSec={timeRemainingSec}
          teamMode={isTeam}
          teamsScore={match.teamsScore}
        />
      ) : isNextQuestionPhase ? (
        <div className="min-h-[340px] rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-8 flex flex-col items-center justify-center text-center shadow-xl gap-3">
          <span className="text-xs font-mono uppercase tracking-widest text-indigo-300">
            Preparando ronda {match.roundIndex + 1} de {match.totalRounds}
          </span>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
            ¡Atentos a la siguiente pregunta!
          </h2>
          {match.activeEvent && (
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-200 text-xs font-bold">
              <Zap className="w-4 h-4 text-amber-300" />
              Evento de ronda: {match.activeEvent.name} ({match.activeEvent.multiplier}x)
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {isEliminated && (
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 text-sm flex items-center gap-3">
              <Heart className="w-5 h-5 text-rose-500 shrink-0" />
              <div>
                <span className="font-bold">Modo Espectador: </span>
                Has perdido todas tus vidas en Supervivencia. Sigue el desenlace de la partida en tiempo real.
              </div>
            </div>
          )}

          {match.currentQuestion && (
            <QuizQuestionRenderer
              question={match.currentQuestion}
              phase={match.phase}
              roundIndex={match.roundIndex}
              totalRounds={match.totalRounds}
              timeRemainingSec={timeRemainingSec}
              timeLimitSec={match.currentQuestion.timeLimitSec}
              isAnswered={Boolean(myPlayer?.hasAnsweredCurrent || localSubmittedAnswer)}
              selectedAnswer={localSubmittedAnswer || snapshot.myAnswer?.answerJson || null}
              answeredInRoundCount={match.answeredInRoundCount}
              activeEligibleCount={match.activeEligibleCount}
              allowAnswerChange={snapshot.room.config?.allowAnswerChange}
              secondChanceArmed={secondChanceArmed}
              questionResults={match.questionResults}
              myResult={snapshot.myAnswer}
              eliminatedOptionIds={eliminatedOptionIds}
              hintClue={hintClue}
              activeEvent={match.activeEvent}
              disabled={isEliminated}
              onSelectAnswer={handleSelectAnswer}
            />
          )}

          {/* Power-ups Bar */}
          {snapshot.room.powerupsEnabled && !isEliminated && match.phase === 'ANSWERING' && (
            <div className="w-full max-w-3xl mx-auto rounded-2xl bg-white/60 dark:bg-slate-900/60 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 p-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider pl-2">
                Potenciadores:
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleUsePowerup('HINT')}
                  disabled={
                    Number(usedMap.HINT || 0) >= 1 ||
                    Boolean(hintClue || eliminatedOptionIds.length > 0)
                  }
                  className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  title="Elimina opciones erróneas o da una pista"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  Pista ({Math.max(0, 1 - Number(usedMap.HINT || 0))})
                </button>

                <button
                  type="button"
                  onClick={() => handleUsePowerup('SECOND_CHANCE')}
                  disabled={Number(usedMap.SECOND_CHANCE || 0) >= 1 || secondChanceArmed}
                  className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  title="Permite cambiar tu respuesta antes de que termine el tiempo"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {secondChanceArmed ? '2ª Oportunidad Armada' : '2ª Oportunidad'}
                </button>

                <button
                  type="button"
                  onClick={() => handleUsePowerup('SHIELD')}
                  disabled={Boolean(myPlayer?.shieldActive) || Number(usedMap.SHIELD || 0) >= 1}
                  className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/50 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  title="Protege tu racha si fallas la respuesta"
                >
                  <Shield className="w-3.5 h-3.5" />
                  {myPlayer?.shieldActive ? 'Escudo Activo' : 'Escudo'}
                </button>

                <button
                  type="button"
                  onClick={() => handleUsePowerup('DOUBLE_XP')}
                  disabled={Boolean(myPlayer?.doubleXpActive) || Number(usedMap.DOUBLE_XP || 0) >= 1}
                  className="px-3 py-1.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 text-xs font-semibold hover:bg-purple-100 dark:hover:bg-purple-900/50 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  title="Duplica tu XP ganada al final de la partida"
                >
                  <Zap className="w-3.5 h-3.5" />
                  {myPlayer?.doubleXpActive ? '2x XP Activo' : 'Doble XP'}
                </button>
              </div>
            </div>
          )}

          {/* Live Leaderboard Ticker */}
          <div className="w-full max-w-3xl mx-auto rounded-2xl bg-white/50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800/60 p-3 flex items-center justify-between gap-4 overflow-x-auto text-xs">
            <span className="text-slate-500 font-semibold font-mono shrink-0">Clasificación:</span>
            <div className="flex items-center gap-3 shrink-0">
              {sortedPlayers.slice(0, 5).map((p, idx) => (
                <div
                  key={p.userId}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-mono ${
                    p.userId === user?.id
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-bold'
                      : 'bg-white/60 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="text-slate-400 font-semibold">#{idx + 1}</span>
                  <span className="truncate max-w-[90px] font-sans">{p.displayName}</span>
                  <span className="text-indigo-600 dark:text-indigo-400 tabular-nums">{p.score}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
