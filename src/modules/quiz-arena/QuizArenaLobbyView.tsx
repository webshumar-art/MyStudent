import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Crown,
  LogOut,
  MessageSquare,
  Pencil,
  Play,
  Send,
  Settings,
  ShieldAlert,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import {
  GlobalModal,
  ModalFormField,
  ModalSelect,
} from '../../components/ui/GlobalModalSystem.tsx';
import { apiFetch, getAuthToken } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { useGlobalActivities } from '../../services/activityPersistence/GlobalActivityManager.tsx';
import {
  DEFAULT_NICKNAME_RULES,
  DEFAULT_ROOM_CONFIG,
  validateAndModerateNickname,
} from '../../services/quizArena/QuizCompetitiveEngine.ts';
import type {
  QuizArenaMode,
  QuizArenaRoomSnapshot,
  QuizQuestionOrder,
  QuizRoomConfig,
} from '../../types/quizArena.ts';

interface QuizArenaLobbyViewProps {
  roomId: string;
  onGameStarted: () => void;
  onLeaveRoom: () => void;
}

interface ChatMessageItem {
  id: string;
  userId: string;
  displayName: string;
  body: string;
  isSystem?: boolean;
  createdAt: string;
}

interface FriendOption {
  user: {
    id: string;
    displayName: string;
    username: string | null;
    avatarUrl: string | null;
  } | null;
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
  const { showToast } = useToast();
  const { registerQuizArenaRoom, leaveQuizArenaRoom } = useGlobalActivities();

  const [snapshot, setSnapshot] = useState<QuizArenaRoomSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [copied, setCopied] = useState(false);

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  // Host settings modal
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // Match nickname editor state
  const [nickInput, setNickInput] = useState('');
  const [nickDirty, setNickDirty] = useState(false);
  const [savingNick, setSavingNick] = useState(false);

  // Invite friends modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [friends, setFriends] = useState<FriendOption[]>([]);
  const [invitingUserId, setInvitingUserId] = useState<string | null>(null);

  const applySnapshot = useCallback(
    (snap: QuizArenaRoomSnapshot) => {
      setSnapshot(snap);
      if (Array.isArray(snap.chatMessages)) {
        setMessages(snap.chatMessages);
      }
      if (snap.room.status === 'ACTIVE' || snap.room.status === 'LOBBY') {
        registerQuizArenaRoom(roomId, {
          title: snap.room.title,
          subtitle: `${snap.room.quizTitle} · Sala ${snap.room.code}`,
          code: snap.room.code,
          status: snap.room.status,
        });
      }
      if (snap.room.status === 'ACTIVE') {
        onGameStarted();
      }
    },
    [roomId, registerQuizArenaRoom, onGameStarted]
  );

  const fetchRoom = useCallback(async () => {
    try {
      const res = await apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
        `/api/quiz-arena/rooms/${roomId}/snapshot`
      );
      if (res?.snapshot) {
        applySnapshot(res.snapshot);
      }
    } catch {
      // ignore poll error
    } finally {
      setLoading(false);
    }
  }, [roomId, applySnapshot]);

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
        if (active) void fetchRoom();
      });

    const interval = setInterval(fetchRoom, 2000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [roomId, fetchRoom, applySnapshot]);

  // Connect to WS channel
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
              void fetchRoom();
            } else if (msg.type === 'quiz_arena:chat' && msg.payload?.message) {
              const incoming = msg.payload.message as ChatMessageItem;
              setMessages((prev) => {
                if (prev.some((m) => m.id === incoming.id)) return prev;
                return [...prev.slice(-49), incoming];
              });
            } else if (msg.type === 'room:kicked') {
              showToast('Has sido expulsado de la sala.', 'error');
              void leaveQuizArenaRoom(roomId);
              onLeaveRoom();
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
  }, [roomId, fetchRoom, leaveQuizArenaRoom, onLeaveRoom, showToast]);

  const myPlayer = useMemo(() => {
    if (!snapshot?.players || !user?.id) return null;
    return snapshot.players.find((p) => p.userId === user.id) || null;
  }, [snapshot, user]);

  const isHost = Boolean(myPlayer?.isHost);

  useEffect(() => {
    if (!nickDirty && myPlayer) {
      setNickInput(myPlayer.customNickname || '');
    }
  }, [myPlayer, nickDirty]);

  const nicknameValidation = useMemo(() => {
    if (!snapshot?.room.config?.allowCustomNicknames) {
      return { valid: true, cleaned: null };
    }
    const rules = snapshot.room.nicknameRules || DEFAULT_NICKNAME_RULES;
    return validateAndModerateNickname(
      nickInput,
      rules,
      snapshot.players.map((p) => ({
        userId: p.userId,
        accountDisplayName: p.accountDisplayName || p.displayName,
        customNickname: p.customNickname ?? null,
      })),
      user?.id
    );
  }, [nickInput, snapshot, user?.id]);

  const handleSaveNickname = async (overrideNick?: string) => {
    if (!snapshot?.room.config?.allowCustomNicknames || savingNick) return;
    const valueToSend = overrideNick !== undefined ? overrideNick : nickInput;
    if (overrideNick === undefined && !nicknameValidation.valid) {
      showToast(nicknameValidation.error || 'Apodo no válido', 'error');
      return;
    }
    setSavingNick(true);
    try {
      const res = await apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
        `/api/quiz-arena/rooms/${roomId}/nickname`,
        {
          method: 'PATCH',
          body: JSON.stringify({ nickname: valueToSend }),
        }
      );
      if (res?.snapshot) {
        setNickDirty(false);
        setNickInput(valueToSend);
        applySnapshot(res.snapshot);
        showToast(
          valueToSend.trim()
            ? 'Apodo temporal actualizado para esta partida'
            : 'Usando tu nombre de cuenta en esta partida',
          'success'
        );
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar el apodo', 'error');
    } finally {
      setSavingNick(false);
    }
  };

  const handleToggleReady = async () => {
    if (!myPlayer) return;
    try {
      const res = await apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
        `/api/quiz-arena/rooms/${roomId}/ready`,
        {
          method: 'POST',
          body: JSON.stringify({ ready: !myPlayer.isReady }),
        }
      );
      if (res?.snapshot) applySnapshot(res.snapshot);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Error al cambiar estado', 'error');
    }
  };

  const handleSelectTeam = async (teamKey: 'TEAM_A' | 'TEAM_B') => {
    try {
      const res = await apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
        `/api/quiz-arena/rooms/${roomId}/team`,
        {
          method: 'POST',
          body: JSON.stringify({ teamKey }),
        }
      );
      if (res?.snapshot) applySnapshot(res.snapshot);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Error al cambiar de equipo', 'error');
    }
  };

  const handleKickPlayer = async (targetUserId: string) => {
    if (!isHost) return;
    try {
      const res = await apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
        `/api/quiz-arena/rooms/${roomId}/kick`,
        {
          method: 'POST',
          body: JSON.stringify({ targetUserId }),
        }
      );
      showToast('Jugador expulsado de la sala', 'info');
      if (res?.snapshot) applySnapshot(res.snapshot);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Error al expulsar', 'error');
    }
  };

  const handleUpdateSettings = async (
    patch: {
      mode?: QuizArenaMode;
      visibility?: 'PUBLIC' | 'PRIVATE';
      maxPlayers?: number;
      powerupsEnabled?: boolean;
      autoEventsEnabled?: boolean;
    } & Partial<QuizRoomConfig>
  ) => {
    if (!isHost) return;
    setSavingSettings(true);
    try {
      const res = await apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
        `/api/quiz-arena/rooms/${roomId}/settings`,
        {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }
      );
      if (res?.snapshot) {
        applySnapshot(res.snapshot);
        showToast('Ajustes de la sala actualizados', 'success');
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Error al actualizar ajustes', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleStartMatch = async () => {
    if (!isHost || starting) return;
    setStarting(true);
    try {
      const res = await apiFetch<{ snapshot: QuizArenaRoomSnapshot }>(
        `/api/quiz-arena/rooms/${roomId}/start`,
        { method: 'POST' }
      );
      if (res?.snapshot) {
        applySnapshot(res.snapshot);
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Error al iniciar la partida', 'error');
    } finally {
      setStarting(false);
    }
  };

  const handleLeaveRoom = async () => {
    await leaveQuizArenaRoom(roomId);
    onLeaveRoom();
  };

  const handleSendChat = async (textToSend?: string) => {
    const text = (textToSend || chatInput).trim();
    if (!text || sendingChat) return;
    setSendingChat(true);

    try {
      const res = await apiFetch<{ message: ChatMessageItem }>(
        `/api/quiz-arena/rooms/${roomId}/chat`,
        {
          method: 'POST',
          body: JSON.stringify({ body: text }),
        }
      );
      setChatInput('');
      if (res?.message) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === res.message.id)) return prev;
          return [...prev.slice(-49), res.message];
        });
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No se pudo enviar el mensaje', 'error');
    } finally {
      setSendingChat(false);
    }
  };

  const handleCopyCode = () => {
    if (!snapshot) return;
    navigator.clipboard?.writeText(snapshot.room.code);
    setCopied(true);
    showToast('¡Código copiado al portapapeles!', 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyInviteLink = () => {
    if (!snapshot) return;
    const url = `${window.location.origin}/?route=quiz_arena&join=${snapshot.room.code}`;
    navigator.clipboard?.writeText(url);
    showToast('¡Enlace de invitación copiado!', 'success');
  };

  const openInviteModal = async () => {
    setInviteOpen(true);
    try {
      const res = await apiFetch<{ friends: FriendOption[] }>('/api/social/friends');
      setFriends(res?.friends || []);
    } catch {
      setFriends([]);
    }
  };

  const handleInviteFriend = async (friendUserId: string) => {
    setInvitingUserId(friendUserId);
    try {
      await apiFetch(`/api/quiz-arena/rooms/${roomId}/invite`, {
        method: 'POST',
        body: JSON.stringify({ friendUserId }),
      });
      showToast('Invitación enviada', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No se pudo invitar', 'error');
    } finally {
      setInvitingUserId(null);
    }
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
          type="button"
          onClick={handleLeaveRoom}
          className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm"
        >
          Volver
        </button>
      </div>
    );
  }

  const { room, players } = snapshot;
  const roomConfig = room.config || DEFAULT_ROOM_CONFIG;
  const nicknameRules = room.nicknameRules || DEFAULT_NICKNAME_RULES;
  const isTeamMode = room.mode === 'TEAM_BATTLE' || room.teamMode;
  const canStart = players.length >= (room.minPlayers || 1);
  const playerColorMap = new Map(players.map((p) => [p.userId, p.avatarColor || '#6366f1']));

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col gap-6 px-3 py-4 sm:px-6">
      {/* Header Banner */}
      <div className="rounded-3xl p-6 sm:p-8 bg-gradient-to-r from-indigo-900 via-slate-900 to-indigo-950 text-white shadow-xl relative overflow-hidden flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
        <div className="flex flex-col gap-2 relative z-10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-white/10 text-indigo-300 text-xs font-mono font-bold tracking-wider uppercase border border-white/15">
              {room.mode.replace('QUIZ_', '').replace('_', ' ')}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-white/10 text-slate-200 text-xs font-medium">
              {room.visibility === 'PRIVATE' ? 'Privada' : 'Pública'}
            </span>
            <span className="text-slate-300 text-xs">{room.quizSubject}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{room.title}</h1>
          <p className="text-xs sm:text-sm text-slate-300">
            Quiz: <span className="font-semibold text-white">{room.quizTitle}</span>
            {' · '}
            <span className="text-indigo-200 font-mono">
              {roomConfig.questionCountLimit || room.totalQuizQuestions || '?'} preg.
              {' · '}
              {roomConfig.questionDurationSec ? `${roomConfig.questionDurationSec}s` : 'tiempo quiz'}
              {' · '}
              clasif. {roomConfig.leaderboardDurationSec}s
            </span>
          </p>
        </div>

        {/* Room Code Callout */}
        <div className="relative z-10 flex flex-col sm:items-end gap-2 shrink-0">
          <span className="text-xs uppercase font-mono text-slate-300 tracking-wider">
            Código de la sala
          </span>
          <div className="flex flex-wrap items-center gap-2">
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
              onClick={openInviteModal}
              className="px-3.5 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-colors shadow-sm flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              Invitar
            </button>
          </div>
        </div>
      </div>

      {/* Custom In-Match Nickname Card (when enabled by host) */}
      {roomConfig.allowCustomNicknames && myPlayer && (
        <div className="rounded-3xl p-4 sm:p-5 ms-surface border border-[var(--ms-border)] shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[rgba(var(--ms-accent-rgb),0.12)] text-[var(--ms-electric)] flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-[var(--ms-text)]">
                  Nombre temporal para esta partida
                </h3>
                {myPlayer.isCustomNickname && (
                  <span className="text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    Activo: {myPlayer.customNickname}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--ms-text-muted)]">
                Se usará solo en esta sala, marcador y podio ({nicknameValidation.valid ? `${nickInput.trim().length}/${nicknameRules.maxLength} car.` : nicknameValidation.error}). Tu perfil real no cambia.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="relative">
              <Pencil className="w-3.5 h-3.5 text-[var(--ms-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={nickInput}
                onChange={(e) => {
                  setNickDirty(true);
                  setNickInput(e.target.value);
                }}
                placeholder={myPlayer.accountDisplayName || 'Tu apodo'}
                maxLength={nicknameRules.maxLength}
                disabled={savingNick}
                className="pl-8 pr-3 py-2 rounded-xl ms-surface-inset border border-[var(--ms-border)] text-xs text-[var(--ms-text)] w-48 focus:outline-none focus:ring-2 focus:ring-[var(--ms-electric)]"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleSaveNickname()}
              disabled={savingNick || !nicknameValidation.valid}
              className="px-3.5 py-2 rounded-xl bg-[var(--ms-electric)] hover:opacity-95 disabled:opacity-45 text-white text-xs font-bold whitespace-nowrap shrink-0"
            >
              {savingNick ? 'Guardando...' : 'Guardar apodo'}
            </button>
            {myPlayer.isCustomNickname && (
              <button
                type="button"
                onClick={() => void handleSaveNickname('')}
                disabled={savingNick}
                className="px-3 py-2 rounded-xl border border-[var(--ms-border)] text-xs font-semibold text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] whitespace-nowrap shrink-0"
              >
                Usar nombre real
              </button>
            )}
          </div>
        </div>
      )}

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
              <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-mono font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                {players.length} / {room.maxPlayers}
              </span>
            </div>

            {isHost && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Settings className="w-3.5 h-3.5" />
                Reglas y Ajustes
              </button>
            )}
          </div>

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
                  <div className="flex items-center gap-3 min-w-0">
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
                        {p.isCustomNickname && (
                          <span
                            className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400"
                            title={`Perfil real: ${p.accountDisplayName}`}
                          >
                            · Apodo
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
                                Azul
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
                                Naranja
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
                      style={{ backgroundColor: playerColorMap.get(m.userId) || '#6366f1' }}
                    />
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {m.displayName}
                    </span>
                  </div>
                  <div
                    className={`ml-3.5 px-3 py-1.5 rounded-xl rounded-tl-none w-fit max-w-[90%] break-words ${
                      m.isSystem
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 italic'
                        : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/60'
                    }`}
                  >
                    {m.body}
                  </div>
                </div>
              ))
            )}
          </div>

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
              maxLength={220}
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

      {/* Host Extended Settings Modal */}
      <GlobalModal
        open={isHost && settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Reglas y Configuración de la Sala"
        subtitle="Personaliza la partida antes de iniciar. Los ajustes se bloquean al comenzar."
        eyebrow="ANFITRIÓN · QUIZ ARENA"
        icon={<Settings className="w-5 h-5" />}
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex items-center justify-end w-full">
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="px-5 py-2.5 rounded-2xl bg-[var(--ms-electric)] text-white text-xs font-bold whitespace-nowrap shrink-0"
            >
              Listo
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <ModalSelect
              label="Modo de juego"
              value={room.mode}
              disabled={savingSettings}
              onChange={(v) => void handleUpdateSettings({ mode: v as QuizArenaMode })}
              options={[
                { value: 'QUIZ_CLASSIC', label: 'Clásico' },
                { value: 'QUIZ_RACE', label: 'Carrera 2D' },
                { value: 'TEAM_BATTLE', label: 'Batalla Equipos' },
                { value: 'SURVIVAL_QUIZ', label: 'Supervivencia' },
                { value: 'RANDOM_SHOW', label: 'Random Show' },
              ]}
            />
            <ModalSelect
              label="Visibilidad"
              value={room.visibility}
              disabled={savingSettings}
              onChange={(v) =>
                void handleUpdateSettings({ visibility: v as 'PUBLIC' | 'PRIVATE' })
              }
              options={[
                { value: 'PUBLIC', label: 'Pública' },
                { value: 'PRIVATE', label: 'Privada (solo código)' },
              ]}
            />
            <ModalFormField label="Máx. jugadores (2-12)">
              <input
                type="number"
                min={2}
                max={12}
                value={room.maxPlayers}
                disabled={savingSettings}
                onChange={(e) =>
                  void handleUpdateSettings({
                    maxPlayers: Math.max(2, Math.min(12, Number(e.target.value) || 2)),
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-2xl ms-surface-inset border border-[var(--ms-border)] text-sm text-[var(--ms-text)] font-mono tabular-nums"
              />
            </ModalFormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <ModalSelect
              label={`Preguntas (máx. ${room.totalQuizQuestions || 50})`}
              value={roomConfig.questionCountLimit ? String(roomConfig.questionCountLimit) : 'ALL'}
              disabled={savingSettings}
              onChange={(v) =>
                void handleUpdateSettings({
                  questionCountLimit: v === 'ALL' ? null : Number(v),
                })
              }
              options={[
                { value: 'ALL', label: `Todas (${room.totalQuizQuestions || 'quiz'})` },
                ...[5, 10, 15, 20]
                  .filter((n) => !room.totalQuizQuestions || n <= room.totalQuizQuestions)
                  .map((n) => ({ value: String(n), label: `${n} preguntas` })),
              ]}
            />

            <ModalSelect
              label="Tiempo por pregunta"
              value={roomConfig.questionDurationSec ? String(roomConfig.questionDurationSec) : 'DEFAULT'}
              disabled={savingSettings}
              onChange={(v) =>
                void handleUpdateSettings({
                  questionDurationSec: v === 'DEFAULT' ? null : Number(v),
                })
              }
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
              label="Clasificación entre rondas"
              value={String(roomConfig.leaderboardDurationSec || 5)}
              disabled={savingSettings}
              onChange={(v) =>
                void handleUpdateSettings({ leaderboardDurationSec: Number(v) || 5 })
              }
              options={[
                { value: '3', label: '3 segundos' },
                { value: '5', label: '5 segundos' },
                { value: '7', label: '7 segundos' },
                { value: '10', label: '10 segundos' },
              ]}
            />
          </div>

          <ModalSelect
            label="Orden de preguntas"
            value={roomConfig.questionOrder}
            disabled={savingSettings}
            onChange={(v) =>
              void handleUpdateSettings({ questionOrder: v as QuizQuestionOrder })
            }
            options={[
              { value: 'ORIGINAL', label: 'Orden original del quiz' },
              { value: 'SHUFFLED', label: 'Orden aleatorio al comenzar' },
            ]}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="rounded-2xl p-3 ms-surface-inset border border-[var(--ms-border)] flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={roomConfig.allowCustomNicknames}
                disabled={savingSettings}
                onChange={(e) =>
                  void handleUpdateSettings({ allowCustomNicknames: e.target.checked })
                }
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-[var(--ms-text)]">
                  Permitir apodos personalizados ({nicknameRules.minLength}-{nicknameRules.maxLength} car.)
                </div>
                <div className="text-[11px] text-[var(--ms-text-muted)]">
                  Solo visibles dentro de esta partida, moderados automáticamente.
                </div>
              </div>
            </label>

            <label className="rounded-2xl p-3 ms-surface-inset border border-[var(--ms-border)] flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={roomConfig.allowAnswerChange}
                disabled={savingSettings}
                onChange={(e) =>
                  void handleUpdateSettings({ allowAnswerChange: e.target.checked })
                }
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-[var(--ms-text)]">
                  Permitir cambiar respuesta antes del fin
                </div>
                <div className="text-[11px] text-[var(--ms-text-muted)]">
                  Sin revelar corrección hasta que acabe el reloj.
                </div>
              </div>
            </label>

            <label className="rounded-2xl p-3 ms-surface-inset border border-[var(--ms-border)] flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={room.powerupsEnabled}
                disabled={savingSettings}
                onChange={(e) =>
                  void handleUpdateSettings({ powerupsEnabled: e.target.checked })
                }
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-[var(--ms-text)]">Potenciadores habilitados</div>
                <div className="text-[11px] text-[var(--ms-text-muted)]">
                  Pista, Escudo, Doble XP y 2ª Oportunidad.
                </div>
              </div>
            </label>

            <label className="rounded-2xl p-3 ms-surface-inset border border-[var(--ms-border)] flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={room.autoEventsEnabled}
                disabled={savingSettings}
                onChange={(e) =>
                  void handleUpdateSettings({ autoEventsEnabled: e.target.checked })
                }
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-[var(--ms-text)]">Eventos entre rondas</div>
                <div className="text-[11px] text-[var(--ms-text-muted)]">
                  Puntos dobles, ronda veloz y desafío final.
                </div>
              </div>
            </label>
          </div>
        </div>
      </GlobalModal>

      {/* Invite Friends Modal (Global Portal) */}
      <GlobalModal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={`Invitar a la Sala (${room.code})`}
        subtitle="Comparte el código directo o envía una notificación instantánea a tus amigos."
        eyebrow="QUIZ ARENA"
        icon={<UserPlus className="w-5 h-5" />}
        maxWidthClass="max-w-md"
      >
        <div className="flex flex-col gap-4">
          <button
            type="button"
            onClick={handleCopyInviteLink}
            className="w-full py-2.5 px-4 rounded-2xl bg-[rgba(var(--ms-accent-rgb),0.10)] border border-[rgba(var(--ms-accent-rgb),0.30)] text-[var(--ms-electric)] font-semibold text-xs flex items-center justify-center gap-2 hover:opacity-90"
          >
            <Copy className="w-4 h-4" />
            Copiar enlace directo de invitación
          </button>

          <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
            <div className="text-xs font-semibold text-[var(--ms-text-muted)] uppercase tracking-wider">
              Tus Amigos
            </div>
            {friends.length === 0 ? (
              <p className="text-xs text-[var(--ms-text-muted)] py-4 text-center">
                No tienes amigos añadidos aún o puedes compartirles el código.
              </p>
            ) : (
              friends
                .filter((f) => f.user)
                .map((f) => (
                  <div
                    key={f.user!.id}
                    className="flex items-center justify-between p-3 rounded-2xl ms-surface-inset border border-[var(--ms-border)]"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-xs text-[var(--ms-text)] truncate">
                        {f.user!.displayName}
                      </div>
                      {f.user!.username && (
                        <div className="text-[11px] text-[var(--ms-text-muted)]">@{f.user!.username}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={invitingUserId === f.user!.id}
                      onClick={() => handleInviteFriend(f.user!.id)}
                      className="px-3.5 py-1.5 rounded-xl bg-[var(--ms-electric)] hover:opacity-95 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      {invitingUserId === f.user!.id ? 'Enviando...' : 'Invitar'}
                    </button>
                  </div>
                ))
            )}
          </div>
        </div>
      </GlobalModal>
    </div>
  );
};
