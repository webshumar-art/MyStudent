import type { AnyAppRoute } from '../../types/mystudent.ts';

export type ActivityKind =
  | 'STUDY_ROOM'
  | 'PARTY_MATCH'
  | 'HIDE_SEEK_MATCH'
  | 'QUIZ_ARENA_MATCH'
  | 'STUDY_SESSION'
  | 'TIMER'
  | 'VOICE_AI'
  | 'VOICE_CALL'
  | 'AUDIO_PLAYER';

export type ActivityStatus = 'ACTIVE' | 'PAUSED' | 'RECONNECTING' | 'COMPLETED';

export type TimerMode = 'POMODORO' | 'COUNTDOWN' | 'STOPWATCH';
export type PomodoroPhase = 'WORK' | 'SHORT_BREAK' | 'LONG_BREAK';

export interface PersistentTimerState {
  mode: TimerMode;
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  label: string;
  startedAt: string;
  lastResumedAt: string | null;
  pausedAt: string | null;
  accumulatedMs: number;
  durationMs: number;
  phase: PomodoroPhase;
  cycleIndex: number;
  workDurationMs: number;
  shortBreakMs: number;
  longBreakMs: number;
  completedCycles: number;
  serverSkewMs: number;
}

export interface PersistentStudySessionState {
  sessionId: string;
  subjectId: string | null;
  subjectName: string;
  description: string;
  status: 'ACTIVE' | 'PAUSED';
  startedAt: string;
  lastResumedAt: string | null;
  pausedAt: string | null;
  accumulatedSeconds: number;
  serverSkewMs: number;
}

export interface PersistentActivityItem {
  activityKey: string;
  kind: ActivityKind;
  resourceId: string;
  title: string;
  subtitle: string;
  route: AnyAppRoute;
  subTab?: string | null;
  status: ActivityStatus;
  sessionId: string;
  activeTabId: string;
  startedAt: string;
  lastHeartbeatAt: string;
  updatedAt: string;
  expiresAt?: string | null;
  state: Record<string, unknown>;
  /** Local-only runtime adapters (e.g., active audio playback or live voice call) that should not create stale DB ghosts */
  ephemeral?: boolean;
}

export const ACTIVITY_PRIORITY: Record<ActivityKind, number> = {
  HIDE_SEEK_MATCH: 1,
  QUIZ_ARENA_MATCH: 2,
  PARTY_MATCH: 3,
  STUDY_ROOM: 4,
  VOICE_CALL: 5,
  VOICE_AI: 6,
  STUDY_SESSION: 7,
  TIMER: 8,
  AUDIO_PLAYER: 9,
};

export function makeStudyRoomActivityKey(roomId: string): string {
  return `study-room:${roomId}`;
}

export function makePartyActivityKey(roomId: string): string {
  return `party:${roomId}`;
}

export function makeHideSeekActivityKey(): string {
  return 'hide-seek:current';
}

export function makeQuizArenaActivityKey(roomId: string): string {
  return `quiz-arena:${roomId}`;
}

export function makeStudySessionActivityKey(sessionId: string): string {
  return `study-session:${sessionId}`;
}

export function makeTimerActivityKey(mode: TimerMode): string {
  return `timer:${mode.toLowerCase()}`;
}

export function makeVoiceAiActivityKey(): string {
  return 'voice-ai:current';
}

export function makeVoiceCallActivityKey(roomId: string): string {
  return `voice-call:${roomId}`;
}

export function makeAudioPlayerActivityKey(): string {
  return 'audio-player:current';
}

export function formatDurationMs(ms: number, opts?: { includeHoursAlways?: boolean }): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0 || opts?.includeHoursAlways) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function sortActivitiesForDisplay(items: PersistentActivityItem[]): PersistentActivityItem[] {
  return [...items].sort((a, b) => {
    const pDiff = (ACTIVITY_PRIORITY[a.kind] ?? 99) - (ACTIVITY_PRIORITY[b.kind] ?? 99);
    if (pDiff !== 0) return pDiff;
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
}

export function activityKindLabel(kind: ActivityKind): string {
  switch (kind) {
    case 'STUDY_ROOM':
      return 'Study Room';
    case 'PARTY_MATCH':
      return 'MyStudent Party';
    case 'HIDE_SEEK_MATCH':
      return 'Hide & Seek 3D';
    case 'QUIZ_ARENA_MATCH':
      return 'Quiz Arena';
    case 'STUDY_SESSION':
      return 'Sesión de estudio';
    case 'TIMER':
      return 'Temporizador';
    case 'VOICE_AI':
      return 'Voz IA';
    case 'VOICE_CALL':
      return 'Llamada de voz';
    case 'AUDIO_PLAYER':
      return 'Audio / Focus';
  }
}
