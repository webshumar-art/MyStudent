export type PartyGameType =
  | 'IMPOSTOR'
  | 'DRAW_GUESS'
  | 'GUESS_PLAYER'
  | 'GUESS_COUNTRY'
  | 'MOST_LIKELY'
  | 'TRUTH_OR_LIE';

export type PartyVisibility = 'PUBLIC' | 'PRIVATE';
export type PartyRoomStatus = 'LOBBY' | 'IN_GAME' | 'ROUND_RESULTS' | 'FINISHED' | 'CLOSED';
export type PartyPlayerRole = 'HOST' | 'PLAYER' | 'SPECTATOR';
export type PartyPlayerStatus = 'ACTIVE' | 'LEFT' | 'KICKED' | 'DISCONNECTED';

export interface PartyAvatarConfig {
  skinTone: string;
  hairStyle: 'short_wave' | 'curly_puff' | 'bob_cut' | 'spiky' | 'long_straight' | 'ponytail' | 'beanie' | 'buzz_fade';
  hairColor: string;
  outfit: 'hoodie' | 'varsity' | 'sweater' | 'blazer' | 'tshirt' | 'tracksuit';
  outfitColor: string;
  accessory: 'none' | 'glasses' | 'headphones' | 'cap' | 'star_pin' | 'crown';
  expression: 'smile' | 'wink' | 'cool' | 'focused' | 'cheer';
  bgStyle: 'ice' | 'cobalt' | 'mint' | 'sunset' | 'aurora' | 'gold';
}

export const DEFAULT_PARTY_AVATAR: PartyAvatarConfig = {
  skinTone: '#F5C6A5',
  hairStyle: 'short_wave',
  hairColor: '#1E293B',
  outfit: 'hoodie',
  outfitColor: '#2563EB',
  accessory: 'none',
  expression: 'smile',
  bgStyle: 'ice',
};

export interface PartyCatalogGame {
  id: PartyGameType;
  title: string;
  shortTitle: string;
  subtitle: string;
  description: string;
  minPlayersLabel: string;
  durationHint: string;
  rules: string[];
  accentHex: string;
}

export interface PartyCosmeticItem {
  slug: string;
  category: 'HAIR' | 'OUTFIT' | 'ACCESSORY' | 'EXPRESSION' | 'BG';
  itemKey: string;
  name: string;
  description: string;
  priceCoins: number;
  unlockCondition: string | null;
  unlocked: boolean;
}

export interface PartyPlayerSummary {
  userId: string;
  displayName: string;
  username: string | null;
  level: number;
  rankTitle: string;
  role: PartyPlayerRole;
  status: PartyPlayerStatus;
  isReady: boolean;
  isConnected: boolean;
  score: number;
  roundWins: number;
  mvpScore: number;
  mutedByMod: boolean;
  avatarConfig: PartyAvatarConfig;
  statsJson?: Record<string, number>;
}

export interface PartyRoomSummary {
  id: string;
  code: string;
  name: string;
  visibility: PartyVisibility;
  status: PartyRoomStatus;
  hostId: string;
  hostName: string;
  maxPlayers: number;
  minPlayers: number;
  allowSpectators: boolean;
  autoStart: boolean;
  voteNextGame: boolean;
  voiceEnabled: boolean;
  selectedGames: PartyGameType[];
  currentGame: PartyGameType | null;
  roundDurationSec: number;
  targetScore: number;
  totalRounds: number;
  currentRound: number;
  roundsPerGame: number;
  currentGameRound: number;
  gameBlockNumber: number;
  phase: string;
  phaseEndsAt: string | null;
  playerCount: number;
  spectatorCount: number;
  stateVersion?: number;
  createdAt: string;
  updatedAt: string;
}

export interface PartyChatMessageItem {
  id: string;
  roomId: string;
  senderId: string | null;
  senderName: string;
  messageType: 'CHAT' | 'SYSTEM' | 'GUESS_CORRECT';
  content: string;
  createdAt: string;
}

export interface PartyDrawStroke {
  strokeId: string;
  userId?: string;
  color: string;
  strokeWidth: number;
  isEraser?: boolean;
  points: Array<{ x: number; y: number }>;
  ended?: boolean;
}

export interface PartyRoundPublicView {
  roundId: string;
  roundNumber: number;
  gameType: PartyGameType;
  status: 'ACTIVE' | 'REVEALED' | 'FINISHED';
  phase: string;
  startedAt: string;
  endsAt: string | null;
  phaseEndsAt: string | null;
  // Server-projected per-viewer state (never exposes raw secrets to unauthorized viewers)
  viewerSecret: {
    role?: 'IMPOSTOR' | 'CREW' | 'DRAWER' | 'PRESENTER' | 'SPECTATOR';
    secretWord?: string | null;
    impostorHint?: string | null;
    isTrueSecret?: boolean | null;
    statementReady?: boolean;
  };
  // Game-specific public state
  impostorState?: {
    category: string;
    impostorCount: number;
    turnOrder: string[];
    currentTurnIndex: number;
    currentTurnUserId: string | null;
    lap: number;
    maxLaps: number;
    clues: Array<{ userId: string; displayName: string; clue: string; lap: number }>;
    votesCastUserIds: string[];
    earlyVoteUserIds: string[];
    caughtImpostorIds?: string[];
    impostorGuessedWord?: string | null;
    reveal?: {
      secretWord: string;
      impostorHint: string;
      impostorIds: string[];
      voteCounts: Record<string, number>;
      votesByUser: Record<string, string>;
      outcome: 'CREW_CAUGHT_WIN' | 'IMPOSTOR_WORD_STEAL' | 'IMPOSTOR_ESCAPED';
    };
  };
  drawState?: {
    drawerId: string;
    drawerName: string;
    category: string;
    wordLength: number;
    wordPattern: string;
    guessedUserIds: string[];
    guessOrder: Array<{ userId: string; displayName: string; points: number }>;
    strokes: PartyDrawStroke[];
    revealWord?: string;
  };
  progressiveState?: {
    mode: 'GUESS_PLAYER' | 'GUESS_COUNTRY';
    clueStep: number;
    maxClues: number;
    revealedClues: Array<{ label: string; value: string }>;
    flagIso2?: string;
    countryColors?: string[];
    options: string[];
    potentialPoints: number;
    answeredUserIds: string[];
    correctUserIds: string[];
    attemptCounts: Record<string, number>;
    reveal?: {
      answer: string;
      subtitle: string;
      facts: string[];
    };
  };
  mostLikelyState?: {
    promptId: string;
    category: string;
    promptText: string;
    votesCastUserIds: string[];
    skipVoteUserIds: string[];
    reveal?: {
      voteCounts: Record<string, number>;
      votesByUser: Record<string, string>;
      winnerIds: string[];
      isTie: boolean;
    };
  };
  truthOrLieState?: {
    presenterId: string;
    presenterName: string;
    selectedMode: 'PERSONAL_SAFE' | 'CURIOSIDADES' | 'CULTURA_GENERAL' | 'SITUACIONES' | 'RAPIDAS';
    statementText: string | null;
    promptId?: string | null;
    votesCastUserIds: string[];
    skipRequestedUserIds: string[];
    reveal?: {
      isTrue: boolean;
      explanation: string;
      votesByUser: Record<string, boolean>;
      correctVoterIds: string[];
      fooledCount: number;
    };
  };
  roundResults?: {
    headline: string;
    detail: string;
    pointsDelta: Record<string, number>;
    winnerIds: string[];
  };
  nextGameVotes?: {
    options: PartyGameType[];
    votesByUser: Record<string, PartyGameType>;
    winningGame: PartyGameType | null;
  };
}

export interface PartyMatchSummary {
  winnerIds: string[];
  mvpUserId: string | null;
  podium: Array<{
    rank: number;
    userId: string;
    displayName: string;
    score: number;
    roundWins: number;
    mvpScore: number;
    avatarConfig: PartyAvatarConfig;
    xpReward: number;
    coinsReward: number;
  }>;
  recognitions: Array<{
    badge: string;
    title: string;
    userId: string;
    displayName: string;
    detail: string;
  }>;
  roundsHistory: Array<{
    roundNumber: number;
    gameType: PartyGameType;
    headline: string;
    winnerNames: string[];
  }>;
}

export interface PartyRoomStateResponse {
  room: PartyRoomSummary;
  myUserId: string;
  myRole: PartyPlayerRole;
  players: PartyPlayerSummary[];
  spectators: PartyPlayerSummary[];
  activeRound: PartyRoundPublicView | null;
  chatMessages: PartyChatMessageItem[];
  matchSummary: PartyMatchSummary | null;
  voicePeers?: Array<{
    userId: string;
    displayName: string;
    muted: boolean;
    speaking: boolean;
  }>;
}

export interface PartyProfileStatsResponse {
  userId: string;
  displayName: string;
  studyCoins: number;
  xp: number;
  level: number;
  rankTitle: string;
  avatarConfig: PartyAvatarConfig;
  unlockedCosmetics: string[];
  totalMatches: number;
  totalWins: number;
  totalMvp: number;
  totalPoints: number;
  gameStats: Record<string, Record<string, number>>;
  cosmeticsCatalog: PartyCosmeticItem[];
  leaderboard: Array<{
    rank: number;
    userId: string;
    displayName: string;
    username: string | null;
    totalWins: number;
    totalMvp: number;
    totalPoints: number;
    totalMatches: number;
    avatarConfig: PartyAvatarConfig;
  }>;
}

export interface PartyPublicRuntimeConfig {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  publicRoomsEnabled: boolean;
  privateRoomsEnabled: boolean;
  matchmakingEnabled: boolean;
  maxPlayersPerRoom: number;
  defaultRoundDurationSec: number;
  maxRoundDurationSec: number;
  maxTotalRounds: number;
  chatEnabled: boolean;
  voiceEnabled: boolean;
  quickSwitchEnabled: boolean;
  disabledGames: PartyGameType[];
  gameConfigs: Array<{
    gameType: PartyGameType;
    isEnabled: boolean;
    matchmakingEnabled: boolean;
    publicEnabled: boolean;
    privateEnabled: boolean;
    minPlayers: number;
    minDurationSec: number;
    maxDurationSec: number;
    defaultDurationSec: number;
  }>;
}

export type QuickSwitchMode =
  | 'classroom'
  | 'mystudent_section'
  | 'study_summary'
  | 'review_notes';

export type QuickSwitchTargetSection =
  | 'dashboard'
  | 'academic'
  | 'notes'
  | 'classes'
  | 'calendar'
  | 'schedule';

export interface PartyQuickSwitchSettings {
  shortcut: string;
  muteVoiceOnSwitch: boolean;
  neutralPreset: 'study_summary' | 'review_notes';
  mode?: QuickSwitchMode;
  targetSection?: QuickSwitchTargetSection;
  customHeaderTitle?: string;
  showReturnButton?: boolean;
}

export type PartySanctionType = 'WARNING' | 'CHAT_MUTE' | 'VOICE_MUTE' | 'PARTY_SUSPENSION';

export interface AdminPartyDashboardData {
  periodDays: number;
  metrics: {
    connectedPlayers: number;
    activeMatches: number;
    openPublicRooms: number;
    activePrivateRooms: number;
    finishedMatches: number;
    matchesInPeriod: number;
    activePartyUsersPeriod: number;
    pendingReports: number;
    activeSanctions: number;
    errorsInPeriod: number;
  };
  topMinigames: Array<{ gameType: PartyGameType; title: string; roundsCount: number }>;
  trendSeries: Array<{ label: string; matches: number; errors: number }>;
  recentActivity: Array<{
    id: string;
    category: string;
    severity: string;
    gameType: string | null;
    message: string;
    createdAt: string;
  }>;
  recentErrors: Array<{
    id: string;
    category: string;
    severity: string;
    gameType: string | null;
    message: string;
    createdAt: string;
  }>;
}

export interface AdminPartyGameConfigRow {
  gameType: PartyGameType;
  title: string;
  shortTitle: string;
  description: string;
  isEnabled: boolean;
  matchmakingEnabled: boolean;
  publicEnabled: boolean;
  privateEnabled: boolean;
  minPlayers: number;
  minDurationSec: number;
  maxDurationSec: number;
  defaultDurationSec: number;
  xpMultiplier: number;
  coinsMultiplier: number;
  extraConfigJson: Record<string, unknown>;
  roundsPlayedTotal: number;
  errorsCount7d: number;
  updatedAt: string;
}

export interface AdminPartyRoomRow {
  id: string;
  code: string;
  name: string;
  visibility: PartyVisibility;
  status: PartyRoomStatus;
  hostId: string;
  hostName: string;
  currentGame: PartyGameType | null;
  phase: string;
  currentRound: number;
  totalRounds: number;
  maxPlayers: number;
  playerCount: number;
  connectedCount: number;
  spectatorCount: number;
  isStalled: boolean;
  voiceEnabled: boolean;
  rewardsGranted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminPartySanctionRow {
  id: string;
  userId: string;
  sanctionType: PartySanctionType;
  reason: string;
  details: string;
  issuedByName: string | null;
  startsAt: string;
  expiresAt: string | null;
  isActive: boolean;
  revokedAt: string | null;
  revokeReason: string | null;
  createdAt: string;
}

export interface AdminPartyPlayerRow {
  userId: string;
  displayName: string;
  username: string | null;
  email: string;
  role: string;
  accountStatus: string;
  level: number;
  xp: number;
  studyCoins: number;
  totalMatches: number;
  totalWins: number;
  totalMvp: number;
  totalPoints: number;
  unlockedCosmeticsCount: number;
  reportsReceivedCount: number;
  activeSanctionsCount: number;
}

export interface AdminPartyReportRow {
  id: string;
  roomId: string | null;
  roomCode: string | null;
  roomName: string | null;
  reporterId: string;
  reporterName: string;
  targetUserId: string | null;
  targetUserName: string | null;
  targetType: 'USER' | 'PROMPT' | 'MESSAGE' | string;
  promptRef: string | null;
  reason: string;
  details: string;
  status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED' | string;
  resolutionNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface AdminPartyRewardRuleRow {
  id: string;
  slug: string;
  ruleType: 'ACHIEVEMENT' | 'MISSION' | 'SEASON_BONUS';
  title: string;
  description: string;
  xpReward: number;
  coinsReward: number;
  targetMetric: 'MATCHES' | 'WINS' | 'MVPS' | 'POINTS';
  targetValue: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminPartyGlobalConfig {
  id: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  publicRoomsEnabled: boolean;
  privateRoomsEnabled: boolean;
  matchmakingEnabled: boolean;
  matchmakingCooldownSec: number;
  maxPlayersPerRoom: number;
  defaultRoundDurationSec: number;
  maxRoundDurationSec: number;
  maxTotalRounds: number;
  chatEnabled: boolean;
  voiceEnabled: boolean;
  strictSafetyFilter: boolean;
  quickSwitchEnabled: boolean;
  experimentalFeaturesJson: Record<string, boolean>;
  economyConfigJson: {
    baseXp: number;
    winnerXpBonus: number;
    mvpXpBonus: number;
    baseCoins: number;
    rank1Coins: number;
    rank2Coins: number;
    rank3Coins: number;
    otherCoins: number;
    mvpCoinsBonus: number;
    globalXpMultiplier: number;
    globalCoinsMultiplier: number;
  };
  updatedAt: string;
}

