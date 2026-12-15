import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  EyeOff,
  Headphones,
  Keyboard,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Play,
  Send,
  Settings2,
  UserX,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { useVoiceCall } from '../../contexts/VoiceCallContext.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import { PartyAvatar2D } from './PartyAvatar2D.tsx';
import type { PartyTypingUser, PartyVoicePeer } from './usePartyRealtime.ts';
import type { PartyCatalogGame, PartyGameType, PartyRoomStateResponse } from '../../types/party.ts';

interface PartyRoomLobbyProps {
  state: PartyRoomStateResponse;
  games: PartyCatalogGame[];
  wsConnected?: boolean;
  onlineUserIds?: string[];
  voicePeers?: PartyVoicePeer[];
  typingUsers?: PartyTypingUser[];
  onSendTyping?: (isTyping: boolean) => void;
  onStateUpdated: (next: PartyRoomStateResponse) => void;
  onLeftRoom: () => void;
  quickSwitchEnabled?: boolean;
  quickSwitchShortcut?: string;
  onTriggerQuickSwitch?: () => void;
  onOpenQuickSwitchSettings?: () => void;
}

export function PartyRoomLobby({
  state,
  games,
  wsConnected = false,
  onlineUserIds = [],
  voicePeers = [],
  typingUsers = [],
  onSendTyping,
  onStateUpdated,
  onLeftRoom,
  quickSwitchEnabled = true,
  quickSwitchShortcut = 'Alt+Q',
  onTriggerQuickSwitch,
  onOpenQuickSwitchSettings,
}: PartyRoomLobbyProps) {
  const { showToast } = useToast();
  const voice = useVoiceCall();
  const { room, myUserId, myRole, players, spectators, chatMessages } = state;
  const isHost = room.hostId === myUserId;
  const me = players.find((p) => p.userId === myUserId);

  const [showSettings, setShowSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const typingIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [draftName, setDraftName] = useState(room.name);
  const [draftVisibility, setDraftVisibility] = useState(room.visibility);
  const [draftMaxPlayers, setDraftMaxPlayers] = useState(room.maxPlayers);
  const [draftDuration, setDraftDuration] = useState(room.roundDurationSec);
  const [draftRoundsPerGame, setDraftRoundsPerGame] = useState(room.roundsPerGame || 3);
  const [draftRounds, setDraftRounds] = useState(room.totalRounds);
  const [draftTargetScore, setDraftTargetScore] = useState(room.targetScore);
  const [draftSpectators, setDraftSpectators] = useState(room.allowSpectators);
  const [draftAutoStart, setDraftAutoStart] = useState(room.autoStart);
  const [draftVoteNext, setDraftVoteNext] = useState(room.voteNextGame);
  const [draftVoice, setDraftVoice] = useState(room.voiceEnabled);
  const [draftGames, setDraftGames] = useState<PartyGameType[]>(room.selectedGames);

  const partyVoiceRoomId = `party:${room.id}`;
  const inThisPartyVoice = voice.activeCall?.roomId === partyVoiceRoomId;
  const syncVoiceModeration = voice.syncRoomModeration;

  // Keep host settings form drafts aligned with server changes when settings drawer is closed
  useEffect(() => {
    if (showSettings) return;
    setDraftName(room.name);
    setDraftVisibility(room.visibility);
    setDraftMaxPlayers(room.maxPlayers);
    setDraftDuration(room.roundDurationSec);
    setDraftRoundsPerGame(room.roundsPerGame || 3);
    setDraftRounds(room.totalRounds);
    setDraftTargetScore(room.targetScore);
    setDraftSpectators(room.allowSpectators);
    setDraftAutoStart(room.autoStart);
    setDraftVoteNext(room.voteNextGame);
    setDraftVoice(room.voiceEnabled);
    setDraftGames(room.selectedGames);
  }, [
    showSettings,
    room.name,
    room.visibility,
    room.maxPlayers,
    room.roundDurationSec,
    room.roundsPerGame,
    room.totalRounds,
    room.targetScore,
    room.allowSpectators,
    room.autoStart,
    room.voteNextGame,
    room.voiceEnabled,
    room.selectedGames,
  ]);

  // Sync voice moderation if host mutes player or disables voice in lobby
  useEffect(() => {
    if (inThisPartyVoice) {
      syncVoiceModeration({
        roomId: partyVoiceRoomId,
        allowVoice: room.voiceEnabled && myRole !== 'SPECTATOR',
        voiceMutedByMod: Boolean(me?.mutedByMod),
      });
    }
  }, [inThisPartyVoice, me?.mutedByMod, myRole, partyVoiceRoomId, room.voiceEnabled, syncVoiceModeration]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length]);

  useEffect(() => {
    return () => {
      if (typingIdleTimerRef.current) clearTimeout(typingIdleTimerRef.current);
    };
  }, []);

  const mergedVoicePeers = useMemo(() => {
    const source =
      inThisPartyVoice && voice.voicePeers.length > 0
        ? voice.voicePeers
        : voicePeers.length > 0
        ? voicePeers
        : state.voicePeers || [];
    return source;
  }, [inThisPartyVoice, state.voicePeers, voice.voicePeers, voicePeers]);

  const onlineSet = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      showToast(`Código ${room.code} copiado.`, 'success');
    } catch {
      showToast(`Código de sala: ${room.code}`, 'info');
    }
  };

  const handleToggleReady = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await apiFetch<PartyRoomStateResponse>(`/api/party/rooms/${room.id}/ready`, {
        method: 'POST',
        body: JSON.stringify({ ready: !me?.isReady }),
      });
      onStateUpdated(next);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al cambiar preparación.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await apiFetch<PartyRoomStateResponse>(`/api/party/rooms/${room.id}/start`, {
        method: 'POST',
      });
      onStateUpdated(next);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo iniciar la partida.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    if (busy) return;
    setBusy(true);
    if (inThisPartyVoice) voice.leaveCall();
    try {
      await apiFetch(`/api/party/rooms/${room.id}/leave`, { method: 'POST' });
      onLeftRoom();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al salir.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async () => {
    if (draftGames.length === 0) {
      showToast('Selecciona al menos 1 minijuego.', 'error');
      return;
    }
    setBusy(true);
    try {
      const next = await apiFetch<PartyRoomStateResponse>(`/api/party/rooms/${room.id}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: draftName,
          visibility: draftVisibility,
          maxPlayers: draftMaxPlayers,
          roundDurationSec: draftDuration,
          roundsPerGame: draftRoundsPerGame,
          totalRounds: draftRounds,
          targetScore: draftTargetScore,
          allowSpectators: draftSpectators,
          autoStart: draftAutoStart,
          voteNextGame: draftVoteNext,
          voiceEnabled: draftVoice,
          selectedGames: draftGames,
        }),
      });
      onStateUpdated(next);
      setShowSettings(false);
      showToast('Configuración actualizada.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleKick = async (targetUserId: string) => {
    try {
      await apiFetch(`/api/party/rooms/${room.id}/kick`, {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      const refreshed = await apiFetch<PartyRoomStateResponse>(`/api/party/rooms/${room.id}`);
      onStateUpdated(refreshed);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo expulsar.', 'error');
    }
  };

  const handleMuteVoice = async (targetUserId: string, nextMuted: boolean) => {
    try {
      await apiFetch(`/api/party/rooms/${room.id}/mute`, {
        method: 'POST',
        body: JSON.stringify({ targetUserId, muted: nextMuted }),
      });
      const refreshed = await apiFetch<PartyRoomStateResponse>(`/api/party/rooms/${room.id}`);
      onStateUpdated(refreshed);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error de moderación de voz.', 'error');
    }
  };

  const handleJoinVoice = () => {
    void voice.joinCall({
      roomId: partyVoiceRoomId,
      roomName: `Party · ${room.name}`,
      subjectLabel: room.code,
      allowVoice: room.voiceEnabled && myRole !== 'SPECTATOR',
      voiceMutedByMod: Boolean(me?.mutedByMod),
      initialPeers: mergedVoicePeers,
    });
  };

  const handleChatChange = (val: string) => {
    setChatInput(val);
    if (!onSendTyping) return;
    if (val.trim()) {
      onSendTyping(true);
      if (typingIdleTimerRef.current) clearTimeout(typingIdleTimerRef.current);
      typingIdleTimerRef.current = setTimeout(() => {
        onSendTyping(false);
      }, 2000);
    } else {
      onSendTyping(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || sendingChat) return;
    setSendingChat(true);
    onSendTyping?.(false);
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

  const canStart = players.length >= room.minPlayers;

  return (
    <div className="space-y-6">
      {/* Lobby Header */}
      <div className="ms-surface rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
            <span>{room.visibility === 'PUBLIC' ? 'Sala Pública' : 'Sala Privada'}</span>
            <span>·</span>
            <span className="tabular-nums">
              {players.length}/{room.maxPlayers} jugadores (mín. {room.minPlayers})
            </span>
            <span>·</span>
            <span>{room.roundsPerGame || 3} rondas/juego · {room.totalRounds} totales</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <span
                className={`w-2 h-2 rounded-full ${
                  wsConnected ? 'bg-emerald-500' : 'bg-amber-400'
                }`}
              />
              {wsConnected ? 'En vivo' : 'Sincronizado'}
            </span>
          </div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {room.name}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Juegos activos:{' '}
            {room.selectedGames
              .map((id) => games.find((g) => g.id === id)?.shortTitle || id)
              .join(' · ')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copyCode}
            className="ms-surface-inset rounded-2xl px-4 py-2.5 min-h-[44px] text-xs font-mono font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2"
          >
            <span>Código: {room.code}</span>
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-blue-600" />}
          </button>

          {isHost && (
            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              className="ms-surface-inset rounded-2xl px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <Settings2 className="w-4 h-4" />
              <span>Ajustes</span>
            </button>
          )}

          {quickSwitchEnabled && onTriggerQuickSwitch && (
            <div className="inline-flex items-center rounded-2xl ms-surface-inset overflow-hidden">
              <button
                type="button"
                onClick={onTriggerQuickSwitch}
                title={`Vista rápida (${quickSwitchShortcut})`}
                className="px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-slate-800/70 inline-flex items-center gap-1.5"
              >
                <EyeOff className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span className="hidden sm:inline">Vista rápida</span>
              </button>
              {onOpenQuickSwitchSettings && (
                <button
                  type="button"
                  onClick={onOpenQuickSwitchSettings}
                  title="Configurar atajo de Vista rápida"
                  aria-label="Configurar atajo de Vista rápida"
                  className="px-2.5 py-2.5 min-h-[44px] border-l border-slate-200/70 dark:border-white/10 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-300"
                >
                  <Keyboard className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={handleLeave}
            className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            <span>Salir</span>
          </button>
        </div>
      </div>

      {/* Host Settings Panel */}
      {isHost && showSettings && (
        <div className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Configuración de la sala
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Nombre</span>
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                className="w-full rounded-xl ms-surface-inset px-3 py-2 min-h-[40px] text-xs"
              />
            </label>
            <Select
              label="Visibilidad"
              value={draftVisibility}
              onChange={(val) => setDraftVisibility(val as 'PUBLIC' | 'PRIVATE')}
              options={[
                { value: 'PRIVATE', label: 'Privada (mín. 2)' },
                { value: 'PUBLIC', label: 'Pública (mín. 3)' },
              ]}
            />
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Máximo jugadores</span>
              <input
                type="number"
                min={2}
                max={8}
                value={draftMaxPlayers}
                onChange={(e) => setDraftMaxPlayers(Number(e.target.value))}
                className="w-full rounded-xl ms-surface-inset px-3 py-2 min-h-[40px] text-xs tabular-nums"
              />
            </label>
            <Select
              label="Rondas por juego"
              value={String(draftRoundsPerGame)}
              onChange={(val) => setDraftRoundsPerGame(Number(val))}
              options={[2, 3, 4, 5].map((n) => ({
                value: String(n),
                label: `${n} rondas por juego`,
              }))}
            />
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Rondas totales (1–12)</span>
              <input
                type="number"
                min={1}
                max={12}
                value={draftRounds}
                onChange={(e) => setDraftRounds(Number(e.target.value))}
                className="w-full rounded-xl ms-surface-inset px-3 py-2 min-h-[40px] text-xs tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Duración ronda (seg)</span>
              <input
                type="number"
                min={30}
                max={180}
                step={15}
                value={draftDuration}
                onChange={(e) => setDraftDuration(Number(e.target.value))}
                className="w-full rounded-xl ms-surface-inset px-3 py-2 min-h-[40px] text-xs tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Puntuación objetivo (0 = libre)</span>
              <input
                type="number"
                min={0}
                max={5000}
                step={100}
                value={draftTargetScore}
                onChange={(e) => setDraftTargetScore(Number(e.target.value))}
                className="w-full rounded-xl ms-surface-inset px-3 py-2 min-h-[40px] text-xs tabular-nums"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-3 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={draftSpectators} onChange={(e) => setDraftSpectators(e.target.checked)} />
              <span>Permitir espectadores</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={draftAutoStart} onChange={(e) => setDraftAutoStart(e.target.checked)} />
              <span>Inicio automático si todos están listos</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={draftVoteNext} onChange={(e) => setDraftVoteNext(e.target.checked)} />
              <span>Elegir siguiente juego tras cada bloque</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={draftVoice} onChange={(e) => setDraftVoice(e.target.checked)} />
              <span>Voz opcional WebRTC habilitada</span>
            </label>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Minijuegos incluidos</p>
            <div className="flex flex-wrap gap-2">
              {games.map((g) => {
                const selected = draftGames.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() =>
                      setDraftGames((prev) =>
                        prev.includes(g.id) ? prev.filter((id) => id !== g.id) : [...prev, g.id]
                      )
                    }
                    className={`rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-semibold ${
                      selected
                        ? 'liquid-btn-primary text-white'
                        : 'ms-surface-inset text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {g.title}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowSettings(false)}
              className="ms-surface-inset rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveSettings}
              className="liquid-btn-primary rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold"
            >
              Guardar cambios
            </button>
          </div>
        </div>
      )}

      {/* Main Lobby Grid: Players + Live Voice/Chat */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Participantes en sala ({players.length}/{room.maxPlayers})
              </h3>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {room.voiceEnabled ? 'Voz WebRTC opcional activa' : 'Solo chat de texto'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {players.map((p) => {
              const isOnline =
                onlineSet.size > 0
                  ? onlineSet.has(p.userId) || p.userId === myUserId
                  : p.isConnected;
              const vp = mergedVoicePeers.find((peer) => peer.userId === p.userId);
              return (
                <div
                  key={p.userId}
                  className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
                    p.isReady
                      ? 'border-emerald-300/80 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/20'
                      : 'border-slate-200/80 dark:border-slate-800 bg-white/75 dark:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative shrink-0">
                      <PartyAvatar2D
                        config={p.avatarConfig}
                        size="sm"
                        isHost={p.userId === room.hostId}
                      />
                      <span
                        title={isOnline ? 'En línea' : 'Reconectando'}
                        className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-slate-900 ${
                          isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate flex items-center gap-1">
                        {p.displayName}
                        {p.userId === myUserId && <span className="text-blue-600">(Tú)</span>}
                        {vp && !vp.muted && vp.speaking && (
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-ping ml-0.5" />
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {p.userId === room.hostId ? (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                            <Crown className="w-3 h-3" /> Anfitrión
                          </span>
                        ) : p.isReady ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Listo</span>
                        ) : (
                          'En espera'
                        )}
                      </p>
                    </div>
                  </div>

                  {isHost && p.userId !== myUserId && (
                    <div className="flex items-center gap-1 shrink-0">
                      {room.voiceEnabled && (
                        <button
                          type="button"
                          title={p.mutedByMod ? 'Permitir voz' : 'Silenciar voz'}
                          onClick={() => handleMuteVoice(p.userId, !p.mutedByMod)}
                          className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {p.mutedByMod ? (
                            <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        title="Expulsar jugador"
                        onClick={() => handleKick(p.userId)}
                        className="rounded-xl p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <UserX className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {spectators.length > 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Espectadores ({spectators.length}): {spectators.map((s) => s.displayName).join(', ')}
            </p>
          )}

          {/* Action Bar */}
          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 dark:border-slate-800">
            {myRole !== 'SPECTATOR' ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleToggleReady}
                className={`rounded-2xl px-5 py-2.5 min-h-[44px] text-xs font-semibold inline-flex items-center gap-2 ${
                  me?.isReady
                    ? 'bg-emerald-600 text-white'
                    : 'ms-surface-inset text-slate-700 dark:text-slate-200'
                }`}
              >
                <Check className="w-4 h-4" />
                <span>{me?.isReady ? 'Estoy listo' : 'Marcar listo'}</span>
              </button>
            ) : (
              <span className="text-xs text-slate-500">Modo espectador activo</span>
            )}

            {isHost ? (
              <button
                type="button"
                disabled={busy || !canStart}
                onClick={handleStart}
                className="liquid-btn-primary rounded-2xl px-6 py-2.5 min-h-[44px] text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50"
              >
                <Play className="w-4 h-4" />
                <span>
                  {canStart
                    ? 'Iniciar partida'
                    : `Faltan ${room.minPlayers - players.length} jugador(es)`}
                </span>
              </button>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Esperando a que {room.hostName} inicie la partida...
              </p>
            )}
          </div>
        </div>

        {/* Lobby Voice & Chat Column */}
        <div className="lg:col-span-4 space-y-4">
          {room.voiceEnabled && (
            <div className="ms-surface rounded-3xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Headphones className="w-4 h-4 text-blue-600" />
                  <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Voz de sala ({mergedVoicePeers.length})
                  </h3>
                </div>
                {myRole !== 'SPECTATOR' && (
                  inThisPartyVoice ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={voice.toggleMute}
                        className={`rounded-xl p-2 min-h-[36px] min-w-[36px] flex items-center justify-center ${
                          voice.muted
                            ? 'bg-rose-600 text-white'
                            : 'ms-surface-inset text-slate-700 dark:text-slate-200'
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
                      onClick={handleJoinVoice}
                      className="liquid-btn-primary rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-semibold"
                    >
                      Unirse a voz
                    </button>
                  )
                )}
              </div>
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
              {mergedVoicePeers.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {mergedVoicePeers.map((vp) => (
                    <span
                      key={vp.userId}
                      className="inline-flex items-center gap-1 rounded-xl bg-white/75 dark:bg-slate-900/60 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                    >
                      {vp.muted ? (
                        <MicOff className="w-3 h-3 text-rose-500" />
                      ) : (
                        <Mic className={`w-3 h-3 ${vp.speaking ? 'text-emerald-500' : 'text-blue-500'}`} />
                      )}
                      {vp.displayName}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Lobby Live Chat */}
          <div className="ms-surface rounded-3xl p-4 flex flex-col h-[320px]">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-600" />
                <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Chat del lobby
                </h3>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto py-2.5 space-y-2 pr-1">
              {chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-2xl px-3 py-2 text-xs ${
                    msg.messageType === 'SYSTEM'
                      ? 'bg-blue-50/70 dark:bg-blue-950/30 text-slate-600 dark:text-slate-300'
                      : 'bg-white/80 dark:bg-slate-900/60 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {msg.messageType === 'CHAT' && (
                    <p className="font-bold text-blue-700 dark:text-blue-300 text-[11px]">
                      {msg.senderName}
                    </p>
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
                placeholder="Saluda o coordina con la sala..."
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
