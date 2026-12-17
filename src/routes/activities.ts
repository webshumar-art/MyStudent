import { Router } from 'express';
import { and, desc, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  partyRoomPlayers,
  partyRooms,
  qaRoomPlayers,
  qaRooms,
  studyRoomMembers,
  studyRooms,
  studySessions,
  subjects,
  userActiveActivities,
} from '../db/schema.ts';
import { requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

const ALLOWED_KINDS = new Set([
  'STUDY_ROOM',
  'PARTY_MATCH',
  'HIDE_SEEK_MATCH',
  'QUIZ_ARENA_MATCH',
  'STUDY_SESSION',
  'TIMER',
  'VOICE_AI',
  'VOICE_CALL',
  'AUDIO_PLAYER',
]);

const ALLOWED_STATUSES = new Set(['ACTIVE', 'PAUSED', 'RECONNECTING', 'COMPLETED']);

function sanitizeString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen);
}

function parseOptionalDate(value: unknown): Date | null {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

// GET /api/activities/active — recovers persisted activities + reconciles authoritative DB entities
router.get('/active', async (req: AuthRequest, res, next) => {
  try {
    const userId = req.profile!.id;
    const now = new Date();

    const [persistedRows, openSessions, activeRoomMemberships, activePartyMemberships, activeQuizArenaMemberships] = await Promise.all([
      db
        .select()
        .from(userActiveActivities)
        .where(
          and(
            eq(userActiveActivities.userId, userId),
            or(isNull(userActiveActivities.expiresAt), gt(userActiveActivities.expiresAt, now))
          )
        )
        .orderBy(desc(userActiveActivities.updatedAt)),
      db
        .select()
        .from(studySessions)
        .where(
          and(
            eq(studySessions.userId, userId),
            inArray(studySessions.status, ['ACTIVE', 'PAUSED'])
          )
        )
        .limit(1),
      db
        .select({
          roomId: studyRooms.id,
          name: studyRooms.name,
          subjectLabel: studyRooms.subjectLabel,
          status: studyRooms.status,
          lastSeenAt: studyRoomMembers.lastSeenAt,
          joinedAt: studyRoomMembers.joinedAt,
        })
        .from(studyRoomMembers)
        .innerJoin(studyRooms, eq(studyRoomMembers.roomId, studyRooms.id))
        .where(
          and(
            eq(studyRoomMembers.userId, userId),
            eq(studyRoomMembers.status, 'ACTIVE'),
            eq(studyRooms.status, 'ACTIVE')
          )
        )
        .orderBy(desc(studyRoomMembers.lastSeenAt))
        .limit(5),
      db
        .select({
          roomId: partyRooms.id,
          code: partyRooms.code,
          name: partyRooms.name,
          status: partyRooms.status,
          currentGame: partyRooms.currentGame,
          phase: partyRooms.phase,
          currentRound: partyRooms.currentRound,
          totalRounds: partyRooms.totalRounds,
          lastSeenAt: partyRoomPlayers.lastSeenAt,
        })
        .from(partyRoomPlayers)
        .innerJoin(partyRooms, eq(partyRoomPlayers.roomId, partyRooms.id))
        .where(
          and(
            eq(partyRoomPlayers.userId, userId),
            eq(partyRoomPlayers.status, 'ACTIVE'),
            inArray(partyRooms.status, ['LOBBY', 'IN_GAME', 'ROUND_RESULTS'])
          )
        )
        .orderBy(desc(partyRoomPlayers.lastSeenAt))
        .limit(3),
      db
        .select({
          roomId: qaRooms.id,
          code: qaRooms.code,
          title: qaRooms.title,
          mode: qaRooms.mode,
          status: qaRooms.status,
          lastSeenAt: qaRoomPlayers.lastSeenAt,
        })
        .from(qaRoomPlayers)
        .innerJoin(qaRooms, eq(qaRoomPlayers.roomId, qaRooms.id))
        .where(
          and(
            eq(qaRoomPlayers.userId, userId),
            eq(qaRoomPlayers.status, 'ACTIVE'),
            inArray(qaRooms.status, ['LOBBY', 'ACTIVE'])
          )
        )
        .orderBy(desc(qaRoomPlayers.lastSeenAt))
        .limit(3),
    ]);

    let activeStudySession: Record<string, unknown> | null = null;
    if (openSessions[0]) {
      const s = openSessions[0];
      let subjectName = 'Estudio general';
      if (s.subjectId) {
        const subjRows = await db
          .select({ name: subjects.name })
          .from(subjects)
          .where(eq(subjects.id, s.subjectId))
          .limit(1);
        if (subjRows[0]?.name) subjectName = subjRows[0].name;
      }
      activeStudySession = {
        id: s.id,
        subjectId: s.subjectId,
        subjectName,
        description: s.description,
        status: s.status,
        startedAt: s.startedAt.toISOString(),
        lastResumedAt: s.lastResumedAt ? s.lastResumedAt.toISOString() : null,
        pausedAt: s.pausedAt ? s.pausedAt.toISOString() : null,
        accumulatedSeconds: s.accumulatedSeconds,
      };
    }

    const activeStudyRoomIds = new Set(activeRoomMemberships.map((r) => r.roomId));
    const activePartyRoomIds = new Set(activePartyMemberships.map((p) => p.roomId));
    const activeQuizArenaRoomIds = new Set(activeQuizArenaMemberships.map((q) => q.roomId));

    // Filter out persisted room/party/quiz records whose authoritative membership has already ended
    const cleanedActivities = persistedRows.filter((row) => {
      if (row.kind === 'STUDY_ROOM' && row.resourceId && !activeStudyRoomIds.has(row.resourceId)) {
        return false;
      }
      if (row.kind === 'PARTY_MATCH' && row.resourceId && !activePartyRoomIds.has(row.resourceId)) {
        return false;
      }
      if (row.kind === 'QUIZ_ARENA_MATCH' && row.resourceId && !activeQuizArenaRoomIds.has(row.resourceId)) {
        return false;
      }
      if (row.kind === 'STUDY_SESSION' && !activeStudySession) {
        return false;
      }
      return true;
    });

    res.json({
      serverTime: now.toISOString(),
      activities: cleanedActivities.map((row) => ({
        activityKey: row.activityKey,
        kind: row.kind,
        resourceId: row.resourceId,
        title: row.title,
        subtitle: row.subtitle,
        route: row.route,
        subTab: row.subTab,
        status: row.status,
        sessionId: row.sessionId,
        activeTabId: row.activeTabId,
        state: row.stateJson,
        startedAt: row.startedAt.toISOString(),
        lastHeartbeatAt: row.lastHeartbeatAt.toISOString(),
        expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
        updatedAt: row.updatedAt.toISOString(),
      })),
      reconciled: {
        studySession: activeStudySession,
        studyRooms: activeRoomMemberships.map((r) => ({
          roomId: r.roomId,
          name: r.name,
          subjectLabel: r.subjectLabel,
          lastSeenAt: r.lastSeenAt.toISOString(),
          joinedAt: r.joinedAt.toISOString(),
        })),
        partyRooms: activePartyMemberships.map((p) => ({
          roomId: p.roomId,
          code: p.code,
          name: p.name,
          status: p.status,
          currentGame: p.currentGame,
          phase: p.phase,
          currentRound: p.currentRound,
          totalRounds: p.totalRounds,
          lastSeenAt: p.lastSeenAt.toISOString(),
        })),
        quizArenaRooms: activeQuizArenaMemberships.map((q) => ({
          roomId: q.roomId,
          code: q.code,
          title: q.title,
          mode: q.mode,
          status: q.status,
          lastSeenAt: q.lastSeenAt.toISOString(),
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/activities/upsert — persist or update a single active activity
router.put('/upsert', async (req: AuthRequest, res, next) => {
  try {
    const userId = req.profile!.id;
    const body = (req.body || {}) as Record<string, unknown>;

    const activityKey = sanitizeString(body.activityKey, 128);
    const kind = sanitizeString(body.kind, 40);
    if (!activityKey || !ALLOWED_KINDS.has(kind)) {
      return res.status(400).json({ error: 'activityKey o kind inválido.' });
    }

    const status = ALLOWED_STATUSES.has(String(body.status || 'ACTIVE'))
      ? String(body.status || 'ACTIVE')
      : 'ACTIVE';
    const resourceId = sanitizeString(body.resourceId, 128);
    const title = sanitizeString(body.title, 160, 'Actividad activa');
    const subtitle = sanitizeString(body.subtitle, 200);
    const route = sanitizeString(body.route, 64, 'dashboard');
    const subTab = typeof body.subTab === 'string' ? sanitizeString(body.subTab, 64) : null;
    const sessionId = sanitizeString(body.sessionId, 128);
    const activeTabId = sanitizeString(body.activeTabId, 128);
    const stateJson =
      body.state && typeof body.state === 'object' && !Array.isArray(body.state)
        ? (body.state as Record<string, unknown>)
        : {};
    const startedAt = parseOptionalDate(body.startedAt) || new Date();
    const expiresAt = parseOptionalDate(body.expiresAt);
    const now = new Date();

    const [saved] = await db
      .insert(userActiveActivities)
      .values({
        userId,
        activityKey,
        kind,
        resourceId,
        title,
        subtitle,
        route,
        subTab,
        status,
        sessionId,
        activeTabId,
        stateJson,
        startedAt,
        lastHeartbeatAt: now,
        expiresAt,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [userActiveActivities.userId, userActiveActivities.activityKey],
        set: {
          kind,
          resourceId,
          title,
          subtitle,
          route,
          subTab,
          status,
          sessionId,
          activeTabId,
          stateJson,
          lastHeartbeatAt: now,
          expiresAt,
          updatedAt: now,
        },
      })
      .returning();

    res.json({
      serverTime: now.toISOString(),
      activity: {
        activityKey: saved.activityKey,
        kind: saved.kind,
        resourceId: saved.resourceId,
        title: saved.title,
        subtitle: saved.subtitle,
        route: saved.route,
        subTab: saved.subTab,
        status: saved.status,
        sessionId: saved.sessionId,
        activeTabId: saved.activeTabId,
        state: saved.stateJson,
        startedAt: saved.startedAt.toISOString(),
        lastHeartbeatAt: saved.lastHeartbeatAt.toISOString(),
        expiresAt: saved.expiresAt ? saved.expiresAt.toISOString() : null,
        updatedAt: saved.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/activities/heartbeat — batch heartbeat update
router.post('/heartbeat', async (req: AuthRequest, res, next) => {
  try {
    const userId = req.profile!.id;
    const body = (req.body || {}) as {
      activityKeys?: unknown;
      sessionId?: unknown;
      activeTabId?: unknown;
    };

    const keys = Array.isArray(body.activityKeys)
      ? body.activityKeys
          .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
          .map((k) => k.trim().slice(0, 128))
          .slice(0, 20)
      : [];

    if (keys.length === 0) {
      return res.json({ serverTime: new Date().toISOString(), updated: 0 });
    }

    const now = new Date();
    const sessionId = sanitizeString(body.sessionId, 128);
    const activeTabId = sanitizeString(body.activeTabId, 128);

    const updated = await db
      .update(userActiveActivities)
      .set({
        lastHeartbeatAt: now,
        updatedAt: now,
        ...(sessionId ? { sessionId } : {}),
        ...(activeTabId ? { activeTabId } : {}),
      })
      .where(
        and(
          eq(userActiveActivities.userId, userId),
          inArray(userActiveActivities.activityKey, keys)
        )
      )
      .returning({ activityKey: userActiveActivities.activityKey });

    res.json({
      serverTime: now.toISOString(),
      updated: updated.length,
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/activities/:activityKey — explicitly terminate/remove persisted activity
router.delete('/:activityKey', async (req: AuthRequest, res, next) => {
  try {
    const userId = req.profile!.id;
    const activityKey = decodeURIComponent(String(req.params.activityKey || '')).trim().slice(0, 128);
    if (!activityKey) {
      return res.status(400).json({ error: 'activityKey requerido.' });
    }

    await db
      .delete(userActiveActivities)
      .where(
        and(
          eq(userActiveActivities.userId, userId),
          eq(userActiveActivities.activityKey, activityKey)
        )
      );

    res.json({ ok: true, activityKey });
  } catch (err) {
    next(err);
  }
});

// POST /api/activities/logout-cleanup — close ephemeral active records cleanly when logging out
router.post('/logout-cleanup', async (req: AuthRequest, res, next) => {
  try {
    const userId = req.profile!.id;
    const body = (req.body || {}) as { activityKeys?: unknown; clearAllEphemeral?: unknown };
    const requestedKeys = Array.isArray(body.activityKeys)
      ? body.activityKeys
          .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
          .map((k) => k.trim().slice(0, 128))
      : [];

    if (requestedKeys.length > 0) {
      await db
        .delete(userActiveActivities)
        .where(
          and(
            eq(userActiveActivities.userId, userId),
            inArray(userActiveActivities.activityKey, requestedKeys)
          )
        );
    } else if (body.clearAllEphemeral !== false) {
      await db
        .delete(userActiveActivities)
        .where(
          and(
            eq(userActiveActivities.userId, userId),
            inArray(userActiveActivities.kind, [
              'HIDE_SEEK_MATCH',
              'QUIZ_ARENA_MATCH',
              'VOICE_AI',
              'VOICE_CALL',
              'AUDIO_PLAYER',
              'TIMER',
            ])
          )
        );
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
