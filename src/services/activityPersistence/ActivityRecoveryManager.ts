import {
  makePartyActivityKey,
  makeQuizArenaActivityKey,
  makeStudyRoomActivityKey,
  makeStudySessionActivityKey,
  type PersistentActivityItem,
  type PersistentStudySessionState,
  type PersistentTimerState,
} from './ActivityRegistry.ts';
import {
  advanceTimerIfElapsed,
  fetchActiveActivitiesFromServer,
  readLocalActivitiesCache,
  writeLocalActivitiesCache,
  type ServerActiveActivitiesPayload,
} from './PersistentActivityState.ts';

export interface RecoveredActivitiesResult {
  serverSkewMs: number;
  items: PersistentActivityItem[];
  studySession: PersistentStudySessionState | null;
  activeStudyRoomIds: string[];
  activePartyRoomId: string | null;
  activeQuizArenaRoomId: string | null;
}

export function reconcileRecoveredActivities(opts: {
  userId: string;
  sessionId: string;
  tabId: string;
  localItems: PersistentActivityItem[];
  serverPayload?: ServerActiveActivitiesPayload | null;
  nowMs?: number;
}): RecoveredActivitiesResult {
  const nowMs = opts.nowMs ?? Date.now();
  const map = new Map<string, PersistentActivityItem>();

  // 1. Seed from valid non-expired local items first
  for (const local of opts.localItems) {
    if (!local || local.ephemeral || local.status === 'COMPLETED') continue;
    if (local.expiresAt && Date.parse(local.expiresAt) <= nowMs) continue;
    map.set(local.activityKey, { ...local });
  }

  let serverSkewMs = 0;
  let studySession: PersistentStudySessionState | null = null;
  const activeStudyRoomIds: string[] = [];
  let activePartyRoomId: string | null = null;
  let activeQuizArenaRoomId: string | null = null;

  if (opts.serverPayload) {
    const serverMs = Date.parse(opts.serverPayload.serverTime);
    if (!Number.isNaN(serverMs)) {
      serverSkewMs = serverMs - nowMs;
    }

    const { reconciled, activities } = opts.serverPayload;
    const validStudyRoomIds = new Set(reconciled.studyRooms.map((r) => r.roomId));
    const validPartyRoomIds = new Set(reconciled.partyRooms.map((r) => r.roomId));
    const validQuizArenaRoomIds = new Set((reconciled.quizArenaRooms || []).map((q) => q.roomId));

    // Prune stale local rooms/sessions contradicted by server ground truth
    for (const [key, item] of Array.from(map.entries())) {
      if (item.kind === 'STUDY_ROOM' && !validStudyRoomIds.has(item.resourceId)) {
        map.delete(key);
      } else if (item.kind === 'PARTY_MATCH' && !validPartyRoomIds.has(item.resourceId)) {
        map.delete(key);
      } else if (item.kind === 'QUIZ_ARENA_MATCH' && !validQuizArenaRoomIds.has(item.resourceId)) {
        map.delete(key);
      } else if (
        item.kind === 'STUDY_SESSION' &&
        (!reconciled.studySession || reconciled.studySession.id !== item.resourceId)
      ) {
        map.delete(key);
      }
    }

    // Merge server-persisted activities (prefer newer updatedAt)
    for (const srv of activities) {
      if (!srv || srv.status === 'COMPLETED') continue;
      if (srv.kind === 'STUDY_ROOM' && !validStudyRoomIds.has(srv.resourceId)) continue;
      if (srv.kind === 'PARTY_MATCH' && !validPartyRoomIds.has(srv.resourceId)) continue;
      if (srv.kind === 'QUIZ_ARENA_MATCH' && !validQuizArenaRoomIds.has(srv.resourceId)) continue;
      const existing = map.get(srv.activityKey);
      if (!existing || Date.parse(srv.updatedAt) >= Date.parse(existing.updatedAt)) {
        map.set(srv.activityKey, { ...srv });
      }
    }

    // Reconcile authoritative open study session
    if (reconciled.studySession) {
      const s = reconciled.studySession;
      studySession = {
        sessionId: s.id,
        subjectId: s.subjectId,
        subjectName: s.subjectName,
        description: s.description,
        status: s.status,
        startedAt: s.startedAt,
        lastResumedAt: s.lastResumedAt,
        pausedAt: s.pausedAt,
        accumulatedSeconds: s.accumulatedSeconds,
        serverSkewMs,
      };
      const key = makeStudySessionActivityKey(s.id);
      map.set(key, {
        activityKey: key,
        kind: 'STUDY_SESSION',
        resourceId: s.id,
        title: s.subjectName || 'Sesión de estudio',
        subtitle: s.description || (s.status === 'PAUSED' ? 'En pausa' : 'En curso'),
        route: 'study',
        subTab: 'focus',
        status: s.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE',
        sessionId: opts.sessionId,
        activeTabId: opts.tabId,
        startedAt: s.startedAt,
        lastHeartbeatAt: new Date(nowMs).toISOString(),
        updatedAt: new Date(nowMs).toISOString(),
        state: { ...studySession },
      });
    }

    // Reconcile active Study Rooms & Party Rooms
    for (const r of reconciled.studyRooms) {
      const key = makeStudyRoomActivityKey(r.roomId);
      activeStudyRoomIds.push(r.roomId);
      if (!map.has(key)) {
        map.set(key, {
          activityKey: key,
          kind: 'STUDY_ROOM',
          resourceId: r.roomId,
          title: r.name,
          subtitle: r.subjectLabel || 'Sala de estudio',
          route: 'study',
          subTab: 'study_rooms',
          status: 'ACTIVE',
          sessionId: opts.sessionId,
          activeTabId: opts.tabId,
          startedAt: r.joinedAt,
          lastHeartbeatAt: r.lastSeenAt,
          updatedAt: r.lastSeenAt,
          state: { roomId: r.roomId, name: r.name, subjectLabel: r.subjectLabel },
        });
      }
    }

    if (reconciled.partyRooms[0]) {
      const p = reconciled.partyRooms[0];
      activePartyRoomId = p.roomId;
      const key = makePartyActivityKey(p.roomId);
      const existing = map.get(key);
      map.set(key, {
        ...(existing || {}),
        activityKey: key,
        kind: 'PARTY_MATCH',
        resourceId: p.roomId,
        title: p.name || `Sala ${p.code}`,
        subtitle:
          p.status === 'IN_GAME'
            ? `Ronda ${p.currentRound}/${p.totalRounds}`
            : p.status === 'ROUND_RESULTS'
            ? 'Resultados de ronda'
            : `Sala ${p.code} · Lobby`,
        route: 'party',
        subTab: null,
        status: 'ACTIVE',
        sessionId: opts.sessionId,
        activeTabId: opts.tabId,
        startedAt: existing?.startedAt || p.lastSeenAt,
        lastHeartbeatAt: new Date(nowMs).toISOString(),
        updatedAt: new Date(nowMs).toISOString(),
        state: {
          ...(existing?.state || {}),
          roomId: p.roomId,
          code: p.code,
          status: p.status,
          currentGame: p.currentGame,
        },
      });
    }
    if (reconciled.quizArenaRooms?.[0]) {
      const q = reconciled.quizArenaRooms[0];
      activeQuizArenaRoomId = q.roomId;
      const key = makeQuizArenaActivityKey(q.roomId);
      const existing = map.get(key);
      map.set(key, {
        ...(existing || {}),
        activityKey: key,
        kind: 'QUIZ_ARENA_MATCH',
        resourceId: q.roomId,
        title: q.title || `Quiz Arena · ${q.code}`,
        subtitle:
          q.status === 'ACTIVE'
            ? `Partida en directo · ${q.mode.replace('QUIZ_', '')}`
            : `Sala ${q.code} · Lobby`,
        route: 'quiz_arena',
        subTab: null,
        status: 'ACTIVE',
        sessionId: opts.sessionId,
        activeTabId: opts.tabId,
        startedAt: existing?.startedAt || q.lastSeenAt,
        lastHeartbeatAt: new Date(nowMs).toISOString(),
        updatedAt: new Date(nowMs).toISOString(),
        state: {
          ...(existing?.state || {}),
          roomId: q.roomId,
          code: q.code,
          status: q.status,
          mode: q.mode,
        },
      });
    }
  } else {
    // Offline local recovery: preserve rooms/studySession present in cache
    for (const item of map.values()) {
      if (item.kind === 'STUDY_ROOM' && item.resourceId) {
        activeStudyRoomIds.push(item.resourceId);
      } else if (item.kind === 'PARTY_MATCH' && item.resourceId && !activePartyRoomId) {
        activePartyRoomId = item.resourceId;
      } else if (item.kind === 'QUIZ_ARENA_MATCH' && item.resourceId && !activeQuizArenaRoomId) {
        activeQuizArenaRoomId = item.resourceId;
      } else if (item.kind === 'STUDY_SESSION' && item.state) {
        const s = item.state as unknown as PersistentStudySessionState;
        if (s?.sessionId) studySession = s;
      }
    }
  }

  // Catch up any active TIMER items using elapsed wall-clock timestamps
  for (const [key, item] of Array.from(map.entries())) {
    if (item.kind !== 'TIMER' || !item.state) continue;
    const timerState = item.state as unknown as PersistentTimerState;
    if (!timerState?.mode) continue;
    const adjusted: PersistentTimerState = {
      ...timerState,
      serverSkewMs: serverSkewMs || timerState.serverSkewMs || 0,
    };
    const { nextState, completedNow } = advanceTimerIfElapsed(adjusted, nowMs);
    if (completedNow || nextState.status === 'COMPLETED') {
      map.delete(key);
    } else {
      map.set(key, {
        ...item,
        title: nextState.label,
        status: nextState.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE',
        state: { ...nextState },
      });
    }
  }

  return {
    serverSkewMs,
    items: Array.from(map.values()),
    studySession,
    activeStudyRoomIds,
    activePartyRoomId,
    activeQuizArenaRoomId,
  };
}

export class ActivityRecoveryManager {
  async recoverForUser(opts: {
    userId: string;
    sessionId: string;
    tabId: string;
  }): Promise<RecoveredActivitiesResult> {
    const localItems = readLocalActivitiesCache(opts.userId);
    let serverPayload: ServerActiveActivitiesPayload | null = null;
    try {
      serverPayload = await fetchActiveActivitiesFromServer();
    } catch {
      serverPayload = null;
    }

    const result = reconcileRecoveredActivities({
      userId: opts.userId,
      sessionId: opts.sessionId,
      tabId: opts.tabId,
      localItems,
      serverPayload,
    });

    writeLocalActivitiesCache(opts.userId, result.items);
    return result;
  }
}

export const activityRecoveryManager = new ActivityRecoveryManager();
