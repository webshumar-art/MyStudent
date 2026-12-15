import crypto from 'crypto';
import { and, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  exams,
  notes,
  posts,
  profiles,
  studySessions,
  tasks,
  userActivityLogs,
} from '../db/schema.ts';

export const MAX_ACTIVITY_HISTORY_DAYS = 30;
export const DEFAULT_ACTIVITY_HISTORY_DAYS = 7;

export type UserActivityEventType =
  | 'SESSION_START'
  | 'SESSION_END'
  | 'NAVIGATION'
  | 'ACTIVITY_HINT'
  | 'ROOM_JOIN'
  | 'VOICE_JOIN'
  | 'SCREEN_SHARE'
  | 'ACADEMIC_ACTION'
  | 'STUDY_ACTION'
  | 'COMMUNITY_ACTION'
  | 'PARTY_ACTION'
  | 'GAME_ACTION'
  | 'AI_ACTION'
  | 'PROFILE_ACTION';

export interface RecordUserActivityInput {
  userId: string;
  eventType?: UserActivityEventType;
  route?: string;
  subTab?: string;
  activity: string;
  roomContext?: string;
  metadata?: Record<string, unknown>;
}

export interface ActivityHistoryTimelineEntry {
  id: string;
  source: 'LIVE_LOG' | 'ACADEMIC_RECORD';
  eventType: string;
  route: string;
  routeLabel: string;
  subTab: string;
  activity: string;
  roomContext: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

const ROUTE_LABELS: Record<string, string> = {
  dashboard: 'Inicio',
  study: 'Estudio',
  party: 'MyStudent Party',
  games: 'Hide & Seek 3D',
  ai: 'MyStudent AI',
  community: 'Comunidad',
  calendar: 'Calendario',
  profile: 'Perfil',
  admin: 'Administración',
};

export function formatActivityRouteLabel(route: string, subTab?: string): string {
  const base = ROUTE_LABELS[route] || route || 'Inicio';
  return subTab ? `${base} / ${subTab}` : base;
}

let tableEnsured = false;
let ensurePromise: Promise<boolean> | null = null;
let lastPruneAt = 0;

// In-memory ring buffer per user (used when DB is offline + speeds up recent deduplication)
const recentDedupeKeyByUser = new Map<string, { key: string; ts: number }>();
const memoryFallbackLogs = new Map<string, ActivityHistoryTimelineEntry[]>();

export async function ensureActivityHistoryTable(): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  if (tableEnsured) return true;
  if (ensurePromise) return ensurePromise;

  ensurePromise = (async () => {
    try {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS public.user_activity_logs (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          event_type text NOT NULL DEFAULT 'NAVIGATION',
          route text NOT NULL DEFAULT 'dashboard',
          sub_tab text NOT NULL DEFAULT '',
          activity text NOT NULL DEFAULT '',
          room_context text NOT NULL DEFAULT '',
          metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
          created_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS user_activity_logs_user_created_idx
          ON public.user_activity_logs (user_id, created_at DESC)
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS user_activity_logs_created_idx
          ON public.user_activity_logs (created_at DESC)
      `);
      tableEnsured = true;
      return true;
    } catch (err) {
      console.warn('[ActivityHistory] ensureActivityHistoryTable skipped:', err);
      return false;
    } finally {
      ensurePromise = null;
    }
  })();

  return ensurePromise;
}

export async function pruneExpiredActivityLogs(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastPruneAt < 30 * 60_000) return;
  lastPruneAt = now;

  // Prune in-memory fallback older than 30 days
  const cutoffMs = now - MAX_ACTIVITY_HISTORY_DAYS * 86_400_000;
  for (const [uid, list] of memoryFallbackLogs.entries()) {
    const filtered = list.filter((item) => new Date(item.createdAt).getTime() >= cutoffMs);
    if (filtered.length === 0) {
      memoryFallbackLogs.delete(uid);
    } else {
      memoryFallbackLogs.set(uid, filtered);
    }
  }

  if (!isDatabaseConfigured()) return;
  try {
    const ready = await ensureActivityHistoryTable();
    if (!ready) return;
    await db.execute(sql`
      DELETE FROM public.user_activity_logs
      WHERE created_at < NOW() - INTERVAL '30 days'
    `);
  } catch {
    // non-fatal cleanup error
  }
}

export async function recordUserActivity(input: RecordUserActivityInput): Promise<void> {
  const userId = String(input.userId || '').trim();
  if (!userId) return;

  const eventType = input.eventType || 'NAVIGATION';
  const route = String(input.route || 'dashboard').slice(0, 64);
  const subTab = String(input.subTab || '').slice(0, 64);
  const activity = String(input.activity || '').trim().slice(0, 180);
  const roomContext = String(input.roomContext || '').trim().slice(0, 140);
  if (!activity) return;

  const now = Date.now();
  // Prevent spam when heartbeats or repeated state events fire for the exact same route/activity within 20s
  if (eventType === 'NAVIGATION' || eventType === 'ACTIVITY_HINT') {
    const key = `${eventType}|${route}|${subTab}|${activity}|${roomContext}`;
    const prev = recentDedupeKeyByUser.get(userId);
    if (prev && prev.key === key && now - prev.ts < 20_000) {
      return;
    }
    recentDedupeKeyByUser.set(userId, { key, ts: now });
  }

  const nowIso = new Date(now).toISOString();
  const memEntry: ActivityHistoryTimelineEntry = {
    id: crypto.randomUUID(),
    source: 'LIVE_LOG',
    eventType,
    route,
    routeLabel: formatActivityRouteLabel(route, subTab),
    subTab,
    activity,
    roomContext,
    metadata: input.metadata || {},
    createdAt: nowIso,
  };

  const memList = memoryFallbackLogs.get(userId) || [];
  memList.unshift(memEntry);
  if (memList.length > 250) memList.length = 250;
  memoryFallbackLogs.set(userId, memList);

  void pruneExpiredActivityLogs(false);

  if (!isDatabaseConfigured()) return;
  try {
    const ready = await ensureActivityHistoryTable();
    if (!ready) return;
    await db.insert(userActivityLogs).values({
      userId,
      eventType,
      route,
      subTab,
      activity,
      roomContext,
      metadataJson: input.metadata || {},
      createdAt: new Date(now),
    });
  } catch {
    // Fallback already stored in memory buffer
  }
}

export function clampHistoryDays(rawDays: unknown): number {
  const parsed = Number(rawDays);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_ACTIVITY_HISTORY_DAYS;
  return Math.min(MAX_ACTIVITY_HISTORY_DAYS, Math.max(1, Math.round(parsed)));
}

export function classifyApiActivity(
  method: string,
  rawPath: string
): {
  eventType: UserActivityEventType;
  route: string;
  subTab: string;
  activity: string;
  roomContext?: string;
} | null {
  const m = method.toUpperCase();
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(m)) return null;

  const path = rawPath.split('?')[0] || '';
  // Skip high-frequency telemetry, acknowledgements & admin operations
  if (
    path.startsWith('/api/admin') ||
    path.includes('/heartbeat') ||
    path.includes('/presence') ||
    path.includes('/announcements/') ||
    path.startsWith('/api/notifications/read') ||
    path.startsWith('/api/ai/queue/')
  ) {
    return null;
  }

  if (path.startsWith('/api/academic/tasks')) {
    return {
      eventType: 'ACADEMIC_ACTION',
      route: 'study',
      subTab: 'tasks',
      activity:
        m === 'POST'
          ? 'Creó una nueva tarea académica'
          : m === 'DELETE'
          ? 'Eliminó una tarea académica'
          : 'Actualizó una tarea académica',
    };
  }
  if (path.startsWith('/api/academic/notes')) {
    return {
      eventType: 'ACADEMIC_ACTION',
      route: 'study',
      subTab: 'notes',
      activity:
        m === 'POST'
          ? 'Creó o guardó un apunte'
          : m === 'DELETE'
          ? 'Eliminó un apunte'
          : 'Editó un apunte de estudio',
    };
  }
  if (path.startsWith('/api/academic/subjects')) {
    return {
      eventType: 'ACADEMIC_ACTION',
      route: 'study',
      subTab: 'subjects',
      activity:
        m === 'POST'
          ? 'Añadió una asignatura'
          : m === 'DELETE'
          ? 'Eliminó una asignatura'
          : 'Actualizó una asignatura',
    };
  }
  if (path.startsWith('/api/academic/exams')) {
    return {
      eventType: 'ACADEMIC_ACTION',
      route: 'study',
      subTab: 'exams',
      activity:
        m === 'POST'
          ? 'Registró un examen próximo'
          : m === 'DELETE'
          ? 'Eliminó un examen'
          : 'Actualizó un examen',
    };
  }
  if (path.startsWith('/api/academic/grades')) {
    return {
      eventType: 'ACADEMIC_ACTION',
      route: 'study',
      subTab: 'grades',
      activity: m === 'POST' ? 'Registró una calificación' : 'Actualizó sus calificaciones',
    };
  }
  if (path.startsWith('/api/study-rooms')) {
    const roomMatch = path.match(/^\/api\/study-rooms\/([^/]+)/);
    return {
      eventType: 'STUDY_ACTION',
      route: 'study',
      subTab: 'rooms',
      activity: path.includes('/messages')
        ? 'Envió un mensaje en Sala de Estudio'
        : path.includes('/whiteboard')
        ? 'Trabajó en la pizarra de Sala de Estudio'
        : 'Interactuó en Sala de Estudio',
      roomContext: roomMatch && roomMatch[1] ? `Sala ${roomMatch[1].slice(0, 8)}` : '',
    };
  }
  if (path.startsWith('/api/study')) {
    return {
      eventType: 'STUDY_ACTION',
      route: 'study',
      subTab: 'timer',
      activity: path.includes('/complete')
        ? 'Completó una sesión de estudio'
        : path.includes('/pause')
        ? 'Pausó su sesión de estudio'
        : 'Gestionó su temporizador de estudio',
    };
  }
  if (path.startsWith('/api/schedule') || path.startsWith('/api/reminders')) {
    return {
      eventType: 'ACADEMIC_ACTION',
      route: 'calendar',
      subTab: '',
      activity: path.startsWith('/api/schedule')
        ? 'Modificó su horario de clases'
        : 'Gestionó recordatorios del calendario',
    };
  }
  if (path.startsWith('/api/ai')) {
    return {
      eventType: 'AI_ACTION',
      route: 'ai',
      subTab: '',
      activity: path.includes('/flashcards') || path.includes('/quiz')
        ? 'Generó flashcards o test con MyStudent AI'
        : path.includes('/documents') || path.includes('/upload')
        ? 'Subió o procesó documentos en MyStudent AI'
        : 'Consultó a MyStudent AI',
    };
  }
  if (path.startsWith('/api/academy')) {
    return {
      eventType: 'STUDY_ACTION',
      route: 'study',
      subTab: 'academy',
      activity: 'Practicó o completó una lección en Academy',
    };
  }
  if (path.startsWith('/api/party')) {
    return {
      eventType: 'PARTY_ACTION',
      route: 'party',
      subTab: '',
      activity: path.includes('/join')
        ? 'Se unió a una sala de MyStudent Party'
        : path.includes('/create')
        ? 'Creó una partida de MyStudent Party'
        : 'Participó en MyStudent Party',
    };
  }
  if (path.startsWith('/api/community') || path.startsWith('/api/social') || path.startsWith('/api/classes')) {
    return {
      eventType: 'COMMUNITY_ACTION',
      route: 'community',
      subTab: '',
      activity: path.includes('/posts')
        ? 'Publicó o interactuó en el muro de Comunidad'
        : path.includes('/messages')
        ? 'Envió un mensaje directo o grupal'
        : 'Interactuó en Comunidad / Clases / Amigos',
    };
  }
  if (path.startsWith('/api/gamification')) {
    return {
      eventType: 'PROFILE_ACTION',
      route: 'profile',
      subTab: '',
      activity: path.includes('/focus-complete')
        ? 'Completó sesión de enfoque (XP)'
        : path.includes('/store')
        ? 'Canjeó o equipó un cosmético de tienda'
        : 'Participó en retos o misiones',
    };
  }
  if (path.startsWith('/api/audio')) {
    return {
      eventType: 'STUDY_ACTION',
      route: 'study',
      subTab: 'music',
      activity: 'Reprodujo música de concentración',
    };
  }
  if (path.startsWith('/api/auth/profile') || path.startsWith('/api/auth/onboarding')) {
    return {
      eventType: 'PROFILE_ACTION',
      route: 'profile',
      subTab: '',
      activity: 'Actualizó su perfil personal',
    };
  }
  return null;
}

export async function getUserActivityHistory(
  targetUserId: string,
  options: { days?: number; route?: string; q?: string; limit?: number } = {}
) {
  const rangeDays = clampHistoryDays(options.days);
  const now = new Date();
  const sinceDate = new Date(now.getTime() - rangeDays * 86_400_000);
  const hardMaxCapDate = new Date(now.getTime() - MAX_ACTIVITY_HISTORY_DAYS * 86_400_000);
  const effectiveSince = sinceDate > hardMaxCapDate ? sinceDate : hardMaxCapDate;

  const routeFilter = String(options.route || '').trim();
  const searchQuery = String(options.q || '').trim().toLowerCase();
  const limit = Math.min(500, Math.max(20, Number(options.limit || 300)));

  void pruneExpiredActivityLogs(false);

  const [userRow] = await db
    .select({
      id: profiles.id,
      displayName: profiles.displayName,
      username: profiles.username,
      email: profiles.email,
      avatarUrl: profiles.avatarUrl,
      role: profiles.role,
      status: profiles.status,
      lastSeenAt: profiles.lastSeenAt,
      lastActiveAt: profiles.lastActiveAt,
      lastRoute: profiles.lastRoute,
      lastSubTab: profiles.lastSubTab,
      currentActivity: profiles.currentActivity,
    })
    .from(profiles)
    .where(eq(profiles.id, targetUserId))
    .limit(1);

  if (!userRow) return null;

  let dbLogs: ActivityHistoryTimelineEntry[] = [];
  const tableReady = await ensureActivityHistoryTable();

  if (isDatabaseConfigured() && tableReady) {
    try {
      const logConds = [
        eq(userActivityLogs.userId, targetUserId),
        gte(userActivityLogs.createdAt, effectiveSince),
        lte(userActivityLogs.createdAt, now),
      ];
      if (routeFilter) {
        logConds.push(eq(userActivityLogs.route, routeFilter));
      }
      if (searchQuery) {
        logConds.push(
          or(
            ilike(userActivityLogs.activity, `%${searchQuery}%`),
            ilike(userActivityLogs.route, `%${searchQuery}%`),
            ilike(userActivityLogs.subTab, `%${searchQuery}%`),
            ilike(userActivityLogs.roomContext, `%${searchQuery}%`)
          )!
        );
      }

      const rawLogs = await db
        .select()
        .from(userActivityLogs)
        .where(and(...logConds))
        .orderBy(desc(userActivityLogs.createdAt))
        .limit(limit);

      dbLogs = rawLogs.map((row) => ({
        id: row.id,
        source: 'LIVE_LOG',
        eventType: row.eventType,
        route: row.route,
        routeLabel: formatActivityRouteLabel(row.route, row.subTab),
        subTab: row.subTab,
        activity: row.activity,
        roomContext: row.roomContext,
        metadata: row.metadataJson || {},
        createdAt: new Date(row.createdAt).toISOString(),
      }));
    } catch (err) {
      console.warn('[ActivityHistory] Query user_activity_logs fallback:', err);
    }
  } else {
    dbLogs = (memoryFallbackLogs.get(targetUserId) || []).filter((item) => {
      const ts = new Date(item.createdAt).getTime();
      if (ts < effectiveSince.getTime() || ts > now.getTime()) return false;
      if (routeFilter && item.route !== routeFilter) return false;
      if (searchQuery) {
        const hay = `${item.activity} ${item.route} ${item.subTab} ${item.roomContext}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      return true;
    });
  }

  // Augment with existing domain records from the last 1..30 days so admins also see historical tasks/sessions/notes/posts/exams
  const syntheticEntries: ActivityHistoryTimelineEntry[] = [];
  if (isDatabaseConfigured()) {
    try {
      const [recentTasks, recentNotes, recentSessions, recentPosts, recentExams] = await Promise.all([
        db
          .select({
            id: tasks.id,
            title: tasks.title,
            status: tasks.status,
            createdAt: tasks.createdAt,
            completedAt: tasks.completedAt,
          })
          .from(tasks)
          .where(and(eq(tasks.userId, targetUserId), gte(tasks.createdAt, effectiveSince)))
          .orderBy(desc(tasks.createdAt))
          .limit(60),
        db
          .select({
            id: notes.id,
            title: notes.title,
            category: notes.category,
            createdAt: notes.createdAt,
          })
          .from(notes)
          .where(and(eq(notes.userId, targetUserId), gte(notes.createdAt, effectiveSince)))
          .orderBy(desc(notes.createdAt))
          .limit(60),
        db
          .select({
            id: studySessions.id,
            description: studySessions.description,
            status: studySessions.status,
            durationSeconds: studySessions.durationSeconds,
            startedAt: studySessions.startedAt,
          })
          .from(studySessions)
          .where(and(eq(studySessions.userId, targetUserId), gte(studySessions.startedAt, effectiveSince)))
          .orderBy(desc(studySessions.startedAt))
          .limit(60),
        db
          .select({
            id: posts.id,
            content: posts.content,
            scopeType: posts.scopeType,
            createdAt: posts.createdAt,
          })
          .from(posts)
          .where(and(eq(posts.authorId, targetUserId), gte(posts.createdAt, effectiveSince)))
          .orderBy(desc(posts.createdAt))
          .limit(60),
        db
          .select({
            id: exams.id,
            title: exams.title,
            createdAt: exams.createdAt,
          })
          .from(exams)
          .where(and(eq(exams.userId, targetUserId), gte(exams.createdAt, effectiveSince)))
          .orderBy(desc(exams.createdAt))
          .limit(40),
      ]);

      for (const t of recentTasks) {
        syntheticEntries.push({
          id: `task-${t.id}`,
          source: 'ACADEMIC_RECORD',
          eventType: 'ACADEMIC_ACTION',
          route: 'study',
          routeLabel: formatActivityRouteLabel('study', 'tasks'),
          subTab: 'tasks',
          activity:
            t.status === 'COMPLETED'
              ? `Completó tarea: "${t.title}"`
              : `Creó tarea: "${t.title}"`,
          roomContext: '',
          metadata: { taskId: t.id, status: t.status },
          createdAt: new Date(t.completedAt || t.createdAt).toISOString(),
        });
      }
      for (const n of recentNotes) {
        syntheticEntries.push({
          id: `note-${n.id}`,
          source: 'ACADEMIC_RECORD',
          eventType: 'ACADEMIC_ACTION',
          route: 'study',
          routeLabel: formatActivityRouteLabel('study', 'notes'),
          subTab: 'notes',
          activity: `Creó apunte: "${n.title}"`,
          roomContext: '',
          metadata: { noteId: n.id, category: n.category },
          createdAt: new Date(n.createdAt).toISOString(),
        });
      }
      for (const s of recentSessions) {
        const mins = Math.round((s.durationSeconds || 0) / 60);
        syntheticEntries.push({
          id: `study-${s.id}`,
          source: 'ACADEMIC_RECORD',
          eventType: 'STUDY_ACTION',
          route: 'study',
          routeLabel: formatActivityRouteLabel('study', 'timer'),
          subTab: 'timer',
          activity: `Sesión de estudio (${mins} min)${s.description ? `: ${s.description}` : ''}`,
          roomContext: '',
          metadata: { sessionId: s.id, status: s.status, durationMinutes: mins },
          createdAt: new Date(s.startedAt).toISOString(),
        });
      }
      for (const p of recentPosts) {
        const snippet = p.content.length > 75 ? `${p.content.slice(0, 75)}...` : p.content;
        syntheticEntries.push({
          id: `post-${p.id}`,
          source: 'ACADEMIC_RECORD',
          eventType: 'COMMUNITY_ACTION',
          route: 'community',
          routeLabel: formatActivityRouteLabel('community'),
          subTab: '',
          activity: `Publicó en Comunidad (${p.scopeType}): "${snippet}"`,
          roomContext: '',
          metadata: { postId: p.id, scopeType: p.scopeType },
          createdAt: new Date(p.createdAt).toISOString(),
        });
      }
      for (const ex of recentExams) {
        syntheticEntries.push({
          id: `exam-${ex.id}`,
          source: 'ACADEMIC_RECORD',
          eventType: 'ACADEMIC_ACTION',
          route: 'study',
          routeLabel: formatActivityRouteLabel('study', 'exams'),
          subTab: 'exams',
          activity: `Registró examen: "${ex.title}"`,
          roomContext: '',
          metadata: { examId: ex.id },
          createdAt: new Date(ex.createdAt).toISOString(),
        });
      }
    } catch {
      // ignore fallback DB errors
    }
  }

  const filteredSynthetic = syntheticEntries.filter((item) => {
    if (routeFilter && item.route !== routeFilter) return false;
    if (searchQuery) {
      const hay = `${item.activity} ${item.route} ${item.subTab}`.toLowerCase();
      if (!hay.includes(searchQuery)) return false;
    }
    return true;
  });

  // Merge live logs + historical academic records, sort newest first
  const combined = [...dbLogs, ...filteredSynthetic]
    .filter((entry) => new Date(entry.createdAt).getTime() >= effectiveSince.getTime())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);

  // Compute summary breakdown ("Dónde ha estado" y días activos)
  const routeCounts = new Map<string, { route: string; label: string; count: number }>();
  const activeDaysSet = new Set<string>();
  const roomsSet = new Set<string>();

  for (const item of combined) {
    const dayKey = item.createdAt.slice(0, 10);
    activeDaysSet.add(dayKey);
    if (item.roomContext) roomsSet.add(item.roomContext);

    const existing = routeCounts.get(item.route);
    if (existing) {
      existing.count += 1;
    } else {
      routeCounts.set(item.route, {
        route: item.route,
        label: ROUTE_LABELS[item.route] || item.route || 'Inicio',
        count: 1,
      });
    }
  }

  const totalEvents = combined.length;
  const routeBreakdown = Array.from(routeCounts.values())
    .sort((a, b) => b.count - a.count)
    .map((entry) => ({
      ...entry,
      percentage: totalEvents > 0 ? Math.round((entry.count / totalEvents) * 100) : 0,
    }));

  return {
    user: {
      id: userRow.id,
      displayName: userRow.displayName || userRow.username || 'Estudiante',
      username: userRow.username,
      email: userRow.email,
      avatarUrl: userRow.avatarUrl,
      role: userRow.role,
      status: userRow.status,
      lastSeenAt: (userRow.lastSeenAt || userRow.lastActiveAt)?.toISOString() || null,
      lastRoute: userRow.lastRoute || 'dashboard',
      lastSubTab: userRow.lastSubTab || '',
      currentActivity: userRow.currentActivity || '',
    },
    rangeDays,
    maxRetentionDays: MAX_ACTIVITY_HISTORY_DAYS,
    sinceIso: effectiveSince.toISOString(),
    untilIso: now.toISOString(),
    summary: {
      totalEvents,
      activeDaysCount: activeDaysSet.size,
      distinctRoutesCount: routeBreakdown.length,
      roomsVisited: Array.from(roomsSet).slice(0, 20),
      routeBreakdown,
    },
    timeline: combined,
  };
}
