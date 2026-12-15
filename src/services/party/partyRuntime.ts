import crypto from 'crypto';
import { and, desc, eq, gt, isNull, or } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import {
  partyGameConfigs,
  partyGlobalConfig,
  partyPlayerSanctions,
  partySystemEvents,
} from '../../db/schema.ts';
import { publishSupabaseBroadcast } from '../supabase-admin.ts';
import { isPartyAdminSchemaReady } from './partySchema.ts';
import { PARTY_GAMES_CATALOG } from './partyDatasets.ts';
import type {
  AdminPartyGlobalConfig,
  PartyGameType,
  PartyPublicRuntimeConfig,
  PartySanctionType,
} from '../../types/party.ts';

export interface PartyGameRuntimeConfig {
  gameType: PartyGameType;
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
  updatedAt: string;
}

export interface PartyRuntimeBundle {
  global: AdminPartyGlobalConfig;
  games: PartyGameRuntimeConfig[];
}

const DEFAULT_GLOBAL: AdminPartyGlobalConfig = {
  id: 'default',
  maintenanceMode: false,
  maintenanceMessage: 'MyStudent Party está en mantenimiento temporal. Volveremos en unos minutos.',
  publicRoomsEnabled: true,
  privateRoomsEnabled: true,
  matchmakingEnabled: true,
  matchmakingCooldownSec: 3,
  maxPlayersPerRoom: 8,
  defaultRoundDurationSec: 75,
  maxRoundDurationSec: 180,
  maxTotalRounds: 12,
  chatEnabled: true,
  voiceEnabled: true,
  strictSafetyFilter: true,
  quickSwitchEnabled: true,
  experimentalFeaturesJson: { allowQuickSwitchAutoMute: true, showSeasonalBadges: true },
  economyConfigJson: {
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
  },
  updatedAt: new Date(0).toISOString(),
};

const DEFAULT_GAMES: PartyGameRuntimeConfig[] = PARTY_GAMES_CATALOG.map((g) => ({
  gameType: g.id,
  isEnabled: true,
  matchmakingEnabled: true,
  publicEnabled: true,
  privateEnabled: true,
  minPlayers: g.id === 'IMPOSTOR' || g.id === 'MOST_LIKELY' ? 3 : 2,
  minDurationSec: 30,
  maxDurationSec: 180,
  defaultDurationSec: g.id === 'MOST_LIKELY' ? 45 : g.id === 'TRUTH_OR_LIE' ? 60 : 75,
  xpMultiplier: 100,
  coinsMultiplier: 100,
  extraConfigJson: {},
  updatedAt: new Date(0).toISOString(),
}));

let runtimeCache: { data: PartyRuntimeBundle; expiresAt: number } | null = null;

export function invalidatePartyRuntimeCache() {
  runtimeCache = null;
}

export async function getPartyRuntimeBundle(): Promise<PartyRuntimeBundle> {
  const now = Date.now();
  if (runtimeCache && now < runtimeCache.expiresAt) {
    return runtimeCache.data;
  }

  if (!isDatabaseConfigured()) {
    return { global: DEFAULT_GLOBAL, games: DEFAULT_GAMES };
  }

  const ready = await isPartyAdminSchemaReady();
  if (!ready) {
    return { global: DEFAULT_GLOBAL, games: DEFAULT_GAMES };
  }

  try {
    const [globalRow] = await db
      .select()
      .from(partyGlobalConfig)
      .where(eq(partyGlobalConfig.id, 'default'))
      .limit(1);

    const gameRows = await db.select().from(partyGameConfigs);
    const gameMap = new Map(gameRows.map((r) => [r.gameType, r]));

    const global: AdminPartyGlobalConfig = globalRow
      ? {
          id: globalRow.id,
          maintenanceMode: globalRow.maintenanceMode,
          maintenanceMessage: globalRow.maintenanceMessage,
          publicRoomsEnabled: globalRow.publicRoomsEnabled,
          privateRoomsEnabled: globalRow.privateRoomsEnabled,
          matchmakingEnabled: globalRow.matchmakingEnabled,
          matchmakingCooldownSec: globalRow.matchmakingCooldownSec,
          maxPlayersPerRoom: globalRow.maxPlayersPerRoom,
          defaultRoundDurationSec: globalRow.defaultRoundDurationSec,
          maxRoundDurationSec: globalRow.maxRoundDurationSec,
          maxTotalRounds: globalRow.maxTotalRounds,
          chatEnabled: globalRow.chatEnabled,
          voiceEnabled: globalRow.voiceEnabled,
          strictSafetyFilter: globalRow.strictSafetyFilter,
          quickSwitchEnabled: globalRow.quickSwitchEnabled,
          experimentalFeaturesJson: {
            ...DEFAULT_GLOBAL.experimentalFeaturesJson,
            ...(globalRow.experimentalFeaturesJson || {}),
          },
          economyConfigJson: {
            ...DEFAULT_GLOBAL.economyConfigJson,
            ...(globalRow.economyConfigJson || {}),
          },
          updatedAt: globalRow.updatedAt.toISOString(),
        }
      : DEFAULT_GLOBAL;

    const games: PartyGameRuntimeConfig[] = DEFAULT_GAMES.map((def) => {
      const dbRow = gameMap.get(def.gameType);
      if (!dbRow) return def;
      return {
        gameType: def.gameType,
        isEnabled: dbRow.isEnabled,
        matchmakingEnabled: dbRow.matchmakingEnabled,
        publicEnabled: dbRow.publicEnabled,
        privateEnabled: dbRow.privateEnabled,
        minPlayers: dbRow.minPlayers,
        minDurationSec: dbRow.minDurationSec,
        maxDurationSec: dbRow.maxDurationSec,
        defaultDurationSec: dbRow.defaultDurationSec,
        xpMultiplier: dbRow.xpMultiplier,
        coinsMultiplier: dbRow.coinsMultiplier,
        extraConfigJson: dbRow.extraConfigJson || {},
        updatedAt: dbRow.updatedAt.toISOString(),
      };
    });

    const bundle = { global, games };
    runtimeCache = { data: bundle, expiresAt: now + 5000 };
    return bundle;
  } catch {
    return { global: DEFAULT_GLOBAL, games: DEFAULT_GAMES };
  }
}

export async function getPublicPartyRuntimeConfig(): Promise<PartyPublicRuntimeConfig> {
  const bundle = await getPartyRuntimeBundle();
  return {
    maintenanceMode: bundle.global.maintenanceMode,
    maintenanceMessage: bundle.global.maintenanceMessage,
    publicRoomsEnabled: bundle.global.publicRoomsEnabled,
    privateRoomsEnabled: bundle.global.privateRoomsEnabled,
    matchmakingEnabled: bundle.global.matchmakingEnabled,
    maxPlayersPerRoom: bundle.global.maxPlayersPerRoom,
    defaultRoundDurationSec: bundle.global.defaultRoundDurationSec,
    maxRoundDurationSec: bundle.global.maxRoundDurationSec,
    maxTotalRounds: bundle.global.maxTotalRounds,
    chatEnabled: bundle.global.chatEnabled,
    voiceEnabled: bundle.global.voiceEnabled,
    quickSwitchEnabled: bundle.global.quickSwitchEnabled,
    disabledGames: bundle.games.filter((g) => !g.isEnabled).map((g) => g.gameType),
    gameConfigs: bundle.games.map((g) => ({
      gameType: g.gameType,
      isEnabled: g.isEnabled,
      matchmakingEnabled: g.matchmakingEnabled,
      publicEnabled: g.publicEnabled,
      privateEnabled: g.privateEnabled,
      minPlayers: g.minPlayers,
      minDurationSec: g.minDurationSec,
      maxDurationSec: g.maxDurationSec,
      defaultDurationSec: g.defaultDurationSec,
    })),
  };
}

export async function recordPartySystemEvent(input: {
  category:
    | 'ADMIN_ACTION'
    | 'CONFIG_CHANGE'
    | 'MODERATION'
    | 'ECONOMY'
    | 'GAME_ERROR'
    | 'CONNECTION_ERROR'
    | 'MATCHMAKING_ERROR'
    | 'SYNC_ERROR'
    | 'MATCH_EVENT';
  severity?: 'INFO' | 'WARN' | 'ERROR';
  gameType?: PartyGameType | string | null;
  roomId?: string | null;
  actorId?: string | null;
  targetUserId?: string | null;
  message: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  if (!isDatabaseConfigured()) return;
  try {
    const ready = await isPartyAdminSchemaReady();
    if (!ready) return;
    const safeMsg = String(input.message || 'Evento de Party')
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
      .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[REDACTED_DB_URL]')
      .slice(0, 600);

    await db.insert(partySystemEvents).values({
      category: input.category,
      severity: input.severity || 'INFO',
      gameType: input.gameType || null,
      roomId: input.roomId || null,
      actorId: input.actorId || null,
      targetUserId: input.targetUserId || null,
      message: safeMsg,
      metadataJson: input.metadata || {},
    });

    void publishSupabaseBroadcast('mystudent-party-admin', 'mystudent_event', {
      type: 'party:admin_update',
      eventId: crypto.randomUUID(),
      payload: {
        scope: 'logs',
        category: input.category,
        severity: input.severity || 'INFO',
        roomId: input.roomId || null,
        gameType: input.gameType || null,
        message: safeMsg,
        ts: Date.now(),
      },
    });
  } catch (err) {
    console.error('[PartyRuntime] Failed recording party_system_events:', err);
  }
}

export async function getUserActivePartySanctions(userId: string): Promise<
  Array<{
    id: string;
    sanctionType: PartySanctionType;
    reason: string;
    expiresAt: Date | null;
  }>
> {
  if (!isDatabaseConfigured() || !userId) return [];
  const ready = await isPartyAdminSchemaReady();
  if (!ready) return [];
  try {
    const now = new Date();
    const rows = await db
      .select({
        id: partyPlayerSanctions.id,
        sanctionType: partyPlayerSanctions.sanctionType,
        reason: partyPlayerSanctions.reason,
        expiresAt: partyPlayerSanctions.expiresAt,
      })
      .from(partyPlayerSanctions)
      .where(
        and(
          eq(partyPlayerSanctions.userId, userId),
          eq(partyPlayerSanctions.isActive, true),
          or(isNull(partyPlayerSanctions.expiresAt), gt(partyPlayerSanctions.expiresAt, now))
        )
      )
      .orderBy(desc(partyPlayerSanctions.createdAt));

    return rows.map((r) => ({
      id: r.id,
      sanctionType: r.sanctionType as PartySanctionType,
      reason: r.reason,
      expiresAt: r.expiresAt,
    }));
  } catch {
    return [];
  }
}
