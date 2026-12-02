import { Router } from 'express';
import { and, count, desc, eq, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm';
import { db, getDatabaseProvider, getPgPool, getSafeDbDiagnostics } from '../db/index.ts';
import {
  accountDeletionRequests,
  adminAnnouncements,
  adminAnnouncementRecipients,
  adminLogs,
  adminUserNotes,
  classes,
  classInvitations,
  classMembers,
  classScheduleEntries,
  communityEvents,
  emailLogs,
  groupInvitations,
  groupMembers,
  guardianAuthorizations,
  invitations,
  moderationActions,
  notes,
  notificationDeliveries,
  notificationPreferences,
  notifications,
  platformSettings,
  polls,
  postComments,
  posts,
  profiles,
  publicContactMessages,
  pushSubscriptions,
  referrals,
  reports,
  seasons,
  seasonStandings,
  studyGroups,
  studyRoomMaterials,
  studyRoomMembers,
  studyRoomMessages,
  studyRooms,
  studySessions,
  subjects,
  supportTickets,
  systemIncidents,
  tasks,
  uploadedFiles,
  userAcceptances,
} from '../db/schema.ts';
import {
  isAdminRole,
  isSuperAdmin,
  requireAuth,
  requireRole,
  type AuthRequest,
} from '../middleware/auth.ts';
import { computeAgeTier } from '../services/privacy-legal.ts';
import { finalizeSeasonById } from '../services/gamification.ts';
import { recordAdminAudit } from '../services/audit.ts';
import {
  computeComprehensiveAnalytics,
  formatAnalyticsCsv,
} from '../services/analytics.ts';
import {
  getEmailServiceStatus,
  retryEmailLog,
  sendEmailNotification,
} from '../services/email.ts';
import { getPushServiceStatus, sendWebPushToUser } from '../services/push.ts';
import { broadcastToRoom, broadcastToUsers } from '../services/realtime.ts';
import { isStudyRoomsSchemaReady } from '../services/studyRooms/studyRoomsSchema.ts';
import { getPublicSupabaseConfig, getSupabaseAdminClient } from '../services/supabase-admin.ts';

const router = Router();
router.use(requireAuth);

const DEFAULT_SETTINGS = {
  platformName: 'MyStudent',
  allowRegistration: true,
  maintenanceMode: false,
  maintenanceMessage:
    'Estamos realizando tareas de mantenimiento programado. Volveremos enseguida.',
  maxUploadSizeMb: 2,
  defaultLocale: 'es',
  modulesEnabled: {
    academic: true,
    schedule: true,
    study: true,
    reminders: true,
    classes: true,
    social: true,
    messages: true,
    gamification: true,
    sanctuary3d: true,
    support: true,
  },
  notificationsConfig: {
    pushEnabledGlobally: true,
    emailEnabledGlobally: true,
    digestEnabled: false,
  },
  securityConfig: {
    requireVerifiedEmailForSensitive: false,
    strictRateLimiting: true,
    auditRetentionDays: 365,
  },
  operationalLimits: {
    maxPostsPerHour: 20,
    maxInvitesPerDay: 25,
    maxGroupMembers: 150,
  },
};

function mergePlatformSettings(raw: Record<string, unknown> | undefined) {
  const val = raw || {};
  return {
    ...DEFAULT_SETTINGS,
    ...val,
    modulesEnabled: {
      ...DEFAULT_SETTINGS.modulesEnabled,
      ...((val.modulesEnabled as Record<string, boolean>) || {}),
    },
    notificationsConfig: {
      ...DEFAULT_SETTINGS.notificationsConfig,
      ...((val.notificationsConfig as Record<string, boolean>) || {}),
    },
    securityConfig: {
      ...DEFAULT_SETTINGS.securityConfig,
      ...((val.securityConfig as Record<string, unknown>) || {}),
    },
    operationalLimits: {
      ...DEFAULT_SETTINGS.operationalLimits,
      ...((val.operationalLimits as Record<string, number>) || {}),
    },
  };
}

// 1. Overview Dashboard Metrics (SUPERADMIN, ADMIN & MODERATOR)
router.get(
  '/overview',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (_req: AuthRequest, res) => {
    try {
      const now = Date.now();
      const oneDayAgo = new Date(now - 86400000);
      const sevenDaysAgo = new Date(now - 7 * 86400000);
      const thirtyDaysAgo = new Date(now - 30 * 86400000);

      const [
        usersRow,
        active24hRow,
        active7dRow,
        active30dRow,
        newUsers7dRow,
        classesRow,
        groupsRow,
        postsRow,
        commentsRow,
        studyRow,
        openTicketsRow,
        pendingReportsRow,
        pushSubsRow,
        emails30dRow,
        openIncidentsRow,
        recentUsers,
        recentStudy,
      ] = await Promise.all([
        db.select({ value: count() }).from(profiles),
        db
          .select({ value: count() })
          .from(profiles)
          .where(and(eq(profiles.status, 'ACTIVE'), gte(profiles.lastActiveAt, oneDayAgo))),
        db
          .select({ value: count() })
          .from(profiles)
          .where(and(eq(profiles.status, 'ACTIVE'), gte(profiles.lastActiveAt, sevenDaysAgo))),
        db
          .select({ value: count() })
          .from(profiles)
          .where(and(eq(profiles.status, 'ACTIVE'), gte(profiles.lastActiveAt, thirtyDaysAgo))),
        db
          .select({ value: count() })
          .from(profiles)
          .where(gte(profiles.createdAt, sevenDaysAgo)),
        db.select({ value: count() }).from(classes),
        db.select({ value: count() }).from(studyGroups),
        db.select({ value: count() }).from(posts).where(eq(posts.isDeleted, false)),
        db.select({ value: count() }).from(postComments),
        db
          .select({
            seconds: sql<number>`COALESCE(SUM(${studySessions.durationSeconds}), 0)`,
          })
          .from(studySessions)
          .where(eq(studySessions.status, 'COMPLETED')),
        db
          .select({ value: count() })
          .from(supportTickets)
          .where(or(eq(supportTickets.status, 'OPEN'), eq(supportTickets.status, 'IN_REVIEW'))),
        db
          .select({ value: count() })
          .from(reports)
          .where(or(eq(reports.status, 'PENDING'), eq(reports.status, 'IN_REVIEW'))),
        db
          .select({ value: count() })
          .from(pushSubscriptions)
          .where(eq(pushSubscriptions.isActive, true)),
        db
          .select({ value: count() })
          .from(emailLogs)
          .where(and(eq(emailLogs.status, 'SENT'), gte(emailLogs.createdAt, thirtyDaysAgo))),
        db
          .select({ value: count() })
          .from(systemIncidents)
          .where(eq(systemIncidents.status, 'OPEN')),
        db
          .select({ createdAt: profiles.createdAt })
          .from(profiles)
          .where(gte(profiles.createdAt, new Date(now - 14 * 86400000))),
        db
          .select({ startedAt: studySessions.startedAt, durationSeconds: studySessions.durationSeconds })
          .from(studySessions)
          .where(
            and(
              eq(studySessions.status, 'COMPLETED'),
              gte(studySessions.startedAt, new Date(now - 14 * 86400000))
            )
          ),
      ]);

      const dailyTrendMap = new Map<
        string,
        { date: string; label: string; registrations: number; studyMinutes: number }
      >();
      for (let i = 13; i >= 0; i--) {
        const d = new Date(now - i * 86400000);
        const key = d.toISOString().slice(0, 10);
        dailyTrendMap.set(key, {
          date: key,
          label: d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' }),
          registrations: 0,
          studyMinutes: 0,
        });
      }
      for (const u of recentUsers) {
        const key = new Date(u.createdAt).toISOString().slice(0, 10);
        const bucket = dailyTrendMap.get(key);
        if (bucket) bucket.registrations += 1;
      }
      for (const s of recentStudy) {
        const key = new Date(s.startedAt).toISOString().slice(0, 10);
        const bucket = dailyTrendMap.get(key);
        if (bucket) bucket.studyMinutes += Math.round((s.durationSeconds || 0) / 60);
      }

      res.json({
        metrics: {
          totalUsers: Number(usersRow[0]?.value || 0),
          activeUsers24h: Number(active24hRow[0]?.value || 0),
          activeUsers7d: Number(active7dRow[0]?.value || 0),
          activeUsers30d: Number(active30dRow[0]?.value || 0),
          newUsers7d: Number(newUsers7dRow[0]?.value || 0),
          totalClasses: Number(classesRow[0]?.value || 0),
          totalGroups: Number(groupsRow[0]?.value || 0),
          totalPosts: Number(postsRow[0]?.value || 0),
          totalComments: Number(commentsRow[0]?.value || 0),
          totalStudyMinutes: Math.round(Number(studyRow[0]?.seconds || 0) / 60),
          openTickets: Number(openTicketsRow[0]?.value || 0),
          pendingReports: Number(pendingReportsRow[0]?.value || 0),
          pushSubscriptionsActive: Number(pushSubsRow[0]?.value || 0),
          emailsSent30d: Number(emails30dRow[0]?.value || 0),
          openIncidents: Number(openIncidentsRow[0]?.value || 0),
        },
        trend14d: Array.from(dailyTrendMap.values()),
      });
    } catch (error) {
      console.error('GET /admin/overview error:', error);
      res.status(500).json({ error: 'No se pudieron obtener las estadísticas globales.' });
    }
  }
);

// 2. User Management (search + filters by role, status, registration dates)
router.get(
  '/users',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const roleFilter = String(req.query.role || 'ALL').toUpperCase();
      const statusFilter = String(req.query.status || 'ALL').toUpperCase();
      const from = req.query.from ? new Date(String(req.query.from)) : null;
      const to = req.query.to ? new Date(String(req.query.to)) : null;

      const conditions = [];
      if (q) {
        conditions.push(
          or(
            ilike(profiles.email, `%${q}%`),
            ilike(profiles.username, `%${q}%`),
            ilike(profiles.displayName, `%${q}%`)
          )
        );
      }
      if (['STUDENT', 'MODERATOR', 'ADMIN', 'SUPERADMIN'].includes(roleFilter)) {
        conditions.push(eq(profiles.role, roleFilter));
      }
      if (['ACTIVE', 'SUSPENDED', 'BLOCKED', 'PENDING_VERIFICATION'].includes(statusFilter)) {
        conditions.push(eq(profiles.status, statusFilter));
      }
      if (from && !Number.isNaN(from.getTime())) {
        conditions.push(gte(profiles.createdAt, from));
      }
      if (to && !Number.isNaN(to.getTime())) {
        to.setHours(23, 59, 59, 999);
        conditions.push(lte(profiles.createdAt, to));
      }

      const rows = await db
        .select({
          id: profiles.id,
          email: profiles.email,
          emailVerified: profiles.emailVerified,
          username: profiles.username,
          displayName: profiles.displayName,
          educationLevel: profiles.educationLevel,
          course: profiles.course,
          role: profiles.role,
          status: profiles.status,
          statusReason: profiles.statusReason,
          suspendedUntil: profiles.suspendedUntil,
          blockedAt: profiles.blockedAt,
          onboardingCompleted: profiles.onboardingCompleted,
          xp: profiles.xp,
          level: profiles.level,
          streakDays: profiles.streakDays,
          createdAt: profiles.createdAt,
          lastActiveAt: profiles.lastActiveAt,
        })
        .from(profiles)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(profiles.createdAt))
        .limit(150);

      res.json({ users: rows });
    } catch (error) {
      console.error('GET /admin/users error:', error);
      res.status(500).json({ error: 'No se pudo obtener el listado de usuarios.' });
    }
  }
);

router.get(
  '/users/:id/audit',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const targetId = req.params.id;
      const [user] = await db
        .select({
          id: profiles.id,
          email: profiles.email,
          emailVerified: profiles.emailVerified,
          username: profiles.username,
          displayName: profiles.displayName,
          educationLevel: profiles.educationLevel,
          course: profiles.course,
          role: profiles.role,
          status: profiles.status,
          statusReason: profiles.statusReason,
          suspendedUntil: profiles.suspendedUntil,
          blockedAt: profiles.blockedAt,
          onboardingCompleted: profiles.onboardingCompleted,
          xp: profiles.xp,
          level: profiles.level,
          streakDays: profiles.streakDays,
          createdAt: profiles.createdAt,
          lastActiveAt: profiles.lastActiveAt,
        })
        .from(profiles)
        .where(eq(profiles.id, targetId))
        .limit(1);

      if (!user) return res.status(404).json({ error: 'Usuario no encontrado.' });

      const [modHistory, adminHistory, classesCount, groupsCount] = await Promise.all([
        db
          .select({
            id: moderationActions.id,
            actionType: moderationActions.actionType,
            reason: moderationActions.reason,
            createdAt: moderationActions.createdAt,
            moderatorName: profiles.displayName,
          })
          .from(moderationActions)
          .innerJoin(profiles, eq(moderationActions.moderatorId, profiles.id))
          .where(eq(moderationActions.targetUserId, targetId))
          .orderBy(desc(moderationActions.createdAt))
          .limit(20),
        isAdminRole(req.profile!.role)
          ? db
              .select({
                id: adminLogs.id,
                action: adminLogs.action,
                result: adminLogs.result,
                metadata: adminLogs.metadata,
                createdAt: adminLogs.createdAt,
                actorName: profiles.displayName,
              })
              .from(adminLogs)
              .innerJoin(profiles, eq(adminLogs.actorId, profiles.id))
              .where(eq(adminLogs.targetId, targetId))
              .orderBy(desc(adminLogs.createdAt))
              .limit(20)
          : Promise.resolve([]),
        db.select({ value: count() }).from(classMembers).where(eq(classMembers.userId, targetId)),
        db.select({ value: count() }).from(groupMembers).where(eq(groupMembers.userId, targetId)),
      ]);

      res.json({
        user,
        stats: {
          classesCount: Number(classesCount[0]?.value || 0),
          groupsCount: Number(groupsCount[0]?.value || 0),
        },
        moderationHistory: modHistory,
        adminHistory,
      });
    } catch (error) {
      console.error('GET /admin/users/:id/audit error:', error);
      res.status(500).json({ error: 'No se pudo cargar el historial del usuario.' });
    }
  }
);

// Comprehensive User Dossier (Ficha Integral de Usuario)
router.get(
  '/users/:id/dossier',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const targetId = req.params.id;
      const [user] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.id, targetId))
        .limit(1);

      if (!user) return res.status(404).json({ error: 'Usuario no encontrado.' });

      // Compute age & tier
      const ageInfo = computeAgeTier(user.birthDate);

      // Latest guardian auth (if minor or exists)
      const [guardianAuth] = await db
        .select()
        .from(guardianAuthorizations)
        .where(eq(guardianAuthorizations.minorUserId, targetId))
        .orderBy(desc(guardianAuthorizations.createdAt))
        .limit(1);

      // User legal acceptances
      const acceptances = await db
        .select({
          id: userAcceptances.id,
          documentSlug: userAcceptances.documentSlug,
          versionId: userAcceptances.versionId,
          versionLabel: userAcceptances.versionLabel,
          acceptedAt: userAcceptances.acceptedAt,
          acceptanceType: userAcceptances.acceptanceType,
          metadata: userAcceptances.metadata,
        })
        .from(userAcceptances)
        .where(eq(userAcceptances.userId, targetId))
        .orderBy(desc(userAcceptances.acceptedAt))
        .limit(25);

      // Deletion request
      const [deletionReq] = await db
        .select()
        .from(accountDeletionRequests)
        .where(eq(accountDeletionRequests.userId, targetId))
        .orderBy(desc(accountDeletionRequests.requestedAt))
        .limit(1);

      // Internal notes
      const notesRows = await db
        .select({
          id: adminUserNotes.id,
          content: adminUserNotes.content,
          category: adminUserNotes.category,
          visibility: adminUserNotes.visibility,
          createdAt: adminUserNotes.createdAt,
          updatedAt: adminUserNotes.updatedAt,
          authorId: adminUserNotes.authorId,
          authorName: profiles.displayName,
          authorRole: profiles.role,
        })
        .from(adminUserNotes)
        .innerJoin(profiles, eq(adminUserNotes.authorId, profiles.id))
        .where(eq(adminUserNotes.userId, targetId))
        .orderBy(desc(adminUserNotes.createdAt))
        .limit(30);

      // Activity counts
      const [
        classesCount,
        groupsCount,
        tasksCount,
        notesCount,
        subjectsCount,
        postsCount,
        commentsCount,
        studyCount,
        studyMinutesRow,
      ] = await Promise.all([
        db.select({ value: count() }).from(classMembers).where(eq(classMembers.userId, targetId)),
        db.select({ value: count() }).from(groupMembers).where(eq(groupMembers.userId, targetId)),
        db.select({ value: count() }).from(tasks).where(eq(tasks.userId, targetId)),
        db.select({ value: count() }).from(notes).where(eq(notes.userId, targetId)),
        db.select({ value: count() }).from(subjects).where(eq(subjects.userId, targetId)),
        db.select({ value: count() }).from(posts).where(eq(posts.authorId, targetId)),
        db.select({ value: count() }).from(postComments).where(eq(postComments.authorId, targetId)),
        db.select({ value: count() }).from(studySessions).where(eq(studySessions.userId, targetId)),
        db
          .select({ total: sql<number>`ROUND(COALESCE(SUM(${studySessions.durationSeconds}), 0) / 60.0)` })
          .from(studySessions)
          .where(eq(studySessions.userId, targetId)),
      ]);

      // Recent activities (5 tasks, 5 posts, 5 study sessions)
      const [recentTasks, recentPosts, recentSessions] = await Promise.all([
        db
          .select({ id: tasks.id, title: tasks.title, status: tasks.status, createdAt: tasks.createdAt })
          .from(tasks)
          .where(eq(tasks.userId, targetId))
          .orderBy(desc(tasks.createdAt))
          .limit(5),
        db
          .select({ id: posts.id, content: posts.content, createdAt: posts.createdAt })
          .from(posts)
          .where(eq(posts.authorId, targetId))
          .orderBy(desc(posts.createdAt))
          .limit(5),
        db
          .select({
            id: studySessions.id,
            durationMinutes: sql<number>`ROUND(COALESCE(${studySessions.durationSeconds}, 0) / 60.0)`,
            startedAt: studySessions.startedAt,
          })
          .from(studySessions)
          .where(eq(studySessions.userId, targetId))
          .orderBy(desc(studySessions.startedAt))
          .limit(5),
      ]);

      // Moderation history
      const modHistory = await db
        .select({
          id: moderationActions.id,
          actionType: moderationActions.actionType,
          reason: moderationActions.reason,
          createdAt: moderationActions.createdAt,
          moderatorName: profiles.displayName,
        })
        .from(moderationActions)
        .innerJoin(profiles, eq(moderationActions.moderatorId, profiles.id))
        .where(eq(moderationActions.targetUserId, targetId))
        .orderBy(desc(moderationActions.createdAt))
        .limit(20);

      // Admin audit history
      const adminHistory = isAdminRole(req.profile!.role)
        ? await db
            .select({
              id: adminLogs.id,
              action: adminLogs.action,
              result: adminLogs.result,
              metadata: adminLogs.metadata,
              createdAt: adminLogs.createdAt,
              actorName: profiles.displayName,
            })
            .from(adminLogs)
            .innerJoin(profiles, eq(adminLogs.actorId, profiles.id))
            .where(eq(adminLogs.targetId, targetId))
            .orderBy(desc(adminLogs.createdAt))
            .limit(20)
        : [];

      res.json({
        user: {
          id: user.id,
          email: user.email,
          emailVerified: user.emailVerified,
          username: user.username,
          firstName: user.firstName,
          lastName: user.lastName,
          displayName: user.displayName,
          educationLevel: user.educationLevel,
          course: user.course,
          schoolName: user.schoolName,
          role: user.role,
          status: user.status,
          statusReason: user.statusReason,
          suspendedUntil: user.suspendedUntil,
          blockedAt: user.blockedAt,
          onboardingCompleted: user.onboardingCompleted,
          birthDate: user.birthDate,
          calculatedAge: ageInfo.ageYears,
          ageTier: ageInfo.ageTier,
          under14AccessLocked: user.under14AccessLocked,
          privacySettings: user.privacySettings,
          xp: user.xp,
          level: user.level,
          streakDays: user.streakDays,
          createdAt: user.createdAt,
          lastActiveAt: user.lastActiveAt,
        },
        guardianAuth: guardianAuth
          ? (() => {
              const rawReview = String(guardianAuth.adminReviewNotes || '');
              const hasInfoPrefix = rawReview.startsWith('[INFO_REQUIRED] ');
              return {
                ...guardianAuth,
                verificationStatus:
                  guardianAuth.verificationStatus === 'PENDING' && hasInfoPrefix
                    ? 'INFO_REQUIRED'
                    : guardianAuth.verificationStatus,
                adminReviewNotes: hasInfoPrefix
                  ? rawReview.slice('[INFO_REQUIRED] '.length)
                  : rawReview,
              };
            })()
          : null,
        legalAcceptances: acceptances.map((a) => ({
          id: a.id,
          documentSlug: a.documentSlug,
          policyVersionId: a.versionLabel || a.versionId,
          acceptedAt: a.acceptedAt,
          ipAddress: typeof a.metadata?.ipAddress === 'string' ? a.metadata.ipAddress : null,
          consentType: a.acceptanceType,
        })),
        deletionRequest: deletionReq || null,
        internalNotes: notesRows,
        stats: {
          classesCount: Number(classesCount[0]?.value || 0),
          groupsCount: Number(groupsCount[0]?.value || 0),
          tasksCount: Number(tasksCount[0]?.value || 0),
          notesCount: Number(notesCount[0]?.value || 0),
          subjectsCount: Number(subjectsCount[0]?.value || 0),
          postsCount: Number(postsCount[0]?.value || 0),
          commentsCount: Number(commentsCount[0]?.value || 0),
          studySessionsCount: Number(studyCount[0]?.value || 0),
          totalStudyMinutes: Number(studyMinutesRow[0]?.total || 0),
        },
        recentActivity: {
          tasks: recentTasks,
          posts: recentPosts,
          studySessions: recentSessions,
        },
        moderationHistory: modHistory,
        adminHistory,
      });
    } catch (error) {
      console.error('GET /admin/users/:id/dossier error:', error);
      res.status(500).json({ error: 'No se pudo cargar la ficha integral del usuario.' });
    }
  }
);

// User Internal Notes CRUD
router.get(
  '/users/:id/notes',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const targetId = req.params.id;
      const rows = await db
        .select({
          id: adminUserNotes.id,
          userId: adminUserNotes.userId,
          authorId: adminUserNotes.authorId,
          content: adminUserNotes.content,
          category: adminUserNotes.category,
          visibility: adminUserNotes.visibility,
          createdAt: adminUserNotes.createdAt,
          updatedAt: adminUserNotes.updatedAt,
          authorDisplayName: profiles.displayName,
          authorRole: profiles.role,
        })
        .from(adminUserNotes)
        .innerJoin(profiles, eq(adminUserNotes.authorId, profiles.id))
        .where(eq(adminUserNotes.userId, targetId))
        .orderBy(desc(adminUserNotes.createdAt));

      res.json({ notes: rows });
    } catch (error) {
      console.error('GET /admin/users/:id/notes error:', error);
      res.status(500).json({ error: 'No se pudieron obtener las notas internas.' });
    }
  }
);

router.post(
  '/users/:id/notes',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const targetId = req.params.id;
      const content = String(req.body.content || '').trim();
      const category = String(req.body.category || 'GENERAL').toUpperCase();
      if (!content) {
        return res.status(400).json({ error: 'El contenido de la nota interna no puede estar vacío.' });
      }
      const validCategories = ['GENERAL', 'COMPLIANCE', 'MODERATION', 'SUPPORT'];
      const chosenCategory = validCategories.includes(category) ? category : 'GENERAL';

      const [inserted] = await db
        .insert(adminUserNotes)
        .values({
          userId: targetId,
          authorId: req.profile!.id,
          content,
          category: chosenCategory,
          visibility: 'STAFF_ONLY',
        })
        .returning();

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'USER_NOTE_CREATED',
        targetType: 'USER',
        targetId,
        metadata: { noteId: inserted.id, category: chosenCategory },
        req,
      });

      res.json({ note: inserted });
    } catch (error) {
      console.error('POST /admin/users/:id/notes error:', error);
      res.status(500).json({ error: 'No se pudo guardar la nota interna.' });
    }
  }
);

router.patch(
  '/users/:id/notes/:noteId',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const { id: targetId, noteId } = req.params;
      const content = req.body.content !== undefined ? String(req.body.content).trim() : undefined;
      const category = req.body.category ? String(req.body.category).toUpperCase() : undefined;

      const [existing] = await db
        .select()
        .from(adminUserNotes)
        .where(and(eq(adminUserNotes.id, noteId), eq(adminUserNotes.userId, targetId)))
        .limit(1);

      if (!existing) return res.status(404).json({ error: 'Nota interna no encontrada.' });

      if (existing.authorId !== req.profile!.id && !isSuperAdmin(req.profile!.role)) {
        return res.status(403).json({ error: 'Solo el autor o un Superadmin puede editar esta nota.' });
      }

      const updates: Partial<typeof adminUserNotes.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (content !== undefined) updates.content = content;
      if (category && ['GENERAL', 'COMPLIANCE', 'MODERATION', 'SUPPORT'].includes(category)) {
        updates.category = category;
      }

      const [updated] = await db
        .update(adminUserNotes)
        .set(updates)
        .where(eq(adminUserNotes.id, noteId))
        .returning();

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'USER_NOTE_UPDATED',
        targetType: 'USER',
        targetId,
        metadata: { noteId },
        req,
      });

      res.json({ note: updated });
    } catch (error) {
      console.error('PATCH /admin/users/:id/notes/:noteId error:', error);
      res.status(500).json({ error: 'No se pudo actualizar la nota interna.' });
    }
  }
);

router.delete(
  '/users/:id/notes/:noteId',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const { id: targetId, noteId } = req.params;
      const [existing] = await db
        .select()
        .from(adminUserNotes)
        .where(and(eq(adminUserNotes.id, noteId), eq(adminUserNotes.userId, targetId)))
        .limit(1);

      if (!existing) return res.status(404).json({ error: 'Nota interna no encontrada.' });

      if (existing.authorId !== req.profile!.id && !isSuperAdmin(req.profile!.role)) {
        return res.status(403).json({ error: 'Solo el autor o un Superadmin puede eliminar esta nota.' });
      }

      await db.delete(adminUserNotes).where(eq(adminUserNotes.id, noteId));

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'USER_NOTE_DELETED',
        targetType: 'USER',
        targetId,
        metadata: { noteId },
        req,
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /admin/users/:id/notes/:noteId error:', error);
      res.status(500).json({ error: 'No se pudo eliminar la nota interna.' });
    }
  }
);

// Admin Profile Update
router.patch(
  '/users/:id/profile',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const targetId = req.params.id;
      const [target] = await db.select().from(profiles).where(eq(profiles.id, targetId)).limit(1);
      if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });

      const updates: Partial<typeof profiles.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (req.body.displayName !== undefined) {
        updates.displayName = String(req.body.displayName).trim();
      }
      if (req.body.firstName !== undefined) {
        updates.firstName = String(req.body.firstName).trim();
      }
      if (req.body.lastName !== undefined) {
        updates.lastName = String(req.body.lastName).trim();
      }
      if (req.body.educationLevel !== undefined) {
        updates.educationLevel = String(req.body.educationLevel).trim();
      }
      if (req.body.course !== undefined) {
        updates.course = String(req.body.course).trim();
      }
      if (req.body.schoolName !== undefined) {
        updates.schoolName = String(req.body.schoolName).trim();
      }
      if (req.body.username !== undefined) {
        const candidateUsername = String(req.body.username).trim().toLowerCase();
        if (candidateUsername && candidateUsername !== target.username) {
          const [taken] = await db
            .select({ id: profiles.id })
            .from(profiles)
            .where(eq(profiles.username, candidateUsername))
            .limit(1);
          if (taken) {
            return res.status(400).json({ error: 'El nombre de usuario ya está en uso.' });
          }
          updates.username = candidateUsername;
        }
      }

      const [updated] = await db
        .update(profiles)
        .set(updates)
        .where(eq(profiles.id, targetId))
        .returning();

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'USER_PROFILE_UPDATED',
        targetType: 'USER',
        targetId,
        metadata: { fields: Object.keys(updates) },
        req,
      });

      res.json({ user: updated });
    } catch (error) {
      console.error('PATCH /admin/users/:id/profile error:', error);
      res.status(500).json({ error: 'No se pudo actualizar el perfil del usuario.' });
    }
  }
);

// Admin Revoke Sessions
router.post(
  '/users/:id/revoke-sessions',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const targetId = req.params.id;
      const [target] = await db.select().from(profiles).where(eq(profiles.id, targetId)).limit(1);
      if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });

      broadcastToUsers([targetId], {
        type: 'SESSION_REVOKED',
        payload: {
          reason: 'Un administrador ha revocado tus sesiones activas por motivos de seguridad.',
        },
      });

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'USER_SESSIONS_REVOKED',
        targetType: 'USER',
        targetId,
        metadata: { revokedTargetEmail: target.email },
        req,
      });

      res.json({ ok: true, message: 'Sesiones del usuario revocadas con éxito.' });
    } catch (error) {
      console.error('POST /admin/users/:id/revoke-sessions error:', error);
      res.status(500).json({ error: 'No se pudieron revocar las sesiones del usuario.' });
    }
  }
);

router.patch(
  '/users/:id/status',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const targetId = req.params.id;
      const requestedStatus = String(req.body.status || '').toUpperCase();
      if (!['ACTIVE', 'SUSPENDED', 'BLOCKED'].includes(requestedStatus)) {
        return res.status(400).json({ error: 'Estado no válido.' });
      }
      const reason = String(req.body.reason || '').trim();
      const suspendedUntilRaw = req.body.suspendedUntil ? new Date(req.body.suspendedUntil) : null;

      if ((requestedStatus === 'SUSPENDED' || requestedStatus === 'BLOCKED') && !reason) {
        return res.status(400).json({
          error: 'Debes indicar una justificación administrativa o de moderación.',
        });
      }

      if (targetId === req.profile!.id) {
        return res.status(400).json({ error: 'No puedes modificar el estado de tu propia cuenta.' });
      }

      const [target] = await db.select().from(profiles).where(eq(profiles.id, targetId)).limit(1);
      if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });

      const actorIsSuperAdmin = isSuperAdmin(req.profile!.role);
      const actorIsAdmin = isAdminRole(req.profile!.role);

      if (
        (target.role === 'SUPERADMIN' || target.role === 'ADMIN') &&
        !actorIsSuperAdmin
      ) {
        void recordAdminAudit({
          actorId: req.profile!.id,
          actorRole: req.profile!.role,
          action: 'USER_STATUS_DENIED',
          targetType: 'USER',
          targetId,
          result: 'DENIED',
          metadata: { requestedStatus, targetRole: target.role },
          req,
        });
        return res.status(403).json({
          error: 'Solo un SUPERADMIN puede suspender o bloquear cuentas administrativas.',
        });
      }

      if (
        target.role === 'SUPERADMIN' &&
        (requestedStatus === 'SUSPENDED' || requestedStatus === 'BLOCKED')
      ) {
        const [activeSuperAdmins] = await db
          .select({ total: count() })
          .from(profiles)
          .where(and(eq(profiles.role, 'SUPERADMIN'), eq(profiles.status, 'ACTIVE')));
        if (Number(activeSuperAdmins?.total || 0) <= 1) {
          return res.status(400).json({
            error: 'No es posible suspender o bloquear al único Superadministrador activo del sistema.',
          });
        }
      }

      if (target.role === 'MODERATOR' && !actorIsAdmin) {
        return res.status(403).json({
          error: 'Un moderador no puede cambiar el estado de otro moderador.',
        });
      }

      const now = new Date();
      const validSuspendedUntil =
        requestedStatus === 'SUSPENDED' &&
        suspendedUntilRaw &&
        !Number.isNaN(suspendedUntilRaw.getTime()) &&
        suspendedUntilRaw > now
          ? suspendedUntilRaw
          : null;

      const [updated] = await db
        .update(profiles)
        .set({
          status: requestedStatus,
          statusReason: requestedStatus === 'ACTIVE' ? '' : reason,
          suspendedUntil: requestedStatus === 'SUSPENDED' ? validSuspendedUntil : null,
          blockedAt: requestedStatus === 'BLOCKED' ? now : null,
          updatedAt: now,
        })
        .where(eq(profiles.id, targetId))
        .returning();

      const actionType =
        requestedStatus === 'BLOCKED'
          ? 'BLOCK'
          : requestedStatus === 'SUSPENDED'
          ? 'SUSPEND'
          : 'REACTIVATE';

      await db.insert(moderationActions).values({
        moderatorId: req.profile!.id,
        targetUserId: targetId,
        actionType,
        reason: reason || 'Reactivación administrativa',
        metadata: {
          suspendedUntil: validSuspendedUntil?.toISOString() || null,
        },
      });

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: `USER_${requestedStatus}`,
        targetType: 'USER',
        targetId,
        metadata: {
          reason,
          suspendedUntil: validSuspendedUntil?.toISOString() || null,
        },
        req,
      });

      if (requestedStatus === 'ACTIVE') {
        await db.insert(notifications).values({
          userId: targetId,
          type: 'SYSTEM',
          title: 'Cuenta reactivada',
          body: 'Tu cuenta de MyStudent vuelve a estar activa.',
          linkPath: '/dashboard',
        });
      } else {
        void sendEmailNotification({
          userId: targetId,
          templateKey: 'SECURITY_ALERT',
          category: 'SECURITY',
          subject: '[MyStudent] Aviso sobre el estado de tu cuenta',
          title:
            requestedStatus === 'BLOCKED'
              ? 'Tu cuenta ha sido bloqueada'
              : 'Tu cuenta ha sido suspendida temporalmente',
          body: `Motivo registrado por administración: ${reason}${
            validSuspendedUntil
              ? `\nFinalización estimada: ${validSuspendedUntil.toLocaleString('es-ES')}`
              : ''
          }`,
        });
      }

      res.json({ user: updated });
    } catch (error) {
      console.error('PATCH /admin/users/:id/status error:', error);
      res.status(500).json({ error: 'No se pudo actualizar el estado del usuario.' });
    }
  }
);

router.patch(
  '/users/:id/role',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const targetId = req.params.id;
      const role = String(req.body.role || '').toUpperCase();
      if (!['STUDENT', 'MODERATOR', 'ADMIN', 'SUPERADMIN'].includes(role)) {
        return res.status(400).json({ error: 'Rol no válido.' });
      }
      if (targetId === req.profile!.id) {
        return res.status(400).json({ error: 'No puedes modificar tu propio rol.' });
      }

      const [target] = await db.select().from(profiles).where(eq(profiles.id, targetId)).limit(1);
      if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });

      const actorIsSuperAdmin = isSuperAdmin(req.profile!.role);
      const touchesAdminTier =
        ['ADMIN', 'SUPERADMIN'].includes(role) ||
        ['ADMIN', 'SUPERADMIN'].includes(target.role);

      if (touchesAdminTier && !actorIsSuperAdmin) {
        void recordAdminAudit({
          actorId: req.profile!.id,
          actorRole: req.profile!.role,
          action: 'USER_ROLE_CHANGE_DENIED',
          targetType: 'USER',
          targetId,
          result: 'DENIED',
          metadata: { fromRole: target.role, toRole: role },
          req,
        });
        return res.status(403).json({
          error:
            'Solo un SUPERADMIN puede asignar o modificar roles de ADMIN o SUPERADMIN.',
        });
      }

      if (target.role === 'SUPERADMIN' && role !== 'SUPERADMIN') {
        const [superAdminCountRow] = await db
          .select({ total: count() })
          .from(profiles)
          .where(eq(profiles.role, 'SUPERADMIN'));
        if (Number(superAdminCountRow?.total || 0) <= 1) {
          return res.status(400).json({
            error: 'No es posible revocar el rol al único Superadministrador del sistema.',
          });
        }
      }

      const [updated] = await db
        .update(profiles)
        .set({ role, updatedAt: new Date() })
        .where(eq(profiles.id, targetId))
        .returning();

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'USER_ROLE_CHANGED',
        targetType: 'USER',
        targetId,
        metadata: { fromRole: target.role, newRole: role },
        req,
      });

      await db.insert(notifications).values({
        userId: targetId,
        type: 'SYSTEM',
        title: 'Actualización de rol',
        body: `Tu rol en MyStudent ha cambiado a ${role}.`,
        linkPath: '/dashboard',
      });

      void sendEmailNotification({
        userId: targetId,
        templateKey: 'SECURITY_ALERT',
        category: 'SECURITY',
        subject: '[MyStudent] Cambio de permisos en tu cuenta',
        title: 'Tu rol ha sido actualizado',
        body: `Un administrador ha actualizado tu rol en MyStudent de ${target.role} a ${role}.`,
      });

      res.json({ user: updated });
    } catch (error) {
      console.error('PATCH /admin/users/:id/role error:', error);
      res.status(500).json({ error: 'No se pudo cambiar el rol del usuario.' });
    }
  }
);

// 3. Roles & Permissions Matrix (includes safe manual SUPERADMIN SQL instruction)
router.get(
  '/roles-matrix',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (_req: AuthRequest, res) => {
    try {
      const roleRows = await db
        .select({ role: profiles.role, total: count() })
        .from(profiles)
        .groupBy(profiles.role);

      const counts: Record<string, number> = {
        SUPERADMIN: 0,
        ADMIN: 0,
        MODERATOR: 0,
        STUDENT: 0,
      };
      for (const r of roleRows) {
        counts[r.role] = Number(r.total || 0);
      }

      res.json({
        counts,
        hasSuperAdmin: counts.SUPERADMIN > 0,
        manualSuperAdminSql:
          "UPDATE public.profiles SET role = 'SUPERADMIN' WHERE email = 'tu-correo@ejemplo.com';",
        roles: [
          {
            role: 'SUPERADMIN',
            title: 'Superadministrador',
            description:
              'Control total de seguridad, gestión de administradores, modo mantenimiento, integraciones y auditoría completa.',
            permissions: [
              'Asignar y revocar roles ADMIN y SUPERADMIN',
              'Activar/desactivar modo mantenimiento y políticas de seguridad',
              'Acceso completo al historial de auditoría y contexto técnico',
              'Todas las capacidades de administración, analíticas y moderación',
            ],
          },
          {
            role: 'ADMIN',
            title: 'Administrador',
            description:
              'Gestión operativa de la plataforma, soporte, analíticas globales, notificaciones y moderación avanzada.',
            permissions: [
              'Ver y exportar Analíticas globales de la plataforma',
              'Gestionar estudiantes y asignar/revocar rol MODERATOR',
              'Supervisar clases, grupos, temporadas y notificaciones masivas',
              'Consultar estado del sistema y documentación de backups',
            ],
          },
          {
            role: 'MODERATOR',
            title: 'Moderador',
            description:
              'Seguridad de la comunidad, resolución de reportes públicos y soporte inicial sin acceso a datos privados ni configuración crítica.',
            permissions: [
              'Revisar reportes y moderar publicaciones o comentarios públicos',
              'Suspender o reactivar cuentas de estudiantes con justificación',
              'Responder tickets de soporte y mensajes de contacto',
              'Sin acceso a mensajes privados (DM), apuntes privados ni ajustes del sistema',
            ],
          },
          {
            role: 'STUDENT',
            title: 'Estudiante',
            description:
              'Acceso estándar a todas las herramientas académicas, estudio, horario, comunidad, clases y gamificación.',
            permissions: [
              'Gestión privada de asignaturas, deberes, exámenes, notas y apuntes',
              'Participación en clases, grupos, retos y muro de comunidad',
              'Control granular de sus preferencias de notificaciones Push/Email y exportación de sus datos',
            ],
          },
        ],
      });
    } catch (error) {
      console.error('GET /admin/roles-matrix error:', error);
      res.status(500).json({ error: 'No se pudo cargar la matriz de roles.' });
    }
  }
);

// 4. Moderation Reports & History (Zero access to private DMs or private notes!)
router.get(
  '/reports',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const statusFilter = String(req.query.status || 'ALL').toUpperCase();
      const priorityFilter = String(req.query.priority || 'ALL').toUpperCase();

      const conditions = [];
      if (['PENDING', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'].includes(statusFilter)) {
        conditions.push(eq(reports.status, statusFilter));
      }
      if (['LOW', 'MEDIUM', 'HIGH'].includes(priorityFilter)) {
        conditions.push(eq(reports.priority, priorityFilter));
      }

      const [rows, actions] = await Promise.all([
        db
          .select({
            id: reports.id,
            reporterId: reports.reporterId,
            targetType: reports.targetType,
            targetId: reports.targetId,
            reason: reports.reason,
            details: reports.details,
            status: reports.status,
            priority: reports.priority,
            resolutionNote: reports.resolutionNote,
            createdAt: reports.createdAt,
            reporterName: profiles.displayName,
          })
          .from(reports)
          .innerJoin(profiles, eq(reports.reporterId, profiles.id))
          .where(conditions.length > 0 ? and(...conditions) : undefined)
          .orderBy(desc(reports.createdAt))
          .limit(100),
        db
          .select({
            id: moderationActions.id,
            actionType: moderationActions.actionType,
            reason: moderationActions.reason,
            targetUserId: moderationActions.targetUserId,
            createdAt: moderationActions.createdAt,
            moderatorName: profiles.displayName,
          })
          .from(moderationActions)
          .innerJoin(profiles, eq(moderationActions.moderatorId, profiles.id))
          .orderBy(desc(moderationActions.createdAt))
          .limit(60),
      ]);

      // Resolve safe target previews for public/community entities only (never DMs or private notes)
      const postIds = rows.filter((r) => r.targetType === 'POST').map((r) => r.targetId);
      const commentIds = rows.filter((r) => r.targetType === 'COMMENT').map((r) => r.targetId);
      const userIds = rows.filter((r) => r.targetType === 'USER').map((r) => r.targetId);
      const classIds = rows.filter((r) => r.targetType === 'CLASS').map((r) => r.targetId);
      const groupIds = rows.filter((r) => r.targetType === 'GROUP').map((r) => r.targetId);
      const studyRoomIds = rows.filter((r) => r.targetType === 'STUDY_ROOM').map((r) => r.targetId);
      const studyRoomMsgIds = rows
        .filter((r) => r.targetType === 'STUDY_ROOM_MESSAGE')
        .map((r) => r.targetId);
      const studyRoomMatIds = rows
        .filter((r) => r.targetType === 'STUDY_ROOM_MATERIAL')
        .map((r) => r.targetId);
      const srReady =
        studyRoomIds.length > 0 || studyRoomMsgIds.length > 0 || studyRoomMatIds.length > 0
          ? await isStudyRoomsSchemaReady()
          : false;

      const [
        postRows,
        commentRows,
        targetUsers,
        classRows,
        groupRows,
        srRows,
        srMsgRows,
        srMatRows,
      ] = await Promise.all([
        postIds.length > 0
          ? db
              .select({ id: posts.id, content: posts.content, isDeleted: posts.isDeleted })
              .from(posts)
              .where(inArray(posts.id, postIds))
          : Promise.resolve([]),
        commentIds.length > 0
          ? db
              .select({ id: postComments.id, content: postComments.content })
              .from(postComments)
              .where(inArray(postComments.id, commentIds))
          : Promise.resolve([]),
        userIds.length > 0
          ? db
              .select({
                id: profiles.id,
                displayName: profiles.displayName,
                username: profiles.username,
                status: profiles.status,
              })
              .from(profiles)
              .where(inArray(profiles.id, userIds))
          : Promise.resolve([]),
        classIds.length > 0
          ? db.select({ id: classes.id, name: classes.name }).from(classes).where(inArray(classes.id, classIds))
          : Promise.resolve([]),
        groupIds.length > 0
          ? db.select({ id: studyGroups.id, name: studyGroups.name }).from(studyGroups).where(inArray(studyGroups.id, groupIds))
          : Promise.resolve([]),
        srReady && studyRoomIds.length > 0
          ? db
              .select({
                id: studyRooms.id,
                name: studyRooms.name,
                visibility: studyRooms.visibility,
                status: studyRooms.status,
              })
              .from(studyRooms)
              .where(inArray(studyRooms.id, studyRoomIds))
          : Promise.resolve([]),
        srReady && studyRoomMsgIds.length > 0
          ? db
              .select({
                id: studyRoomMessages.id,
                content: studyRoomMessages.content,
                isDeleted: studyRoomMessages.isDeleted,
              })
              .from(studyRoomMessages)
              .where(inArray(studyRoomMessages.id, studyRoomMsgIds))
          : Promise.resolve([]),
        srReady && studyRoomMatIds.length > 0
          ? db
              .select({ id: studyRoomMaterials.id, title: studyRoomMaterials.title, fileName: studyRoomMaterials.fileName })
              .from(studyRoomMaterials)
              .where(inArray(studyRoomMaterials.id, studyRoomMatIds))
          : Promise.resolve([]),
      ]);

      const postMap = new Map(postRows.map((p) => [p.id, p]));
      const commentMap = new Map(commentRows.map((c) => [c.id, c]));
      const userMap = new Map(targetUsers.map((u) => [u.id, u]));
      const classMap = new Map(classRows.map((c) => [c.id, c]));
      const groupMap = new Map(groupRows.map((g) => [g.id, g]));
      const srMap = new Map(srRows.map((s) => [s.id, s]));
      const srMsgMap = new Map(srMsgRows.map((m) => [m.id, m]));
      const srMatMap = new Map(srMatRows.map((m) => [m.id, m]));

      const enriched = rows.map((r) => {
        let targetPreview = '';
        if (r.targetType === 'POST') {
          const p = postMap.get(r.targetId);
          targetPreview = p ? (p.isDeleted ? '[Publicación eliminada]' : p.content.slice(0, 140)) : 'Publicación no disponible';
        } else if (r.targetType === 'COMMENT') {
          const c = commentMap.get(r.targetId);
          targetPreview = c ? c.content.slice(0, 140) : '[Comentario eliminado]';
        } else if (r.targetType === 'USER') {
          const u = userMap.get(r.targetId);
          targetPreview = u ? `${u.displayName} (@${u.username || 'sin_usuario'}) · ${u.status}` : 'Usuario';
        } else if (r.targetType === 'CLASS') {
          targetPreview = classMap.get(r.targetId)?.name || 'Clase';
        } else if (r.targetType === 'GROUP') {
          targetPreview = groupMap.get(r.targetId)?.name || 'Grupo';
        } else if (r.targetType === 'STUDY_ROOM') {
          const sr = srMap.get(r.targetId);
          targetPreview = sr
            ? sr.visibility === 'PRIVATE'
              ? `Sala privada (${sr.status})`
              : `${sr.name} · ${sr.status}`
            : 'Sala de estudio';
        } else if (r.targetType === 'STUDY_ROOM_MESSAGE') {
          const sm = srMsgMap.get(r.targetId);
          targetPreview = sm ? (sm.isDeleted ? '[Mensaje eliminado]' : sm.content.slice(0, 140)) : 'Mensaje de sala no disponible';
        } else if (r.targetType === 'STUDY_ROOM_MATERIAL') {
          const mat = srMatMap.get(r.targetId);
          targetPreview = mat ? `${mat.title || mat.fileName}` : 'Material de sala eliminado o no disponible';
        } else if (r.targetType === 'CONVERSATION' || r.targetType === 'MESSAGE') {
          targetPreview = 'Contenido privado protegido (solo metadatos del reporte)';
        }
        return { ...r, targetPreview };
      });

      res.json({ reports: enriched, actions });
    } catch (error) {
      console.error('GET /admin/reports error:', error);
      res.status(500).json({ error: 'No se pudieron obtener los reportes.' });
    }
  }
);

router.patch(
  '/reports/:id',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const status = ['PENDING', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'].includes(req.body.status)
        ? req.body.status
        : 'RESOLVED';
      const priority = ['LOW', 'MEDIUM', 'HIGH'].includes(String(req.body.priority || '').toUpperCase())
        ? String(req.body.priority).toUpperCase()
        : undefined;
      const resolutionNote = String(req.body.resolutionNote || '').trim();
      const moderationAction = String(req.body.moderationAction || '').toUpperCase();

      const [existing] = await db
        .select()
        .from(reports)
        .where(eq(reports.id, req.params.id))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Reporte no encontrado.' });

      let targetAuthorId: string | null = existing.targetType === 'USER' ? existing.targetId : null;
      let actionType = status === 'DISMISSED' ? 'DISMISS' : 'WARNING';

      if (moderationAction === 'DELETE_POST' && existing.targetType === 'POST') {
        const [p] = await db
          .update(posts)
          .set({ isDeleted: true, updatedAt: new Date() })
          .where(eq(posts.id, existing.targetId))
          .returning();
        if (p) targetAuthorId = p.authorId;
        actionType = 'DELETE_POST';
      } else if (moderationAction === 'DELETE_COMMENT' && existing.targetType === 'COMMENT') {
        const [c] = await db
          .delete(postComments)
          .where(eq(postComments.id, existing.targetId))
          .returning();
        if (c) targetAuthorId = c.authorId;
        actionType = 'DELETE_COMMENT';
      } else if (moderationAction === 'DISABLE_ROOM' && existing.targetType === 'STUDY_ROOM') {
        if (await isStudyRoomsSchemaReady()) {
          const [sr] = await db
            .update(studyRooms)
            .set({ status: 'DISABLED', lockNewJoins: true, updatedAt: new Date() })
            .where(eq(studyRooms.id, existing.targetId))
            .returning();
          if (sr) {
            targetAuthorId = sr.creatorId;
            broadcastToRoom(sr.id, {
              type: 'room:moderated',
              payload: { roomId: sr.id, status: 'DISABLED', note: resolutionNote },
            });
          }
          actionType = 'DISABLE_ROOM';
        }
      } else if (
        moderationAction === 'DELETE_ROOM_MESSAGE' &&
        existing.targetType === 'STUDY_ROOM_MESSAGE'
      ) {
        if (await isStudyRoomsSchemaReady()) {
          const [sm] = await db
            .update(studyRoomMessages)
            .set({ isDeleted: true, content: '[Mensaje retirado por moderación]' })
            .where(eq(studyRoomMessages.id, existing.targetId))
            .returning();
          if (sm) {
            targetAuthorId = sm.senderId;
            broadcastToRoom(sm.roomId, {
              type: 'room:chat:deleted',
              payload: { roomId: sm.roomId, messageId: sm.id },
            });
          }
          actionType = 'DELETE_ROOM_MESSAGE';
        }
      } else if (
        moderationAction === 'DELETE_ROOM_MATERIAL' &&
        existing.targetType === 'STUDY_ROOM_MATERIAL'
      ) {
        if (await isStudyRoomsSchemaReady()) {
          const [mat] = await db
            .delete(studyRoomMaterials)
            .where(eq(studyRoomMaterials.id, existing.targetId))
            .returning();
          if (mat) {
            targetAuthorId = mat.uploadedBy;
            broadcastToRoom(mat.roomId, {
              type: 'room:materials:updated',
              payload: { roomId: mat.roomId, deletedMaterialId: mat.id },
            });
          }
          actionType = 'DELETE_ROOM_MATERIAL';
        }
      }

      const [updated] = await db
        .update(reports)
        .set({
          status,
          ...(priority ? { priority } : {}),
          resolvedBy: req.profile!.id,
          resolutionNote,
          updatedAt: new Date(),
        })
        .where(eq(reports.id, req.params.id))
        .returning();

      await db.insert(moderationActions).values({
        moderatorId: req.profile!.id,
        reportId: updated.id,
        targetUserId: targetAuthorId,
        actionType,
        reason: resolutionNote || `Reporte marcado como ${status}`,
      });

      void recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'REPORT_UPDATED',
        targetType: 'REPORT',
        targetId: updated.id,
        metadata: { status, priority, moderationAction: moderationAction || null },
        req,
      });

      res.json({ report: updated });
    } catch (error) {
      console.error('PATCH /admin/reports/:id error:', error);
      res.status(500).json({ error: 'No se pudo resolver el reporte.' });
    }
  }
);

// 5. Classes & Groups Oversight
router.get(
  '/communities',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const [allClasses, allGroups, cMembers, gMembers] = await Promise.all([
        db
          .select({
            id: classes.id,
            name: classes.name,
            course: classes.course,
            educationLevel: classes.educationLevel,
            ownerName: profiles.displayName,
            createdAt: classes.createdAt,
          })
          .from(classes)
          .innerJoin(profiles, eq(classes.ownerId, profiles.id))
          .where(q ? ilike(classes.name, `%${q}%`) : undefined)
          .orderBy(desc(classes.createdAt)),
        db
          .select({
            id: studyGroups.id,
            name: studyGroups.name,
            description: studyGroups.description,
            ownerName: profiles.displayName,
            createdAt: studyGroups.createdAt,
          })
          .from(studyGroups)
          .innerJoin(profiles, eq(studyGroups.ownerId, profiles.id))
          .where(q ? ilike(studyGroups.name, `%${q}%`) : undefined)
          .orderBy(desc(studyGroups.createdAt)),
        db.select({ classId: classMembers.classId }).from(classMembers),
        db.select({ groupId: groupMembers.groupId }).from(groupMembers),
      ]);

      const cCounts = new Map<string, number>();
      for (const m of cMembers) cCounts.set(m.classId, (cCounts.get(m.classId) || 0) + 1);
      const gCounts = new Map<string, number>();
      for (const m of gMembers) gCounts.set(m.groupId, (gCounts.get(m.groupId) || 0) + 1);

      res.json({
        classes: allClasses.map((c) => ({ ...c, memberCount: cCounts.get(c.id) || 0 })),
        groups: allGroups.map((g) => ({ ...g, memberCount: gCounts.get(g.id) || 0 })),
      });
    } catch (error) {
      console.error('GET /admin/communities error:', error);
      res.status(500).json({ error: 'No se pudieron obtener las clases y grupos.' });
    }
  }
);

router.delete(
  '/communities/:type/:id',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const { type, id } = req.params;
      if (type === 'class') {
        await db.delete(classes).where(eq(classes.id, id));
      } else if (type === 'group') {
        await db.delete(studyGroups).where(eq(studyGroups.id, id));
      } else {
        return res.status(400).json({ error: 'Tipo inválido.' });
      }

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: `DELETED_${type.toUpperCase()}`,
        targetType: type.toUpperCase(),
        targetId: id,
        metadata: {},
        req,
      });

      res.json({ deletedId: id });
    } catch (error) {
      console.error('DELETE /admin/communities error:', error);
      res.status(500).json({ error: 'No se pudo eliminar el recurso.' });
    }
  }
);

// 6. Comprehensive Analytics (Zero PII, aggregated across all 6 domains)
router.get('/analytics', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const analytics = await computeComprehensiveAnalytics({
      range: req.query.range ? String(req.query.range) : '30d',
      startDate: req.query.startDate ? String(req.query.startDate) : undefined,
      endDate: req.query.endDate ? String(req.query.endDate) : undefined,
    });
    res.json({ analytics });
  } catch (error) {
    console.error('GET /admin/analytics error:', error);
    res.status(500).json({ error: 'No se pudieron calcular las analíticas.' });
  }
});

router.get(
  '/analytics/export',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const analytics = await computeComprehensiveAnalytics({
        range: req.query.range ? String(req.query.range) : '30d',
        startDate: req.query.startDate ? String(req.query.startDate) : undefined,
        endDate: req.query.endDate ? String(req.query.endDate) : undefined,
      });
      const csv = formatAnalyticsCsv(analytics);

      void recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'ANALYTICS_EXPORTED_CSV',
        targetType: 'ANALYTICS',
        metadata: { range: analytics.window.preset },
        req,
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="mystudent-analiticas-${analytics.window.preset}.csv"`
      );
      res.send(csv);
    } catch (error) {
      console.error('GET /admin/analytics/export error:', error);
      res.status(500).json({ error: 'No se pudo exportar el CSV de analíticas.' });
    }
  }
);

// 7. Notifications & Email Operations Center
router.get(
  '/notifications/center',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (_req: AuthRequest, res) => {
    try {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000);
      const [
        activePushSubs,
        inactivePushSubs,
        optInUsers,
        deliveries30d,
        recentEmails,
        recentDeliveries,
      ] = await Promise.all([
        db
          .select({ value: count() })
          .from(pushSubscriptions)
          .where(eq(pushSubscriptions.isActive, true)),
        db
          .select({ value: count() })
          .from(pushSubscriptions)
          .where(eq(pushSubscriptions.isActive, false)),
        db
          .select({ value: count() })
          .from(notificationPreferences)
          .where(eq(notificationPreferences.pushEnabled, true)),
        db
          .select({
            channel: notificationDeliveries.channel,
            status: notificationDeliveries.status,
          })
          .from(notificationDeliveries)
          .where(gte(notificationDeliveries.createdAt, thirtyDaysAgo)),
        db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt)).limit(40),
        db
          .select()
          .from(notificationDeliveries)
          .orderBy(desc(notificationDeliveries.createdAt))
          .limit(40),
      ]);

      const stats = {
        activePushSubscriptions: Number(activePushSubs[0]?.value || 0),
        inactivePushSubscriptions: Number(inactivePushSubs[0]?.value || 0),
        pushOptInUsers: Number(optInUsers[0]?.value || 0),
        pushSent30d: deliveries30d.filter((d) => d.channel === 'PUSH' && d.status === 'SENT').length,
        pushFailed30d: deliveries30d.filter((d) => d.channel === 'PUSH' && d.status === 'FAILED').length,
        emailsSent30d: deliveries30d.filter((d) => d.channel === 'EMAIL' && d.status === 'SENT').length,
        emailsFailed30d: deliveries30d.filter((d) => d.channel === 'EMAIL' && d.status === 'FAILED').length,
      };

      res.json({
        pushStatus: getPushServiceStatus(),
        emailStatus: getEmailServiceStatus(),
        stats,
        emailLogs: recentEmails,
        deliveries: recentDeliveries,
        templates: [
          { key: 'VERIFICATION', label: 'Verificación de correo electrónico', category: 'SECURITY' },
          { key: 'PASSWORD_RECOVERY', label: 'Recuperación de contraseña', category: 'SECURITY' },
          { key: 'SECURITY_ALERT', label: 'Alerta de seguridad y cambios de cuenta', category: 'SECURITY' },
          { key: 'INVITATION', label: 'Invitaciones a clases o grupos', category: 'INVITATIONS' },
          { key: 'ACADEMIC_REMINDER', label: 'Recordatorio académico', category: 'ACADEMIC' },
          { key: 'SUPPORT_REPLY', label: 'Respuesta de soporte técnico', category: 'SUPPORT' },
          { key: 'PLATFORM_NOTICE', label: 'Aviso oficial de plataforma', category: 'SYSTEM' },
        ],
      });
    } catch (error) {
      console.error('GET /admin/notifications/center error:', error);
      res.status(500).json({ error: 'No se pudo cargar el centro de notificaciones y correo.' });
    }
  }
);

router.post(
  '/notifications/broadcast',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const title = String(req.body.title || '').trim().slice(0, 120);
      const body = String(req.body.body || '').trim().slice(0, 500);
      const targetGroup = req.body.targetGroup === 'STAFF_ONLY' ? 'STAFF_ONLY' : 'ALL_ACTIVE';
      const sendPush = Boolean(req.body.sendPush);
      const sendEmail = Boolean(req.body.sendEmail);

      if (!title || !body) {
        return res.status(400).json({ error: 'El título y el mensaje del aviso son obligatorios.' });
      }

      const recipients = await db
        .select({ id: profiles.id, role: profiles.role })
        .from(profiles)
        .where(
          targetGroup === 'STAFF_ONLY'
            ? and(
                eq(profiles.status, 'ACTIVE'),
                inArray(profiles.role, ['SUPERADMIN', 'ADMIN', 'MODERATOR'])
              )
            : eq(profiles.status, 'ACTIVE')
        )
        .limit(500);

      if (recipients.length === 0) {
        return res.json({ recipientCount: 0, pushSent: 0, emailsSent: 0 });
      }

      await db.insert(notifications).values(
        recipients.map((r) => ({
          userId: r.id,
          type: 'SYSTEM',
          title,
          body,
          linkPath: '/dashboard',
        }))
      );

      broadcastToUsers(
        recipients.map((r) => r.id),
        { type: 'notification:new', payload: { refresh: true } }
      );

      let pushSent = 0;
      let emailsSent = 0;

      if (sendPush) {
        for (const r of recipients) {
          const pRes = await sendWebPushToUser(r.id, 'SYSTEM', {
            title,
            body,
            url: '/dashboard',
          });
          pushSent += pRes.sent;
        }
      }

      if (sendEmail && getEmailServiceStatus().configured) {
        for (const r of recipients) {
          const eRes = await sendEmailNotification({
            userId: r.id,
            templateKey: 'PLATFORM_NOTICE',
            category: 'SYSTEM',
            subject: `[MyStudent] ${title}`,
            title,
            body,
            ctaLabel: 'Entrar en MyStudent',
          });
          if (eRes.sent) emailsSent += 1;
        }
      }

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'PLATFORM_BROADCAST_SENT',
        targetType: 'NOTIFICATION',
        metadata: {
          title,
          targetGroup,
          recipientCount: recipients.length,
          sendPush,
          pushSent,
          sendEmail,
          emailsSent,
        },
        req,
      });

      res.json({
        recipientCount: recipients.length,
        pushSent,
        emailsSent,
      });
    } catch (error) {
      console.error('POST /admin/notifications/broadcast error:', error);
      res.status(500).json({ error: 'No se pudo enviar el aviso global.' });
    }
  }
);

router.post(
  '/notifications/email/:id/retry',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const outcome = await retryEmailLog(req.params.id);
      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'EMAIL_RETRY',
        targetType: 'EMAIL_LOG',
        targetId: req.params.id,
        result: outcome.ok ? 'SUCCESS' : 'ERROR',
        metadata: { status: outcome.status, error: outcome.error || null },
        req,
      });
      res.json(outcome);
    } catch (error) {
      console.error('POST /admin/notifications/email/:id/retry error:', error);
      res.status(500).json({ error: 'No se pudo reintentar el envío de correo.' });
    }
  }
);

// 8. System Health & Incidents Monitoring
router.get(
  '/system-health',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (_req: AuthRequest, res) => {
    try {
      const pool = getPgPool();
      const dbStart = Date.now();
      let dbOk = false;
      let dbLatencyMs = 0;
      let dbError: string | null = null;
      let migrationsApplied: Array<{ filename: string; applied_at: string }> = [];

      try {
        await pool.query('SELECT 1');
        dbOk = true;
        dbLatencyMs = Date.now() - dbStart;
        const migRes = await pool
          .query<{ filename: string; applied_at: string }>(
            'SELECT filename, applied_at FROM public._mystudent_migrations ORDER BY filename DESC LIMIT 20'
          )
          .catch(() => ({ rows: [] }));
        migrationsApplied = migRes.rows;
      } catch (err) {
        dbError = err instanceof Error ? err.message : 'Error de conexión PostgreSQL';
      }

      const sbPublic = getPublicSupabaseConfig();
      const sbAdmin = getSupabaseAdminClient();
      const pushStatus = getPushServiceStatus();
      const emailStatus = getEmailServiceStatus();

      const [filesStats, incidents] = await Promise.all([
        db
          .select({
            count: count(),
            totalBytes: sql<number>`COALESCE(SUM(${uploadedFiles.sizeBytes}), 0)`,
          })
          .from(uploadedFiles),
        db.select().from(systemIncidents).orderBy(desc(systemIncidents.createdAt)).limit(40),
      ]);

      res.json({
        checkedAt: new Date().toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
        services: {
          database: {
            ok: dbOk,
            provider: getDatabaseProvider(),
            latencyMs: dbLatencyMs,
            error: dbError,
            diagnostics: getSafeDbDiagnostics(),
          },
          supabaseAuth: {
            ok: sbPublic.enabled,
            adminClientReady: Boolean(sbAdmin),
            realtimeMode: sbPublic.enabled ? 'supabase' : 'websocket',
          },
          storage: {
            ok: dbOk,
            filesCount: Number(filesStats[0]?.count || 0),
            totalBytes: Number(filesStats[0]?.totalBytes || 0),
          },
          email: emailStatus,
          webPush: pushStatus,
        },
        migrationsApplied,
        incidents,
      });
    } catch (error) {
      console.error('GET /admin/system-health error:', error);
      res.status(500).json({ error: 'No se pudo comprobar el estado del sistema.' });
    }
  }
);

router.patch(
  '/incidents/:id',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const status = ['OPEN', 'ACKNOWLEDGED', 'RESOLVED'].includes(
        String(req.body.status || '').toUpperCase()
      )
        ? String(req.body.status).toUpperCase()
        : 'RESOLVED';

      const [updated] = await db
        .update(systemIncidents)
        .set({
          status,
          resolvedBy: status === 'RESOLVED' ? req.profile!.id : null,
          resolvedAt: status === 'RESOLVED' ? new Date() : null,
        })
        .where(eq(systemIncidents.id, req.params.id))
        .returning();

      if (!updated) return res.status(404).json({ error: 'Incidencia no encontrada.' });

      void recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'SYSTEM_INCIDENT_UPDATED',
        targetType: 'SYSTEM_INCIDENT',
        targetId: updated.id,
        metadata: { status },
        req,
      });

      res.json({ incident: updated });
    } catch (error) {
      console.error('PATCH /admin/incidents/:id error:', error);
      res.status(500).json({ error: 'No se pudo actualizar la incidencia.' });
    }
  }
);

// 9. Security, RLS Audit & Immutable Audit Logs
router.get('/security', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const pool = getPgPool();
    const viewerIsSuperAdmin = isSuperAdmin(req.profile!.role);

    const [rlsRows, policyRows, triggerRows, rawLogs] = await Promise.all([
      pool
        .query<{ tablename: string; rowsecurity: boolean }>(
          "SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '_mystudent_%' ORDER BY tablename ASC"
        )
        .then((r) => r.rows)
        .catch(() => []),
      pool
        .query<{ tablename: string; policy_count: string }>(
          "SELECT tablename, COUNT(*)::text AS policy_count FROM pg_policies WHERE schemaname = 'public' GROUP BY tablename"
        )
        .then((r) => r.rows)
        .catch(() => []),
      pool
        .query<{ tgname: string }>(
          "SELECT tgname FROM pg_trigger WHERE tgname = 'trg_guard_profile_sensitive_columns'"
        )
        .then((r) => r.rows)
        .catch(() => []),
      db
        .select({
          id: adminLogs.id,
          actorRole: adminLogs.actorRole,
          action: adminLogs.action,
          targetType: adminLogs.targetType,
          targetId: adminLogs.targetId,
          result: adminLogs.result,
          metadata: adminLogs.metadata,
          contextInfo: adminLogs.contextInfo,
          createdAt: adminLogs.createdAt,
          actorName: profiles.displayName,
        })
        .from(adminLogs)
        .innerJoin(profiles, eq(adminLogs.actorId, profiles.id))
        .orderBy(desc(adminLogs.createdAt))
        .limit(80),
    ]);

    const policyMap = new Map(policyRows.map((p) => [p.tablename, Number(p.policy_count || 0)]));
    const rlsTables = rlsRows.map((t) => ({
      tableName: t.tablename,
      rlsEnabled: Boolean(t.rowsecurity),
      policyCount: policyMap.get(t.tablename) || 0,
    }));

    const sensitiveActions = new Set([
      'SETTINGS_UPDATED_CRITICAL',
      'USER_ROLE_CHANGE_DENIED',
      'USER_STATUS_DENIED',
    ]);

    const logs = rawLogs
      .filter((l) => viewerIsSuperAdmin || !sensitiveActions.has(l.action))
      .map((l) => ({
        ...l,
        contextInfo: viewerIsSuperAdmin ? l.contextInfo : {},
      }));

    res.json({
      viewerIsSuperAdmin,
      rlsSummary: {
        totalTables: rlsTables.length,
        protectedTables: rlsTables.filter((t) => t.rlsEnabled).length,
        unprotectedTables: rlsTables.filter((t) => !t.rlsEnabled).map((t) => t.tableName),
        profilePrivilegeTriggerActive: triggerRows.length > 0,
      },
      rlsTables,
      protections: [
        {
          name: 'Row Level Security (RLS) en Supabase',
          active: rlsTables.length > 0 && rlsTables.every((t) => t.rlsEnabled),
          detail: `${rlsTables.filter((t) => t.rlsEnabled).length}/${rlsTables.length} tablas protegidas`,
        },
        {
          name: 'Trigger anti-escalación de privilegios en profiles',
          active: triggerRows.length > 0,
          detail: 'Bloquea cambios de role, status, xp o coins fuera de SUPERADMIN/service_role',
        },
        {
          name: 'Rate limiting en endpoints críticos',
          active: true,
          detail: 'Limitadores activos en invitaciones, onboarding, reportes y mensajes',
        },
        {
          name: 'Privacidad de mensajes directos y apuntes privados',
          active: true,
          detail: 'Los roles MODERATOR y ADMIN no leen chats privados ni notas privadas',
        },
      ],
      logs,
    });
  } catch (error) {
    console.error('GET /admin/security error:', error);
    res.status(500).json({ error: 'No se pudo cargar la auditoría de seguridad.' });
  }
});

// 10. Backups & Recovery (Honest status & procedures — never simulated fake backups)
router.get('/backups', requireRole(['SUPERADMIN', 'ADMIN']), async (_req: AuthRequest, res) => {
  try {
    const pool = getPgPool();
    const [migRows, tableSizeRows] = await Promise.all([
      pool
        .query<{ filename: string; applied_at: string }>(
          'SELECT filename, applied_at FROM public._mystudent_migrations ORDER BY filename ASC'
        )
        .then((r) => r.rows)
        .catch(() => []),
      pool
        .query<{ relname: string; approx_rows: string }>(
          "SELECT relname, n_live_tup::text AS approx_rows FROM pg_stat_user_tables WHERE schemaname = 'public' ORDER BY n_live_tup DESC LIMIT 20"
        )
        .then((r) => r.rows)
        .catch(() => []),
    ]);

    res.json({
      provider: getDatabaseProvider(),
      automatedSnapshotNote:
        'Las copias de seguridad físicas y la recuperación Point-in-Time (PITR) se gestionan directamente desde Supabase Cloud según el plan contratado. MyStudent no simula copias falsas en memoria.',
      migrationsCount: migRows.length,
      migrations: migRows,
      topTables: tableSizeRows.map((t) => ({
        tableName: t.relname,
        approxRows: Number(t.approx_rows || 0),
      })),
      recoveryChecklist: [
        '1. Verificar el estado del proyecto y las copias diarias o PITR en el panel de Supabase (Database > Backups).',
        '2. Exportar periódicamente snapshots lógicos con pg_dump usando la cadena de conexión directa de Supabase.',
        '3. En caso de incidente de esquema, revisar supabase/migrations/ y aplicar solo migraciones incrementales reversibles.',
        '4. Validar que todas las tablas públicas mantienen RLS activado desde Control Center > Seguridad y auditoría.',
      ],
    });
  } catch (error) {
    console.error('GET /admin/backups error:', error);
    res.status(500).json({ error: 'No se pudo cargar la información de copias y recuperación.' });
  }
});

// 11. Platform Global Settings (Granular SUPERADMIN protection for critical settings)
router.get('/settings', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const [settingsRow, logs] = await Promise.all([
      db.select().from(platformSettings).where(eq(platformSettings.key, 'general')).limit(1),
      db
        .select({
          id: adminLogs.id,
          actorRole: adminLogs.actorRole,
          action: adminLogs.action,
          targetType: adminLogs.targetType,
          targetId: adminLogs.targetId,
          result: adminLogs.result,
          metadata: adminLogs.metadata,
          createdAt: adminLogs.createdAt,
          actorName: profiles.displayName,
        })
        .from(adminLogs)
        .innerJoin(profiles, eq(adminLogs.actorId, profiles.id))
        .orderBy(desc(adminLogs.createdAt))
        .limit(40),
    ]);

    res.json({
      settings: mergePlatformSettings(settingsRow[0]?.value),
      viewerIsSuperAdmin: isSuperAdmin(req.profile!.role),
      logs,
    });
  } catch (error) {
    console.error('GET /admin/settings error:', error);
    res.status(500).json({ error: 'No se pudo cargar la configuración.' });
  }
});

router.patch('/settings', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const [existingRow] = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.key, 'general'))
      .limit(1);
    const current = mergePlatformSettings(existingRow?.value);
    const body = req.body || {};
    const actorIsSuperAdmin = isSuperAdmin(req.profile!.role);

    const touchesCritical =
      (body.maintenanceMode !== undefined && Boolean(body.maintenanceMode) !== current.maintenanceMode) ||
      (body.maintenanceMessage !== undefined &&
        String(body.maintenanceMessage) !== current.maintenanceMessage) ||
      (body.securityConfig !== undefined &&
        JSON.stringify(body.securityConfig) !== JSON.stringify(current.securityConfig)) ||
      (body.notificationsConfig !== undefined &&
        JSON.stringify(body.notificationsConfig) !== JSON.stringify(current.notificationsConfig));

    if (touchesCritical && !actorIsSuperAdmin) {
      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'SETTINGS_UPDATED_CRITICAL',
        targetType: 'PLATFORM_SETTINGS',
        targetId: 'general',
        result: 'DENIED',
        metadata: { reason: 'Requiere SUPERADMIN' },
        req,
      });
      return res.status(403).json({
        error:
          'Solo un SUPERADMIN puede activar el modo mantenimiento o modificar parámetros críticos de seguridad y notificaciones globales.',
      });
    }

    const nextValue = {
      platformName:
        body.platformName !== undefined
          ? String(body.platformName).trim().slice(0, 60) || 'MyStudent'
          : current.platformName,
      allowRegistration:
        body.allowRegistration !== undefined
          ? Boolean(body.allowRegistration)
          : current.allowRegistration,
      maintenanceMode:
        actorIsSuperAdmin && body.maintenanceMode !== undefined
          ? Boolean(body.maintenanceMode)
          : current.maintenanceMode,
      maintenanceMessage:
        actorIsSuperAdmin && body.maintenanceMessage !== undefined
          ? String(body.maintenanceMessage).slice(0, 300)
          : current.maintenanceMessage,
      maxUploadSizeMb:
        body.maxUploadSizeMb !== undefined
          ? Math.min(5, Math.max(1, Number(body.maxUploadSizeMb || 2)))
          : current.maxUploadSizeMb,
      defaultLocale:
        body.defaultLocale !== undefined ? String(body.defaultLocale) : current.defaultLocale,
      modulesEnabled: {
        ...current.modulesEnabled,
        ...((body.modulesEnabled as Record<string, boolean>) || {}),
      },
      notificationsConfig: actorIsSuperAdmin
        ? {
            ...current.notificationsConfig,
            ...((body.notificationsConfig as Record<string, boolean>) || {}),
          }
        : current.notificationsConfig,
      securityConfig: actorIsSuperAdmin
        ? {
            ...current.securityConfig,
            ...((body.securityConfig as Record<string, unknown>) || {}),
          }
        : current.securityConfig,
      operationalLimits: {
        ...current.operationalLimits,
        ...((body.operationalLimits as Record<string, number>) || {}),
      },
    };

    const [updated] = await db
      .insert(platformSettings)
      .values({ key: 'general', value: nextValue, updatedBy: req.profile!.id, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: platformSettings.key,
        set: { value: nextValue, updatedBy: req.profile!.id, updatedAt: new Date() },
      })
      .returning();

    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: touchesCritical ? 'SETTINGS_UPDATED_CRITICAL' : 'SETTINGS_UPDATED',
      targetType: 'PLATFORM_SETTINGS',
      targetId: 'general',
      metadata: {
        allowRegistration: nextValue.allowRegistration,
        maintenanceMode: nextValue.maintenanceMode,
        maxUploadSizeMb: nextValue.maxUploadSizeMb,
      },
      req,
    });

    res.json({ settings: updated.value });
  } catch (error) {
    console.error('PATCH /admin/settings error:', error);
    res.status(500).json({ error: 'No se pudo guardar la configuración.' });
  }
});

// Legacy Growth Analytics alias (kept compatible)
router.get(
  '/growth-analytics',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (_req: AuthRequest, res) => {
    try {
      const now = Date.now();
      const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000);
      const sevenDaysAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
      const thirtyDaysAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);

      const [
        allProfilesMeta,
        classesTotalRow,
        classes30dRow,
        groupsTotalRow,
        groups30dRow,
        unifiedInvites,
        classInviteUsesRow,
        groupInviteUsesRow,
        referralRows,
        tasksTotalRow,
        tasksDoneRow,
        studyStatsRow,
        notesTotalRow,
        scheduleTotalRow,
        eventsTotalRow,
        pollsTotalRow,
      ] = await Promise.all([
        db
          .select({
            createdAt: profiles.createdAt,
            lastActiveAt: profiles.lastActiveAt,
            onboardingCompleted: profiles.onboardingCompleted,
            onboardingStep: profiles.onboardingStep,
            status: profiles.status,
          })
          .from(profiles),
        db.select({ value: count() }).from(classes),
        db.select({ value: count() }).from(classes).where(gte(classes.createdAt, thirtyDaysAgo)),
        db.select({ value: count() }).from(studyGroups),
        db.select({ value: count() }).from(studyGroups).where(gte(studyGroups.createdAt, thirtyDaysAgo)),
        db
          .select({ status: invitations.status, useCount: invitations.useCount })
          .from(invitations),
        db.select({ total: sql<number>`COALESCE(SUM(${classInvitations.useCount}), 0)` }).from(classInvitations),
        db.select({ total: sql<number>`COALESCE(SUM(${groupInvitations.useCount}), 0)` }).from(groupInvitations),
        db
          .select({ onboardingCompletedAt: referrals.onboardingCompletedAt })
          .from(referrals),
        db.select({ value: count() }).from(tasks),
        db.select({ value: count() }).from(tasks).where(eq(tasks.status, 'COMPLETED')),
        db
          .select({
            sessionsCount: count(),
            totalSeconds: sql<number>`COALESCE(SUM(${studySessions.durationSeconds}), 0)`,
          })
          .from(studySessions)
          .where(eq(studySessions.status, 'COMPLETED')),
        db.select({ value: count() }).from(notes),
        db.select({ value: count() }).from(classScheduleEntries),
        db.select({ value: count() }).from(communityEvents),
        db.select({ value: count() }).from(polls),
      ]);

      const totalUsers = allProfilesMeta.length;
      const newUsers7d = allProfilesMeta.filter((u) => new Date(u.createdAt) >= sevenDaysAgo).length;
      const newUsers30d = allProfilesMeta.filter((u) => new Date(u.createdAt) >= thirtyDaysAgo).length;

      const activeToday = allProfilesMeta.filter(
        (u) => u.status === 'ACTIVE' && new Date(u.lastActiveAt) >= oneDayAgo
      ).length;
      const active7d = allProfilesMeta.filter(
        (u) => u.status === 'ACTIVE' && new Date(u.lastActiveAt) >= sevenDaysAgo
      ).length;
      const active30d = allProfilesMeta.filter(
        (u) => u.status === 'ACTIVE' && new Date(u.lastActiveAt) >= thirtyDaysAgo
      ).length;

      const d1Eligible = allProfilesMeta.filter((u) => new Date(u.createdAt) <= oneDayAgo);
      const d1Retained = d1Eligible.filter(
        (u) => new Date(u.lastActiveAt).getTime() - new Date(u.createdAt).getTime() >= 24 * 60 * 60 * 1000
      );
      const d7Eligible = allProfilesMeta.filter((u) => new Date(u.createdAt) <= sevenDaysAgo);
      const d7Retained = d7Eligible.filter(
        (u) =>
          new Date(u.lastActiveAt).getTime() - new Date(u.createdAt).getTime() >= 7 * 24 * 60 * 60 * 1000
      );

      const retentionD1Percent =
        d1Eligible.length > 0 ? Math.round((d1Retained.length / d1Eligible.length) * 100) : 0;
      const retentionD7Percent =
        d7Eligible.length > 0 ? Math.round((d7Retained.length / d7Eligible.length) * 100) : 0;

      const onboardingCompletedCount = allProfilesMeta.filter((u) => u.onboardingCompleted).length;
      const onboardingCompletionRate =
        totalUsers > 0 ? Math.round((onboardingCompletedCount / totalUsers) * 100) : 0;

      const dailyMap = new Map<string, number>();
      for (let i = 13; i >= 0; i--) {
        const d = new Date(now - i * 86400000);
        const key = d.toISOString().slice(0, 10);
        dailyMap.set(key, 0);
      }
      for (const u of allProfilesMeta) {
        const key = new Date(u.createdAt).toISOString().slice(0, 10);
        if (dailyMap.has(key)) {
          dailyMap.set(key, (dailyMap.get(key) || 0) + 1);
        }
      }
      const dailyRegistrations = Array.from(dailyMap.entries()).map(([date, cnt]) => ({
        date,
        count: cnt,
      }));

      const funnelLabels = [
        'Perfil básico',
        'Nivel y curso',
        'Asignaturas',
        'Horario',
        'Clase o grupo',
        'Onboarding completado',
      ];
      const onboardingFunnel = funnelLabels.map((label, idx) => {
        const stepNum = idx + 1;
        const reached =
          stepNum === 6
            ? onboardingCompletedCount
            : allProfilesMeta.filter((u) => u.onboardingCompleted || (u.onboardingStep || 1) >= stepNum).length;
        return { step: stepNum, label, usersCount: reached };
      });

      const unifiedUses = unifiedInvites.reduce((acc, i) => acc + (i.useCount || 0), 0);
      const totalInvitationUses =
        unifiedUses + Number(classInviteUsesRow[0]?.total || 0) + Number(groupInviteUsesRow[0]?.total || 0);

      res.json({
        analytics: {
          summary: {
            totalUsers,
            newUsers7d,
            newUsers30d,
            activeToday,
            active7d,
            active30d,
            retentionD1Percent,
            retentionD7Percent,
            onboardingCompletedCount,
            onboardingCompletionRate,
            totalClasses: Number(classesTotalRow[0]?.value || 0),
            classes30d: Number(classes30dRow[0]?.value || 0),
            totalGroups: Number(groupsTotalRow[0]?.value || 0),
            groups30d: Number(groups30dRow[0]?.value || 0),
            totalInvitations: unifiedInvites.length,
            activeInvitations: unifiedInvites.filter((i) => i.status === 'ACTIVE').length,
            totalInvitationUses,
            attributedSignups: referralRows.length,
            referredOnboardingCompleted: referralRows.filter((r) => Boolean(r.onboardingCompletedAt)).length,
          },
          dailyRegistrations,
          onboardingFunnel,
          academicActivity: {
            tasksTotal: Number(tasksTotalRow[0]?.value || 0),
            tasksCompleted: Number(tasksDoneRow[0]?.value || 0),
            studySessionsTotal: Number(studyStatsRow[0]?.sessionsCount || 0),
            totalStudyMinutes: Math.round(Number(studyStatsRow[0]?.totalSeconds || 0) / 60),
            notesTotal: Number(notesTotalRow[0]?.value || 0),
            scheduleEntriesTotal: Number(scheduleTotalRow[0]?.value || 0),
            communityEventsTotal: Number(eventsTotalRow[0]?.value || 0),
            pollsTotal: Number(pollsTotalRow[0]?.value || 0),
          },
        },
      });
    } catch (error) {
      console.error('GET /admin/growth-analytics error:', error);
      res.status(500).json({ error: 'No se pudieron cargar las analíticas de crecimiento.' });
    }
  }
);

// Public landing contact inquiries (SUPERADMIN, ADMIN & MODERATOR)
router.get(
  '/contact-messages',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (_req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(publicContactMessages)
        .orderBy(desc(publicContactMessages.createdAt))
        .limit(100);
      res.json({ messages: rows });
    } catch (error) {
      console.error('GET /admin/contact-messages error:', error);
      res.status(500).json({ error: 'No se pudieron obtener los mensajes de contacto.' });
    }
  }
);

router.patch(
  '/contact-messages/:id',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const status = ['NEW', 'IN_REVIEW', 'RESOLVED'].includes(req.body.status)
        ? req.body.status
        : 'RESOLVED';
      const [updated] = await db
        .update(publicContactMessages)
        .set({ status, resolvedBy: req.profile!.id })
        .where(eq(publicContactMessages.id, req.params.id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Mensaje no encontrado.' });
      res.json({ message: updated });
    } catch (error) {
      console.error('PATCH /admin/contact-messages/:id error:', error);
      res.status(500).json({ error: 'No se pudo actualizar el estado del mensaje.' });
    }
  }
);

// Competitive Seasons Management (SUPERADMIN & ADMIN)
router.get('/seasons', requireRole(['SUPERADMIN', 'ADMIN']), async (_req: AuthRequest, res) => {
  try {
    const [allSeasons, standingsRows] = await Promise.all([
      db.select().from(seasons).orderBy(desc(seasons.createdAt)),
      db.select({ seasonId: seasonStandings.seasonId }).from(seasonStandings),
    ]);

    const counts = new Map<string, number>();
    for (const st of standingsRows) {
      counts.set(st.seasonId, (counts.get(st.seasonId) || 0) + 1);
    }

    res.json({
      seasons: allSeasons.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        status: s.status,
        participantCount: counts.get(s.id) || 0,
      })),
    });
  } catch (error) {
    console.error('GET /admin/seasons error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las temporadas.' });
  }
});

router.post('/seasons', requireRole(['SUPERADMIN', 'ADMIN']), async (req: AuthRequest, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const startsAt = req.body.startsAt ? new Date(req.body.startsAt) : new Date();
    const endsAt = req.body.endsAt ? new Date(req.body.endsAt) : new Date(Date.now() + 30 * 86400000);
    const activateNow = Boolean(req.body.activateNow);

    if (!name) {
      return res.status(400).json({ error: 'El nombre de la temporada es obligatorio.' });
    }
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
      return res.status(400).json({ error: 'Las fechas de inicio y cierre no son válidas.' });
    }

    const [created] = await db
      .insert(seasons)
      .values({
        name,
        description,
        startsAt,
        endsAt,
        status: activateNow ? 'ACTIVE' : 'UPCOMING',
      })
      .returning();

    await recordAdminAudit({
      actorId: req.profile!.id,
      actorRole: req.profile!.role,
      action: 'SEASON_CREATED',
      targetType: 'SEASON',
      targetId: created.id,
      metadata: { name, status: created.status },
      req,
    });

    res.status(201).json({ season: created });
  } catch (error) {
    console.error('POST /admin/seasons error:', error);
    res.status(500).json({ error: 'No se pudo crear la temporada.' });
  }
});

router.patch(
  '/seasons/:id/activate',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const [existing] = await db.select().from(seasons).where(eq(seasons.id, req.params.id)).limit(1);
      if (!existing) return res.status(404).json({ error: 'Temporada no encontrada.' });
      if (existing.status === 'ENDED') {
        return res.status(400).json({ error: 'No se puede activar una temporada ya finalizada.' });
      }

      const [updated] = await db
        .update(seasons)
        .set({ status: 'ACTIVE' })
        .where(eq(seasons.id, req.params.id))
        .returning();

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'SEASON_ACTIVATED',
        targetType: 'SEASON',
        targetId: updated.id,
        metadata: { name: updated.name },
        req,
      });

      res.json({ season: updated });
    } catch (error) {
      console.error('PATCH /admin/seasons/:id/activate error:', error);
      res.status(500).json({ error: 'No se pudo activar la temporada.' });
    }
  }
);

router.post(
  '/seasons/:id/finalize',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const result = await finalizeSeasonById(req.params.id, req.profile!.id);
      res.json({ count: result.count, season: result.season });
    } catch (error) {
      console.error('POST /admin/seasons/:id/finalize error:', error);
      res.status(400).json({
        error: error instanceof Error ? error.message : 'No se pudo finalizar la temporada.',
      });
    }
  }
);

// ==================== ADMIN ANNOUNCEMENTS / NOTICES ====================

router.get(
  '/announcements',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (_req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          id: adminAnnouncements.id,
          title: adminAnnouncements.title,
          message: adminAnnouncements.message,
          category: adminAnnouncements.category,
          priority: adminAnnouncements.priority,
          targetType: adminAnnouncements.targetType,
          targetCriteria: adminAnnouncements.targetCriteria,
          sentAt: adminAnnouncements.sentAt,
          expiresAt: adminAnnouncements.expiresAt,
          createdAt: adminAnnouncements.createdAt,
          authorName: profiles.displayName,
          authorRole: profiles.role,
        })
        .from(adminAnnouncements)
        .leftJoin(profiles, eq(adminAnnouncements.authorId, profiles.id))
        .orderBy(desc(adminAnnouncements.sentAt))
        .limit(50);

      const statsRows = await db
        .select({
          announcementId: adminAnnouncementRecipients.announcementId,
          total: count(),
          readCount: sql<number>`COUNT(CASE WHEN ${adminAnnouncementRecipients.status} = 'READ' THEN 1 END)`,
        })
        .from(adminAnnouncementRecipients)
        .groupBy(adminAnnouncementRecipients.announcementId);

      const statsMap = new Map<string, { total: number; readCount: number }>();
      for (const s of statsRows) {
        statsMap.set(s.announcementId, {
          total: Number(s.total || 0),
          readCount: Number(s.readCount || 0),
        });
      }

      const enriched = rows.map((r) => ({
        ...r,
        stats: statsMap.get(r.id) || { total: 0, readCount: 0 },
      }));

      res.json({ announcements: enriched });
    } catch (error) {
      console.error('GET /admin/announcements error:', error);
      res.status(500).json({ error: 'No se pudieron cargar los avisos administrativos.' });
    }
  }
);

router.post(
  '/announcements',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const title = String(req.body.title || '').trim();
      const message = String(req.body.message || '').trim();
      const category = String(req.body.category || 'SYSTEM').toUpperCase();
      const priority = String(req.body.priority || 'NORMAL').toUpperCase();
      const targetType = String(req.body.targetType || 'ALL').toUpperCase();
      const targetCriteria = (req.body.targetCriteria || {}) as Record<string, unknown>;

      if (!title || !message) {
        return res.status(400).json({ error: 'El título y el mensaje del aviso son obligatorios.' });
      }

      const [announcement] = await db
        .insert(adminAnnouncements)
        .values({
          authorId: req.profile!.id,
          title,
          message,
          category,
          priority,
          targetType,
          targetCriteria,
          sentAt: new Date(),
        })
        .returning();

      let targetUserIds: string[] = [];
      if (targetType === 'SPECIFIC_USERS' && Array.isArray(targetCriteria.userIds)) {
        targetUserIds = targetCriteria.userIds as string[];
      } else if (targetType === 'ROLE' && Array.isArray(targetCriteria.roles)) {
        const matched = await db
          .select({ id: profiles.id })
          .from(profiles)
          .where(inArray(profiles.role, targetCriteria.roles as string[]));
        targetUserIds = matched.map((m) => m.id);
      } else if (targetType === 'AGE_TIER' && Array.isArray(targetCriteria.ageTiers)) {
        const matched = await db
          .select({ id: profiles.id })
          .from(profiles)
          .where(inArray(profiles.ageTier, targetCriteria.ageTiers as string[]));
        targetUserIds = matched.map((m) => m.id);
      } else {
        const allUsers = await db
          .select({ id: profiles.id })
          .from(profiles)
          .where(eq(profiles.status, 'ACTIVE'));
        targetUserIds = allUsers.map((u) => u.id);
      }

      if (targetUserIds.length > 0) {
        const recipientInserts = targetUserIds.map((uid) => ({
          announcementId: announcement.id,
          userId: uid,
          status: 'DELIVERED',
        }));
        for (let i = 0; i < recipientInserts.length; i += 200) {
          await db
            .insert(adminAnnouncementRecipients)
            .values(recipientInserts.slice(i, i + 200))
            .onConflictDoNothing();
        }

        const notifInserts = targetUserIds.map((uid) => ({
          userId: uid,
          type: 'SYSTEM',
          title: `[Aviso ${priority === 'URGENTE' ? 'Urgente' : 'Oficial'}] ${title}`,
          body: message.slice(0, 160),
          linkPath: '/dashboard',
        }));
        for (let i = 0; i < notifInserts.length; i += 200) {
          await db.insert(notifications).values(notifInserts.slice(i, i + 200));
        }

        broadcastToUsers(targetUserIds, {
          type: 'ADMIN_ANNOUNCEMENT_NEW',
          payload: {
            id: announcement.id,
            title,
            priority,
            category,
          },
        });
      }

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'ADMIN_ANNOUNCEMENT_SENT',
        targetType: 'ANNOUNCEMENT',
        targetId: announcement.id,
        metadata: {
          title,
          targetType,
          priority,
          recipientsCount: targetUserIds.length,
        },
        req,
      });

      res.json({ announcement, recipientsCount: targetUserIds.length });
    } catch (error) {
      console.error('POST /admin/announcements error:', error);
      res.status(500).json({ error: 'No se pudo enviar el aviso administrativo.' });
    }
  }
);

router.delete(
  '/announcements/:id',
  requireRole(['SUPERADMIN', 'ADMIN']),
  async (req: AuthRequest, res) => {
    try {
      const announcementId = req.params.id;
      await db.delete(adminAnnouncements).where(eq(adminAnnouncements.id, announcementId));

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'ADMIN_ANNOUNCEMENT_DELETED',
        targetType: 'ANNOUNCEMENT',
        targetId: announcementId,
        req,
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /admin/announcements/:id error:', error);
      res.status(500).json({ error: 'No se pudo eliminar el aviso administrativo.' });
    }
  }
);

// 14. Study Rooms Oversight & Moderation (Zero access to private room chat/materials/messages)
router.get(
  '/study-rooms',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const ready = await isStudyRoomsSchemaReady();
      if (!ready) {
        return res.json({
          schemaReady: false,
          migrationFile: 'supabase/manual_migrations/202601010019_study_rooms.sql',
          summary: { total: 0, active: 0, publicCount: 0, privateCount: 0, paused: 0, disabled: 0, activeParticipants: 0 },
          rooms: [],
        });
      }

      const q = String(req.query.q || '').trim().toLowerCase();
      const visibilityFilter = String(req.query.visibility || 'ALL').toUpperCase();
      const statusFilter = String(req.query.status || 'ALL').toUpperCase();

      const [allRooms, memberRows, reportRows] = await Promise.all([
        db
          .select({
            id: studyRooms.id,
            slug: studyRooms.slug,
            name: studyRooms.name,
            visibility: studyRooms.visibility,
            status: studyRooms.status,
            subjectLabel: studyRooms.subjectLabel,
            topic: studyRooms.topic,
            language: studyRooms.language,
            maxParticipants: studyRooms.maxParticipants,
            lockNewJoins: studyRooms.lockNewJoins,
            allowVoice: studyRooms.allowVoice,
            allowChallenges: studyRooms.allowChallenges,
            creatorId: studyRooms.creatorId,
            creatorName: profiles.displayName,
            creatorUsername: profiles.username,
            lastActivityAt: studyRooms.lastActivityAt,
            createdAt: studyRooms.createdAt,
          })
          .from(studyRooms)
          .innerJoin(profiles, eq(studyRooms.creatorId, profiles.id))
          .orderBy(desc(studyRooms.lastActivityAt))
          .limit(200),
        db
          .select({ roomId: studyRoomMembers.roomId, status: studyRoomMembers.status })
          .from(studyRoomMembers)
          .where(eq(studyRoomMembers.status, 'ACTIVE')),
        db
          .select({ targetId: reports.targetId, status: reports.status })
          .from(reports)
          .where(eq(reports.targetType, 'STUDY_ROOM')),
      ]);

      const memberCounts = new Map<string, number>();
      for (const m of memberRows) {
        memberCounts.set(m.roomId, (memberCounts.get(m.roomId) || 0) + 1);
      }

      const pendingReports = new Map<string, number>();
      for (const r of reportRows) {
        if (r.status === 'PENDING' || r.status === 'IN_REVIEW') {
          pendingReports.set(r.targetId, (pendingReports.get(r.targetId) || 0) + 1);
        }
      }

      const summary = {
        total: allRooms.length,
        active: allRooms.filter((r) => r.status === 'ACTIVE').length,
        publicCount: allRooms.filter((r) => r.visibility === 'PUBLIC').length,
        privateCount: allRooms.filter((r) => r.visibility === 'PRIVATE').length,
        paused: allRooms.filter((r) => r.status === 'PAUSED').length,
        disabled: allRooms.filter((r) => r.status === 'DISABLED').length,
        activeParticipants: memberRows.length,
      };

      const filtered = allRooms
        .filter((r) => {
          if (visibilityFilter !== 'ALL' && r.visibility !== visibilityFilter) return false;
          if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
          if (q) {
            const haystack = `${r.visibility === 'PUBLIC' ? r.name : ''} ${r.subjectLabel} ${r.topic} ${r.creatorName}`.toLowerCase();
            if (!haystack.includes(q)) return false;
          }
          return true;
        })
        .map((r) => ({
          id: r.id,
          slug: r.slug,
          // Preserve privacy of private rooms' internal details; expose only safe moderation metadata
          name: r.visibility === 'PRIVATE' ? `Sala privada #${r.slug.slice(-6).toUpperCase()}` : r.name,
          visibility: r.visibility,
          status: r.status,
          subjectLabel: r.visibility === 'PRIVATE' ? 'Privada' : r.subjectLabel,
          topic: r.visibility === 'PRIVATE' ? '' : r.topic,
          language: r.language,
          maxParticipants: r.maxParticipants,
          lockNewJoins: r.lockNewJoins,
          allowVoice: r.allowVoice,
          allowChallenges: r.allowChallenges,
          creatorName: r.creatorName,
          creatorUsername: r.creatorUsername,
          activeMembersCount: memberCounts.get(r.id) || 0,
          pendingReportsCount: pendingReports.get(r.id) || 0,
          lastActivityAt: r.lastActivityAt.toISOString(),
          createdAt: r.createdAt.toISOString(),
        }));

      res.json({ schemaReady: true, summary, rooms: filtered });
    } catch (error) {
      console.error('GET /admin/study-rooms error:', error);
      res.status(500).json({ error: 'No se pudieron cargar las salas de estudio.' });
    }
  }
);

router.patch(
  '/study-rooms/:id/status',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      if (!(await isStudyRoomsSchemaReady())) {
        return res.status(503).json({ error: 'Migración de Salas de Estudio pendiente.' });
      }
      const nextStatus = String(req.body.status || '').toUpperCase();
      if (!['ACTIVE', 'PAUSED', 'DISABLED'].includes(nextStatus)) {
        return res.status(400).json({ error: 'Estado inválido (ACTIVE, PAUSED o DISABLED).' });
      }
      const note = String(req.body.note || '').trim().slice(0, 400);

      const [updated] = await db
        .update(studyRooms)
        .set({
          status: nextStatus,
          ...(nextStatus === 'DISABLED' ? { lockNewJoins: true } : {}),
          updatedAt: new Date(),
        })
        .where(eq(studyRooms.id, req.params.id))
        .returning();

      if (!updated) {
        return res.status(404).json({ error: 'Sala de estudio no encontrada.' });
      }

      broadcastToRoom(updated.id, {
        type: 'room:moderated',
        payload: { roomId: updated.id, status: updated.status, note },
      });

      await recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: `STUDY_ROOM_${nextStatus}`,
        targetType: 'STUDY_ROOM',
        targetId: updated.id,
        metadata: { status: nextStatus, note },
        req,
      });

      res.json({ room: updated });
    } catch (error) {
      console.error('PATCH /admin/study-rooms/:id/status error:', error);
      res.status(500).json({ error: 'No se pudo actualizar el estado de la sala.' });
    }
  }
);

export default router;
