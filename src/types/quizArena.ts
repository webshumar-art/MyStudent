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
  | 'QUESTION_INTRO'
  | 'ANSWERING'
  | 'ANSWER_LOCKED'
  | 'ANSWER_REVEAL'
  | 'QUESTION_RESULTS'
  | 'LEADERBOARD'
  | 'NEXT_QUESTION'
  | 'PODIUM'
  | 'ENDED';

export type QuizQuestionOrder = 'ORIGINAL' | 'SHUFFLED';

export interface QuizRoomConfig {
  questionCountLimit: number | null;
  questionDurationSec: number | null;
  leaderboardDurationSec: number;
  allowCustomNicknames: boolean;
  allowAnswerChange: boolean;
  questionOrder: QuizQuestionOrder;
}

export interface QuizNicknameRules {
  minLength: number;
  maxLength: number;
}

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
  /** Only revealed during ANSWER_REVEAL / QUESTION_RESULTS / PODIUM or when editing own quiz */
  explanation?: string;
  correctAnswer?: Record<string, unknown>;
}

export interface QuizQuestionDistributionOption {
  optionId: string;
  label: string;
  count: number;
  percentage: number;
  isCorrect: boolean;
}

export interface QuizQuestionResultsSummary {
  roundIndex: number;
  totalPlayers: number;
  answeredCount: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  distribution: QuizQuestionDistributionOption[];
}

export interface QuizIntermissionLeaderboardEntry {
  userId: string;
  displayName: string;
  accountDisplayName: string;
  isCustomNickname: boolean;
  avatarId: string;
  avatarColor: string;
  avatarUrl: string | null;
  teamKey: 'NONE' | 'TEAM_A' | 'TEAM_B';
  rank: number;
  previousRank: number | null;
  rankDelta: number;
  score: number;
  roundPoints: number;
  gapToAhead: number;
  aheadPlayerName: string | null;
  gapToLeader: number;
  correctCount: number;
  streak: number;
  status: string;
}

export interface QuizIntermissionLeaderboard {
  roundIndex: number;
  totalRounds: number;
  personalMessage: string;
  myRank: number | null;
  myScore: number;
  myRankDelta: number;
  tiedAtMyRank: boolean;
  entries: QuizIntermissionLeaderboardEntry[];
}

export interface QuizArenaPlayerState {
  userId: string;
  displayName: string;
  accountDisplayName?: string;
  customNickname?: string | null;
  isCustomNickname?: boolean;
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
    totalQuizQuestions: number;
    mode: QuizArenaMode;
    visibility: 'PUBLIC' | 'PRIVATE';
    status: 'LOBBY' | 'ACTIVE' | 'ENDED' | 'CANCELLED';
    maxPlayers: number;
    minPlayers: number;
    powerupsEnabled: boolean;
    autoEventsEnabled: boolean;
    teamMode: boolean;
    config: QuizRoomConfig;
    nicknameRules: QuizNicknameRules;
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
    answeredInRoundCount: number;
    activeEligibleCount: number;
    roundSummary?: {
      correctCount: number;
      answeredCount: number;
      eliminatedUserIds: string[];
      eventBanner?: string | null;
    };
    questionResults?: QuizQuestionResultsSummary | null;
    intermissionLeaderboard?: QuizIntermissionLeaderboard | null;
    podium?: Array<{
      userId: string;
      displayName: string;
      accountDisplayName?: string;
      isCustomNickname?: boolean;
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
    submitted: boolean;
    isCorrect: boolean | null;
    pointsAwarded: number;
    basePoints: number;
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
