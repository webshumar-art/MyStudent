export type UserRole =
  | 'STUDENT'
  | 'PARENT'
  | 'LEGAL_GUARDIAN'
  | 'MODERATOR'
  | 'ADMIN'
  | 'SUPERADMIN';

export interface LevelInfo {
  level: number;
  rankTitle: string;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPercent: number;
}

export interface UserProfile {
  id: string;
  email: string;
  emailVerified?: boolean;
  username: string | null;
  firstName: string;
  lastName: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  educationLevel: string;
  course: string;
  role: UserRole;
  status: string;
  statusReason?: string;
  suspendedUntil?: string | null;
  blockedAt?: string | null;
  xp: number;
  level: number;
  rankTitle: string;
  streakDays: number;
  bestStreakDays?: number;
  lastActivityDate?: string | null;
  studyCoins?: number;
  equippedFrameId?: string | null;
  equippedBadgeId?: string | null;
  equippedThemeId?: string | null;
  equippedDecorationId?: string | null;
  featuredAchievementIds: string[];
  preferredLocale: string;
  onboardingCompleted: boolean;
  onboardingStep?: number;
  birthDate?: string | null;
  ageTier?: 'UNDER_14' | 'TEEN_14_17' | 'ADULT' | 'UNDECLARED';
  schoolName?: string;
  privacySettings?: {
    showBioPublicly?: boolean;
    showCoursePublicly?: boolean;
    showSchoolPublicly?: boolean;
    allowFriendRequestsFrom?: 'ANYONE' | 'CLASSES_AND_GROUPS' | 'NOBODY';
    allowDirectMessagesFrom?: 'FRIENDS_ONLY' | 'CLASSES_AND_GROUPS' | 'NOBODY';
    highPrivacyMode?: boolean;
    appearance?: import('./appearance.ts').AppearancePreferences;
  };
  under14AccessLocked?: boolean;
  accountDeletionRequestedAt?: string | null;
  accountDeletionScheduledFor?: string | null;
  creatorRank?: 'CREATOR' | 'CREATOR_PLUS' | 'CREATOR_PARTNER' | null;
  scheduleShowWeekends?: boolean;
  scheduleAlternatingEnabled?: boolean;
  scheduleWeekAStart?: string | null;
  createdAt: string;
  levelInfo: LevelInfo;
}

export interface Subject {
  id: string;
  name: string;
  color: string;
  description: string;
  teacher?: string;
  classroom?: string;
  topicsJson?: string[];
  createdAt: string;
}

export interface AcademicTaskSubtask {
  id: string;
  title: string;
  done: boolean;
}

export interface AcademicTask {
  id: string;
  subjectId: string | null;
  subject?: Subject | null;
  title: string;
  description: string;
  dueDate: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  subtasksJson?: AcademicTaskSubtask[];
  completedAt: string | null;
  createdAt: string;
}

export interface ExamTopicItem {
  id: string;
  title: string;
  done: boolean;
}

export type ExamStatus = 'UPCOMING' | 'PENDING_GRADE' | 'GRADED' | 'CANCELLED';
export type GradeType = 'NUMERIC' | 'PASS_FAIL' | 'QUALITATIVE';
export type RoundingMode = 'TWO_DECIMALS' | 'ONE_DECIMAL' | 'INTEGER' | 'NONE';

export interface Exam {
  id: string;
  subjectId: string | null;
  subject?: Subject | null;
  title: string;
  examDate: string;
  examTime: string | null;
  startTime?: string | null;
  endTime?: string | null;
  term?: number | null;
  status?: ExamStatus;
  effectiveStatus?: ExamStatus;
  observations?: string;
  gradeType?: GradeType;
  gradePromptPostponedUntil?: string | null;
  gradePromptOutcome?: 'SUBMITTED' | 'NO_GRADE_YET' | 'POSTPONED' | 'NOT_HELD' | null;
  description: string;
  syllabus: string;
  topicsJson?: ExamTopicItem[];
  linkedGradeId?: string | null;
  prepStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'READY';
}

export interface CalendarEvent {
  id: string;
  subjectId: string | null;
  subject?: Subject | null;
  title: string;
  description: string;
  eventType: 'PERSONAL' | 'STUDY' | 'OTHER';
  startAt: string;
  endAt: string | null;
  allDay: boolean;
}

export type NoteStudyStatus = 'RAW' | 'REVIEWED' | 'MASTERED';

export interface Note {
  id: string;
  subjectId: string | null;
  title: string;
  content: string;
  summary?: string;
  studyStatus?: NoteStudyStatus;
  category: string;
  visibility?: 'PRIVATE' | 'SHARED';
  shareCount?: number;
  attachmentUrl: string | null;
  attachmentName: string | null;
  topicTags?: string[];
  learnedDate?: string | null;
  attachmentsJson?: Array<{ url: string; name: string; mimeType?: string }>;
  createdAt: string;
  updatedAt: string;
}

export type ReactionType = 'LIKE' | 'LOVE' | 'INTERESTING' | 'USEFUL';

export interface PostAuthor {
  id: string;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
  level?: number;
  rankTitle?: string;
  creatorRank?: 'CREATOR' | 'CREATOR_PLUS' | 'CREATOR_PARTNER' | null;
}

export interface PostComment {
  id: string;
  postId: string;
  authorId: string;
  parentCommentId: string | null;
  content: string;
  isEdited: boolean;
  createdAt: string;
  updatedAt: string;
  author: PostAuthor | null;
}

export interface CommunityPost {
  id: string;
  authorId: string;
  scopeType: 'GLOBAL' | 'FRIENDS' | 'PRIVATE' | 'GROUP' | 'CLASS';
  groupId: string | null;
  classId: string | null;
  content: string;
  imageUrl: string | null;
  attachmentUrl: string | null;
  attachmentName: string | null;
  createdAt: string;
  updatedAt: string;
  author: PostAuthor | null;
  groupName: string | null;
  className: string | null;
  reactionCounts: Record<ReactionType, number>;
  totalReactions: number;
  myReaction: ReactionType | null;
  comments: PostComment[];
}

export interface NoteShareItem {
  id: string;
  noteId: string;
  shareTargetType: 'USER' | 'GROUP' | 'CLASS';
  targetId: string;
  targetName: string;
  permission: 'READ_ONLY' | 'DOWNLOAD';
  createdAt: string;
}

export interface SharedNoteItem {
  id: string;
  title: string;
  content: string;
  category: string;
  subjectName: string | null;
  attachmentUrl: string | null;
  attachmentName: string | null;
  permission: 'READ_ONLY' | 'DOWNLOAD';
  owner: PostAuthor | null;
  updatedAt: string;
}

export interface PollOptionItem {
  id: string;
  label: string;
  votesCount: number;
  percentage: number;
  voters: PostAuthor[];
}

export interface CommunityPoll {
  id: string;
  authorId: string;
  scopeType: 'GROUP' | 'CLASS';
  groupId: string | null;
  classId: string | null;
  question: string;
  isAnonymous: boolean;
  allowMultiple: boolean;
  isClosed: boolean;
  effectiveClosed: boolean;
  closesAt: string | null;
  createdAt: string;
  author: PostAuthor | null;
  scopeName: string | null;
  participantCount: number;
  totalVotes: number;
  myVotes: string[];
  options: PollOptionItem[];
}

export interface CommunityEventItem {
  id: string;
  creatorId: string;
  scopeType: 'FRIENDS' | 'GROUP' | 'CLASS';
  groupId: string | null;
  classId: string | null;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  location: string;
  imageUrl: string | null;
  creator: PostAuthor | null;
  scopeName: string | null;
  myStatus: 'GOING' | 'MAYBE' | null;
  goingCount: number;
  maybeCount: number;
  participants: Array<{
    userId: string;
    status: string;
    user: PostAuthor | null;
  }>;
}

export interface CalendarCommunityEvent {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  location: string;
  scopeType: string;
  rsvpStatus: string;
}

export interface GradingCategory {
  id: string;
  subjectId: string;
  term: number;
  name: string;
  weightPct: number;
  orderIndex: number;
}

export interface GradeHistoryEntry {
  id: string;
  gradeId: string;
  previousScore: number | null;
  previousMaxScore: number | null;
  previousLabel: string;
  newScore: number | null;
  newMaxScore: number | null;
  newLabel: string;
  reason: string;
  changedAt: string;
}

export interface SubjectTermConfig {
  id?: string;
  subjectId: string;
  term: number; // 1 | 2 | 3 | 0 (annual)
  roundingMode: RoundingMode;
  officialScore: number | null;
  officialMaxScore: number;
  officialLabel: string;
  officialComment: string;
  officialUpdatedAt: string | null;
  annualWeightsJson: { t1: number; t2: number; t3: number };
}

export interface TermEvaluationSummary {
  term: number;
  roundingMode: RoundingMode;
  gradesCount: number;
  countedGradesCount: number;
  hasCategories: boolean;
  totalConfiguredWeightPct: number;
  weightsValid: boolean;
  evaluatedWeightPct: number;
  categoryBreakdown: Array<{
    categoryId: string;
    name: string;
    weightPct: number;
    gradesCount: number;
    averageOnTen: number | null;
    weightedContribution: number | null;
  }>;
  uncategorizedGradesCount: number;
  uncategorizedAverageOnTen: number | null;
  rawCalculatedAverage: number | null;
  calculatedAverage: number | null;
  calculationMethod: 'WEIGHTED' | 'SIMPLE' | 'NONE';
  officialGrade: {
    score: number | null;
    maxScore: number;
    scoreOnTen: number | null;
    label: string;
    comment: string;
    updatedAt: string | null;
  };
}

export interface AnnualEvaluationSummary {
  roundingMode: RoundingMode;
  annualWeights: { t1: number; t2: number; t3: number };
  weightsValid: boolean;
  terms: TermEvaluationSummary[];
  rawCalculatedAnnual: number | null;
  calculatedAnnual: number | null;
  evaluatedTermsCount: number;
  officialAnnualGrade: {
    score: number | null;
    maxScore: number;
    scoreOnTen: number | null;
    label: string;
    comment: string;
    updatedAt: string | null;
  };
  trendDelta: number | null;
}

export interface Grade {
  id: string;
  subjectId: string;
  subject?: Subject | null;
  categoryId?: string | null;
  examId?: string | null;
  term?: number | null;
  gradeType?: GradeType;
  gradeLabel?: string;
  countsTowardAverage?: boolean;
  assessmentName: string;
  score: number;
  maxScore: number;
  gradedAt: string;
  comment: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  linkPath: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface ScheduleEntry {
  id: string;
  subjectId: string | null;
  subject?: Subject | null;
  subjectName: string;
  dayOfWeek: number; // 1 = Mon .. 7 = Sun
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  classroom: string;
  teacher: string;
  color: string;
  notes: string;
  entryType?: 'CLASS' | 'BREAK';
  weekPattern?: 'ALL' | 'A' | 'B';
  externalProvider?: string | null;
  externalCalendarId?: string | null;
  externalEventId?: string | null;
}

export interface StudySession {
  id: string;
  subjectId: string | null;
  subject?: Subject | null;
  description: string;
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  startedAt: string;
  lastResumedAt: string | null;
  pausedAt: string | null;
  endedAt: string | null;
  accumulatedSeconds: number;
  durationSeconds: number;
  liveSeconds?: number;
  serverTime?: string;
}

export interface StudyStats {
  todaySeconds: number;
  weekSeconds: number;
  monthSeconds: number;
  totalSeconds: number;
  sessionsCount: number;
  bySubject: Array<{
    subjectId: string | null;
    subjectName: string;
    color: string;
    totalSeconds: number;
    sessionsCount: number;
  }>;
  weeklyEvolution: Array<{
    dateKey: string;
    label: string;
    seconds: number;
    minutes: number;
  }>;
}

export type ReminderType = 'TASK' | 'EXAM' | 'EVENT' | 'STUDY' | 'GOAL';
export type ReminderFrequency = 'ONCE' | 'DAILY' | 'WEEKLY';

export interface ReminderItem {
  id: string;
  reminderType: ReminderType;
  targetId: string | null;
  subjectId: string | null;
  subject?: Subject | null;
  title: string;
  message: string;
  targetAt: string | null;
  offsetMinutes: number;
  frequency: ReminderFrequency;
  nextTriggerAt: string | null;
  lastTriggeredAt: string | null;
  isActive: boolean;
  pushPrepared: boolean;
  createdAt: string;
}

export interface SmartReminderSuggestion {
  key: string;
  reminderType: 'EXAM' | 'TASK' | 'EVENT';
  targetId: string;
  subjectId: string | null;
  title: string;
  targetAt: string;
  suggestedOffsetMinutes: number;
  reason: string;
}

export type AppRoute =
  | 'dashboard'
  | 'study'
  | 'ai'
  | 'community'
  | 'more'
  | 'calendar'
  | 'profile'
  | 'creator'
  | 'admin'
  | 'games'
  | 'party'
  | 'family'
  | 'quiz_arena'
  | 'seasons'
  | 'missions'
  | 'portfolio'
  | 'resource_exchange';

export type LegacyAppRoute =
  | 'academic'
  | 'schedule'
  | 'study_rooms'
  | 'reminders'
  | 'classes'
  | 'social'
  | 'messages'
  | 'gamification'
  | 'sanctuary3d'
  | 'hide_and_seek'
  | 'academy'
  | 'legal'
  | 'recruitment'
  | 'support'
  | 'analytics';

export type AnyAppRoute = AppRoute | LegacyAppRoute;

export type InviteType = 'REFERRAL' | 'FRIEND' | 'CLASS' | 'GROUP';
export type InviteStatus = 'ACTIVE' | 'REVOKED' | 'EXPIRED' | 'EXHAUSTED';

export interface InvitationItem {
  id: string;
  inviteType: InviteType;
  targetId: string | null;
  targetName: string | null;
  code: string;
  token: string;
  status: InviteStatus;
  maxUses: number | null;
  useCount: number;
  expiresAt: string | null;
  note: string;
  createdAt: string;
}

export interface ReferralStats {
  invitationsSent: number;
  invitationsUsed: number;
  attributedSignups: number;
  onboardingCompletedCount: number;
}

export interface PublicInvitePreview {
  valid: boolean;
  reason?: string;
  inviteType?: InviteType;
  targetName?: string | null;
  inviterFirstName?: string | null;
}

export type SharedResourceType = 'NOTE' | 'CLASS' | 'GROUP' | 'EVENT' | 'INVITATION';
export type SharedAccessMode = 'AUTHORIZED_ONLY' | 'INVITE_JOIN';
export type SharedPermission = 'READ_ONLY' | 'DOWNLOAD';

export interface SharedLinkItem {
  id: string;
  resourceType: SharedResourceType;
  resourceId: string;
  resourceTitle?: string | null;
  token: string;
  accessMode: SharedAccessMode;
  permission: SharedPermission;
  isRevoked: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export interface GrowthAnalyticsData {
  summary: {
    totalUsers: number;
    newUsers7d: number;
    newUsers30d: number;
    activeToday: number;
    active7d: number;
    active30d: number;
    retentionD1Percent: number;
    retentionD7Percent: number;
    onboardingCompletedCount: number;
    onboardingCompletionRate: number;
    totalClasses: number;
    classes30d: number;
    totalGroups: number;
    groups30d: number;
    totalInvitations: number;
    activeInvitations: number;
    totalInvitationUses: number;
    attributedSignups: number;
    referredOnboardingCompleted: number;
  };
  dailyRegistrations: Array<{
    date: string;
    count: number;
  }>;
  onboardingFunnel: Array<{
    step: number;
    label: string;
    usersCount: number;
  }>;
  academicActivity: {
    tasksTotal: number;
    tasksCompleted: number;
    studySessionsTotal: number;
    totalStudyMinutes: number;
    notesTotal: number;
    scheduleEntriesTotal: number;
    communityEventsTotal: number;
    pollsTotal: number;
  };
}

export interface NotificationPreferencesData {
  userId: string;
  pushEnabled: boolean;
  emailEnabled: boolean;
  academicReminders: boolean;
  socialActivity: boolean;
  invitations: boolean;
  events: boolean;
  challenges: boolean;
  roomActivity?: boolean;
  securityAlerts: boolean;
  unsubscribedOptionalEmails: boolean;
  quietHoursStart?: string | null;
  quietHoursEnd?: string | null;
  timezone?: string;
  updatedAt?: string;
}

export interface PushDeviceItem {
  id: string;
  deviceLabel: string;
  userAgent: string;
  isActive: boolean;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  failureCount: number;
  lastErrorMessage: string;
  createdAt: string;
}

export interface ComprehensiveAnalyticsData {
  window: {
    preset: string;
    start: string;
    end: string;
    daysSpan: number;
  };
  growth: {
    totalUsers: number;
    newUsersPeriod: number;
    newUsersDeltaPercent: number | null;
    onboardingCompletedCount: number;
    onboardingCompletionRate: number;
    retentionD1Percent: number;
    retentionD7Percent: number;
    attributedSignupsPeriod: number;
    attributedSignupsDeltaPercent: number | null;
    activeInvitations: number;
    totalInvitationUses: number;
    onboardingFunnel: Array<{ step: number; label: string; usersCount: number }>;
  };
  activity: {
    dau: number;
    wau: number;
    mau: number;
    stickinessPercent: number;
    moduleUsage: Array<{ module: string; count: number }>;
  };
  academic: {
    tasksCreatedPeriod: number;
    tasksCreatedDeltaPercent: number | null;
    tasksCompletedPeriod: number;
    tasksCompletedDeltaPercent: number | null;
    studySessionsPeriod: number;
    studyMinutesPeriod: number;
    studyMinutesDeltaPercent: number | null;
    notesCreatedPeriod: number;
    scheduleEntriesTotal: number;
  };
  social: {
    totalClasses: number;
    classesCreatedPeriod: number;
    totalGroups: number;
    groupsCreatedPeriod: number;
    postsPeriod: number;
    postsDeltaPercent: number | null;
    commentsPeriod: number;
    reactionsPeriod: number;
    pollsTotal: number;
    pollVotesPeriod: number;
    communityEventsTotal: number;
    sharedLinksTotal: number;
    friendshipsAccepted: number;
  };
  gamification: {
    totalXpDistributed: number;
    avgLevel: number;
    usersWithStreak: number;
    avgStreakDays: number;
    maxStreakDays: number;
    challengesTotal: number;
  };
  notifications: {
    pushSentPeriod: number;
    pushFailedPeriod: number;
    activePushSubscriptions: number;
    pushOptInUsers: number;
    emailsSentPeriod: number;
    emailsFailedPeriod: number;
    emailsSkippedUnconfigured: number;
  };
  timeSeries: Array<{
    date: string;
    label: string;
    registrations: number;
    activeUsers: number;
    tasksCreated: number;
    postsCreated: number;
    studyMinutes: number;
  }>;
}

export interface DictionaryHistoryItem {
  id: string;
  userId: string;
  query: string;
  sourceLang: string;
  targetLang: string;
  isFavorite: boolean;
  resultSnapshotJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface VocabularyCollection {
  id: string;
  userId: string;
  name: string;
  languagePair: string;
  description: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface VocabularyEntry {
  id: string;
  userId: string;
  collectionId: string | null;
  word: string;
  sourceLang: string;
  targetLang: string;
  translationEs: string;
  translationCa: string;
  translationTarget: string;
  definition: string;
  example: string;
  phonetic: string;
  audioUrl: string;
  partOfSpeech: string;
  synonymsJson: string[];
  notes: string;
  isFavorite: boolean;
  reviewCount: number;
  masteryLevel: number;
  lastReviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// ==================== MYSTUDENT FAMILY TYPES ====================

export type FamilyPermissionKey =
  | 'grades'
  | 'exams'
  | 'subjects'
  | 'topics'
  | 'progress'
  | 'tasks'
  | 'calendar';

export type FamilyPermissionsMap = Record<FamilyPermissionKey, boolean>;

export type FamilyRelationshipType =
  | 'MOTHER'
  | 'FATHER'
  | 'LEGAL_GUARDIAN'
  | 'TUTOR'
  | 'OTHER';

export type FamilyLinkStatus = 'pending' | 'accepted' | 'rejected' | 'revoked' | 'expired';

export type GradePublicationType = 'IMMEDIATE' | 'SCHEDULED' | 'MANUAL';
export type GradePublicationStatus = 'PRIVATE' | 'SCHEDULED' | 'PUBLISHED' | 'CANCELLED';

export interface FamilyUserSummary {
  id: string;
  displayName: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  role: UserRole;
}

export interface FamilyLinkItem {
  id: string;
  studentId: string;
  familyUserId: string;
  relationshipType: FamilyRelationshipType;
  status: FamilyLinkStatus;
  minorConsentAcknowledged: boolean;
  consentLegalBasis: string;
  createdAt: string;
  acceptedAt: string | null;
  rejectedAt: string | null;
  revokedAt: string | null;
  expiresAt: string | null;
  familyUser: FamilyUserSummary | null;
  permissions: FamilyPermissionsMap;
}

export interface FamilyInvitationItem {
  id: string;
  inviteKind: 'LINK' | 'CODE';
  codeHint: string;
  activeCode: string | null;
  relationshipHint: string;
  status: 'active' | 'used' | 'expired' | 'revoked';
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface FamilyAccessLogItem {
  id: string;
  familyLinkId: string;
  studentId: string;
  familyUserId: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  metadataJson: Record<string, unknown>;
  createdAt: string;
  familyUser: FamilyUserSummary | null;
}

export interface GradePublicationRecord {
  id: string | null;
  studentId: string;
  gradeId: string;
  groupId: string | null;
  publicationType: GradePublicationType;
  scheduledAt: string | null;
  timezone: string;
  publishedAt: string | null;
  status: GradePublicationStatus;
}

export interface FamilyPublicationGroupRecord {
  id: string;
  studentId: string;
  title: string;
  description: string;
  scopeFilterJson: { term?: number; subjectId?: string | null };
  publicationType: GradePublicationType;
  scheduledAt: string | null;
  timezone: string;
  publishedAt: string | null;
  status: GradePublicationStatus;
  gradeIds: string[];
  createdAt: string;
}

export interface FamilyPortalStudentCard {
  linkId: string;
  relationshipType: FamilyRelationshipType;
  acceptedAt: string | null;
  student: {
    id: string;
    displayName: string;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
    educationLevel: string;
    course: string;
    schoolName: string;
  };
  permissions: FamilyPermissionsMap;
}

export interface FamilyPortalOverview {
  students: FamilyPortalStudentCard[];
  pendingRequests: Array<{
    id: string;
    relationshipType: FamilyRelationshipType;
    status: string;
    createdAt: string;
  }>;
}


