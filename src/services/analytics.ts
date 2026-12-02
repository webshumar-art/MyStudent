import crypto from 'crypto';
import { and, count, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  analyticsEvents,
  challenges,
  classMembers,
  classes,
  classScheduleEntries,
  communityEvents,
  emailLogs,
  friendships,
  groupMembers,
  invitations,
  notes,
  notificationDeliveries,
  notificationPreferences,
  polls,
  pollVotes,
  postComments,
  postReactions,
  posts,
  profiles,
  pushSubscriptions,
  referrals,
  sharedLinks,
  studyGroups,
  studySessions,
  tasks,
  userActivityDays,
} from '../db/schema.ts';

export type AnalyticsRangePreset = '24h' | '7d' | '30d' | '90d' | '12m' | 'custom';

function hashActorId(userId?: string | null): string | null {
  if (!userId) return null;
  const salt = process.env.ANALYTICS_HASH_SALT || 'mystudent-analytics-salt';
  return crypto.createHash('sha256').update(`${salt}:${userId}`).digest('hex').slice(0, 24);
}

export async function trackAnalyticsEvent(input: {
  eventName: string;
  module: string;
  userId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(analyticsEvents).values({
      eventName: input.eventName,
      module: input.module,
      actorHash: hashActorId(input.userId),
      metadata: input.metadata || {},
    });
  } catch (err) {
    console.error('[Analytics] Failed to track event:', err);
  }
}

export function resolveRangeWindow(input: {
  range?: string;
  startDate?: string;
  endDate?: string;
}): {
  preset: AnalyticsRangePreset;
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
  daysSpan: number;
} {
  const now = new Date();
  const presetRaw = String(input.range || '30d');
  const preset: AnalyticsRangePreset = (
    ['24h', '7d', '30d', '90d', '12m', 'custom'].includes(presetRaw) ? presetRaw : '30d'
  ) as AnalyticsRangePreset;

  let end = now;
  let start: Date;

  if (preset === 'custom' && input.startDate && input.endDate) {
    const parsedStart = new Date(input.startDate);
    const parsedEnd = new Date(input.endDate);
    if (!Number.isNaN(parsedStart.getTime()) && !Number.isNaN(parsedEnd.getTime())) {
      parsedEnd.setHours(23, 59, 59, 999);
      start = parsedStart <= parsedEnd ? parsedStart : parsedEnd;
      end = parsedEnd >= parsedStart ? parsedEnd : parsedStart;
    } else {
      start = new Date(now.getTime() - 30 * 86400000);
    }
  } else {
    const msMap: Record<string, number> = {
      '24h': 24 * 3600000,
      '7d': 7 * 86400000,
      '30d': 30 * 86400000,
      '90d': 90 * 86400000,
      '12m': 365 * 86400000,
    };
    const spanMs = msMap[preset] || 30 * 86400000;
    start = new Date(now.getTime() - spanMs);
  }

  const durationMs = Math.max(3600000, end.getTime() - start.getTime());
  const prevEnd = new Date(start.getTime());
  const prevStart = new Date(start.getTime() - durationMs);
  const daysSpan = Math.max(1, Math.ceil(durationMs / 86400000));

  return { preset, start, end, prevStart, prevEnd, daysSpan };
}

function deltaPercent(current: number, previous: number): number | null {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 100);
}

function buildDailyBuckets(start: Date, end: Date): Array<{ key: string; label: string }> {
  const buckets: Array<{ key: string; label: string }> = [];
  const totalDays = Math.ceil((end.getTime() - start.getTime()) / 86400000);
  const cappedDays = Math.min(90, Math.max(1, totalDays));
  const cursor = new Date(end.getTime() - (cappedDays - 1) * 86400000);
  cursor.setUTCHours(0, 0, 0, 0);

  for (let i = 0; i < cappedDays; i++) {
    const d = new Date(cursor.getTime() + i * 86400000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
    buckets.push({ key, label });
  }
  return buckets;
}

export async function computeComprehensiveAnalytics(input: {
  range?: string;
  startDate?: string;
  endDate?: string;
}) {
  const windowInfo = resolveRangeWindow(input);
  const { preset, start, end, prevStart, prevEnd } = windowInfo;
  const now = Date.now();
  const oneDayAgo = new Date(now - 86400000);
  const sevenDaysAgo = new Date(now - 7 * 86400000);
  const thirtyDaysAgo = new Date(now - 30 * 86400000);

  const [
    allProfiles,
    referralsPeriod,
    referralsPrev,
    invitesPeriod,
    tasksTotalRow,
    tasksCreatedPeriod,
    tasksCreatedPrev,
    tasksDonePeriod,
    tasksDonePrev,
    studyPeriodRow,
    studyPrevRow,
    notesPeriodRow,
    scheduleTotalRow,
    classesTotalRow,
    classesPeriodRow,
    groupsTotalRow,
    groupsPeriodRow,
    postsPeriod,
    postsPrev,
    commentsPeriod,
    reactionsPeriod,
    pollsTotalRow,
    pollVotesPeriodRow,
    eventsTotalRow,
    sharesTotalRow,
    friendshipsTotalRow,
    challengesTotalRow,
    activeSubsRow,
    optInPrefsRow,
    deliveriesPeriod,
    emailLogsPeriod,
    activityDaysRows,
  ] = await Promise.all([
    db
      .select({
        createdAt: profiles.createdAt,
        lastActiveAt: profiles.lastActiveAt,
        onboardingCompleted: profiles.onboardingCompleted,
        onboardingStep: profiles.onboardingStep,
        status: profiles.status,
        streakDays: profiles.streakDays,
        xp: profiles.xp,
        level: profiles.level,
      })
      .from(profiles),
    db
      .select({ createdAt: referrals.createdAt, onboardingCompletedAt: referrals.onboardingCompletedAt })
      .from(referrals)
      .where(and(gte(referrals.createdAt, start), lte(referrals.createdAt, end))),
    db
      .select({ value: count() })
      .from(referrals)
      .where(and(gte(referrals.createdAt, prevStart), lte(referrals.createdAt, prevEnd))),
    db
      .select({ useCount: invitations.useCount, status: invitations.status })
      .from(invitations),
    db.select({ value: count() }).from(tasks),
    db
      .select({ createdAt: tasks.createdAt })
      .from(tasks)
      .where(and(gte(tasks.createdAt, start), lte(tasks.createdAt, end))),
    db
      .select({ value: count() })
      .from(tasks)
      .where(and(gte(tasks.createdAt, prevStart), lte(tasks.createdAt, prevEnd))),
    db
      .select({ completedAt: tasks.completedAt })
      .from(tasks)
      .where(
        and(
          eq(tasks.status, 'COMPLETED'),
          gte(tasks.completedAt, start),
          lte(tasks.completedAt, end)
        )
      ),
    db
      .select({ value: count() })
      .from(tasks)
      .where(
        and(
          eq(tasks.status, 'COMPLETED'),
          gte(tasks.completedAt, prevStart),
          lte(tasks.completedAt, prevEnd)
        )
      ),
    db
      .select({
        sessions: count(),
        seconds: sql<number>`COALESCE(SUM(${studySessions.durationSeconds}), 0)`,
      })
      .from(studySessions)
      .where(
        and(
          eq(studySessions.status, 'COMPLETED'),
          gte(studySessions.startedAt, start),
          lte(studySessions.startedAt, end)
        )
      ),
    db
      .select({
        sessions: count(),
        seconds: sql<number>`COALESCE(SUM(${studySessions.durationSeconds}), 0)`,
      })
      .from(studySessions)
      .where(
        and(
          eq(studySessions.status, 'COMPLETED'),
          gte(studySessions.startedAt, prevStart),
          lte(studySessions.startedAt, prevEnd)
        )
      ),
    db
      .select({ value: count() })
      .from(notes)
      .where(and(gte(notes.createdAt, start), lte(notes.createdAt, end))),
    db.select({ value: count() }).from(classScheduleEntries),
    db.select({ value: count() }).from(classes),
    db
      .select({ value: count() })
      .from(classes)
      .where(and(gte(classes.createdAt, start), lte(classes.createdAt, end))),
    db.select({ value: count() }).from(studyGroups),
    db
      .select({ value: count() })
      .from(studyGroups)
      .where(and(gte(studyGroups.createdAt, start), lte(studyGroups.createdAt, end))),
    db
      .select({ createdAt: posts.createdAt })
      .from(posts)
      .where(and(gte(posts.createdAt, start), lte(posts.createdAt, end))),
    db
      .select({ value: count() })
      .from(posts)
      .where(and(gte(posts.createdAt, prevStart), lte(posts.createdAt, prevEnd))),
    db
      .select({ value: count() })
      .from(postComments)
      .where(and(gte(postComments.createdAt, start), lte(postComments.createdAt, end))),
    db
      .select({ value: count() })
      .from(postReactions)
      .where(and(gte(postReactions.createdAt, start), lte(postReactions.createdAt, end))),
    db.select({ value: count() }).from(polls),
    db
      .select({ value: count() })
      .from(pollVotes)
      .where(and(gte(pollVotes.createdAt, start), lte(pollVotes.createdAt, end))),
    db.select({ value: count() }).from(communityEvents),
    db.select({ value: count() }).from(sharedLinks),
    db.select({ value: count() }).from(friendships).where(eq(friendships.status, 'ACCEPTED')),
    db.select({ value: count() }).from(challenges),
    db.select({ value: count() }).from(pushSubscriptions).where(eq(pushSubscriptions.isActive, true)),
    db
      .select({ value: count() })
      .from(notificationPreferences)
      .where(eq(notificationPreferences.pushEnabled, true)),
    db
      .select({
        channel: notificationDeliveries.channel,
        status: notificationDeliveries.status,
        createdAt: notificationDeliveries.createdAt,
      })
      .from(notificationDeliveries)
      .where(
        and(gte(notificationDeliveries.createdAt, start), lte(notificationDeliveries.createdAt, end))
      ),
    db
      .select({ status: emailLogs.status, createdAt: emailLogs.createdAt })
      .from(emailLogs)
      .where(and(gte(emailLogs.createdAt, start), lte(emailLogs.createdAt, end))),
    db
      .select({
        activityDate: userActivityDays.activityDate,
        studyMinutes: userActivityDays.studyMinutes,
        tasksCompleted: userActivityDays.tasksCompleted,
      })
      .from(userActivityDays),
  ]);

  // Also get module engagement totals
  const [classMembersCount, groupMembersCount] = await Promise.all([
    db.select({ value: count() }).from(classMembers),
    db.select({ value: count() }).from(groupMembers),
  ]);

  // Growth
  const totalUsers = allProfiles.length;
  const newUsersPeriod = allProfiles.filter(
    (u) => new Date(u.createdAt) >= start && new Date(u.createdAt) <= end
  ).length;
  const newUsersPrev = allProfiles.filter(
    (u) => new Date(u.createdAt) >= prevStart && new Date(u.createdAt) <= prevEnd
  ).length;

  const onboardingCompletedCount = allProfiles.filter((u) => u.onboardingCompleted).length;
  const onboardingCompletionRate =
    totalUsers > 0 ? Math.round((onboardingCompletedCount / totalUsers) * 100) : 0;

  // DAU / WAU / MAU from real lastActiveAt
  const dau = allProfiles.filter(
    (u) => u.status === 'ACTIVE' && new Date(u.lastActiveAt) >= oneDayAgo
  ).length;
  const wau = allProfiles.filter(
    (u) => u.status === 'ACTIVE' && new Date(u.lastActiveAt) >= sevenDaysAgo
  ).length;
  const mau = allProfiles.filter(
    (u) => u.status === 'ACTIVE' && new Date(u.lastActiveAt) >= thirtyDaysAgo
  ).length;

  // Cohort retention
  const d1Eligible = allProfiles.filter((u) => new Date(u.createdAt) <= oneDayAgo);
  const d1Retained = d1Eligible.filter(
    (u) => new Date(u.lastActiveAt).getTime() - new Date(u.createdAt).getTime() >= 86400000
  );
  const d7Eligible = allProfiles.filter((u) => new Date(u.createdAt) <= sevenDaysAgo);
  const d7Retained = d7Eligible.filter(
    (u) => new Date(u.lastActiveAt).getTime() - new Date(u.createdAt).getTime() >= 7 * 86400000
  );

  // Buckets for charts
  const buckets = buildDailyBuckets(start, end);
  const regByDay = new Map(buckets.map((b) => [b.key, 0]));
  const tasksByDay = new Map(buckets.map((b) => [b.key, 0]));
  const postsByDay = new Map(buckets.map((b) => [b.key, 0]));
  const dauByDay = new Map(buckets.map((b) => [b.key, 0]));
  const studyMinByDay = new Map(buckets.map((b) => [b.key, 0]));

  for (const u of allProfiles) {
    const key = new Date(u.createdAt).toISOString().slice(0, 10);
    if (regByDay.has(key)) regByDay.set(key, (regByDay.get(key) || 0) + 1);
  }
  for (const tk of tasksCreatedPeriod) {
    const key = new Date(tk.createdAt).toISOString().slice(0, 10);
    if (tasksByDay.has(key)) tasksByDay.set(key, (tasksByDay.get(key) || 0) + 1);
  }
  for (const p of postsPeriod) {
    const key = new Date(p.createdAt).toISOString().slice(0, 10);
    if (postsByDay.has(key)) postsByDay.set(key, (postsByDay.get(key) || 0) + 1);
  }
  for (const ad of activityDaysRows) {
    if (dauByDay.has(ad.activityDate)) {
      dauByDay.set(ad.activityDate, (dauByDay.get(ad.activityDate) || 0) + 1);
      studyMinByDay.set(
        ad.activityDate,
        (studyMinByDay.get(ad.activityDate) || 0) + (ad.studyMinutes || 0)
      );
    }
  }

  const timeSeries = buckets.map((b) => ({
    date: b.key,
    label: b.label,
    registrations: regByDay.get(b.key) || 0,
    activeUsers: dauByDay.get(b.key) || 0,
    tasksCreated: tasksByDay.get(b.key) || 0,
    postsCreated: postsByDay.get(b.key) || 0,
    studyMinutes: studyMinByDay.get(b.key) || 0,
  }));

  // Onboarding Funnel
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
    const countUsers =
      stepNum === 6
        ? onboardingCompletedCount
        : allProfiles.filter((u) => u.onboardingCompleted || (u.onboardingStep || 1) >= stepNum)
            .length;
    return { step: stepNum, label, usersCount: countUsers };
  });

  // Gamification aggregated
  const activeStreaks = allProfiles.filter((u) => (u.streakDays || 0) > 0);
  const avgStreakDays =
    activeStreaks.length > 0
      ? Math.round(
          (activeStreaks.reduce((acc, u) => acc + (u.streakDays || 0), 0) / activeStreaks.length) *
            10
        ) / 10
      : 0;
  const maxStreakDays = allProfiles.reduce((max, u) => Math.max(max, u.streakDays || 0), 0);
  const totalXpDistributed = allProfiles.reduce((acc, u) => acc + (u.xp || 0), 0);
  const avgLevel =
    totalUsers > 0
      ? Math.round((allProfiles.reduce((acc, u) => acc + (u.level || 1), 0) / totalUsers) * 10) /
        10
      : 1;

  // Notifications summary
  const pushSent = deliveriesPeriod.filter((d) => d.channel === 'PUSH' && d.status === 'SENT').length;
  const pushFailed = deliveriesPeriod.filter(
    (d) => d.channel === 'PUSH' && d.status === 'FAILED'
  ).length;
  const emailsSent = emailLogsPeriod.filter((e) => e.status === 'SENT').length;
  const emailsFailed = emailLogsPeriod.filter((e) => e.status === 'FAILED').length;
  const emailsSkippedUnconfigured = emailLogsPeriod.filter(
    (e) => e.status === 'SKIPPED_UNCONFIGURED'
  ).length;

  const studyMinutesPeriod = Math.round(Number(studyPeriodRow[0]?.seconds || 0) / 60);
  const studyMinutesPrev = Math.round(Number(studyPrevRow[0]?.seconds || 0) / 60);

  return {
    window: {
      preset,
      start: start.toISOString(),
      end: end.toISOString(),
      daysSpan: windowInfo.daysSpan,
    },
    growth: {
      totalUsers,
      newUsersPeriod,
      newUsersDeltaPercent: deltaPercent(newUsersPeriod, newUsersPrev),
      onboardingCompletedCount,
      onboardingCompletionRate,
      retentionD1Percent:
        d1Eligible.length > 0 ? Math.round((d1Retained.length / d1Eligible.length) * 100) : 0,
      retentionD7Percent:
        d7Eligible.length > 0 ? Math.round((d7Retained.length / d7Eligible.length) * 100) : 0,
      attributedSignupsPeriod: referralsPeriod.length,
      attributedSignupsDeltaPercent: deltaPercent(
        referralsPeriod.length,
        Number(referralsPrev[0]?.value || 0)
      ),
      activeInvitations: invitesPeriod.filter((i) => i.status === 'ACTIVE').length,
      totalInvitationUses: invitesPeriod.reduce((a, b) => a + (b.useCount || 0), 0),
      onboardingFunnel,
    },
    activity: {
      dau,
      wau,
      mau,
      stickinessPercent: mau > 0 ? Math.round((dau / mau) * 100) : 0,
      moduleUsage: [
        { module: 'Tareas', count: Number(tasksTotalRow[0]?.value || 0) },
        { module: 'Sesiones de estudio', count: Number(studyPeriodRow[0]?.sessions || 0) },
        { module: 'Horario', count: Number(scheduleTotalRow[0]?.value || 0) },
        { module: 'Clases (miembros)', count: Number(classMembersCount[0]?.value || 0) },
        { module: 'Grupos (miembros)', count: Number(groupMembersCount[0]?.value || 0) },
        { module: 'Publicaciones', count: postsPeriod.length },
      ],
    },
    academic: {
      tasksCreatedPeriod: tasksCreatedPeriod.length,
      tasksCreatedDeltaPercent: deltaPercent(
        tasksCreatedPeriod.length,
        Number(tasksCreatedPrev[0]?.value || 0)
      ),
      tasksCompletedPeriod: tasksDonePeriod.length,
      tasksCompletedDeltaPercent: deltaPercent(
        tasksDonePeriod.length,
        Number(tasksDonePrev[0]?.value || 0)
      ),
      studySessionsPeriod: Number(studyPeriodRow[0]?.sessions || 0),
      studyMinutesPeriod,
      studyMinutesDeltaPercent: deltaPercent(studyMinutesPeriod, studyMinutesPrev),
      notesCreatedPeriod: Number(notesPeriodRow[0]?.value || 0),
      scheduleEntriesTotal: Number(scheduleTotalRow[0]?.value || 0),
    },
    social: {
      totalClasses: Number(classesTotalRow[0]?.value || 0),
      classesCreatedPeriod: Number(classesPeriodRow[0]?.value || 0),
      totalGroups: Number(groupsTotalRow[0]?.value || 0),
      groupsCreatedPeriod: Number(groupsPeriodRow[0]?.value || 0),
      postsPeriod: postsPeriod.length,
      postsDeltaPercent: deltaPercent(postsPeriod.length, Number(postsPrev[0]?.value || 0)),
      commentsPeriod: Number(commentsPeriod[0]?.value || 0),
      reactionsPeriod: Number(reactionsPeriod[0]?.value || 0),
      pollsTotal: Number(pollsTotalRow[0]?.value || 0),
      pollVotesPeriod: Number(pollVotesPeriodRow[0]?.value || 0),
      communityEventsTotal: Number(eventsTotalRow[0]?.value || 0),
      sharedLinksTotal: Number(sharesTotalRow[0]?.value || 0),
      friendshipsAccepted: Number(friendshipsTotalRow[0]?.value || 0),
    },
    gamification: {
      totalXpDistributed,
      avgLevel,
      usersWithStreak: activeStreaks.length,
      avgStreakDays,
      maxStreakDays,
      challengesTotal: Number(challengesTotalRow[0]?.value || 0),
    },
    notifications: {
      pushSentPeriod: pushSent,
      pushFailedPeriod: pushFailed,
      activePushSubscriptions: Number(activeSubsRow[0]?.value || 0),
      pushOptInUsers: Number(optInPrefsRow[0]?.value || 0),
      emailsSentPeriod: emailsSent,
      emailsFailedPeriod: emailsFailed,
      emailsSkippedUnconfigured,
    },
    timeSeries,
  };
}

export function formatAnalyticsCsv(data: Awaited<ReturnType<typeof computeComprehensiveAnalytics>>): string {
  const lines: string[] = [];
  lines.push('Seccion,Metrica,Valor');
  lines.push(`Ventana,Inicio,${data.window.start}`);
  lines.push(`Ventana,Fin,${data.window.end}`);
  lines.push(`Crecimiento,Usuarios totales,${data.growth.totalUsers}`);
  lines.push(`Crecimiento,Nuevos registros en periodo,${data.growth.newUsersPeriod}`);
  lines.push(`Crecimiento,Tasa onboarding (%),${data.growth.onboardingCompletionRate}`);
  lines.push(`Crecimiento,Retencion D1 (%),${data.growth.retentionD1Percent}`);
  lines.push(`Crecimiento,Retencion D7 (%),${data.growth.retentionD7Percent}`);
  lines.push(`Actividad,DAU (24h),${data.activity.dau}`);
  lines.push(`Actividad,WAU (7d),${data.activity.wau}`);
  lines.push(`Actividad,MAU (30d),${data.activity.mau}`);
  lines.push(`Academico,Tareas creadas periodo,${data.academic.tasksCreatedPeriod}`);
  lines.push(`Academico,Tareas completadas periodo,${data.academic.tasksCompletedPeriod}`);
  lines.push(`Academico,Sesiones estudio periodo,${data.academic.studySessionsPeriod}`);
  lines.push(`Academico,Minutos estudio periodo,${data.academic.studyMinutesPeriod}`);
  lines.push(`Social,Clases totales,${data.social.totalClasses}`);
  lines.push(`Social,Grupos totales,${data.social.totalGroups}`);
  lines.push(`Social,Publicaciones periodo,${data.social.postsPeriod}`);
  lines.push(`Social,Comentarios periodo,${data.social.commentsPeriod}`);
  lines.push(`Social,Reacciones periodo,${data.social.reactionsPeriod}`);
  lines.push(`Notificaciones,Push enviadas periodo,${data.notifications.pushSentPeriod}`);
  lines.push(`Notificaciones,Suscripciones Push activas,${data.notifications.activePushSubscriptions}`);
  lines.push(`Notificaciones,Correos enviados periodo,${data.notifications.emailsSentPeriod}`);
  lines.push('');
  lines.push('Fecha,Registros,Usuarios activos diarios,Tareas creadas,Publicaciones,Minutos estudio');
  for (const row of data.timeSeries) {
    lines.push(
      `${row.date},${row.registrations},${row.activeUsers},${row.tasksCreated},${row.postsCreated},${row.studyMinutes}`
    );
  }
  return lines.join('\n');
}
