import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Compass,
  Gamepad2,
  Hash,
  Keyboard,
  Play,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { getSupabaseBrowserClient } from '../../lib/supabase.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { useVoiceCall } from '../../contexts/VoiceCallContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import { PartyAvatar2D } from './PartyAvatar2D.tsx';
import { PartyAvatarCustomizer } from './PartyAvatarCustomizer.tsx';
import { PartyRoomLobby } from './PartyRoomLobby.tsx';
import { PartyMatchWorkspace } from './PartyMatchWorkspace.tsx';
import { PartyQuickSwitchScreen } from './PartyQuickSwitchScreen.tsx';
import { PartyQuickSwitchSettingsModal } from './PartyQuickSwitchSettingsModal.tsx';
import {
  backgroundConnectionManager,
  type PartyConnectionSnapshot,
} from '../../services/activityPersistence/BackgroundConnectionManager.ts';
import { useGlobalActivities } from '../../services/activityPersistence/GlobalActivityManager.tsx';
import {
  isEditableEventTarget,
  loadQuickSwitchSettings,
  matchesQuickSwitchShortcut,
  saveQuickSwitchSettings,
} from './partyQuickSwitchStorage.ts';
import type {
  PartyCatalogGame,
  PartyChatMessageItem,
  PartyDrawStroke,
  PartyGameType,
  PartyProfileStatsResponse,
  PartyPublicRuntimeConfig,
  PartyQuickSwitchSettings,
  PartyRoomStateResponse,
  PartyRoomSummary,
  PartySanctionType,
  PartyVisibility,
} from '../../types/party.ts';

type PartyTab = 'home' | 'catalog' | 'create' | 'join' | 'avatar';

interface PartyBootstrapResponse {
  games: PartyCatalogGame[];
  profileStats: PartyProfileStatsResponse;
  publicRooms: PartyRoomSummary[];
  myRooms: PartyRoomSummary[];
  runtimeConfig?: PartyPublicRuntimeConfig;
  mySanctions?: Array<{
    id: string;
    sanctionType: PartySanctionType;
    reason: string;
    expiresAt: string | null;
  }>;
}

export function PartyHubView({ initialRoomId }: { initialRoomId?: string }) {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const voice = useVoiceCall();
  const { activePartyRoomId } = useGlobalActivities();
  const { activeCall: activeVoiceCall, leaveCall: leaveVoiceCall } = voice;
  const activeVoiceRoomRef = useRef<string | null>(null);
  activeVoiceRoomRef.current = activeVoiceCall?.roomId || null;
  const [tab, setTab] = useState<PartyTab>('home');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<PartyBootstrapResponse | null>(null);
  const [partySnap, setPartySnap] = useState<PartyConnectionSnapshot | null>(
    () => backgroundConnectionManager.getPartyRoom()?.getSnapshot() || null
  );
  const activeRoomState = partySnap?.roomState || null;
  const localStrokes = partySnap?.localStrokes || [];
  const [busyAction, setBusyAction] = useState(false);

  // Quick Switch state
  const [quickSwitchActive, setQuickSwitchActive] = useState(false);
  const [qsSettings, setQsSettings] = useState<PartyQuickSwitchSettings>(() =>
    loadQuickSwitchSettings()
  );
  const [qsModalOpen, setQsModalOpen] = useState(false);

  // Create room form state
  const [roomName, setRoomName] = useState('Sala MyStudent Party');
  const [visibility, setVisibility] = useState<PartyVisibility>('PRIVATE');
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [roundsPerGame, setRoundsPerGame] = useState(3);
  const [totalRounds, setTotalRounds] = useState(6);
  const [roundDurationSec, setRoundDurationSec] = useState(75);
  const [targetScore, setTargetScore] = useState(0);
  const [allowSpectators, setAllowSpectators] = useState(true);
  const [autoStart, setAutoStart] = useState(false);
  const [voteNextGame, setVoteNextGame] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [selectedGames, setSelectedGames] = useState<PartyGameType[]>([
    'IMPOSTOR',
    'DRAW_GUESS',
    'GUESS_PLAYER',
    'GUESS_COUNTRY',
    'MOST_LIKELY',
    'TRUTH_OR_LIE',
  ]);

  // Join by code / matchmaking state
  const [codeInput, setCodeInput] = useState('');
  const [joinAsSpectator, setJoinAsSpectator] = useState(false);
  const [matchGameFilter, setMatchGameFilter] = useState<PartyGameType | ''>('');

  const activeRoomIdRef = useRef<string | null>(null);
  activeRoomIdRef.current = activeRoomState?.room.id || null;

  const setLocalStrokes = useCallback(
    (updater: PartyDrawStroke[] | ((prev: PartyDrawStroke[]) => PartyDrawStroke[])) => {
      backgroundConnectionManager.getPartyRoom()?.setLocalStrokes(updater);
    },
    []
  );

  const applyRoomState = useCallback(
    (next: PartyRoomStateResponse, opts?: { force?: boolean; restoreStrokes?: boolean }) => {
      const uid = profile?.id || next.myUserId || '';
      const session = backgroundConnectionManager.ensurePartyRoom({
        roomId: next.room.id,
        userId: uid,
        displayName: profile?.displayName || 'Estudiante',
        initialState: next,
      });
      session.applyRoomState(next, opts);
      setPartySnap(session.getSnapshot());
    },
    [profile?.displayName, profile?.id]
  );

  const loadBootstrap = useCallback(
    async (opts?: { silent?: boolean }) => {
      try {
        setLoadError(null);
        const res = await apiFetch<PartyBootstrapResponse>('/api/party/bootstrap');
        setData(res);
        if (res.runtimeConfig) {
          setMaxPlayers((prev) => Math.min(prev, res.runtimeConfig!.maxPlayersPerRoom));
          setTotalRounds((prev) => Math.min(prev, res.runtimeConfig!.maxTotalRounds));
          setRoundDurationSec((prev) =>
            Math.min(prev, res.runtimeConfig!.maxRoundDurationSec)
          );
          if (!res.runtimeConfig.voiceEnabled) {
            setVoiceEnabled(false);
          }
          if (res.runtimeConfig.disabledGames.length > 0) {
            const disabledSet = new Set(res.runtimeConfig.disabledGames);
            setSelectedGames((prev) => {
              const filtered = prev.filter((g) => !disabledSet.has(g));
              return filtered.length > 0 ? filtered : prev;
            });
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo cargar MyStudent Party.';
        setLoadError(msg);
        if (!opts?.silent) {
          showToast(msg, 'error');
        }
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  const clearActiveRoom = useCallback(() => {
    const rId = activeRoomIdRef.current || backgroundConnectionManager.getPartyRoom()?.roomId;
    if (rId) {
      backgroundConnectionManager.closePartyRoom(rId, { sendLeave: true });
    }
    setPartySnap(null);
    setQuickSwitchActive(false);
    void loadBootstrap({ silent: true });
  }, [loadBootstrap]);

  const fetchRoomState = useCallback(
    async (
      roomId: string,
      opts?: { stateVersion?: number; reason?: string; force?: boolean; restoreStrokes?: boolean }
    ) => {
      const session = backgroundConnectionManager.getPartyRoom();
      if (session && session.roomId === roomId) {
        await session.fetchRoomState(opts);
        return;
      }
      try {
        const next = await apiFetch<PartyRoomStateResponse>(
          `/api/party/rooms/${encodeURIComponent(roomId)}`
        );
        applyRoomState(next, { force: opts?.force, restoreStrokes: opts?.restoreStrokes });
      } catch {
        // ignore if already left
      }
    },
    [applyRoomState]
  );

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  // Attach to existing persistent Party session or initialRoomId / recovered activePartyRoomId
  const targetRestoreRoomId = initialRoomId || activePartyRoomId || null;
  useEffect(() => {
    const existing = backgroundConnectionManager.getPartyRoom();
    const roomIdToAttach = existing?.roomId || targetRestoreRoomId;
    if (!roomIdToAttach || !profile?.id) return;

    const session = backgroundConnectionManager.ensurePartyRoom({
      roomId: roomIdToAttach,
      userId: profile.id,
      displayName: profile.displayName || 'Estudiante',
    });
    const unsubState = session.subscribeState((nextSnap) => {
      setPartySnap(nextSnap);
      if (nextSnap.kickedReason) {
        showToast(nextSnap.kickedReason, 'error');
        if (activeVoiceRoomRef.current === `party:${roomIdToAttach}`) {
          leaveVoiceCall();
        }
        backgroundConnectionManager.closePartyRoom(roomIdToAttach, { sendLeave: false });
        setPartySnap(null);
        void loadBootstrap({ silent: true });
      }
    });
    const unsubRuntime = session.subscribeRuntime((payload) => {
      void loadBootstrap({ silent: true });
      if (payload?.maintenanceMode === true) {
        showToast(
          String(
            payload.maintenanceMessage || 'MyStudent Party ha entrado en modo mantenimiento.'
          ),
          'info'
        );
      }
    });

    return () => {
      unsubState();
      unsubRuntime();
    };
  }, [targetRestoreRoomId, activeRoomState?.room.id, profile?.id, profile?.displayName, showToast, leaveVoiceCall, loadBootstrap]);

  // Global Hub + Personal User Realtime Subscriptions
  useEffect(() => {
    let cancelled = false;
    let hubTimer: ReturnType<typeof setTimeout> | null = null;
    const channelsToClean: Array<{ unsubscribe: () => void }> = [];

    const scheduleHubRefresh = (delay = 240) => {
      if (hubTimer) clearTimeout(hubTimer);
      hubTimer = setTimeout(() => {
        hubTimer = null;
        if (!cancelled) void loadBootstrap({ silent: true });
      }, delay);
    };

    void getSupabaseBrowserClient().then((sb) => {
      if (!sb || cancelled) return;

      const hubCh = sb.channel('mystudent-party-hub');
      hubCh
        .on('broadcast', { event: 'mystudent_event' }, (msg) => {
          const evt = msg?.payload as { type?: string; payload?: Record<string, unknown> } | undefined;
          if (!evt?.type) return;
          if (evt.type === 'party:runtime_updated') {
            scheduleHubRefresh(120);
            if (evt.payload?.maintenanceMode === true) {
              showToast(
                String(
                  evt.payload.maintenanceMessage ||
                    'MyStudent Party ha entrado en modo mantenimiento.'
                ),
                'info'
              );
            }
          } else if (evt.type === 'party:hub_room_updated') {
            scheduleHubRefresh(220);
          }
        })
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'party_rooms' },
          () => scheduleHubRefresh(300)
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'party_global_config' },
          () => scheduleHubRefresh(180)
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'party_game_configs' },
          () => scheduleHubRefresh(180)
        )
        .subscribe();
      channelsToClean.push(hubCh);

      if (profile?.id) {
        const userCh = sb.channel(`mystudent-user:${profile.id}`);
        userCh
          .on('broadcast', { event: 'mystudent_event' }, (msg) => {
            const evt = msg?.payload as { type?: string; payload?: Record<string, unknown> } | undefined;
            if (!evt?.type) return;
            if (evt.type === 'party:profile_updated') {
              scheduleHubRefresh(160);
            } else if (evt.type === 'party:sanctions_updated') {
              scheduleHubRefresh(120);
              showToast('Tu estado de moderación en Party ha sido actualizado.', 'info');
            } else if (
              evt.type === 'room:kicked' &&
              activeRoomIdRef.current &&
              String(evt.payload?.roomId || '') === `party:${activeRoomIdRef.current}`
            ) {
              showToast(
                String(evt.payload?.reason || 'Has sido retirado de la sala.'),
                'error'
              );
              if (activeVoiceRoomRef.current === `party:${activeRoomIdRef.current}`) {
                leaveVoiceCall();
              }
              clearActiveRoom();
            }
          })
          .subscribe();
        channelsToClean.push(userCh);
      }
    });

    return () => {
      cancelled = true;
      if (hubTimer) clearTimeout(hubTimer);
      for (const ch of channelsToClean) {
        try {
          ch.unsubscribe();
        } catch {
          // ignore
        }
      }
    };
  }, [clearActiveRoom, leaveVoiceCall, loadBootstrap, profile?.id, showToast]);

  const quickSwitchFeatureEnabled = data?.runtimeConfig?.quickSwitchEnabled !== false;
  const activePartyVoiceRoomId = activeRoomState ? `party:${activeRoomState.room.id}` : '';
  const inThisPartyVoice = Boolean(
    activeRoomState && voice.activeCall?.roomId === activePartyVoiceRoomId
  );

  // Single persistent Room Realtime connection maintained by BackgroundConnectionManager
  const wsConnected = partySnap?.wsConnected ?? false;
  const onlineUserIds = partySnap?.onlineUserIds ?? [];
  const voicePeers = partySnap?.voicePeers ?? [];
  const typingUsers = partySnap?.typingUsers ?? [];

  useEffect(() => {
    const session = backgroundConnectionManager.getPartyRoom();
    if (!session) return;
    session.updateVoiceMeta({
      userId: profile?.id,
      displayName: profile?.displayName || 'Estudiante',
      inVoice: inThisPartyVoice,
      muted: voice.muted,
      speaking: voice.localSpeaking,
    });
  }, [activeRoomState?.room.id, profile?.id, profile?.displayName, inThisPartyVoice, voice.muted, voice.localSpeaking]);

  const sendTyping = useCallback((isTyping: boolean) => {
    return backgroundConnectionManager.getPartyRoom()?.sendTyping(isTyping) ?? false;
  }, []);

  const sendDrawStroke = useCallback((roundId: string, stroke: PartyDrawStroke) => {
    return backgroundConnectionManager.getPartyRoom()?.sendDrawStroke(roundId, stroke) ?? false;
  }, []);

  const sendDrawAction = useCallback((roundId: string, action: 'undo' | 'clear') => {
    return backgroundConnectionManager.getPartyRoom()?.sendDrawAction(roundId, action) ?? false;
  }, []);

  const toggleQuickSwitch = useCallback(
    (forceState?: boolean) => {
      if (!activeRoomState || !quickSwitchFeatureEnabled) {
        setQuickSwitchActive(false);
        return;
      }
      setQuickSwitchActive((prev) => {
        const next = typeof forceState === 'boolean' ? forceState : !prev;
        if (next && qsSettings.muteVoiceOnSwitch && inThisPartyVoice && !voice.muted) {
          voice.setMuted(true);
        }
        if (!next && prev && activeRoomIdRef.current) {
          void fetchRoomState(activeRoomIdRef.current, { force: true, restoreStrokes: true });
        }
        return next;
      });
    },
    [
      activeRoomState,
      fetchRoomState,
      inThisPartyVoice,
      qsSettings.muteVoiceOnSwitch,
      quickSwitchFeatureEnabled,
      voice,
    ]
  );

  // Clear Quick Switch if leaving room
  useEffect(() => {
    if (!activeRoomState) {
      setQuickSwitchActive(false);
    }
  }, [activeRoomState]);

  // Notify AppShell and FloatingVoiceWidget so they mask Party metadata cleanly
  useEffect(() => {
    const active = Boolean(activeRoomState && quickSwitchActive);
    window.dispatchEvent(
      new CustomEvent('mystudent:party-quick-switch', { detail: { active } })
    );

    const activity = activeRoomState
      ? active
        ? `En MyStudent Party (${activeRoomState.room.code}) · Vista rápida activa`
        : activeRoomState.activeRound
        ? `Jugando ${activeRoomState.activeRound.gameType} (${activeRoomState.room.code})`
        : `En lobby Party (${activeRoomState.room.code})`
      : 'Explorando salas de MyStudent Party';
    const roomContext = activeRoomState ? `Party:${activeRoomState.room.code}` : '';
    window.dispatchEvent(
      new CustomEvent('mystudent:activity-hint', { detail: { activity, roomContext } })
    );

    return () => {
      window.dispatchEvent(
        new CustomEvent('mystudent:party-quick-switch', { detail: { active: false } })
      );
    };
  }, [activeRoomState, quickSwitchActive]);

  // Keyboard shortcut listener (only inside active room/match and never while typing)
  useEffect(() => {
    if (!activeRoomState || !quickSwitchFeatureEnabled || qsModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableEventTarget(e.target)) return;
      if (matchesQuickSwitchShortcut(e, qsSettings.shortcut)) {
        e.preventDefault();
        e.stopPropagation();
        toggleQuickSwitch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeRoomState, qsModalOpen, qsSettings.shortcut, quickSwitchFeatureEnabled, toggleQuickSwitch]);

  const handleEnterRoom = async (params: { roomId?: string; code?: string; asSpectator?: boolean }) => {
    setBusyAction(true);
    try {
      const roomState = await apiFetch<PartyRoomStateResponse>('/api/party/rooms/join', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      applyRoomState(roomState, { force: true, restoreStrokes: true });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No te pudiste unir a la sala.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleQuickMatchmake = async (preferredGame?: PartyGameType) => {
    setBusyAction(true);
    try {
      const res = await apiFetch<{ matchedExisting: boolean; state: PartyRoomStateResponse }>(
        '/api/party/matchmake',
        {
          method: 'POST',
          body: JSON.stringify({ preferredGame: preferredGame || undefined, autoCreate: true }),
        }
      );
      showToast(
        res.matchedExisting
          ? '¡Te uniste a una sala pública activa!'
          : 'Sala pública creada. Invita o espera a más jugadores.',
        'success'
      );
      applyRoomState(res.state, { force: true, restoreStrokes: true });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al buscar partida.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedGames.length === 0) {
      showToast('Selecciona al menos un minijuego.', 'error');
      return;
    }
    setBusyAction(true);
    try {
      const state = await apiFetch<PartyRoomStateResponse>('/api/party/rooms', {
        method: 'POST',
        body: JSON.stringify({
          name: roomName,
          visibility,
          maxPlayers,
          roundsPerGame,
          totalRounds,
          roundDurationSec,
          targetScore,
          allowSpectators,
          autoStart,
          voteNextGame,
          voiceEnabled,
          selectedGames,
        }),
      });
      applyRoomState(state, { force: true, restoreStrokes: true });
      showToast(`Sala creada · Código ${state.room.code}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la sala.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  if (loading) {
    return <LoadingState rows={4} variant="workspace" label="Cargando MyStudent Party..." />;
  }

  if (loadError || !data) {
    return (
      <div className="ms-surface rounded-3xl p-6 sm:p-8 text-center max-w-xl mx-auto space-y-4 my-8">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 mx-auto flex items-center justify-center">
          <AlertTriangle className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            No se pudo iniciar MyStudent Party
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {loadError || 'Ocurrió un error al cargar la configuración de salas y minijuegos.'}
          </p>
        </div>
        <div className="pt-2 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadBootstrap();
            }}
            className="liquid-btn-primary px-5 py-2.5 rounded-xl text-xs font-semibold text-white shadow-sm"
          >
            Reintentar conexión
          </button>
        </div>
      </div>
    );
  }

  // If currently inside a room, keep Lobby/Match mounted so Quick Switch never breaks WS, canvas, or timers
  if (activeRoomState) {
    return (
      <>
        {quickSwitchActive && quickSwitchFeatureEnabled && (
          <PartyQuickSwitchScreen
            settings={qsSettings}
            inActiveVoice={inThisPartyVoice}
            voiceMuted={voice.muted}
            onToggleVoiceMute={() => voice.toggleMute()}
            onReturn={() => toggleQuickSwitch(false)}
          />
        )}

        <div className={quickSwitchActive ? 'hidden' : ''} aria-hidden={quickSwitchActive}>
          {activeRoomState.room.status === 'LOBBY' ? (
            <PartyRoomLobby
              state={activeRoomState}
              games={data.games}
              wsConnected={wsConnected}
              onlineUserIds={onlineUserIds}
              voicePeers={voicePeers}
              typingUsers={typingUsers}
              onSendTyping={sendTyping}
              onStateUpdated={(next) => applyRoomState(next)}
              onLeftRoom={clearActiveRoom}
              quickSwitchEnabled={quickSwitchFeatureEnabled}
              quickSwitchShortcut={qsSettings.shortcut}
              onTriggerQuickSwitch={() => toggleQuickSwitch(true)}
              onOpenQuickSwitchSettings={() => setQsModalOpen(true)}
            />
          ) : (
            <PartyMatchWorkspace
              state={activeRoomState}
              games={data.games}
              wsConnected={wsConnected}
              onlineUserIds={onlineUserIds}
              voicePeers={voicePeers}
              typingUsers={typingUsers}
              localStrokes={localStrokes}
              setLocalStrokes={setLocalStrokes}
              sendTyping={sendTyping}
              sendDrawStroke={sendDrawStroke}
              sendDrawAction={sendDrawAction}
              onCatchUpSync={() => {
                void fetchRoomState(activeRoomState.room.id, { force: true, restoreStrokes: true });
              }}
              onRefreshState={(next) => applyRoomState(next)}
              onLeftRoom={clearActiveRoom}
              quickSwitchEnabled={quickSwitchFeatureEnabled}
              quickSwitchShortcut={qsSettings.shortcut}
              onTriggerQuickSwitch={() => toggleQuickSwitch(true)}
              onOpenQuickSwitchSettings={() => setQsModalOpen(true)}
            />
          )}
        </div>

        <PartyQuickSwitchSettingsModal
          open={qsModalOpen}
          settings={qsSettings}
          onClose={() => setQsModalOpen(false)}
          onSave={(next) => {
            setQsSettings(next);
            saveQuickSwitchSettings(next);
            showToast(`Vista rápida configurada (${next.shortcut}).`, 'success');
          }}
        />
      </>
    );
  }

  const runtimeConfig = data.runtimeConfig;
  const disabledGameSet = new Set(runtimeConfig?.disabledGames || []);
  const activeSanctions = data.mySanctions || [];
  const partySuspended = activeSanctions.find((s) => s.sanctionType === 'PARTY_SUSPENSION');

  const tabs: Array<{ id: PartyTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Inicio Party', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'catalog', label: '6 Minijuegos', icon: <Gamepad2 className="w-3.5 h-3.5" /> },
    { id: 'create', label: 'Crear Sala', icon: <Plus className="w-3.5 h-3.5" /> },
    { id: 'join', label: 'Código / Buscar', icon: <Compass className="w-3.5 h-3.5" /> },
    { id: 'avatar', label: 'Avatar y Ranking', icon: <User className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-6">
      {runtimeConfig?.maintenanceMode && (
        <div className="rounded-3xl border border-amber-300/80 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/40 px-5 py-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 dark:text-amber-100 space-y-0.5">
            <p className="font-bold">Modo mantenimiento de MyStudent Party</p>
            <p>{runtimeConfig.maintenanceMessage}</p>
          </div>
        </div>
      )}

      {activeSanctions.length > 0 && (
        <div className="rounded-3xl border border-rose-300/80 dark:border-rose-900 bg-rose-50/85 dark:bg-rose-950/35 px-5 py-4 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="text-xs text-rose-900 dark:text-rose-100 space-y-1">
            <p className="font-bold">
              {partySuspended
                ? 'Tu acceso a MyStudent Party está suspendido temporalmente'
                : 'Aviso de moderación activo en tu cuenta Party'}
            </p>
            {activeSanctions.map((s) => (
              <p key={s.id}>
                <strong>{s.sanctionType}:</strong> {s.reason}
                {s.expiresAt ? ` (hasta ${new Date(s.expiresAt).toLocaleString('es-ES')})` : ''}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Top Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ms-border-subtle)] pb-1">
        <nav
          aria-label="Secciones de MyStudent Party"
          className="flex items-center gap-6 overflow-x-auto"
        >
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative inline-flex items-center gap-2 pb-3 pt-1 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-[var(--ms-text)]'
                    : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--ms-electric)]" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {quickSwitchFeatureEnabled && (
            <button
              type="button"
              onClick={() => setQsModalOpen(true)}
              title="Configurar atajo de Vista rápida"
              className="ms-surface-inset rounded-2xl px-3.5 py-2 min-h-[42px] inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <Keyboard className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span className="hidden sm:inline">Vista rápida ({qsSettings.shortcut})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setTab('avatar')}
            className="ms-surface-inset rounded-2xl px-3 py-1.5 min-h-[42px] inline-flex items-center gap-2.5 shrink-0"
          >
            <PartyAvatar2D config={data.profileStats.avatarConfig} size="xs" />
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
              {data.profileStats.totalWins}V · {data.profileStats.totalPoints} pts
            </span>
          </button>
        </div>
      </div>

      {/* TAB 1: HOME */}
      {tab === 'home' && (
        <div className="space-y-6">
          <div className="ms-surface rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                MyStudent Party · Multijugador Online (hasta 8 jugadores)
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
                Minijuegos sociales en vivo con tus amigos y compañeros
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Juega a Impostor, Dibuja y Adivina, Adivina el Jugador, Adivina el País, Quién es Más Probable y Verdad o Mentira con salas privadas, emparejamiento público, avatar 2D y recompensas reales.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5 shrink-0">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleQuickMatchmake()}
                className="liquid-btn-primary rounded-2xl px-5 py-3 min-h-[44px] text-xs font-bold inline-flex items-center gap-2"
              >
                <Search className="w-4 h-4" />
                <span>Buscar partida</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('create')}
                className="ms-surface-inset rounded-2xl px-5 py-3 min-h-[44px] text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4 text-blue-600" />
                <span>Crear sala</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('join')}
                className="ms-surface-inset rounded-2xl px-4 py-3 min-h-[44px] text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2"
              >
                <Hash className="w-4 h-4 text-blue-600" />
                <span>Tengo código</span>
              </button>
            </div>
          </div>

          {/* My Active Rooms */}
          {data.myRooms.length > 0 && (
            <div className="space-y-3">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Tus salas activas
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {data.myRooms.map((r) => (
                  <RoomCard
                    key={r.id}
                    room={r}
                    busy={busyAction}
                    onJoin={(asSpec) => void handleEnterRoom({ roomId: r.id, asSpectator: asSpec })}
                  />
                ))}
              </div>
            </div>
          )}

          {/* 6 Minigames Preview */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Los 6 minijuegos disponibles
              </h2>
              <button
                type="button"
                onClick={() => setTab('catalog')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Ver reglas completas
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {data.games.map((g) => {
                const disabled = disabledGameSet.has(g.id);
                return (
                  <div
                    key={g.id}
                    className={`ms-surface rounded-3xl overflow-hidden flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5 ${
                      disabled ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="h-1.5 w-full" style={{ backgroundColor: g.accentHex || '#2563EB' }} />
                    <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-1.5">
                        <p
                          className="text-[11px] font-bold uppercase tracking-wider"
                          style={{ color: g.accentHex || '#2563EB' }}
                        >
                          {g.durationHint} · {g.minPlayersLabel}
                        </p>
                        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                          {g.title}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {g.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={
                          busyAction ||
                          disabled ||
                          Boolean(runtimeConfig?.maintenanceMode) ||
                          Boolean(partySuspended)
                        }
                        onClick={() => void handleQuickMatchmake(g.id)}
                        className="ms-surface-inset rounded-2xl px-4 py-2 min-h-[40px] text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{disabled ? 'Desactivado temporalmente' : `Jugar ${g.shortTitle}`}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Public Rooms Preview */}
          <div className="space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Salas públicas abiertas ({data.publicRooms.length})
            </h2>
            {data.publicRooms.length === 0 ? (
              <div className="ms-surface rounded-3xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No hay salas públicas abiertas ahora mismo. Pulsa «Buscar partida» o crea la primera.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {data.publicRooms.map((r) => (
                  <RoomCard
                    key={r.id}
                    room={r}
                    busy={busyAction}
                    onJoin={(asSpec) => void handleEnterRoom({ roomId: r.id, asSpectator: asSpec })}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: 6-GAME CATALOG */}
      {tab === 'catalog' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.games.map((g) => (
            <div key={g.id} className="ms-surface rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    {g.subtitle}
                  </p>
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    {g.title}
                  </h2>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{g.description}</p>
                <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                  {g.rules.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800">
                <span className="text-[11px] text-slate-500">
                  {g.minPlayersLabel} · {g.durationHint}
                </span>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => {
                    setSelectedGames([g.id]);
                    setTab('create');
                  }}
                  className="liquid-btn-primary rounded-xl px-4 py-2 min-h-[38px] text-xs font-semibold"
                >
                  Crear sala de {g.shortTitle}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: CREATE ROOM */}
      {tab === 'create' && (
        <form onSubmit={handleCreateRoom} className="ms-surface rounded-3xl p-5 sm:p-6 max-w-3xl space-y-5">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Crear nueva sala MyStudent Party
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Las salas públicas requieren mínimo 3 jugadores para iniciar; las privadas permiten desde 2. Máximo 8 jugadores.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Nombre de la sala</span>
              <input
                type="text"
                maxLength={48}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                className="w-full rounded-2xl ms-surface-inset px-4 py-2.5 min-h-[44px] text-sm"
              />
            </label>
            <Select
              label="Tipo de sala"
              value={visibility}
              onChange={(val) => setVisibility(val as PartyVisibility)}
              options={[
                { value: 'PRIVATE', label: 'Privada (con código · mín. 2 jugadores)' },
                { value: 'PUBLIC', label: 'Pública (matchmaking · mín. 3 jugadores)' },
              ]}
            />
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Máximo jugadores (2–8)</span>
              <input
                type="number"
                min={visibility === 'PUBLIC' ? 3 : 2}
                max={8}
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
                className="w-full rounded-2xl ms-surface-inset px-4 py-2.5 min-h-[44px] text-sm tabular-nums"
              />
            </label>
            <Select
              label="Rondas seguidas por juego"
              value={String(roundsPerGame)}
              onChange={(val) => {
                const nextRpg = Number(val);
                setRoundsPerGame(nextRpg);
                const maxR = data?.runtimeConfig?.maxTotalRounds || 12;
                setTotalRounds(Math.min(maxR, Math.max(nextRpg, nextRpg * 2)));
              }}
              options={[2, 3, 4, 5].map((n) => ({
                value: String(n),
                label: `${n} rondas seguidas antes de cambiar`,
              }))}
            />
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Total de rondas de la partida ({Math.max(1, Math.ceil(totalRounds / roundsPerGame))} juegos)
              </span>
              <input
                type="number"
                min={1}
                max={data?.runtimeConfig?.maxTotalRounds || 12}
                value={totalRounds}
                onChange={(e) => setTotalRounds(Number(e.target.value))}
                className="w-full rounded-2xl ms-surface-inset px-4 py-2.5 min-h-[44px] text-sm tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Duración por ronda (seg)</span>
              <input
                type="number"
                min={30}
                max={180}
                step={15}
                value={roundDurationSec}
                onChange={(e) => setRoundDurationSec(Number(e.target.value))}
                className="w-full rounded-2xl ms-surface-inset px-4 py-2.5 min-h-[44px] text-sm tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Puntos para ganar (0 = solo por rondas)</span>
              <input
                type="number"
                min={0}
                max={5000}
                step={100}
                value={targetScore}
                onChange={(e) => setTargetScore(Number(e.target.value))}
                className="w-full rounded-2xl ms-surface-inset px-4 py-2.5 min-h-[44px] text-sm tabular-nums"
              />
            </label>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Minijuegos de la partida
            </p>
            <div className="flex flex-wrap gap-2">
              {data.games.map((g) => {
                const active = selectedGames.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() =>
                      setSelectedGames((prev) =>
                        prev.includes(g.id) ? prev.filter((id) => id !== g.id) : [...prev, g.id]
                      )
                    }
                    className={`rounded-2xl px-4 py-2 min-h-[40px] text-xs font-semibold ${
                      active
                        ? 'liquid-btn-primary text-white'
                        : 'ms-surface-inset text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {g.title}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-200">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={allowSpectators} onChange={(e) => setAllowSpectators(e.target.checked)} />
              <span>Admitir espectadores</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={autoStart} onChange={(e) => setAutoStart(e.target.checked)} />
              <span>Inicio automático si todos listos</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={voteNextGame} onChange={(e) => setVoteNextGame(e.target.checked)} />
              <span>Elegir el siguiente juego al terminar cada bloque</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={voiceEnabled} onChange={(e) => setVoiceEnabled(e.target.checked)} />
              <span>Activar voz WebRTC opcional</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={busyAction}
            className="liquid-btn-primary rounded-2xl px-6 py-3 min-h-[44px] text-xs font-bold inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>{busyAction ? 'Creando...' : 'Crear sala y entrar al lobby'}</span>
          </button>
        </form>
      )}

      {/* TAB 4: JOIN BY CODE & PUBLIC MATCHMAKING */}
      {tab === 'join' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Entrar con código de sala
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Introduce el código de 6 caracteres compartido por el anfitrión.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!codeInput.trim()) return;
                void handleEnterRoom({ code: codeInput.trim().toUpperCase(), asSpectator: joinAsSpectator });
              }}
              className="space-y-3"
            >
              <input
                type="text"
                maxLength={8}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="EJ: A7K9P2"
                className="w-full rounded-2xl ms-surface-inset px-4 py-3 min-h-[48px] font-mono text-base font-bold tracking-widest uppercase"
              />
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={joinAsSpectator}
                  onChange={(e) => setJoinAsSpectator(e.target.checked)}
                />
                <span>Unirme como espectador (si la sala lo permite)</span>
              </label>
              <div>
                <button
                  type="submit"
                  disabled={busyAction || !codeInput.trim()}
                  className="liquid-btn-primary rounded-2xl px-6 py-2.5 min-h-[44px] text-xs font-bold disabled:opacity-50"
                >
                  Unirse por código
                </button>
              </div>
            </form>
          </div>

          <div className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Emparejamiento público automático
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Filtra por minijuego favorito o busca cualquier sala pública con plazas disponibles.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="flex-1">
                <Select
                  value={matchGameFilter}
                  onChange={(val) => setMatchGameFilter(val as PartyGameType | '')}
                  options={[
                    { value: '', label: 'Cualquier minijuego' },
                    ...data.games.map((g) => ({ value: g.id, label: g.title })),
                  ]}
                />
              </div>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleQuickMatchmake(matchGameFilter || undefined)}
                className="liquid-btn-primary rounded-2xl px-5 py-2.5 min-h-[44px] text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <Search className="w-4 h-4" />
                <span>Buscar partida</span>
              </button>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto pt-2">
              {data.publicRooms.map((r) => (
                <RoomCard
                  key={r.id}
                  room={r}
                  busy={busyAction}
                  onJoin={(asSpec) => void handleEnterRoom({ roomId: r.id, asSpectator: asSpec })}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: AVATAR 2D & RANKINGS */}
      {tab === 'avatar' && (
        <PartyAvatarCustomizer
          profileStats={data.profileStats}
          onUpdated={() => void loadBootstrap({ silent: true })}
        />
      )}

      <PartyQuickSwitchSettingsModal
        open={qsModalOpen}
        settings={qsSettings}
        onClose={() => setQsModalOpen(false)}
        onSave={(next) => {
          setQsSettings(next);
          saveQuickSwitchSettings(next);
          showToast(`Vista rápida configurada (${next.shortcut}).`, 'success');
        }}
      />
    </div>
  );
}

function RoomCard({
  room,
  busy,
  onJoin,
}: {
  room: PartyRoomSummary;
  busy: boolean;
  onJoin: (asSpectator: boolean) => void;
}) {
  const inGame = room.status !== 'LOBBY';
  return (
    <div className="ms-surface rounded-2xl p-4 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
          {room.visibility === 'PUBLIC' ? 'Pública' : 'Privada'} · Código {room.code}
        </p>
        <p className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
          {room.name}
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
          <Users className="w-3 h-3 inline mr-1" />
          {room.playerCount}/{room.maxPlayers} · Host: {room.hostName}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {inGame && room.allowSpectators ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onJoin(true)}
            className="ms-surface-inset rounded-xl px-3.5 py-2 min-h-[38px] text-xs font-semibold text-blue-700 dark:text-blue-300"
          >
            Ver
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => onJoin(false)}
            className="liquid-btn-primary rounded-xl px-4 py-2 min-h-[38px] text-xs font-semibold"
          >
            Entrar
          </button>
        )}
      </div>
    </div>
  );
}
