import { and, count, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  achievements,
  adminLogs,
  calendarEvents,
  challengeParticipants,
  challenges,
  classMembers,
  coinTransactions,
  gameStats,
  missions,
  notes,
  notifications,
  platformSettings,
  profiles,
  seasons,
  seasonStandings,
  storeItems,
  studySessions,
  tasks,
  userAchievements,
  userActivityDays,
  userMissions,
  xpTransactions,
} from '../db/schema.ts';
import { GAME_COSMETICS_CATALOG } from '../games/hideAndSeek/cosmetics.ts';
import { broadcastToUser, broadcastToUsers } from './realtime.ts';
import { getMergedPlatformSettings } from './platformSettings.ts';

export const RANK_TIERS = [
  { minLevel: 1, title: 'Aprendiz' },
  { minLevel: 3, title: 'Estudiante' },
  { minLevel: 6, title: 'Erudito' },
  { minLevel: 10, title: 'Estratega' },
  { minLevel: 15, title: 'Mentor' },
  { minLevel: 22, title: 'Maestro' },
  { minLevel: 30, title: 'Leyenda' },
];

export function calculateLevelInfo(xp: number) {
  let level = 1;
  while (xp >= xpThresholdForLevel(level + 1)) {
    level++;
  }
  const currentLevelXp = xpThresholdForLevel(level);
  const nextLevelXp = xpThresholdForLevel(level + 1);
  let rankTitle = RANK_TIERS[0].title;
  for (const tier of RANK_TIERS) {
    if (level >= tier.minLevel) {
      rankTitle = tier.title;
    }
  }
  return {
    level,
    rankTitle,
    currentLevelXp,
    nextLevelXp,
    progressPercent: Math.min(
      100,
      Math.max(0, Math.round(((xp - currentLevelXp) / Math.max(1, nextLevelXp - currentLevelXp)) * 100))
    ),
  };
}

export function xpThresholdForLevel(level: number): number {
  if (level <= 1) return 0;
  return 50 * level * (level - 1);
}

export function getPeriodKeys(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  const daily = `${year}-${month}-${day}`;

  const firstJan = new Date(Date.UTC(year, 0, 1));
  const days = Math.floor((now.getTime() - firstJan.getTime()) / 86400000);
  const weekNum = Math.ceil((days + firstJan.getUTCDay() + 1) / 7);
  const weekly = `${year}-W${String(weekNum).padStart(2, '0')}`;

  return { DAILY: daily, WEEKLY: weekly, SPECIAL: 'SPECIAL' };
}

function getYesterdayDateKey(now = new Date()): string {
  const prev = new Date(now.getTime() - 86400000);
  return getPeriodKeys(prev).DAILY;
}

let catalogsEnsured = false;

export async function ensureStructuralCatalogs() {
  if (!isDatabaseConfigured()) return;
  if (catalogsEnsured) return;
  try {
    const achievementDefs = [
      {
        slug: 'first-task',
        name: 'Primer paso académico',
        description: 'Completa tu primera tarea registrada en MyStudent.',
        icon: 'CheckCircle2',
        conditionType: 'TASKS_COMPLETED',
        conditionTarget: 1,
        xpReward: 40,
      },
      {
        slug: 'task-master-10',
        name: 'Constancia en marcha',
        description: 'Completa 10 tareas académicas.',
        icon: 'Flame',
        conditionType: 'TASKS_COMPLETED',
        conditionTarget: 10,
        xpReward: 120,
      },
      {
        slug: 'first-note',
        name: 'Cronista de clase',
        description: 'Guarda tu primer apunte personal.',
        icon: 'BookOpen',
        conditionType: 'NOTES_CREATED',
        conditionTarget: 1,
        xpReward: 35,
      },
      {
        slug: 'note-archivist-5',
        name: 'Biblioteca personal',
        description: 'Crea 5 apuntes organizados por asignatura.',
        icon: 'Library',
        conditionType: 'NOTES_CREATED',
        conditionTarget: 5,
        xpReward: 100,
      },
      {
        slug: 'planner-pro',
        name: 'Agenda ordenada',
        description: 'Planifica 3 eventos en tu calendario académico.',
        icon: 'CalendarCheck',
        conditionType: 'EVENTS_CREATED',
        conditionTarget: 3,
        xpReward: 60,
      },
      {
        slug: 'class-collaborator',
        name: 'Compañero de aula',
        description: 'Únete o crea tu primera clase en MyStudent.',
        icon: 'GraduationCap',
        conditionType: 'CLASSES_JOINED',
        conditionTarget: 1,
        xpReward: 50,
      },
      {
        slug: 'first-study-session',
        name: 'Primera sesión enfocada',
        description: 'Completa tu primera sesión de estudio cronometrada.',
        icon: 'Clock',
        conditionType: 'STUDY_MINUTES',
        conditionTarget: 1,
        xpReward: 35,
      },
      {
        slug: 'study-dedicated-120',
        name: 'Constancia de estudio',
        description: 'Acumula 2 horas reales de estudio registradas.',
        icon: 'Flame',
        conditionType: 'STUDY_MINUTES',
        conditionTarget: 120,
        xpReward: 100,
      },
      {
        slug: 'first-game-match',
        name: 'Debut en MyStudent Games',
        description: 'Completa tu primera partida multijugador en Hide & Seek o Prop Hunt.',
        icon: 'Gamepad2',
        conditionType: 'GAME_MATCHES_PLAYED',
        conditionTarget: 1,
        xpReward: 30,
      },
      {
        slug: 'game-winner-3',
        name: 'Estratega del Campus',
        description: 'Gana 3 partidas en MyStudent Games.',
        icon: 'Trophy',
        conditionType: 'GAME_WINS',
        conditionTarget: 3,
        xpReward: 75,
      },
      {
        slug: 'sharp-seeker-5',
        name: 'Ojo de Águila',
        description: 'Realiza 5 capturas jugando como buscador.',
        icon: 'Eye',
        conditionType: 'GAME_CAPTURES',
        conditionTarget: 5,
        xpReward: 80,
      },
      {
        slug: 'master-prop-3',
        name: 'Camuflaje Perfecto',
        description: 'Consigue 3 victorias jugando al modo Prop Hunt.',
        icon: 'Sparkles',
        conditionType: 'PROP_HUNT_WINS',
        conditionTarget: 3,
        xpReward: 90,
      },
      {
        slug: 'season-architect',
        name: 'Arquitecto de Temporada',
        description: 'Tu propuesta de temporada fue aprobada y convertida en una temporada oficial de MyStudent.',
        icon: 'Crown',
        conditionType: 'SEASON_PROPOSAL_CONVERTED',
        conditionTarget: 1,
        xpReward: 150,
      },
    ];

    for (const def of achievementDefs) {
      await db.insert(achievements).values(def).onConflictDoNothing({ target: achievements.slug });
    }

    const missionDefs = [
      {
        slug: 'daily-complete-task',
        title: 'Productividad diaria',
        description: 'Completa 1 tarea pendiente hoy.',
        frequency: 'DAILY',
        actionType: 'COMPLETE_TASK',
        targetCount: 1,
        xpReward: 30,
      },
      {
        slug: 'daily-create-note',
        title: 'Resumen del día',
        description: 'Redacta o guarda 1 apunte hoy.',
        frequency: 'DAILY',
        actionType: 'CREATE_NOTE',
        targetCount: 1,
        xpReward: 25,
      },
      {
        slug: 'weekly-five-tasks',
        title: 'Ritmo semanal',
        description: 'Completa 5 tareas a lo largo de esta semana.',
        frequency: 'WEEKLY',
        actionType: 'COMPLETE_TASK',
        targetCount: 5,
        xpReward: 110,
      },
      {
        slug: 'weekly-calendar-plan',
        title: 'Semana planificada',
        description: 'Registra 2 eventos de estudio en tu calendario.',
        frequency: 'WEEKLY',
        actionType: 'ORGANIZE_CALENDAR',
        targetCount: 2,
        xpReward: 65,
      },
      {
        slug: 'special-first-grade',
        title: 'Seguimiento de notas',
        description: 'Registra tu primera calificación académica.',
        frequency: 'SPECIAL',
        actionType: 'RECORD_GRADE',
        targetCount: 1,
        xpReward: 50,
      },
      {
        slug: 'daily-study-session',
        title: 'Sesión de enfoque diaria',
        description: 'Completa al menos 1 sesión de estudio registrada hoy.',
        frequency: 'DAILY',
        actionType: 'STUDY_SESSION',
        targetCount: 1,
        xpReward: 35,
      },
      {
        slug: 'daily-play-game',
        title: 'Descanso activo en Games',
        description: 'Completa una partida multijugador en MyStudent Games hoy.',
        frequency: 'DAILY',
        actionType: 'PLAY_GAME_MATCH',
        targetCount: 1,
        xpReward: 25,
      },
      {
        slug: 'weekly-win-game',
        title: 'Campeón semanal',
        description: 'Gana 2 partidas esta semana en Hide & Seek o Prop Hunt.',
        frequency: 'WEEKLY',
        actionType: 'WIN_GAME_MATCH',
        targetCount: 2,
        xpReward: 75,
      },
    ];

    for (const def of missionDefs) {
      await db.insert(missions).values(def).onConflictDoNothing({ target: missions.slug });
    }

    const storeDefs = [
      {
        slug: 'frame-cobalt',
        name: 'Marco Cobalto',
        description: 'Borde azul eléctrico brillante alrededor de tu avatar.',
        category: 'FRAME',
        priceCoins: 40,
        previewData: { ringClass: 'ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-slate-900', accent: '#2563EB' },
      },
      {
        slug: 'frame-emerald',
        name: 'Marco Esmeralda',
        description: 'Aura verde enfocada para estudiantes constantes.',
        category: 'FRAME',
        priceCoins: 65,
        previewData: { ringClass: 'ring-2 ring-emerald-500 ring-offset-2 dark:ring-offset-slate-900', accent: '#10B981' },
      },
      {
        slug: 'frame-gold',
        name: 'Marco Dorado',
        description: 'Distintivo dorado de excelencia académica.',
        category: 'FRAME',
        priceCoins: 120,
        previewData: { ringClass: 'ring-2 ring-amber-400 ring-offset-2 dark:ring-offset-slate-900', accent: '#F59E0B' },
      },
      {
        slug: 'frame-aurora',
        name: 'Marco Aurora',
        description: 'Marco violeta luminoso de alto prestigio.',
        category: 'FRAME',
        priceCoins: 180,
        previewData: { ringClass: 'ring-2 ring-violet-500 ring-offset-2 dark:ring-offset-slate-900', accent: '#8B5CF6' },
      },
      {
        slug: 'badge-scholar',
        name: 'Insignia Erudito',
        description: 'Emblema clásico junto a tu perfil en rankings y comunidad.',
        category: 'BADGE',
        priceCoins: 50,
        previewData: { icon: 'GraduationCap', color: '#2563EB', label: 'Erudito' },
      },
      {
        slug: 'badge-flame',
        name: 'Insignia Imparable',
        description: 'Distintivo para quienes mantienen rachas activas.',
        category: 'BADGE',
        priceCoins: 80,
        previewData: { icon: 'Flame', color: '#F59E0B', label: 'Imparable' },
      },
      {
        slug: 'badge-focus',
        name: 'Insignia Enfoque Total',
        description: 'Medalla de estudio profundo y disciplina.',
        category: 'BADGE',
        priceCoins: 110,
        previewData: { icon: 'Sparkles', color: '#10B981', label: 'Enfoque' },
      },
      {
        slug: 'theme-ocean',
        name: 'Tema Océano Sereno',
        description: 'Paleta de tarjeta de perfil con acentos azul profundo.',
        category: 'THEME',
        priceCoins: 90,
        previewData: { gradient: 'from-blue-600/15 to-cyan-500/10', border: '#3B82F6' },
      },
      {
        slug: 'theme-forest',
        name: 'Tema Bosque Calma',
        description: 'Paleta verde natural para tu tarjeta académica.',
        category: 'THEME',
        priceCoins: 90,
        previewData: { gradient: 'from-emerald-600/15 to-teal-500/10', border: '#10B981' },
      },
      {
        slug: 'theme-sunset',
        name: 'Tema Atardecer',
        description: 'Paleta cálida ámbar y coral para tu perfil.',
        category: 'THEME',
        priceCoins: 130,
        previewData: { gradient: 'from-amber-500/15 to-rose-500/10', border: '#F59E0B' },
      },
      {
        slug: 'deco-bonsai',
        name: 'Bonsái Zen 3D',
        description: 'Decoración serena para tu santuario de estudio 3D.',
        category: 'DECORATION',
        priceCoins: 100,
        previewData: { objectType: 'bonsai', color: '#10B981' },
      },
      {
        slug: 'deco-crystal',
        name: 'Cristal de Enfoque 3D',
        description: 'Prisma luminoso decorativo en tu espacio 3D.',
        category: 'DECORATION',
        priceCoins: 150,
        previewData: { objectType: 'crystal', color: '#6366F1' },
      },
      ...GAME_COSMETICS_CATALOG.map((item) => ({
        slug: item.slug,
        name: item.name,
        description: item.description,
        category: 'GAME_COSMETIC',
        priceCoins: item.priceCoins,
        previewData: { slot: item.slot, accent: item.accentColor, minLevel: item.minLevel },
      })),
    ];

    for (const sDef of storeDefs) {
      await db.insert(storeItems).values(sDef).onConflictDoNothing({ target: storeItems.slug });
    }

    await db
      .insert(platformSettings)
      .values({
        key: 'general',
        value: {
          allowRegistration: true,
          maintenanceMode: false,
          maxUploadSizeMb: 2,
          defaultLocale: 'es',
        },
      })
      .onConflictDoNothing({ target: platformSettings.key });

    catalogsEnsured = true;
  } catch (error) {
    console.error('Error ensuring structural catalogs:', error);
  }
}

type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function awardCoinsIdempotent(
  tx: DbTx,
  userId: string,
  amount: number,
  sourceType: string,
  sourceId: string,
  description: string,
  txType: 'EARN' | 'SPEND' | 'ADMIN_ADJUST' | 'SEASON_REWARD' = 'EARN'
): Promise<number> {
  if (amount === 0) return 0;

  const existing = await tx
    .select({ id: coinTransactions.id })
    .from(coinTransactions)
    .where(
      and(
        eq(coinTransactions.userId, userId),
        eq(coinTransactions.sourceType, sourceType),
        eq(coinTransactions.sourceId, sourceId)
      )
    )
    .limit(1);

  if (existing.length > 0) return 0;

  const [updatedProfile] = await tx
    .update(profiles)
    .set({
      studyCoins: sql`GREATEST(0, ${profiles.studyCoins} + ${amount})`,
      updatedAt: new Date(),
    })
    .where(eq(profiles.id, userId))
    .returning({ studyCoins: profiles.studyCoins });

  if (!updatedProfile) return 0;

  const inserted = await tx
    .insert(coinTransactions)
    .values({
      userId,
      amount,
      txType,
      sourceType,
      sourceId,
      description,
      balanceAfter: updatedProfile.studyCoins,
    })
    .onConflictDoNothing({
      target: [coinTransactions.userId, coinTransactions.sourceType, coinTransactions.sourceId],
    })
    .returning({ id: coinTransactions.id });

  return inserted.length > 0 ? amount : 0;
}

export async function recordValidAcademicActivity(
  tx: DbTx,
  userId: string,
  sourceType: RewardParams['sourceType'],
  studyMinutes = 0
) {
  if (!['TASK', 'NOTE', 'EVENT', 'FOCUS', 'GRADE', 'ACADEMY'].includes(sourceType)) return;

  const now = new Date();
  const todayKey = getPeriodKeys(now).DAILY;
  const yesterdayKey = getYesterdayDateKey(now);

  const incTask = sourceType === 'TASK' ? 1 : 0;
  const incNote = sourceType === 'NOTE' ? 1 : 0;
  const incEvent = sourceType === 'EVENT' ? 1 : 0;
  const incStudy = sourceType === 'FOCUS' ? Math.max(1, studyMinutes) : 0;

  await tx
    .insert(userActivityDays)
    .values({
      userId,
      activityDate: todayKey,
      tasksCompleted: incTask,
      studyMinutes: incStudy,
      notesCreated: incNote,
      eventsCreated: incEvent,
    })
    .onConflictDoUpdate({
      target: [userActivityDays.userId, userActivityDays.activityDate],
      set: {
        tasksCompleted: sql`${userActivityDays.tasksCompleted} + ${incTask}`,
        studyMinutes: sql`${userActivityDays.studyMinutes} + ${incStudy}`,
        notesCreated: sql`${userActivityDays.notesCreated} + ${incNote}`,
        eventsCreated: sql`${userActivityDays.eventsCreated} + ${incEvent}`,
        updatedAt: now,
      },
    });

  const [p] = await tx.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
  if (!p) return;

  let nextStreak = p.streakDays || 0;
  if (p.lastActivityDate === todayKey) {
    nextStreak = Math.max(1, nextStreak);
  } else if (p.lastActivityDate === yesterdayKey) {
    nextStreak = nextStreak + 1;
  } else {
    nextStreak = 1;
  }
  const nextBest = Math.max(p.bestStreakDays || 0, nextStreak);

  await tx
    .update(profiles)
    .set({
      streakDays: nextStreak,
      bestStreakDays: nextBest,
      lastActivityDate: todayKey,
      updatedAt: now,
    })
    .where(eq(profiles.id, userId));
}

async function computeMetricForUserWindow(
  tx: DbTx,
  userId: string,
  metricType: string,
  startsAt: Date,
  endsAt: Date
): Promise<number> {
  if (metricType === 'STUDY_MINUTES') {
    const [row] = await tx
      .select({
        totalSec: sql<number>`COALESCE(SUM(${studySessions.durationSeconds}), 0)`,
      })
      .from(studySessions)
      .where(
        and(
          eq(studySessions.userId, userId),
          eq(studySessions.status, 'COMPLETED'),
          gte(studySessions.endedAt, startsAt),
          lte(studySessions.endedAt, endsAt)
        )
      );
    return Math.floor(Number(row?.totalSec || 0) / 60);
  }

  if (metricType === 'TASKS_COMPLETED') {
    const [row] = await tx
      .select({ value: count() })
      .from(tasks)
      .where(
        and(
          eq(tasks.userId, userId),
          eq(tasks.status, 'COMPLETED'),
          gte(tasks.completedAt, startsAt),
          lte(tasks.completedAt, endsAt)
        )
      );
    return Number(row?.value || 0);
  }

  if (metricType === 'ACTIVE_DAYS') {
    const startKey = getPeriodKeys(startsAt).DAILY;
    const endKey = getPeriodKeys(endsAt).DAILY;
    const [row] = await tx
      .select({ value: count() })
      .from(userActivityDays)
      .where(
        and(
          eq(userActivityDays.userId, userId),
          gte(userActivityDays.activityDate, startKey),
          lte(userActivityDays.activityDate, endKey)
        )
      );
    return Number(row?.value || 0);
  }

  return 0;
}

export async function recomputeChallengeInTx(tx: DbTx, challengeId: string) {
  const [challenge] = await tx
    .select()
    .from(challenges)
    .where(eq(challenges.id, challengeId))
    .limit(1);
  if (!challenge || challenge.status === 'CANCELLED') return { xpAwardedByUser: new Map<string, number>() };

  const participants = await tx
    .select()
    .from(challengeParticipants)
    .where(
      and(
        eq(challengeParticipants.challengeId, challenge.id),
        eq(challengeParticipants.inviteStatus, 'ACCEPTED')
      )
    );

  const now = new Date();
  const xpAwardedByUser = new Map<string, number>();

  for (const part of participants) {
    const progressValue = await computeMetricForUserWindow(
      tx,
      part.userId,
      challenge.metricType,
      challenge.startsAt,
      challenge.endsAt
    );

    const reached = progressValue >= challenge.targetValue;
    const newlyCompleted = reached && !part.completedAt;

    await tx
      .update(challengeParticipants)
      .set({
        progressValue,
        completedAt: part.completedAt || (newlyCompleted ? now : null),
        rewardClaimedAt: part.rewardClaimedAt || (newlyCompleted ? now : null),
        updatedAt: now,
      })
      .where(eq(challengeParticipants.id, part.id));

    if (newlyCompleted) {
      let gainedXp = 0;
      if (challenge.rewardXp > 0) {
        const xpIns = await tx
          .insert(xpTransactions)
          .values({
            userId: part.userId,
            amount: challenge.rewardXp,
            sourceType: 'CHALLENGE',
            sourceId: challenge.id,
            description: `Reto completado: ${challenge.title}`,
          })
          .onConflictDoNothing({
            target: [xpTransactions.userId, xpTransactions.sourceType, xpTransactions.sourceId],
          })
          .returning();
        if (xpIns.length > 0) {
          gainedXp += challenge.rewardXp;
        }
      }

      const gainedCoins =
        challenge.rewardCoins > 0
          ? await awardCoinsIdempotent(
              tx,
              part.userId,
              challenge.rewardCoins,
              'CHALLENGE',
              challenge.id,
              `Reto completado: ${challenge.title}`
            )
          : 0;

      if (gainedXp > 0) {
        const [pr] = await tx.select().from(profiles).where(eq(profiles.id, part.userId)).limit(1);
        if (pr) {
          const nextXp = pr.xp + gainedXp;
          const lvl = calculateLevelInfo(nextXp);
          await tx
            .update(profiles)
            .set({ xp: nextXp, level: lvl.level, rankTitle: lvl.rankTitle, updatedAt: now })
            .where(eq(profiles.id, part.userId));
        }
        xpAwardedByUser.set(part.userId, gainedXp);
      }

      // Also increment active season challenges_completed
      const activeSeasons = await tx
        .select()
        .from(seasons)
        .where(and(eq(seasons.status, 'ACTIVE'), lte(seasons.startsAt, now), gte(seasons.endsAt, now)));
      for (const s of activeSeasons) {
        await tx
          .insert(seasonStandings)
          .values({
            seasonId: s.id,
            userId: part.userId,
            xpEarned: gainedXp,
            challengesCompleted: 1,
          })
          .onConflictDoUpdate({
            target: [seasonStandings.seasonId, seasonStandings.userId],
            set: {
              xpEarned: sql`${seasonStandings.xpEarned} + ${gainedXp}`,
              challengesCompleted: sql`${seasonStandings.challengesCompleted} + 1`,
              updatedAt: now,
            },
          });
      }

      await tx.insert(notifications).values({
        userId: part.userId,
        type: 'CHALLENGE_COMPLETED',
        title: `¡Reto completado: ${challenge.title}!`,
        body: `Has cumplido la meta y recibido +${challenge.rewardXp} XP y +${gainedCoins} Study Coins.`,
        linkPath: '/gamification',
      });
    }
  }

  // Update challenge status if expired
  if (challenge.status === 'ACTIVE' && new Date(challenge.endsAt).getTime() <= now.getTime()) {
    await tx.update(challenges).set({ status: 'COMPLETED' }).where(eq(challenges.id, challenge.id));
  }

  return { xpAwardedByUser };
}

export async function recomputeChallengeById(challengeId: string) {
  return db.transaction(async (tx) => recomputeChallengeInTx(tx, challengeId));
}

async function syncActiveChallengesForUser(tx: DbTx, userId: string) {
  const myParts = await tx
    .select({ challengeId: challengeParticipants.challengeId })
    .from(challengeParticipants)
    .innerJoin(challenges, eq(challengeParticipants.challengeId, challenges.id))
    .where(
      and(
        eq(challengeParticipants.userId, userId),
        eq(challengeParticipants.inviteStatus, 'ACCEPTED'),
        eq(challenges.status, 'ACTIVE')
      )
    );

  for (const row of myParts) {
    await recomputeChallengeInTx(tx, row.challengeId);
  }
}

async function syncActiveSeasonForUser(
  tx: DbTx,
  userId: string,
  xpDelta: number,
  sourceType: RewardParams['sourceType'],
  studyMinutes = 0
) {
  const now = new Date();
  const activeSeasons = await tx
    .select()
    .from(seasons)
    .where(and(eq(seasons.status, 'ACTIVE'), lte(seasons.startsAt, now), gte(seasons.endsAt, now)));

  if (activeSeasons.length === 0) return;

  // Anti-spam cap: max 500 season XP credited per user per day
  const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const [todayXpRow] = await tx
    .select({ total: sql<number>`COALESCE(SUM(${xpTransactions.amount}), 0)` })
    .from(xpTransactions)
    .where(and(eq(xpTransactions.userId, userId), gte(xpTransactions.createdAt, startOfDay)));

  const todayTotal = Number(todayXpRow?.total || 0);
  const seasonXpAdd = todayTotal > 500 ? Math.max(0, 500 - (todayTotal - xpDelta)) : xpDelta;
  const taskAdd = sourceType === 'TASK' ? 1 : 0;
  const minutesAdd = sourceType === 'FOCUS' ? Math.max(0, studyMinutes) : 0;
  const quizAdd = sourceType === 'QUIZ_ARENA' ? 1 : 0;
  const resourceAdd = sourceType === 'RESOURCE_EXCHANGE' ? 1 : 0;
  const pointsAdd =
    Math.max(0, Math.round(seasonXpAdd * 1.25)) +
    (quizAdd > 0 ? 40 : 0) +
    (resourceAdd > 0 ? 30 : 0) +
    (taskAdd > 0 ? 15 : 0);

  for (const season of activeSeasons) {
    if (season.isPaused) continue;
    const [existingSt] = await tx
      .select({ seasonPoints: seasonStandings.seasonPoints })
      .from(seasonStandings)
      .where(and(eq(seasonStandings.seasonId, season.id), eq(seasonStandings.userId, userId)))
      .limit(1);
    const nextPoints = (existingSt?.seasonPoints || 0) + pointsAdd;
    const nextSeasonLevel = Math.max(1, Math.floor(nextPoints / 250) + 1);

    await tx
      .insert(seasonStandings)
      .values({
        seasonId: season.id,
        userId,
        xpEarned: Math.max(0, seasonXpAdd),
        seasonPoints: nextPoints,
        seasonLevel: nextSeasonLevel,
        studyMinutes: minutesAdd,
        tasksCompleted: taskAdd,
        challengesCompleted: 0,
        quizzesPlayed: quizAdd,
        missionsCompleted: 0,
        resourcesShared: resourceAdd,
      })
      .onConflictDoUpdate({
        target: [seasonStandings.seasonId, seasonStandings.userId],
        set: {
          xpEarned: sql`${seasonStandings.xpEarned} + ${Math.max(0, seasonXpAdd)}`,
          seasonPoints: nextPoints,
          seasonLevel: nextSeasonLevel,
          studyMinutes: sql`${seasonStandings.studyMinutes} + ${minutesAdd}`,
          tasksCompleted: sql`${seasonStandings.tasksCompleted} + ${taskAdd}`,
          quizzesPlayed: sql`${seasonStandings.quizzesPlayed} + ${quizAdd}`,
          resourcesShared: sql`${seasonStandings.resourcesShared} + ${resourceAdd}`,
          updatedAt: now,
        },
      });
  }
}

export async function finalizeSeasonById(seasonId: string, actorId?: string | null) {
  const result = await db.transaction(async (tx) => {
    const [season] = await tx.select().from(seasons).where(eq(seasons.id, seasonId)).limit(1);
    if (!season) throw new Error('Temporada no encontrada.');
    if (season.status === 'ENDED') throw new Error('Esta temporada ya fue finalizada.');

    const standings = await tx
      .select()
      .from(seasonStandings)
      .where(eq(seasonStandings.seasonId, season.id))
      .orderBy(desc(seasonStandings.xpEarned), desc(seasonStandings.studyMinutes), desc(seasonStandings.tasksCompleted));

    const cfg = (season.rewardsConfig || {}) as Record<string, { xp?: number; coins?: number }>;
    const top1 = cfg.top1 || { xp: 400, coins: 200 };
    const top2 = cfg.top2 || { xp: 250, coins: 120 };
    const top3 = cfg.top3 || { xp: 150, coins: 75 };
    const participant = cfg.participant || { xp: 40, coins: 20 };

    const now = new Date();
    const notifiedIds: string[] = [];

    for (let i = 0; i < standings.length; i++) {
      const row = standings[i];
      const rank = i + 1;
      const tier = rank === 1 ? top1 : rank === 2 ? top2 : rank === 3 ? top3 : participant;
      const rewardXp = Math.max(0, Number(tier.xp || 0));
      const rewardCoins = Math.max(0, Number(tier.coins || 0));

      let grantedXp = 0;
      if (rewardXp > 0) {
        const xIns = await tx
          .insert(xpTransactions)
          .values({
            userId: row.userId,
            amount: rewardXp,
            sourceType: 'SEASON_REWARD',
            sourceId: season.id,
            description: `Temporada "${season.name}" — Puesto #${rank}`,
          })
          .onConflictDoNothing({
            target: [xpTransactions.userId, xpTransactions.sourceType, xpTransactions.sourceId],
          })
          .returning();

        if (xIns.length > 0) {
          grantedXp = rewardXp;
          const [pr] = await tx.select().from(profiles).where(eq(profiles.id, row.userId)).limit(1);
          if (pr) {
            const nextXp = pr.xp + grantedXp;
            const lvl = calculateLevelInfo(nextXp);
            await tx
              .update(profiles)
              .set({ xp: nextXp, level: lvl.level, rankTitle: lvl.rankTitle, updatedAt: now })
              .where(eq(profiles.id, row.userId));
          }
        }
      }

      const grantedCoins =
        rewardCoins > 0
          ? await awardCoinsIdempotent(
              tx,
              row.userId,
              rewardCoins,
              'SEASON_REWARD',
              season.id,
              `Premio temporada "${season.name}" (#${rank})`,
              'SEASON_REWARD'
            )
          : 0;

      await tx
        .update(seasonStandings)
        .set({
          rankPosition: rank,
          rewardXp: grantedXp,
          rewardCoins: grantedCoins,
          rewardedAt: now,
          updatedAt: now,
        })
        .where(eq(seasonStandings.id, row.id));

      await tx.insert(notifications).values({
        userId: row.userId,
        type: 'SEASON_ENDED',
        title: `Temporada "${season.name}" finalizada`,
        body: `Terminaste en el puesto #${rank} y recibiste +${grantedXp} XP y +${grantedCoins} Study Coins.`,
        linkPath: '/gamification',
      });
      notifiedIds.push(row.userId);
    }

    const [updatedSeason] = await tx
      .update(seasons)
      .set({ status: 'ENDED', finalizedAt: now })
      .where(eq(seasons.id, season.id))
      .returning();

    if (actorId) {
      await tx.insert(adminLogs).values({
        actorId,
        action: 'SEASON_FINALIZED',
        targetType: 'SEASON',
        targetId: season.id,
        metadata: { participantsRewarded: standings.length },
      });
    }

    return { season: updatedSeason, notifiedIds, count: standings.length };
  });

  if (result.notifiedIds.length > 0) {
    broadcastToUsers(result.notifiedIds, { type: 'gamification:updated', payload: { refresh: true } });
    broadcastToUsers(result.notifiedIds, { type: 'notification:new', payload: { refresh: true } });
  }

  return result;
}

export interface RewardParams {
  amount: number;
  sourceType:
    | 'TASK'
    | 'NOTE'
    | 'ACHIEVEMENT'
    | 'MISSION'
    | 'FOCUS'
    | 'GRADE'
    | 'EVENT'
    | 'ACADEMY'
    | 'STUDY_ROOM_CHALLENGE'
    | 'STUDY_ROOM_SESSION'
    | 'PARTY_MATCH'
    | 'PARTY_RULE'
    | 'GAME_MATCH'
    | 'QUIZ_ARENA'
    | 'RESOURCE_EXCHANGE'
    | 'SEASON_LEVEL'
    | 'PORTFOLIO';
  sourceId: string;
  description: string;
  missionActionType?: string;
  activityMetrics?: {
    studyMinutes?: number;
  };
}

function getCoinRewardForSource(sourceType: RewardParams['sourceType'], xpAmount: number): number {
  switch (sourceType) {
    case 'TASK':
      return 5;
    case 'FOCUS':
    case 'STUDY_ROOM_SESSION':
      return Math.max(2, Math.floor(xpAmount / 3));
    case 'NOTE':
      return 3;
    case 'GRADE':
      return 2;
    case 'EVENT':
    case 'STUDY_ROOM_CHALLENGE':
      return 2;
    case 'ACADEMY':
      return Math.max(2, Math.floor(xpAmount / 10));
    case 'GAME_MATCH':
    case 'QUIZ_ARENA':
      return Math.max(4, Math.min(40, Math.round(xpAmount / 3)));
    case 'RESOURCE_EXCHANGE':
      return 12;
    case 'PORTFOLIO':
      return 8;
    case 'SEASON_LEVEL':
    case 'PARTY_MATCH':
    case 'PARTY_RULE':
      return 0;
    default:
      return 0;
  }
}

export async function awardXpAndEvaluate(userId: string, params: RewardParams) {
  await ensureStructuralCatalogs();

  let effectiveAmount = params.amount;
  if (effectiveAmount > 0) {
    try {
      const cfg = await getMergedPlatformSettings();
      const mult = cfg.gamificationConfig.xpMultiplier;
      if (Number.isFinite(mult) && mult > 0 && mult !== 1) {
        effectiveAmount = Math.max(1, Math.round(effectiveAmount * mult));
      }
    } catch {
      // keep base amount
    }
  }

  const result = await db.transaction(async (tx) => {
    let xpAdded = 0;
    let coinsAdded = 0;

    if (effectiveAmount > 0) {
      const inserted = await tx
        .insert(xpTransactions)
        .values({
          userId,
          amount: effectiveAmount,
          sourceType: params.sourceType,
          sourceId: params.sourceId,
          description: params.description,
        })
        .onConflictDoNothing({
          target: [xpTransactions.userId, xpTransactions.sourceType, xpTransactions.sourceId],
        })
        .returning();

      if (inserted.length > 0) {
        xpAdded += effectiveAmount;
        const baseCoins = getCoinRewardForSource(params.sourceType, effectiveAmount);
        if (baseCoins > 0) {
          coinsAdded += await awardCoinsIdempotent(
            tx,
            userId,
            baseCoins,
            params.sourceType,
            params.sourceId,
            params.description
          );
        }
      }
    }

    // Record valid academic activity & verified streak (never on login)
    await recordValidAcademicActivity(tx, userId, params.sourceType, params.activityMetrics?.studyMinutes || 0);

    // Update missions matching missionActionType
    if (params.missionActionType) {
      const activeMissions = await tx
        .select()
        .from(missions)
        .where(and(eq(missions.isActive, true), eq(missions.actionType, params.missionActionType)));

      const periodKeys = getPeriodKeys();

      for (const m of activeMissions) {
        const freq = String(m.frequency || 'SPECIAL').toUpperCase();
        const periodKey =
          freq === 'SEASONAL'
            ? `SEASON:${m.seasonId || 'CURRENT'}`
            : freq === 'EVENT'
            ? `EVENT:${m.startsAt ? new Date(m.startsAt).toISOString().slice(0, 10) : 'ACTIVE'}`
            : periodKeys[freq as keyof typeof periodKeys] || 'SPECIAL';
        const existingUm = await tx
          .select()
          .from(userMissions)
          .where(
            and(
              eq(userMissions.userId, userId),
              eq(userMissions.missionId, m.id),
              eq(userMissions.periodKey, periodKey)
            )
          )
          .limit(1);

        let um = existingUm[0];
        if (!um) {
          const [createdUm] = await tx
            .insert(userMissions)
            .values({
              userId,
              missionId: m.id,
              periodKey,
              progress: 0,
            })
            .returning();
          um = createdUm;
        }

        if (!um.completedAt) {
          const nextProgress = Math.min(m.targetCount, um.progress + 1);
          const isNowCompleted = nextProgress >= m.targetCount;
          await tx
            .update(userMissions)
            .set({
              progress: nextProgress,
              completedAt: isNowCompleted ? new Date() : null,
              claimedAt: isNowCompleted ? new Date() : null,
              updatedAt: new Date(),
            })
            .where(eq(userMissions.id, um.id));

          if (isNowCompleted) {
            const mSourceId = `${m.id}:${periodKey}`;
            const coinAmt = m.coinReward ?? 10;
            const mTx = await tx
              .insert(xpTransactions)
              .values({
                userId,
                amount: m.xpReward,
                sourceType: 'MISSION',
                sourceId: mSourceId,
                description: `Misión completada: ${m.title}`,
              })
              .onConflictDoNothing({
                target: [xpTransactions.userId, xpTransactions.sourceType, xpTransactions.sourceId],
              })
              .returning();

            if (mTx.length > 0) {
              xpAdded += m.xpReward;
              coinsAdded += await awardCoinsIdempotent(
                tx,
                userId,
                coinAmt,
                'MISSION',
                mSourceId,
                `Misión completada: ${m.title}`
              );
              await tx.insert(notifications).values({
                userId,
                type: 'ACHIEVEMENT',
                title: 'Misión completada',
                body: `Has completado "${m.title}" (+${m.xpReward} XP, +${coinAmt} Coins).`,
                linkPath: '/misiones',
              });
            }
          }
        }
      }
    }

    // Evaluate achievements
    const allAchievements = await tx.select().from(achievements);
    const unlockedRows = await tx
      .select({ achievementId: userAchievements.achievementId })
      .from(userAchievements)
      .where(eq(userAchievements.userId, userId));
    const unlockedSet = new Set(unlockedRows.map((r) => r.achievementId));

    const [{ value: completedTasksCount }] = await tx
      .select({ value: count() })
      .from(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.status, 'COMPLETED')));

    const [{ value: notesCount }] = await tx
      .select({ value: count() })
      .from(notes)
      .where(eq(notes.userId, userId));

    const [{ value: eventsCount }] = await tx
      .select({ value: count() })
      .from(calendarEvents)
      .where(eq(calendarEvents.userId, userId));

    const [{ value: classesCount }] = await tx
      .select({ value: count() })
      .from(classMembers)
      .where(eq(classMembers.userId, userId));

    const [{ totalStudySeconds }] = await tx
      .select({
        totalStudySeconds: sql<number>`COALESCE(SUM(${studySessions.durationSeconds}), 0)`,
      })
      .from(studySessions)
      .where(and(eq(studySessions.userId, userId), eq(studySessions.status, 'COMPLETED')));

    const [gameStatRow] = await tx
      .select()
      .from(gameStats)
      .where(eq(gameStats.userId, userId))
      .limit(1);

    const statsMap: Record<string, number> = {
      TASKS_COMPLETED: Number(completedTasksCount || 0),
      NOTES_CREATED: Number(notesCount || 0),
      EVENTS_CREATED: Number(eventsCount || 0),
      CLASSES_JOINED: Number(classesCount || 0),
      STUDY_MINUTES: Math.floor(Number(totalStudySeconds || 0) / 60),
      GAME_MATCHES_PLAYED: Number(gameStatRow?.matchesPlayed || 0),
      GAME_WINS: Number(gameStatRow?.matchesWon || 0),
      GAME_CAPTURES: Number(gameStatRow?.capturesCount || 0),
      PROP_HUNT_WINS: Number(gameStatRow?.propHuntWins || 0),
    };

    const newlyUnlocked: string[] = [];

    for (const ach of allAchievements) {
      if (unlockedSet.has(ach.id)) continue;
      const currentVal = statsMap[ach.conditionType] || 0;
      if (currentVal >= ach.conditionTarget) {
        const ua = await tx
          .insert(userAchievements)
          .values({ userId, achievementId: ach.id })
          .onConflictDoNothing({ target: [userAchievements.userId, userAchievements.achievementId] })
          .returning();

        if (ua.length > 0) {
          newlyUnlocked.push(ach.name);
          const aTx = await tx
            .insert(xpTransactions)
            .values({
              userId,
              amount: ach.xpReward,
              sourceType: 'ACHIEVEMENT',
              sourceId: ach.id,
              description: `Logro desbloqueado: ${ach.name}`,
            })
            .onConflictDoNothing({
              target: [xpTransactions.userId, xpTransactions.sourceType, xpTransactions.sourceId],
            })
            .returning();

          if (aTx.length > 0) {
            xpAdded += ach.xpReward;
            coinsAdded += await awardCoinsIdempotent(
              tx,
              userId,
              15,
              'ACHIEVEMENT',
              ach.id,
              `Logro desbloqueado: ${ach.name}`
            );
          }

          await tx.insert(notifications).values({
            userId,
            type: 'ACHIEVEMENT',
            title: 'Logro desbloqueado',
            body: `Has obtenido "${ach.name}" (+${ach.xpReward} XP, +15 Coins).`,
            linkPath: '/gamification',
          });
        }
      }
    }

    const [profileRow] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1);

    let newLevel = profileRow?.level || 1;
    let newXp = profileRow?.xp || 0;
    let leveledUp = false;

    if (xpAdded > 0 && profileRow) {
      newXp = profileRow.xp + xpAdded;
      const lvlInfo = calculateLevelInfo(newXp);
      leveledUp = lvlInfo.level > profileRow.level;
      newLevel = lvlInfo.level;

      await tx
        .update(profiles)
        .set({
          xp: newXp,
          level: lvlInfo.level,
          rankTitle: lvlInfo.rankTitle,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, userId));

      if (leveledUp) {
        await tx.insert(notifications).values({
          userId,
          type: 'SYSTEM',
          title: `¡Nivel ${lvlInfo.level} alcanzado!`,
          body: `Has ascendido al rango ${lvlInfo.rankTitle}.`,
          linkPath: '/gamification',
        });
      }
    }

    // Sync active friend challenges and active competitive season
    await syncActiveSeasonForUser(
      tx,
      userId,
      xpAdded,
      params.sourceType,
      params.activityMetrics?.studyMinutes || 0
    );
    await syncActiveChallengesForUser(tx, userId);

    return { xpAdded, coinsAdded, newXp, newLevel, leveledUp, newlyUnlocked };
  });

  if (result.xpAdded > 0 || result.coinsAdded > 0 || result.newlyUnlocked.length > 0) {
    broadcastToUser(userId, {
      type: 'gamification:updated',
      payload: result,
    });
    broadcastToUser(userId, {
      type: 'notification:new',
      payload: { refresh: true },
    });
  }

  return result;
}
