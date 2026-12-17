import { apiFetch, getAuthToken } from '../../lib/api.ts';
import type {
  PersistentActivityItem,
  PersistentStudySessionState,
  PersistentTimerState,
  PomodoroPhase,
  TimerMode,
} from './ActivityRegistry.ts';

const LOCAL_CACHE_PREFIX = 'mystudent:activities:v1:';
const HIDE_SEEK_RESUME_KEY = 'mystudent:hide-seek:resume';
const MAX_CACHE_AGE_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_POMODORO_WORK_MS = 25 * 60 * 1000;
export const DEFAULT_POMODORO_SHORT_BREAK_MS = 5 * 60 * 1000;
export const DEFAULT_POMODORO_LONG_BREAK_MS = 15 * 60 * 1000;

export function createInitialTimerState(
  mode: TimerMode,
  opts?: {
    label?: string;
    durationMs?: number;
    workDurationMs?: number;
    shortBreakMs?: number;
    longBreakMs?: number;
    serverSkewMs?: number;
    nowMs?: number;
  }
): PersistentTimerState {
  const nowIso = new Date((opts?.nowMs ?? Date.now()) + (opts?.serverSkewMs ?? 0)).toISOString();
  const workMs = opts?.workDurationMs ?? DEFAULT_POMODORO_WORK_MS;
  const shortMs = opts?.shortBreakMs ?? DEFAULT_POMODORO_SHORT_BREAK_MS;
  const longMs = opts?.longBreakMs ?? DEFAULT_POMODORO_LONG_BREAK_MS;
  const durationMs =
    mode === 'POMODORO'
      ? workMs
      : mode === 'COUNTDOWN'
      ? Math.max(1000, opts?.durationMs ?? 15 * 60 * 1000)
      : 0;

  return {
    mode,
    status: 'ACTIVE',
    label:
      opts?.label ||
      (mode === 'POMODORO'
        ? 'Pomodoro · Enfoque'
        : mode === 'COUNTDOWN'
        ? 'Cuenta atrás'
        : 'Cronómetro de estudio'),
    startedAt: nowIso,
    lastResumedAt: nowIso,
    pausedAt: null,
    accumulatedMs: 0,
    durationMs,
    phase: 'WORK',
    cycleIndex: 1,
    workDurationMs: workMs,
    shortBreakMs: shortMs,
    longBreakMs: longMs,
    completedCycles: 0,
    serverSkewMs: opts?.serverSkewMs ?? 0,
  };
}

export function computeTimerElapsedMs(
  state: Pick<
    PersistentTimerState,
    'status' | 'accumulatedMs' | 'lastResumedAt' | 'serverSkewMs'
  >,
  nowMs = Date.now()
): number {
  let total = Math.max(0, state.accumulatedMs || 0);
  if (state.status === 'ACTIVE' && state.lastResumedAt) {
    const resumedMs = Date.parse(state.lastResumedAt);
    if (!Number.isNaN(resumedMs)) {
      const effectiveNow = nowMs + (state.serverSkewMs || 0);
      total += Math.max(0, effectiveNow - resumedMs);
    }
  }
  return total;
}

export function computeStudySessionElapsedSeconds(
  state: Pick<
    PersistentStudySessionState,
    'status' | 'accumulatedSeconds' | 'lastResumedAt' | 'serverSkewMs'
  >,
  nowMs = Date.now()
): number {
  let total = Math.max(0, state.accumulatedSeconds || 0);
  if (state.status === 'ACTIVE' && state.lastResumedAt) {
    const resumedMs = Date.parse(state.lastResumedAt);
    if (!Number.isNaN(resumedMs)) {
      const effectiveNow = nowMs + (state.serverSkewMs || 0);
      total += Math.max(0, Math.floor((effectiveNow - resumedMs) / 1000));
    }
  }
  return total;
}

export function computeTimerRemainingMs(
  state: PersistentTimerState,
  nowMs = Date.now()
): number {
  if (state.mode === 'STOPWATCH') return 0;
  return Math.max(0, state.durationMs - computeTimerElapsedMs(state, nowMs));
}

export function pauseTimerState(
  state: PersistentTimerState,
  nowMs = Date.now()
): PersistentTimerState {
  if (state.status !== 'ACTIVE') return state;
  const elapsed = computeTimerElapsedMs(state, nowMs);
  const nowIso = new Date(nowMs + (state.serverSkewMs || 0)).toISOString();
  return {
    ...state,
    status: 'PAUSED',
    accumulatedMs: elapsed,
    lastResumedAt: null,
    pausedAt: nowIso,
  };
}

export function resumeTimerState(
  state: PersistentTimerState,
  nowMs = Date.now()
): PersistentTimerState {
  if (state.status !== 'PAUSED') return state;
  const nowIso = new Date(nowMs + (state.serverSkewMs || 0)).toISOString();
  return {
    ...state,
    status: 'ACTIVE',
    lastResumedAt: nowIso,
    pausedAt: null,
  };
}

export function getNextPomodoroPhase(
  currentPhase: PomodoroPhase,
  currentCycleIndex: number,
  workMs: number,
  shortMs: number,
  longMs: number
): {
  phase: PomodoroPhase;
  cycleIndex: number;
  durationMs: number;
  label: string;
  completedWorkIncrement: number;
} {
  if (currentPhase === 'WORK') {
    const isLongBreak = currentCycleIndex % 4 === 0;
    return {
      phase: isLongBreak ? 'LONG_BREAK' : 'SHORT_BREAK',
      cycleIndex: currentCycleIndex,
      durationMs: isLongBreak ? longMs : shortMs,
      label: isLongBreak ? 'Pomodoro · Descanso largo' : 'Pomodoro · Descanso corto',
      completedWorkIncrement: 1,
    };
  }
  return {
    phase: 'WORK',
    cycleIndex: currentCycleIndex + 1,
    durationMs: workMs,
    label: `Pomodoro · Bloque ${currentCycleIndex + 1}`,
    completedWorkIncrement: 0,
  };
}

/**
 * Advances Pomodoro or Countdown state strictly from wall-clock timestamps,
 * so background tab throttling or browser suspension never drops elapsed time.
 */
export function advanceTimerIfElapsed(
  state: PersistentTimerState,
  nowMs = Date.now()
): { nextState: PersistentTimerState; transitioned: boolean; completedNow: boolean } {
  if (state.status !== 'ACTIVE' || state.mode === 'STOPWATCH') {
    return { nextState: state, transitioned: false, completedNow: false };
  }

  let current = state;
  let transitioned = false;
  let completedNow = false;

  if (current.mode === 'COUNTDOWN') {
    const remaining = computeTimerRemainingMs(current, nowMs);
    if (remaining <= 0) {
      return {
        nextState: {
          ...current,
          status: 'COMPLETED',
          accumulatedMs: current.durationMs,
          lastResumedAt: null,
          pausedAt: new Date(nowMs + (current.serverSkewMs || 0)).toISOString(),
        },
        transitioned: true,
        completedNow: true,
      };
    }
    return { nextState: current, transitioned: false, completedNow: false };
  }

  // POMODORO: catch up across one or more phases if the tab slept for a long period
  let safety = 0;
  while (safety < 12) {
    safety += 1;
    const elapsed = computeTimerElapsedMs(current, nowMs);
    if (elapsed < current.durationMs) break;

    transitioned = true;
    const overflowMs = elapsed - current.durationMs;
    const nextPhaseInfo = getNextPomodoroPhase(
      current.phase,
      current.cycleIndex,
      current.workDurationMs,
      current.shortBreakMs,
      current.longBreakMs
    );

    const effectiveNowMs = nowMs + (current.serverSkewMs || 0);
    const phaseStartMs = effectiveNowMs - overflowMs;
    current = {
      ...current,
      phase: nextPhaseInfo.phase,
      cycleIndex: nextPhaseInfo.cycleIndex,
      durationMs: nextPhaseInfo.durationMs,
      label: nextPhaseInfo.label,
      completedCycles: current.completedCycles + nextPhaseInfo.completedWorkIncrement,
      accumulatedMs: 0,
      lastResumedAt: new Date(phaseStartMs).toISOString(),
      pausedAt: null,
    };
  }

  return { nextState: current, transitioned, completedNow };
}

export function readLocalActivitiesCache(userId: string): PersistentActivityItem[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(`${LOCAL_CACHE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { savedAt?: number; items?: PersistentActivityItem[] };
    if (!parsed || !Array.isArray(parsed.items)) return [];
    if (parsed.savedAt && Date.now() - parsed.savedAt > MAX_CACHE_AGE_MS) {
      window.localStorage.removeItem(`${LOCAL_CACHE_PREFIX}${userId}`);
      return [];
    }
    const now = Date.now();
    return parsed.items.filter((item) => {
      if (!item?.activityKey || !item?.kind) return false;
      if (item.ephemeral) return false;
      if (item.expiresAt) {
        const exp = Date.parse(item.expiresAt);
        if (!Number.isNaN(exp) && exp <= now) return false;
      }
      return true;
    });
  } catch {
    return [];
  }
}

export function writeLocalActivitiesCache(userId: string, items: PersistentActivityItem[]): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const persistable = items.filter((item) => !item.ephemeral && item.status !== 'COMPLETED');
    if (persistable.length === 0) {
      window.localStorage.removeItem(`${LOCAL_CACHE_PREFIX}${userId}`);
      return;
    }
    window.localStorage.setItem(
      `${LOCAL_CACHE_PREFIX}${userId}`,
      JSON.stringify({ savedAt: Date.now(), items: persistable })
    );
  } catch {
    // ignore quota errors
  }
}

export function clearLocalActivitiesCache(userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (userId) {
      window.localStorage.removeItem(`${LOCAL_CACHE_PREFIX}${userId}`);
    } else {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(LOCAL_CACHE_PREFIX)) keysToRemove.push(k);
      }
      keysToRemove.forEach((k) => window.localStorage.removeItem(k));
    }
    window.sessionStorage.removeItem(HIDE_SEEK_RESUME_KEY);
  } catch {
    // ignore storage errors
  }
}

export interface ServerActiveActivitiesPayload {
  serverTime: string;
  activities: PersistentActivityItem[];
  reconciled: {
    studySession: {
      id: string;
      subjectId: string | null;
      subjectName: string;
      description: string;
      status: 'ACTIVE' | 'PAUSED';
      startedAt: string;
      lastResumedAt: string | null;
      pausedAt: string | null;
      accumulatedSeconds: number;
    } | null;
    studyRooms: Array<{
      roomId: string;
      name: string;
      subjectLabel: string;
      lastSeenAt: string;
      joinedAt: string;
    }>;
    partyRooms: Array<{
      roomId: string;
      code: string;
      name: string;
      status: string;
      currentGame: string | null;
      phase: string;
      currentRound: number;
      totalRounds: number;
      lastSeenAt: string;
    }>;
    quizArenaRooms?: Array<{
      roomId: string;
      code: string;
      title: string;
      mode: string;
      status: string;
      lastSeenAt: string;
    }>;
  };
}

export async function fetchActiveActivitiesFromServer(): Promise<ServerActiveActivitiesPayload> {
  return apiFetch<ServerActiveActivitiesPayload>('/api/activities/active');
}

export async function upsertActivityOnServer(
  item: PersistentActivityItem
): Promise<{ serverTime?: string } | null> {
  if (item.ephemeral) return null;
  return apiFetch<{ serverTime?: string }>('/api/activities/upsert', {
    method: 'PUT',
    body: JSON.stringify({
      activityKey: item.activityKey,
      kind: item.kind,
      resourceId: item.resourceId,
      title: item.title,
      subtitle: item.subtitle,
      route: item.route,
      subTab: item.subTab ?? null,
      status: item.status,
      sessionId: item.sessionId,
      activeTabId: item.activeTabId,
      state: item.state,
      startedAt: item.startedAt,
      expiresAt: item.expiresAt ?? null,
    }),
  });
}

export async function deleteActivityFromServer(activityKey: string): Promise<void> {
  await apiFetch(`/api/activities/${encodeURIComponent(activityKey)}`, {
    method: 'DELETE',
  });
}

export async function sendActivitiesHeartbeat(
  activityKeys: string[],
  sessionId: string,
  activeTabId: string,
  opts?: { keepalive?: boolean }
): Promise<{ serverTime?: string } | null> {
  if (activityKeys.length === 0) return null;
  if (opts?.keepalive && typeof fetch !== 'undefined') {
    const token = await getAuthToken();
    if (!token) return null;
    await fetch('/api/activities/heartbeat', {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ activityKeys, sessionId, activeTabId }),
    }).catch(() => {});
    return null;
  }
  return apiFetch<{ serverTime?: string }>('/api/activities/heartbeat', {
    method: 'POST',
    body: JSON.stringify({ activityKeys, sessionId, activeTabId }),
  });
}

export async function sendLogoutCleanupToServer(activityKeys?: string[]): Promise<void> {
  await apiFetch('/api/activities/logout-cleanup', {
    method: 'POST',
    body: JSON.stringify({
      activityKeys: activityKeys && activityKeys.length > 0 ? activityKeys : undefined,
      clearAllEphemeral: true,
    }),
  });
}
