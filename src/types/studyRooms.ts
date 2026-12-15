import type { WhiteboardBlock, WhiteboardLesson } from '../modules/ai/types.ts';

export type StudyRoomVisibility = 'PUBLIC' | 'PRIVATE';
export type StudyRoomStatus = 'ACTIVE' | 'PAUSED' | 'DISABLED';
export type StudyRoomRole = 'OWNER' | 'MODERATOR' | 'MEMBER';
export type StudyRoomMemberStatus = 'ACTIVE' | 'LEFT' | 'KICKED' | 'BANNED';
export type WhiteboardEditMode = 'ALL' | 'SELECTED' | 'HOSTS_ONLY';

export interface RoomPublicMember {
  memberId: string;
  userId: string;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
  level: number;
  role: StudyRoomRole;
  status: StudyRoomMemberStatus;
  canEditWhiteboard: boolean;
  voiceMutedByMod: boolean;
  bannedReason?: string;
  joinedAt: string;
  lastSeenAt: string;
  presence?: 'ONLINE' | 'RECONNECTING' | 'OFFLINE';
}

export interface StudyRoomSummary {
  id: string;
  slug: string;
  name: string;
  description: string;
  creatorId: string;
  subjectId: string | null;
  subjectLabel: string;
  topic: string;
  language: string;
  educationLevel: string;
  tagsJson: string[];
  visibility: StudyRoomVisibility;
  status: StudyRoomStatus;
  lockNewJoins: boolean;
  maxParticipants: number;
  allowVoice: boolean;
  allowChallenges: boolean;
  allowParticipantMaterials: boolean;
  allowParticipantTasks: boolean;
  whiteboardEditMode: WhiteboardEditMode;
  sharedAiConversationId: string | null;
  activeMembersCount: number;
  myMembership: {
    role: StudyRoomRole;
    status: StudyRoomMemberStatus;
    canEditWhiteboard: boolean;
    voiceMutedByMod: boolean;
  } | null;
  creatorPublic: {
    id: string;
    displayName: string;
    username: string | null;
    avatarUrl: string | null;
  } | null;
  hasActiveTimer: boolean;
  lastActivityAt: string;
  createdAt: string;
}

export interface StudyRoomInvitationItem {
  id: string;
  roomId: string;
  inviteCode: string;
  token: string;
  invitedUserId: string | null;
  maxUses: number | null;
  useCount: number;
  expiresAt: string | null;
  isRevoked: boolean;
  createdAt: string;
  roomName?: string;
  roomTopic?: string;
  roomSubjectLabel?: string;
  inviterName?: string;
}

export interface StudyRoomMessageItem {
  id: string;
  roomId: string;
  senderId: string | null;
  senderType: 'USER' | 'SYSTEM';
  messageType: 'CHAT' | 'SYSTEM' | 'FILE' | 'LINK';
  content: string;
  replyToId: string | null;
  reactionsJson: Record<string, string[]>;
  isPinned: boolean;
  materialId: string | null;
  attachmentUrl: string | null;
  attachmentName: string | null;
  isDeleted: boolean;
  createdAt: string;
  senderName: string;
  senderUsername: string | null;
  senderAvatar: string | null;
}

export interface StudyRoomMaterialItem {
  id: string;
  roomId: string;
  uploadedBy: string;
  uploaderName: string;
  sourceType: 'UPLOAD' | 'NOTE_SHARE' | 'WHITEBOARD_EXPORT';
  linkedNoteId: string | null;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  allowDownload: boolean;
  extractedText: string;
  processingStatus: 'READY' | 'ERROR';
  fileUrl: string | null;
  createdAt: string;
}

export type WhiteboardElementToolType =
  | 'pen'
  | 'rect'
  | 'circle'
  | 'line'
  | 'arrow'
  | 'text'
  | 'formula'
  | 'sticky'
  | 'table'
  | 'diagram'
  | 'chart'
  | 'image';

export interface RoomWhiteboardElement {
  id: string;
  type: WhiteboardElementToolType;
  x: number;
  y: number;
  width?: number;
  height?: number;
  x2?: number;
  y2?: number;
  points?: Array<{ x: number; y: number }>;
  color: string;
  strokeWidth?: number;
  fillColor?: string;
  text?: string;
  latex?: string;
  tableData?: { headers: string[]; rows: string[][] };
  chartData?: Extract<WhiteboardBlock, { type: 'chart' }>;
  diagramData?: Extract<WhiteboardBlock, { type: 'diagram' }>;
  imageUrl?: string;
  authorId: string;
  authorName: string;
  updatedAt: string;
}

export interface StudyRoomWhiteboardState {
  roomId: string;
  version: number;
  elementsJson: RoomWhiteboardElement[];
  aiBlocksJson: WhiteboardLesson | null;
  viewportJson: { x: number; y: number; zoom: number };
  updatedBy: string | null;
  updatedAt: string;
}

export interface StudyRoomWhiteboardSnapshot {
  id: string;
  roomId: string;
  version: number;
  label: string;
  createdBy: string | null;
  creatorName?: string;
  createdAt: string;
}

export interface RoomChallengeQuestion {
  index: number;
  type: 'MULTIPLE_CHOICE' | 'SHORT_ANSWER';
  prompt: string;
  options: string[];
  expectedAnswer?: string;
  concept: string;
}

export interface StudyRoomChallengeItem {
  id: string;
  roomId: string;
  createdBy: string;
  creatorName: string;
  mode: 'COLLABORATIVE' | 'INDIVIDUAL' | 'TEAM';
  createdByAi: boolean;
  title: string;
  prompt: string;
  subjectTopic: string;
  questionsJson: RoomChallengeQuestion[];
  teamAssignmentsJson: Record<string, string>;
  status: 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
  createdAt: string;
  myAttempt: {
    id: string;
    teamName: string | null;
    answersJson: Record<string, string>;
    scorePercent: number | null;
    aiFeedbackJson: Record<string, { isCorrect: boolean; score: number; feedback: string; correctAnswer: string }>;
    aiSummary: string;
    submittedAt: string;
  } | null;
  participantsCompletedCount: number;
  teamScores?: Array<{ teamName: string; averagePercent: number; submissions: number }>;
}

export interface StudyRoomTaskItem {
  id: string;
  roomId: string;
  createdBy: string;
  creatorName: string;
  assignedTo: string | null;
  assigneeName: string | null;
  linkedMaterialId: string | null;
  title: string;
  description: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  dueAt: string | null;
  createdByAi: boolean;
  completedBy: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface StudyRoomTimerState {
  id: string;
  roomId: string;
  phase: 'FOCUS' | 'BREAK';
  focusMinutes: number;
  breakMinutes: number;
  durationSeconds: number;
  status: 'IDLE' | 'RUNNING' | 'PAUSED' | 'COMPLETED';
  startedBy: string | null;
  startedAt: string | null;
  lastResumedAt: string | null;
  pausedAt: string | null;
  endedAt: string | null;
  accumulatedSeconds: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  serverTime: string;
  completedSummaryJson: {
    loggedUserIds?: string[];
    totalFocusSeconds?: number;
    completedCycles?: number;
  };
}

export interface StudyRoomAIMessageItem {
  id: string;
  conversationId: string;
  userId: string;
  authorName: string;
  role: 'user' | 'assistant';
  content: string;
  attachmentNames: string[];
  modelUsed: string;
  intent: string;
  structuredPayload?: Record<string, unknown> | null;
  creditsCharged: number;
  status: 'COMPLETED' | 'STOPPED' | 'ERROR';
  errorMessage?: string;
  createdAt: string;
}
