export type QuizArenaMode =
  | 'QUIZ_CLASSIC'
  | 'QUIZ_RACE'
  | 'TEAM_BATTLE'
  | 'SURVIVAL_QUIZ'
  | 'RANDOM_SHOW';

export type QuizQuestionType =
  | 'MULTIPLE_CHOICE'
  | 'TRUE_FALSE'
  | 'IMAGE_QUIZ'
  | 'SEQUENCE'
  | 'MEMORY'
  | 'OBSERVATION'
  | 'SHORT_ANSWER';

export type QuizDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export type QuizPowerupKey = 'HINT' | 'SECOND_CHANCE' | 'DOUBLE_XP' | 'SHIELD';

export type QuizEventKey =
  | 'DOUBLE_POINTS'
  | 'SPEED_ROUND'
  | 'MYSTERY_QUESTION'
  | 'PERFECT_STREAK'
  | 'TEAM_CHALLENGE'
  | 'FINAL_SHOWDOWN'
  | 'MEMORY_FLASH'
  | 'OBSERVATION_CHALLENGE';

export type QuizMatchPhase =
  | 'COUNTDOWN'
  | 'QUESTION'
  | 'REVEAL'
  | 'EVENT'
  | 'PODIUM'
  | 'ENDED';

export interface QuizQuestionOption {
  id: string;
  text: string;
  imageUrl?: string;
}

export interface QuizQuestionPublic {
  id: string;
  position: number;
  questionType: QuizQuestionType;
  prompt: string;
  imageUrl: string | null;
  options: QuizQuestionOption[];
  revealMs: number;
  timeLimitSec: number;
  difficulty: QuizDifficulty;
  pointsBase: number;
  /** Only revealed during REVEAL or when editing/previewing own quiz */
  explanation?: string;
  correctAnswer?: Record<string, unknown>;
}

export interface QuizArenaPlayerState {
  userId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  equippedFrameId: string | null;
  equippedBadgeId: string | null;
  equippedTitle: string | null;
  teamKey: 'NONE' | 'TEAM_A' | 'TEAM_B';
  avatarId: string;
  avatarColor: string;
  isReady: boolean;
  isHost: boolean;
  status: 'ACTIVE' | 'DISCONNECTED' | 'LEFT' | 'KICKED' | 'ELIMINATED';
  score: number;
  lives: number;
  streak: number;
  maxStreak: number;
  correctCount: number;
  answeredCount: number;
  raceProgress: number;
  shieldActive: boolean;
  doubleXpActive: boolean;
  powerupsUsed: Record<string, number>;
  hasAnsweredCurrent?: boolean;
}

export interface QuizArenaEventInfo {
  key: QuizEventKey;
  name: string;
  description: string;
  effectType: string;
  multiplier: number;
}

export interface QuizArenaRoomSnapshot {
  room: {
    id: string;
    code: string;
    title: string;
    hostId: string;
    quizId: string;
    quizTitle: string;
    quizSubject: string;
    mode: QuizArenaMode;
    visibility: 'PUBLIC' | 'PRIVATE';
    status: 'LOBBY' | 'ACTIVE' | 'ENDED' | 'CANCELLED';
    maxPlayers: number;
    minPlayers: number;
    powerupsEnabled: boolean;
    autoEventsEnabled: boolean;
    teamMode: boolean;
    currentMatchId: string | null;
  };
  players: QuizArenaPlayerState[];
  match: {
    id: string;
    mode: QuizArenaMode;
    effectiveMode: QuizArenaMode;
    phase: QuizMatchPhase;
    roundIndex: number;
    totalRounds: number;
    activeEvent: QuizArenaEventInfo | null;
    phaseStartedAt: string;
    phaseEndsAt: string;
    serverNow: string;
    teamsScore: { TEAM_A: number; TEAM_B: number };
    currentQuestion: QuizQuestionPublic | null;
    eliminatedHiddenCount: number;
    roundSummary?: {
      correctCount: number;
      answeredCount: number;
      eliminatedUserIds: string[];
      eventBanner?: string | null;
    };
    podium?: Array<{
      userId: string;
      displayName: string;
      avatarId: string;
      avatarColor: string;
      avatarUrl: string | null;
      teamKey: string;
      score: number;
      correctCount: number;
      maxStreak: number;
      placement: number;
      xpAwarded: number;
      coinsAwarded: number;
      seasonPointsAwarded: number;
    }>;
  } | null;
  myAnswer: {
    roundIndex: number;
    isCorrect: boolean;
    pointsAwarded: number;
    speedBonus: number;
    streakBonus: number;
    responseMs: number;
    answerJson: Record<string, unknown>;
  } | null;
  chatMessages: Array<{
    id: string;
    userId: string;
    displayName: string;
    body: string;
    isSystem: boolean;
    createdAt: string;
  }>;
}
