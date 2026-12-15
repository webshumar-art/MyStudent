import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDurationMs,
  makeAudioPlayerActivityKey,
  makeHideSeekActivityKey,
  makePartyActivityKey,
  makeStudyRoomActivityKey,
  makeStudySessionActivityKey,
  makeTimerActivityKey,
  makeVoiceCallActivityKey,
  sortActivitiesForDisplay,
  type PersistentActivityItem,
} from '../src/services/activityPersistence/ActivityRegistry.ts';
import {
  advanceTimerIfElapsed,
  computeStudySessionElapsedSeconds,
  computeTimerElapsedMs,
  computeTimerRemainingMs,
  createInitialTimerState,
  pauseTimerState,
  resumeTimerState,
} from '../src/services/activityPersistence/PersistentActivityState.ts';
import { reconcileRecoveredActivities } from '../src/services/activityPersistence/ActivityRecoveryManager.ts';
import { BackgroundConnectionManager } from '../src/services/activityPersistence/BackgroundConnectionManager.ts';
import { GlobalSessionManager } from '../src/services/activityPersistence/GlobalSessionManager.ts';

test('Scenario 1: BackgroundConnectionManager keeps Study Room session alive across UI detaches and releases on explicit close', () => {
  const manager = new BackgroundConnectionManager();
  const roomId = '11111111-1111-4111-8111-111111111111';
  const session = manager.ensureStudyRoom(roomId, 'user-1');

  // Calling ensureStudyRoom again reuses exact same background instance (no duplicate connection)
  const sameSession = manager.ensureStudyRoom(roomId, 'user-1');
  assert.equal(session, sameSession);
  assert.deepEqual(manager.getActiveStudyRoomIds(), [roomId]);

  // Simulate UI view mounting, receiving cached data, then unmounting during route navigation
  const unsub = session.subscribeState(() => {});
  session.setCachedData({
    room: {
      id: roomId,
      slug: 'calculo-ii',
      name: 'Cálculo II',
      description: '',
      creatorId: 'user-1',
      subjectId: null,
      subjectLabel: 'Matemáticas',
      topic: 'Integrales',
      language: 'es',
      educationLevel: 'Universidad',
      tagsJson: [],
      visibility: 'PUBLIC',
      status: 'ACTIVE',
      lockNewJoins: false,
      maxParticipants: 12,
      allowVoice: true,
      allowChallenges: true,
      allowParticipantMaterials: true,
      allowParticipantTasks: true,
      whiteboardEditMode: 'ALL',
      sharedAiConversationId: null,
      activeMembersCount: 1,
      myMembership: null,
      creatorPublic: null,
      hasActiveTimer: false,
      lastActivityAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    },
    members: [],
    whiteboard: {
      roomId,
      version: 1,
      elementsJson: [],
      aiBlocksJson: null,
      viewportJson: { x: 0, y: 0, zoom: 1 },
      updatedBy: null,
      updatedAt: new Date().toISOString(),
    },
    snapshots: [],
    messages: [],
    aiMessages: [],
    materials: [],
    challenges: [],
    tasks: [],
    timer: null,
    invitations: [],
    friends: [],
    voicePeers: [],
  });
  unsub(); // Navigate away

  // Background session & cached state remain alive
  assert.equal(manager.getStudyRoom(roomId), session);
  assert.equal(manager.getStudyRoom(roomId)?.getSnapshot().data?.room.name, 'Cálculo II');
  assert.equal(manager.getOpenConnectionCount(), 1);

  // Explicit leave terminates background session cleanly
  manager.closeStudyRoom(roomId, { sendLeave: true });
  assert.equal(manager.getStudyRoom(roomId), null);
  assert.equal(manager.getOpenConnectionCount(), 0);
});

test('Scenario 2: Timestamp math preserves timers & study sessions accurately across pause, resume, skew, and background sleep', () => {
  const t0 = 1_700_000_000_000;
  let timer = createInitialTimerState('POMODORO', {
    workDurationMs: 25 * 60_000,
    shortBreakMs: 5 * 60_000,
    longBreakMs: 15 * 60_000,
    nowMs: t0,
  });

  // 10 minutes pass while user is in another section
  assert.equal(computeTimerElapsedMs(timer, t0 + 10 * 60_000), 10 * 60_000);
  assert.equal(computeTimerRemainingMs(timer, t0 + 10 * 60_000), 15 * 60_000);

  // Pause for 5 minutes — elapsed time stays frozen at 10m
  timer = pauseTimerState(timer, t0 + 10 * 60_000);
  assert.equal(timer.status, 'PAUSED');
  assert.equal(computeTimerElapsedMs(timer, t0 + 15 * 60_000), 10 * 60_000);

  // Resume and simulate 16 minutes passing (total 26m -> auto-transitions from WORK to SHORT_BREAK with 1m elapsed in break)
  timer = resumeTimerState(timer, t0 + 15 * 60_000);
  const { nextState, transitioned, completedNow } = advanceTimerIfElapsed(
    timer,
    t0 + 31 * 60_000
  );
  assert.equal(transitioned, true);
  assert.equal(completedNow, false);
  assert.equal(nextState.phase, 'SHORT_BREAK');
  assert.equal(nextState.completedCycles, 1);
  assert.equal(computeTimerRemainingMs(nextState, t0 + 31 * 60_000), 4 * 60_000);

  // Countdown completion after target expires in background
  const countdown = createInitialTimerState('COUNTDOWN', {
    durationMs: 120_000,
    nowMs: t0,
  });
  const cdRes = advanceTimerIfElapsed(countdown, t0 + 125_000);
  assert.equal(cdRes.completedNow, true);
  assert.equal(cdRes.nextState.status, 'COMPLETED');

  // Study session elapsed calculation with server skew
  const sec = computeStudySessionElapsedSeconds(
    {
      status: 'ACTIVE',
      accumulatedSeconds: 120,
      lastResumedAt: new Date(t0 + 2_000).toISOString(),
      serverSkewMs: 2_000,
    },
    t0 + 60_000
  );
  assert.equal(sec, 180);
  assert.equal(formatDurationMs(65_000), '01:05');
  assert.equal(formatDurationMs(3_665_000, { includeHoursAlways: true }), '01:01:05');
});

test('Scenario 3: Party & Hide & Seek connections persist off-route when active and release idle connections off-games', () => {
  const manager = new BackgroundConnectionManager();

  // Idle Hide & Seek disconnects when leaving games route if not in a match
  assert.equal(manager.hideSeek.hasActiveMatch(), false);
  manager.releaseIdleConnections('study');
  assert.equal(manager.hideSeek.getSnapshot().connection, 'idle');

  // Active Party match stays alive across navigation until closed explicitly
  const party = manager.ensurePartyRoom({
    roomId: 'party-room-1',
    userId: 'user-1',
    displayName: 'Alex',
    initialState: {
      room: {
        id: 'party-room-1',
        code: 'ABCD12',
        name: 'Sala Historia',
        visibility: 'PRIVATE',
        status: 'IN_GAME',
        hostId: 'user-1',
        hostName: 'Alex',
        maxPlayers: 8,
        minPlayers: 2,
        allowSpectators: true,
        autoStart: false,
        voteNextGame: true,
        voiceEnabled: false,
        selectedGames: ['IMPOSTOR'],
        currentGame: 'IMPOSTOR',
        roundDurationSec: 75,
        targetScore: 0,
        totalRounds: 3,
        currentRound: 1,
        roundsPerGame: 1,
        currentGameRound: 1,
        gameBlockNumber: 1,
        phase: 'CLUE',
        phaseEndsAt: null,
        playerCount: 3,
        spectatorCount: 0,
        stateVersion: 4,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      myUserId: 'user-1',
      myRole: 'HOST',
      players: [],
      spectators: [],
      activeRound: null,
      chatMessages: [],
      matchSummary: null,
    },
  });

  assert.equal(manager.getPartyRoom(), party);
  assert.equal(manager.getOpenConnectionCount(), 1);
  assert.equal(party.getSnapshot().roomState?.room.code, 'ABCD12');

  manager.closePartyRoom('party-room-1', { sendLeave: true });
  assert.equal(manager.getPartyRoom(), null);
  assert.equal(manager.getOpenConnectionCount(), 0);
});

test('Scenario 4: Multiple simultaneous activities sort deterministically with unique keys', () => {
  const now = new Date().toISOString();
  const base = {
    resourceId: 'res-1',
    title: 'Test',
    subtitle: '',
    route: 'study' as const,
    status: 'ACTIVE' as const,
    sessionId: 'sess-1',
    activeTabId: 'tab-1',
    startedAt: now,
    lastHeartbeatAt: now,
    updatedAt: now,
    state: {},
  };

  const unsorted: PersistentActivityItem[] = [
    { ...base, activityKey: makeAudioPlayerActivityKey(), kind: 'AUDIO_PLAYER' },
    { ...base, activityKey: makeTimerActivityKey('POMODORO'), kind: 'TIMER' },
    { ...base, activityKey: makeStudyRoomActivityKey('room-1'), kind: 'STUDY_ROOM' },
    { ...base, activityKey: makeHideSeekActivityKey(), kind: 'HIDE_SEEK_MATCH' },
    { ...base, activityKey: makeVoiceCallActivityKey('room-1'), kind: 'VOICE_CALL' },
    { ...base, activityKey: makeStudySessionActivityKey('s-1'), kind: 'STUDY_SESSION' },
    { ...base, activityKey: makePartyActivityKey('p-1'), kind: 'PARTY_MATCH' },
  ];

  const sorted = sortActivitiesForDisplay(unsorted);
  assert.deepEqual(
    sorted.map((s) => s.kind),
    [
      'HIDE_SEEK_MATCH',
      'PARTY_MATCH',
      'STUDY_ROOM',
      'VOICE_CALL',
      'STUDY_SESSION',
      'TIMER',
      'AUDIO_PLAYER',
    ]
  );
});

test('Scenario 5 & 6: ActivityRecoveryManager restores valid server/local state, drops closed rooms, and catches up elapsed timers', () => {
  const t0 = 1_700_000_000_000;
  const expiredCountdown = createInitialTimerState('COUNTDOWN', {
    durationMs: 60_000,
    nowMs: t0 - 120_000,
  });
  const activePomodoro = createInitialTimerState('POMODORO', {
    workDurationMs: 25 * 60_000,
    nowMs: t0 - 5 * 60_000,
  });

  const localItems: PersistentActivityItem[] = [
    {
      activityKey: makeStudyRoomActivityKey('stale-closed-room'),
      kind: 'STUDY_ROOM',
      resourceId: 'stale-closed-room',
      title: 'Sala Cerrada',
      subtitle: '',
      route: 'study',
      subTab: 'study_rooms',
      status: 'ACTIVE',
      sessionId: 'sess-old',
      activeTabId: 'tab-old',
      startedAt: new Date(t0 - 10_000).toISOString(),
      lastHeartbeatAt: new Date(t0 - 10_000).toISOString(),
      updatedAt: new Date(t0 - 10_000).toISOString(),
      state: {},
    },
    {
      activityKey: makeTimerActivityKey('COUNTDOWN'),
      kind: 'TIMER',
      resourceId: 'countdown',
      title: 'Countdown expirado',
      subtitle: '',
      route: 'study',
      subTab: 'focus',
      status: 'ACTIVE',
      sessionId: 'sess-old',
      activeTabId: 'tab-old',
      startedAt: expiredCountdown.startedAt,
      lastHeartbeatAt: new Date(t0).toISOString(),
      updatedAt: new Date(t0).toISOString(),
      state: { ...expiredCountdown },
    },
    {
      activityKey: makeTimerActivityKey('POMODORO'),
      kind: 'TIMER',
      resourceId: 'pomodoro',
      title: activePomodoro.label,
      subtitle: '',
      route: 'study',
      subTab: 'focus',
      status: 'ACTIVE',
      sessionId: 'sess-old',
      activeTabId: 'tab-old',
      startedAt: activePomodoro.startedAt,
      lastHeartbeatAt: new Date(t0).toISOString(),
      updatedAt: new Date(t0).toISOString(),
      state: { ...activePomodoro },
    },
  ];

  const recovered = reconcileRecoveredActivities({
    userId: 'user-1',
    sessionId: 'sess-new',
    tabId: 'tab-new',
    localItems,
    nowMs: t0,
    serverPayload: {
      serverTime: new Date(t0 + 1500).toISOString(),
      activities: [],
      reconciled: {
        studySession: {
          id: 'study-1',
          subjectId: null,
          subjectName: 'Física',
          description: 'Dinámica',
          status: 'ACTIVE',
          startedAt: new Date(t0 - 300_000).toISOString(),
          lastResumedAt: new Date(t0 - 300_000).toISOString(),
          pausedAt: null,
          accumulatedSeconds: 0,
        },
        studyRooms: [
          {
            roomId: 'live-room-1',
            name: 'Grupo Física',
            subjectLabel: 'Física',
            lastSeenAt: new Date(t0).toISOString(),
            joinedAt: new Date(t0 - 600_000).toISOString(),
          },
        ],
        partyRooms: [
          {
            roomId: 'party-live-1',
            code: 'XYZ999',
            name: 'Trivia Nocturna',
            status: 'IN_GAME',
            currentGame: 'MOST_LIKELY',
            phase: 'VOTING',
            currentRound: 2,
            totalRounds: 5,
            lastSeenAt: new Date(t0).toISOString(),
          },
        ],
      },
    },
  });

  assert.equal(recovered.serverSkewMs, 1500);
  assert.equal(recovered.studySession?.sessionId, 'study-1');
  assert.deepEqual(recovered.activeStudyRoomIds, ['live-room-1']);
  assert.equal(recovered.activePartyRoomId, 'party-live-1');

  const keys = new Set(recovered.items.map((i) => i.activityKey));
  // Stale room and expired countdown are cleaned out
  assert.equal(keys.has(makeStudyRoomActivityKey('stale-closed-room')), false);
  assert.equal(keys.has(makeTimerActivityKey('COUNTDOWN')), false);
  // Active study room, party match, study session, and active pomodoro are recovered
  assert.equal(keys.has(makeStudyRoomActivityKey('live-room-1')), true);
  assert.equal(keys.has(makePartyActivityKey('party-live-1')), true);
  assert.equal(keys.has(makeStudySessionActivityKey('study-1')), true);
  assert.equal(keys.has(makeTimerActivityKey('POMODORO')), true);
});

test('Scenario 7: GlobalSessionManager generates distinct session/tab identities and coordinates clean logout teardown', () => {
  const sm1 = new GlobalSessionManager();
  sm1.start('user-1');
  assert.ok(sm1.tabId.startsWith('tab_'));
  assert.ok(sm1.sessionId.startsWith('sess_'));
  assert.equal(sm1.getIsLeaderTab(), true);

  sm1.claimExclusiveSocket('hide-seek');
  assert.equal(sm1.ownsExclusiveSocket('hide-seek'), true);

  const manager = new BackgroundConnectionManager();
  manager.ensureStudyRoom('room-logout', 'user-1');
  assert.equal(manager.getOpenConnectionCount(), 1);

  manager.disconnectAll({ sendLeave: true, clearHideSeekResume: true });
  sm1.destroy();
  assert.equal(manager.getOpenConnectionCount(), 0);
});
