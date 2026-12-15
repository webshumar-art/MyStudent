import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Crown,
  LogOut,
  MessageSquare,
  Play,
  Send,
  ShieldAlert,
  Sparkles,
  Swords,
  UserMinus,
  Users,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import type { QuizArenaPlayerState, QuizArenaRoomSnapshot } from '../../types/quizArena.ts';

interface QuizArenaLobbyViewProps {
  roomId: string;
  onGameStarted: () => void;
  onLeaveRoom: () => void;
}

interface ChatMessage {
  id: string;
  userId: string;
  displayName: string;
  avatarColor: string;
  message: string;
  createdAt: string;
}

const QUICK_CHATS = [
  '¡Listos para jugar!',
  '¡Buena suerte a todos!',
  '¡A por todas!',
  'Esperando a un amigo...',
  '¡Que empiece el duelo!',
];

export const QuizArenaLobbyView: React.FC<QuizArenaLobbyViewProps> = ({
  roomId,
  onGameStarted,
  onLeaveRoom,
}) => {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [snapshot, setSnapshot] = useState<QuizArenaRoomSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [copied, setCopied] = useState(false);

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  // Fetch room snapshot
  const fetchRoom = useCallback(async () => {
    try {
      const res = await apiFetch<{ success: boolean; data: QuizArenaRoomSnapshot }>(
        `/api/quiz-arena/rooms/${roomId}`
      );
      if (res && res.success && res.data) {
        setSnapshot(res.data);
        if (res.data.room.status === 'ACTIVE') {
          onGameStarted();
        }
      }
    } catch {
      // ignore poll error
    } finally {
      setLoading(false);
    }
  }, [roomId, onGameStarted]);

  // Initial load and polling fallback
  useEffect(() => {
    fetchRoom();
    const interval = setInterval(fetchRoom, 1500);
    return () => clearInterval(interval);
  }, [fetchRoom]);

  // Connect to WS channel
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    let ws: WebSocket | null = null;

    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        ws?.send(
          JSON.stringify({
            action: 'join',
            room: `quiz-arena:${roomId}`,
            token: localStorage.getItem('auth_token') || '',
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.event === 'ROOM_SNAPSHOT' && msg.data) {
            setSnapshot(msg.data);
            if (msg.data.room?.status === 'ACTIVE') {
              onGameStarted();
            }
          } else if (msg.event === 'PLAYER_JOINED' || msg.event === 'PLAYER_LEFT') {
            fetchRoom();
          } else if (msg.event === 'CHAT_MESSAGE' && msg.data) {
            setMessages((prev) => [...prev.slice(-40), msg.data]);
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // fallback to polling
    }

    return () => {
      if (ws) ws.close();
    };
  }, [roomId, fetchRoom, onGameStarted]);

  const myPlayer = useMemo(() => {
    if (!snapshot?.players || !user?.id) return null;
    return snapshot.players.find((p) => p.userId === user.id) || null;
  }, [snapshot, user]);

  const isHost = Boolean(myPlayer?.isHost);

  // Toggle ready status
  const handleToggleReady = async () => {
    if (!myPlayer) return;
    try {
      await apiFetch(`/api/quiz-arena/rooms/${roomId}/ready`, {
        method: 'POST',
        body: JSON.stringify({ isReady: !myPlayer.isReady }),
      });
      fetchRoom();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al cambiar estado';
      addToast(msg, 'error');
    }
  };

  // Change team in Team Battle
  const handleSelectTeam = async (teamKey: 'TEAM_A' | 'TEAM_B') => {
    try {
      await apiFetch(`/api/quiz-arena/rooms/${roomId}/team`, {
        method: 'POST',
        body: JSON.stringify({ teamKey }),
      });
      fetchRoom();
    } catch {
      // ignore
    }
  };

  // Kick player
  const handleKickPlayer = async (targetUserId: string) => {
    if (!isHost) return;
    try {
      await apiFetch(`/api/quiz-arena/rooms/${roomId}/kick`, {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      addToast('Jugador expulsado de la sala', 'info');
      fetchRoom();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al expulsar';
      addToast(msg, 'error');
    }
  };

  // Start match
  const handleStartMatch = async () => {
    if (!isHost || starting) return;
    setStarting(true);
    try {
      const res = await apiFetch<{ success: boolean; data: { matchId: string } }>(
        `/api/quiz-arena/rooms/${roomId}/start`,
        { method: 'POST' }
      );
      if (res && res.success) {
        onGameStarted();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al iniciar la partida';
      addToast(msg, 'error');
    } finally {
      setStarting(false);
    }
  };

  // Leave room
  const handleLeaveRoom = async () => {
    try {
      await apiFetch(`/api/quiz-arena/rooms/${roomId}/leave`, {
        method: 'POST',
      });
      onLeaveRoom();
    } catch {
      onLeaveRoom();
    }
  };

  // Send chat message
  const handleSendChat = async (textToSend?: string) => {
    const text = (textToSend || chatInput).trim();
    if (!text || sendingChat) return;
    setSendingChat(true);

    try {
      await apiFetch(`/api/quiz-arena/rooms/${roomId}/chat`, {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      });
      setChatInput('');
      setMessages((prev) => [
        ...prev.slice(-40),
        {
          id: Math.random().toString(),
          userId: user?.id || '',
          displayName: user?.displayName || 'Tú',
          avatarColor: myPlayer?.avatarColor || '#6366f1',
          message: text,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch {
      // ignore
    } finally {
      setSendingChat(false);
    }
  };

  // Copy code or invite link
  const handleCopyCode = () => {
    if (!snapshot) return;
    navigator.clipboard.writeText(snapshot.room.code);
    setCopied(true);
    addToast('¡Código copiado al portapapeles!', 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyInviteLink = () => {
    if (!snapshot) return;
    const url = `${window.location.origin}/?route=quiz_arena&join=${snapshot.room.code}`;
    navigator.clipboard.writeText(url);
    addToast('¡Enlace de invitación copiado!', 'success');
  };

  if (loading && !snapshot) {
    return (
      <div className="min-h-[400px] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="min-h-[400px] flex flex-col items-center justify-center gap-3">
        <ShieldAlert className="w-12 h-12 text-rose-500" />
        <p className="text-slate-600 dark:text-slate-400">No se pudo cargar la sala.</p>
        <button
          onClick={onLeaveRoom}
          className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm"
        >
          Volver
        </button>
      </div>
    );
  }

  const { room, players } = snapshot;
  const isTeamMode = room.mode === 'TEAM_BATTLE';
  const canStart = players.length >= 1; // Can start with 1 player for testing/solo, or 2+ for multiplayer

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col gap-6 px-3 py-4 sm:px-6">
      {/* Header Banner */}
      <div className="rounded-3xl p-6 sm:p-8 bg-gradient-to-r from-indigo-900 via-slate-900 to-indigo-950 text-white shadow-xl relative overflow-hidden flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
        <div className="flex flex-col gap-2 relative z-10">
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-white/10 text-indigo-300 text-xs font-mono font-bold tracking-wider uppercase border border-white/15">
              {room.mode.replace('QUIZ_', '').replace('_', ' ')}
            </span>
            <span className="text-slate-400 text-xs">·</span>
            <span className="text-slate-300 text-xs">{room.quizSubject}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{room.title}</h1>
          <p className="text-xs sm:text-sm text-slate-300">
            Quiz:{' '}
            <span className="font-semibold text-white">{room.quizTitle}</span>
          </p>
        </div>

        {/* Room Code Callout */}
        <div className="relative z-10 flex flex-col sm:items-end gap-2 shrink-0">
          <span className="text-xs uppercase font-mono text-slate-300 tracking-wider">
            Código de la sala
          </span>
          <div className="flex items-center gap-2">
            <div className="px-4 py-2.5 rounded-2xl bg-white/10 border border-white/20 backdrop-blur-md flex items-center gap-3">
              <span className="font-mono text-2xl sm:text-3xl font-black tracking-widest text-indigo-300">
                {room.code}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
                title="Copiar código"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <button
              type="button"
              onClick={handleCopyInviteLink}
              className="px-3 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs transition-colors shadow-sm"
              title="Copiar enlace directo"
            >
              Invitar
            </button>
          </div>
        </div>
      </div>

      {/* Main Grid: Players & Chat */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Players Grid */}
        <div className="lg:col-span-2 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              <h2 className="font-bold text-slate-900 dark:text-white text-base">
                Jugadores en la sala
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
                {players.length} / {room.maxPlayers}
              </span>
            </div>

            {isTeamMode && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Elige tu equipo (Azul o Naranja)
              </span>
            )}
          </div>

          {/* Player Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {players.map((p) => {
              const isMe = p.userId === user?.id;
              return (
                <div
                  key={p.userId}
                  className={`relative p-4 rounded-2xl border transition-all ${
                    isMe
                      ? 'bg-indigo-50/60 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700/80'
                      : 'bg-white/80 dark:bg-slate-900/80 border-slate-200/80 dark:border-slate-800'
                  } shadow-sm flex items-center justify-between gap-3`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-11 h-11 rounded-2xl flex items-center justify-center font-bold text-white text-base shadow-sm relative shrink-0"
                      style={{ backgroundColor: p.avatarColor || '#6366f1' }}
                    >
                      {p.displayName.slice(0, 2).toUpperCase()}
                      {p.isHost && (
                        <div
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-amber-500 text-slate-900 flex items-center justify-center shadow"
                          title="Anfitrión"
                        >
                          <Crown className="w-3 h-3 fill-slate-900" />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          {p.displayName}
                        </span>
                        {isMe && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 font-semibold font-mono">
                            Tú
                          </span>
                        )}
                      </div>

                      {isTeamMode ? (
                        <div className="flex items-center gap-1 mt-1">
                          {isMe ? (
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => handleSelectTeam('TEAM_A')}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                  p.teamKey === 'TEAM_A'
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                                }`}
                              >
                                Azul 🔵
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSelectTeam('TEAM_B')}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                                  p.teamKey === 'TEAM_B'
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                                }`}
                              >
                                Naranja 🟠
                              </button>
                            </div>
                          ) : (
                            <span
                              className={`text-[11px] font-bold ${
                                p.teamKey === 'TEAM_B'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-blue-600 dark:text-blue-400'
                              }`}
                            >
                              {p.teamKey === 'TEAM_B' ? 'Equipo Naranja' : 'Equipo Azul'}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 truncate">
                          {p.equippedTitle || 'Aspirante'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Ready badge & Host controls */}
                  <div className="flex items-center gap-2">
                    {p.isReady ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        Listo
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-xs font-medium">
                        Esperando
                      </span>
                    )}

                    {isHost && !isMe && (
                      <button
                        type="button"
                        onClick={() => handleKickPlayer(p.userId)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                        title="Expulsar de la sala"
                      >
                        <UserMinus className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Lobby Actions */}
          <div className="rounded-2xl p-5 bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-4 mt-2">
            <button
              type="button"
              onClick={handleLeaveRoom}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-all flex items-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Abandonar Sala
            </button>

            <div className="flex items-center gap-3">
              {!isHost && myPlayer && (
                <button
                  type="button"
                  onClick={handleToggleReady}
                  className={`px-5 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-md flex items-center gap-2 ${
                    myPlayer.isReady
                      ? 'bg-amber-600 hover:bg-amber-500 text-white'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  }`}
                >
                  {myPlayer.isReady ? (
                    <>
                      <XCircle className="w-4 h-4" />
                      Cancelar Listo
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      ¡Estoy Listo!
                    </>
                  )}
                </button>
              )}

              {isHost && (
                <button
                  type="button"
                  onClick={handleStartMatch}
                  disabled={!canStart || starting}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 disabled:opacity-50 text-white font-bold text-sm shadow-lg shadow-indigo-500/25 transition-all flex items-center gap-2"
                >
                  <Play className="w-4 h-4 fill-white" />
                  {starting ? 'Iniciando...' : 'Iniciar Partida'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Col: Integrated Room Chat */}
        <div className="flex flex-col h-[480px] rounded-3xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-white">Chat de la Sala</h3>
          </div>

          {/* Quick Chat Chips */}
          <div className="p-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {QUICK_CHATS.map((chip, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSendChat(chip)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:text-indigo-600 dark:hover:text-indigo-300 text-slate-600 dark:text-slate-300 text-[11px] font-medium whitespace-nowrap transition-colors shrink-0"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Message List */}
          <div className="flex-1 p-3.5 overflow-y-auto flex flex-col gap-2.5 text-xs">
            {messages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-slate-400 text-center px-4">
                Envía un mensaje o pulsa una frase rápida para animar la sala.
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: m.avatarColor || '#6366f1' }}
                    />
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {m.displayName}
                    </span>
                  </div>
                  <div className="ml-3.5 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/60 px-3 py-1.5 rounded-xl rounded-tl-none w-fit max-w-[90%] break-words">
                    {m.message}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Input form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChat();
            }}
            className="p-2.5 border-t border-slate-200/80 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Escribe un mensaje..."
              maxLength={140}
              className="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || sendingChat}
              className="p-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
