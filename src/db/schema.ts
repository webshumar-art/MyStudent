import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import type { AppearancePreferences } from '../types/appearance.ts';

export interface ProfilePrivacySettings {
  showBioPublicly: boolean;
  showCoursePublicly: boolean;
  showSchoolPublicly: boolean;
  allowFriendRequestsFrom: 'ANYONE' | 'CLASSES_AND_GROUPS' | 'NOBODY';
  allowDirectMessagesFrom: 'FRIENDS_ONLY' | 'CLASSES_AND_GROUPS' | 'NOBODY';
  highPrivacyMode: boolean;
  appearance?: AppearancePreferences;
}

export const DEFAULT_PRIVACY_SETTINGS: ProfilePrivacySettings = {
  showBioPublicly: true,
  showCoursePublicly: false,
  showSchoolPublicly: false,
  allowFriendRequestsFrom: 'ANYONE',
  allowDirectMessagesFrom: 'FRIENDS_ONLY',
  highPrivacyMode: false,
};

// 1. Profiles (Public-safe metadata + role/xp strictly server-managed)
export const profiles = pgTable(
  'profiles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    username: text('username').unique(),
    firstName: text('first_name').notNull().default(''),
    lastName: text('last_name').notNull().default(''),
    displayName: text('display_name').notNull().default(''),
    bio: text('bio').notNull().default(''),
    avatarUrl: text('avatar_url'),
    educationLevel: text('education_level').notNull().default('ESO'),
    course: text('course').notNull().default(''),
    role: text('role').notNull().default('STUDENT'), // STUDENT | MODERATOR | ADMIN | SUPERADMIN
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | SUSPENDED | BLOCKED | PENDING_VERIFICATION
    statusReason: text('status_reason').notNull().default(''),
    suspendedUntil: timestamp('suspended_until', { withTimezone: true }),
    blockedAt: timestamp('blocked_at', { withTimezone: true }),
    emailVerified: boolean('email_verified').notNull().default(false),
    xp: integer('xp').notNull().default(0),
    level: integer('level').notNull().default(1),
    rankTitle: text('rank_title').notNull().default('Aprendiz'),
    streakDays: integer('streak_days').notNull().default(0),
    bestStreakDays: integer('best_streak_days').notNull().default(0),
    lastActivityDate: text('last_activity_date'),
    studyCoins: integer('study_coins').notNull().default(0),
    equippedFrameId: text('equipped_frame_id'),
    equippedBadgeId: text('equipped_badge_id'),
    equippedThemeId: text('equipped_theme_id'),
    equippedDecorationId: text('equipped_decoration_id'),
    equippedTitle: text('equipped_title'),
    equippedAvatarId: text('equipped_avatar_id'),
    equippedAccessoryId: text('equipped_accessory_id'),
    featuredAchievementIds: jsonb('featured_achievement_ids').$type<string[]>().notNull().default([]),
    preferredLocale: text('preferred_locale').notNull().default('es'),
    onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
    onboardingStep: integer('onboarding_step').notNull().default(1),
    referredById: uuid('referred_by_id'),
    scheduleShowWeekends: boolean('schedule_show_weekends').notNull().default(false),
    scheduleAlternatingEnabled: boolean('schedule_alternating_enabled').notNull().default(false),
    scheduleWeekAStart: date('schedule_week_a_start'),
    birthDate: date('birth_date'),
    ageTier: text('age_tier').notNull().default('UNDECLARED'), // UNDER_14 | TEEN_14_17 | ADULT | UNDECLARED
    schoolName: text('school_name').notNull().default(''),
    privacySettings: jsonb('privacy_settings')
      .$type<ProfilePrivacySettings>()
      .notNull()
      .default(DEFAULT_PRIVACY_SETTINGS),
    under14AccessLocked: boolean('under14_access_locked').notNull().default(false),
    accountDeletionRequestedAt: timestamp('account_deletion_requested_at', { withTimezone: true }),
    accountDeletionScheduledFor: timestamp('account_deletion_scheduled_for', { withTimezone: true }),
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
    lastRoute: text('last_route').notNull().default('dashboard'),
    lastSubTab: text('last_sub_tab').notNull().default(''),
    currentActivity: text('current_activity').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('profiles_username_idx').on(table.username),
    index('profiles_xp_idx').on(table.xp),
    index('profiles_role_idx').on(table.role),
  ]
);

// 2. Subjects
export const subjects = pgTable(
  'subjects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    classId: uuid('class_id'), // Prepared for future class-subject linking
    name: text('name').notNull(),
    color: text('color').notNull().default('#2563EB'),
    teacher: text('teacher').notNull().default(''),
    classroom: text('classroom').notNull().default(''),
    description: text('description').notNull().default(''),
    topicsJson: jsonb('topics_json').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('subjects_user_idx').on(table.userId)]
);

// 3. Tasks
export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    dueDate: timestamp('due_date', { withTimezone: true }),
    priority: text('priority').notNull().default('MEDIUM'), // LOW | MEDIUM | HIGH
    status: text('status').notNull().default('PENDING'), // PENDING | IN_PROGRESS | COMPLETED
    subtasksJson: jsonb('subtasks_json')
      .$type<Array<{ id: string; title: string; done: boolean }>>()
      .notNull()
      .default([]),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    xpAwarded: boolean('xp_awarded').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('tasks_user_status_idx').on(table.userId, table.status),
    index('tasks_due_date_idx').on(table.dueDate),
  ]
);

// 4. Exams
export const exams = pgTable(
  'exams',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    examDate: timestamp('exam_date', { withTimezone: true }).notNull(),
    examTime: text('exam_time'),
    startTime: text('start_time'),
    endTime: text('end_time'),
    term: integer('term'),
    status: text('status').notNull().default('UPCOMING'), // UPCOMING | PENDING_GRADE | GRADED | CANCELLED
    observations: text('observations').notNull().default(''),
    gradeType: text('grade_type').notNull().default('NUMERIC'), // NUMERIC | PASS_FAIL | QUALITATIVE
    gradePromptPostponedUntil: timestamp('grade_prompt_postponed_until', { withTimezone: true }),
    gradePromptOutcome: text('grade_prompt_outcome'), // SUBMITTED | NO_GRADE_YET | POSTPONED | NOT_HELD
    description: text('description').notNull().default(''),
    syllabus: text('syllabus').notNull().default(''),
    topicsJson: jsonb('topics_json')
      .$type<Array<{ id: string; title: string; done: boolean }>>()
      .notNull()
      .default([]),
    linkedGradeId: uuid('linked_grade_id'),
    prepStatus: text('prep_status').notNull().default('NOT_STARTED'), // NOT_STARTED | IN_PROGRESS | READY
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('exams_user_date_idx').on(table.userId, table.examDate)]
);

// 5. Calendar Events
export const calendarEvents = pgTable(
  'calendar_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    eventType: text('event_type').notNull().default('PERSONAL'), // PERSONAL | STUDY | OTHER
    startAt: timestamp('start_at', { withTimezone: true }).notNull(),
    endAt: timestamp('end_at', { withTimezone: true }),
    allDay: boolean('all_day').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('calendar_events_user_start_idx').on(table.userId, table.startAt)]
);

// 6. Notes
export const notes = pgTable(
  'notes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    content: text('content').notNull().default(''),
    summary: text('summary').notNull().default(''),
    studyStatus: text('study_status').notNull().default('RAW'), // RAW | REVIEWED | MASTERED
    category: text('category').notNull().default('General'),
    attachmentUrl: text('attachment_url'),
    attachmentName: text('attachment_name'),
    topicTags: jsonb('topic_tags').$type<string[]>().notNull().default([]),
    learnedDate: text('learned_date'),
    attachmentsJson: jsonb('attachments_json')
      .$type<Array<{ url: string; name: string; mimeType?: string }>>()
      .notNull()
      .default([]),
    visibility: text('visibility').notNull().default('PRIVATE'), // PRIVATE | SHARED
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('notes_user_cat_idx').on(table.userId, table.category)]
);

// 6b. Grading Categories (Ponderación por asignatura y trimestre)
export const gradingCategories = pgTable(
  'grading_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    term: integer('term').notNull().default(1),
    name: text('name').notNull(),
    weightPct: doublePrecision('weight_pct').notNull().default(0),
    orderIndex: integer('order_index').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('grading_categories_user_subj_term_idx').on(
      table.userId,
      table.subjectId,
      table.term,
      table.orderIndex
    ),
  ]
);

// 7. Grades
export const grades = pgTable(
  'grades',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => gradingCategories.id, { onDelete: 'set null' }),
    examId: uuid('exam_id').references(() => exams.id, { onDelete: 'set null' }),
    term: integer('term'),
    gradeType: text('grade_type').notNull().default('NUMERIC'),
    gradeLabel: text('grade_label').notNull().default(''),
    countsTowardAverage: boolean('counts_toward_average').notNull().default(true),
    assessmentName: text('assessment_name').notNull(),
    score: doublePrecision('score').notNull(),
    maxScore: doublePrecision('max_score').notNull().default(10),
    gradedAt: timestamp('graded_at', { withTimezone: true }).notNull(),
    comment: text('comment').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('grades_user_subject_idx').on(table.userId, table.subjectId)]
);

// 7b. Grade History (Auditoría de cambios en notas)
export const gradeHistory = pgTable(
  'grade_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    gradeId: uuid('grade_id')
      .notNull()
      .references(() => grades.id, { onDelete: 'cascade' }),
    previousScore: doublePrecision('previous_score'),
    previousMaxScore: doublePrecision('previous_max_score'),
    previousLabel: text('previous_label').notNull().default(''),
    newScore: doublePrecision('new_score'),
    newMaxScore: doublePrecision('new_max_score'),
    newLabel: text('new_label').notNull().default(''),
    reason: text('reason').notNull().default(''),
    changedAt: timestamp('changed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('grade_history_user_grade_idx').on(table.userId, table.gradeId, table.changedAt)]
);

// 7c. Subject Term & Official Grades Config
export const subjectTermConfigs = pgTable(
  'subject_term_configs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    term: integer('term').notNull().default(1), // 1..3 | 0 for annual
    roundingMode: text('rounding_mode').notNull().default('TWO_DECIMALS'),
    officialScore: doublePrecision('official_score'),
    officialMaxScore: doublePrecision('official_max_score').default(10),
    officialLabel: text('official_label').notNull().default(''),
    officialComment: text('official_comment').notNull().default(''),
    officialUpdatedAt: timestamp('official_updated_at', { withTimezone: true }),
    annualWeightsJson: jsonb('annual_weights_json')
      .$type<{ t1: number; t2: number; t3: number }>()
      .notNull()
      .default({ t1: 33.34, t2: 33.33, t3: 33.33 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('subject_term_configs_unique_idx').on(table.userId, table.subjectId, table.term)]
);

// 8. Classes
export const classes = pgTable(
  'classes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    educationLevel: text('education_level').notNull().default('ESO'),
    course: text('course').notNull().default(''),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('classes_owner_idx').on(table.ownerId)]
);

// 9. Class Members
export const classMembers = pgTable(
  'class_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    classId: uuid('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('MEMBER'), // OWNER | ADMIN | MEMBER
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('class_members_unique_idx').on(table.classId, table.userId),
    index('class_members_user_idx').on(table.userId),
  ]
);

// 10. Class Invitations
export const classInvitations = pgTable(
  'class_invitations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    classId: uuid('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    code: text('code').notNull().unique(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    isRevoked: boolean('is_revoked').notNull().default(false),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    maxUses: integer('max_uses'),
    useCount: integer('use_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('class_invitations_class_idx').on(table.classId)]
);

// 11. Study Groups (independent from academic classes)
export const studyGroups = pgTable(
  'study_groups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    imageUrl: text('image_url'),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('study_groups_owner_idx').on(table.ownerId)]
);

// 12. Group Members
export const groupMembers = pgTable(
  'group_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => studyGroups.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('MEMBER'), // OWNER | ADMIN | MEMBER
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('group_members_unique_idx').on(table.groupId, table.userId),
    index('group_members_user_idx').on(table.userId),
  ]
);

// 13. Group Invitations
export const groupInvitations = pgTable(
  'group_invitations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => studyGroups.id, { onDelete: 'cascade' }),
    code: text('code').notNull().unique(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    invitedUserId: uuid('invited_user_id').references(() => profiles.id, { onDelete: 'cascade' }),
    isRevoked: boolean('is_revoked').notNull().default(false),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    maxUses: integer('max_uses'),
    useCount: integer('use_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('group_invitations_group_idx').on(table.groupId)]
);

// 14. Friendships
export const friendships = pgTable(
  'friendships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requesterId: uuid('requester_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    addresseeId: uuid('addressee_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('PENDING'), // PENDING | ACCEPTED | REJECTED
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('friendships_pair_unique_idx').on(table.requesterId, table.addresseeId),
    index('friendships_addressee_idx').on(table.addresseeId, table.status),
  ]
);

// 15. User Blocks
export const userBlocks = pgTable(
  'user_blocks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    blockerId: uuid('blocker_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_blocks_pair_unique_idx').on(table.blockerId, table.blockedId)]
);

// 16. Conversations
export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    type: text('type').notNull().default('DIRECT'), // DIRECT | GROUP
    groupId: uuid('group_id').references(() => studyGroups.id, { onDelete: 'cascade' }),
    directKey: text('direct_key').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('conversations_group_idx').on(table.groupId)]
);

// 17. Conversation Members
export const conversationMembers = pgTable(
  'conversation_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    lastReadAt: timestamp('last_read_at', { withTimezone: true }).defaultNow().notNull(),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('conversation_members_unique_idx').on(table.conversationId, table.userId),
    index('conversation_members_user_idx').on(table.userId),
  ]
);

// 18. Messages
export const messages = pgTable(
  'messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('messages_conv_created_idx').on(table.conversationId, table.createdAt)]
);

// 19. Achievements (structural system definitions)
export const achievements = pgTable('achievements', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  icon: text('icon').notNull(),
  conditionType: text('condition_type').notNull(),
  conditionTarget: integer('condition_target').notNull().default(1),
  xpReward: integer('xp_reward').notNull().default(50),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 20. User Achievements
export const userAchievements = pgTable(
  'user_achievements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    achievementId: uuid('achievement_id')
      .notNull()
      .references(() => achievements.id, { onDelete: 'cascade' }),
    unlockedAt: timestamp('unlocked_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_achievements_unique_idx').on(table.userId, table.achievementId)]
);

// 21. Missions (structural system definitions)
export const missions = pgTable('missions', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  frequency: text('frequency').notNull(), // DAILY | WEEKLY | SPECIAL | SEASONAL | EVENT | COMMUNITY
  actionType: text('action_type').notNull(),
  targetCount: integer('target_count').notNull().default(1),
  xpReward: integer('xp_reward').notNull().default(30),
  coinReward: integer('coin_reward').notNull().default(10),
  seasonPointsReward: integer('season_points_reward').notNull().default(0),
  category: text('category').notNull().default('GENERAL'),
  icon: text('icon').notNull().default('Target'),
  seasonId: uuid('season_id').references(() => seasons.id, { onDelete: 'set null' }),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  isTemplate: boolean('is_template').notNull().default(false),
  templateKey: text('template_key'),
  conditionsJson: jsonb('conditions_json').$type<Record<string, unknown>>().notNull().default({}),
  autoClaim: boolean('auto_claim').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 22. User Missions
export const userMissions = pgTable(
  'user_missions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    missionId: uuid('mission_id')
      .notNull()
      .references(() => missions.id, { onDelete: 'cascade' }),
    periodKey: text('period_key').notNull(),
    progress: integer('progress').notNull().default(0),
    targetOverride: integer('target_override'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    xpClaimed: integer('xp_claimed').notNull().default(0),
    coinsClaimed: integer('coins_claimed').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_missions_unique_idx').on(table.userId, table.missionId, table.periodKey),
  ]
);

// 23. XP Transactions (idempotent backend ledger)
export const xpTransactions = pgTable(
  'xp_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    amount: integer('amount').notNull(),
    sourceType: text('source_type').notNull(),
    sourceId: text('source_id').notNull(),
    description: text('description').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('xp_transactions_idempotent_idx').on(table.userId, table.sourceType, table.sourceId),
    index('xp_transactions_user_created_idx').on(table.userId, table.createdAt),
  ]
);

// 24. Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    linkPath: text('link_path'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('notifications_user_read_idx').on(table.userId, table.isRead, table.createdAt)]
);

// 25. Reports
export const reports = pgTable(
  'reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reporterId: uuid('reporter_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    targetType: text('target_type').notNull(), // USER | CONVERSATION | MESSAGE | CLASS | GROUP
    targetId: uuid('target_id').notNull(),
    reason: text('reason').notNull(),
    details: text('details').notNull().default(''),
    status: text('status').notNull().default('PENDING'), // PENDING | IN_REVIEW | RESOLVED | DISMISSED
    priority: text('priority').notNull().default('MEDIUM'), // LOW | MEDIUM | HIGH
    resolvedBy: uuid('resolved_by').references(() => profiles.id, { onDelete: 'set null' }),
    resolutionNote: text('resolution_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('reports_status_idx').on(table.status, table.createdAt)]
);

// 26. Moderation Actions
export const moderationActions = pgTable(
  'moderation_actions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    moderatorId: uuid('moderator_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    targetUserId: uuid('target_user_id').references(() => profiles.id, { onDelete: 'set null' }),
    reportId: uuid('report_id').references(() => reports.id, { onDelete: 'set null' }),
    actionType: text('action_type').notNull(),
    reason: text('reason').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('moderation_actions_created_idx').on(table.createdAt)]
);

// 27. Support Tickets
export const supportTickets = pgTable(
  'support_tickets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subject: text('subject').notNull(),
    category: text('category').notNull(),
    status: text('status').notNull().default('OPEN'), // OPEN | IN_REVIEW | AWAITING_REPLY | RESOLVED | CLOSED
    priority: text('priority').notNull().default('MEDIUM'), // LOW | MEDIUM | HIGH | URGENT
    assignedTo: uuid('assigned_to').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('support_tickets_user_idx').on(table.userId),
    index('support_tickets_status_idx').on(table.status),
  ]
);

// 28. Support Messages
export const supportMessages = pgTable(
  'support_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    isInternalNote: boolean('is_internal_note').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('support_messages_ticket_idx').on(table.ticketId, table.createdAt)]
);

// 28b. Support Ticket Events (Historial auditable de tickets)
export const supportTicketEvents = pgTable(
  'support_ticket_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(),
    fromValue: text('from_value'),
    toValue: text('to_value'),
    isInternal: boolean('is_internal').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('support_ticket_events_ticket_idx').on(table.ticketId, table.createdAt)]
);

// 29. Admin Logs
export const adminLogs = pgTable(
  'admin_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    actorRole: text('actor_role').notNull().default('ADMIN'),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    result: text('result').notNull().default('SUCCESS'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    contextInfo: jsonb('context_info').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('admin_logs_created_idx').on(table.createdAt)]
);

// 30. Platform Settings (structural global settings)
export const platformSettings = pgTable('platform_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull().unique(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 31. Uploaded Files (validated storage for avatars, group images, note attachments)
export const uploadedFiles = pgTable(
  'uploaded_files',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    bucket: text('bucket').notNull(), // avatars | groups | notes
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    dataBase64: text('data_base64').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('uploaded_files_owner_bucket_idx').on(table.ownerId, table.bucket)]
);

// 32. Class Schedule Entries (Horario semanal)
export const classScheduleEntries = pgTable(
  'class_schedule_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    subjectName: text('subject_name').notNull(),
    dayOfWeek: integer('day_of_week').notNull(), // 1 = Lunes .. 7 = Domingo
    startTime: text('start_time').notNull(), // HH:MM
    endTime: text('end_time').notNull(), // HH:MM
    classroom: text('classroom').notNull().default(''),
    teacher: text('teacher').notNull().default(''),
    color: text('color').notNull().default('#2563EB'),
    notes: text('notes').notNull().default(''),
    entryType: text('entry_type').notNull().default('CLASS'), // CLASS | BREAK
    weekPattern: text('week_pattern').notNull().default('ALL'), // ALL | A | B
    externalProvider: text('external_provider'),
    externalCalendarId: text('external_calendar_id'),
    externalEventId: text('external_event_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('class_schedule_user_day_idx').on(table.userId, table.dayOfWeek, table.startTime)]
);

// 33. Study Sessions (Seguimiento persistente de tiempo de estudio)
export const studySessions = pgTable(
  'study_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    description: text('description').notNull().default(''),
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | PAUSED | COMPLETED
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    lastResumedAt: timestamp('last_resumed_at', { withTimezone: true }),
    pausedAt: timestamp('paused_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    accumulatedSeconds: integer('accumulated_seconds').notNull().default(0),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    xpAwarded: boolean('xp_awarded').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('study_sessions_user_started_idx').on(table.userId, table.startedAt),
    index('study_sessions_user_status_idx').on(table.userId, table.status),
    uniqueIndex('study_sessions_one_open_per_user_idx')
      .on(table.userId)
      .where(sql`status IN ('ACTIVE', 'PAUSED')`),
  ]
);

// 34. Reminders (Recordatorios inteligentes)
export const reminders = pgTable(
  'reminders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    reminderType: text('reminder_type').notNull(), // TASK | EXAM | EVENT | STUDY | GOAL
    targetId: uuid('target_id'),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    message: text('message').notNull().default(''),
    targetAt: timestamp('target_at', { withTimezone: true }),
    offsetMinutes: integer('offset_minutes').notNull().default(0),
    frequency: text('frequency').notNull().default('ONCE'), // ONCE | DAILY | WEEKLY
    nextTriggerAt: timestamp('next_trigger_at', { withTimezone: true }),
    lastTriggeredAt: timestamp('last_triggered_at', { withTimezone: true }),
    isActive: boolean('is_active').notNull().default(true),
    pushPrepared: boolean('push_prepared').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('reminders_user_active_idx').on(table.userId, table.isActive, table.nextTriggerAt),
    index('reminders_target_idx').on(table.userId, table.reminderType, table.targetId),
  ]
);

// 35. Push Subscriptions (Web Push VAPID real con estado de salud por dispositivo)
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull().default(''),
    authSecret: text('auth_secret').notNull().default(''),
    userAgent: text('user_agent').notNull().default(''),
    deviceLabel: text('device_label').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
    lastErrorAt: timestamp('last_error_at', { withTimezone: true }),
    failureCount: integer('failure_count').notNull().default(0),
    lastErrorMessage: text('last_error_message').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('push_subscriptions_user_endpoint_idx').on(table.userId, table.endpoint)]
);

// 36. Note Shares (Apuntes compartidos con amigos, grupos o clases)
export const noteShares = pgTable(
  'note_shares',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    noteId: uuid('note_id')
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    shareTargetType: text('share_target_type').notNull(), // USER | GROUP | CLASS
    targetId: uuid('target_id').notNull(),
    permission: text('permission').notNull().default('READ_ONLY'), // READ_ONLY | DOWNLOAD
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('note_shares_unique_target_idx').on(table.noteId, table.shareTargetType, table.targetId),
    index('note_shares_target_idx').on(table.shareTargetType, table.targetId),
  ]
);

// 37. Posts (Muro de actividad y publicaciones en comunidad)
export const posts = pgTable(
  'posts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    authorId: uuid('author_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    scopeType: text('scope_type').notNull(), // GLOBAL | FRIENDS | PRIVATE | GROUP | CLASS
    groupId: uuid('group_id').references(() => studyGroups.id, { onDelete: 'cascade' }),
    classId: uuid('class_id').references(() => classes.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    imageUrl: text('image_url'),
    attachmentUrl: text('attachment_url'),
    attachmentName: text('attachment_name'),
    isPinned: boolean('is_pinned').notNull().default(false),
    isDeleted: boolean('is_deleted').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('posts_scope_created_idx').on(table.scopeType, table.createdAt),
    index('posts_author_created_idx').on(table.authorId, table.createdAt),
  ]
);

// 38. Post Comments (Comentarios y respuestas anidadas)
export const postComments = pgTable(
  'post_comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    parentCommentId: uuid('parent_comment_id'),
    content: text('content').notNull(),
    isEdited: boolean('is_edited').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('post_comments_post_created_idx').on(table.postId, table.createdAt)]
);

// 39. Post Reactions (Una reacción activa por usuario y publicación)
export const postReactions = pgTable(
  'post_reactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    reactionType: text('reaction_type').notNull(), // LIKE | LOVE | INTERESTING | USEFUL
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('post_reactions_user_post_unique_idx').on(table.postId, table.userId)]
);

// 40. Polls (Encuestas en grupos y clases)
export const polls = pgTable('polls', {
  id: uuid('id').defaultRandom().primaryKey(),
  authorId: uuid('author_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  scopeType: text('scope_type').notNull(), // GROUP | CLASS
  groupId: uuid('group_id').references(() => studyGroups.id, { onDelete: 'cascade' }),
  classId: uuid('class_id').references(() => classes.id, { onDelete: 'cascade' }),
  question: text('question').notNull(),
  isAnonymous: boolean('is_anonymous').notNull().default(false),
  allowMultiple: boolean('allow_multiple').notNull().default(false),
  closesAt: timestamp('closes_at', { withTimezone: true }),
  isClosed: boolean('is_closed').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 41. Poll Options
export const pollOptions = pgTable(
  'poll_options',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    pollId: uuid('poll_id')
      .notNull()
      .references(() => polls.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    position: integer('position').notNull().default(0),
  },
  (table) => [index('poll_options_poll_pos_idx').on(table.pollId, table.position)]
);

// 42. Poll Votes
export const pollVotes = pgTable(
  'poll_votes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    pollId: uuid('poll_id')
      .notNull()
      .references(() => polls.id, { onDelete: 'cascade' }),
    optionId: uuid('option_id')
      .notNull()
      .references(() => pollOptions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('poll_votes_unique_option_idx').on(table.pollId, table.userId, table.optionId),
    index('poll_votes_poll_idx').on(table.pollId),
  ]
);

// 43. Community Events (Eventos entre amigos, grupos y clases)
export const communityEvents = pgTable(
  'community_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    scopeType: text('scope_type').notNull(), // FRIENDS | GROUP | CLASS
    groupId: uuid('group_id').references(() => studyGroups.id, { onDelete: 'cascade' }),
    classId: uuid('class_id').references(() => classes.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    location: text('location').notNull().default(''),
    imageUrl: text('image_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('community_events_starts_idx').on(table.startsAt)]
);

// 44. Community Event Participants
export const communityEventParticipants = pgTable(
  'community_event_participants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => communityEvents.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('GOING'), // GOING | MAYBE | NOT_GOING
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('community_event_participants_unique_idx').on(table.eventId, table.userId),
  ]
);

// 45. User Activity Days (Rachas reales por actividad académica válida)
export const userActivityDays = pgTable(
  'user_activity_days',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    activityDate: text('activity_date').notNull(), // YYYY-MM-DD
    tasksCompleted: integer('tasks_completed').notNull().default(0),
    studyMinutes: integer('study_minutes').notNull().default(0),
    notesCreated: integer('notes_created').notNull().default(0),
    eventsCreated: integer('events_created').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_activity_days_user_date_idx').on(table.userId, table.activityDate)]
);

// 46. Coin Transactions (Libro contable de Study Coins)
export const coinTransactions = pgTable(
  'coin_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    amount: integer('amount').notNull(),
    txType: text('tx_type').notNull(), // EARN | SPEND | ADMIN_ADJUST | SEASON_REWARD
    sourceType: text('source_type').notNull(),
    sourceId: text('source_id').notNull(),
    description: text('description').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('coin_transactions_idempotent_idx').on(table.userId, table.sourceType, table.sourceId),
    index('coin_transactions_user_created_idx').on(table.userId, table.createdAt),
  ]
);

// 47. Store Items (Artículos cosméticos de tienda)
export const storeItems = pgTable('store_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(), // FRAME | BADGE | THEME | DECORATION
  priceCoins: integer('price_coins').notNull(),
  previewData: jsonb('preview_data').$type<Record<string, unknown>>().notNull().default({}),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 48. User Inventory
export const userInventory = pgTable(
  'user_inventory',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => storeItems.id, { onDelete: 'cascade' }),
    purchasedAt: timestamp('purchased_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_inventory_unique_idx').on(table.userId, table.itemId)]
);

// 49. Challenges (Retos entre amigos)
export const challenges = pgTable('challenges', {
  id: uuid('id').defaultRandom().primaryKey(),
  creatorId: uuid('creator_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  metricType: text('metric_type').notNull(), // STUDY_MINUTES | TASKS_COMPLETED | ACTIVE_DAYS
  targetValue: integer('target_value').notNull(),
  rewardXp: integer('reward_xp').notNull().default(60),
  rewardCoins: integer('reward_coins').notNull().default(25),
  startsAt: timestamp('starts_at', { withTimezone: true }).defaultNow().notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | COMPLETED | CANCELLED
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 50. Challenge Participants
export const challengeParticipants = pgTable(
  'challenge_participants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    challengeId: uuid('challenge_id')
      .notNull()
      .references(() => challenges.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    inviteStatus: text('invite_status').notNull().default('ACCEPTED'), // ACCEPTED | INVITED | DECLINED
    progressValue: integer('progress_value').notNull().default(0),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    rewardClaimedAt: timestamp('reward_claimed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('challenge_participants_unique_idx').on(table.challengeId, table.userId),
    index('challenge_participants_user_idx').on(table.userId, table.inviteStatus),
  ]
);

// 51. Seasons (Temporadas competitivas)
export const seasons = pgTable('seasons', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  themeKey: text('theme_key').notNull().default('aurora'),
  coverImageUrl: text('cover_image_url'),
  bannerUrl: text('banner_url'),
  iconKey: text('icon_key').notNull().default('Trophy'),
  colorAccent: text('color_accent').notNull().default('#2563EB'),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  status: text('status').notNull().default('UPCOMING'), // DRAFT | UPCOMING | ACTIVE | PAUSED | ENDED | ARCHIVED
  isPaused: boolean('is_paused').notNull().default(false),
  collectiveGoalTarget: integer('collective_goal_target').notNull().default(0),
  collectiveGoalProgress: integer('collective_goal_progress').notNull().default(0),
  linkedQuizIdsJson: jsonb('linked_quiz_ids_json').$type<string[]>().notNull().default([]),
  autoActivate: boolean('auto_activate').notNull().default(true),
  autoFinalize: boolean('auto_finalize').notNull().default(true),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
  proposalId: uuid('proposal_id'),
  rewardsConfig: jsonb('rewards_config').$type<Record<string, { xp: number; coins: number }>>().notNull().default({}),
  levelsConfig: jsonb('levels_config').$type<Array<{ level: number; requiredPoints: number; label: string }>>().notNull().default([]),
  specialEventsJson: jsonb('special_events_json').$type<Array<Record<string, unknown>>>().notNull().default([]),
  finalizedAt: timestamp('finalized_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 52. Season Standings
export const seasonStandings = pgTable(
  'season_standings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    seasonId: uuid('season_id')
      .notNull()
      .references(() => seasons.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    xpEarned: integer('xp_earned').notNull().default(0),
    seasonPoints: integer('season_points').notNull().default(0),
    seasonLevel: integer('season_level').notNull().default(1),
    studyMinutes: integer('study_minutes').notNull().default(0),
    tasksCompleted: integer('tasks_completed').notNull().default(0),
    challengesCompleted: integer('challenges_completed').notNull().default(0),
    quizzesPlayed: integer('quizzes_played').notNull().default(0),
    missionsCompleted: integer('missions_completed').notNull().default(0),
    resourcesShared: integer('resources_shared').notNull().default(0),
    rankPosition: integer('rank_position'),
    rewardCoins: integer('reward_coins').notNull().default(0),
    rewardXp: integer('reward_xp').notNull().default(0),
    rewardedAt: timestamp('rewarded_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('season_standings_unique_idx').on(table.seasonId, table.userId),
    index('season_standings_season_xp_idx').on(table.seasonId, table.xpEarned),
  ]
);

// 53. Invitations (Sistema unificado de invitaciones y referidos)
export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    inviteType: text('invite_type').notNull(), // REFERRAL | FRIEND | CLASS | GROUP
    targetId: uuid('target_id'),
    code: text('code').notNull().unique(),
    token: text('token').notNull().unique(),
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | REVOKED | EXPIRED | EXHAUSTED
    maxUses: integer('max_uses'),
    useCount: integer('use_count').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('invitations_creator_idx').on(table.creatorId, table.createdAt),
    index('invitations_type_target_idx').on(table.inviteType, table.targetId),
  ]
);

// 54. Referrals (Atribución privada sin autorreferidos)
export const referrals = pgTable(
  'referrals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    referrerId: uuid('referrer_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    referredUserId: uuid('referred_user_id')
      .notNull()
      .unique()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    invitationId: uuid('invitation_id').references(() => invitations.id, { onDelete: 'set null' }),
    sourceType: text('source_type').notNull().default('REFERRAL'), // REFERRAL | FRIEND | CLASS | GROUP
    onboardingCompletedAt: timestamp('onboarding_completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('referrals_referrer_idx').on(table.referrerId, table.createdAt)]
);

// 55. Shared Links (Enlaces seguros para compartir contenido con control de permisos)
export const sharedLinks = pgTable(
  'shared_links',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    resourceType: text('resource_type').notNull(), // NOTE | CLASS | GROUP | EVENT | INVITATION
    resourceId: uuid('resource_id').notNull(),
    token: text('token').notNull().unique(),
    accessMode: text('access_mode').notNull().default('AUTHORIZED_ONLY'), // AUTHORIZED_ONLY | INVITE_JOIN
    permission: text('permission').notNull().default('READ_ONLY'), // READ_ONLY | DOWNLOAD
    isRevoked: boolean('is_revoked').notNull().default(false),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('shared_links_creator_idx').on(table.creatorId, table.createdAt),
    index('shared_links_resource_idx').on(table.resourceType, table.resourceId),
  ]
);

// 56. Public Contact Messages (Soporte desde Landing Page pública)
export const publicContactMessages = pgTable(
  'public_contact_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    topic: text('topic').notNull().default('GENERAL'),
    message: text('message').notNull(),
    status: text('status').notNull().default('NEW'), // NEW | IN_REVIEW | RESOLVED
    resolvedBy: uuid('resolved_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('public_contact_messages_status_idx').on(table.status, table.createdAt)]
);

// 57. Analytics Events (Zero-PII server-validated events)
export const analyticsEvents = pgTable(
  'analytics_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventName: text('event_name').notNull(),
    module: text('module').notNull().default('app'),
    actorHash: text('actor_hash'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('analytics_events_occurred_idx').on(table.occurredAt),
    index('analytics_events_name_occurred_idx').on(table.eventName, table.occurredAt),
    index('analytics_events_module_occurred_idx').on(table.module, table.occurredAt),
  ]
);

// 58. Analytics Daily Rollups
export const analyticsDailyRollups = pgTable('analytics_daily_rollups', {
  dayKey: text('day_key').primaryKey(),
  dau: integer('dau').notNull().default(0),
  newUsers: integer('new_users').notNull().default(0),
  tasksCreated: integer('tasks_created').notNull().default(0),
  tasksCompleted: integer('tasks_completed').notNull().default(0),
  studySessions: integer('study_sessions').notNull().default(0),
  studyMinutes: integer('study_minutes').notNull().default(0),
  postsCreated: integer('posts_created').notNull().default(0),
  commentsCreated: integer('comments_created').notNull().default(0),
  invitesUsed: integer('invites_used').notNull().default(0),
  pushSent: integer('push_sent').notNull().default(0),
  emailsSent: integer('emails_sent').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 59. Notification Preferences
export const notificationPreferences = pgTable('notification_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  pushEnabled: boolean('push_enabled').notNull().default(false),
  emailEnabled: boolean('email_enabled').notNull().default(true),
  academicReminders: boolean('academic_reminders').notNull().default(true),
  socialActivity: boolean('social_activity').notNull().default(true),
  invitations: boolean('invitations').notNull().default(true),
  events: boolean('events').notNull().default(true),
  challenges: boolean('challenges').notNull().default(true),
  securityAlerts: boolean('security_alerts').notNull().default(true),
  roomActivity: boolean('room_activity').notNull().default(true),
  quietHoursStart: text('quiet_hours_start'),
  quietHoursEnd: text('quiet_hours_end'),
  timezone: text('timezone').notNull().default('Europe/Madrid'),
  unsubscribedOptionalEmails: boolean('unsubscribed_optional_emails').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 60. Notification Deliveries (Push / Email / In-App delivery telemetry)
export const notificationDeliveries = pgTable(
  'notification_deliveries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    channel: text('channel').notNull(), // PUSH | EMAIL | IN_APP
    category: text('category').notNull().default('SYSTEM'),
    status: text('status').notNull(), // SENT | DELIVERED | FAILED | SKIPPED
    providerMessageId: text('provider_message_id'),
    dedupKey: text('dedup_key'),
    retryCount: integer('retry_count').notNull().default(0),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('notification_deliveries_created_idx').on(table.createdAt),
    index('notification_deliveries_channel_status_idx').on(table.channel, table.status, table.createdAt),
  ]
);

// 61. Email Logs
export const emailLogs = pgTable(
  'email_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    recipientUserId: uuid('recipient_user_id').references(() => profiles.id, { onDelete: 'set null' }),
    recipientEmailMasked: text('recipient_email_masked').notNull(),
    templateKey: text('template_key').notNull(),
    subject: text('subject').notNull(),
    category: text('category').notNull().default('SYSTEM'),
    provider: text('provider').notNull().default('none'),
    providerMessageId: text('provider_message_id'),
    status: text('status').notNull(), // QUEUED | SENT | DELIVERED | FAILED | SKIPPED_UNCONFIGURED
    attemptCount: integer('attempt_count').notNull().default(1),
    errorMessage: text('error_message'),
    payloadMeta: jsonb('payload_meta').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('email_logs_created_idx').on(table.createdAt),
    index('email_logs_status_idx').on(table.status, table.createdAt),
  ]
);

// 62. System Incidents (Error & health monitoring)
export const systemIncidents = pgTable(
  'system_incidents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    source: text('source').notNull().default('API'),
    severity: text('severity').notNull().default('ERROR'), // INFO | WARNING | ERROR | CRITICAL
    title: text('title').notNull(),
    details: text('details').notNull().default(''),
    status: text('status').notNull().default('OPEN'), // OPEN | ACKNOWLEDGED | RESOLVED
    resolvedBy: uuid('resolved_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (table) => [index('system_incidents_status_idx').on(table.status, table.createdAt)]
);

// 63. Recruitment Reviewer Permissions (permiso explícito para moderadores)
export const recruitmentReviewerPermissions = pgTable('recruitment_reviewer_permissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  canViewApplications: boolean('can_view_applications').notNull().default(true),
  canGradeAttempts: boolean('can_grade_attempts').notNull().default(false),
  canEditAcademy: boolean('can_edit_academy').notNull().default(false),
  grantedBy: uuid('granted_by').references(() => profiles.id, { onDelete: 'set null' }),
  note: text('note').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 64. Staff Recruitment Global Settings
export const staffRecruitmentSettings = pgTable('staff_recruitment_settings', {
  id: text('id').primaryKey().default('default'),
  recruitmentEnabled: boolean('recruitment_enabled').notNull().default(true),
  moderatorApplicationsEnabled: boolean('moderator_applications_enabled').notNull().default(true),
  adminApplicationsEnabled: boolean('admin_applications_enabled').notNull().default(true),
  minAccountAgeDaysModerator: integer('min_account_age_days_moderator').notNull().default(7),
  minAccountAgeDaysAdmin: integer('min_account_age_days_admin').notNull().default(30),
  minLevelModerator: integer('min_level_moderator').notNull().default(2),
  minLevelAdmin: integer('min_level_admin').notNull().default(4),
  requireOnboardingCompleted: boolean('require_onboarding_completed').notNull().default(true),
  requireEmailVerified: boolean('require_email_verified').notNull().default(false),
  cooldownDaysAfterRejection: integer('cooldown_days_after_rejection').notNull().default(14),
  extraRequirementsNote: text('extra_requirements_note').notNull().default(''),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 65. Recruitment Categories
export const recruitmentCategories = pgTable('recruitment_categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  roleScope: text('role_scope').notNull().default('BOTH'), // BOTH | MODERATOR | ADMIN
  displayOrder: integer('display_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 66. Recruitment Private Question Bank
export const recruitmentQuestions = pgTable(
  'recruitment_questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').unique(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => recruitmentCategories.id, { onDelete: 'restrict' }),
    roleScope: text('role_scope').notNull().default('BOTH'), // BOTH | MODERATOR | ADMIN
    questionType: text('question_type').notNull(), // SINGLE_CHOICE | MULTIPLE_CHOICE | TRUE_FALSE | OPEN_TEXT | CASE_STUDY | SIMULATED_SCENARIO
    difficulty: text('difficulty').notNull().default('INTERMEDIATE'), // BASIC | INTERMEDIATE | ADVANCED
    prompt: text('prompt').notNull(),
    scenarioContext: text('scenario_context').notNull().default(''),
    options: jsonb('options')
      .$type<Array<{ id: string; text: string }>>()
      .notNull()
      .default([]),
    correctOptionIds: jsonb('correct_option_ids').$type<string[]>().notNull().default([]),
    evaluationRubric: text('evaluation_rubric').notNull().default(''),
    explanation: text('explanation').notNull().default(''),
    points: integer('points').notNull().default(10),
    isMandatory: boolean('is_mandatory').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('recruitment_questions_cat_active_idx').on(
      table.categoryId,
      table.isActive,
      table.roleScope
    ),
  ]
);

// 67. Recruitment Exams Configuration
export const recruitmentExams = pgTable('recruitment_exams', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').unique(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  targetRole: text('target_role').notNull(), // MODERATOR | ADMIN
  isActive: boolean('is_active').notNull().default(true),
  questionCount: integer('question_count').notNull().default(15),
  durationMinutes: integer('duration_minutes').notNull().default(40),
  passingScorePercent: integer('passing_score_percent').notNull().default(75),
  maxAttempts: integer('max_attempts').notNull().default(2),
  difficultyMix: jsonb('difficulty_mix')
    .$type<{ BASIC: number; INTERMEDIATE: number; ADVANCED: number }>()
    .notNull()
    .default({ BASIC: 30, INTERMEDIATE: 45, ADVANCED: 25 }),
  requiredCategoryIds: jsonb('required_category_ids').$type<string[]>().notNull().default([]),
  mandatoryQuestionIds: jsonb('mandatory_question_ids').$type<string[]>().notNull().default([]),
  randomizeQuestions: boolean('randomize_questions').notNull().default(true),
  randomizeOptions: boolean('randomize_options').notNull().default(true),
  requireManualReview: boolean('require_manual_review').notNull().default(true),
  instructions: text('instructions').notNull().default(''),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 68. Recruitment Applications
export const recruitmentApplications = pgTable(
  'recruitment_applications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    applicantUsername: text('applicant_username').notNull().default(''),
    targetRole: text('target_role').notNull(), // MODERATOR | ADMIN
    status: text('status').notNull().default('DRAFT'), // DRAFT | SUBMITTED | EXAM_PENDING | EXAM_IN_PROGRESS | UNDER_REVIEW | INTERVIEW_REQUESTED | APPROVED | REJECTED | WITHDRAWN
    motivation: text('motivation').notNull().default(''),
    priorExperience: text('prior_experience').notNull().default(''),
    availability: text('availability').notNull().default(''),
    platformKnowledge: text('platform_knowledge').notNull().default(''),
    handledSituations: text('handled_situations').notNull().default(''),
    readinessReasons: text('readiness_reasons').notNull().default(''),
    eligibilitySnapshot: jsonb('eligibility_snapshot')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    reviewedBy: uuid('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    publicResolutionNote: text('public_resolution_note').notNull().default(''),
    assignedRoleAt: timestamp('assigned_role_at', { withTimezone: true }),
    assignedRoleBy: uuid('assigned_role_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('recruitment_applications_user_idx').on(table.userId, table.createdAt),
    index('recruitment_applications_status_idx').on(table.status, table.targetRole, table.createdAt),
  ]
);

// 69. Recruitment Exam Attempts
export const recruitmentExamAttempts = pgTable(
  'recruitment_exam_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => recruitmentApplications.id, { onDelete: 'cascade' }),
    examId: uuid('exam_id')
      .notNull()
      .references(() => recruitmentExams.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    targetRole: text('target_role').notNull(),
    attemptNumber: integer('attempt_number').notNull().default(1),
    status: text('status').notNull().default('IN_PROGRESS'), // IN_PROGRESS | SUBMITTED | AUTO_EXPIRED | GRADED
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    timeSpentSeconds: integer('time_spent_seconds').notNull().default(0),
    questionSnapshot: jsonb('question_snapshot')
      .$type<
        Array<{
          questionId: string;
          orderIndex: number;
          categoryId: string;
          categoryName: string;
          questionType: string;
          difficulty: string;
          prompt: string;
          scenarioContext: string;
          options: Array<{ id: string; text: string }>;
          points: number;
        }>
      >()
      .notNull()
      .default([]),
    objectiveScore: doublePrecision('objective_score').notNull().default(0),
    objectiveMaxScore: doublePrecision('objective_max_score').notNull().default(0),
    manualScore: doublePrecision('manual_score').notNull().default(0),
    manualMaxScore: doublePrecision('manual_max_score').notNull().default(0),
    totalScore: doublePrecision('total_score').notNull().default(0),
    maxScore: doublePrecision('max_score').notNull().default(0),
    percentage: doublePrecision('percentage').notNull().default(0),
    evaluationStatus: text('evaluation_status').notNull().default('NOT_STARTED'), // NOT_STARTED | PENDING_MANUAL_REVIEW | PARTIALLY_GRADED | COMPLETED
    passedThreshold: boolean('passed_threshold').notNull().default(false),
    categoryBreakdown: jsonb('category_breakdown')
      .$type<
        Array<{
          categoryId: string;
          categoryName: string;
          earned: number;
          max: number;
          percentage: number;
          correctCount: number;
          incorrectCount: number;
          pendingCount: number;
        }>
      >()
      .notNull()
      .default([]),
    resultsPublishedToCandidate: boolean('results_published_to_candidate').notNull().default(true),
    gradedBy: uuid('graded_by').references(() => profiles.id, { onDelete: 'set null' }),
    gradedAt: timestamp('graded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('recruitment_attempts_app_idx').on(table.applicationId, table.attemptNumber),
    index('recruitment_attempts_user_status_idx').on(table.userId, table.status),
  ]
);

// 70. Recruitment Attempt Answers
export const recruitmentAttemptAnswers = pgTable(
  'recruitment_attempt_answers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    attemptId: uuid('attempt_id')
      .notNull()
      .references(() => recruitmentExamAttempts.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id')
      .notNull()
      .references(() => recruitmentQuestions.id, { onDelete: 'restrict' }),
    questionOrder: integer('question_order').notNull().default(0),
    selectedOptionIds: jsonb('selected_option_ids').$type<string[]>().notNull().default([]),
    textAnswer: text('text_answer').notNull().default(''),
    isFlagged: boolean('is_flagged').notNull().default(false),
    isCorrect: boolean('is_correct'),
    pointsEarned: doublePrecision('points_earned').notNull().default(0),
    maxPoints: doublePrecision('max_points').notNull().default(0),
    gradingStatus: text('grading_status').notNull().default('PENDING'), // PENDING | AUTO_GRADED | MANUALLY_GRADED
    reviewerFeedback: text('reviewer_feedback').notNull().default(''),
    gradedBy: uuid('graded_by').references(() => profiles.id, { onDelete: 'set null' }),
    gradedAt: timestamp('graded_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('recruitment_attempt_answers_unique_idx').on(table.attemptId, table.questionId),
  ]
);

// 71. Recruitment Decisions & Internal Audit Trail
export const recruitmentDecisions = pgTable(
  'recruitment_decisions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    applicationId: uuid('application_id')
      .notNull()
      .references(() => recruitmentApplications.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    actorRole: text('actor_role').notNull().default('ADMIN'),
    decisionType: text('decision_type').notNull(),
    previousStatus: text('previous_status'),
    newStatus: text('new_status'),
    internalObservation: text('internal_observation').notNull().default(''),
    candidateMessage: text('candidate_message').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('recruitment_decisions_app_idx').on(table.applicationId, table.createdAt)]
);

// 71b. Recruitment Official Staff Training Modules (strictly separated from Student Academy)
export const recruitmentTrainingModules = pgTable(
  'recruitment_training_modules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    moduleNumber: integer('module_number').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    targetRole: text('target_role').notNull(), // MODERATOR | ADMIN
    category: text('category').notNull().default('FORMACIÓN'),
    estimatedMinutes: integer('estimated_minutes').notNull().default(15),
    displayOrder: integer('display_order').notNull().default(0),
    isPublished: boolean('is_published').notNull().default(true),
    contentMarkdown: text('content_markdown').notNull().default(''),
    keyPoints: jsonb('key_points').$type<string[]>().notNull().default([]),
    practicalCases: jsonb('practical_cases')
      .$type<Array<{ title?: string; scenario: string; resolution?: string; expectedAction?: string }>>()
      .notNull()
      .default([]),
    checkpoints: jsonb('checkpoints')
      .$type<Array<{ question: string; answer: string }>>()
      .notNull()
      .default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('recruitment_training_modules_role_idx').on(
      table.targetRole,
      table.isPublished,
      table.displayOrder
    ),
  ]
);

// 71c. Recruitment Staff Training Progress (private per candidate & authorized reviewers)
export const recruitmentTrainingProgress = pgTable(
  'recruitment_training_progress',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => recruitmentTrainingModules.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('STARTED'), // STARTED | COMPLETED
    timeSpentSeconds: integer('time_spent_seconds').notNull().default(0),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('recruitment_training_progress_unique_idx').on(table.userId, table.moduleId),
    index('recruitment_training_progress_user_idx').on(table.userId, table.status),
  ]
);

// 72a. Student Academy Subjects (Asignaturas)
export const academySubjects = pgTable('academy_subjects', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  iconName: text('icon_name').notNull().default('BookOpen'),
  accentColor: text('accent_color').notNull().default('#2563EB'),
  displayOrder: integer('display_order').notNull().default(0),
  isPublished: boolean('is_published').notNull().default(true),
  isArchived: boolean('is_archived').notNull().default(false),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 72b. Student Academy Categories (Categorías por asignatura)
export const academyCategories = pgTable(
  'academy_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => academySubjects.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    displayOrder: integer('display_order').notNull().default(0),
    isPublished: boolean('is_published').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('academy_categories_subject_order_idx').on(table.subjectId, table.displayOrder)]
);

// 72. Academy Modules / Topics
export const academyModules = pgTable('academy_modules', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  moduleNumber: integer('module_number').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('GENERAL'),
  targetAudience: text('target_audience').notNull().default('ALL'), // ALL | MODERATOR | ADMIN
  subjectId: uuid('subject_id').references(() => academySubjects.id, { onDelete: 'set null' }),
  categoryId: uuid('category_id').references(() => academyCategories.id, { onDelete: 'set null' }),
  audienceScope: text('audience_scope').notNull().default('STAFF_LEGACY'), // STUDENT | STAFF_LEGACY
  difficulty: text('difficulty').notNull().default('INTERMEDIATE'), // BASIC | INTERMEDIATE | ADVANCED
  coverImageUrl: text('cover_image_url').notNull().default(''),
  diagramType: text('diagram_type').notNull().default('none'),
  keyFacts: jsonb('key_facts')
    .$type<Array<{ title: string; detail: string }>>()
    .notNull()
    .default([]),
  solvedExamples: jsonb('solved_examples')
    .$type<Array<{ title: string; problem: string; steps: string[]; answer: string }>>()
    .notNull()
    .default([]),
  resources: jsonb('resources')
    .$type<Array<{ title: string; kind: string; description: string; imageUrl?: string }>>()
    .notNull()
    .default([]),
  isArchived: boolean('is_archived').notNull().default(false),
  popularityCount: integer('popularity_count').notNull().default(0),
  estimatedMinutes: integer('estimated_minutes').notNull().default(20),
  isPublished: boolean('is_published').notNull().default(true),
  linkedFeatureKeys: jsonb('linked_feature_keys').$type<string[]>().notNull().default([]),
  syncStatus: text('sync_status').notNull().default('UP_TO_DATE'), // UP_TO_DATE | NEEDS_REVIEW
  syncNote: text('sync_note').notNull().default(''),
  displayOrder: integer('display_order').notNull().default(0),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 73. Academy Lessons
export interface AcademyDiagramNode {
  id: string;
  label: string;
  detail: string;
  role?: string;
}

export interface AcademyDiagramSpec {
  title?: string;
  kind?: 'flow' | 'layers' | 'matrix';
  nodes?: AcademyDiagramNode[];
}

export const academyLessons = pgTable(
  'academy_lessons',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => academyModules.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    summary: text('summary').notNull().default(''),
    contentMarkdown: text('content_markdown').notNull().default(''),
    examples: jsonb('examples')
      .$type<Array<{ title: string; scenario: string; steps: string[] }>>()
      .notNull()
      .default([]),
    diagramSpec: jsonb('diagram_spec').$type<AcademyDiagramSpec>().notNull().default({}),
    glossary: jsonb('glossary')
      .$type<Array<{ term: string; definition: string }>>()
      .notNull()
      .default([]),
    reviewQuestions: jsonb('review_questions')
      .$type<Array<{ question: string; keyAnswer: string }>>()
      .notNull()
      .default([]),
    linkedFeatureKey: text('linked_feature_key').notNull().default(''),
    versionNumber: integer('version_number').notNull().default(1),
    isPublished: boolean('is_published').notNull().default(true),
    needsReview: boolean('needs_review').notNull().default(false),
    reviewNote: text('review_note').notNull().default(''),
    estimatedMinutes: integer('estimated_minutes').notNull().default(8),
    displayOrder: integer('display_order').notNull().default(0),
    lastReviewedBy: uuid('last_reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('academy_lessons_module_order_idx').on(table.moduleId, table.displayOrder)]
);

// 74. Academy Lesson Revisions
export const academyLessonRevisions = pgTable(
  'academy_lesson_revisions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    lessonId: uuid('lesson_id')
      .notNull()
      .references(() => academyLessons.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    title: text('title').notNull(),
    summary: text('summary').notNull().default(''),
    contentMarkdown: text('content_markdown').notNull().default(''),
    changeSummary: text('change_summary').notNull().default(''),
    published: boolean('published').notNull().default(true),
    editedBy: uuid('edited_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('academy_lesson_revisions_lesson_idx').on(table.lessonId, table.versionNumber)]
);

// 75. Academy Practice Questions (independent from private recruitment_questions bank)
export const academyPracticeQuestions = pgTable(
  'academy_practice_questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').unique(),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => academyModules.id, { onDelete: 'cascade' }),
    questionType: text('question_type').notNull(), // SINGLE_CHOICE | MULTIPLE_CHOICE | TRUE_FALSE | CASE_STUDY
    difficulty: text('difficulty').notNull().default('INTERMEDIATE'), // BASIC | INTERMEDIATE | ADVANCED
    questionMode: text('question_mode').notNull().default('TEST'), // TEST | QUICK | PRACTICE
    prompt: text('prompt').notNull(),
    scenarioContext: text('scenario_context').notNull().default(''),
    options: jsonb('options')
      .$type<Array<{ id: string; text: string }>>()
      .notNull()
      .default([]),
    correctOptionIds: jsonb('correct_option_ids').$type<string[]>().notNull().default([]),
    explanation: text('explanation').notNull().default(''),
    stepByStepSolution: text('step_by_step_solution').notNull().default(''),
    displayOrder: integer('display_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('academy_practice_questions_mod_idx').on(table.moduleId, table.isActive, table.displayOrder),
  ]
);

// 75b. Academy Flashcards
export const academyFlashcards = pgTable(
  'academy_flashcards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => academyModules.id, { onDelete: 'cascade' }),
    slug: text('slug').unique(),
    frontText: text('front_text').notNull(),
    backText: text('back_text').notNull(),
    hint: text('hint').notNull().default(''),
    categoryTag: text('category_tag').notNull().default(''),
    difficulty: text('difficulty').notNull().default('BASIC'), // BASIC | INTERMEDIATE | ADVANCED
    imageUrl: text('image_url').notNull().default(''),
    displayOrder: integer('display_order').notNull().default(0),
    isPublished: boolean('is_published').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('academy_flashcards_module_idx').on(table.moduleId, table.isPublished, table.displayOrder)]
);

// 75c. Academy User Flashcard Mastery (strictly private per user)
export const academyUserFlashcardProgress = pgTable(
  'academy_user_flashcard_progress',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    flashcardId: uuid('flashcard_id')
      .notNull()
      .references(() => academyFlashcards.id, { onDelete: 'cascade' }),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => academyModules.id, { onDelete: 'cascade' }),
    masteryStatus: text('mastery_status').notNull().default('NEW'), // NEW | LEARNING | KNOWN
    correctStreak: integer('correct_streak').notNull().default(0),
    wrongCount: integer('wrong_count').notNull().default(0),
    lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('academy_user_flashcard_prog_unique_idx').on(table.userId, table.flashcardId),
    index('academy_user_flashcard_prog_user_mod_idx').on(table.userId, table.moduleId, table.masteryStatus),
  ]
);

// 75d. Academy User Favorites (strictly private per user)
export const academyUserFavorites = pgTable(
  'academy_user_favorites',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => academyModules.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('academy_user_favorites_unique_idx').on(table.userId, table.moduleId)]
);

// 75e. Academy User Wrong Answers ("Repaso de errores" - strictly private)
export const academyUserWrongAnswers = pgTable(
  'academy_user_wrong_answers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => academyModules.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id')
      .notNull()
      .references(() => academyPracticeQuestions.id, { onDelete: 'cascade' }),
    lastSelectedIds: jsonb('last_selected_ids').$type<string[]>().notNull().default([]),
    wrongCount: integer('wrong_count').notNull().default(1),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    lastWrongAt: timestamp('last_wrong_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('academy_user_wrong_answers_unique_idx').on(table.userId, table.questionId),
    index('academy_user_wrong_answers_user_idx').on(table.userId, table.resolvedAt, table.lastWrongAt),
  ]
);

// 76. Academy Progress (strictly private per user)
export const academyProgress = pgTable(
  'academy_progress',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => academyModules.id, { onDelete: 'cascade' }),
    lessonId: uuid('lesson_id')
      .notNull()
      .references(() => academyLessons.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('STARTED'), // STARTED | COMPLETED
    timeSpentSeconds: integer('time_spent_seconds').notNull().default(0),
    lastAccessedAt: timestamp('last_accessed_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('academy_progress_user_lesson_unique_idx').on(table.userId, table.lessonId),
    index('academy_progress_user_mod_idx').on(table.userId, table.moduleId, table.status),
  ]
);

// 77. Academy Practice Attempts
export const academyPracticeAttempts = pgTable(
  'academy_practice_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => academyModules.id, { onDelete: 'cascade' }),
    score: integer('score').notNull().default(0),
    maxScore: integer('max_score').notNull().default(0),
    percentage: doublePrecision('percentage').notNull().default(0),
    answersSummary: jsonb('answers_summary')
      .$type<Array<{ questionId: string; isCorrect: boolean; selectedIds: string[] }>>()
      .notNull()
      .default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('academy_practice_attempts_user_mod_idx').on(table.userId, table.moduleId, table.createdAt),
  ]
);

// 78. Legal Compliance Placeholders (never fabricated)
export const legalCompliancePlaceholders = pgTable('legal_compliance_placeholders', {
  id: text('id').primaryKey().default('default'),
  controllerIdentity: text('controller_identity').notNull().default(''),
  taxIdNif: text('tax_id_nif').notNull().default(''),
  legalAddress: text('legal_address').notNull().default(''),
  fiscalAddress: text('fiscal_address').notNull().default(''),
  legalContactEmail: text('legal_contact_email').notNull().default(''),
  dpoContact: text('dpo_contact').notNull().default(''),
  legalRepresentatives: text('legal_representatives').notNull().default(''),
  contractedProcessors: text('contracted_processors').notNull().default(''),
  dataLocationsTransfers: text('data_locations_transfers').notNull().default(''),
  retentionSchedules: text('retention_schedules').notNull().default(''),
  legalBasesMatrix: text('legal_bases_matrix').notNull().default(''),
  minorUnder14ProcedureValidated: boolean('minor_under14_procedure_validated')
    .notNull()
    .default(false),
  under14RegistrationEnabled: boolean('under14_registration_enabled').notNull().default(false),
  lastLegalReviewNote: text('last_legal_review_note').notNull().default(''),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 79. Legal Documents
export const legalDocuments = pgTable('legal_documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  category: text('category').notNull().default('LEGAL'),
  audience: text('audience').notNull().default('ALL'), // ALL | MINORS | STAFF
  summary: text('summary').notNull().default(''),
  normativeRefs: jsonb('normative_refs').$type<string[]>().notNull().default([]),
  translationLocales: jsonb('translation_locales')
    .$type<{ es: boolean; en: boolean }>()
    .notNull()
    .default({ es: true, en: false }),
  displayOrder: integer('display_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 80. Legal Document Versions
export const legalDocumentVersions = pgTable(
  'legal_document_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => legalDocuments.id, { onDelete: 'cascade' }),
    versionLabel: text('version_label').notNull(),
    status: text('status').notNull().default('DRAFT'), // DRAFT | PENDING_REVIEW | APPROVED_FOR_PUBLICATION | PUBLISHED | SUPERSEDED | ARCHIVED
    contentMarkdown: text('content_markdown').notNull().default(''),
    sectionsIndex: jsonb('sections_index')
      .$type<Array<{ id: string; title: string }>>()
      .notNull()
      .default([]),
    changeSummary: text('change_summary').notNull().default(''),
    pendingLegalFields: jsonb('pending_legal_fields').$type<string[]>().notNull().default([]),
    isCompleteForFinal: boolean('is_complete_for_final').notNull().default(false),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    reviewedBy: uuid('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    approvedBy: uuid('approved_by').references(() => profiles.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    publishedBy: uuid('published_by').references(() => profiles.id, { onDelete: 'set null' }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    effectiveAt: timestamp('effective_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('legal_doc_versions_doc_label_unique_idx').on(table.documentId, table.versionLabel),
    index('legal_doc_versions_doc_status_idx').on(table.documentId, table.status, table.createdAt),
  ]
);

// 81. User Acceptances
export const userAcceptances = pgTable(
  'user_acceptances',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    documentId: uuid('document_id')
      .notNull()
      .references(() => legalDocuments.id, { onDelete: 'cascade' }),
    versionId: uuid('version_id')
      .notNull()
      .references(() => legalDocumentVersions.id, { onDelete: 'restrict' }),
    documentSlug: text('document_slug').notNull(),
    versionLabel: text('version_label').notNull(),
    acceptanceType: text('acceptance_type').notNull().default('TERMS'), // TERMS | PRIVACY | COOKIES | STAFF_NDA | STAFF_CODE | MINOR_POLICY | OTHER
    accepted: boolean('accepted').notNull().default(true),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }).defaultNow().notNull(),
    withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }),
  },
  (table) => [index('user_acceptances_user_doc_idx').on(table.userId, table.documentSlug, table.acceptedAt)]
);

// 82. Guardian Authorizations
export const guardianAuthorizations = pgTable(
  'guardian_authorizations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    minorUserId: uuid('minor_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    guardianFullName: text('guardian_full_name').notNull(),
    guardianEmail: text('guardian_email').notNull(),
    relationship: text('relationship').notNull().default('MADRE_PADRE_TUTOR'),
    verificationMethod: text('verification_method').notNull().default('EMAIL_CODE_AND_ADMIN_REVIEW'),
    verificationCode: text('verification_code').notNull().default(''),
    guardianIdNumber: text('guardian_id_number').notNull().default(''),
    documentUrl: text('document_url'),
    verificationStatus: text('verification_status').notNull().default('PENDING'), // PENDING | VERIFIED | REJECTED | WITHDRAWN | INFO_REQUIRED
    consentScope: jsonb('consent_scope')
      .$type<{ account: boolean; academic: boolean; community: boolean }>()
      .notNull()
      .default({ account: true, academic: true, community: false }),
    policyVersionId: uuid('policy_version_id').references(() => legalDocumentVersions.id, {
      onDelete: 'set null',
    }),
    guardianConfirmedAt: timestamp('guardian_confirmed_at', { withTimezone: true }),
    verifiedByAdminId: uuid('verified_by_admin_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }),
    notes: text('notes').notNull().default(''),
    adminReviewNotes: text('admin_review_notes').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('guardian_authorizations_minor_idx').on(
      table.minorUserId,
      table.verificationStatus,
      table.createdAt
    ),
  ]
);

// 83. Privacy Requests (ARCO+ linked to support_tickets)
export const privacyRequests = pgTable(
  'privacy_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    requestType: text('request_type').notNull(), // ACCESS | RECTIFICATION | ERASURE | RESTRICTION | OBJECTION | PORTABILITY | CONSENT_WITHDRAWAL | COMPLAINT
    status: text('status').notNull().default('SUBMITTED'), // SUBMITTED | IDENTITY_CHECK | IN_PROGRESS | COMPLETED | REJECTED
    description: text('description').notNull().default(''),
    identityVerified: boolean('identity_verified').notNull().default(false),
    identityVerificationNote: text('identity_verification_note').notNull().default(''),
    supportTicketId: uuid('support_ticket_id').references(() => supportTickets.id, {
      onDelete: 'set null',
    }),
    resolutionNote: text('resolution_note').notNull().default(''),
    handledBy: uuid('handled_by').references(() => profiles.id, { onDelete: 'set null' }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('privacy_requests_user_idx').on(table.userId, table.createdAt),
    index('privacy_requests_status_idx').on(table.status, table.createdAt),
  ]
);

// 84. Account Deletion Requests
export const accountDeletionRequests = pgTable(
  'account_deletion_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('REQUESTED'), // REQUESTED | GRACE_PERIOD | COMPLETED | CANCELLED
    reason: text('reason').notNull().default(''),
    confirmationPhrase: text('confirmation_phrase').notNull().default(''),
    requestedAt: timestamp('requested_at', { withTimezone: true }).defaultNow().notNull(),
    scheduledPurgeAt: timestamp('scheduled_purge_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    legalRetentionNote: text('legal_retention_note')
      .notNull()
      .default(
        'Los registros estrictamente necesarios por obligación legal, seguridad o auditoría se conservan bloqueados de forma limitada conforme a la política de conservación aplicable.'
      ),
    processedBy: uuid('processed_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('account_deletion_requests_user_idx').on(table.userId, table.status)]
);

// 85. Cookie Consents
export const cookieConsents = pgTable(
  'cookie_consents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => profiles.id, { onDelete: 'cascade' }),
    clientConsentId: text('client_consent_id').notNull().unique(),
    necessary: boolean('necessary').notNull().default(true),
    analytics: boolean('analytics').notNull().default(false),
    preferences: boolean('preferences').notNull().default(false),
    policyVersion: text('policy_version').notNull().default('0.1-borrador'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('cookie_consents_user_idx').on(table.userId, table.updatedAt)]
);

// 86. Moderation Policies (14 Coexistence areas + graduated sanctions)
export const moderationPolicies = pgTable('moderation_policies', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  topic: text('topic').notNull().default('CONVIVENCIA'),
  ruleSummary: text('rule_summary').notNull().default(''),
  detailedRules: text('detailed_rules').notNull().default(''),
  sanctionScale: jsonb('sanction_scale')
    .$type<Array<{ level: string; label: string; condition: string; duration: string }>>()
    .notNull()
    .default([]),
  minorProtectionNote: text('minor_protection_note').notNull().default(''),
  displayOrder: integer('display_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 87. Moderation Appeals
export const moderationAppeals = pgTable(
  'moderation_appeals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    moderationActionId: uuid('moderation_action_id').references(() => moderationActions.id, {
      onDelete: 'set null',
    }),
    reportId: uuid('report_id').references(() => reports.id, { onDelete: 'set null' }),
    reason: text('reason').notNull(),
    evidenceNote: text('evidence_note').notNull().default(''),
    status: text('status').notNull().default('PENDING'), // PENDING | UNDER_REVIEW | UPHELD | OVERTURNED
    reviewedBy: uuid('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    resolutionNote: text('resolution_note').notNull().default(''),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('moderation_appeals_user_idx').on(table.userId, table.createdAt),
    index('moderation_appeals_status_idx').on(table.status, table.createdAt),
  ]
);

// 88. Admin User Internal Notes (Staff-only confidential dossier notes)
export const adminUserNotes = pgTable(
  'admin_user_notes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    category: text('category').notNull().default('GENERAL'), // GENERAL | COMPLIANCE | MODERATION | SUPPORT
    visibility: text('visibility').notNull().default('STAFF_ONLY'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('admin_user_notes_user_idx').on(table.userId, table.createdAt),
    index('admin_user_notes_category_idx').on(table.category),
  ]
);

// 89. Admin Announcements (Broadcast & segmented administrative notices)
export const adminAnnouncements = pgTable(
  'admin_announcements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    authorId: uuid('author_id').references(() => profiles.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    message: text('message').notNull(),
    category: text('category').notNull().default('SYSTEM'), // SYSTEM | ACADEMIC | LEGAL | SECURITY | MAINTENANCE
    priority: text('priority').notNull().default('NORMAL'), // NORMAL | IMPORTANT | URGENT
    targetType: text('target_type').notNull().default('ALL'), // ALL | ROLE | AGE_TIER | SPECIFIC_USERS
    targetCriteria: jsonb('target_criteria')
      .$type<{ roles?: string[]; ageTiers?: string[]; userIds?: string[] }>()
      .notNull()
      .default({}),
    displayMode: text('display_mode').notNull().default('MODAL'), // MODAL | BANNER | BOTH
    requiresAck: boolean('requires_ack').notNull().default(false),
    ctaLabel: text('cta_label').notNull().default(''),
    ctaPath: text('cta_path').notNull().default(''),
    sentAt: timestamp('sent_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('admin_announcements_sent_idx').on(table.sentAt),
    index('admin_announcements_priority_idx').on(table.priority),
  ]
);

// 90. Admin Announcement Recipients (Delivery & Read Status Tracking)
export const adminAnnouncementRecipients = pgTable(
  'admin_announcement_recipients',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => adminAnnouncements.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('DELIVERED'), // DELIVERED | READ | DISMISSED
    readAt: timestamp('read_at', { withTimezone: true }),
    dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('admin_announcement_user_idx').on(table.announcementId, table.userId),
    index('admin_announcement_recipients_user_idx').on(table.userId, table.status),
  ]
);

// ==================== MYSTUDENT AI SYSTEM (91-105) ====================

// 91. AI Provider Config (Server-only enablement & routing flags; API keys stay in process.env)
export const aiProviderConfig = pgTable('ai_provider_config', {
  providerKey: text('provider_key').primaryKey(), // gemini | openai | groq | cerebras | anthropic | mistral | cloudflare | openrouter | ollama
  displayName: text('display_name').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  priority: integer('priority').notNull().default(1),
  privacyNotice: text('privacy_notice').notNull().default(''),
  configJson: jsonb('config_json').$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 92. AI Model Config
export const aiModelConfig = pgTable('ai_model_config', {
  modelKey: text('model_key').primaryKey(),
  providerKey: text('provider_key')
    .notNull()
    .references(() => aiProviderConfig.providerKey, { onDelete: 'cascade' }),
  displayName: text('display_name').notNull(),
  tier: text('tier').notNull().default('STANDARD'), // ECONOMY | STANDARD | ADVANCED
  supportsVision: boolean('supports_vision').notNull().default(true),
  supportsPdf: boolean('supports_pdf').notNull().default(true),
  supportsThinking: boolean('supports_thinking').notNull().default(false),
  inputCostPer1mUsd: doublePrecision('input_cost_per_1m_usd').notNull().default(0.1),
  outputCostPer1mUsd: doublePrecision('output_cost_per_1m_usd').notNull().default(0.4),
  maxInputTokens: integer('max_input_tokens').notNull().default(32000),
  maxOutputTokens: integer('max_output_tokens').notNull().default(4096),
  isDefault: boolean('is_default').notNull().default(false),
  enabled: boolean('enabled').notNull().default(true),
  notes: text('notes').notNull().default(''),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 93. AI Operation / Tool Config
export const aiOperationConfig = pgTable('ai_operation_config', {
  operationKey: text('operation_key').primaryKey(), // chat | explain | summarize_short | summarize_full | flashcards | test | homework | study_plan | diagnostic
  displayName: text('display_name').notNull(),
  description: text('description').notNull().default(''),
  enabled: boolean('enabled').notNull().default(true),
  creditCost: integer('credit_cost').notNull().default(1),
  recommendedModelKey: text('recommended_model_key').notNull().default('gemini-4-hydrogen'),
  fallbackModelKey: text('fallback_model_key').notNull().default('gemini-3.1-flash-lite'),
  maxInputTokens: integer('max_input_tokens').notNull().default(16000),
  maxOutputTokens: integer('max_output_tokens').notNull().default(4096),
  rateLimitPerMin: integer('rate_limit_per_min').notNull().default(12),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 94. AI Plan Limits (Prepared for FREE / PLUS / PRO entitlements; no live billing)
export const aiPlanLimits = pgTable('ai_plan_limits', {
  planKey: text('plan_key').primaryKey(), // FREE | PLUS | PRO
  displayName: text('display_name').notNull(),
  monthlyCredits: integer('monthly_credits').notNull().default(100),
  dailyRequestLimit: integer('daily_request_limit').notNull().default(40),
  perMinuteLimit: integer('per_minute_limit').notNull().default(10),
  maxConcurrentRequests: integer('max_concurrent_requests').notNull().default(2),
  maxFileBytes: integer('max_file_bytes').notNull().default(2097152),
  maxFilesPerDay: integer('max_files_per_day').notNull().default(10),
  enabled: boolean('enabled').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 95. AI Credit Balances (Server-authoritative internal credits)
export const aiCreditBalances = pgTable(
  'ai_credit_balances',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    planKey: text('plan_key').notNull().default('FREE'),
    monthlyAllowance: integer('monthly_allowance').notNull().default(100),
    creditsRemaining: integer('credits_remaining').notNull().default(100),
    creditsUsedCycle: integer('credits_used_cycle').notNull().default(0),
    activeRequests: integer('active_requests').notNull().default(0),
    cycleStartAt: timestamp('cycle_start_at', { withTimezone: true }).defaultNow().notNull(),
    cycleRenewsAt: timestamp('cycle_renews_at', { withTimezone: true }).notNull(),
    temporaryLockUntil: timestamp('temporary_lock_until', { withTimezone: true }),
    lockReason: text('lock_reason').notNull().default(''),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('ai_credit_balances_plan_idx').on(table.planKey)]
);

// 96. AI Credit Transactions Ledger
export const aiCreditTransactions = pgTable(
  'ai_credit_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    delta: integer('delta').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    txType: text('tx_type').notNull(), // RESERVE | SETTLE | RELEASE | REFUND | CYCLE_RESET | CONSUME | ADMIN_ADJUST
    operationKey: text('operation_key').notNull().default('system'),
    referenceId: text('reference_id'),
    idempotencyKey: text('idempotency_key'),
    roomId: uuid('room_id'),
    reservationStatus: text('reservation_status').notNull().default('SETTLED'), // RESERVED | SETTLED | RELEASED | REFUNDED
    reason: text('reason').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('ai_credit_tx_user_created_idx').on(table.userId, table.createdAt),
    index('ai_credit_tx_idempotency_idx').on(table.userId, table.idempotencyKey),
  ]
);

// 97. AI Conversations
export const aiConversations = pgTable(
  'ai_conversations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    scope: text('scope').notNull().default('PERSONAL'), // PERSONAL | STUDY_ROOM
    roomId: uuid('room_id'),
    title: text('title').notNull().default('Nueva conversación'),
    mode: text('mode').notNull().default('TUTOR'), // TUTOR | HOMEWORK | GROUP_ROOM
    educationLevel: text('education_level').notNull().default(''),
    course: text('course').notNull().default(''),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('ai_conversations_user_last_idx').on(table.userId, table.lastMessageAt),
    index('ai_conversations_scope_room_idx').on(table.scope, table.roomId),
  ]
);

// 98. AI Messages
export const aiMessages = pgTable(
  'ai_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => aiConversations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // user | assistant
    content: text('content').notNull().default(''),
    attachmentIds: jsonb('attachment_ids').$type<string[]>().notNull().default([]),
    attachmentNames: jsonb('attachment_names').$type<string[]>().notNull().default([]),
    modelUsed: text('model_used').notNull().default(''),
    operationKey: text('operation_key').notNull().default('chat'),
    intent: text('intent').notNull().default('TUTOR'), // TUTOR | WHITEBOARD | SUMMARY | FLASHCARDS | TEST_EXAM_PREP | STUDY_PLAN
    structuredPayload: jsonb('structured_payload').$type<Record<string, unknown>>().notNull().default({}),
    creditsCharged: integer('credits_charged').notNull().default(0),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    status: text('status').notNull().default('COMPLETED'), // COMPLETED | STOPPED | ERROR
    errorMessage: text('error_message').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('ai_messages_conv_created_idx').on(table.conversationId, table.createdAt)]
);

// 99. AI Documents (Uploaded files parsed & bound strictly to user)
export const aiDocuments = pgTable(
  'ai_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    uploadedFileId: uuid('uploaded_file_id').references(() => uploadedFiles.id, {
      onDelete: 'set null',
    }),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    extractedText: text('extracted_text').notNull().default(''),
    status: text('status').notNull().default('READY'), // READY | ERROR
    storageMode: text('storage_mode').notNull().default('PERMANENT'), // PERMANENT | TEMPORARY
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    batchId: text('batch_id'),
    storagePath: text('storage_path'),
    retentionExpiresAt: timestamp('retention_expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('ai_documents_user_created_idx').on(table.userId, table.createdAt)]
);

// 100. AI Generated Materials (Summaries, Flashcard Decks, Homework Guides)
export const aiGeneratedMaterials = pgTable(
  'ai_generated_materials',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    sourceDocumentId: uuid('source_document_id').references(() => aiDocuments.id, {
      onDelete: 'set null',
    }),
    materialType: text('material_type').notNull(), // SUMMARY | FLASHCARDS | HOMEWORK
    title: text('title').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    linkedNoteId: uuid('linked_note_id').references(() => notes.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('ai_materials_user_type_idx').on(table.userId, table.materialType, table.createdAt),
  ]
);

// 101. AI Flashcard Spaced Repetition Progress
export const aiFlashcardProgress = pgTable(
  'ai_flashcard_progress',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    materialId: uuid('material_id')
      .notNull()
      .references(() => aiGeneratedMaterials.id, { onDelete: 'cascade' }),
    cardIndex: integer('card_index').notNull(),
    ease: text('ease').notNull().default('NORMAL'), // EASY | NORMAL | HARD
    mastered: boolean('mastered').notNull().default(false),
    repetitions: integer('repetitions').notNull().default(0),
    nextReviewAt: timestamp('next_review_at', { withTimezone: true }).defaultNow().notNull(),
    lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('ai_flashcard_user_mat_idx').on(table.userId, table.materialId, table.cardIndex),
  ]
);

// 102. AI Assessments (Generated Tests & Knowledge Diagnostics)
export const aiAssessments = pgTable(
  'ai_assessments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    sourceDocumentId: uuid('source_document_id').references(() => aiDocuments.id, {
      onDelete: 'set null',
    }),
    kind: text('kind').notNull().default('TEST'), // TEST | DIAGNOSTIC
    title: text('title').notNull(),
    topic: text('topic').notNull().default(''),
    difficulty: text('difficulty').notNull().default('MEDIUM'),
    practiceWithSolutions: boolean('practice_with_solutions').notNull().default(false),
    questionsJson: jsonb('questions_json').$type<Array<Record<string, unknown>>>().notNull().default([]),
    answersJson: jsonb('answers_json').$type<Record<string, unknown>>().notNull().default({}),
    feedbackJson: jsonb('feedback_json').$type<Record<string, unknown>>().notNull().default({}),
    scorePercent: integer('score_percent'),
    weakConcepts: jsonb('weak_concepts').$type<string[]>().notNull().default([]),
    recommendations: text('recommendations').notNull().default(''),
    status: text('status').notNull().default('IN_PROGRESS'), // IN_PROGRESS | SUBMITTED
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('ai_assessments_user_created_idx').on(table.userId, table.createdAt)]
);

// 103. AI Smart Study Plans
export const aiStudyPlans = pgTable(
  'ai_study_plans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    goal: text('goal').notNull().default(''),
    horizon: text('horizon').notNull().default('WEEKLY'), // DAILY | WEEKLY | EXAM_PREP
    examDate: text('exam_date'),
    hoursPerDay: doublePrecision('hours_per_day').notNull().default(2),
    sessionsJson: jsonb('sessions_json').$type<Array<Record<string, unknown>>>().notNull().default([]),
    progressPercent: integer('progress_percent').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('ai_study_plans_user_created_idx').on(table.userId, table.createdAt)]
);

// 104. AI Usage Logs (Sanitized metrics for admin analytics — zero private message text)
export const aiUsageLogs = pgTable(
  'ai_usage_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    initiatorUserId: uuid('initiator_user_id'),
    roomId: uuid('room_id'),
    queueJobId: uuid('queue_job_id'),
    operationKey: text('operation_key').notNull(),
    providerKey: text('provider_key').notNull(),
    modelKey: text('model_key').notNull(),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    estimatedCostUsd: doublePrecision('estimated_cost_usd').notNull().default(0),
    creditsCharged: integer('credits_charged').notNull().default(0),
    latencyMs: integer('latency_ms').notNull().default(0),
    attempts: integer('attempts').notNull().default(1),
    fallbackUsed: boolean('fallback_used').notNull().default(false),
    finishReason: text('finish_reason').notNull().default(''),
    status: text('status').notNull().default('SUCCESS'), // SUCCESS | ERROR | ABORTED
    errorCode: text('error_code').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('ai_usage_created_idx').on(table.createdAt),
    index('ai_usage_user_created_idx').on(table.userId, table.createdAt),
    index('ai_usage_model_op_idx').on(table.modelKey, table.operationKey),
  ]
);

// 105. AI Budget & Safety Controls Singleton
export const aiBudgetConfig = pgTable('ai_budget_config', {
  id: text('id').primaryKey(), // 'default'
  dailyBudgetUsd: doublePrecision('daily_budget_usd').notNull().default(5.0),
  monthlyBudgetUsd: doublePrecision('monthly_budget_usd').notNull().default(50.0),
  providerBudgetsJson: jsonb('provider_budgets_json')
    .$type<Record<string, { dailyUsd?: number; monthlyUsd?: number; enabled?: boolean }>>()
    .notNull()
    .default({}),
  operationBudgetsJson: jsonb('operation_budgets_json')
    .$type<Record<string, { dailyUsd?: number; maxCreditsPerDay?: number; enabled?: boolean }>>()
    .notNull()
    .default({}),
  dynamicCreditPricingEnabled: boolean('dynamic_credit_pricing_enabled').notNull().default(false),
  dynamicPricingCalibrated: boolean('dynamic_pricing_calibrated').notNull().default(false),
  calibrationNote: text('calibration_note')
    .notNull()
    .default('Tarifa fija por operación activa hasta calibración con telemetría real.'),
  autoBlockOnExceed: boolean('auto_block_on_exceed').notNull().default(true),
  emergencyStop: boolean('emergency_stop').notNull().default(false),
  retentionDays: integer('retention_days').notNull().default(90),
  alert50TriggeredAt: timestamp('alert_50_triggered_at', { withTimezone: true }),
  alert75TriggeredAt: timestamp('alert_75_triggered_at', { withTimezone: true }),
  alert90TriggeredAt: timestamp('alert_90_triggered_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 105b. AI Provider Health & Circuit Breaker State
export const aiProviderHealth = pgTable('ai_provider_health', {
  providerKey: text('provider_key').primaryKey(), // gemini | openai | groq | cerebras | anthropic | mistral | cloudflare | openrouter | ollama
  circuitState: text('circuit_state').notNull().default('CLOSED'), // CLOSED | OPEN | HALF_OPEN
  consecutiveFailures: integer('consecutive_failures').notNull().default(0),
  totalRequests: integer('total_requests').notNull().default(0),
  totalFailures: integer('total_failures').notNull().default(0),
  totalFallbacks: integer('total_fallbacks').notNull().default(0),
  avgLatencyMs: integer('avg_latency_ms').notNull().default(0),
  lastErrorCode: text('last_error_code').notNull().default(''),
  lastErrorMessage: text('last_error_message').notNull().default(''),
  lastFailureAt: timestamp('last_failure_at', { withTimezone: true }),
  lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
  openedAt: timestamp('opened_at', { withTimezone: true }),
  cooldownUntil: timestamp('cooldown_until', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 105c. AI Persistent Smart Queue Jobs
export const aiQueueJobs = pgTable(
  'ai_queue_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    initiatorUserId: uuid('initiator_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id'),
    operationKey: text('operation_key').notNull(),
    scope: text('scope').notNull().default('PERSONAL'), // PERSONAL | STUDY_ROOM | DAILY_LOG
    idempotencyKey: text('idempotency_key').notNull(),
    status: text('status').notNull().default('RECEIVED'), // RECEIVED | VALIDATING | QUEUED | PROCESSING | RECOVERING | COMPLETED | FAILED | CANCELLED | EXPIRED
    priority: integer('priority').notNull().default(50),
    providerKey: text('provider_key').notNull().default(''),
    modelKey: text('model_key').notNull().default(''),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    errorCode: text('error_code').notNull().default(''),
    errorMessage: text('error_message').notNull().default(''),
    queuedAt: timestamp('queued_at', { withTimezone: true }).defaultNow().notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    heartbeatAt: timestamp('heartbeat_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('ai_queue_jobs_user_idempotency_idx').on(table.userId, table.idempotencyKey),
    index('ai_queue_jobs_status_priority_idx').on(table.status, table.priority, table.createdAt),
    index('ai_queue_jobs_room_status_idx').on(table.roomId, table.status),
  ]
);

// 105d. AI Router & Fallback Events Telemetry (zero private prompt text)
export const aiRouterEvents = pgTable(
  'ai_router_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    queueJobId: uuid('queue_job_id'),
    userId: uuid('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    roomId: uuid('room_id'),
    operationKey: text('operation_key').notNull(),
    eventType: text('event_type').notNull(), // SELECTED | RETRY | FALLBACK | CIRCUIT_OPEN | CIRCUIT_HALF_OPEN | CIRCUIT_CLOSE | MIDSTREAM_ABORT | CANCELLED
    fromProvider: text('from_provider').notNull().default(''),
    fromModel: text('from_model').notNull().default(''),
    toProvider: text('to_provider').notNull().default(''),
    toModel: text('to_model').notNull().default(''),
    attempt: integer('attempt').notNull().default(1),
    reason: text('reason').notNull().default(''),
    latencyMs: integer('latency_ms').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('ai_router_events_created_idx').on(table.createdAt),
    index('ai_router_events_type_created_idx').on(table.eventType, table.createdAt),
  ]
);

// ==================== BILLING, PLANS, SUBSCRIPTIONS & PAYMENTS (106-111) ====================

export interface PlanFeaturesSpec {
  allowedOperations: string[];
  allowedModelTiers: string[];
  maxFlashcardsPerDeck: number;
  maxAssessmentQuestions: number;
  maxSavedDocuments: number;
  advancedAnalyticsEnabled: boolean;
  priorityFeaturesEnabled: boolean;
  highlights: string[];
}

// 106. Billing Provider Settings Singleton (NO secret keys stored in DB)
export const billingSettings = pgTable('billing_settings', {
  id: text('id').primaryKey(), // 'default'
  activeProvider: text('active_provider').notNull().default('stripe'), // stripe | none
  billingEnabled: boolean('billing_enabled').notNull().default(false),
  testMode: boolean('test_mode').notNull().default(true),
  stripeEnabled: boolean('stripe_enabled').notNull().default(false),
  bizumEnabled: boolean('bizum_enabled').notNull().default(false),
  bizumMode: text('bizum_mode').notNull().default('ONE_TIME_ONLY'), // DISABLED | ONE_TIME_ONLY
  currency: text('currency').notNull().default('eur'),
  taxIncluded: boolean('tax_included').notNull().default(true),
  taxRatePercent: doublePrecision('tax_rate_percent').notNull().default(21.0),
  taxDisplayNote: text('tax_display_note')
    .notNull()
    .default(
      'Precios en euros (€). IVA e impuestos aplicables detallados antes de confirmar en Stripe Checkout.'
    ),
  minorRequireGuardianApproval: boolean('minor_require_guardian_approval').notNull().default(true),
  trialDays: integer('trial_days').notNull().default(0),
  legalOwnerVerified: boolean('legal_owner_verified').notNull().default(false),
  lastWebhookSyncAt: timestamp('last_webhook_sync_at', { withTimezone: true }),
  lastWebhookError: text('last_webhook_error').notNull().default(''),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 107. Commercial Plans Catalog
export const billingPlans = pgTable('billing_plans', {
  planKey: text('plan_key').primaryKey(), // FREE | PLUS | PRO
  name: text('name').notNull(),
  tagline: text('tagline').notNull().default(''),
  description: text('description').notNull().default(''),
  badgeLabel: text('badge_label').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(false),
  isPublic: boolean('is_public').notNull().default(true),
  monthlyPriceCents: integer('monthly_price_cents'),
  annualPriceCents: integer('annual_price_cents'),
  stripeProductId: text('stripe_product_id').notNull().default(''),
  stripeMonthlyPriceId: text('stripe_monthly_price_id').notNull().default(''),
  stripeAnnualPriceId: text('stripe_annual_price_id').notNull().default(''),
  allowOneTimeAnnualBizum: boolean('allow_one_time_annual_bizum').notNull().default(false),
  featuresJson: jsonb('features_json').$type<PlanFeaturesSpec>().notNull().default({
    allowedOperations: ['chat', 'explain', 'summarize_short', 'flashcards', 'test', 'homework', 'study_plan'],
    allowedModelTiers: ['ECONOMY', 'STANDARD'],
    maxFlashcardsPerDeck: 12,
    maxAssessmentQuestions: 10,
    maxSavedDocuments: 15,
    advancedAnalyticsEnabled: false,
    priorityFeaturesEnabled: false,
    highlights: [],
  }),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 108. Synchronized User Subscriptions (Server & verified webhook authoritative)
export const billingSubscriptions = pgTable(
  'billing_subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .unique()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    planKey: text('plan_key').notNull().default('FREE'), // FREE | PLUS | PRO
    billingInterval: text('billing_interval').notNull().default('NONE'), // NONE | MONTHLY | ANNUAL | ONE_TIME_ANNUAL
    status: text('status').notNull().default('FREE'), // FREE | ACTIVE | TRIALING | PAST_DUE | CANCELLED | EXPIRED | PENDING
    provider: text('provider').notNull().default('none'), // none | stripe
    paymentMethodType: text('payment_method_type').notNull().default('none'), // none | card | bizum
    providerCustomerId: text('provider_customer_id'),
    providerSubscriptionId: text('provider_subscription_id'),
    providerPriceId: text('provider_price_id'),
    currentPeriodStart: timestamp('current_period_start', { withTimezone: true }),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
    cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
    canceledAt: timestamp('canceled_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
    lastPaymentError: text('last_payment_error').notNull().default(''),
    lastEventCreatedAt: timestamp('last_event_created_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('billing_subscriptions_status_idx').on(table.status, table.planKey),
    index('billing_subscriptions_provider_cust_idx').on(table.providerCustomerId),
    index('billing_subscriptions_provider_sub_idx').on(table.providerSubscriptionId),
  ]
);

// 109. Billing Payments & Refunds Ledger
export const billingPayments = pgTable(
  'billing_payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subscriptionId: uuid('subscription_id').references(() => billingSubscriptions.id, {
      onDelete: 'set null',
    }),
    provider: text('provider').notNull().default('stripe'),
    providerPaymentId: text('provider_payment_id').unique(),
    providerInvoiceId: text('provider_invoice_id'),
    providerCheckoutSessionId: text('provider_checkout_session_id'),
    planKey: text('plan_key').notNull().default('FREE'),
    billingInterval: text('billing_interval').notNull().default('MONTHLY'),
    paymentMethodType: text('payment_method_type').notNull().default('card'), // card | bizum | unknown
    amountCents: integer('amount_cents').notNull().default(0),
    currency: text('currency').notNull().default('eur'),
    taxAmountCents: integer('tax_amount_cents').notNull().default(0),
    status: text('status').notNull().default('PENDING'), // PENDING | SUCCEEDED | FAILED | REFUNDED | PARTIALLY_REFUNDED
    refundedAmountCents: integer('refunded_amount_cents').notNull().default(0),
    failureReason: text('failure_reason').notNull().default(''),
    receiptUrl: text('receipt_url').notNull().default(''),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    refundedAt: timestamp('refunded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('billing_payments_user_created_idx').on(table.userId, table.createdAt),
    index('billing_payments_status_created_idx').on(table.status, table.createdAt),
  ]
);

// 110. Idempotent Webhook Events Registry
export const billingWebhookEvents = pgTable(
  'billing_webhook_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    provider: text('provider').notNull().default('stripe'),
    providerEventId: text('provider_event_id').notNull().unique(),
    eventType: text('event_type').notNull(),
    eventCreatedAt: timestamp('event_created_at', { withTimezone: true }),
    processingStatus: text('processing_status').notNull().default('PROCESSING'), // PROCESSING | PROCESSED | FAILED | IGNORED
    errorMessage: text('error_message').notNull().default(''),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('billing_webhook_events_type_idx').on(table.eventType, table.createdAt)]
);

// 111. Minor Guardian Purchase Approval Requests
export const billingMinorPurchaseRequests = pgTable(
  'billing_minor_purchase_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    minorUserId: uuid('minor_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    requestedPlanKey: text('requested_plan_key').notNull(), // PLUS | PRO
    requestedInterval: text('requested_interval').notNull(), // MONTHLY | ANNUAL | ONE_TIME_ANNUAL
    guardianFullName: text('guardian_full_name').notNull(),
    guardianEmail: text('guardian_email').notNull(),
    guardianRelationship: text('guardian_relationship').notNull().default('PADRE_MADRE_TUTOR'),
    approvalCode: text('approval_code').notNull().unique(),
    status: text('status').notNull().default('PENDING'), // PENDING | APPROVED | REJECTED | CONSUMED | EXPIRED
    approvedByUserId: uuid('approved_by_user_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    guardianConfirmedAt: timestamp('guardian_confirmed_at', { withTimezone: true }),
    reviewNote: text('review_note').notNull().default(''),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('billing_minor_req_user_idx').on(table.minorUserId, table.status, table.createdAt),
  ]
);

// ==================== MYSTUDENT STUDY ROOMS (112-123) ====================

// 112. Study Rooms (Salas de estudio colaborativas)
export const studyRooms = pgTable(
  'study_rooms',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    subjectLabel: text('subject_label').notNull().default('General'),
    topic: text('topic').notNull().default(''),
    language: text('language').notNull().default('es'),
    educationLevel: text('education_level').notNull().default(''),
    tagsJson: jsonb('tags_json').$type<string[]>().notNull().default([]),
    visibility: text('visibility').notNull().default('PUBLIC'), // PUBLIC | PRIVATE
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | PAUSED | DISABLED
    lockNewJoins: boolean('lock_new_joins').notNull().default(false),
    maxParticipants: integer('max_participants').notNull().default(12),
    allowVoice: boolean('allow_voice').notNull().default(true),
    allowChallenges: boolean('allow_challenges').notNull().default(true),
    allowParticipantMaterials: boolean('allow_participant_materials').notNull().default(true),
    allowParticipantTasks: boolean('allow_participant_tasks').notNull().default(true),
    whiteboardEditMode: text('whiteboard_edit_mode').notNull().default('ALL'), // ALL | SELECTED | HOSTS_ONLY
    sharedAiConversationId: uuid('shared_ai_conversation_id').references(() => aiConversations.id, {
      onDelete: 'set null',
    }),
    moderationNote: text('moderation_note').notNull().default(''),
    disabledBy: uuid('disabled_by').references(() => profiles.id, { onDelete: 'set null' }),
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('study_rooms_visibility_status_idx').on(table.visibility, table.status, table.lastActivityAt),
    index('study_rooms_creator_idx').on(table.creatorId),
  ]
);

// 113. Study Room Members (Roles, estados, expulsiones/bloqueos y permiso de pizarra)
export const studyRoomMembers = pgTable(
  'study_room_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => studyRooms.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('MEMBER'), // OWNER | MODERATOR | MEMBER
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | LEFT | KICKED | BANNED
    canEditWhiteboard: boolean('can_edit_whiteboard').notNull().default(true),
    voiceMutedByMod: boolean('voice_muted_by_mod').notNull().default(false),
    bannedReason: text('banned_reason').notNull().default(''),
    kickedBy: uuid('kicked_by').references(() => profiles.id, { onDelete: 'set null' }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('study_room_members_unique_idx').on(table.roomId, table.userId),
    index('study_room_members_user_status_idx').on(table.userId, table.status),
    index('study_room_members_room_status_idx').on(table.roomId, table.status),
  ]
);

// 114. Study Room Invitations (Códigos, enlaces e invitaciones directas a amigos)
export const studyRoomInvitations = pgTable(
  'study_room_invitations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => studyRooms.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    invitedUserId: uuid('invited_user_id').references(() => profiles.id, { onDelete: 'cascade' }),
    inviteCode: text('invite_code').notNull().unique(),
    token: text('token').notNull().unique(),
    maxUses: integer('max_uses'),
    useCount: integer('use_count').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    isRevoked: boolean('is_revoked').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('study_room_invitations_room_idx').on(table.roomId, table.isRevoked),
    index('study_room_invitations_invited_idx').on(table.invitedUserId, table.isRevoked),
  ]
);

// 115. Study Room Materials (Materiales compartidos explícitamente en la sala)
export const studyRoomMaterials = pgTable(
  'study_room_materials',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => studyRooms.id, { onDelete: 'cascade' }),
    uploadedBy: uuid('uploaded_by')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    sourceType: text('source_type').notNull().default('UPLOAD'), // UPLOAD | NOTE_SHARE | WHITEBOARD_EXPORT
    linkedNoteId: uuid('linked_note_id').references(() => notes.id, { onDelete: 'set null' }),
    uploadedFileId: uuid('uploaded_file_id').references(() => uploadedFiles.id, {
      onDelete: 'set null',
    }),
    storagePath: text('storage_path'),
    title: text('title').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    allowDownload: boolean('allow_download').notNull().default(true),
    extractedText: text('extracted_text').notNull().default(''),
    processingStatus: text('processing_status').notNull().default('READY'), // READY | ERROR
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('study_room_materials_room_created_idx').on(table.roomId, table.createdAt)]
);

// 116. Study Room Messages (Chat grupal separado del chat de MyStudent AI)
export const studyRoomMessages = pgTable(
  'study_room_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => studyRooms.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id').references(() => profiles.id, { onDelete: 'set null' }),
    senderType: text('sender_type').notNull().default('USER'), // USER | SYSTEM
    messageType: text('message_type').notNull().default('CHAT'), // CHAT | SYSTEM | FILE | LINK
    content: text('content').notNull(),
    replyToId: uuid('reply_to_id'),
    reactionsJson: jsonb('reactions_json')
      .$type<Record<string, string[]>>()
      .notNull()
      .default({}),
    isPinned: boolean('is_pinned').notNull().default(false),
    materialId: uuid('material_id').references(() => studyRoomMaterials.id, { onDelete: 'set null' }),
    attachmentUrl: text('attachment_url'),
    attachmentName: text('attachment_name'),
    isDeleted: boolean('is_deleted').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('study_room_messages_room_created_idx').on(table.roomId, table.createdAt),
    index('study_room_messages_room_pinned_idx').on(table.roomId, table.isPinned),
  ]
);

// 117. Study Room Whiteboard States (Estado actual con control de versión optimista)
export const studyRoomWhiteboardStates = pgTable('study_room_whiteboard_states', {
  roomId: uuid('room_id')
    .primaryKey()
    .references(() => studyRooms.id, { onDelete: 'cascade' }),
  version: integer('version').notNull().default(1),
  elementsJson: jsonb('elements_json')
    .$type<Array<Record<string, unknown>>>()
    .notNull()
    .default([]),
  aiBlocksJson: jsonb('ai_blocks_json')
    .$type<Record<string, unknown> | null>()
    .default(null),
  viewportJson: jsonb('viewport_json')
    .$type<{ x: number; y: number; zoom: number }>()
    .notNull()
    .default({ x: 0, y: 0, zoom: 1 }),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 118. Study Room Whiteboard Snapshots (Historial y restauración de versiones)
export const studyRoomWhiteboardSnapshots = pgTable(
  'study_room_whiteboard_snapshots',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => studyRooms.id, { onDelete: 'cascade' }),
    version: integer('version').notNull().default(1),
    label: text('label').notNull().default('Versión guardada'),
    elementsJson: jsonb('elements_json')
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default([]),
    aiBlocksJson: jsonb('ai_blocks_json')
      .$type<Record<string, unknown> | null>()
      .default(null),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('study_room_wb_snapshots_room_created_idx').on(table.roomId, table.createdAt),
  ]
);

// 119. Study Room Challenges (Retos colaborativos, individuales y por equipos)
export const studyRoomChallenges = pgTable(
  'study_room_challenges',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => studyRooms.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    mode: text('mode').notNull().default('COLLABORATIVE'), // COLLABORATIVE | INDIVIDUAL | TEAM
    createdByAi: boolean('created_by_ai').notNull().default(false),
    title: text('title').notNull(),
    prompt: text('prompt').notNull().default(''),
    subjectTopic: text('subject_topic').notNull().default(''),
    questionsJson: jsonb('questions_json')
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default([]),
    teamAssignmentsJson: jsonb('team_assignments_json')
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | COMPLETED | ARCHIVED
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('study_room_challenges_room_status_idx').on(table.roomId, table.status, table.createdAt)]
);

// 120. Study Room Challenge Attempts
export const studyRoomChallengeAttempts = pgTable(
  'study_room_challenge_attempts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    challengeId: uuid('challenge_id')
      .notNull()
      .references(() => studyRoomChallenges.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id')
      .notNull()
      .references(() => studyRooms.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    teamName: text('team_name'),
    answersJson: jsonb('answers_json').$type<Record<string, string>>().notNull().default({}),
    scorePercent: integer('score_percent'),
    aiFeedbackJson: jsonb('ai_feedback_json')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    aiSummary: text('ai_summary').notNull().default(''),
    xpAwarded: boolean('xp_awarded').notNull().default(false),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('study_room_challenge_attempts_unique_idx').on(table.challengeId, table.userId),
    index('study_room_challenge_attempts_room_idx').on(table.roomId, table.submittedAt),
  ]
);

// 121. Study Room Tasks (Objetivos y tareas compartidas de la sala)
export const studyRoomTasks = pgTable(
  'study_room_tasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => studyRooms.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    assignedTo: uuid('assigned_to').references(() => profiles.id, { onDelete: 'set null' }),
    linkedMaterialId: uuid('linked_material_id').references(() => studyRoomMaterials.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    priority: text('priority').notNull().default('MEDIUM'), // LOW | MEDIUM | HIGH
    status: text('status').notNull().default('PENDING'), // PENDING | IN_PROGRESS | COMPLETED
    dueAt: timestamp('due_at', { withTimezone: true }),
    createdByAi: boolean('created_by_ai').notNull().default(false),
    completedBy: uuid('completed_by').references(() => profiles.id, { onDelete: 'set null' }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('study_room_tasks_room_status_idx').on(table.roomId, table.status, table.createdAt)]
);

// 122. Study Room Sessions (Temporizador Pomodoro sincronizado con servidor)
export const studyRoomSessions = pgTable(
  'study_room_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => studyRooms.id, { onDelete: 'cascade' }),
    phase: text('phase').notNull().default('FOCUS'), // FOCUS | BREAK
    focusMinutes: integer('focus_minutes').notNull().default(25),
    breakMinutes: integer('break_minutes').notNull().default(5),
    durationSeconds: integer('duration_seconds').notNull().default(1500),
    status: text('status').notNull().default('IDLE'), // IDLE | RUNNING | PAUSED | COMPLETED
    startedBy: uuid('started_by').references(() => profiles.id, { onDelete: 'set null' }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    lastResumedAt: timestamp('last_resumed_at', { withTimezone: true }),
    pausedAt: timestamp('paused_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    accumulatedSeconds: integer('accumulated_seconds').notNull().default(0),
    completedSummaryJson: jsonb('completed_summary_json')
      .$type<{
        loggedUserIds?: string[];
        totalFocusSeconds?: number;
        completedCycles?: number;
      }>()
      .notNull()
      .default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('study_room_sessions_room_idx').on(table.roomId, table.updatedAt),
  ]
);

// 123. Study Room Events (Auditoría ligera y seguridad interna de sala)
export const studyRoomEvents = pgTable(
  'study_room_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => studyRooms.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    targetUserId: uuid('target_user_id').references(() => profiles.id, { onDelete: 'set null' }),
    eventType: text('event_type').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('study_room_events_room_created_idx').on(table.roomId, table.createdAt)]
);

// 124. Audio Tracks (Catálogo global persistente de música de estudio)
export const audioTracks = pgTable(
  'audio_tracks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    artist: text('artist').notNull().default('MyStudent Sound Lab'),
    category: text('category').notNull().default('Lo-fi'), // Lo-fi | Piano | Ambient | Lluvia | Naturaleza | Concentración | Energía
    sourceUrl: text('source_url').notNull(),
    coverUrl: text('cover_url'),
    licenseType: text('license_type').notNull().default('ORIGINAL_PLATFORM'), // ORIGINAL_PLATFORM | CC0 | LICENSED
    licenseNote: text('license_note').notNull().default('Composición original libre de derechos de MyStudent'),
    durationSeconds: integer('duration_seconds').notNull().default(16),
    bpm: integer('bpm'),
    energyLevel: integer('energy_level').notNull().default(2), // 1..5
    recommendedMode: text('recommended_mode').notNull().default('study'), // study | focus | rest
    isActive: boolean('is_active').notNull().default(true),
    isFeatured: boolean('is_featured').notNull().default(false),
    displayOrder: integer('display_order').notNull().default(0),
    playCount: integer('play_count').notNull().default(0),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('audio_tracks_category_active_idx').on(table.category, table.isActive, table.displayOrder),
  ]
);

// 125. Audio Playlists (Listas curadas oficiales de MyStudent)
export const audioPlaylists = pgTable('audio_playlists', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('Concentración'),
  accentColor: text('accent_color').notNull().default('#2563EB'),
  isOfficial: boolean('is_official').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  displayOrder: integer('display_order').notNull().default(0),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 126. Audio Playlist Tracks (Relación ordenada)
export const audioPlaylistTracks = pgTable(
  'audio_playlist_tracks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    playlistId: uuid('playlist_id')
      .notNull()
      .references(() => audioPlaylists.id, { onDelete: 'cascade' }),
    trackId: uuid('track_id')
      .notNull()
      .references(() => audioTracks.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    addedAt: timestamp('added_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('audio_playlist_tracks_unique_idx').on(table.playlistId, table.trackId),
    index('audio_playlist_tracks_order_idx').on(table.playlistId, table.position),
  ]
);

export interface SavedAudioPresetItem {
  id: string;
  name: string;
  icon: string;
  trackSlug: string | null;
  playlistSlug: string | null;
  musicVolume: number;
  masterAmbientVolume: number;
  eqPreset: 'balanced' | 'warm' | 'clarity' | 'deep';
  ambientMix: Record<string, number>;
  createdAt: string;
}

// 127. User Audio & Sound Preferences
export const userAudioPreferences = pgTable('user_audio_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  musicVolume: integer('music_volume').notNull().default(45), // 0..100
  masterAmbientVolume: integer('master_ambient_volume').notNull().default(80), // 0..100
  eqPreset: text('eq_preset').notNull().default('balanced'), // balanced | warm | clarity | deep
  sfxEnabled: boolean('sfx_enabled').notNull().default(true),
  sfxVolume: integer('sfx_volume').notNull().default(40), // 0..100
  autoSyncPomodoro: boolean('auto_sync_pomodoro').notNull().default(false),
  voiceCoexistenceMode: text('voice_coexistence_mode').notNull().default('DUCK'), // DUCK | PAUSE | INDEPENDENT
  shuffleEnabled: boolean('shuffle_enabled').notNull().default(false),
  repeatMode: text('repeat_mode').notNull().default('ALL'), // OFF | ONE | ALL
  lastTrackSlug: text('last_track_slug'),
  lastPlaylistSlug: text('last_playlist_slug'),
  ambientMixJson: jsonb('ambient_mix_json')
    .$type<Record<string, number>>()
    .notNull()
    .default({}),
  savedPresetsJson: jsonb('saved_presets_json')
    .$type<SavedAudioPresetItem[]>()
    .notNull()
    .default([]),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 128. MyStudent Party Rooms
export const partyRooms = pgTable(
  'party_rooms',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull().default('Sala MyStudent Party'),
    visibility: text('visibility').notNull().default('PRIVATE'), // PUBLIC | PRIVATE
    status: text('status').notNull().default('LOBBY'), // LOBBY | IN_GAME | ROUND_RESULTS | FINISHED | CLOSED
    hostId: uuid('host_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    maxPlayers: integer('max_players').notNull().default(8),
    minPlayers: integer('min_players').notNull().default(2),
    allowSpectators: boolean('allow_spectators').notNull().default(true),
    autoStart: boolean('auto_start').notNull().default(false),
    voteNextGame: boolean('vote_next_game').notNull().default(true),
    voiceEnabled: boolean('voice_enabled').notNull().default(false),
    selectedGames: jsonb('selected_games')
      .$type<string[]>()
      .notNull()
      .default(['IMPOSTOR', 'DRAW_GUESS', 'GUESS_PLAYER', 'GUESS_COUNTRY', 'MOST_LIKELY', 'TRUTH_OR_LIE']),
    currentGame: text('current_game'),
    roundDurationSec: integer('round_duration_sec').notNull().default(75),
    targetScore: integer('target_score').notNull().default(0),
    totalRounds: integer('total_rounds').notNull().default(3),
    currentRound: integer('current_round').notNull().default(0),
    phase: text('phase').notNull().default('LOBBY'),
    phaseEndsAt: timestamp('phase_ends_at', { withTimezone: true }),
    settingsJson: jsonb('settings_json').$type<Record<string, unknown>>().notNull().default({}),
    matchSummaryJson: jsonb('match_summary_json').$type<Record<string, unknown> | null>(),
    rewardsGranted: boolean('rewards_granted').notNull().default(false),
    stateVersion: bigint('state_version', { mode: 'number' }).notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('party_rooms_visibility_status_idx').on(table.visibility, table.status, table.updatedAt),
    index('party_rooms_host_idx').on(table.hostId),
  ]
);

// 129. MyStudent Party Room Players
export const partyRoomPlayers = pgTable(
  'party_room_players',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => partyRooms.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('PLAYER'), // HOST | PLAYER | SPECTATOR
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | LEFT | KICKED | DISCONNECTED
    isReady: boolean('is_ready').notNull().default(false),
    isConnected: boolean('is_connected').notNull().default(true),
    score: integer('score').notNull().default(0),
    roundWins: integer('round_wins').notNull().default(0),
    mvpScore: integer('mvp_score').notNull().default(0),
    statsJson: jsonb('stats_json').$type<Record<string, number>>().notNull().default({}),
    mutedByMod: boolean('muted_by_mod').notNull().default(false),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('party_room_players_room_user_uidx').on(table.roomId, table.userId),
    index('party_room_players_user_idx').on(table.userId, table.status),
  ]
);

// 130. MyStudent Party Rounds
export const partyRounds = pgTable(
  'party_rounds',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => partyRooms.id, { onDelete: 'cascade' }),
    roundNumber: integer('round_number').notNull(),
    gameType: text('game_type').notNull(),
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | REVEALED | FINISHED
    publicStateJson: jsonb('public_state_json').$type<Record<string, unknown>>().notNull().default({}),
    summaryJson: jsonb('summary_json').$type<Record<string, unknown> | null>(),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    revealedAt: timestamp('revealed_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('party_rounds_room_round_uidx').on(table.roomId, table.roundNumber),
    index('party_rounds_room_status_idx').on(table.roomId, table.status),
  ]
);

// 131. MyStudent Party Round Secrets (Strict Server-Only)
export const partyRoundSecrets = pgTable('party_round_secrets', {
  roundId: uuid('round_id')
    .primaryKey()
    .references(() => partyRounds.id, { onDelete: 'cascade' }),
  roomId: uuid('room_id')
    .notNull()
    .references(() => partyRooms.id, { onDelete: 'cascade' }),
  secretPayloadJson: jsonb('secret_payload_json').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 132. MyStudent Party Round Submissions
export const partyRoundSubmissions = pgTable(
  'party_round_submissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roundId: uuid('round_id')
      .notNull()
      .references(() => partyRounds.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id')
      .notNull()
      .references(() => partyRooms.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    submissionType: text('submission_type').notNull(),
    turnKey: text('turn_key').notNull().default('default'),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull().default({}),
    isCorrect: boolean('is_correct').notNull().default(false),
    pointsAwarded: integer('points_awarded').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('party_round_submissions_unique_turn_uidx').on(
      table.roundId,
      table.userId,
      table.submissionType,
      table.turnKey
    ),
    index('party_round_submissions_round_idx').on(table.roundId, table.submissionType),
  ]
);

// 133. MyStudent Party Chat Messages
export const partyChatMessages = pgTable(
  'party_chat_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => partyRooms.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id').references(() => profiles.id, { onDelete: 'set null' }),
    messageType: text('message_type').notNull().default('CHAT'), // CHAT | SYSTEM | GUESS_CORRECT
    content: text('content').notNull(),
    isDeleted: boolean('is_deleted').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('party_chat_messages_room_created_idx').on(table.roomId, table.createdAt)]
);

// 134. MyStudent Party Reports
export const partyReports = pgTable(
  'party_reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id').references(() => partyRooms.id, { onDelete: 'set null' }),
    reporterId: uuid('reporter_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    targetUserId: uuid('target_user_id').references(() => profiles.id, { onDelete: 'set null' }),
    targetType: text('target_type').notNull(), // USER | PROMPT | MESSAGE
    promptRef: text('prompt_ref'),
    reason: text('reason').notNull(),
    details: text('details').notNull().default(''),
    status: text('status').notNull().default('OPEN'),
    resolutionNote: text('resolution_note'),
    resolvedBy: uuid('resolved_by').references(() => profiles.id, { onDelete: 'set null' }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('party_reports_status_idx').on(table.status, table.createdAt)]
);

// 135. MyStudent Party Player Profiles (2D Cartoon Avatars & Aggregate Stats)
export const partyPlayerProfiles = pgTable('party_player_profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  avatarConfigJson: jsonb('avatar_config_json')
    .$type<{
      skinTone: string;
      hairStyle: string;
      hairColor: string;
      outfit: string;
      outfitColor: string;
      accessory: string;
      expression: string;
      bgStyle: string;
    }>()
    .notNull()
    .default({
      skinTone: '#F5C6A5',
      hairStyle: 'short_wave',
      hairColor: '#1E293B',
      outfit: 'hoodie',
      outfitColor: '#2563EB',
      accessory: 'none',
      expression: 'smile',
      bgStyle: 'ice',
    }),
  unlockedCosmeticsJson: jsonb('unlocked_cosmetics_json').$type<string[]>().notNull().default([]),
  totalMatches: integer('total_matches').notNull().default(0),
  totalWins: integer('total_wins').notNull().default(0),
  totalMvp: integer('total_mvp').notNull().default(0),
  totalPoints: integer('total_points').notNull().default(0),
  gameStatsJson: jsonb('game_stats_json').$type<Record<string, Record<string, number>>>().notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 136. MyStudent Party Cosmetics Catalog
export const partyCosmeticsCatalog = pgTable('party_cosmetics_catalog', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  category: text('category').notNull(), // HAIR | OUTFIT | ACCESSORY | EXPRESSION | BG
  itemKey: text('item_key').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  priceCoins: integer('price_coins').notNull().default(0),
  unlockCondition: text('unlock_condition'),
  previewData: jsonb('preview_data').$type<Record<string, unknown>>().notNull().default({}),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// 137. MyStudent Party Global Config (Singleton 'default')
export const partyGlobalConfig = pgTable('party_global_config', {
  id: text('id').primaryKey().default('default'),
  maintenanceMode: boolean('maintenance_mode').notNull().default(false),
  maintenanceMessage: text('maintenance_message')
    .notNull()
    .default('MyStudent Party está en mantenimiento temporal. Volveremos en unos minutos.'),
  publicRoomsEnabled: boolean('public_rooms_enabled').notNull().default(true),
  privateRoomsEnabled: boolean('private_rooms_enabled').notNull().default(true),
  matchmakingEnabled: boolean('matchmaking_enabled').notNull().default(true),
  matchmakingCooldownSec: integer('matchmaking_cooldown_sec').notNull().default(3),
  maxPlayersPerRoom: integer('max_players_per_room').notNull().default(8),
  defaultRoundDurationSec: integer('default_round_duration_sec').notNull().default(75),
  maxRoundDurationSec: integer('max_round_duration_sec').notNull().default(180),
  maxTotalRounds: integer('max_total_rounds').notNull().default(12),
  chatEnabled: boolean('chat_enabled').notNull().default(true),
  voiceEnabled: boolean('voice_enabled').notNull().default(true),
  strictSafetyFilter: boolean('strict_safety_filter').notNull().default(true),
  quickSwitchEnabled: boolean('quick_switch_enabled').notNull().default(true),
  experimentalFeaturesJson: jsonb('experimental_features_json')
    .$type<Record<string, boolean>>()
    .notNull()
    .default({ allowQuickSwitchAutoMute: true, showSeasonalBadges: true }),
  economyConfigJson: jsonb('economy_config_json')
    .$type<{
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
    }>()
    .notNull()
    .default({
      baseXp: 25,
      winnerXpBonus: 35,
      mvpXpBonus: 15,
      baseCoins: 6,
      rank1Coins: 14,
      rank2Coins: 9,
      rank3Coins: 6,
      otherCoins: 3,
      mvpCoinsBonus: 4,
      globalXpMultiplier: 100,
      globalCoinsMultiplier: 100,
    }),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 138. MyStudent Party Per-Game Configs
export const partyGameConfigs = pgTable('party_game_configs', {
  gameType: text('game_type').primaryKey(),
  isEnabled: boolean('is_enabled').notNull().default(true),
  matchmakingEnabled: boolean('matchmaking_enabled').notNull().default(true),
  publicEnabled: boolean('public_enabled').notNull().default(true),
  privateEnabled: boolean('private_enabled').notNull().default(true),
  minPlayers: integer('min_players').notNull().default(2),
  minDurationSec: integer('min_duration_sec').notNull().default(30),
  maxDurationSec: integer('max_duration_sec').notNull().default(180),
  defaultDurationSec: integer('default_duration_sec').notNull().default(75),
  xpMultiplier: integer('xp_multiplier').notNull().default(100),
  coinsMultiplier: integer('coins_multiplier').notNull().default(100),
  extraConfigJson: jsonb('extra_config_json').$type<Record<string, unknown>>().notNull().default({}),
  updatedBy: uuid('updated_by').references(() => profiles.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 139. MyStudent Party Player Sanctions
export const partyPlayerSanctions = pgTable(
  'party_player_sanctions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    sanctionType: text('sanction_type').notNull(), // WARNING | CHAT_MUTE | VOICE_MUTE | PARTY_SUSPENSION
    reason: text('reason').notNull(),
    details: text('details').notNull().default(''),
    issuedBy: uuid('issued_by').references(() => profiles.id, { onDelete: 'set null' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    isActive: boolean('is_active').notNull().default(true),
    revokedBy: uuid('revoked_by').references(() => profiles.id, { onDelete: 'set null' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokeReason: text('revoke_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('party_player_sanctions_user_active_idx').on(table.userId, table.isActive, table.createdAt),
    index('party_player_sanctions_type_idx').on(table.sanctionType, table.isActive),
  ]
);

// 140. MyStudent Party Rewards Rules (Logros, misiones y bonificaciones Party)
export const partyRewardsRules = pgTable('party_rewards_rules', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  ruleType: text('rule_type').notNull().default('ACHIEVEMENT'), // ACHIEVEMENT | MISSION | SEASON_BONUS
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  xpReward: integer('xp_reward').notNull().default(30),
  coinsReward: integer('coins_reward').notNull().default(10),
  targetMetric: text('target_metric').notNull().default('MATCHES'), // MATCHES | WINS | MVPS | POINTS
  targetValue: integer('target_value').notNull().default(1),
  isActive: boolean('is_active').notNull().default(true),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 141. MyStudent Party System Events (Auditoría inmutable de Party y registro de incidencias/errores)
export const partySystemEvents = pgTable(
  'party_system_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    category: text('category').notNull(), // ADMIN_ACTION | CONFIG_CHANGE | MODERATION | ECONOMY | GAME_ERROR | CONNECTION_ERROR | MATCHMAKING_ERROR | SYNC_ERROR | MATCH_EVENT
    severity: text('severity').notNull().default('INFO'), // INFO | WARN | ERROR
    gameType: text('game_type'),
    roomId: uuid('room_id').references(() => partyRooms.id, { onDelete: 'set null' }),
    actorId: uuid('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    targetUserId: uuid('target_user_id').references(() => profiles.id, { onDelete: 'set null' }),
    message: text('message').notNull(),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('party_system_events_created_idx').on(table.createdAt),
    index('party_system_events_cat_sev_idx').on(table.category, table.severity, table.createdAt),
    index('party_system_events_game_idx').on(table.gameType, table.createdAt),
  ]
);

// 142. User Activity History Logs (Dónde ha estado y qué ha hecho cada usuario, máx. 30 días)
export const userActivityLogs = pgTable(
  'user_activity_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull().default('NAVIGATION'),
    route: text('route').notNull().default('dashboard'),
    subTab: text('sub_tab').notNull().default(''),
    activity: text('activity').notNull().default(''),
    roomContext: text('room_context').notNull().default(''),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('user_activity_logs_user_created_idx').on(table.userId, table.createdAt),
    index('user_activity_logs_created_idx').on(table.createdAt),
  ]
);

// ==================== MYSTUDENT AI CONNECT (143-151) ====================

// 143. User External OAuth Connections (tokens encrypted at rest via tokenCrypto)
export const userConnections = pgTable(
  'user_connections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(), // youtube | canva | spotify | google_drive | google_docs | google_classroom
    status: text('status').notNull().default('NOT_CONNECTED'), // CONNECTED | NOT_CONNECTED | EXPIRED | ERROR | REVOKED
    externalAccountId: text('external_account_id').notNull().default(''),
    externalAccountName: text('external_account_name').notNull().default(''),
    scopesJson: jsonb('scopes_json').$type<string[]>().notNull().default([]),
    accessTokenEnc: text('access_token_enc').notNull().default(''),
    refreshTokenEnc: text('refresh_token_enc').notNull().default(''),
    tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    lastError: text('last_error').notNull().default(''),
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_connections_user_provider_idx').on(table.userId, table.provider),
    index('user_connections_status_idx').on(table.provider, table.status),
  ]
);

// 144. Imported Media (YouTube, uploaded videos, Canva designs, web links, Google Drive/Docs/Classroom)
export const importedMedia = pgTable(
  'imported_media',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    sourceType: text('source_type').notNull(), // upload_video | youtube | canva | web | google_drive | google_docs | google_classroom
    externalId: text('external_id'),
    sourceUrl: text('source_url').notNull().default(''),
    title: text('title').notNull().default(''),
    thumbnailUrl: text('thumbnail_url').notNull().default(''),
    mimeType: text('mime_type').notNull().default(''),
    durationSeconds: integer('duration_seconds'),
    rawMetadataJson: jsonb('raw_metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    extractedText: text('extracted_text').notNull().default(''),
    transcriptSource: text('transcript_source').notNull().default('none'), // official | user | gemini | document | none
    linkedDocumentId: uuid('linked_document_id').references(() => aiDocuments.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('READY'), // PROCESSING | READY | METADATA_ONLY | FAILED
    errorMessage: text('error_message').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('imported_media_user_created_idx').on(table.userId, table.createdAt)]
);

// 145. Media Analysis Jobs (async video & external media processing state)
export const mediaAnalysisJobs = pgTable(
  'media_analysis_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    importedMediaId: uuid('imported_media_id')
      .notNull()
      .references(() => importedMedia.id, { onDelete: 'cascade' }),
    operationType: text('operation_type').notNull().default('transcribe_and_analyze'),
    status: text('status').notNull().default('QUEUED'), // QUEUED | PROCESSING | COMPLETED | FAILED
    progressPct: integer('progress_pct').notNull().default(0),
    errorMessage: text('error_message').notNull().default(''),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('media_analysis_jobs_user_status_idx').on(table.userId, table.status, table.createdAt)]
);

// 146. Media Analysis Results (educational transformations + saved destination links)
export const mediaAnalysisResults = pgTable(
  'media_analysis_results',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    importedMediaId: uuid('imported_media_id')
      .notNull()
      .references(() => importedMedia.id, { onDelete: 'cascade' }),
    jobId: uuid('job_id').references(() => mediaAnalysisJobs.id, { onDelete: 'set null' }),
    transformationType: text('transformation_type').notNull().default('summary'),
    title: text('title').notNull().default(''),
    markdownContent: text('markdown_content').notNull().default(''),
    structuredJson: jsonb('structured_json').$type<Record<string, unknown>>().notNull().default({}),
    savedNoteId: uuid('saved_note_id').references(() => notes.id, { onDelete: 'set null' }),
    savedMaterialId: uuid('saved_material_id').references(() => aiGeneratedMaterials.id, {
      onDelete: 'set null',
    }),
    savedAssessmentId: uuid('saved_assessment_id').references(() => aiAssessments.id, {
      onDelete: 'set null',
    }),
    savedPlanId: uuid('saved_plan_id').references(() => aiStudyPlans.id, { onDelete: 'set null' }),
    modelUsed: text('model_used').notNull().default(''),
    creditsCharged: integer('credits_charged').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('media_analysis_results_user_media_idx').on(
      table.userId,
      table.importedMediaId,
      table.createdAt
    ),
  ]
);

// 147. Imported Playlists (Spotify metadata catalog)
export const importedPlaylists = pgTable(
  'imported_playlists',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull().default('spotify'),
    externalPlaylistId: text('external_playlist_id').notNull(),
    name: text('name').notNull().default(''),
    description: text('description').notNull().default(''),
    coverUrl: text('cover_url').notNull().default(''),
    externalUrl: text('external_url').notNull().default(''),
    ownerName: text('owner_name').notNull().default(''),
    isCollaborative: boolean('is_collaborative').notNull().default(false),
    isPublic: boolean('is_public').notNull().default(true),
    trackCount: integer('track_count').notNull().default(0),
    category: text('category').notNull().default('estudio'),
    snapshotId: text('snapshot_id').notNull().default(''),
    rawMetadataJson: jsonb('raw_metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('imported_playlists_user_provider_ext_idx').on(
      table.userId,
      table.provider,
      table.externalPlaylistId
    ),
    index('imported_playlists_user_synced_idx').on(table.userId, table.lastSyncedAt),
  ]
);

// 148. Imported Playlist Tracks
export const importedPlaylistTracks = pgTable(
  'imported_playlist_tracks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    playlistId: uuid('playlist_id')
      .notNull()
      .references(() => importedPlaylists.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    externalTrackId: text('external_track_id').notNull().default(''),
    title: text('title').notNull().default(''),
    artistsText: text('artists_text').notNull().default(''),
    albumName: text('album_name').notNull().default(''),
    albumCoverUrl: text('album_cover_url').notNull().default(''),
    durationMs: integer('duration_ms').notNull().default(0),
    externalUrl: text('external_url').notNull().default(''),
    trackNumber: integer('track_number').notNull().default(0),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('imported_playlist_tracks_playlist_pos_idx').on(
      table.playlistId,
      table.position,
      table.externalTrackId
    ),
    index('imported_playlist_tracks_user_playlist_idx').on(
      table.userId,
      table.playlistId,
      table.position
    ),
  ]
);

// 149. External Course Mappings (Google Classroom -> MyStudent Subjects)
export const externalCourseMappings = pgTable(
  'external_course_mappings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull().default('google_classroom'),
    externalCourseId: text('external_course_id').notNull(),
    externalCourseName: text('external_course_name').notNull().default(''),
    section: text('section').notNull().default(''),
    room: text('room').notNull().default(''),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    syncEnabled: boolean('sync_enabled').notNull().default(true),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('external_course_mappings_user_provider_course_idx').on(
      table.userId,
      table.provider,
      table.externalCourseId
    ),
  ]
);

// 150. External Coursework Mappings (prevents duplicate imports into tasks/notes/docs)
export const externalCourseworkMappings = pgTable(
  'external_coursework_mappings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    courseMappingId: uuid('course_mapping_id')
      .notNull()
      .references(() => externalCourseMappings.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull().default('google_classroom'),
    itemType: text('item_type').notNull().default('coursework'),
    externalItemId: text('external_item_id').notNull(),
    title: text('title').notNull().default(''),
    dueAt: timestamp('due_at', { withTimezone: true }),
    state: text('state').notNull().default(''),
    alternateLink: text('alternate_link').notNull().default(''),
    linkedTaskId: uuid('linked_task_id').references(() => tasks.id, { onDelete: 'set null' }),
    linkedNoteId: uuid('linked_note_id').references(() => notes.id, { onDelete: 'set null' }),
    linkedReminderId: uuid('linked_reminder_id').references(() => reminders.id, {
      onDelete: 'set null',
    }),
    linkedDocumentId: uuid('linked_document_id').references(() => aiDocuments.id, {
      onDelete: 'set null',
    }),
    rawMetadataJson: jsonb('raw_metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    syncedAt: timestamp('synced_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('external_coursework_user_item_idx').on(
      table.userId,
      table.provider,
      table.itemType,
      table.externalItemId
    ),
  ]
);

// 151. Integration Sync Logs (sanitized events without secrets/PII)
export const integrationSyncLogs = pgTable(
  'integration_sync_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    provider: text('provider').notNull(),
    action: text('action').notNull(),
    status: text('status').notNull().default('SUCCESS'),
    details: text('details').notNull().default(''),
    durationMs: integer('duration_ms').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('integration_sync_logs_provider_created_idx').on(
      table.provider,
      table.status,
      table.createdAt
    ),
    index('integration_sync_logs_user_created_idx').on(table.userId, table.createdAt),
  ]
);

// ==================== MYSTUDENT CREATOR PROGRAM ====================

export interface CreatorSocialLinkItem {
  platform: string;
  url: string;
  handle?: string;
}

// 152. Creator Invitations
export const creatorInvitations = pgTable(
  'creator_invitations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull(),
    token: text('token').notNull().unique(),
    inviteTargetType: text('invite_target_type').notNull().default('EXISTING_USER'),
    invitedUserId: uuid('invited_user_id').references(() => profiles.id, { onDelete: 'set null' }),
    invitedEmail: text('invited_email').notNull().default(''),
    invitedName: text('invited_name').notNull().default(''),
    initialRank: text('initial_rank').notNull().default('CREATOR'),
    status: text('status').notNull().default('PENDING'), // PENDING | ACCEPTED | REVOKED | EXPIRED
    note: text('note').notNull().default(''),
    internalNotes: text('internal_notes').notNull().default(''),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    acceptedByUserId: uuid('accepted_by_user_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('creator_invitations_status_idx').on(table.status, table.createdAt)]
);

// 153. Creator Applications
export const creatorApplications = pgTable(
  'creator_applications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    invitationId: uuid('invitation_id').references(() => creatorInvitations.id, {
      onDelete: 'set null',
    }),
    creatorName: text('creator_name').notNull(),
    applicantUsername: text('applicant_username').notNull().default(''),
    contactEmail: text('contact_email').notNull().default(''),
    socialLinksJson: jsonb('social_links_json')
      .$type<CreatorSocialLinkItem[]>()
      .notNull()
      .default([]),
    contentTopic: text('content_topic').notNull().default(''),
    bio: text('bio').notNull().default(''),
    approxAudience: text('approx_audience').notNull().default(''),
    collaborationProposal: text('collaboration_proposal').notNull().default(''),
    termsAccepted: boolean('terms_accepted').notNull().default(false),
    termsVersion: text('terms_version').notNull().default('v1.0'),
    status: text('status').notNull().default('PENDING'), // PENDING | IN_REVIEW | APPROVED | REJECTED | WITHDRAWN | SUSPENDED
    reviewedBy: uuid('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    internalNotes: text('internal_notes').notNull().default(''),
    publicFeedback: text('public_feedback').notNull().default(''),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('creator_applications_user_idx').on(table.userId, table.createdAt),
    index('creator_applications_status_idx').on(table.status, table.submittedAt),
  ]
);

// 154. Creator Memberships
export const creatorMemberships = pgTable(
  'creator_memberships',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    rank: text('rank').notNull().default('CREATOR'), // CREATOR | CREATOR_PLUS | CREATOR_PARTNER
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | SUSPENDED | ENDED
    promoCode: text('promo_code').notNull(),
    shareToken: text('share_token').notNull().unique(),
    termsAcceptedAt: timestamp('terms_accepted_at', { withTimezone: true }).defaultNow().notNull(),
    termsVersion: text('terms_version').notNull().default('v1.0'),
    acceptedTermsSummary: text('accepted_terms_summary').notNull().default(''),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
    suspendedAt: timestamp('suspended_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    suspensionReason: text('suspension_reason').notNull().default(''),
    internalNotes: text('internal_notes').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('creator_memberships_status_rank_idx').on(table.status, table.rank, table.joinedAt),
  ]
);

// 155. Creator Rank & Status History
export const creatorRankHistory = pgTable(
  'creator_rank_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creatorUserId: uuid('creator_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    previousRank: text('previous_rank'),
    newRank: text('new_rank').notNull(),
    previousStatus: text('previous_status'),
    newStatus: text('new_status').notNull(),
    changedBy: uuid('changed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reason: text('reason').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('creator_rank_history_creator_idx').on(table.creatorUserId, table.createdAt),
  ]
);

// 156. Creator Promo Visits (Salted daily fingerprint, zero PII)
export const creatorPromoVisits = pgTable(
  'creator_promo_visits',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creatorUserId: uuid('creator_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    promoCode: text('promo_code').notNull(),
    visitorFingerprintHash: text('visitor_fingerprint_hash').notNull(),
    visitDate: text('visit_date').notNull(),
    hitCount: integer('hit_count').notNull().default(1),
    sourcePath: text('source_path').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('creator_promo_visits_daily_unique_idx').on(
      table.creatorUserId,
      table.visitorFingerprintHash,
      table.visitDate
    ),
    index('creator_promo_visits_creator_date_idx').on(table.creatorUserId, table.visitDate),
  ]
);

// 157. Attributed Creator Signups
export const creatorReferrals = pgTable(
  'creator_referrals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creatorUserId: uuid('creator_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    referredUserId: uuid('referred_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    promoCode: text('promo_code').notNull(),
    onboardingCompletedAt: timestamp('onboarding_completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('creator_referrals_referred_unique_idx').on(table.referredUserId),
    index('creator_referrals_creator_created_idx').on(table.creatorUserId, table.createdAt),
  ]
);

// 158. Creator Events
export const creatorEvents = pgTable(
  'creator_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creatorUserId: uuid('creator_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    linkedCommunityEventId: uuid('linked_community_event_id').references(() => communityEvents.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    eventType: text('event_type').notNull().default('STUDY_LIVE'),
    category: text('category').notNull().default('Comunidad'),
    location: text('location').notNull().default('Online en MyStudent'),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    maxParticipants: integer('max_participants'),
    status: text('status').notNull().default('PENDING_APPROVAL'),
    reviewNote: text('review_note').notNull().default(''),
    approvedBy: uuid('approved_by').references(() => profiles.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('creator_events_creator_status_idx').on(table.creatorUserId, table.status, table.startsAt),
    index('creator_events_status_starts_idx').on(table.status, table.startsAt),
  ]
);

// 159. Creator Featured Posts
export const creatorFeaturedPosts = pgTable(
  'creator_featured_posts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creatorUserId: uuid('creator_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    pitchNote: text('pitch_note').notNull().default(''),
    status: text('status').notNull().default('PENDING'),
    priorityBoost: integer('priority_boost').notNull().default(1),
    featuredUntil: timestamp('featured_until', { withTimezone: true }),
    reviewedBy: uuid('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reviewNote: text('review_note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('creator_featured_posts_status_idx').on(
      table.status,
      table.priorityBoost,
      table.createdAt
    ),
  ]
);

// 160. Creator Communications
export const creatorCommunications = pgTable(
  'creator_communications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    targetAudience: text('target_audience').notNull().default('ALL'),
    targetUserIdsJson: jsonb('target_user_ids_json').$type<string[]>().notNull().default([]),
    senderId: uuid('sender_id').references(() => profiles.id, { onDelete: 'set null' }),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    commType: text('comm_type').notNull().default('ANNOUNCEMENT'),
    linkPath: text('link_path').notNull().default('/creator'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('creator_communications_created_idx').on(table.createdAt)]
);

// 161. Creator Suggestions & Team Contact
export const creatorSuggestions = pgTable(
  'creator_suggestions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creatorUserId: uuid('creator_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    subject: text('subject').notNull(),
    message: text('message').notNull(),
    status: text('status').notNull().default('OPEN'),
    adminReply: text('admin_reply').notNull().default(''),
    repliedBy: uuid('replied_by').references(() => profiles.id, { onDelete: 'set null' }),
    repliedAt: timestamp('replied_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('creator_suggestions_creator_idx').on(table.creatorUserId, table.createdAt)]
);

// 162. Creator Program Audit Logs
export const creatorAuditLogs = pgTable(
  'creator_audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorId: uuid('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    actorRole: text('actor_role').notNull().default('ADMIN'),
    actionType: text('action_type').notNull(),
    targetCreatorId: uuid('target_creator_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    entityType: text('entity_type').notNull().default('CREATOR'),
    entityId: text('entity_id'),
    summary: text('summary').notNull().default(''),
    changesJson: jsonb('changes_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('creator_audit_logs_created_idx').on(table.createdAt),
    index('creator_audit_logs_target_idx').on(table.targetCreatorId, table.createdAt),
  ]
);

// 163. MyStudent Dictionary Lookup History & Favorites
export const dictionaryHistory = pgTable(
  'dictionary_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    query: text('query').notNull(),
    sourceLang: text('source_lang').notNull(),
    targetLang: text('target_lang').notNull(),
    isFavorite: boolean('is_favorite').notNull().default(false),
    resultSnapshotJson: jsonb('result_snapshot_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('dictionary_history_user_updated_idx').on(table.userId, table.updatedAt)]
);

// 164. Personal Vocabulary Collections ("Mi vocabulario")
export const vocabularyCollections = pgTable(
  'vocabulary_collections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    languagePair: text('language_pair').notNull().default('en-es'),
    description: text('description').notNull().default(''),
    color: text('color').notNull().default('#2563EB'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('vocabulary_collections_user_idx').on(table.userId, table.updatedAt)]
);

// 165. Personal Vocabulary Entries
export const vocabularyEntries = pgTable(
  'vocabulary_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collectionId: uuid('collection_id').references(() => vocabularyCollections.id, { onDelete: 'set null' }),
    word: text('word').notNull(),
    sourceLang: text('source_lang').notNull().default('en'),
    targetLang: text('target_lang').notNull().default('es'),
    translationEs: text('translation_es').notNull().default(''),
    translationCa: text('translation_ca').notNull().default(''),
    translationTarget: text('translation_target').notNull().default(''),
    definition: text('definition').notNull().default(''),
    example: text('example').notNull().default(''),
    phonetic: text('phonetic').notNull().default(''),
    audioUrl: text('audio_url').notNull().default(''),
    partOfSpeech: text('part_of_speech').notNull().default(''),
    synonymsJson: jsonb('synonyms_json').$type<string[]>().notNull().default([]),
    notes: text('notes').notNull().default(''),
    isFavorite: boolean('is_favorite').notNull().default(false),
    reviewCount: integer('review_count').notNull().default(0),
    masteryLevel: integer('mastery_level').notNull().default(0),
    lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('vocabulary_entries_user_coll_idx').on(table.userId, table.collectionId, table.createdAt)]
);

// 166. MyStudent 3.0 Customizable Dashboard Preferences
export const userDashboardPreferences = pgTable('user_dashboard_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  templateId: text('template_id').notNull().default('default'),
  columnsDesktop: integer('columns_desktop').notNull().default(3),
  widgetsJson: jsonb('widgets_json')
    .$type<
      Array<{
        instanceId: string;
        widgetId: string;
        size: 'sm' | 'md' | 'lg' | 'full';
        visible: boolean;
      }>
    >()
    .notNull()
    .default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 167. Games 2.0 Player Avatar Loadouts & Preferences
export const gamePlayerLoadouts = pgTable('game_player_loadouts', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  primaryColor: text('primary_color').notNull().default('#ED6B56'),
  secondaryColor: text('secondary_color').notNull().default('#3E6FAC'),
  hairColor: text('hair_color').notNull().default('#49352E'),
  skinColor: text('skin_color').notNull().default('#F4BD8F'),
  hatSlug: text('hat_slug'),
  accessorySlug: text('accessory_slug'),
  trailSlug: text('trail_slug'),
  celebrationSlug: text('celebration_slug'),
  preferredMapId: text('preferred_map_id').notNull().default('ciudad'),
  lowSpecLobby: boolean('low_spec_lobby').notNull().default(false),
  soundEnabled: boolean('sound_enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 168. Games 2.0 Aggregate Player Statistics
export const gameStats = pgTable('game_stats', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  matchesPlayed: integer('matches_played').notNull().default(0),
  matchesWon: integer('matches_won').notNull().default(0),
  seekerWins: integer('seeker_wins').notNull().default(0),
  hiderWins: integer('hider_wins').notNull().default(0),
  propHuntWins: integer('prop_hunt_wins').notNull().default(0),
  capturesCount: integer('captures_count').notNull().default(0),
  totalScore: integer('total_score').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 169. Games 2.0 Verified Match History
export const gameMatchHistory = pgTable(
  'game_match_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: text('room_id').notNull(),
    matchKey: text('match_key').notNull().unique(),
    mode: text('mode').notNull(),
    mapId: text('map_id').notNull(),
    winnerTeam: text('winner_team').notNull(),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    resultsJson: jsonb('results_json')
      .$type<
        Array<{
          profileId: string;
          displayName: string;
          role: 'SEEKER' | 'HIDER';
          score: number;
          captures: number;
          won: boolean;
        }>
      >()
      .notNull()
      .default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('game_match_history_created_idx').on(table.createdAt)]
);

// ==================== MYSTUDENT VOICE MODE (170-175) ====================

// 170. Voice Mode Global System Config Singleton
export const voiceSystemConfig = pgTable('voice_system_config', {
  id: text('id').primaryKey(), // 'default'
  enabled: boolean('enabled').notNull().default(true),
  defaultProvider: text('default_provider').notNull().default('auto'), // auto | openai_realtime | gemini_live | stt_tts_fallback
  allowedProvidersJson: jsonb('allowed_providers_json')
    .$type<string[]>()
    .notNull()
    .default(['openai_realtime', 'gemini_live', 'stt_tts_fallback']),
  maxSessionMinutes: integer('max_session_minutes').notNull().default(30),
  creditCostPerTurn: integer('credit_cost_per_turn').notNull().default(1),
  creditCostPerMinute: integer('credit_cost_per_minute').notNull().default(1),
  allowStudyRoomShared: boolean('allow_study_room_shared').notNull().default(true),
  saveTranscriptsByDefault: boolean('save_transcripts_by_default').notNull().default(true),
  retentionDays: integer('retention_days').notNull().default(30),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 171. Voice Sessions
export const voiceSessions = pgTable(
  'voice_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id').references(() => studyRooms.id, { onDelete: 'set null' }),
    scope: text('scope').notNull().default('PERSONAL'), // PERSONAL | STUDY_ROOM
    providerKey: text('provider_key').notNull().default('gemini_live'), // openai_realtime | gemini_live | stt_tts_fallback
    modelKey: text('model_key').notNull().default('gemini-4-live'),
    mode: text('mode').notNull().default('VAD'), // VAD | PUSH_TO_TALK | CONTINUOUS
    language: text('language').notNull().default('es'),
    voiceName: text('voice_name').notNull().default('Zephyr'),
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | CLOSED | ERROR
    contextRoute: text('context_route').notNull().default(''),
    contextSubjectId: uuid('context_subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    turnsCount: integer('turns_count').notNull().default(0),
    creditsCharged: integer('credits_charged').notNull().default(0),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    index('voice_sessions_user_started_idx').on(table.userId, table.startedAt),
    index('voice_sessions_room_started_idx').on(table.roomId, table.startedAt),
  ]
);

// 172. Voice Messages (Text transcripts + action metadata only, zero raw audio blobs)
export const voiceMessages = pgTable(
  'voice_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => voiceSessions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('user'), // user | assistant | system
    transcript: text('transcript').notNull().default(''),
    intent: text('intent').notNull().default('TUTOR'),
    actionName: text('action_name').notNull().default(''),
    actionStatus: text('action_status').notNull().default(''), // PROPOSED | CONFIRMED | CANCELLED | EXECUTED
    tokensIn: integer('tokens_in').notNull().default(0),
    tokensOut: integer('tokens_out').notNull().default(0),
    interrupted: boolean('interrupted').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('voice_messages_session_created_idx').on(table.sessionId, table.createdAt)]
);

// 173. Voice Usage Metrics
export const voiceUsage = pgTable(
  'voice_usage',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => voiceSessions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id').references(() => studyRooms.id, { onDelete: 'set null' }),
    providerKey: text('provider_key').notNull(),
    modelKey: text('model_key').notNull().default(''),
    inputAudioSeconds: doublePrecision('input_audio_seconds').notNull().default(0),
    outputAudioSeconds: doublePrecision('output_audio_seconds').notNull().default(0),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    estimatedCostUsd: doublePrecision('estimated_cost_usd').notNull().default(0),
    creditsCharged: integer('credits_charged').notNull().default(0),
    fallbackUsed: boolean('fallback_used').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('voice_usage_user_created_idx').on(table.userId, table.createdAt),
    index('voice_usage_provider_created_idx').on(table.providerKey, table.createdAt),
  ]
);

// 174. Voice User Preferences
export const voicePreferences = pgTable('voice_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(true),
  preferredProvider: text('preferred_provider').notNull().default('auto'),
  preferredVoice: text('preferred_voice').notNull().default('Zephyr'),
  speechRate: doublePrecision('speech_rate').notNull().default(1.0),
  vadSensitivity: doublePrecision('vad_sensitivity').notNull().default(0.55),
  inputMode: text('input_mode').notNull().default('VAD'), // VAD | PUSH_TO_TALK | CONTINUOUS
  autoPlayAudio: boolean('auto_play_audio').notNull().default(true),
  saveTranscripts: boolean('save_transcripts').notNull().default(true),
  noiseSuppression: boolean('noise_suppression').notNull().default(true),
  languageOverride: text('language_override').notNull().default('auto'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 175. Voice Provider Telemetry & Error Logs
export const voiceProviderLogs = pgTable(
  'voice_provider_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sessionId: uuid('session_id').references(() => voiceSessions.id, { onDelete: 'set null' }),
    userId: uuid('user_id').references(() => profiles.id, { onDelete: 'set null' }),
    providerKey: text('provider_key').notNull(),
    eventType: text('event_type').notNull(), // SESSION_START | TOKEN_MINT | FALLBACK | ERROR | RECONNECT | SESSION_CLOSE
    latencyMs: integer('latency_ms').notNull().default(0),
    errorCode: text('error_code').notNull().default(''),
    errorMessage: text('error_message').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('voice_provider_logs_created_idx').on(table.createdAt)]
);

// ==================== MYSTUDENT FAMILY (176-183) ====================

// 176. Family Invitations (Links y códigos de un solo uso hasheados)
export const familyInvitations = pgTable(
  'family_invitations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    inviteKind: text('invite_kind').notNull().default('CODE'), // LINK | CODE
    tokenHash: text('token_hash').notNull().unique(),
    invitationCodeHash: text('invitation_code_hash').unique(),
    codeEncrypted: text('code_encrypted').notNull().default(''),
    codeHint: text('code_hint').notNull().default(''),
    relationshipHint: text('relationship_hint').notNull().default(''),
    maxAttempts: integer('max_attempts').notNull().default(5),
    attemptCount: integer('attempt_count').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    usedBy: uuid('used_by').references(() => profiles.id, { onDelete: 'set null' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('family_invitations_student_idx').on(table.studentId, table.createdAt),
    index('family_invitations_expires_idx').on(table.expiresAt),
  ]
);

// 177. Family Links (Vínculos muchos-a-muchos estudiante <-> familiar/tutor)
export const familyLinks = pgTable(
  'family_links',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    familyUserId: uuid('family_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    relationshipType: text('relationship_type').notNull().default('PARENT'), // MOTHER | FATHER | LEGAL_GUARDIAN | TUTOR | OTHER
    status: text('status').notNull().default('pending'), // pending | accepted | rejected | revoked | expired
    requestedBy: uuid('requested_by').references(() => profiles.id, { onDelete: 'set null' }),
    invitationId: uuid('invitation_id').references(() => familyInvitations.id, {
      onDelete: 'set null',
    }),
    minorConsentAcknowledged: boolean('minor_consent_acknowledged').notNull().default(false),
    consentLegalBasis: text('consent_legal_basis').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    rejectedAt: timestamp('rejected_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('family_links_student_status_idx').on(table.studentId, table.status),
    index('family_links_family_status_idx').on(table.familyUserId, table.status),
  ]
);

// 178. Family Permissions (Permisos granulares independientes por vínculo)
export const familyPermissions = pgTable(
  'family_permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    familyLinkId: uuid('family_link_id')
      .notNull()
      .references(() => familyLinks.id, { onDelete: 'cascade' }),
    permissionKey: text('permission_key').notNull(), // grades | exams | subjects | topics | progress | tasks | calendar
    enabled: boolean('enabled').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('family_permissions_link_key_uidx').on(table.familyLinkId, table.permissionKey),
    index('family_permissions_link_idx').on(table.familyLinkId, table.permissionKey),
  ]
);

// 179. Family Publication Groups (Publicación por lotes/trimestres/asignaturas)
export const familyPublicationGroups = pgTable(
  'family_publication_groups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    scopeFilterJson: jsonb('scope_filter_json')
      .$type<{ term?: number; subjectId?: string | null }>()
      .notNull()
      .default({}),
    publicationType: text('publication_type').notNull().default('MANUAL'), // IMMEDIATE | SCHEDULED | MANUAL
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    timezone: text('timezone').notNull().default('Europe/Madrid'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    status: text('status').notNull().default('PRIVATE'), // PRIVATE | SCHEDULED | PUBLISHED | CANCELLED
    notifiedAt: timestamp('notified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('family_pub_groups_student_status_idx').on(
      table.studentId,
      table.status,
      table.scheduledAt
    ),
  ]
);

// 180. Grade Publications (Visibilidad y programación individual de notas)
export const gradePublications = pgTable(
  'grade_publications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    gradeId: uuid('grade_id')
      .notNull()
      .unique()
      .references(() => grades.id, { onDelete: 'cascade' }),
    groupId: uuid('group_id').references(() => familyPublicationGroups.id, {
      onDelete: 'set null',
    }),
    publicationType: text('publication_type').notNull().default('MANUAL'), // IMMEDIATE | SCHEDULED | MANUAL
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    timezone: text('timezone').notNull().default('Europe/Madrid'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    status: text('status').notNull().default('PRIVATE'), // PRIVATE | SCHEDULED | PUBLISHED | CANCELLED
    notifiedAt: timestamp('notified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('grade_publications_student_status_idx').on(
      table.studentId,
      table.status,
      table.scheduledAt
    ),
  ]
);

// 181. Family Publication Group Items
export const familyPublicationGroupItems = pgTable(
  'family_publication_group_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => familyPublicationGroups.id, { onDelete: 'cascade' }),
    gradeId: uuid('grade_id')
      .notNull()
      .references(() => grades.id, { onDelete: 'cascade' }),
  },
  (table) => [
    uniqueIndex('family_pub_group_items_uidx').on(table.groupId, table.gradeId),
    index('family_pub_group_items_grade_idx').on(table.gradeId),
  ]
);

// 182. Family Access Logs (Registro append-only)
export const familyAccessLogs = pgTable(
  'family_access_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    familyLinkId: uuid('family_link_id')
      .notNull()
      .references(() => familyLinks.id, { onDelete: 'cascade' }),
    studentId: uuid('student_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    familyUserId: uuid('family_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull().default('PORTAL'),
    resourceId: text('resource_id'),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('family_access_logs_student_created_idx').on(table.studentId, table.createdAt),
    index('family_access_logs_link_created_idx').on(table.familyLinkId, table.createdAt),
  ]
);

// 183. Family Notification Preferences
export const familyNotificationPreferences = pgTable('family_notification_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  linkRequests: boolean('link_requests').notNull().default(true),
  linkUpdates: boolean('link_updates').notNull().default(true),
  gradePublished: boolean('grade_published').notNull().default(true),
  termSummaryPublished: boolean('term_summary_published').notNull().default(true),
  scheduledUpcoming: boolean('scheduled_upcoming').notNull().default(true),
  accessAlerts: boolean('access_alerts').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 184. User Active Activities (Persistencia global de actividades entre secciones y sesiones)
export const userActiveActivities = pgTable(
  'user_active_activities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    activityKey: text('activity_key').notNull(),
    kind: text('kind').notNull(), // STUDY_ROOM | PARTY_MATCH | HIDE_SEEK_MATCH | STUDY_SESSION | TIMER | VOICE_AI | VOICE_CALL | AUDIO_PLAYER
    resourceId: text('resource_id').notNull().default(''),
    title: text('title').notNull().default(''),
    subtitle: text('subtitle').notNull().default(''),
    route: text('route').notNull().default('dashboard'),
    subTab: text('sub_tab'),
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | PAUSED | RECONNECTING | COMPLETED
    sessionId: text('session_id').notNull().default(''),
    activeTabId: text('active_tab_id').notNull().default(''),
    stateJson: jsonb('state_json').$type<Record<string, unknown>>().notNull().default({}),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    lastHeartbeatAt: timestamp('last_heartbeat_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_active_activities_user_key_uidx').on(table.userId, table.activityKey),
    index('user_active_activities_user_status_idx').on(table.userId, table.status, table.updatedAt),
    index('user_active_activities_expires_idx').on(table.expiresAt),
  ]
);

// ==================== ADVANCED SYSTEMS & QUIZ ARENA (185-217) ====================

export const qaQuizCategories = pgTable('qa_quiz_categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  icon: text('icon').notNull().default('BookOpen'),
  color: text('color').notNull().default('#2563EB'),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const qaQuizzes = pgTable(
  'qa_quizzes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').unique(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => qaQuizCategories.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    subject: text('subject').notNull().default('General'),
    educationLevel: text('education_level').notNull().default('ALL'),
    coverImageUrl: text('cover_image_url'),
    isOfficial: boolean('is_official').notNull().default(false),
    language: text('language').notNull().default('es'),
    visibility: text('visibility').notNull().default('PUBLIC'),
    status: text('status').notNull().default('PUBLISHED'),
    moderationReason: text('moderation_reason').notNull().default(''),
    moderatedBy: uuid('moderated_by').references(() => profiles.id, { onDelete: 'set null' }),
    moderatedAt: timestamp('moderated_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    tagsJson: jsonb('tags_json').$type<string[]>().notNull().default([]),
    playCount: integer('play_count').notNull().default(0),
    favoriteCount: integer('favorite_count').notNull().default(0),
    avgRatingX100: integer('avg_rating_x100').notNull().default(0),
    ratingsCount: integer('ratings_count').notNull().default(0),
    defaultTimeSec: integer('default_time_sec').notNull().default(20),
    powerupsEnabled: boolean('powerups_enabled').notNull().default(true),
    sourceResourceId: uuid('source_resource_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('qa_quizzes_creator_idx').on(table.creatorId, table.createdAt),
    index('qa_quizzes_status_vis_idx').on(table.status, table.visibility, table.playCount),
    index('qa_quizzes_category_idx').on(table.categoryId),
  ]
);

export const qaQuestions = pgTable(
  'qa_questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    quizId: uuid('quiz_id')
      .notNull()
      .references(() => qaQuizzes.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    questionType: text('question_type').notNull().default('MULTIPLE_CHOICE'),
    prompt: text('prompt').notNull(),
    explanation: text('explanation').notNull().default(''),
    imageUrl: text('image_url'),
    optionsJson: jsonb('options_json').$type<Array<{ id: string; text: string; imageUrl?: string }>>().notNull().default([]),
    correctAnswerJson: jsonb('correct_answer_json').$type<Record<string, unknown>>().notNull().default({}),
    revealMs: integer('reveal_ms').notNull().default(3500),
    timeLimitSec: integer('time_limit_sec').notNull().default(20),
    difficulty: text('difficulty').notNull().default('MEDIUM'),
    pointsBase: integer('points_base').notNull().default(800),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('qa_questions_quiz_pos_idx').on(table.quizId, table.position)]
);

export const qaQuizFavorites = pgTable(
  'qa_quiz_favorites',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    quizId: uuid('quiz_id')
      .notNull()
      .references(() => qaQuizzes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('qa_quiz_favorites_uidx').on(table.quizId, table.userId)]
);

export const qaQuizRatings = pgTable(
  'qa_quiz_ratings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    quizId: uuid('quiz_id')
      .notNull()
      .references(() => qaQuizzes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    rating: integer('rating').notNull(),
    comment: text('comment').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('qa_quiz_ratings_uidx').on(table.quizId, table.userId)]
);

export const qaEvents = pgTable('qa_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  effectType: text('effect_type').notNull(),
  multiplier: numeric('multiplier', { precision: 4, scale: 2 }).notNull().default('1.00'),
  durationRounds: integer('duration_rounds').notNull().default(1),
  configJson: jsonb('config_json').$type<Record<string, unknown>>().notNull().default({}),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const qaRooms = pgTable(
  'qa_rooms',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull().unique(),
    hostId: uuid('host_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    quizId: uuid('quiz_id')
      .notNull()
      .references(() => qaQuizzes.id, { onDelete: 'restrict' }),
    title: text('title').notNull().default('Sala Quiz Arena'),
    mode: text('mode').notNull().default('QUIZ_CLASSIC'),
    visibility: text('visibility').notNull().default('PUBLIC'),
    status: text('status').notNull().default('LOBBY'),
    maxPlayers: integer('max_players').notNull().default(12),
    minPlayers: integer('min_players').notNull().default(2),
    powerupsEnabled: boolean('powerups_enabled').notNull().default(true),
    autoEventsEnabled: boolean('auto_events_enabled').notNull().default(true),
    teamMode: boolean('team_mode').notNull().default(false),
    configJson: jsonb('config_json').$type<Record<string, unknown>>().notNull().default({}),
    currentMatchId: uuid('current_match_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (table) => [index('qa_rooms_status_vis_idx').on(table.status, table.visibility, table.createdAt)]
);

export const qaRoomPlayers = pgTable(
  'qa_room_players',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => qaRooms.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    customNickname: text('custom_nickname'),
    teamKey: text('team_key').notNull().default('NONE'),
    avatarId: text('avatar_id').notNull().default('owl'),
    avatarColor: text('avatar_color').notNull().default('#2563EB'),
    isReady: boolean('is_ready').notNull().default(false),
    isHost: boolean('is_host').notNull().default(false),
    status: text('status').notNull().default('ACTIVE'),
    score: integer('score').notNull().default(0),
    lives: integer('lives').notNull().default(3),
    streak: integer('streak').notNull().default(0),
    maxStreak: integer('max_streak').notNull().default(0),
    correctCount: integer('correct_count').notNull().default(0),
    answeredCount: integer('answered_count').notNull().default(0),
    raceProgress: integer('race_progress').notNull().default(0),
    shieldActive: boolean('shield_active').notNull().default(false),
    doubleXpActive: boolean('double_xp_active').notNull().default(false),
    powerupsUsedJson: jsonb('powerups_used_json').$type<Record<string, number>>().notNull().default({}),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('qa_room_players_uidx').on(table.roomId, table.userId),
    index('qa_room_players_user_idx').on(table.userId, table.status),
  ]
);

export const qaMatches = pgTable(
  'qa_matches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => qaRooms.id, { onDelete: 'cascade' }),
    quizId: uuid('quiz_id')
      .notNull()
      .references(() => qaQuizzes.id, { onDelete: 'restrict' }),
    mode: text('mode').notNull(),
    status: text('status').notNull().default('ACTIVE'),
    phase: text('phase').notNull().default('COUNTDOWN'),
    roundIndex: integer('round_index').notNull().default(0),
    totalRounds: integer('total_rounds').notNull().default(1),
    activeEventKey: text('active_event_key'),
    phaseStartedAt: timestamp('phase_started_at', { withTimezone: true }).defaultNow().notNull(),
    phaseEndsAt: timestamp('phase_ends_at', { withTimezone: true }).defaultNow().notNull(),
    teamsScoreJson: jsonb('teams_score_json').$type<{ TEAM_A: number; TEAM_B: number }>().notNull().default({ TEAM_A: 0, TEAM_B: 0 }),
    stateJson: jsonb('state_json').$type<Record<string, unknown>>().notNull().default({}),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (table) => [
    index('qa_matches_room_idx').on(table.roomId, table.startedAt),
    index('qa_matches_status_ends_idx').on(table.status, table.phaseEndsAt),
  ]
);

export const qaMatchRounds = pgTable(
  'qa_match_rounds',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id')
      .notNull()
      .references(() => qaMatches.id, { onDelete: 'cascade' }),
    roundIndex: integer('round_index').notNull(),
    questionId: uuid('question_id')
      .notNull()
      .references(() => qaQuestions.id, { onDelete: 'restrict' }),
    eventKey: text('event_key'),
    effectiveMode: text('effective_mode').notNull().default('QUIZ_CLASSIC'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    statsJson: jsonb('stats_json').$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [uniqueIndex('qa_match_rounds_uidx').on(table.matchId, table.roundIndex)]
);

export const qaPlayerAnswers = pgTable(
  'qa_player_answers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id')
      .notNull()
      .references(() => qaMatches.id, { onDelete: 'cascade' }),
    roundIndex: integer('round_index').notNull(),
    questionId: uuid('question_id')
      .notNull()
      .references(() => qaQuestions.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    answerJson: jsonb('answer_json').$type<Record<string, unknown>>().notNull().default({}),
    isCorrect: boolean('is_correct').notNull().default(false),
    pointsAwarded: integer('points_awarded').notNull().default(0),
    speedBonus: integer('speed_bonus').notNull().default(0),
    streakBonus: integer('streak_bonus').notNull().default(0),
    eventMultiplier: numeric('event_multiplier', { precision: 4, scale: 2 }).notNull().default('1.00'),
    responseMs: integer('response_ms').notNull().default(0),
    powerupUsed: text('powerup_used'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('qa_player_answers_uidx').on(table.matchId, table.roundIndex, table.userId)]
);

export const qaPowerupUsage = pgTable(
  'qa_powerup_usage',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id')
      .notNull()
      .references(() => qaMatches.id, { onDelete: 'cascade' }),
    roundIndex: integer('round_index').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    powerupKey: text('powerup_key').notNull(),
    effectJson: jsonb('effect_json').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('qa_powerup_usage_match_user_idx').on(table.matchId, table.userId)]
);

export const qaChatMessages = pgTable(
  'qa_chat_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => qaRooms.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    isSystem: boolean('is_system').notNull().default(false),
    isDeleted: boolean('is_deleted').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('qa_chat_messages_room_idx').on(table.roomId, table.createdAt)]
);

export const qaMatchHistory = pgTable(
  'qa_match_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: uuid('match_id')
      .notNull()
      .references(() => qaMatches.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id')
      .notNull()
      .references(() => qaRooms.id, { onDelete: 'cascade' }),
    quizId: uuid('quiz_id')
      .notNull()
      .references(() => qaQuizzes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    mode: text('mode').notNull(),
    placement: integer('placement').notNull().default(1),
    totalPlayers: integer('total_players').notNull().default(1),
    finalScore: integer('final_score').notNull().default(0),
    correctCount: integer('correct_count').notNull().default(0),
    totalQuestions: integer('total_questions').notNull().default(1),
    maxStreak: integer('max_streak').notNull().default(0),
    xpAwarded: integer('xp_awarded').notNull().default(0),
    coinsAwarded: integer('coins_awarded').notNull().default(0),
    seasonPointsAwarded: integer('season_points_awarded').notNull().default(0),
    isWinner: boolean('is_winner').notNull().default(false),
    teamKey: text('team_key').notNull().default('NONE'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('qa_match_history_uidx').on(table.matchId, table.userId),
    index('qa_match_history_user_idx').on(table.userId, table.createdAt),
  ]
);

export const qaReports = pgTable(
  'qa_reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reporterId: uuid('reporter_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    targetType: text('target_type').notNull(),
    targetId: uuid('target_id').notNull(),
    reason: text('reason').notNull(),
    details: text('details').notNull().default(''),
    status: text('status').notNull().default('PENDING'),
    resolvedBy: uuid('resolved_by').references(() => profiles.id, { onDelete: 'set null' }),
    resolutionNote: text('resolution_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('qa_reports_status_idx').on(table.status, table.createdAt)]
);

export const seasonRewards = pgTable(
  'season_rewards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    seasonId: uuid('season_id')
      .notNull()
      .references(() => seasons.id, { onDelete: 'cascade' }),
    tierLevel: integer('tier_level').notNull().default(1),
    requiredPoints: integer('required_points').notNull().default(100),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    rewardType: text('reward_type').notNull(),
    rewardSlug: text('reward_slug').notNull(),
    coinAmount: integer('coin_amount').notNull().default(0),
    xpAmount: integer('xp_amount').notNull().default(0),
    previewData: jsonb('preview_data').$type<Record<string, unknown>>().notNull().default({}),
    isLocked: boolean('is_locked').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('season_rewards_uidx').on(table.seasonId, table.tierLevel, table.rewardSlug),
    index('season_rewards_season_idx').on(table.seasonId, table.tierLevel),
  ]
);

export const seasonRewardClaims = pgTable(
  'season_reward_claims',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    seasonId: uuid('season_id')
      .notNull()
      .references(() => seasons.id, { onDelete: 'cascade' }),
    rewardId: uuid('reward_id')
      .notNull()
      .references(() => seasonRewards.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    claimedAt: timestamp('claimed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('season_reward_claims_uidx').on(table.userId, table.rewardId)]
);

export const missionRewardClaims = pgTable(
  'mission_reward_claims',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    missionId: uuid('mission_id')
      .notNull()
      .references(() => missions.id, { onDelete: 'cascade' }),
    periodKey: text('period_key').notNull(),
    xpAwarded: integer('xp_awarded').notNull().default(0),
    coinsAwarded: integer('coins_awarded').notNull().default(0),
    claimedAt: timestamp('claimed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('mission_reward_claims_uidx').on(table.userId, table.missionId, table.periodKey)]
);

export const portfolios = pgTable('portfolios', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  displayAlias: text('display_alias').notNull().default(''),
  headline: text('headline').notNull().default(''),
  bio: text('bio').notNull().default(''),
  academicInterestsJson: jsonb('academic_interests_json').$type<string[]>().notNull().default([]),
  featuredSubjectsJson: jsonb('featured_subjects_json').$type<string[]>().notNull().default([]),
  headerTheme: text('header_theme').notNull().default('cobalt-glass'),
  coverImageUrl: text('cover_image_url'),
  visibility: text('visibility').notNull().default('PRIVATE'),
  showAchievements: boolean('show_achievements').notNull().default(true),
  showQuizzes: boolean('show_quizzes').notNull().default(true),
  showResources: boolean('show_resources').notNull().default(true),
  showTimeline: boolean('show_timeline').notNull().default(true),
  publicRestrictions: boolean('public_restrictions').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const portfolioProjects = pgTable(
  'portfolio_projects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    portfolioId: uuid('portfolio_id')
      .notNull()
      .references(() => portfolios.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    summary: text('summary').notNull().default(''),
    description: text('description').notNull().default(''),
    subjectName: text('subject_name').notNull().default('General'),
    status: text('status').notNull().default('IN_PROGRESS'),
    visibility: text('visibility').notNull().default('INHERIT'),
    coverImageUrl: text('cover_image_url'),
    attachmentUrlsJson: jsonb('attachment_urls_json').$type<Array<{ name: string; url: string }>>().notNull().default([]),
    externalLinksJson: jsonb('external_links_json').$type<Array<{ label: string; url: string }>>().notNull().default([]),
    skillsJson: jsonb('skills_json').$type<string[]>().notNull().default([]),
    isFeatured: boolean('is_featured').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('portfolio_projects_port_idx').on(table.portfolioId, table.sortOrder, table.createdAt)]
);

export const portfolioItems = pgTable(
  'portfolio_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    portfolioId: uuid('portfolio_id')
      .notNull()
      .references(() => portfolios.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    itemType: text('item_type').notNull().default('WORK'),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    subjectName: text('subject_name').notNull().default('General'),
    fileUrl: text('file_url'),
    fileName: text('file_name'),
    refId: uuid('ref_id'),
    externalUrl: text('external_url'),
    visibility: text('visibility').notNull().default('INHERIT'),
    issuedBy: text('issued_by').notNull().default(''),
    issuedAt: timestamp('issued_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('portfolio_items_port_idx').on(table.portfolioId, table.createdAt)]
);

export const portfolioSkills = pgTable(
  'portfolio_skills',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    portfolioId: uuid('portfolio_id')
      .notNull()
      .references(() => portfolios.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    category: text('category').notNull().default('Académica'),
    level: text('level').notNull().default('COMPETENT'),
    evidenceType: text('evidence_type').notNull(),
    evidenceId: text('evidence_id').notNull(),
    evidenceLabel: text('evidence_label').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('portfolio_skills_uidx').on(table.portfolioId, table.name)]
);

export const portfolioLinks = pgTable(
  'portfolio_links',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    portfolioId: uuid('portfolio_id')
      .notNull()
      .references(() => portfolios.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    label: text('label').notNull().default('Enlace compartido'),
    isRevoked: boolean('is_revoked').notNull().default(false),
    viewCount: integer('view_count').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('portfolio_links_port_idx').on(table.portfolioId, table.createdAt)]
);

export const portfolioReports = pgTable('portfolio_reports', {
  id: uuid('id').defaultRandom().primaryKey(),
  portfolioId: uuid('portfolio_id')
    .notNull()
    .references(() => portfolios.id, { onDelete: 'cascade' }),
  reporterId: uuid('reporter_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  status: text('status').notNull().default('PENDING'),
  resolvedBy: uuid('resolved_by').references(() => profiles.id, { onDelete: 'set null' }),
  resolutionNote: text('resolution_note'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const exchangeCategories = pgTable('exchange_categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  icon: text('icon').notNull().default('FolderOpen'),
  color: text('color').notNull().default('#2563EB'),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const exchangeResources = pgTable(
  'exchange_resources',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    authorId: uuid('author_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => exchangeCategories.id, { onDelete: 'set null' }),
    resourceType: text('resource_type').notNull().default('NOTES'),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    subjectName: text('subject_name').notNull().default('General'),
    educationLevel: text('education_level').notNull().default('ALL'),
    course: text('course').notNull().default(''),
    tagsJson: jsonb('tags_json').$type<string[]>().notNull().default([]),
    fileUrl: text('file_url'),
    fileName: text('file_name'),
    fileMime: text('file_mime'),
    fileSizeBytes: integer('file_size_bytes').notNull().default(0),
    externalUrl: text('external_url'),
    quizId: uuid('quiz_id').references(() => qaQuizzes.id, { onDelete: 'set null' }),
    previewText: text('preview_text').notNull().default(''),
    copyrightConfirmed: boolean('copyright_confirmed').notNull().default(false),
    status: text('status').notNull().default('PUBLISHED'),
    isFeatured: boolean('is_featured').notNull().default(false),
    isOfficial: boolean('is_official').notNull().default(false),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    downloadsCount: integer('downloads_count').notNull().default(0),
    favoritesCount: integer('favorites_count').notNull().default(0),
    avgRatingX100: integer('avg_rating_x100').notNull().default(0),
    ratingsCount: integer('ratings_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('exchange_resources_status_created_idx').on(table.status, table.createdAt),
    index('exchange_resources_cat_idx').on(table.categoryId, table.downloadsCount),
    index('exchange_resources_author_idx').on(table.authorId, table.createdAt),
  ]
);

export const exchangeFavorites = pgTable(
  'exchange_favorites',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    resourceId: uuid('resource_id')
      .notNull()
      .references(() => exchangeResources.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('exchange_favorites_uidx').on(table.resourceId, table.userId)]
);

export const exchangeRatings = pgTable(
  'exchange_ratings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    resourceId: uuid('resource_id')
      .notNull()
      .references(() => exchangeResources.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    rating: integer('rating').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('exchange_ratings_uidx').on(table.resourceId, table.userId)]
);

export const exchangeComments = pgTable(
  'exchange_comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    resourceId: uuid('resource_id')
      .notNull()
      .references(() => exchangeResources.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    isDeleted: boolean('is_deleted').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('exchange_comments_res_idx').on(table.resourceId, table.createdAt)]
);

export const exchangeCollections = pgTable(
  'exchange_collections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    color: text('color').notNull().default('#2563EB'),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('exchange_collections_user_idx').on(table.userId, table.createdAt)]
);

export const exchangeCollectionItems = pgTable(
  'exchange_collection_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    collectionId: uuid('collection_id')
      .notNull()
      .references(() => exchangeCollections.id, { onDelete: 'cascade' }),
    resourceId: uuid('resource_id')
      .notNull()
      .references(() => exchangeResources.id, { onDelete: 'cascade' }),
    addedAt: timestamp('added_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('exchange_collection_items_uidx').on(table.collectionId, table.resourceId)]
);

export const exchangeReports = pgTable(
  'exchange_reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    resourceId: uuid('resource_id')
      .notNull()
      .references(() => exchangeResources.id, { onDelete: 'cascade' }),
    reporterId: uuid('reporter_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    details: text('details').notNull().default(''),
    status: text('status').notNull().default('PENDING'),
    resolvedBy: uuid('resolved_by').references(() => profiles.id, { onDelete: 'set null' }),
    resolutionNote: text('resolution_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('exchange_reports_status_idx').on(table.status, table.createdAt)]
);

export const exchangeModerationLogs = pgTable('exchange_moderation_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  resourceId: uuid('resource_id').references(() => exchangeResources.id, { onDelete: 'set null' }),
  moderatorId: uuid('moderator_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  action: text('action').notNull(),
  reason: text('reason').notNull().default(''),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const qaQuizModerationLogs = pgTable(
  'qa_quiz_moderation_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    quizId: uuid('quiz_id').references(() => qaQuizzes.id, { onDelete: 'set null' }),
    moderatorId: uuid('moderator_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    action: text('action').notNull(),
    reason: text('reason').notNull().default(''),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('qa_quiz_mod_logs_quiz_idx').on(table.quizId, table.createdAt)]
);

export const seasonProposals = pgTable(
  'season_proposals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    authorId: uuid('author_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    themeKey: text('theme_key').notNull().default('aurora'),
    generalIdea: text('general_idea').notNull().default(''),
    suggestedActivities: text('suggested_activities').notNull().default(''),
    suggestedMissionsJson: jsonb('suggested_missions_json')
      .$type<Array<{ title: string; description?: string; targetCount?: number }>>()
      .notNull()
      .default([]),
    suggestedQuizIdeas: text('suggested_quiz_ideas').notNull().default(''),
    suggestedEventsJson: jsonb('suggested_events_json')
      .$type<Array<{ title: string; description?: string }>>()
      .notNull()
      .default([]),
    suggestedRewardsJson: jsonb('suggested_rewards_json')
      .$type<Array<{ title: string; rewardType?: string; tierLevel?: number }>>()
      .notNull()
      .default([]),
    referenceImageUrl: text('reference_image_url'),
    rationale: text('rationale').notNull().default(''),
    status: text('status').notNull().default('PENDING'), // PENDING | IN_REVIEW | NEEDS_CHANGES | APPROVED | REJECTED | CONVERTED | ARCHIVED
    adminInternalNotes: text('admin_internal_notes').notNull().default(''),
    adminPublicComment: text('admin_public_comment').notNull().default(''),
    rejectionReason: text('rejection_reason').notNull().default(''),
    reviewedBy: uuid('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    convertedSeasonId: uuid('converted_season_id').references(() => seasons.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('season_proposals_author_idx').on(table.authorId, table.createdAt),
    index('season_proposals_status_idx').on(table.status, table.createdAt),
  ]
);





