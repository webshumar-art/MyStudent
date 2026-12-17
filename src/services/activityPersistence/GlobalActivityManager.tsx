import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth, registerLogoutHook } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { useVoiceCall } from '../../contexts/VoiceCallContext.tsx';
import { useGlobalAudio } from '../../contexts/GlobalAudioContext.tsx';
import { playUiSfx } from '../sfx.ts';
import type { AnyAppRoute, StudySession } from '../../types/mystudent.ts';
import {
  formatDurationMs,
  makeAudioPlayerActivityKey,
  makeHideSeekActivityKey,
  makePartyActivityKey,
  makeQuizArenaActivityKey,
  makeStudyRoomActivityKey,
  makeStudySessionActivityKey,
  makeTimerActivityKey,
  makeVoiceAiActivityKey,
  makeVoiceCallActivityKey,
  sortActivitiesForDisplay,
  type PersistentActivityItem,
  type PersistentStudySessionState,
  type PersistentTimerState,
  type TimerMode,
} from './ActivityRegistry.ts';
import {
  advanceTimerIfElapsed,
  clearLocalActivitiesCache,
  computeStudySessionElapsedSeconds,
  computeTimerElapsedMs,
  computeTimerRemainingMs,
  createInitialTimerState,
  deleteActivityFromServer,
  pauseTimerState,
  resumeTimerState,
  sendActivitiesHeartbeat,
  sendLogoutCleanupToServer,
  upsertActivityOnServer,
  writeLocalActivitiesCache,
} from './PersistentActivityState.ts';
import { globalSessionManager } from './GlobalSessionManager.ts';
import {
  backgroundConnectionManager,
  type HideSeekConnectionSnapshot,
  type PartyConnectionSnapshot,
  type StudyRoomConnectionSnapshot,
} from './BackgroundConnectionManager.ts';
import { activityRecoveryManager } from './ActivityRecoveryManager.ts';

interface VoiceAiRuntimeSnapshot {
  active: boolean;
  uiState: string;
  elapsedSeconds: number;
  isMinimized: boolean;
  route?: string;
}

interface GlobalActivityContextValue {
  ready: boolean;
  activities: PersistentActivityItem[];
  serverSkewMs: number;
  activeStudySession: PersistentStudySessionState | null;
  timers: Record<TimerMode, PersistentTimerState | null>;
  activeStudyRoomIds: string[];
  activePartyRoomId: string | null;
  activeQuizArenaRoomId: string | null;
  lastFocusedStudyRoomId: string | null;
  setLastFocusedStudyRoomId: (roomId: string | null) => void;

  // Navigation & general control
  openActivity: (activity: PersistentActivityItem) => void;
  stopActivity: (activity: PersistentActivityItem) => Promise<void>;

  // Study Session global actions (synced with /api/study + DB)
  syncStudySessionFromServer: (session: StudySession | null) => void;
  startStudySession: (opts: { subjectId?: string; description?: string }) => Promise<StudySession | null>;
  pauseStudySession: () => Promise<StudySession | null>;
  resumeStudySession: () => Promise<StudySession | null>;
  finishStudySession: () => Promise<StudySession | null>;

  // Persistent Timers (Pomodoro / Countdown / Stopwatch)
  startTimer: (
    mode: TimerMode,
    opts?: {
      label?: string;
      durationMs?: number;
      workDurationMs?: number;
      shortBreakMs?: number;
      longBreakMs?: number;
    }
  ) => void;
  pauseTimer: (mode: TimerMode) => void;
  resumeTimer: (mode: TimerMode) => void;
  resetTimer: (mode: TimerMode) => void;
  stopTimer: (mode: TimerMode) => void;

  // Study Room / Party / Hide&Seek / Quiz Arena registration helpers
  registerStudyRoom: (roomId: string, meta?: { title?: string; subtitle?: string }) => void;
  leaveStudyRoom: (roomId: string) => Promise<void>;
  leavePartyRoom: (roomId: string) => Promise<void>;
  leaveHideSeekMatch: () => void;
  registerQuizArenaRoom: (roomId: string, meta?: { title?: string; subtitle?: string; code?: string; status?: string }) => void;
  leaveQuizArenaRoom: (roomId: string) => Promise<void>;

  // Helper formatting
  getActivityElapsedLabel: (activity: PersistentActivityItem, nowMs: number) => string;
}

const GlobalActivityContext = createContext<GlobalActivityContextValue | null>(null);
const ActivityClockContext = createContext<number>(Date.now());

function mapStudySessionToItem(
  s: PersistentStudySessionState,
  sessionId: string,
  tabId: string,
  nowMs: number
): PersistentActivityItem {
  return {
    activityKey: makeStudySessionActivityKey(s.sessionId),
    kind: 'STUDY_SESSION',
    resourceId: s.sessionId,
    title: s.subjectName || 'Sesión de estudio',
    subtitle: s.description || (s.status === 'PAUSED' ? 'En pausa' : 'Estudio activo'),
    route: 'study',
    subTab: 'focus',
    status: s.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE',
    sessionId,
    activeTabId: tabId,
    startedAt: s.startedAt,
    lastHeartbeatAt: new Date(nowMs).toISOString(),
    updatedAt: new Date(nowMs).toISOString(),
    state: { ...s },
  };
}

function mapTimerToItem(
  timer: PersistentTimerState,
  sessionId: string,
  tabId: string,
  nowMs: number
): PersistentActivityItem {
  return {
    activityKey: makeTimerActivityKey(timer.mode),
    kind: 'TIMER',
    resourceId: timer.mode.toLowerCase(),
    title: timer.label,
    subtitle:
      timer.mode === 'POMODORO'
        ? `Ciclo ${timer.cycleIndex} · ${timer.status === 'PAUSED' ? 'En pausa' : 'Activo'}`
        : timer.status === 'PAUSED'
        ? 'En pausa'
        : 'En marcha',
    route: 'study',
    subTab: 'focus',
    status: timer.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE',
    sessionId,
    activeTabId: tabId,
    startedAt: timer.startedAt,
    lastHeartbeatAt: new Date(nowMs).toISOString(),
    updatedAt: new Date(nowMs).toISOString(),
    state: { ...timer },
  };
}

export function GlobalActivityProvider({
  currentRoute,
  onNavigate,
  children,
}: {
  currentRoute: AnyAppRoute;
  onNavigate: (route: AnyAppRoute, subTab?: string, opts?: { roomId?: string }) => void;
  children: React.ReactNode;
}) {
  const { profile, supabaseUser } = useAuth();
  const { showToast } = useToast();
  const voiceCall = useVoiceCall();
  const globalAudio = useGlobalAudio();

  const userId = profile?.onboardingCompleted ? profile.id : null;
  const userIdRef = useRef<string | null>(userId);
  userIdRef.current = userId;

  const [ready, setReady] = useState(false);
  const [serverSkewMs, setServerSkewMs] = useState(0);
  const serverSkewRef = useRef(0);
  serverSkewRef.current = serverSkewMs;

  const [persistedMap, setPersistedMap] = useState<Map<string, PersistentActivityItem>>(
    () => new Map()
  );
  const persistedMapRef = useRef(persistedMap);
  persistedMapRef.current = persistedMap;

  const [lastFocusedStudyRoomId, setLastFocusedStudyRoomId] = useState<string | null>(null);
  const [studyRoomSnapshots, setStudyRoomSnapshots] = useState<
    Record<string, StudyRoomConnectionSnapshot>
  >({});
  const [partySnapshot, setPartySnapshot] = useState<PartyConnectionSnapshot | null>(() =>
    backgroundConnectionManager.getPartyRoom()?.getSnapshot() || null
  );
  const [hideSeekSnapshot, setHideSeekSnapshot] = useState<HideSeekConnectionSnapshot>(() =>
    backgroundConnectionManager.hideSeek.getSnapshot()
  );
  const [voiceAiState, setVoiceAiState] = useState<VoiceAiRuntimeSnapshot | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const upsertDebouncersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const persistItemRemote = useCallback((item: PersistentActivityItem) => {
    if (item.ephemeral || !userIdRef.current) return;
    const prev = upsertDebouncersRef.current.get(item.activityKey);
    if (prev) clearTimeout(prev);
    const t = setTimeout(() => {
      upsertDebouncersRef.current.delete(item.activityKey);
      void upsertActivityOnServer(item).catch(() => {});
    }, 280);
    upsertDebouncersRef.current.set(item.activityKey, t);
  }, []);

  const updatePersistedMap = useCallback(
    (
      updater: (prev: Map<string, PersistentActivityItem>) => Map<string, PersistentActivityItem>,
      opts?: { broadcastItem?: PersistentActivityItem; deletedKey?: string }
    ) => {
      setPersistedMap((prev) => {
        const next = updater(new Map(prev));
        if (userIdRef.current) {
          writeLocalActivitiesCache(userIdRef.current, Array.from(next.values()));
        }
        return next;
      });
      if (userIdRef.current) {
        if (opts?.broadcastItem) {
          globalSessionManager.broadcast({
            type: 'ACTIVITY_UPSERT',
            senderTabId: globalSessionManager.tabId,
            userId: userIdRef.current,
            item: opts.broadcastItem,
          });
        }
        if (opts?.deletedKey) {
          globalSessionManager.broadcast({
            type: 'ACTIVITY_DELETE',
            senderTabId: globalSessionManager.tabId,
            userId: userIdRef.current,
            activityKey: opts.deletedKey,
          });
        }
      }
    },
    []
  );

  // Release idle non-active sockets when leaving Games
  useEffect(() => {
    backgroundConnectionManager.releaseIdleConnections(currentRoute);
  }, [currentRoute]);

  // Listen for VoiceProvider runtime snapshots
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onVoiceAiState = (evt: Event) => {
      const detail = (evt as CustomEvent<VoiceAiRuntimeSnapshot>).detail;
      if (!detail || !detail.active) {
        setVoiceAiState(null);
      } else {
        setVoiceAiState(detail);
      }
    };
    window.addEventListener('mystudent:voice-ai-state', onVoiceAiState as EventListener);
    return () =>
      window.removeEventListener('mystudent:voice-ai-state', onVoiceAiState as EventListener);
  }, []);

  // Subscribe to BackgroundConnectionManager lifecycle changes
  useEffect(() => {
    const unsubRoom = backgroundConnectionManager.subscribeStudyRoomLifecycle((snap) => {
      setStudyRoomSnapshots((prev) => ({ ...prev, [snap.roomId]: snap }));
      if (snap.kickedReason) {
        backgroundConnectionManager.closeStudyRoom(snap.roomId, { sendLeave: false });
        const key = makeStudyRoomActivityKey(snap.roomId);
        updatePersistedMap(
          (m) => {
            m.delete(key);
            return m;
          },
          { deletedKey: key }
        );
        void deleteActivityFromServer(key).catch(() => {});
        return;
      }
      if (snap.data?.room && userIdRef.current) {
        const key = makeStudyRoomActivityKey(snap.roomId);
        const existing = persistedMapRef.current.get(key);
        const nowIso = new Date().toISOString();
        const nextItem: PersistentActivityItem = {
          activityKey: key,
          kind: 'STUDY_ROOM',
          resourceId: snap.roomId,
          title: snap.data.room.name,
          subtitle: snap.data.room.subjectLabel || 'Sala de estudio',
          route: 'study',
          subTab: 'study_rooms',
          status: snap.status === 'CONNECTED' ? 'ACTIVE' : 'RECONNECTING',
          sessionId: globalSessionManager.sessionId,
          activeTabId: globalSessionManager.tabId,
          startedAt: existing?.startedAt || nowIso,
          lastHeartbeatAt: nowIso,
          updatedAt: nowIso,
          state: {
            roomId: snap.roomId,
            name: snap.data.room.name,
            subjectLabel: snap.data.room.subjectLabel,
            timer: snap.data.timer ?? null,
          },
        };
        if (!existing || existing.title !== nextItem.title || existing.status !== nextItem.status) {
          updatePersistedMap((m) => m.set(key, nextItem));
        }
      }
    });

    const unsubParty = backgroundConnectionManager.subscribePartyLifecycle((snap) => {
      setPartySnapshot(snap);
      if (!snap) return;
      if (snap.kickedReason) {
        const key = makePartyActivityKey(snap.roomId);
        backgroundConnectionManager.closePartyRoom(snap.roomId, { sendLeave: false });
        updatePersistedMap(
          (m) => {
            m.delete(key);
            return m;
          },
          { deletedKey: key }
        );
        void deleteActivityFromServer(key).catch(() => {});
        return;
      }
      if (snap.roomState?.room && userIdRef.current) {
        const room = snap.roomState.room;
        const key = makePartyActivityKey(room.id);
        const existing = persistedMapRef.current.get(key);
        const nowIso = new Date().toISOString();
        const subtitle =
          room.status === 'IN_GAME'
            ? `Ronda ${room.currentRound}/${room.totalRounds}`
            : room.status === 'ROUND_RESULTS'
            ? 'Resultados'
            : `Sala ${room.code} · Lobby`;
        const nextItem: PersistentActivityItem = {
          activityKey: key,
          kind: 'PARTY_MATCH',
          resourceId: room.id,
          title: room.name || `Party ${room.code}`,
          subtitle,
          route: 'party',
          subTab: null,
          status: snap.wsConnected ? 'ACTIVE' : 'RECONNECTING',
          sessionId: globalSessionManager.sessionId,
          activeTabId: globalSessionManager.tabId,
          startedAt: existing?.startedAt || nowIso,
          lastHeartbeatAt: nowIso,
          updatedAt: nowIso,
          state: {
            roomId: room.id,
            code: room.code,
            status: room.status,
            phaseEndsAt: room.phaseEndsAt,
          },
        };
        if (
          !existing ||
          existing.subtitle !== nextItem.subtitle ||
          existing.status !== nextItem.status
        ) {
          updatePersistedMap((m) => m.set(key, nextItem));
        }
      }
    });

    const unsubHideSeek = backgroundConnectionManager.subscribeHideSeekLifecycle((snap) => {
      setHideSeekSnapshot(snap);
      const key = makeHideSeekActivityKey();
      if (snap.room && userIdRef.current) {
        const existing = persistedMapRef.current.get(key);
        const nowIso = new Date().toISOString();
        const phaseLabel =
          snap.gameSnapshot?.phase === 'HIDING' || snap.gameSnapshot?.phase === 'SEEKING'
            ? 'Partida 3D en curso'
            : snap.gameSnapshot?.phase === 'RESULTS'
            ? 'Resultados de partida'
            : 'Lobby 3D · Esperando inicio';
        const nextItem: PersistentActivityItem = {
          activityKey: key,
          kind: 'HIDE_SEEK_MATCH',
          resourceId: snap.room.roomId,
          title: snap.room.inviteCode ? `Hide & Seek · ${snap.room.inviteCode}` : 'Hide & Seek 3D',
          subtitle: phaseLabel,
          route: 'games',
          subTab: 'hide-and-seek',
          status: snap.connection === 'connected' ? 'ACTIVE' : 'RECONNECTING',
          sessionId: globalSessionManager.sessionId,
          activeTabId: globalSessionManager.tabId,
          startedAt: existing?.startedAt || nowIso,
          lastHeartbeatAt: nowIso,
          updatedAt: nowIso,
          state: {
            roomId: snap.room.roomId,
            code: snap.room.inviteCode ?? null,
            phase: snap.gameSnapshot?.phase || snap.room.phase,
            remainingMs: snap.gameSnapshot?.remainingMs ?? null,
          },
        };
        if (
          !existing ||
          existing.subtitle !== nextItem.subtitle ||
          existing.status !== nextItem.status
        ) {
          updatePersistedMap((m) => m.set(key, nextItem));
        }
      } else if (!snap.room && persistedMapRef.current.has(key)) {
        updatePersistedMap(
          (m) => {
            m.delete(key);
            return m;
          },
          { deletedKey: key }
        );
        void deleteActivityFromServer(key).catch(() => {});
      }
    });

    return () => {
      unsubRoom();
      unsubParty();
      unsubHideSeek();
    };
  }, [updatePersistedMap]);

  // Recover persisted activities & reconnect background connections on authentication
  useEffect(() => {
    if (!userId || !supabaseUser) {
      globalSessionManager.stop();
      backgroundConnectionManager.disconnectAll({ sendLeave: false, clearHideSeekResume: false });
      setPersistedMap(new Map());
      setStudyRoomSnapshots({});
      setPartySnapshot(null);
      setReady(false);
      return;
    }

    let cancelled = false;
    globalSessionManager.start(userId);

    const runRecovery = async () => {
      const recovered = await activityRecoveryManager.recoverForUser({
        userId,
        sessionId: globalSessionManager.sessionId,
        tabId: globalSessionManager.tabId,
      });
      if (cancelled) return;

      setServerSkewMs(recovered.serverSkewMs);
      const nextMap = new Map<string, PersistentActivityItem>();
      for (const item of recovered.items) {
        nextMap.set(item.activityKey, item);
      }
      setPersistedMap(nextMap);

      // Re-attach background connections for recovered rooms only when active
      for (const roomId of recovered.activeStudyRoomIds) {
        if (!backgroundConnectionManager.getStudyRoom(roomId)) {
          backgroundConnectionManager.ensureStudyRoom(roomId, userId);
        }
      }
      if (recovered.activeStudyRoomIds[0]) {
        setLastFocusedStudyRoomId((prev) => prev || recovered.activeStudyRoomIds[0]);
      }

      if (recovered.activePartyRoomId && !backgroundConnectionManager.getPartyRoom()) {
        backgroundConnectionManager.ensurePartyRoom({
          roomId: recovered.activePartyRoomId,
          userId,
          displayName: profile?.displayName || 'Estudiante',
        });
      }

      // If Hide & Seek has stored resume credentials and we own the exclusive socket
      if (
        backgroundConnectionManager.hideSeek.hasActiveMatch() &&
        globalSessionManager.ownsExclusiveSocket('hide-seek')
      ) {
        backgroundConnectionManager.hideSeek.ensureConnected();
      }

      setReady(true);
    };

    void runRecovery();

    const unsubCrossTab = globalSessionManager.subscribeMessages((msg) => {
      if (msg.type === 'ACTIVITY_UPSERT') {
        setPersistedMap((prev) => {
          const next = new Map(prev);
          next.set(msg.item.activityKey, msg.item);
          return next;
        });
      } else if (msg.type === 'ACTIVITY_DELETE') {
        setPersistedMap((prev) => {
          if (!prev.has(msg.activityKey)) return prev;
          const next = new Map(prev);
          next.delete(msg.activityKey);
          return next;
        });
      } else if (msg.type === 'CLAIM_EXCLUSIVE_SOCKET' && msg.domain === 'hide-seek') {
        backgroundConnectionManager.hideSeek.disconnect({ clearResume: false });
      } else if (msg.type === 'LOGOUT') {
        backgroundConnectionManager.disconnectAll({ sendLeave: false, clearHideSeekResume: true });
        clearLocalActivitiesCache(userId);
        setPersistedMap(new Map());
      }
    });

    const unsubNetwork = globalSessionManager.subscribeNetwork((online) => {
      if (!online) return;
      backgroundConnectionManager.catchUpAll();
      void runRecovery();
    });

    // Periodic heartbeat (25s) while leader tab has persisted activities
    const hbInterval = setInterval(() => {
      if (!globalSessionManager.getIsLeaderTab()) return;
      const keys = Array.from(persistedMapRef.current.values())
        .filter((a) => !a.ephemeral && a.status !== 'COMPLETED')
        .map((a) => a.activityKey);
      if (keys.length === 0) return;
      void sendActivitiesHeartbeat(
        keys,
        globalSessionManager.sessionId,
        globalSessionManager.tabId
      )
        .then((res) => {
          if (res?.serverTime) {
            setServerSkewMs(Date.parse(res.serverTime) - Date.now());
          }
        })
        .catch(() => {});
    }, 25_000);

    return () => {
      cancelled = true;
      unsubCrossTab();
      unsubNetwork();
      clearInterval(hbInterval);
    };
  }, [userId, supabaseUser, profile?.displayName]);

  // Register clean logout hook so sockets, voice calls, audio, and DB ephemeral records close cleanly BEFORE JWT clears
  useEffect(() => {
    return registerLogoutHook(async () => {
      const uid = userIdRef.current;
      if (uid) {
        globalSessionManager.broadcast({
          type: 'LOGOUT',
          senderTabId: globalSessionManager.tabId,
          userId: uid,
        });
      }
      if (voiceCall.activeCall) {
        voiceCall.leaveCall();
      }
      if (globalAudio.hasActiveSession) {
        globalAudio.stopAllAudio();
      }
      backgroundConnectionManager.disconnectAll({ sendLeave: true, clearHideSeekResume: true });
      const activeKeys = Array.from(persistedMapRef.current.keys()).filter(
        (k) => !k.startsWith('study-session:')
      );
      await sendLogoutCleanupToServer(activeKeys).catch(() => {});
      clearLocalActivitiesCache(uid);
      globalSessionManager.stop();
      setPersistedMap(new Map());
      setStudyRoomSnapshots({});
      setPartySnapshot(null);
      setVoiceAiState(null);
    });
  }, [voiceCall, globalAudio]);

  // Advance timers cleanly whenever clock ticks or window wakes up
  const timers: Record<TimerMode, PersistentTimerState | null> = useMemo(() => {
    const out: Record<TimerMode, PersistentTimerState | null> = {
      POMODORO: null,
      COUNTDOWN: null,
      STOPWATCH: null,
    };
    for (const item of persistedMap.values()) {
      if (item.kind === 'TIMER' && item.state) {
        const ts = item.state as unknown as PersistentTimerState;
        if (ts.mode) out[ts.mode] = ts;
      }
    }
    return out;
  }, [persistedMap]);

  const activeStudySession: PersistentStudySessionState | null = useMemo(() => {
    for (const item of persistedMap.values()) {
      if (item.kind === 'STUDY_SESSION' && item.state) {
        const s = item.state as unknown as PersistentStudySessionState;
        if (s?.sessionId) return s;
      }
    }
    return null;
  }, [persistedMap]);

  const hasRunningClock = useMemo(() => {
    if (activeStudySession?.status === 'ACTIVE') return true;
    if (Object.values(timers).some((t) => t?.status === 'ACTIVE')) return true;
    if (voiceCall.activeCall) return true;
    if (voiceAiState?.active) return true;
    for (const snap of Object.values(studyRoomSnapshots)) {
      if (snap.data?.timer?.status === 'RUNNING') return true;
    }
    if (partySnapshot?.roomState?.room.phaseEndsAt) return true;
    if (hideSeekSnapshot.gameSnapshot?.phase === 'HIDING' || hideSeekSnapshot.gameSnapshot?.phase === 'SEEKING') {
      return true;
    }
    return false;
  }, [
    activeStudySession,
    timers,
    voiceCall.activeCall,
    voiceAiState,
    studyRoomSnapshots,
    partySnapshot,
    hideSeekSnapshot,
  ]);

  // Single shared 1-second clock ONLY when at least one running activity needs live UI updates
  useEffect(() => {
    if (!hasRunningClock) return;
    setNowMs(Date.now());
    const id = setInterval(() => {
      const current = Date.now();
      setNowMs(current);

      // Check timestamp phase completions for POMODORO / COUNTDOWN
      for (const item of persistedMapRef.current.values()) {
        if (item.kind !== 'TIMER' || !item.state) continue;
        const ts = item.state as unknown as PersistentTimerState;
        if (ts.status !== 'ACTIVE' || ts.mode === 'STOPWATCH') continue;
        const { nextState, transitioned, completedNow } = advanceTimerIfElapsed(ts, current);
        if (!transitioned) continue;

        if (completedNow) {
          playUiSfx('pomodoroDone');
          showToast(`Temporizador finalizado: ${ts.label}`, 'success');
          updatePersistedMap(
            (m) => {
              m.delete(item.activityKey);
              return m;
            },
            { deletedKey: item.activityKey }
          );
          void deleteActivityFromServer(item.activityKey).catch(() => {});
        } else {
          playUiSfx('pomodoroDone');
          showToast(
            nextState.phase === 'WORK'
              ? '¡Fin del descanso! De vuelta al bloque de enfoque.'
              : '¡Bloque completado! Tiempo de descanso.',
            'info'
          );
          const updatedItem = mapTimerToItem(
            nextState,
            globalSessionManager.sessionId,
            globalSessionManager.tabId,
            current
          );
          updatePersistedMap((m) => m.set(item.activityKey, updatedItem), {
            broadcastItem: updatedItem,
          });
          persistItemRemote(updatedItem);
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [hasRunningClock, persistItemRemote, showToast, updatePersistedMap]);

  // Compose final unified activity list for Mini Panel & consumers
  const activities: PersistentActivityItem[] = useMemo(() => {
    const items = new Map<string, PersistentActivityItem>(persistedMap);
    const nowIso = new Date(nowMs).toISOString();

    if (voiceCall.activeCall) {
      const key = makeVoiceCallActivityKey(voiceCall.activeCall.roomId);
      items.set(key, {
        activityKey: key,
        kind: 'VOICE_CALL',
        resourceId: voiceCall.activeCall.roomId,
        title: `Voz · ${voiceCall.activeCall.roomName}`,
        subtitle: voiceCall.muted
          ? 'Micrófono silenciado'
          : `${voiceCall.voicePeers.length || 1} en llamada`,
        route: 'study',
        subTab: 'study_rooms',
        status: 'ACTIVE',
        sessionId: globalSessionManager.sessionId,
        activeTabId: globalSessionManager.tabId,
        startedAt: new Date(voiceCall.activeCall.startedAt).toISOString(),
        lastHeartbeatAt: nowIso,
        updatedAt: nowIso,
        ephemeral: true,
        state: {
          roomId: voiceCall.activeCall.roomId,
          startedAtMs: voiceCall.activeCall.startedAt,
        },
      });
    }

    if (voiceAiState?.active) {
      const key = makeVoiceAiActivityKey();
      items.set(key, {
        activityKey: key,
        kind: 'VOICE_AI',
        resourceId: 'voice-ai',
        title: 'MyStudent Voice IA',
        subtitle:
          voiceAiState.uiState === 'speaking'
            ? 'Asistente hablando'
            : voiceAiState.uiState === 'listening'
            ? 'Escuchando'
            : 'Conversación activa',
        route: currentRoute,
        subTab: null,
        status: 'ACTIVE',
        sessionId: globalSessionManager.sessionId,
        activeTabId: globalSessionManager.tabId,
        startedAt: nowIso,
        lastHeartbeatAt: nowIso,
        updatedAt: nowIso,
        ephemeral: true,
        state: { elapsedSeconds: voiceAiState.elapsedSeconds },
      });
    }

    if (globalAudio.hasActiveSession) {
      const hasAmbient = Object.values(globalAudio.preferences.ambientMixJson || {}).some(
        (v) => Number(v) > 0
      );
      const key = makeAudioPlayerActivityKey();
      items.set(key, {
        activityKey: key,
        kind: 'AUDIO_PLAYER',
        resourceId: globalAudio.currentTrack?.slug || 'ambient',
        title: globalAudio.currentTrack?.title || 'Audio de concentración',
        subtitle: globalAudio.isPlaying
          ? 'Reproduciendo música'
          : hasAmbient
          ? 'Ambiente sonoro activo'
          : 'Reproductor activo',
        route: 'study',
        subTab: 'audio',
        status: 'ACTIVE',
        sessionId: globalSessionManager.sessionId,
        activeTabId: globalSessionManager.tabId,
        startedAt: nowIso,
        lastHeartbeatAt: nowIso,
        updatedAt: nowIso,
        ephemeral: true,
        state: { trackSlug: globalAudio.currentTrack?.slug || null },
      });
    }

    return sortActivitiesForDisplay(Array.from(items.values()));
  }, [persistedMap, voiceCall.activeCall, voiceCall.muted, voiceCall.voicePeers.length, voiceAiState, globalAudio.hasActiveSession, globalAudio.isPlaying, globalAudio.preferences.ambientMixJson, globalAudio.currentTrack?.slug, globalAudio.currentTrack?.title, currentRoute, nowMs]);

  // Study session helpers synced cleanly with DB
  const syncStudySessionFromServer = useCallback(
    (session: StudySession | null) => {
      if (!userIdRef.current) return;
      const now = Date.now();
      if (!session || session.status === 'COMPLETED') {
        updatePersistedMap((m) => {
          for (const [k, v] of m.entries()) {
            if (v.kind === 'STUDY_SESSION') {
              m.delete(k);
              void deleteActivityFromServer(k).catch(() => {});
            }
          }
          return m;
        });
        return;
      }

      const skew = session.serverTime
        ? Date.parse(session.serverTime) - now
        : serverSkewRef.current;
      if (session.serverTime) setServerSkewMs(skew);

      const sState: PersistentStudySessionState = {
        sessionId: session.id,
        subjectId: session.subjectId ?? null,
        subjectName: session.subject?.name || 'Estudio general',
        description: session.description || '',
        status: session.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE',
        startedAt: session.startedAt,
        lastResumedAt: session.lastResumedAt ?? null,
        pausedAt: session.pausedAt ?? null,
        accumulatedSeconds: session.accumulatedSeconds || 0,
        serverSkewMs: skew,
      };
      const item = mapStudySessionToItem(
        sState,
        globalSessionManager.sessionId,
        globalSessionManager.tabId,
        now
      );
      updatePersistedMap(
        (m) => {
          for (const [k, v] of m.entries()) {
            if (v.kind === 'STUDY_SESSION' && k !== item.activityKey) m.delete(k);
          }
          m.set(item.activityKey, item);
          return m;
        },
        { broadcastItem: item }
      );
      persistItemRemote(item);
    },
    [persistItemRemote, updatePersistedMap]
  );

  const startStudySession = useCallback(
    async (opts: { subjectId?: string; description?: string }) => {
      const res = await apiFetch<{ session: StudySession }>('/api/study/start', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: opts.subjectId || undefined,
          description: (opts.description || '').trim(),
        }),
      });
      syncStudySessionFromServer(res.session);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('mystudent:pomodoro-state', {
            detail: { action: 'STARTED', sessionId: res.session.id },
          })
        );
      }
      return res.session;
    },
    [syncStudySessionFromServer]
  );

  const pauseStudySession = useCallback(async () => {
    if (!activeStudySession) return null;
    const res = await apiFetch<{ session: StudySession }>(
      `/api/study/${activeStudySession.sessionId}/pause`,
      { method: 'POST' }
    );
    syncStudySessionFromServer(res.session);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('mystudent:pomodoro-state', {
          detail: { action: 'PAUSED', sessionId: res.session.id },
        })
      );
    }
    return res.session;
  }, [activeStudySession, syncStudySessionFromServer]);

  const resumeStudySession = useCallback(async () => {
    if (!activeStudySession) return null;
    const res = await apiFetch<{ session: StudySession }>(
      `/api/study/${activeStudySession.sessionId}/resume`,
      { method: 'POST' }
    );
    syncStudySessionFromServer(res.session);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('mystudent:pomodoro-state', {
          detail: { action: 'RESUMED', sessionId: res.session.id },
        })
      );
    }
    return res.session;
  }, [activeStudySession, syncStudySessionFromServer]);

  const finishStudySession = useCallback(async () => {
    if (!activeStudySession) return null;
    const targetId = activeStudySession.sessionId;
    const res = await apiFetch<{ session: StudySession }>(`/api/study/${targetId}/finish`, {
      method: 'POST',
    });
    syncStudySessionFromServer(null);
    const key = makeStudySessionActivityKey(targetId);
    updatePersistedMap((m) => {
      m.delete(key);
      return m;
    }, { deletedKey: key });
    void deleteActivityFromServer(key).catch(() => {});
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('mystudent:pomodoro-state', {
          detail: { action: 'FINISHED', sessionId: targetId },
        })
      );
    }
    return res.session;
  }, [activeStudySession, syncStudySessionFromServer, updatePersistedMap]);

  // Persistent timer controls (Pomodoro, Countdown, Stopwatch)
  const startTimer = useCallback(
    (
      mode: TimerMode,
      opts?: {
        label?: string;
        durationMs?: number;
        workDurationMs?: number;
        shortBreakMs?: number;
        longBreakMs?: number;
      }
    ) => {
      const now = Date.now();
      const timer = createInitialTimerState(mode, {
        ...opts,
        serverSkewMs: serverSkewRef.current,
        nowMs: now,
      });
      const item = mapTimerToItem(
        timer,
        globalSessionManager.sessionId,
        globalSessionManager.tabId,
        now
      );
      updatePersistedMap((m) => m.set(item.activityKey, item), { broadcastItem: item });
      persistItemRemote(item);
      if (typeof window !== 'undefined' && mode === 'POMODORO') {
        window.dispatchEvent(
          new CustomEvent('mystudent:pomodoro-state', { detail: { action: 'STARTED' } })
        );
      }
    },
    [persistItemRemote, updatePersistedMap]
  );

  const pauseTimer = useCallback(
    (mode: TimerMode) => {
      const key = makeTimerActivityKey(mode);
      const existing = persistedMapRef.current.get(key);
      if (!existing?.state) return;
      const nextState = pauseTimerState(
        existing.state as unknown as PersistentTimerState,
        Date.now()
      );
      const item = mapTimerToItem(
        nextState,
        globalSessionManager.sessionId,
        globalSessionManager.tabId,
        Date.now()
      );
      updatePersistedMap((m) => m.set(key, item), { broadcastItem: item });
      persistItemRemote(item);
      if (typeof window !== 'undefined' && mode === 'POMODORO') {
        window.dispatchEvent(
          new CustomEvent('mystudent:pomodoro-state', { detail: { action: 'PAUSED' } })
        );
      }
    },
    [persistItemRemote, updatePersistedMap]
  );

  const resumeTimer = useCallback(
    (mode: TimerMode) => {
      const key = makeTimerActivityKey(mode);
      const existing = persistedMapRef.current.get(key);
      if (!existing?.state) return;
      const nextState = resumeTimerState(
        existing.state as unknown as PersistentTimerState,
        Date.now()
      );
      const item = mapTimerToItem(
        nextState,
        globalSessionManager.sessionId,
        globalSessionManager.tabId,
        Date.now()
      );
      updatePersistedMap((m) => m.set(key, item), { broadcastItem: item });
      persistItemRemote(item);
      if (typeof window !== 'undefined' && mode === 'POMODORO') {
        window.dispatchEvent(
          new CustomEvent('mystudent:pomodoro-state', { detail: { action: 'RESUMED' } })
        );
      }
    },
    [persistItemRemote, updatePersistedMap]
  );

  const stopTimer = useCallback(
    (mode: TimerMode) => {
      const key = makeTimerActivityKey(mode);
      updatePersistedMap((m) => {
        m.delete(key);
        return m;
      }, { deletedKey: key });
      void deleteActivityFromServer(key).catch(() => {});
      if (typeof window !== 'undefined' && mode === 'POMODORO') {
        window.dispatchEvent(
          new CustomEvent('mystudent:pomodoro-state', { detail: { action: 'FINISHED' } })
        );
      }
    },
    [updatePersistedMap]
  );

  const resetTimer = useCallback(
    (mode: TimerMode) => {
      const key = makeTimerActivityKey(mode);
      const existing = persistedMapRef.current.get(key)?.state as
        | PersistentTimerState
        | undefined;
      if (!existing) return;
      startTimer(mode, {
        label: existing.label,
        durationMs: existing.durationMs,
        workDurationMs: existing.workDurationMs,
        shortBreakMs: existing.shortBreakMs,
        longBreakMs: existing.longBreakMs,
      });
    },
    [startTimer]
  );

  // Room & Match explicit registration/leaving
  const registerStudyRoom = useCallback(
    (roomId: string, meta?: { title?: string; subtitle?: string }) => {
      if (!userIdRef.current || !roomId) return;
      setLastFocusedStudyRoomId(roomId);
      backgroundConnectionManager.ensureStudyRoom(roomId, userIdRef.current);
      const key = makeStudyRoomActivityKey(roomId);
      const nowIso = new Date().toISOString();
      const existing = persistedMapRef.current.get(key);
      const item: PersistentActivityItem = {
        activityKey: key,
        kind: 'STUDY_ROOM',
        resourceId: roomId,
        title: meta?.title || existing?.title || 'Sala de estudio',
        subtitle: meta?.subtitle || existing?.subtitle || 'Conectado',
        route: 'study',
        subTab: 'study_rooms',
        status: 'ACTIVE',
        sessionId: globalSessionManager.sessionId,
        activeTabId: globalSessionManager.tabId,
        startedAt: existing?.startedAt || nowIso,
        lastHeartbeatAt: nowIso,
        updatedAt: nowIso,
        state: { roomId, ...(existing?.state || {}) },
      };
      updatePersistedMap((m) => m.set(key, item), { broadcastItem: item });
      persistItemRemote(item);
    },
    [persistItemRemote, updatePersistedMap]
  );

  const leaveStudyRoom = useCallback(
    async (roomId: string) => {
      const key = makeStudyRoomActivityKey(roomId);
      backgroundConnectionManager.closeStudyRoom(roomId, { sendLeave: true });
      setLastFocusedStudyRoomId((prev) => (prev === roomId ? null : prev));
      updatePersistedMap((m) => {
        m.delete(key);
        return m;
      }, { deletedKey: key });
      await Promise.allSettled([
        apiFetch(`/api/study-rooms/${roomId}/leave`, { method: 'POST' }),
        deleteActivityFromServer(key),
      ]);
    },
    [updatePersistedMap]
  );

  const leavePartyRoom = useCallback(
    async (roomId: string) => {
      const key = makePartyActivityKey(roomId);
      backgroundConnectionManager.closePartyRoom(roomId, { sendLeave: true });
      updatePersistedMap((m) => {
        m.delete(key);
        return m;
      }, { deletedKey: key });
      await Promise.allSettled([
        apiFetch(`/api/party/rooms/${roomId}/leave`, { method: 'POST' }),
        deleteActivityFromServer(key),
      ]);
    },
    [updatePersistedMap]
  );

  const registerQuizArenaRoom = useCallback(
    (roomId: string, meta?: { title?: string; subtitle?: string; code?: string; status?: string }) => {
      if (!userIdRef.current || !roomId) return;
      const key = makeQuizArenaActivityKey(roomId);
      const nowIso = new Date().toISOString();
      const existing = persistedMapRef.current.get(key);
      const item: PersistentActivityItem = {
        activityKey: key,
        kind: 'QUIZ_ARENA_MATCH',
        resourceId: roomId,
        title: meta?.title || existing?.title || 'Quiz Arena',
        subtitle: meta?.subtitle || existing?.subtitle || 'Sala activa',
        route: 'quiz_arena',
        subTab: null,
        status: 'ACTIVE',
        sessionId: globalSessionManager.sessionId,
        activeTabId: globalSessionManager.tabId,
        startedAt: existing?.startedAt || nowIso,
        lastHeartbeatAt: nowIso,
        updatedAt: nowIso,
        state: {
          roomId,
          code: meta?.code || (existing?.state?.code as string | undefined) || null,
          status: meta?.status || (existing?.state?.status as string | undefined) || 'LOBBY',
        },
      };
      updatePersistedMap((m) => m.set(key, item), { broadcastItem: item });
      persistItemRemote(item);
    },
    [persistItemRemote, updatePersistedMap]
  );

  const leaveQuizArenaRoom = useCallback(
    async (roomId: string) => {
      const key = makeQuizArenaActivityKey(roomId);
      updatePersistedMap(
        (m) => {
          m.delete(key);
          return m;
        },
        { deletedKey: key }
      );
      await Promise.allSettled([
        apiFetch(`/api/quiz-arena/rooms/${roomId}/leave`, { method: 'POST' }),
        deleteActivityFromServer(key),
      ]);
    },
    [updatePersistedMap]
  );

  const leaveHideSeekMatch = useCallback(() => {
    const key = makeHideSeekActivityKey();
    backgroundConnectionManager.hideSeek.leaveRoom();
    updatePersistedMap((m) => {
      m.delete(key);
      return m;
    }, { deletedKey: key });
    void deleteActivityFromServer(key).catch(() => {});
  }, [updatePersistedMap]);

  const openActivity = useCallback(
    (activity: PersistentActivityItem) => {
      if (activity.kind === 'STUDY_ROOM' && activity.resourceId) {
        setLastFocusedStudyRoomId(activity.resourceId);
        onNavigate('study', 'study_rooms', { roomId: activity.resourceId });
        return;
      }
      if (activity.kind === 'PARTY_MATCH') {
        onNavigate('party', undefined, { roomId: activity.resourceId });
        return;
      }
      if (activity.kind === 'QUIZ_ARENA_MATCH') {
        onNavigate('quiz_arena', undefined, { roomId: activity.resourceId });
        return;
      }
      if (activity.kind === 'HIDE_SEEK_MATCH') {
        onNavigate('games', 'hide-and-seek');
        return;
      }
      if (activity.kind === 'VOICE_AI') {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('mystudent:voice-ai-command', { detail: { action: 'expand' } })
          );
        }
        return;
      }
      if (activity.kind === 'VOICE_CALL' && activity.resourceId) {
        if (partySnapshot?.roomId === activity.resourceId) {
          onNavigate('party', undefined, { roomId: activity.resourceId });
        } else {
          setLastFocusedStudyRoomId(activity.resourceId);
          onNavigate('study', 'study_rooms', { roomId: activity.resourceId });
        }
        return;
      }
      if (activity.kind === 'AUDIO_PLAYER') {
        onNavigate('study', 'audio');
        return;
      }
      onNavigate(activity.route || 'study', activity.subTab || undefined);
    },
    [onNavigate, partySnapshot?.roomId]
  );

  const stopActivity = useCallback(
    async (activity: PersistentActivityItem) => {
      switch (activity.kind) {
        case 'STUDY_ROOM':
          await leaveStudyRoom(activity.resourceId);
          showToast('Has salido de la sala de estudio.', 'info');
          break;
        case 'PARTY_MATCH':
          await leavePartyRoom(activity.resourceId);
          showToast('Has salido de MyStudent Party.', 'info');
          break;
        case 'QUIZ_ARENA_MATCH':
          await leaveQuizArenaRoom(activity.resourceId);
          showToast('Has salido de la sala de Quiz Arena.', 'info');
          break;
        case 'HIDE_SEEK_MATCH':
          leaveHideSeekMatch();
          showToast('Has salido de la partida.', 'info');
          break;
        case 'STUDY_SESSION':
          await finishStudySession();
          showToast('Sesión de estudio finalizada.', 'success');
          break;
        case 'TIMER': {
          const ts = activity.state as unknown as PersistentTimerState;
          if (ts?.mode) stopTimer(ts.mode);
          break;
        }
        case 'VOICE_CALL':
          voiceCall.leaveCall();
          break;
        case 'VOICE_AI':
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('mystudent:voice-ai-command', { detail: { action: 'end' } })
            );
          }
          break;
        case 'AUDIO_PLAYER':
          globalAudio.stopAllAudio();
          break;
      }
    },
    [
      finishStudySession,
      globalAudio,
      leaveHideSeekMatch,
      leavePartyRoom,
      leaveQuizArenaRoom,
      leaveStudyRoom,
      showToast,
      stopTimer,
      voiceCall,
    ]
  );

  const getActivityElapsedLabel = useCallback(
    (activity: PersistentActivityItem, currentMs: number): string => {
      if (activity.kind === 'STUDY_SESSION' && activity.state) {
        const s = activity.state as unknown as PersistentStudySessionState;
        const sec = computeStudySessionElapsedSeconds(s, currentMs);
        return formatDurationMs(sec * 1000, { includeHoursAlways: true });
      }
      if (activity.kind === 'TIMER' && activity.state) {
        const t = activity.state as unknown as PersistentTimerState;
        if (t.mode === 'STOPWATCH') {
          return formatDurationMs(computeTimerElapsedMs(t, currentMs), {
            includeHoursAlways: true,
          });
        }
        return formatDurationMs(computeTimerRemainingMs(t, currentMs));
      }
      if (activity.kind === 'VOICE_CALL') {
        const started = Number(activity.state?.startedAtMs || 0);
        if (started > 0) return formatDurationMs(Math.max(0, currentMs - started));
      }
      if (activity.kind === 'VOICE_AI') {
        const sec = Number(activity.state?.elapsedSeconds || 0);
        if (sec > 0) return formatDurationMs(sec * 1000);
      }
      if (activity.kind === 'STUDY_ROOM') {
        const snap = studyRoomSnapshots[activity.resourceId];
        if (snap?.data?.timer && snap.data.timer.status !== 'IDLE') {
          const t = snap.data.timer;
          let elapsed = t.accumulatedSeconds || 0;
          if (t.status === 'RUNNING' && t.lastResumedAt) {
            elapsed += Math.max(
              0,
              Math.floor((currentMs - Date.parse(t.lastResumedAt)) / 1000)
            );
          }
          const rem = Math.max(0, (t.durationSeconds || 1500) - elapsed);
          return formatDurationMs(rem * 1000);
        }
      }
      if (activity.kind === 'PARTY_MATCH' && partySnapshot?.roomState?.room.phaseEndsAt) {
        const end = Date.parse(partySnapshot.roomState.room.phaseEndsAt);
        if (!Number.isNaN(end) && end > currentMs) {
          return formatDurationMs(end - currentMs);
        }
      }
      if (
        activity.kind === 'HIDE_SEEK_MATCH' &&
        typeof hideSeekSnapshot.gameSnapshot?.remainingMs === 'number'
      ) {
        const snap = hideSeekSnapshot.gameSnapshot;
        const elapsedSinceSnap =
          typeof snap.serverTime === 'number' ? Math.max(0, currentMs - snap.serverTime) : 0;
        const remMs = Math.max(0, snap.remainingMs - elapsedSinceSnap);
        return formatDurationMs(remMs);
      }
      return '';
    },
    [hideSeekSnapshot.gameSnapshot, partySnapshot?.roomState?.room.phaseEndsAt, studyRoomSnapshots]
  );

  const activeStudyRoomIds = useMemo(
    () =>
      activities
        .filter((a) => a.kind === 'STUDY_ROOM')
        .map((a) => a.resourceId)
        .filter(Boolean),
    [activities]
  );

  const activePartyRoomId = useMemo(
    () => activities.find((a) => a.kind === 'PARTY_MATCH')?.resourceId || null,
    [activities]
  );

  const activeQuizArenaRoomId = useMemo(
    () => activities.find((a) => a.kind === 'QUIZ_ARENA_MATCH')?.resourceId || null,
    [activities]
  );

  const contextValue = useMemo<GlobalActivityContextValue>(
    () => ({
      ready,
      activities,
      serverSkewMs,
      activeStudySession,
      timers,
      activeStudyRoomIds,
      activePartyRoomId,
      activeQuizArenaRoomId,
      lastFocusedStudyRoomId,
      setLastFocusedStudyRoomId,
      openActivity,
      stopActivity,
      syncStudySessionFromServer,
      startStudySession,
      pauseStudySession,
      resumeStudySession,
      finishStudySession,
      startTimer,
      pauseTimer,
      resumeTimer,
      resetTimer,
      stopTimer,
      registerStudyRoom,
      leaveStudyRoom,
      leavePartyRoom,
      leaveHideSeekMatch,
      registerQuizArenaRoom,
      leaveQuizArenaRoom,
      getActivityElapsedLabel,
    }),
    [
      ready,
      activities,
      serverSkewMs,
      activeStudySession,
      timers,
      activeStudyRoomIds,
      activePartyRoomId,
      activeQuizArenaRoomId,
      lastFocusedStudyRoomId,
      openActivity,
      stopActivity,
      syncStudySessionFromServer,
      startStudySession,
      pauseStudySession,
      resumeStudySession,
      finishStudySession,
      startTimer,
      pauseTimer,
      resumeTimer,
      resetTimer,
      stopTimer,
      registerStudyRoom,
      leaveStudyRoom,
      leavePartyRoom,
      leaveHideSeekMatch,
      registerQuizArenaRoom,
      leaveQuizArenaRoom,
      getActivityElapsedLabel,
    ]
  );

  return (
    <GlobalActivityContext.Provider value={contextValue}>
      <ActivityClockContext.Provider value={nowMs}>
        {children}
      </ActivityClockContext.Provider>
    </GlobalActivityContext.Provider>
  );
}

export function useGlobalActivities(): GlobalActivityContextValue {
  const ctx = useContext(GlobalActivityContext);
  if (!ctx) {
    throw new Error('useGlobalActivities debe usarse dentro de GlobalActivityProvider');
  }
  return ctx;
}

export function useActivityClock(): number {
  return useContext(ActivityClockContext);
}
