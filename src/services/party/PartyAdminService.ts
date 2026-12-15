import crypto from 'crypto';
import type { Request } from 'express';
import { and, count, desc, eq, gte, ilike, inArray, ne, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  coinTransactions,
  notifications,
  partyChatMessages,
  partyCosmeticsCatalog,
  partyGameConfigs,
  partyGlobalConfig,
  partyPlayerProfiles,
  partyPlayerSanctions,
  partyReports,
  partyRewardsRules,
  partyRoomPlayers,
  partyRounds,
  partyRooms,
  partySystemEvents,
  profiles,
  seasons,
  xpTransactions,
} from '../../db/schema.ts';
import { recordAdminAudit } from '../audit.ts';
import { awardCoinsIdempotent, calculateLevelInfo } from '../gamification.ts';
import {
  broadcastToPartyAdmin,
  broadcastToPartyHub,
  broadcastToRoom,
  broadcastToUser,
  forceMuteUserVoiceRealtime,
  forceRemoveUserFromRoomRealtime,
  getRoomOnlineUserIds,
} from '../realtime.ts';
import { PARTY_GAMES_CATALOG, isValidPartyGameType } from './partyDatasets.ts';
import {
  getPartyRuntimeBundle,
  invalidatePartyRuntimeCache,
  recordPartySystemEvent,
} from './partyRuntime.ts';
import { isPartyAdminSchemaReady, isPartySchemaReady } from './partySchema.ts';
import type {
  AdminPartyDashboardData,
  AdminPartyGameConfigRow,
  AdminPartyGlobalConfig,
  AdminPartyPlayerRow,
  AdminPartyReportRow,
  AdminPartyRewardRuleRow,
  AdminPartyRoomRow,
  AdminPartySanctionRow,
  PartyGameType,
  PartySanctionType,
} from '../../types/party.ts';

interface AdminActor {
  id: string;
  role: string;
}

async function broadcastRuntimeUpdateToActiveRooms(scope: 'games' | 'global', detail?: Record<string, unknown>) {
  broadcastToPartyHub({
    type: 'party:runtime_updated',
    payload: { scope, ...(detail || {}), ts: Date.now() },
  });
  broadcastToPartyAdmin({
    type: 'party:admin_update',
    payload: { scope, ...(detail || {}), ts: Date.now() },
  });
  try {
    const activeRooms = await db
      .select({ id: partyRooms.id })
      .from(partyRooms)
      .where(inArray(partyRooms.status, ['LOBBY', 'IN_GAME', 'ROUND_RESULTS']))
      .limit(100);
    for (const r of activeRooms) {
      broadcastToRoom(`party:${r.id}`, {
        type: 'party:runtime_updated',
        payload: { scope, roomId: r.id, ...(detail || {}), ts: Date.now() },
      });
    }
  } catch {
    // non-fatal
  }
}

async function assertAdminSchemasReady() {
  const baseReady = await isPartySchemaReady();
  const adminReady = await isPartyAdminSchemaReady();
  if (!baseReady || !adminReady) {
    throw new Error(
      'Falta aplicar las migraciones SQL de MyStudent Party Admin (202601010024_mystudent_party_admin.sql).'
    );
  }
}

export async function getPartyAdminDashboard(periodDays = 30): Promise<AdminPartyDashboardData> {
  const safeDays = [7, 30, 90].includes(periodDays) ? periodDays : 30;
  const now = new Date();
  const since = new Date(now.getTime() - safeDays * 86_400_000);
  const adminReady = await isPartyAdminSchemaReady();

  const [allRooms, activeMembers, periodRounds, periodPlayers, openReportsRows] = await Promise.all([
    db.select().from(partyRooms).orderBy(desc(partyRooms.updatedAt)).limit(500),
    db
      .select({
        roomId: partyRoomPlayers.roomId,
        userId: partyRoomPlayers.userId,
        status: partyRoomPlayers.status,
        isConnected: partyRoomPlayers.isConnected,
      })
      .from(partyRoomPlayers)
      .where(inArray(partyRoomPlayers.status, ['ACTIVE', 'DISCONNECTED'])),
    db
      .select({
        id: partyRounds.id,
        gameType: partyRounds.gameType,
        startedAt: partyRounds.startedAt,
      })
      .from(partyRounds)
      .where(gte(partyRounds.startedAt, since)),
    db
      .select({
        userId: partyRoomPlayers.userId,
        joinedAt: partyRoomPlayers.joinedAt,
      })
      .from(partyRoomPlayers)
      .where(gte(partyRoomPlayers.joinedAt, since)),
    db
      .select({ id: partyReports.id })
      .from(partyReports)
      .where(inArray(partyReports.status, ['OPEN', 'IN_REVIEW'])),
  ]);

  const activeRoomIds = new Set(
    allRooms.filter((r) => r.status !== 'CLOSED' && r.status !== 'FINISHED').map((r) => r.id)
  );
  let wsOnlineTotal = 0;
  for (const rid of activeRoomIds) {
    wsOnlineTotal += getRoomOnlineUserIds(`party:${rid}`).length;
  }
  const dbConnectedCount = new Set(
    activeMembers
      .filter((m) => activeRoomIds.has(m.roomId) && m.status === 'ACTIVE' && m.isConnected)
      .map((m) => m.userId)
  ).size;

  const connectedPlayers = Math.max(wsOnlineTotal, dbConnectedCount);
  const activeMatches = allRooms.filter((r) => r.status === 'IN_GAME' || r.status === 'ROUND_RESULTS').length;
  const openPublicRooms = allRooms.filter(
    (r) => r.visibility === 'PUBLIC' && (r.status === 'LOBBY' || r.status === 'IN_GAME' || r.status === 'ROUND_RESULTS')
  ).length;
  const activePrivateRooms = allRooms.filter(
    (r) => r.visibility === 'PRIVATE' && (r.status === 'LOBBY' || r.status === 'IN_GAME' || r.status === 'ROUND_RESULTS')
  ).length;
  const finishedMatches = allRooms.filter((r) => r.status === 'FINISHED').length;
  const matchesInPeriod = allRooms.filter(
    (r) => r.createdAt >= since && (r.status !== 'LOBBY' || r.currentRound > 0)
  ).length;
  const activePartyUsersPeriod = new Set(periodPlayers.map((p) => p.userId)).size;

  let activeSanctions = 0;
  let errorsInPeriod = 0;
  let recentActivity: AdminPartyDashboardData['recentActivity'] = [];
  let recentErrors: AdminPartyDashboardData['recentErrors'] = [];
  let periodErrorRows: Array<{ createdAt: Date }> = [];

  if (adminReady) {
    const [sanctionRes, eventsRows, errRows] = await Promise.all([
      db
        .select({ value: count() })
        .from(partyPlayerSanctions)
        .where(
          and(
            eq(partyPlayerSanctions.isActive, true),
            or(sql`${partyPlayerSanctions.expiresAt} IS NULL`, sql`${partyPlayerSanctions.expiresAt} > NOW()`)
          )
        ),
      db
        .select()
        .from(partySystemEvents)
        .orderBy(desc(partySystemEvents.createdAt))
        .limit(20),
      db
        .select()
        .from(partySystemEvents)
        .where(
          and(
            gte(partySystemEvents.createdAt, since),
            inArray(partySystemEvents.category, [
              'GAME_ERROR',
              'CONNECTION_ERROR',
              'MATCHMAKING_ERROR',
              'SYNC_ERROR',
            ])
          )
        )
        .orderBy(desc(partySystemEvents.createdAt))
        .limit(200),
    ]);
    activeSanctions = Number(sanctionRes[0]?.value || 0);
    errorsInPeriod = errRows.length;
    periodErrorRows = errRows.map((e) => ({ createdAt: e.createdAt }));
    recentActivity = eventsRows.slice(0, 12).map((e) => ({
      id: e.id,
      category: e.category,
      severity: e.severity,
      gameType: e.gameType,
      message: e.message,
      createdAt: e.createdAt.toISOString(),
    }));
    recentErrors = errRows.slice(0, 10).map((e) => ({
      id: e.id,
      category: e.category,
      severity: e.severity,
      gameType: e.gameType,
      message: e.message,
      createdAt: e.createdAt.toISOString(),
    }));
  }

  // Top minigames breakdown
  const gameCounts = new Map<PartyGameType, number>();
  for (const g of PARTY_GAMES_CATALOG) gameCounts.set(g.id, 0);
  for (const r of periodRounds) {
    if (isValidPartyGameType(r.gameType)) {
      gameCounts.set(r.gameType, (gameCounts.get(r.gameType) || 0) + 1);
    }
  }
  const topMinigames = PARTY_GAMES_CATALOG.map((g) => ({
    gameType: g.id,
    title: g.shortTitle,
    roundsCount: gameCounts.get(g.id) || 0,
  })).sort((a, b) => b.roundsCount - a.roundsCount);

  // Daily trend series
  const buckets = safeDays === 7 ? 7 : safeDays === 30 ? 15 : 15;
  const spanMs = safeDays * 86_400_000;
  const bucketMs = spanMs / buckets;
  const trendSeries: AdminPartyDashboardData['trendSeries'] = [];
  for (let i = 0; i < buckets; i++) {
    const startMs = since.getTime() + i * bucketMs;
    const endMs = startMs + bucketMs;
    const d = new Date(startMs);
    const label = `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const matches = allRooms.filter(
      (r) =>
        r.createdAt.getTime() >= startMs &&
        r.createdAt.getTime() < endMs &&
        (r.currentRound > 0 || r.status !== 'LOBBY')
    ).length;
    const errors = periodErrorRows.filter(
      (e) => e.createdAt.getTime() >= startMs && e.createdAt.getTime() < endMs
    ).length;
    trendSeries.push({ label, matches, errors });
  }

  return {
    periodDays: safeDays,
    metrics: {
      connectedPlayers,
      activeMatches,
      openPublicRooms,
      activePrivateRooms,
      finishedMatches,
      matchesInPeriod,
      activePartyUsersPeriod,
      pendingReports: openReportsRows.length,
      activeSanctions,
      errorsInPeriod,
    },
    topMinigames,
    trendSeries,
    recentActivity,
    recentErrors,
  };
}

export async function listPartyAdminGames(): Promise<AdminPartyGameConfigRow[]> {
  const bundle = await getPartyRuntimeBundle();
  const since7d = new Date(Date.now() - 7 * 86_400_000);
  const adminReady = await isPartyAdminSchemaReady();

  const [roundTotals, recentErrors] = await Promise.all([
    db
      .select({ gameType: partyRounds.gameType, total: count() })
      .from(partyRounds)
      .groupBy(partyRounds.gameType),
    adminReady
      ? db
          .select({ gameType: partySystemEvents.gameType, total: count() })
          .from(partySystemEvents)
          .where(
            and(
              gte(partySystemEvents.createdAt, since7d),
              inArray(partySystemEvents.category, ['GAME_ERROR', 'SYNC_ERROR'])
            )
          )
          .groupBy(partySystemEvents.gameType)
      : Promise.resolve([]),
  ]);

  const roundMap = new Map(roundTotals.map((r) => [r.gameType, Number(r.total || 0)]));
  const errMap = new Map(recentErrors.map((e) => [e.gameType || '', Number(e.total || 0)]));

  return PARTY_GAMES_CATALOG.map((meta) => {
    const cfg = bundle.games.find((g) => g.gameType === meta.id)!;
    return {
      gameType: meta.id,
      title: meta.title,
      shortTitle: meta.shortTitle,
      description: meta.description,
      isEnabled: cfg.isEnabled,
      matchmakingEnabled: cfg.matchmakingEnabled,
      publicEnabled: cfg.publicEnabled,
      privateEnabled: cfg.privateEnabled,
      minPlayers: cfg.minPlayers,
      minDurationSec: cfg.minDurationSec,
      maxDurationSec: cfg.maxDurationSec,
      defaultDurationSec: cfg.defaultDurationSec,
      xpMultiplier: cfg.xpMultiplier,
      coinsMultiplier: cfg.coinsMultiplier,
      extraConfigJson: cfg.extraConfigJson,
      roundsPlayedTotal: roundMap.get(meta.id) || 0,
      errorsCount7d: errMap.get(meta.id) || 0,
      updatedAt: cfg.updatedAt,
    };
  });
}

export async function updatePartyAdminGame(
  actor: AdminActor,
  gameType: string,
  patch: Partial<{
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
  }>,
  req?: Request
) {
  await assertAdminSchemasReady();
  if (!isValidPartyGameType(gameType)) {
    throw new Error('Minijuego no válido.');
  }

  const updates: Partial<typeof partyGameConfigs.$inferInsert> = {
    updatedBy: actor.id,
    updatedAt: new Date(),
  };

  if (typeof patch.isEnabled === 'boolean') updates.isEnabled = patch.isEnabled;
  if (typeof patch.matchmakingEnabled === 'boolean') updates.matchmakingEnabled = patch.matchmakingEnabled;
  if (typeof patch.publicEnabled === 'boolean') updates.publicEnabled = patch.publicEnabled;
  if (typeof patch.privateEnabled === 'boolean') updates.privateEnabled = patch.privateEnabled;
  if (typeof patch.minPlayers === 'number') {
    updates.minPlayers = Math.max(2, Math.min(8, Math.round(patch.minPlayers)));
  }
  if (typeof patch.minDurationSec === 'number') {
    updates.minDurationSec = Math.max(20, Math.min(180, Math.round(patch.minDurationSec)));
  }
  if (typeof patch.maxDurationSec === 'number') {
    updates.maxDurationSec = Math.max(30, Math.min(300, Math.round(patch.maxDurationSec)));
  }
  if (typeof patch.defaultDurationSec === 'number') {
    updates.defaultDurationSec = Math.max(20, Math.min(300, Math.round(patch.defaultDurationSec)));
  }
  if (typeof patch.xpMultiplier === 'number') {
    updates.xpMultiplier = Math.max(0, Math.min(300, Math.round(patch.xpMultiplier)));
  }
  if (typeof patch.coinsMultiplier === 'number') {
    updates.coinsMultiplier = Math.max(0, Math.min(300, Math.round(patch.coinsMultiplier)));
  }
  if (patch.extraConfigJson && typeof patch.extraConfigJson === 'object') {
    updates.extraConfigJson = patch.extraConfigJson;
  }

  const [updated] = await db
    .insert(partyGameConfigs)
    .values({
      gameType,
      ...updates,
    })
    .onConflictDoUpdate({
      target: partyGameConfigs.gameType,
      set: updates,
    })
    .returning();

  invalidatePartyRuntimeCache();

  await recordPartySystemEvent({
    category: 'CONFIG_CHANGE',
    severity: 'INFO',
    gameType,
    actorId: actor.id,
    message: `Configuración de minijuego actualizada (${gameType}).`,
    metadata: updates as Record<string, unknown>,
  });

  await recordAdminAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'PARTY_GAME_CONFIG_UPDATED',
    targetType: 'PARTY_GAME',
    targetId: gameType,
    metadata: updates as Record<string, unknown>,
    req,
  });

  await broadcastRuntimeUpdateToActiveRooms('games', { gameType });
  broadcastToPartyHub({ type: 'party:runtime_updated', payload: { scope: 'games', gameType } });
  broadcastToPartyAdmin({ type: 'party:admin_update', payload: { scope: 'games', gameType } });
  return updated;
}

export async function listPartyAdminRooms(filters?: {
  status?: string;
  visibility?: string;
  q?: string;
}): Promise<AdminPartyRoomRow[]> {
  const rows = await db.select().from(partyRooms).orderBy(desc(partyRooms.updatedAt)).limit(200);
  if (rows.length === 0) return [];

  const roomIds = rows.map((r) => r.id);
  const hostIds = Array.from(new Set(rows.map((r) => r.hostId)));
  const [members, hosts] = await Promise.all([
    db
      .select({
        roomId: partyRoomPlayers.roomId,
        userId: partyRoomPlayers.userId,
        role: partyRoomPlayers.role,
        status: partyRoomPlayers.status,
        isConnected: partyRoomPlayers.isConnected,
      })
      .from(partyRoomPlayers)
      .where(inArray(partyRoomPlayers.roomId, roomIds)),
    db
      .select({ id: profiles.id, displayName: profiles.displayName })
      .from(profiles)
      .where(inArray(profiles.id, hostIds)),
  ]);

  const hostMap = new Map(hosts.map((h) => [h.id, h.displayName || 'Anfitrión']));
  const nowMs = Date.now();
  const q = String(filters?.q || '').trim().toLowerCase();
  const statusFilter = String(filters?.status || 'ALL').toUpperCase();
  const visFilter = String(filters?.visibility || 'ALL').toUpperCase();

  return rows
    .filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (visFilter !== 'ALL' && r.visibility !== visFilter) return false;
      if (q) {
        const hostName = hostMap.get(r.hostId) || '';
        const haystack = `${r.name} ${r.code} ${hostName} ${r.currentGame || ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .map((r) => {
      const activeMembers = members.filter(
        (m) => m.roomId === r.id && (m.status === 'ACTIVE' || m.status === 'DISCONNECTED')
      );
      const players = activeMembers.filter((m) => m.role !== 'SPECTATOR');
      const spectators = activeMembers.filter((m) => m.role === 'SPECTATOR');
      const wsOnline = new Set(getRoomOnlineUserIds(`party:${r.id}`));
      const connectedCount = players.filter((p) => p.isConnected || wsOnline.has(p.userId)).length;
      const stalledByInactivity =
        (r.status === 'LOBBY' || r.status === 'IN_GAME' || r.status === 'ROUND_RESULTS') &&
        nowMs - r.updatedAt.getTime() > 20 * 60_000;
      const stalledByPhaseTimeout =
        (r.status === 'IN_GAME' || r.status === 'ROUND_RESULTS') &&
        r.phaseEndsAt !== null &&
        nowMs - r.phaseEndsAt.getTime() > 120_000;

      return {
        id: r.id,
        code: r.code,
        name: r.name,
        visibility: r.visibility as AdminPartyRoomRow['visibility'],
        status: r.status as AdminPartyRoomRow['status'],
        hostId: r.hostId,
        hostName: hostMap.get(r.hostId) || 'Anfitrión',
        currentGame: isValidPartyGameType(r.currentGame) ? r.currentGame : null,
        phase: r.phase,
        currentRound: r.currentRound,
        totalRounds: r.totalRounds,
        maxPlayers: r.maxPlayers,
        playerCount: players.length,
        connectedCount,
        spectatorCount: spectators.length,
        isStalled: stalledByInactivity || stalledByPhaseTimeout,
        voiceEnabled: r.voiceEnabled,
        rewardsGranted: r.rewardsGranted,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      };
    });
}

export async function getPartyAdminRoomDetail(roomId: string) {
  const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
  if (!room) throw new Error('Sala Party no encontrada.');

  const adminReady = await isPartyAdminSchemaReady();
  const [playersRows, roundsRows, reportsRows, eventsRows] = await Promise.all([
    db
      .select({
        player: partyRoomPlayers,
        displayName: profiles.displayName,
        username: profiles.username,
      })
      .from(partyRoomPlayers)
      .innerJoin(profiles, eq(partyRoomPlayers.userId, profiles.id))
      .where(eq(partyRoomPlayers.roomId, roomId))
      .orderBy(desc(partyRoomPlayers.score)),
    db
      .select({
        id: partyRounds.id,
        roundNumber: partyRounds.roundNumber,
        gameType: partyRounds.gameType,
        status: partyRounds.status,
        summaryJson: partyRounds.summaryJson,
        startedAt: partyRounds.startedAt,
        revealedAt: partyRounds.revealedAt,
      })
      .from(partyRounds)
      .where(eq(partyRounds.roomId, roomId))
      .orderBy(partyRounds.roundNumber),
    db
      .select({
        id: partyReports.id,
        reason: partyReports.reason,
        targetType: partyReports.targetType,
        status: partyReports.status,
        createdAt: partyReports.createdAt,
      })
      .from(partyReports)
      .where(eq(partyReports.roomId, roomId))
      .orderBy(desc(partyReports.createdAt)),
    adminReady
      ? db
          .select()
          .from(partySystemEvents)
          .where(eq(partySystemEvents.roomId, roomId))
          .orderBy(desc(partySystemEvents.createdAt))
          .limit(20)
      : Promise.resolve([]),
  ]);

  return {
    room: {
      id: room.id,
      code: room.code,
      name: room.name,
      visibility: room.visibility,
      status: room.status,
      hostId: room.hostId,
      maxPlayers: room.maxPlayers,
      totalRounds: room.totalRounds,
      currentRound: room.currentRound,
      currentGame: room.currentGame,
      phase: room.phase,
      voiceEnabled: room.voiceEnabled,
      allowSpectators: room.allowSpectators,
      rewardsGranted: room.rewardsGranted,
      matchSummaryJson: room.matchSummaryJson,
      createdAt: room.createdAt.toISOString(),
      updatedAt: room.updatedAt.toISOString(),
    },
    players: playersRows.map((p) => ({
      userId: p.player.userId,
      displayName: p.displayName || 'Estudiante',
      username: p.username,
      role: p.player.role,
      status: p.player.status,
      score: p.player.score,
      roundWins: p.player.roundWins,
      mvpScore: p.player.mvpScore,
      mutedByMod: p.player.mutedByMod,
      joinedAt: p.player.joinedAt.toISOString(),
    })),
    rounds: roundsRows.map((r) => ({
      id: r.id,
      roundNumber: r.roundNumber,
      gameType: r.gameType,
      status: r.status,
      summaryJson: r.summaryJson,
      startedAt: r.startedAt.toISOString(),
      revealedAt: r.revealedAt ? r.revealedAt.toISOString() : null,
    })),
    reports: reportsRows.map((rp) => ({
      ...rp,
      createdAt: rp.createdAt.toISOString(),
    })),
    events: eventsRows.map((ev) => ({
      id: ev.id,
      category: ev.category,
      severity: ev.severity,
      message: ev.message,
      createdAt: ev.createdAt.toISOString(),
    })),
  };
}

export async function forceClosePartyRoom(
  actor: AdminActor,
  roomId: string,
  reason: string,
  req?: Request
) {
  const cleanReason = String(reason || '').trim().slice(0, 300);
  if (!cleanReason) {
    throw new Error('Debes indicar el motivo del cierre administrativo.');
  }

  const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
  if (!room) throw new Error('Sala Party no encontrada.');

  const members = await db
    .select({ userId: partyRoomPlayers.userId })
    .from(partyRoomPlayers)
    .where(
      and(
        eq(partyRoomPlayers.roomId, roomId),
        inArray(partyRoomPlayers.status, ['ACTIVE', 'DISCONNECTED'])
      )
    );

  await db
    .update(partyRooms)
    .set({
      status: 'CLOSED',
      phase: 'CLOSED',
      phaseEndsAt: null,
      updatedAt: new Date(),
    })
    .where(eq(partyRooms.id, roomId));

  await db
    .update(partyRoomPlayers)
    .set({ status: 'LEFT', isConnected: false })
    .where(eq(partyRoomPlayers.roomId, roomId));

  for (const m of members) {
    forceRemoveUserFromRoomRealtime(
      `party:${roomId}`,
      m.userId,
      `Sala cerrada por administración: ${cleanReason}`
    );
  }

  await recordPartySystemEvent({
    category: 'ADMIN_ACTION',
    severity: 'WARN',
    roomId,
    actorId: actor.id,
    message: `Sala "${room.name}" (${room.code}) cerrada por administración: ${cleanReason}`,
    metadata: { previousStatus: room.status, affectedPlayers: members.length },
  });

  await recordAdminAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'PARTY_ROOM_FORCE_CLOSED',
    targetType: 'PARTY_ROOM',
    targetId: roomId,
    metadata: { code: room.code, reason: cleanReason },
    req,
  });

  broadcastToRoom(`party:${roomId}`, {
    type: 'room:kicked',
    payload: { roomId: `party:${roomId}`, reason: `Sala cerrada por administración: ${cleanReason}` },
  });
  broadcastToPartyHub({
    type: 'party:hub_room_updated',
    payload: { roomId, status: 'CLOSED', updatedAt: Date.now() },
  });
  broadcastToPartyAdmin({
    type: 'party:admin_update',
    payload: { scope: 'rooms', roomId, status: 'CLOSED', updatedAt: Date.now() },
  });

  return { ok: true };
}

export async function forceFinishPartyMatch(
  actor: AdminActor,
  roomId: string,
  reason: string,
  req?: Request
) {
  const cleanReason = String(reason || '').trim().slice(0, 300);
  if (!cleanReason) {
    throw new Error('Debes indicar el motivo para finalizar la partida activa.');
  }

  const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
  if (!room) throw new Error('Sala Party no encontrada.');
  if (room.status === 'FINISHED' || room.status === 'CLOSED') {
    throw new Error('La sala ya no tiene una partida activa.');
  }

  await db
    .update(partyRooms)
    .set({
      status: 'FINISHED',
      phase: 'FINISHED',
      phaseEndsAt: null,
      updatedAt: new Date(),
    })
    .where(eq(partyRooms.id, roomId));

  await db.insert(partyChatMessages).values({
    roomId,
    senderId: null,
    messageType: 'SYSTEM',
    content: `Partida finalizada administrativamente: ${cleanReason}`,
  });

  broadcastToRoom(`party:${roomId}`, {
    type: 'party:match_finished',
    payload: { roomId, reason: cleanReason, status: 'FINISHED', updatedAt: Date.now() },
  });
  broadcastToPartyHub({
    type: 'party:hub_room_updated',
    payload: { roomId, status: 'FINISHED', updatedAt: Date.now() },
  });
  broadcastToPartyAdmin({
    type: 'party:admin_update',
    payload: { scope: 'rooms', roomId, status: 'FINISHED', updatedAt: Date.now() },
  });

  await recordPartySystemEvent({
    category: 'ADMIN_ACTION',
    severity: 'WARN',
    roomId,
    actorId: actor.id,
    message: `Partida en "${room.name}" (${room.code}) finalizada administrativamente: ${cleanReason}`,
  });

  await recordAdminAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'PARTY_MATCH_FORCE_FINISHED',
    targetType: 'PARTY_ROOM',
    targetId: roomId,
    metadata: { code: room.code, reason: cleanReason },
    req,
  });

  return { ok: true };
}

export async function searchPartyAdminPlayers(query = ''): Promise<AdminPartyPlayerRow[]> {
  const q = query.trim();
  const whereClause = q
    ? or(
        ilike(profiles.displayName, `%${q}%`),
        ilike(profiles.username, `%${q}%`),
        ilike(profiles.email, `%${q}%`)
      )
    : undefined;

  const userRows = await db
    .select({
      userId: profiles.id,
      displayName: profiles.displayName,
      username: profiles.username,
      email: profiles.email,
      role: profiles.role,
      accountStatus: profiles.status,
      level: profiles.level,
      xp: profiles.xp,
      studyCoins: profiles.studyCoins,
      totalMatches: partyPlayerProfiles.totalMatches,
      totalWins: partyPlayerProfiles.totalWins,
      totalMvp: partyPlayerProfiles.totalMvp,
      totalPoints: partyPlayerProfiles.totalPoints,
      unlockedCosmeticsJson: partyPlayerProfiles.unlockedCosmeticsJson,
    })
    .from(profiles)
    .leftJoin(partyPlayerProfiles, eq(profiles.id, partyPlayerProfiles.userId))
    .where(whereClause)
    .orderBy(desc(sql`COALESCE(${partyPlayerProfiles.totalMatches}, 0)`), desc(profiles.xp))
    .limit(60);

  if (userRows.length === 0) return [];
  const ids = userRows.map((u) => u.userId);
  const adminReady = await isPartyAdminSchemaReady();

  const [reportsCounts, sanctionsCounts] = await Promise.all([
    db
      .select({ targetUserId: partyReports.targetUserId, total: count() })
      .from(partyReports)
      .where(inArray(partyReports.targetUserId, ids))
      .groupBy(partyReports.targetUserId),
    adminReady
      ? db
          .select({ userId: partyPlayerSanctions.userId, total: count() })
          .from(partyPlayerSanctions)
          .where(
            and(
              inArray(partyPlayerSanctions.userId, ids),
              eq(partyPlayerSanctions.isActive, true),
              or(sql`${partyPlayerSanctions.expiresAt} IS NULL`, sql`${partyPlayerSanctions.expiresAt} > NOW()`)
            )
          )
          .groupBy(partyPlayerSanctions.userId)
      : Promise.resolve([]),
  ]);

  const repMap = new Map(reportsCounts.map((r) => [r.targetUserId || '', Number(r.total || 0)]));
  const sancMap = new Map(sanctionsCounts.map((s) => [s.userId, Number(s.total || 0)]));

  return userRows.map((u) => ({
    userId: u.userId,
    displayName: u.displayName || 'Estudiante',
    username: u.username,
    email: u.email,
    role: u.role,
    accountStatus: u.accountStatus,
    level: u.level,
    xp: u.xp,
    studyCoins: u.studyCoins,
    totalMatches: Number(u.totalMatches || 0),
    totalWins: Number(u.totalWins || 0),
    totalMvp: Number(u.totalMvp || 0),
    totalPoints: Number(u.totalPoints || 0),
    unlockedCosmeticsCount: Array.isArray(u.unlockedCosmeticsJson) ? u.unlockedCosmeticsJson.length : 0,
    reportsReceivedCount: repMap.get(u.userId) || 0,
    activeSanctionsCount: sancMap.get(u.userId) || 0,
  }));
}

export async function getPartyAdminPlayerDetail(userId: string) {
  const [userRow] = await db.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
  if (!userRow) throw new Error('Jugador no encontrado.');

  const adminReady = await isPartyAdminSchemaReady();
  const [pp, recentRooms, reportsReceived, sanctionsRows] = await Promise.all([
    db.select().from(partyPlayerProfiles).where(eq(partyPlayerProfiles.userId, userId)).limit(1),
    db
      .select({
        roomId: partyRooms.id,
        roomCode: partyRooms.code,
        roomName: partyRooms.name,
        status: partyRooms.status,
        score: partyRoomPlayers.score,
        roundWins: partyRoomPlayers.roundWins,
        joinedAt: partyRoomPlayers.joinedAt,
      })
      .from(partyRoomPlayers)
      .innerJoin(partyRooms, eq(partyRoomPlayers.roomId, partyRooms.id))
      .where(eq(partyRoomPlayers.userId, userId))
      .orderBy(desc(partyRoomPlayers.joinedAt))
      .limit(15),
    db
      .select()
      .from(partyReports)
      .where(eq(partyReports.targetUserId, userId))
      .orderBy(desc(partyReports.createdAt))
      .limit(20),
    adminReady
      ? db
          .select({
            sanction: partyPlayerSanctions,
            issuerName: profiles.displayName,
          })
          .from(partyPlayerSanctions)
          .leftJoin(profiles, eq(partyPlayerSanctions.issuedBy, profiles.id))
          .where(eq(partyPlayerSanctions.userId, userId))
          .orderBy(desc(partyPlayerSanctions.createdAt))
          .limit(30)
      : Promise.resolve([]),
  ]);

  const sanctions: AdminPartySanctionRow[] = sanctionsRows.map((r) => ({
    id: r.sanction.id,
    userId: r.sanction.userId,
    sanctionType: r.sanction.sanctionType as PartySanctionType,
    reason: r.sanction.reason,
    details: r.sanction.details,
    issuedByName: r.issuerName || null,
    startsAt: r.sanction.startsAt.toISOString(),
    expiresAt: r.sanction.expiresAt ? r.sanction.expiresAt.toISOString() : null,
    isActive: r.sanction.isActive,
    revokedAt: r.sanction.revokedAt ? r.sanction.revokedAt.toISOString() : null,
    revokeReason: r.sanction.revokeReason,
    createdAt: r.sanction.createdAt.toISOString(),
  }));

  return {
    player: {
      userId: userRow.id,
      displayName: userRow.displayName,
      username: userRow.username,
      email: userRow.email,
      role: userRow.role,
      accountStatus: userRow.status,
      level: userRow.level,
      xp: userRow.xp,
      studyCoins: userRow.studyCoins,
      totalMatches: Number(pp[0]?.totalMatches || 0),
      totalWins: Number(pp[0]?.totalWins || 0),
      totalMvp: Number(pp[0]?.totalMvp || 0),
      totalPoints: Number(pp[0]?.totalPoints || 0),
      unlockedCosmetics: pp[0]?.unlockedCosmeticsJson || [],
      gameStats: pp[0]?.gameStatsJson || {},
    },
    recentMatches: recentRooms.map((r) => ({
      ...r,
      joinedAt: r.joinedAt.toISOString(),
    })),
    reportsReceived: reportsReceived.map((rp) => ({
      id: rp.id,
      targetType: rp.targetType,
      reason: rp.reason,
      status: rp.status,
      createdAt: rp.createdAt.toISOString(),
    })),
    sanctions,
  };
}

export async function issuePartySanction(
  actor: AdminActor,
  input: {
    userId: string;
    sanctionType: PartySanctionType;
    reason: string;
    details?: string;
    durationHours?: number | null;
  },
  req?: Request
) {
  await assertAdminSchemasReady();
  const validTypes: PartySanctionType[] = ['WARNING', 'CHAT_MUTE', 'VOICE_MUTE', 'PARTY_SUSPENSION'];
  if (!validTypes.includes(input.sanctionType)) {
    throw new Error('Tipo de sanción no válido.');
  }
  const reason = String(input.reason || '').trim().slice(0, 300);
  if (!reason) {
    throw new Error('El motivo de la sanción es obligatorio.');
  }
  if (input.userId === actor.id) {
    throw new Error('No puedes sancionarte a ti mismo.');
  }

  const [targetUser] = await db
    .select({ id: profiles.id, role: profiles.role, displayName: profiles.displayName })
    .from(profiles)
    .where(eq(profiles.id, input.userId))
    .limit(1);
  if (!targetUser) throw new Error('Jugador no encontrado.');

  if (
    actor.role !== 'SUPERADMIN' &&
    (targetUser.role === 'SUPERADMIN' || (actor.role === 'MODERATOR' && targetUser.role !== 'STUDENT'))
  ) {
    throw new Error('No tienes permisos para sancionar a este usuario.');
  }

  const now = new Date();
  let expiresAt: Date | null = null;
  if (input.sanctionType !== 'WARNING') {
    const hours = Math.max(1, Math.min(24 * 30, Number(input.durationHours || 24)));
    expiresAt = new Date(now.getTime() + hours * 3_600_000);
  }

  const [created] = await db
    .insert(partyPlayerSanctions)
    .values({
      userId: input.userId,
      sanctionType: input.sanctionType,
      reason,
      details: String(input.details || '').trim().slice(0, 500),
      issuedBy: actor.id,
      startsAt: now,
      expiresAt,
      isActive: input.sanctionType !== 'WARNING',
    })
    .returning();

  // Enforce immediately in active Party rooms
  const activeMemberships = await db
    .select({ roomId: partyRoomPlayers.roomId })
    .from(partyRoomPlayers)
    .where(
      and(
        eq(partyRoomPlayers.userId, input.userId),
        inArray(partyRoomPlayers.status, ['ACTIVE', 'DISCONNECTED'])
      )
    );

  if (input.sanctionType === 'VOICE_MUTE') {
    for (const m of activeMemberships) {
      await db
        .update(partyRoomPlayers)
        .set({ mutedByMod: true })
        .where(and(eq(partyRoomPlayers.roomId, m.roomId), eq(partyRoomPlayers.userId, input.userId)));
      forceMuteUserVoiceRealtime(`party:${m.roomId}`, input.userId, true);
    }
  } else if (input.sanctionType === 'PARTY_SUSPENSION') {
    for (const m of activeMemberships) {
      await db
        .update(partyRoomPlayers)
        .set({ status: 'KICKED', isConnected: false })
        .where(and(eq(partyRoomPlayers.roomId, m.roomId), eq(partyRoomPlayers.userId, input.userId)));
      forceRemoveUserFromRoomRealtime(
        `party:${m.roomId}`,
        input.userId,
        `Acceso suspendido a MyStudent Party: ${reason}`
      );
    }
  }

  const labels: Record<PartySanctionType, string> = {
    WARNING: 'Advertencia de moderación en MyStudent Party',
    CHAT_MUTE: 'Chat silenciado temporalmente en MyStudent Party',
    VOICE_MUTE: 'Micrófono silenciado temporalmente en MyStudent Party',
    PARTY_SUSPENSION: 'Acceso suspendido temporalmente a MyStudent Party',
  };

  await db.insert(notifications).values({
    userId: input.userId,
    type: 'SYSTEM',
    title: labels[input.sanctionType],
    body: expiresAt
      ? `${reason} (hasta ${expiresAt.toLocaleString('es-ES')})`
      : reason,
    linkPath: '/party',
  });
  broadcastToUser(input.userId, { type: 'notification:new', payload: { refresh: true } });

  await recordPartySystemEvent({
    category: 'MODERATION',
    severity: input.sanctionType === 'PARTY_SUSPENSION' ? 'WARN' : 'INFO',
    actorId: actor.id,
    targetUserId: input.userId,
    message: `Sanción ${input.sanctionType} aplicada a ${targetUser.displayName}: ${reason}`,
    metadata: { expiresAt: expiresAt?.toISOString() || null },
  });

  await recordAdminAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: `PARTY_SANCTION_${input.sanctionType}`,
    targetType: 'USER',
    targetId: input.userId,
    metadata: { reason, expiresAt: expiresAt?.toISOString() || null },
    req,
  });

  broadcastToUser(input.userId, {
    type: 'party:sanctions_updated',
    payload: { sanctionType: input.sanctionType, reason },
  });
  broadcastToPartyAdmin({
    type: 'party:admin_update',
    payload: { scope: 'moderation', userId: input.userId, sanctionType: input.sanctionType },
  });

  return created;
}

export async function revokePartySanction(
  actor: AdminActor,
  sanctionId: string,
  revokeReason: string,
  req?: Request
) {
  await assertAdminSchemasReady();
  const cleanReason = String(revokeReason || 'Levantamiento administrativo').trim().slice(0, 300);
  const [existing] = await db
    .select()
    .from(partyPlayerSanctions)
    .where(eq(partyPlayerSanctions.id, sanctionId))
    .limit(1);
  if (!existing) throw new Error('Sanción no encontrada.');

  const [updated] = await db
    .update(partyPlayerSanctions)
    .set({
      isActive: false,
      revokedBy: actor.id,
      revokedAt: new Date(),
      revokeReason: cleanReason,
    })
    .where(eq(partyPlayerSanctions.id, sanctionId))
    .returning();

  await recordPartySystemEvent({
    category: 'MODERATION',
    severity: 'INFO',
    actorId: actor.id,
    targetUserId: existing.userId,
    message: `Sanción ${existing.sanctionType} levantada: ${cleanReason}`,
  });

  await recordAdminAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'PARTY_SANCTION_REVOKED',
    targetType: 'PARTY_SANCTION',
    targetId: sanctionId,
    metadata: { userId: existing.userId, reason: cleanReason },
    req,
  });

  broadcastToUser(existing.userId, {
    type: 'party:sanctions_updated',
    payload: { sanctionId, revoked: true },
  });
  broadcastToPartyAdmin({
    type: 'party:admin_update',
    payload: { scope: 'moderation', userId: existing.userId, sanctionId },
  });

  return updated;
}

export async function listPartyAdminModeration(statusFilter = 'ALL') {
  const reportsRows = await db
    .select()
    .from(partyReports)
    .where(statusFilter !== 'ALL' ? eq(partyReports.status, statusFilter) : undefined)
    .orderBy(desc(partyReports.createdAt))
    .limit(120);

  const userIds = Array.from(
    new Set(
      reportsRows.flatMap((r) => [r.reporterId, r.targetUserId].filter((x): x is string => Boolean(x)))
    )
  );
  const roomIds = Array.from(
    new Set(reportsRows.map((r) => r.roomId).filter((x): x is string => Boolean(x)))
  );

  const [userRows, roomRows] = await Promise.all([
    userIds.length > 0
      ? db
          .select({ id: profiles.id, displayName: profiles.displayName })
          .from(profiles)
          .where(inArray(profiles.id, userIds))
      : Promise.resolve([]),
    roomIds.length > 0
      ? db
          .select({ id: partyRooms.id, code: partyRooms.code, name: partyRooms.name })
          .from(partyRooms)
          .where(inArray(partyRooms.id, roomIds))
      : Promise.resolve([]),
  ]);

  const userMap = new Map(userRows.map((u) => [u.id, u.displayName || 'Estudiante']));
  const roomMap = new Map(roomRows.map((r) => [r.id, r]));

  const reports: AdminPartyReportRow[] = reportsRows.map((r) => {
    const rm = r.roomId ? roomMap.get(r.roomId) : undefined;
    return {
      id: r.id,
      roomId: r.roomId,
      roomCode: rm?.code || null,
      roomName: rm?.name || null,
      reporterId: r.reporterId,
      reporterName: userMap.get(r.reporterId) || 'Estudiante',
      targetUserId: r.targetUserId,
      targetUserName: r.targetUserId ? userMap.get(r.targetUserId) || 'Jugador' : null,
      targetType: r.targetType,
      promptRef: r.promptRef,
      reason: r.reason,
      details: r.details,
      status: r.status,
      resolutionNote: r.resolutionNote || null,
      resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    };
  });

  return { reports };
}

export async function resolvePartyReport(
  actor: AdminActor,
  reportId: string,
  input: {
    status: 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED';
    resolutionNote?: string;
    sanctionType?: PartySanctionType;
    sanctionDurationHours?: number;
    closeRoom?: boolean;
  },
  req?: Request
) {
  await assertAdminSchemasReady();
  const [report] = await db.select().from(partyReports).where(eq(partyReports.id, reportId)).limit(1);
  if (!report) throw new Error('Reporte de Party no encontrado.');

  const note = String(input.resolutionNote || '').trim().slice(0, 400);
  const [updated] = await db
    .update(partyReports)
    .set({
      status: input.status,
      resolutionNote: note || null,
      resolvedBy: actor.id,
      resolvedAt: input.status === 'IN_REVIEW' ? null : new Date(),
    })
    .where(eq(partyReports.id, reportId))
    .returning();

  if (input.sanctionType && report.targetUserId) {
    await issuePartySanction(
      actor,
      {
        userId: report.targetUserId,
        sanctionType: input.sanctionType,
        reason: note || report.reason,
        details: `Derivado del reporte #${reportId.slice(0, 8)}`,
        durationHours: input.sanctionDurationHours || 24,
      },
      req
    );
  }

  if (input.closeRoom && report.roomId) {
    await forceClosePartyRoom(actor, report.roomId, note || `Cierre por reporte: ${report.reason}`, req);
  }

  await recordPartySystemEvent({
    category: 'MODERATION',
    severity: 'INFO',
    roomId: report.roomId,
    actorId: actor.id,
    targetUserId: report.targetUserId,
    message: `Reporte Party ${reportId.slice(0, 8)} marcado como ${input.status}.`,
    metadata: { note, sanctionType: input.sanctionType || null, closeRoom: Boolean(input.closeRoom) },
  });

  await recordAdminAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: `PARTY_REPORT_${input.status}`,
    targetType: 'PARTY_REPORT',
    targetId: reportId,
    metadata: { note, closeRoom: Boolean(input.closeRoom), sanctionType: input.sanctionType || null },
    req,
  });

  broadcastToPartyAdmin({
    type: 'party:admin_update',
    payload: { scope: 'moderation', reportId, status: input.status },
  });

  return updated;
}

export async function getPartyAdminEconomy() {
  const bundle = await getPartyRuntimeBundle();
  const adminReady = await isPartyAdminSchemaReady();

  const [rulesRows, cosmeticsRows, partyCoinTxs, seasonsRows] = await Promise.all([
    adminReady ? db.select().from(partyRewardsRules).orderBy(desc(partyRewardsRules.createdAt)) : Promise.resolve([]),
    db.select().from(partyCosmeticsCatalog).orderBy(partyCosmeticsCatalog.category, partyCosmeticsCatalog.priceCoins),
    db
      .select({
        id: coinTransactions.id,
        userId: coinTransactions.userId,
        displayName: profiles.displayName,
        amount: coinTransactions.amount,
        txType: coinTransactions.txType,
        sourceType: coinTransactions.sourceType,
        description: coinTransactions.description,
        createdAt: coinTransactions.createdAt,
      })
      .from(coinTransactions)
      .innerJoin(profiles, eq(coinTransactions.userId, profiles.id))
      .where(inArray(coinTransactions.sourceType, ['PARTY_MATCH', 'PARTY_COSMETIC', 'PARTY_ADMIN_ADJUST', 'PARTY_RULE']))
      .orderBy(desc(coinTransactions.createdAt))
      .limit(35),
    db.select().from(seasons).orderBy(desc(seasons.createdAt)).limit(10),
  ]);

  const rules: AdminPartyRewardRuleRow[] = rulesRows.map((r) => ({
    id: r.id,
    slug: r.slug,
    ruleType: r.ruleType as AdminPartyRewardRuleRow['ruleType'],
    title: r.title,
    description: r.description,
    xpReward: r.xpReward,
    coinsReward: r.coinsReward,
    targetMetric: r.targetMetric as AdminPartyRewardRuleRow['targetMetric'],
    targetValue: r.targetValue,
    isActive: r.isActive,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));

  return {
    economyConfig: bundle.global.economyConfigJson,
    rules,
    cosmetics: cosmeticsRows.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
    })),
    recentTransactions: partyCoinTxs.map((t) => ({
      ...t,
      displayName: t.displayName || 'Estudiante',
      createdAt: t.createdAt.toISOString(),
    })),
    seasons: seasonsRows.map((s) => ({
      id: s.id,
      name: s.name,
      status: s.status,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
    })),
  };
}

export async function upsertPartyRewardRule(
  actor: AdminActor,
  input: {
    id?: string;
    slug: string;
    ruleType: 'ACHIEVEMENT' | 'MISSION' | 'SEASON_BONUS';
    title: string;
    description?: string;
    xpReward: number;
    coinsReward: number;
    targetMetric: 'MATCHES' | 'WINS' | 'MVPS' | 'POINTS';
    targetValue: number;
    isActive: boolean;
  },
  req?: Request
) {
  await assertAdminSchemasReady();
  const slug = String(input.slug || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-');
  const title = String(input.title || '').trim().slice(0, 100);
  if (!slug || !title) throw new Error('Slug y título son obligatorios.');

  const payload = {
    slug,
    ruleType: ['ACHIEVEMENT', 'MISSION', 'SEASON_BONUS'].includes(input.ruleType)
      ? input.ruleType
      : 'ACHIEVEMENT',
    title,
    description: String(input.description || '').trim().slice(0, 300),
    xpReward: Math.max(0, Math.min(2000, Math.round(Number(input.xpReward || 0)))),
    coinsReward: Math.max(0, Math.min(500, Math.round(Number(input.coinsReward || 0)))),
    targetMetric: ['MATCHES', 'WINS', 'MVPS', 'POINTS'].includes(input.targetMetric)
      ? input.targetMetric
      : 'MATCHES',
    targetValue: Math.max(1, Math.min(100000, Math.round(Number(input.targetValue || 1)))),
    isActive: input.isActive !== false,
    updatedAt: new Date(),
  };

  let row;
  if (input.id) {
    const [updated] = await db
      .update(partyRewardsRules)
      .set(payload)
      .where(eq(partyRewardsRules.id, input.id))
      .returning();
    row = updated;
  } else {
    const [created] = await db
      .insert(partyRewardsRules)
      .values({ ...payload, createdBy: actor.id })
      .onConflictDoUpdate({
        target: partyRewardsRules.slug,
        set: payload,
      })
      .returning();
    row = created;
  }

  await recordPartySystemEvent({
    category: 'ECONOMY',
    severity: 'INFO',
    actorId: actor.id,
    message: `Regla de recompensa Party guardada: ${title} (+${payload.xpReward} XP, +${payload.coinsReward} Coins).`,
  });

  await recordAdminAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'PARTY_REWARD_RULE_SAVED',
    targetType: 'PARTY_REWARD_RULE',
    targetId: row?.id || slug,
    metadata: payload,
    req,
  });

  broadcastToPartyAdmin({ type: 'party:admin_update', payload: { scope: 'economy' } });
  return row;
}

export async function updatePartyCosmeticItem(
  actor: AdminActor,
  idOrSlug: string,
  patch: Partial<{ name: string; description: string; priceCoins: number; isActive: boolean; unlockCondition: string | null }>,
  req?: Request
) {
  await assertAdminSchemasReady();
  const updates: Partial<typeof partyCosmeticsCatalog.$inferInsert> = {};
  if (typeof patch.name === 'string' && patch.name.trim()) updates.name = patch.name.trim().slice(0, 80);
  if (typeof patch.description === 'string') updates.description = patch.description.trim().slice(0, 240);
  if (typeof patch.priceCoins === 'number') {
    updates.priceCoins = Math.max(0, Math.min(5000, Math.round(patch.priceCoins)));
  }
  if (typeof patch.isActive === 'boolean') updates.isActive = patch.isActive;
  if (patch.unlockCondition !== undefined) updates.unlockCondition = patch.unlockCondition;

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
  const [updated] = await db
    .update(partyCosmeticsCatalog)
    .set(updates)
    .where(isUuid ? eq(partyCosmeticsCatalog.id, idOrSlug) : eq(partyCosmeticsCatalog.slug, idOrSlug))
    .returning();
  if (!updated) throw new Error('Cosmético Party no encontrado.');

  await recordPartySystemEvent({
    category: 'ECONOMY',
    severity: 'INFO',
    actorId: actor.id,
    message: `Cosmético Party actualizado: ${updated.name} (${updated.priceCoins} Coins, activo=${updated.isActive}).`,
  });

  await recordAdminAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'PARTY_COSMETIC_UPDATED',
    targetType: 'PARTY_COSMETIC',
    targetId: updated.id,
    metadata: updates as Record<string, unknown>,
    req,
  });

  broadcastToPartyHub({ type: 'party:runtime_updated', payload: { scope: 'cosmetics', slug: updated.slug } });
  broadcastToPartyAdmin({ type: 'party:admin_update', payload: { scope: 'economy', slug: updated.slug } });

  return updated;
}

export async function grantManualPartyEconomyAdjustment(
  actor: AdminActor,
  input: {
    userId: string;
    coinsDelta: number;
    xpDelta: number;
    reason: string;
  },
  req?: Request
) {
  await assertAdminSchemasReady();
  const reason = String(input.reason || '').trim().slice(0, 300);
  if (!reason) throw new Error('El motivo del ajuste manual es obligatorio.');
  const coinsDelta = Math.max(-2000, Math.min(2000, Math.round(Number(input.coinsDelta || 0))));
  const xpDelta = Math.max(-5000, Math.min(5000, Math.round(Number(input.xpDelta || 0))));
  if (coinsDelta === 0 && xpDelta === 0) {
    throw new Error('Indica una cantidad distinta de 0 en XP o Study Coins.');
  }

  const adjustId = `party-admin:${crypto.randomUUID()}`;
  const result = await db.transaction(async (tx) => {
    const [pr] = await tx.select().from(profiles).where(eq(profiles.id, input.userId)).limit(1);
    if (!pr) throw new Error('Usuario no encontrado.');

    let appliedCoins = 0;
    if (coinsDelta !== 0) {
      appliedCoins = await awardCoinsIdempotent(
        tx,
        input.userId,
        coinsDelta,
        'PARTY_ADMIN_ADJUST',
        adjustId,
        `Ajuste Party (${reason})`,
        'ADMIN_ADJUST'
      );
    }

    if (xpDelta !== 0) {
      await tx.insert(xpTransactions).values({
        userId: input.userId,
        amount: xpDelta,
        sourceType: 'PARTY_ADMIN_ADJUST',
        sourceId: adjustId,
        description: `Ajuste Party (${reason})`,
      });
      const nextXp = Math.max(0, pr.xp + xpDelta);
      const lvl = calculateLevelInfo(nextXp);
      await tx
        .update(profiles)
        .set({ xp: nextXp, level: lvl.level, rankTitle: lvl.rankTitle, updatedAt: new Date() })
        .where(eq(profiles.id, input.userId));
    }

    await tx.insert(notifications).values({
      userId: input.userId,
      type: 'SYSTEM',
      title: 'Actualización de recompensas Party',
      body: `Ajuste administrativo registrado (${coinsDelta >= 0 ? `+${coinsDelta}` : coinsDelta} Coins, ${xpDelta >= 0 ? `+${xpDelta}` : xpDelta} XP): ${reason}`,
      linkPath: '/party',
    });

    return { appliedCoins, xpDelta, displayName: pr.displayName };
  });

  broadcastToUser(input.userId, { type: 'gamification:updated', payload: { refresh: true } });
  broadcastToUser(input.userId, { type: 'notification:new', payload: { refresh: true } });

  await recordPartySystemEvent({
    category: 'ECONOMY',
    severity: 'WARN',
    actorId: actor.id,
    targetUserId: input.userId,
    message: `Ajuste manual a ${result.displayName}: ${coinsDelta} Coins, ${xpDelta} XP. Motivo: ${reason}`,
    metadata: { adjustId, coinsDelta, xpDelta, reason },
  });

  await recordAdminAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'PARTY_ECONOMY_MANUAL_ADJUST',
    targetType: 'USER',
    targetId: input.userId,
    metadata: { adjustId, coinsDelta, xpDelta, reason },
    req,
  });

  broadcastToUser(input.userId, { type: 'party:profile_updated', payload: { adjustId } });
  broadcastToPartyAdmin({ type: 'party:admin_update', payload: { scope: 'economy', userId: input.userId } });
  return { ok: true, ...result };
}

export async function getPartyAdminGlobalConfig(): Promise<AdminPartyGlobalConfig> {
  const bundle = await getPartyRuntimeBundle();
  return bundle.global;
}

export async function updatePartyAdminGlobalConfig(
  actor: AdminActor,
  patch: Partial<AdminPartyGlobalConfig>,
  req?: Request
): Promise<AdminPartyGlobalConfig> {
  await assertAdminSchemasReady();
  const current = await getPartyAdminGlobalConfig();

  const nextMaxPlayers =
    typeof patch.maxPlayersPerRoom === 'number'
      ? Math.max(2, Math.min(8, Math.round(patch.maxPlayersPerRoom)))
      : current.maxPlayersPerRoom;
  const nextMaxDur =
    typeof patch.maxRoundDurationSec === 'number'
      ? Math.max(30, Math.min(300, Math.round(patch.maxRoundDurationSec)))
      : current.maxRoundDurationSec;
  const nextDefDur =
    typeof patch.defaultRoundDurationSec === 'number'
      ? Math.max(30, Math.min(nextMaxDur, Math.round(patch.defaultRoundDurationSec)))
      : Math.min(nextMaxDur, current.defaultRoundDurationSec);
  const nextMaxRounds =
    typeof patch.maxTotalRounds === 'number'
      ? Math.max(1, Math.min(20, Math.round(patch.maxTotalRounds)))
      : current.maxTotalRounds;

  const updates = {
    maintenanceMode:
      typeof patch.maintenanceMode === 'boolean' ? patch.maintenanceMode : current.maintenanceMode,
    maintenanceMessage:
      typeof patch.maintenanceMessage === 'string' && patch.maintenanceMessage.trim()
        ? patch.maintenanceMessage.trim().slice(0, 240)
        : current.maintenanceMessage,
    publicRoomsEnabled:
      typeof patch.publicRoomsEnabled === 'boolean'
        ? patch.publicRoomsEnabled
        : current.publicRoomsEnabled,
    privateRoomsEnabled:
      typeof patch.privateRoomsEnabled === 'boolean'
        ? patch.privateRoomsEnabled
        : current.privateRoomsEnabled,
    matchmakingEnabled:
      typeof patch.matchmakingEnabled === 'boolean'
        ? patch.matchmakingEnabled
        : current.matchmakingEnabled,
    matchmakingCooldownSec:
      typeof patch.matchmakingCooldownSec === 'number'
        ? Math.max(0, Math.min(60, Math.round(patch.matchmakingCooldownSec)))
        : current.matchmakingCooldownSec,
    maxPlayersPerRoom: nextMaxPlayers,
    defaultRoundDurationSec: nextDefDur,
    maxRoundDurationSec: nextMaxDur,
    maxTotalRounds: nextMaxRounds,
    chatEnabled: typeof patch.chatEnabled === 'boolean' ? patch.chatEnabled : current.chatEnabled,
    voiceEnabled: typeof patch.voiceEnabled === 'boolean' ? patch.voiceEnabled : current.voiceEnabled,
    strictSafetyFilter:
      typeof patch.strictSafetyFilter === 'boolean'
        ? patch.strictSafetyFilter
        : current.strictSafetyFilter,
    quickSwitchEnabled:
      typeof patch.quickSwitchEnabled === 'boolean'
        ? patch.quickSwitchEnabled
        : current.quickSwitchEnabled,
    experimentalFeaturesJson: {
      ...current.experimentalFeaturesJson,
      ...(patch.experimentalFeaturesJson || {}),
    },
    economyConfigJson: {
      ...current.economyConfigJson,
      ...(patch.economyConfigJson || {}),
    },
    updatedBy: actor.id,
    updatedAt: new Date(),
  };

  await db
    .insert(partyGlobalConfig)
    .values({ id: 'default', ...updates })
    .onConflictDoUpdate({
      target: partyGlobalConfig.id,
      set: updates,
    });

  invalidatePartyRuntimeCache();

  await recordPartySystemEvent({
    category: 'CONFIG_CHANGE',
    severity: updates.maintenanceMode !== current.maintenanceMode ? 'WARN' : 'INFO',
    actorId: actor.id,
    message: 'Configuración global de MyStudent Party actualizada.',
    metadata: updates as unknown as Record<string, unknown>,
  });

  await recordAdminAudit({
    actorId: actor.id,
    actorRole: actor.role,
    action: 'PARTY_GLOBAL_CONFIG_UPDATED',
    targetType: 'PARTY_CONFIG',
    targetId: 'default',
    metadata: updates as unknown as Record<string, unknown>,
    req,
  });

  await broadcastRuntimeUpdateToActiveRooms('global', {
    maintenanceMode: updates.maintenanceMode,
  });

  return getPartyAdminGlobalConfig();
}

export async function listPartyAdminLogs(filters?: {
  category?: string;
  severity?: string;
  gameType?: string;
  q?: string;
}) {
  const adminReady = await isPartyAdminSchemaReady();
  if (!adminReady) {
    return { events: [] };
  }

  const conditions = [];
  if (filters?.category && filters.category !== 'ALL') {
    conditions.push(eq(partySystemEvents.category, filters.category));
  }
  if (filters?.severity && filters.severity !== 'ALL') {
    conditions.push(eq(partySystemEvents.severity, filters.severity));
  }
  if (filters?.gameType && filters.gameType !== 'ALL') {
    conditions.push(eq(partySystemEvents.gameType, filters.gameType));
  }
  if (filters?.q && filters.q.trim()) {
    conditions.push(ilike(partySystemEvents.message, `%${filters.q.trim()}%`));
  }

  const rows = await db
    .select()
    .from(partySystemEvents)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(partySystemEvents.createdAt))
    .limit(150);

  const actorIds = Array.from(
    new Set(
      rows
        .flatMap((r) => [r.actorId, r.targetUserId])
        .filter((x): x is string => Boolean(x))
    )
  );
  const actorRows =
    actorIds.length > 0
      ? await db
          .select({ id: profiles.id, displayName: profiles.displayName })
          .from(profiles)
          .where(inArray(profiles.id, actorIds))
      : [];
  const nameMap = new Map(actorRows.map((a) => [a.id, a.displayName || 'Staff']));

  return {
    events: rows.map((r) => ({
      id: r.id,
      category: r.category,
      severity: r.severity,
      gameType: r.gameType,
      roomId: r.roomId,
      actorName: r.actorId ? nameMap.get(r.actorId) || 'Sistema' : 'Sistema',
      targetUserName: r.targetUserId ? nameMap.get(r.targetUserId) || 'Jugador' : null,
      message: r.message,
      metadataJson: r.metadataJson,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}
