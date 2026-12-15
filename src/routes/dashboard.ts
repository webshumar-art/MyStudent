import { Router } from 'express';
import { and, asc, count, desc, eq, gte, inArray, ne, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  achievements,
  aiConversations,
  calendarEvents,
  classMembers,
  classScheduleEntries,
  conversationMembers,
  exams,
  friendships,
  grades,
  groupMembers,
  messages,
  missions,
  notes,
  notifications,
  partyRooms,
  profiles,
  reminders,
  studyRoomMembers,
  studyRooms,
  studySessions,
  subjects,
  tasks,
  userAchievements,
  userAudioPreferences,
  userDashboardPreferences,
  userMissions,
  xpTransactions,
} from '../db/schema.ts';
import { requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { calculateLevelInfo, ensureStructuralCatalogs, getPeriodKeys } from '../services/gamification.ts';
import { processDueRemindersForUser } from '../services/reminders.ts';
import { isStudyRoomsSchemaReady } from '../services/studyRooms/studyRoomsSchema.ts';
import { getStudyStatsForUser } from './study.ts';
import {
  getDefaultPreferences,
  sanitizeDashboardPreferences,
  TEMPLATE_MAP,
  type DashboardTemplateId,
} from '../modules/dashboard/widgetRegistry.ts';

const router = Router();

router.get('/', requireAuth, requireOnboarded, async (req: AuthRequest, res) => {
  try {
    await ensureStructuralCatalogs();
    const userId = req.profile!.id;
    await processDueRemindersForUser(userId);

    const rawTz = Number(req.query.tzOffsetMinutes ?? 0);
    const tzOffsetMinutes = Number.isFinite(rawTz) ? Math.max(-840, Math.min(840, rawTz)) : 0;
    const now = new Date();
    const localNow = new Date(now.getTime() - tzOffsetMinutes * 60000);
    const jsDay = localNow.getUTCDay();
    const todayIsoWeekday = jsDay === 0 ? 7 : jsDay;

    const [
      upcomingExams,
      pendingTasks,
      completedTasksCountRow,
      totalTasksCountRow,
      upcomingEvents,
      recentXp,
      allSubjects,
      allGrades,
      myClassesRow,
      myGroupsRow,
      unreadNotifRow,
      activeMissions,
      userMissionRows,
      todayScheduleRows,
      activeStudyRows,
      activeRemindersRow,
      studyStatsResult,
      recentNotesRows,
      recentAiRows,
      acceptedFriendshipsRow,
      pendingFriendsRow,
      recentNotifRows,
      allAchievements,
      unlockedAchievementsRows,
      leaderboardRows,
      audioPrefRows,
      activePartyRoomsRow,
    ] = await Promise.all([
      db
        .select()
        .from(exams)
        .where(and(eq(exams.userId, userId), gte(exams.examDate, now)))
        .orderBy(exams.examDate)
        .limit(5),
      db
        .select()
        .from(tasks)
        .where(and(eq(tasks.userId, userId), ne(tasks.status, 'COMPLETED')))
        .orderBy(tasks.dueDate)
        .limit(6),
      db
        .select({ value: count() })
        .from(tasks)
        .where(and(eq(tasks.userId, userId), eq(tasks.status, 'COMPLETED'))),
      db.select({ value: count() }).from(tasks).where(eq(tasks.userId, userId)),
      db
        .select()
        .from(calendarEvents)
        .where(and(eq(calendarEvents.userId, userId), gte(calendarEvents.startAt, now)))
        .orderBy(calendarEvents.startAt)
        .limit(5),
      db
        .select()
        .from(xpTransactions)
        .where(eq(xpTransactions.userId, userId))
        .orderBy(desc(xpTransactions.createdAt))
        .limit(6),
      db.select().from(subjects).where(eq(subjects.userId, userId)),
      db.select().from(grades).where(eq(grades.userId, userId)),
      db.select({ value: count() }).from(classMembers).where(eq(classMembers.userId, userId)),
      db.select({ value: count() }).from(groupMembers).where(eq(groupMembers.userId, userId)),
      db
        .select({ value: count() })
        .from(notifications)
        .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false))),
      db.select().from(missions).where(eq(missions.isActive, true)),
      db.select().from(userMissions).where(eq(userMissions.userId, userId)),
      db
        .select()
        .from(classScheduleEntries)
        .where(
          and(
            eq(classScheduleEntries.userId, userId),
            eq(classScheduleEntries.dayOfWeek, todayIsoWeekday)
          )
        )
        .orderBy(asc(classScheduleEntries.startTime)),
      db
        .select()
        .from(studySessions)
        .where(and(eq(studySessions.userId, userId), inArray(studySessions.status, ['ACTIVE', 'PAUSED'])))
        .limit(1),
      db
        .select({ value: count() })
        .from(reminders)
        .where(and(eq(reminders.userId, userId), eq(reminders.isActive, true))),
      getStudyStatsForUser(userId, tzOffsetMinutes),
      db
        .select({
          id: notes.id,
          title: notes.title,
          category: notes.category,
          studyStatus: notes.studyStatus,
          subjectId: notes.subjectId,
          updatedAt: notes.updatedAt,
        })
        .from(notes)
        .where(eq(notes.userId, userId))
        .orderBy(desc(notes.updatedAt))
        .limit(5),
      db
        .select({
          id: aiConversations.id,
          title: aiConversations.title,
          mode: aiConversations.mode,
          lastMessageAt: aiConversations.lastMessageAt,
        })
        .from(aiConversations)
        .where(and(eq(aiConversations.userId, userId), eq(aiConversations.scope, 'PERSONAL')))
        .orderBy(desc(aiConversations.lastMessageAt))
        .limit(4),
      db
        .select({ value: count() })
        .from(friendships)
        .where(
          and(
            eq(friendships.status, 'ACCEPTED'),
            or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId))
          )
        ),
      db
        .select({ value: count() })
        .from(friendships)
        .where(and(eq(friendships.addresseeId, userId), eq(friendships.status, 'PENDING'))),
      db
        .select({
          id: notifications.id,
          type: notifications.type,
          title: notifications.title,
          body: notifications.body,
          isRead: notifications.isRead,
          linkPath: notifications.linkPath,
          createdAt: notifications.createdAt,
        })
        .from(notifications)
        .where(eq(notifications.userId, userId))
        .orderBy(desc(notifications.createdAt))
        .limit(4),
      db.select().from(achievements),
      db
        .select()
        .from(userAchievements)
        .where(eq(userAchievements.userId, userId))
        .orderBy(desc(userAchievements.unlockedAt)),
      db
        .select({
          id: profiles.id,
          displayName: profiles.displayName,
          username: profiles.username,
          avatarUrl: profiles.avatarUrl,
          xp: profiles.xp,
          level: profiles.level,
          rankTitle: profiles.rankTitle,
        })
        .from(profiles)
        .where(and(eq(profiles.status, 'ACTIVE'), eq(profiles.onboardingCompleted, true)))
        .orderBy(desc(profiles.xp))
        .limit(5),
      db
        .select({
          lastPlaylistSlug: userAudioPreferences.lastPlaylistSlug,
          lastTrackSlug: userAudioPreferences.lastTrackSlug,
          eqPreset: userAudioPreferences.eqPreset,
          autoSyncPomodoro: userAudioPreferences.autoSyncPomodoro,
        })
        .from(userAudioPreferences)
        .where(eq(userAudioPreferences.userId, userId))
        .limit(1)
        .catch(() => []),
      db
        .select({ value: count() })
        .from(partyRooms)
        .where(inArray(partyRooms.status, ['LOBBY', 'IN_GAME']))
        .catch(() => [{ value: 0 }]),
    ]);

    const subjectMap = new Map(allSubjects.map((s) => [s.id, s]));

    let averageGrade: number | null = null;
    if (allGrades.length > 0) {
      const sum = allGrades.reduce((acc, g) => acc + (g.score / Math.max(0.01, g.maxScore)) * 10, 0);
      averageGrade = Number((sum / allGrades.length).toFixed(2));
    }

    const totalTasks = Number(totalTasksCountRow[0]?.value || 0);
    const completedTasks = Number(completedTasksCountRow[0]?.value || 0);
    const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    const periodKeys = getPeriodKeys(now);
    const umMap = new Map(userMissionRows.map((um) => [`${um.missionId}:${um.periodKey}`, um]));
    const formattedMissions = activeMissions.map((m) => {
      const pKey = periodKeys[m.frequency as keyof typeof periodKeys] || 'SPECIAL';
      const um = umMap.get(`${m.id}:${pKey}`);
      return {
        id: m.id,
        title: m.title,
        description: m.description,
        frequency: m.frequency,
        targetCount: m.targetCount,
        xpReward: m.xpReward,
        progress: um?.progress || 0,
        completed: Boolean(um?.completedAt),
      };
    });

    const myConvs = await db
      .select()
      .from(conversationMembers)
      .where(eq(conversationMembers.userId, userId));

    let recentMessages: Array<{
      id: string;
      conversationId: string;
      senderName: string;
      content: string;
      createdAt: string;
    }> = [];
    if (myConvs.length > 0) {
      const convIds = myConvs.map((c) => c.conversationId);
      const msgRows = await db
        .select({
          id: messages.id,
          conversationId: messages.conversationId,
          senderId: messages.senderId,
          content: messages.content,
          createdAt: messages.createdAt,
        })
        .from(messages)
        .where(inArray(messages.conversationId, convIds))
        .orderBy(desc(messages.createdAt))
        .limit(4)
        .catch(() => []);

      if (msgRows.length > 0) {
        const senderIds = Array.from(new Set(msgRows.map((m) => m.senderId)));
        const senders = await db
          .select({ id: profiles.id, displayName: profiles.displayName })
          .from(profiles)
          .where(inArray(profiles.id, senderIds));
        const senderMap = new Map(senders.map((s) => [s.id, s.displayName]));
        recentMessages = msgRows.map((m) => ({
          id: m.id,
          conversationId: m.conversationId,
          senderName: m.senderId === userId ? 'Tú' : senderMap.get(m.senderId) || 'Estudiante',
          content: m.content,
          createdAt: m.createdAt.toISOString(),
        }));
      }
    }

    let studyRoomsPreview: Array<{
      id: string;
      name: string;
      subjectLabel: string;
      topic: string;
      visibility: string;
      activeMembersCount: number;
    }> = [];
    try {
      if (await isStudyRoomsSchemaReady()) {
        const myMembershipRows = await db
          .select({ roomId: studyRoomMembers.roomId })
          .from(studyRoomMembers)
          .where(and(eq(studyRoomMembers.userId, userId), eq(studyRoomMembers.status, 'ACTIVE')));
        const myRoomIds = myMembershipRows.map((r) => r.roomId);

        const roomRows = await db
          .select({
            id: studyRooms.id,
            name: studyRooms.name,
            subjectLabel: studyRooms.subjectLabel,
            topic: studyRooms.topic,
            visibility: studyRooms.visibility,
            lastActivityAt: studyRooms.lastActivityAt,
          })
          .from(studyRooms)
          .where(
            and(
              eq(studyRooms.status, 'ACTIVE'),
              myRoomIds.length > 0
                ? or(eq(studyRooms.visibility, 'PUBLIC'), inArray(studyRooms.id, myRoomIds))
                : eq(studyRooms.visibility, 'PUBLIC')
            )
          )
          .orderBy(desc(studyRooms.lastActivityAt))
          .limit(4);

        if (roomRows.length > 0) {
          const roomIds = roomRows.map((r) => r.id);
          const counts = await db
            .select({ roomId: studyRoomMembers.roomId, value: count() })
            .from(studyRoomMembers)
            .where(
              and(inArray(studyRoomMembers.roomId, roomIds), eq(studyRoomMembers.status, 'ACTIVE'))
            )
            .groupBy(studyRoomMembers.roomId);
          const countMap = new Map(counts.map((c) => [c.roomId, Number(c.value || 0)]));
          studyRoomsPreview = roomRows.map((r) => ({
            id: r.id,
            name: r.name,
            subjectLabel: r.subjectLabel,
            topic: r.topic,
            visibility: r.visibility,
            activeMembersCount: countMap.get(r.id) || 0,
          }));
        }
      }
    } catch {
      studyRoomsPreview = [];
    }

    const openStudy = activeStudyRows[0] || null;
    const openStudyLiveSeconds = openStudy
      ? (openStudy.accumulatedSeconds || 0) +
        (openStudy.status === 'ACTIVE' && openStudy.lastResumedAt
          ? Math.max(0, Math.floor((now.getTime() - new Date(openStudy.lastResumedAt).getTime()) / 1000))
          : 0)
      : 0;

    const achMap = new Map(allAchievements.map((a) => [a.id, a]));
    const recentAchievements = unlockedAchievementsRows
      .slice(0, 4)
      .map((ua) => {
        const ach = achMap.get(ua.achievementId);
        return ach
          ? {
              id: ach.id,
              name: ach.name,
              xpReward: ach.xpReward,
              unlockedAt: ua.unlockedAt,
            }
          : null;
      })
      .filter(Boolean);

    res.json({
      levelInfo: calculateLevelInfo(req.profile!.xp),
      summary: {
        pendingTasksCount: totalTasks - completedTasks,
        completedTasksCount: completedTasks,
        totalTasksCount: totalTasks,
        completionRate,
        upcomingExamsCount: upcomingExams.length,
        subjectsCount: allSubjects.length,
        averageGrade,
        classesCount: Number(myClassesRow[0]?.value || 0),
        groupsCount: Number(myGroupsRow[0]?.value || 0),
        unreadNotificationsCount: Number(unreadNotifRow[0]?.value || 0),
        conversationsCount: myConvs.length,
        friendsCount: Number(acceptedFriendshipsRow[0]?.value || 0),
        pendingFriendRequestsCount: Number(pendingFriendsRow[0]?.value || 0),
        studyTodaySeconds: studyStatsResult.stats.todaySeconds,
        studyWeekSeconds: studyStatsResult.stats.weekSeconds,
        todayScheduleCount: todayScheduleRows.length,
        activeRemindersCount: Number(activeRemindersRow[0]?.value || 0),
        achievementsUnlockedCount: unlockedAchievementsRows.length,
        achievementsTotalCount: allAchievements.length,
        partyRoomsActiveCount: Number(activePartyRoomsRow[0]?.value || 0),
      },
      activeStudySession: openStudy
        ? {
            ...openStudy,
            subject: openStudy.subjectId ? subjectMap.get(openStudy.subjectId) || null : null,
            liveSeconds: openStudyLiveSeconds,
          }
        : null,
      todaySchedule: todayScheduleRows,
      upcomingExams: upcomingExams.map((e) => ({
        ...e,
        subject: e.subjectId ? subjectMap.get(e.subjectId) || null : null,
      })),
      pendingTasks: pendingTasks.map((t) => ({
        ...t,
        subject: t.subjectId ? subjectMap.get(t.subjectId) || null : null,
      })),
      recentNotes: recentNotesRows.map((n) => ({
        ...n,
        subject: n.subjectId ? subjectMap.get(n.subjectId) || null : null,
      })),
      subjectsPreview: allSubjects.slice(0, 6).map((s) => ({
        id: s.id,
        name: s.name,
        color: s.color,
        teacher: s.teacher,
      })),
      upcomingEvents: upcomingEvents.map((ev) => ({
        ...ev,
        subject: ev.subjectId ? subjectMap.get(ev.subjectId) || null : null,
      })),
      recentAiConversations: recentAiRows,
      recentMessages,
      recentNotifications: recentNotifRows,
      recentActivity: recentXp,
      missions: formattedMissions.slice(0, 5),
      recentAchievements,
      leaderboardPreview: leaderboardRows,
      audioSummary: audioPrefRows[0] || null,
      studyRoomsPreview,
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ error: 'No se pudo cargar el resumen del dashboard.' });
  }
});

router.get('/preferences', requireAuth, requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const rows = await db
      .select()
      .from(userDashboardPreferences)
      .where(eq(userDashboardPreferences.userId, userId))
      .limit(1)
      .catch(() => []);

    if (rows.length === 0) {
      return res.json({
        preferences: getDefaultPreferences('default'),
        isCustomized: false,
      });
    }

    const row = rows[0];
    const sanitized = sanitizeDashboardPreferences({
      templateId: row.templateId,
      columnsDesktop: row.columnsDesktop,
      widgets: row.widgetsJson,
    });

    res.json({
      preferences: sanitized,
      isCustomized: true,
      updatedAt: row.updatedAt,
    });
  } catch (error) {
    console.error('GET /dashboard/preferences error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las preferencias del panel.' });
  }
});

router.put('/preferences', requireAuth, requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const sanitized = sanitizeDashboardPreferences(req.body);
    const now = new Date();

    await db
      .insert(userDashboardPreferences)
      .values({
        userId,
        templateId: sanitized.templateId,
        columnsDesktop: sanitized.columnsDesktop,
        widgetsJson: sanitized.widgets,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userDashboardPreferences.userId,
        set: {
          templateId: sanitized.templateId,
          columnsDesktop: sanitized.columnsDesktop,
          widgetsJson: sanitized.widgets,
          updatedAt: now,
        },
      });

    res.json({ ok: true, preferences: sanitized });
  } catch (error) {
    console.error('PUT /dashboard/preferences error:', error);
    res.status(500).json({ error: 'No se pudieron guardar tus preferencias del dashboard.' });
  }
});

router.post('/preferences/reset', requireAuth, requireOnboarded, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const requested = String(req.body?.templateId || 'default') as DashboardTemplateId;
    const templateId: DashboardTemplateId = TEMPLATE_MAP.has(requested) ? requested : 'default';
    const defaults = getDefaultPreferences(templateId);
    const now = new Date();

    await db
      .insert(userDashboardPreferences)
      .values({
        userId,
        templateId: defaults.templateId,
        columnsDesktop: defaults.columnsDesktop,
        widgetsJson: defaults.widgets,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userDashboardPreferences.userId,
        set: {
          templateId: defaults.templateId,
          columnsDesktop: defaults.columnsDesktop,
          widgetsJson: defaults.widgets,
          updatedAt: now,
        },
      });

    res.json({ ok: true, preferences: defaults });
  } catch (error) {
    console.error('POST /dashboard/preferences/reset error:', error);
    res.status(500).json({ error: 'No se pudo restablecer la plantilla del dashboard.' });
  }
});

export default router;
