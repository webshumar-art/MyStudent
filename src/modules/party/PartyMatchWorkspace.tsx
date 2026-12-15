import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  EyeOff,
  Flag,
  Headphones,
  Keyboard,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  RotateCcw,
  Send,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { useVoiceCall } from '../../contexts/VoiceCallContext.tsx';
import { PartyAvatar2D } from './PartyAvatar2D.tsx';
import type { PartyTypingUser, PartyVoicePeer } from './usePartyRealtime.ts';
import { ImpostorGame } from './games/ImpostorGame.tsx';
import { DrawGuessGame } from './games/DrawGuessGame.tsx';
import { ProgressiveGuessGame } from './games/ProgressiveGuessGame.tsx';
import { MostLikelyGame } from './games/MostLikelyGame.tsx';
import { TruthOrLieGame } from './games/TruthOrLieGame.tsx';
import type {
  PartyCatalogGame,
  PartyDrawStroke,
  PartyGameType,
  PartyRoomStateResponse,
} from '../../types/party.ts';

interface PartyMatchWorkspaceProps {
  state: PartyRoomStateResponse;
  games: PartyCatalogGame[];
  wsConnected: boolean;
  onlineUserIds: string[];
  voicePeers: PartyVoicePeer[];
  typingUsers: PartyTypingUser[];
  localStrokes: PartyDrawStroke[];
  setLocalStrokes: React.Dispatch<React.SetStateAction<PartyDrawStroke[]>>;
  sendTyping: (isTyping: boolean) => boolean;
  sendDrawStroke: (roundId: string, stroke: PartyDrawStroke) => boolean;
  sendDrawAction: (roundId: string, action: 'undo' | 'clear') => boolean;
  onCatchUpSync: () => void;
  onRefreshState: (next: PartyRoomStateResponse) => void;
  onLeftRoom: () => void;
  quickSwitchEnabled?: boolean;
  quickSwitchShortcut?: string;
  onTriggerQuickSwitch?: () => void;
  onOpenQuickSwitchSettings?: () => void;
}

export function PartyMatchWorkspace({
  state,
  games,
  wsConnected,
  onlineUserIds,
  voicePeers,
  typingUsers,
  localStrokes,
  setLocalStrokes,
  sendTyping,
  sendDrawStroke,
  sendDrawAction,
  onCatchUpSync,
  onRefreshState,
  onLeftRoom,
  quickSwitchEnabled = true,
  quickSwitchShortcut = 'Alt+Q',
  onTriggerQuickSwitch,
  onOpenQuickSwitchSettings,
}: PartyMatchWorkspaceProps) {
  const { showToast } = useToast();
  const voice = useVoiceCall();
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [submittingNav, setSubmittingNav] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'game' | 'chat'>('game');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [mutedPeersLocal, setMutedPeersLocal] = useState<Record<string, boolean>>({});
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const typingIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expiredSyncTriggeredForRef = useRef<string | null>(null);

  const room = state.room;
  const activeRound = state.activeRound;
  const partyVoiceRoomId = `party:${room.id}`;
  const inThisPartyVoice = voice.activeCall?.roomId === partyVoiceRoomId;
  const isHost = room.hostId === state.myUserId;
  const isSpectator = state.myRole === 'SPECTATOR';

  // Local 500ms UI countdown tick (no periodic polling!)
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    return () => {
      if (typingIdleTimerRef.current) clearTimeout(typingIdleTimerRef.current);
    };
  }, []);

  const syncVoiceModeration = voice.syncRoomModeration;

  // Sync voice moderation if host disables voice or mutes player
  useEffect(() => {
    const me = state.players.find((p) => p.userId === state.myUserId);
    if (inThisPartyVoice) {
      syncVoiceModeration({
        roomId: partyVoiceRoomId,
        allowVoice: room.voiceEnabled && !isSpectator,
        voiceMutedByMod: Boolean(me?.mutedByMod),
      });
    }
  }, [
    room.voiceEnabled,
    state.players,
    state.myUserId,
    isSpectator,
    inThisPartyVoice,
    partyVoiceRoomId,
    syncVoiceModeration,
  ]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state.chatMessages.length]);

  const targetDeadlineIso = room.phaseEndsAt || activeRound?.endsAt || null;
  const secondsLeft = useMemo(() => {
    if (!targetDeadlineIso) return null;
    return Math.max(0, Math.ceil((new Date(targetDeadlineIso).getTime() - nowMs) / 1000));
  }, [targetDeadlineIso, nowMs]);

  // One-shot safety catch-up if countdown hit 0 and server broadcast hasn't arrived after 2.2s
  useEffect(() => {
    if (!targetDeadlineIso) return;
    if (room.status !== 'IN_GAME' && room.status !== 'ROUND_RESULTS') return;
    const deadlineMs = new Date(targetDeadlineIso).getTime();
    const syncKey = `${room.id}:${room.status}:${room.phase}:${targetDeadlineIso}`;
    if (nowMs - deadlineMs > 2200 && expiredSyncTriggeredForRef.current !== syncKey) {
      expiredSyncTriggeredForRef.current = syncKey;
      onCatchUpSync();
    }
  }, [nowMs, onCatchUpSync, room.id, room.phase, room.status, targetDeadlineIso]);

  const onlineSet = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);

  const mergedVoicePeers = useMemo(() => {
    if (inThisPartyVoice && voice.voicePeers.length > 0) return voice.voicePeers;
    if (voicePeers.length > 0) return voicePeers;
    return state.voicePeers || [];
  }, [inThisPartyVoice, state.voicePeers, voice.voicePeers, voicePeers]);

  const handleAction = async (action: Record<string, unknown>) => {
    try {
      const next = await apiFetch<PartyRoomStateResponse>(`/api/party/rooms/${room.id}/action`, {
        method: 'POST',
        body: JSON.stringify(action),
      });
      onRefreshState(next);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo completar la acción.', 'error');
    }
  };

  const handleChatChange = (val: string) => {
    setChatInput(val);
    if (val.trim()) {
      sendTyping(true);
      if (typingIdleTimerRef.current) clearTimeout(typingIdleTimerRef.current);
      typingIdleTimerRef.current = setTimeout(() => {
        sendTyping(false);
      }, 2000);
    } else {
      sendTyping(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || sendingChat) return;
    setSendingChat(true);
    sendTyping(false);
    try {
      await apiFetch(`/api/party/rooms/${room.id}/chat`, {
        method: 'POST',
        body: JSON.stringify({ content: chatInput.trim() }),
      });
      setChatInput('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al enviar mensaje.', 'error');
    } finally {
      setSendingChat(false);
    }
  };

  const handleReportPrompt = async (promptRef: string) => {
    try {
      await apiFetch('/api/party/reports', {
        method: 'POST',
        body: JSON.stringify({
          roomId: room.id,
          targetType: 'PROMPT',
          promptRef,
          reason: 'Pregunta reportada por un jugador en partida',
        }),
      });
      showToast('Reporte enviado correctamente.', 'success');
    } catch {
      showToast('No se pudo enviar el reporte.', 'error');
    }
  };

  const handleReportUser = async (targetUserId: string, displayName: string) => {
    try {
      await apiFetch('/api/party/reports', {
        method: 'POST',
        body: JSON.stringify({
          roomId: room.id,
          targetUserId,
          targetType: 'USER',
          reason: `Conducta reportada (${displayName})`,
        }),
      });
      showToast(`Reporte enviado respecto a ${displayName}.`, 'success');
    } catch {
      showToast('No se pudo registrar el reporte.', 'error');
    }
  };

  const handleLeave = async () => {
    if (inThisPartyVoice) voice.leaveCall();
    try {
      await apiFetch(`/api/party/rooms/${room.id}/leave`, { method: 'POST' });
    } catch {
      // ignore
    }
    onLeftRoom();
  };

  const handleRematch = async () => {
    if (submittingNav) return;
    setSubmittingNav(true);
    try {
      const next = await apiFetch<PartyRoomStateResponse>(`/api/party/rooms/${room.id}/rematch`, {
        method: 'POST',
      });
      onRefreshState(next);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo reiniciar la partida.', 'error');
    } finally {
      setSubmittingNav(false);
    }
  };

  const handleJoinPartyVoice = () => {
    const me = state.players.find((p) => p.userId === state.myUserId);
    void voice.joinCall({
      roomId: partyVoiceRoomId,
      roomName: `Party · ${room.name}`,
      subjectLabel: room.code,
      allowVoice: room.voiceEnabled && !isSpectator,
      voiceMutedByMod: Boolean(me?.mutedByMod),
      initialPeers: mergedVoicePeers,
    });
  };

  const currentGameMeta = games.find((g) => g.id === (activeRound?.gameType || room.currentGame));
  const accentHex = currentGameMeta?.accentHex || '#2563EB';
  const blockRoundNum = room.currentGameRound || 1;
  const blockTotalRounds = room.roundsPerGame || 3;
  const timerPct =
    secondsLeft !== null && room.roundDurationSec > 0
      ? Math.max(0, Math.min(100, Math.round((secondsLeft / room.roundDurationSec) * 100)))
      : null;
  const isUrgentTimer = secondsLeft !== null && secondsLeft <= 10;

  return (
    <div className="space-y-4">
      {/* Top Match HUD Bar */}
      <div className="ms-surface rounded-3xl overflow-hidden">
        <div className="h-1.5 w-full transition-colors duration-300" style={{ backgroundColor: accentHex }} />
        <div className="px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                {room.name} · Código {room.code}
                {room.status !== 'FINISHED' && ` · Partida ${room.currentRound}/${room.totalRounds}`}
              </p>
              <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                {room.status === 'FINISHED'
                  ? 'Resultados finales'
                  : `${currentGameMeta?.title || 'Partida'} · Ronda ${blockRoundNum} de ${blockTotalRounds}`}
              </h2>
            </div>
            {secondsLeft !== null && room.status !== 'FINISHED' && (
              <div
                className={`inline-flex items-center gap-1.5 rounded-2xl border px-3 py-1.5 text-sm font-mono font-bold tabular-nums transition-colors ${
                  isUrgentTimer
                    ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-300'
                    : 'bg-blue-50 dark:bg-blue-950/50 border-blue-200/80 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                }`}
              >
                <Timer className="w-4 h-4" />
                <span>{secondsLeft}s</span>
              </div>
            )}
          </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="lg:hidden flex rounded-xl ms-surface-inset p-0.5">
            <button
              type="button"
              onClick={() => setMobilePanel('game')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                mobilePanel === 'game' ? 'liquid-btn-primary text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Juego
            </button>
            <button
              type="button"
              onClick={() => setMobilePanel('chat')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 ${
                mobilePanel === 'chat' ? 'liquid-btn-primary text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Chat</span>
            </button>
          </div>

          {quickSwitchEnabled && onTriggerQuickSwitch && (
            <div className="inline-flex items-center rounded-2xl ms-surface-inset overflow-hidden">
              <button
                type="button"
                onClick={onTriggerQuickSwitch}
                title={`Vista rápida (${quickSwitchShortcut})`}
                aria-label={`Vista rápida (${quickSwitchShortcut})`}
                className="px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-slate-800/70 inline-flex items-center gap-1.5"
              >
                <EyeOff className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span className="hidden sm:inline">Vista rápida</span>
              </button>
              {onOpenQuickSwitchSettings && (
                <button
                  type="button"
                  onClick={onOpenQuickSwitchSettings}
                  title="Ajustes de Vista rápida"
                  aria-label="Ajustes de Vista rápida"
                  className="px-2 py-2 min-h-[40px] border-l border-slate-200/70 dark:border-white/10 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-300"
                >
                  <Keyboard className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleLeave}
            className="ms-surface-inset rounded-2xl px-3 py-2 min-h-[40px] text-xs font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Salir</span>
          </button>
        </div>
        </div>
        {timerPct !== null && room.status === 'IN_GAME' && (
          <div className="h-1 w-full bg-slate-200/70 dark:bg-slate-800">
            <div
              className="h-full transition-all duration-500 ease-linear"
              style={{
                width: `${timerPct}%`,
                backgroundColor: isUrgentTimer ? '#E11D48' : accentHex,
              }}
            />
          </div>
        )}
      </div>

      {/* Live Scoreboard Strip */}
      <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
        {state.players.map((p, idx) => {
          const isOnline =
            onlineSet.size > 0
              ? onlineSet.has(p.userId) || p.userId === state.myUserId
              : p.isConnected;
          return (
            <div
              key={p.userId}
              className="ms-surface rounded-2xl px-3 py-2 flex items-center gap-2.5 shrink-0 min-w-[155px]"
            >
              <span className="text-[11px] font-bold text-slate-400 tabular-nums">#{idx + 1}</span>
              <div className="relative shrink-0">
                <PartyAvatar2D config={p.avatarConfig} size="xs" isHost={p.userId === room.hostId} />
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-white dark:border-slate-900 ${
                    isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {p.displayName}
                </p>
                <p className="text-[11px] font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                  {p.score} pts · {p.roundWins}G
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Split Workspace: Stage (8 cols) + Chat/Voice (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Game Stage */}
        <div className={`lg:col-span-8 space-y-5 ${mobilePanel === 'chat' ? 'hidden lg:block' : ''}`}>
          {/* FINAL RESULTS PODIUM */}
          {room.status === 'FINISHED' && state.matchSummary ? (
            <div className="ms-surface rounded-3xl p-6 space-y-6">
              <div className="text-center space-y-2">
                <Trophy className="w-10 h-10 text-amber-500 mx-auto" />
                <h3 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                  Podio Final · {room.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Recompensas de XP y Study Coins acreditadas en tu perfil.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {state.matchSummary.podium.slice(0, 3).map((entry) => (
                  <div
                    key={entry.userId}
                    className={`rounded-3xl border p-4 text-center space-y-2 ${
                      entry.rank === 1
                        ? 'border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/25'
                        : 'border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60'
                    }`}
                  >
                    <p className="text-xs font-bold uppercase text-blue-600 dark:text-blue-400">
                      Puesto #{entry.rank}
                    </p>
                    <div className="flex justify-center">
                      <PartyAvatar2D config={entry.avatarConfig} size="md" isHost={entry.rank === 1} />
                    </div>
                    <p className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                      {entry.displayName}
                    </p>
                    <p className="text-sm font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                      {entry.score} pts · {entry.roundWins} rondas
                    </p>
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
                      +{entry.xpReward} XP · +{entry.coinsReward} Coins
                    </p>
                  </div>
                ))}
              </div>

              {state.matchSummary.recognitions.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {state.matchSummary.recognitions.map((rec, i) => (
                    <div
                      key={`${rec.badge}-${i}`}
                      className="rounded-2xl border border-blue-100 dark:border-slate-800 bg-white/75 dark:bg-slate-900/60 p-3.5 flex items-center gap-3"
                    >
                      <Award className="w-6 h-6 text-amber-500 shrink-0" />
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {rec.title}: {rec.displayName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{rec.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Resumen de rondas
                </p>
                <div className="space-y-1.5">
                  {state.matchSummary.roundsHistory.map((rh) => (
                    <div
                      key={rh.roundNumber}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/70 dark:bg-slate-900/50 px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        Ronda {rh.roundNumber} ({games.find((g) => g.id === rh.gameType)?.shortTitle || rh.gameType}): {rh.headline}
                      </span>
                      <span className="text-slate-500">
                        {rh.winnerNames.length > 0 ? rh.winnerNames.join(', ') : 'Sin ganador'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap justify-center gap-3 pt-2">
                {isHost && (
                  <button
                    type="button"
                    disabled={submittingNav}
                    onClick={handleRematch}
                    className="liquid-btn-primary rounded-2xl px-6 py-2.5 min-h-[44px] text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Jugar revancha en el lobby</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleLeave}
                  className="ms-surface-inset rounded-2xl px-5 py-2.5 min-h-[44px] text-xs font-semibold"
                >
                  Volver a MyStudent Party
                </button>
              </div>
            </div>
          ) : activeRound ? (
            <>
              {/* Active or Revealed Game View */}
              {activeRound.gameType === 'IMPOSTOR' && (
                <ImpostorGame
                  round={activeRound}
                  players={state.players}
                  myUserId={state.myUserId}
                  isSpectator={isSpectator}
                  onAction={handleAction}
                />
              )}
              {activeRound.gameType === 'DRAW_GUESS' && (
                <DrawGuessGame
                  round={activeRound}
                  players={state.players}
                  myUserId={state.myUserId}
                  isSpectator={isSpectator}
                  localStrokes={localStrokes}
                  setLocalStrokes={setLocalStrokes}
                  sendDrawStroke={sendDrawStroke}
                  sendDrawAction={sendDrawAction}
                  onAction={handleAction}
                />
              )}
              {(activeRound.gameType === 'GUESS_PLAYER' || activeRound.gameType === 'GUESS_COUNTRY') && (
                <ProgressiveGuessGame
                  round={activeRound}
                  myUserId={state.myUserId}
                  isSpectator={isSpectator}
                  onAction={handleAction}
                />
              )}
              {activeRound.gameType === 'MOST_LIKELY' && (
                <MostLikelyGame
                  round={activeRound}
                  players={state.players}
                  myUserId={state.myUserId}
                  isSpectator={isSpectator}
                  onAction={handleAction}
                  onReportPrompt={handleReportPrompt}
                />
              )}
              {activeRound.gameType === 'TRUTH_OR_LIE' && (
                <TruthOrLieGame
                  round={activeRound}
                  myUserId={state.myUserId}
                  isSpectator={isSpectator}
                  onAction={handleAction}
                  onReportPrompt={handleReportPrompt}
                />
              )}

              {/* Between-Round Results & Minigame Vote */}
              {room.status === 'ROUND_RESULTS' && (
                <div className="ms-surface rounded-3xl p-5 space-y-4 border border-blue-200 dark:border-blue-800">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                        {activeRound.roundResults?.headline || 'Ronda terminada'}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {activeRound.roundResults?.detail}
                      </p>
                    </div>
                    {isHost && (
                      <button
                        type="button"
                        disabled={submittingNav}
                        onClick={async () => {
                          setSubmittingNav(true);
                          try {
                            await handleAction({ type: 'NEXT_ROUND' });
                          } finally {
                            setSubmittingNav(false);
                          }
                        }}
                        className="liquid-btn-primary rounded-2xl px-4 py-2 min-h-[40px] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <span>{room.phase === 'FINAL_PENDING' ? 'Ver podio final' : 'Siguiente ronda'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {room.phase === 'GAME_VOTE' && activeRound.nextGameVotes && !isSpectator && (
                    <div className="space-y-2.5 pt-3 border-t border-slate-200/70 dark:border-slate-800">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          Bloque de {currentGameMeta?.shortTitle || 'juego'} completado · Elige el siguiente minijuego ({blockTotalRounds} rondas)
                        </p>
                        <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                          {Object.keys(activeRound.nextGameVotes.votesByUser).length}/{state.players.length} votos
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {activeRound.nextGameVotes.options.map((gType: PartyGameType) => {
                          const label = games.find((g) => g.id === gType)?.shortTitle || gType;
                          const myVote = activeRound.nextGameVotes?.votesByUser[state.myUserId] === gType;
                          const voteCnt = Object.values(activeRound.nextGameVotes?.votesByUser || {}).filter(
                            (v) => v === gType
                          ).length;
                          return (
                            <button
                              key={gType}
                              type="button"
                              onClick={() => void handleAction({ type: 'VOTE_NEXT_GAME', gameType: gType })}
                              className={`rounded-xl px-3.5 py-2 min-h-[38px] text-xs font-semibold tabular-nums ${
                                myVote
                                  ? 'liquid-btn-primary text-white'
                                  : 'ms-surface-inset text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {label} {voteCnt > 0 ? `(${voteCnt})` : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Side Panel: Optional WebRTC Voice + Room Chat + Report Player */}
        <div className={`lg:col-span-4 space-y-4 ${mobilePanel === 'game' ? 'hidden lg:block' : ''}`}>
          {/* Optional Voice Card */}
          <div className="ms-surface rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Headphones className="w-4 h-4 text-blue-600" />
                <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Voz de sala ({mergedVoicePeers.length})
                </h3>
              </div>
              {room.voiceEnabled && !isSpectator && (
                inThisPartyVoice ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={voice.toggleMute}
                      className={`rounded-xl p-2 min-h-[36px] min-w-[36px] flex items-center justify-center ${
                        voice.muted ? 'bg-rose-600 text-white' : 'ms-surface-inset text-slate-700 dark:text-slate-200'
                      }`}
                      title={voice.muted ? 'Activar micrófono' : 'Silenciar micrófono'}
                    >
                      {voice.muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={voice.leaveCall}
                      className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-2 min-h-[36px] min-w-[36px] text-rose-600 flex items-center justify-center"
                      title="Desconectar voz"
                    >
                      <PhoneOff className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleJoinPartyVoice}
                    className="liquid-btn-primary rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-semibold"
                  >
                    Unirse a voz
                  </button>
                )
              )}
            </div>

            {!room.voiceEnabled ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                El anfitrión ha dejado esta sala en modo solo texto.
              </p>
            ) : (
              <>
                {inThisPartyVoice && voice.audioBlocked && (
                  <button
                    type="button"
                    onClick={voice.unlockAudio}
                    className="w-full rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-3 py-2 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Activar audio del grupo</span>
                  </button>
                )}
                {voice.statusError && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400">
                    {voice.statusError} Puedes seguir jugando con normalidad por chat de texto.
                  </p>
                )}
                {mergedVoicePeers.length > 0 && (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {mergedVoicePeers.map((vp) => {
                      const self = vp.userId === state.myUserId;
                      const peerVol = mutedPeersLocal[vp.userId] ? 0 : voice.peerVolumes[vp.userId] ?? 1;
                      return (
                        <div
                          key={vp.userId}
                          className="flex items-center justify-between gap-2 rounded-xl bg-white/70 dark:bg-slate-900/60 px-2.5 py-1.5 text-xs"
                        >
                          <span className="truncate font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                            {vp.muted ? (
                              <MicOff className="w-3 h-3 text-rose-500 shrink-0" />
                            ) : (
                              <Mic className={`w-3 h-3 shrink-0 ${vp.speaking ? 'text-emerald-500' : 'text-blue-500'}`} />
                            )}
                            <span className="truncate">
                              {vp.displayName} {self ? '(Tú)' : ''}
                            </span>
                          </span>
                          {inThisPartyVoice && !self && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  const nextMute = !mutedPeersLocal[vp.userId];
                                  setMutedPeersLocal((m) => ({ ...m, [vp.userId]: nextMute }));
                                  voice.setPeerVolume(vp.userId, nextMute ? 0 : 1);
                                }}
                                className="p-1 text-slate-500 hover:text-blue-600"
                                title={mutedPeersLocal[vp.userId] ? 'Activar audio' : 'Silenciar usuario'}
                              >
                                {mutedPeersLocal[vp.userId] ? (
                                  <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                                ) : (
                                  <Volume2 className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <input
                                type="range"
                                min={0}
                                max={1}
                                step={0.1}
                                value={peerVol}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  setMutedPeersLocal((m) => ({ ...m, [vp.userId]: val === 0 }));
                                  voice.setPeerVolume(vp.userId, val);
                                }}
                                aria-label={`Volumen de ${vp.displayName}`}
                                className="w-14 accent-blue-600"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Room Chat */}
          <div className="ms-surface rounded-3xl p-4 flex flex-col h-[390px]">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-600" />
                <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Chat de la sala
                </h3>
              </div>
              <span className="text-[11px] inline-flex items-center gap-1 text-slate-400">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    wsConnected ? 'bg-emerald-500' : 'bg-amber-400'
                  }`}
                />
                {wsConnected ? 'En vivo' : 'Sincronizado'}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto py-3 space-y-2 pr-1">
              {state.chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-2xl px-3 py-2 text-xs ${
                    msg.messageType === 'GUESS_CORRECT'
                      ? 'bg-emerald-50 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300 font-semibold'
                      : msg.messageType === 'SYSTEM'
                      ? 'bg-blue-50/70 dark:bg-blue-950/30 text-slate-600 dark:text-slate-300'
                      : 'bg-white/80 dark:bg-slate-900/60 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {msg.messageType === 'CHAT' && (
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="font-bold text-blue-700 dark:text-blue-300">
                        {msg.senderName}
                      </span>
                      {msg.senderId && msg.senderId !== state.myUserId && (
                        <button
                          type="button"
                          onClick={() => void handleReportUser(msg.senderId!, msg.senderName)}
                          className="text-slate-400 hover:text-rose-500"
                          title={`Reportar a ${msg.senderName}`}
                        >
                          <Flag className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}
                  <p className="break-words">{msg.content}</p>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {typingUsers.length > 0 && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 pb-1 truncate">
                {typingUsers.map((t) => t.displayName).join(', ')}{' '}
                {typingUsers.length === 1 ? 'está escribiendo...' : 'están escribiendo...'}
              </p>
            )}

            <form onSubmit={handleSendChat} className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex gap-2">
              <input
                type="text"
                maxLength={240}
                value={chatInput}
                onChange={(e) => handleChatChange(e.target.value)}
                placeholder="Escribe un mensaje..."
                className="flex-1 rounded-2xl ms-surface-inset px-3.5 py-2 min-h-[40px] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={sendingChat || !chatInput.trim()}
                aria-label="Enviar mensaje"
                className="liquid-btn-primary rounded-2xl px-3.5 min-h-[40px] flex items-center justify-center disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
