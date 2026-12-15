import crypto from 'crypto';
import { and, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import {
  coinTransactions,
  notifications,
  partyChatMessages,
  partyCosmeticsCatalog,
  partyPlayerProfiles,
  partyReports,
  partyRewardsRules,
  partyRoomPlayers,
  partyRounds,
  partyRoundSecrets,
  partyRoundSubmissions,
  partyRooms,
  profiles,
} from '../../db/schema.ts';
import { awardCoinsIdempotent, awardXpAndEvaluate } from '../gamification.ts';
import {
  broadcastToPartyAdmin,
  broadcastToPartyHub,
  broadcastToRoom,
  broadcastToUser,
  forceMuteUserVoiceRealtime,
  forceRemoveUserFromRoomRealtime,
  getRoomOnlineUserIds,
  getRoomVoicePeersList,
} from '../realtime.ts';
import { isPartyAdminSchemaReady, isPartySchemaReady } from './partySchema.ts';
import {
  getPartyRuntimeBundle,
  getUserActivePartySanctions,
  recordPartySystemEvent,
} from './partyRuntime.ts';
import {
  COUNTRIES_DATASET,
  DRAW_GUESS_WORDS,
  FOOTBALLERS_DATASET,
  IMPOSTOR_WORDS,
  MOST_LIKELY_PROMPTS,
  PARTY_COSMETICS_SEED,
  PARTY_GAMES_CATALOG,
  TRUTH_OR_LIE_PROMPTS,
  computeNextRoundBlockState,
  getRoomBlockSettings,
  isAcceptedAnswer,
  isValidPartyGameType,
  normalizeGuessText,
  pickRandomItem,
  sanitizePartyText,
} from './partyDatasets.ts';
import {
  DEFAULT_PARTY_AVATAR,
  type PartyAvatarConfig,
  type PartyChatMessageItem,
  type PartyCosmeticItem,
  type PartyDrawStroke,
  type PartyGameType,
  type PartyMatchSummary,
  type PartyPlayerRole,
  type PartyPlayerSummary,
  type PartyProfileStatsResponse,
  type PartyRoomStateResponse,
  type PartyRoomSummary,
  type PartyRoundPublicView,
  type PartyVisibility,
} from '../../types/party.ts';

let cosmeticsSeeded = false;
const chatRateWindow = new Map<string, number[]>();
const guessRateWindow = new Map<string, number[]>();
const matchmakeCooldownMap = new Map<string, number>();

// In-memory canvas stroke cache per active round for fast WS broadcast & undo/clear + snapshot persistence
const roundStrokesCache = new Map<string, PartyDrawStroke[]>();

// Per-room async mutex queue to serialize room, round, join, leave, and clock mutations
const roomLockQueues = new Map<string, Promise<unknown>>();

async function withRoomLock<T>(roomId: string, fn: () => Promise<T>): Promise<T> {
  const prev = roomLockQueues.get(roomId) || Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((res) => {
    release = res;
  });
  const queued = prev.then(() => next);
  roomLockQueues.set(roomId, queued);
  await prev.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
    if (roomLockQueues.get(roomId) === queued) {
      roomLockQueues.delete(roomId);
    }
  }
}

async function touchPartyRoomVersion(roomId: string) {
  await db.update(partyRooms).set({ updatedAt: new Date() }).where(eq(partyRooms.id, roomId));
}

async function assertUserCanAccessParty(userId: string) {
  const sanctions = await getUserActivePartySanctions(userId);
  const suspension = sanctions.find((s) => s.sanctionType === 'PARTY_SUSPENSION');
  if (suspension) {
    const exp = suspension.expiresAt
      ? ` hasta ${suspension.expiresAt.toLocaleString('es-ES')}`
      : ' de forma indefinida';
    throw new Error(`Tu acceso a MyStudent Party está suspendido${exp}. Motivo: ${suspension.reason}`);
  }
  return sanctions;
}

function checkRateLimit(map: Map<string, number[]>, key: string, maxCount: number, windowMs: number) {
  const now = Date.now();
  const recent = (map.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxCount) return false;
  recent.push(now);
  map.set(key, recent);
  return true;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function maskDrawWord(word: string): string {
  return word
    .split('')
    .map((ch) => (ch === ' ' ? '   ' : '_'))
    .join(' ');
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function parseAvatarConfig(raw: unknown): PartyAvatarConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<PartyAvatarConfig>;
  return {
    skinTone: typeof obj.skinTone === 'string' ? obj.skinTone : DEFAULT_PARTY_AVATAR.skinTone,
    hairStyle: obj.hairStyle || DEFAULT_PARTY_AVATAR.hairStyle,
    hairColor: typeof obj.hairColor === 'string' ? obj.hairColor : DEFAULT_PARTY_AVATAR.hairColor,
    outfit: obj.outfit || DEFAULT_PARTY_AVATAR.outfit,
    outfitColor: typeof obj.outfitColor === 'string' ? obj.outfitColor : DEFAULT_PARTY_AVATAR.outfitColor,
    accessory: obj.accessory || DEFAULT_PARTY_AVATAR.accessory,
    expression: obj.expression || DEFAULT_PARTY_AVATAR.expression,
    bgStyle: obj.bgStyle || DEFAULT_PARTY_AVATAR.bgStyle,
  };
}

export async function ensurePartyCosmeticsSeeded() {
  if (cosmeticsSeeded || !isDatabaseConfigured()) return;
  const ready = await isPartySchemaReady();
  if (!ready) return;
  try {
    for (const item of PARTY_COSMETICS_SEED) {
      await db
        .insert(partyCosmeticsCatalog)
        .values({
          slug: item.slug,
          category: item.category,
          itemKey: item.itemKey,
          name: item.name,
          description: item.description,
          priceCoins: item.priceCoins,
          unlockCondition: item.unlockCondition,
          previewData: {},
          isActive: true,
        })
        .onConflictDoNothing({ target: partyCosmeticsCatalog.slug });
    }
    cosmeticsSeeded = true;
  } catch (err) {
    console.error('[Party] Failed seeding cosmetics:', err);
  }
}

export async function getOrCreatePartyProfile(userId: string) {
  await ensurePartyCosmeticsSeeded();
  const [existing] = await db
    .select()
    .from(partyPlayerProfiles)
    .where(eq(partyPlayerProfiles.userId, userId))
    .limit(1);
  if (existing) return existing;

  const [inserted] = await db
    .insert(partyPlayerProfiles)
    .values({
      userId,
      avatarConfigJson: DEFAULT_PARTY_AVATAR,
      unlockedCosmeticsJson: [],
    })
    .onConflictDoNothing({ target: partyPlayerProfiles.userId })
    .returning();

  if (inserted) return inserted;
  const [refetched] = await db
    .select()
    .from(partyPlayerProfiles)
    .where(eq(partyPlayerProfiles.userId, userId))
    .limit(1);
  return refetched;
}

export async function getPartyProfileAndRankings(userId: string): Promise<PartyProfileStatsResponse> {
  await ensurePartyCosmeticsSeeded();
  const pp = await getOrCreatePartyProfile(userId);
  const [userRow] = await db
    .select({
      id: profiles.id,
      displayName: profiles.displayName,
      studyCoins: profiles.studyCoins,
      xp: profiles.xp,
      level: profiles.level,
      rankTitle: profiles.rankTitle,
    })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);

  const catalogRows = await db
    .select()
    .from(partyCosmeticsCatalog)
    .where(eq(partyCosmeticsCatalog.isActive, true));

  const unlockedSet = new Set(pp?.unlockedCosmeticsJson || []);
  const cosmeticsCatalog: PartyCosmeticItem[] = catalogRows.map((c) => ({
    slug: c.slug,
    category: c.category as PartyCosmeticItem['category'],
    itemKey: c.itemKey,
    name: c.name,
    description: c.description,
    priceCoins: c.priceCoins,
    unlockCondition: c.unlockCondition,
    unlocked: unlockedSet.has(c.slug),
  }));

  const lbRows = await db
    .select({
      userId: partyPlayerProfiles.userId,
      avatarConfigJson: partyPlayerProfiles.avatarConfigJson,
      totalMatches: partyPlayerProfiles.totalMatches,
      totalWins: partyPlayerProfiles.totalWins,
      totalMvp: partyPlayerProfiles.totalMvp,
      totalPoints: partyPlayerProfiles.totalPoints,
      displayName: profiles.displayName,
      username: profiles.username,
    })
    .from(partyPlayerProfiles)
    .innerJoin(profiles, eq(partyPlayerProfiles.userId, profiles.id))
    .where(gte(partyPlayerProfiles.totalMatches, 1))
    .orderBy(desc(partyPlayerProfiles.totalWins), desc(partyPlayerProfiles.totalPoints))
    .limit(15);

  return {
    userId,
    displayName: userRow?.displayName || 'Estudiante',
    studyCoins: Number(userRow?.studyCoins || 0),
    xp: Number(userRow?.xp || 0),
    level: Number(userRow?.level || 1),
    rankTitle: userRow?.rankTitle || 'Aprendiz',
    avatarConfig: parseAvatarConfig(pp?.avatarConfigJson),
    unlockedCosmetics: Array.from(unlockedSet),
    totalMatches: Number(pp?.totalMatches || 0),
    totalWins: Number(pp?.totalWins || 0),
    totalMvp: Number(pp?.totalMvp || 0),
    totalPoints: Number(pp?.totalPoints || 0),
    gameStats: (pp?.gameStatsJson || {}) as Record<string, Record<string, number>>,
    cosmeticsCatalog,
    leaderboard: lbRows.map((row, idx) => ({
      rank: idx + 1,
      userId: row.userId,
      displayName: row.displayName || 'Estudiante',
      username: row.username,
      totalWins: row.totalWins,
      totalMvp: row.totalMvp,
      totalPoints: row.totalPoints,
      totalMatches: row.totalMatches,
      avatarConfig: parseAvatarConfig(row.avatarConfigJson),
    })),
  };
}

export async function updatePartyAvatar(userId: string, patch: Partial<PartyAvatarConfig>) {
  await ensurePartyCosmeticsSeeded();
  const pp = await getOrCreatePartyProfile(userId);
  const current = parseAvatarConfig(pp?.avatarConfigJson);
  const unlockedSet = new Set(pp?.unlockedCosmeticsJson || []);
  const catalogRows = await db
    .select()
    .from(partyCosmeticsCatalog)
    .where(eq(partyCosmeticsCatalog.isActive, true));

  const requiresUnlock = (category: string, itemKey: string) => {
    const found = catalogRows.find((c) => c.category === category && c.itemKey === itemKey);
    if (!found) return false;
    return !unlockedSet.has(found.slug);
  };

  const allowedSkins = ['#FDE2CE', '#F5C6A5', '#D99B72', '#A86D44', '#6D4226', '#462819'];
  const allowedHairColors = ['#1E293B', '#4B2E1E', '#B45309', '#DC2626', '#2563EB', '#7C3AED', '#E2E8F0'];
  const allowedOutfitColors = ['#2563EB', '#0EA5E9', '#10B981', '#F59E0B', '#EC4899', '#6366F1', '#334155'];
  const allowedHairStyles: PartyAvatarConfig['hairStyle'][] = [
    'short_wave',
    'curly_puff',
    'bob_cut',
    'spiky',
    'long_straight',
    'ponytail',
    'beanie',
    'buzz_fade',
  ];
  const allowedOutfits: PartyAvatarConfig['outfit'][] = [
    'hoodie',
    'varsity',
    'sweater',
    'blazer',
    'tshirt',
    'tracksuit',
  ];
  const allowedAcc: PartyAvatarConfig['accessory'][] = [
    'none',
    'glasses',
    'headphones',
    'cap',
    'star_pin',
    'crown',
  ];
  const allowedExpr: PartyAvatarConfig['expression'][] = ['smile', 'wink', 'cool', 'focused', 'cheer'];
  const allowedBg: PartyAvatarConfig['bgStyle'][] = ['ice', 'cobalt', 'mint', 'sunset', 'aurora', 'gold'];

  const next: PartyAvatarConfig = { ...current };
  if (patch.skinTone && allowedSkins.includes(patch.skinTone)) next.skinTone = patch.skinTone;
  if (patch.hairColor && allowedHairColors.includes(patch.hairColor)) next.hairColor = patch.hairColor;
  if (patch.outfitColor && allowedOutfitColors.includes(patch.outfitColor)) next.outfitColor = patch.outfitColor;

  if (patch.hairStyle && allowedHairStyles.includes(patch.hairStyle)) {
    if (requiresUnlock('HAIR', patch.hairStyle)) {
      throw new Error('Desbloquea este peinado en el armario Party antes de equiparlo.');
    }
    next.hairStyle = patch.hairStyle;
  }
  if (patch.outfit && allowedOutfits.includes(patch.outfit)) {
    if (requiresUnlock('OUTFIT', patch.outfit)) {
      throw new Error('Desbloquea este atuendo en el armario Party antes de equiparlo.');
    }
    next.outfit = patch.outfit;
  }
  if (patch.accessory && allowedAcc.includes(patch.accessory)) {
    if (requiresUnlock('ACCESSORY', patch.accessory)) {
      throw new Error('Desbloquea este accesorio en el armario Party antes de equiparlo.');
    }
    next.accessory = patch.accessory;
  }
  if (patch.expression && allowedExpr.includes(patch.expression)) {
    if (requiresUnlock('EXPRESSION', patch.expression)) {
      throw new Error('Desbloquea esta expresión en el armario Party antes de equiparla.');
    }
    next.expression = patch.expression;
  }
  if (patch.bgStyle && allowedBg.includes(patch.bgStyle)) {
    if (requiresUnlock('BG', patch.bgStyle)) {
      throw new Error('Desbloquea este fondo en el armario Party antes de equiparlo.');
    }
    next.bgStyle = patch.bgStyle;
  }

  await db
    .update(partyPlayerProfiles)
    .set({ avatarConfigJson: next, updatedAt: new Date() })
    .where(eq(partyPlayerProfiles.userId, userId));

  broadcastToUser(userId, { type: 'party:profile_updated', payload: { avatarUpdated: true } });
  return next;
}

export async function unlockPartyCosmetic(userId: string, slug: string) {
  await ensurePartyCosmeticsSeeded();
  const [item] = await db
    .select()
    .from(partyCosmeticsCatalog)
    .where(and(eq(partyCosmeticsCatalog.slug, slug), eq(partyCosmeticsCatalog.isActive, true)))
    .limit(1);
  if (!item) throw new Error('Cosmético no encontrado.');

  const result = await db.transaction(async (tx) => {
    const [pp] = await tx
      .select()
      .from(partyPlayerProfiles)
      .where(eq(partyPlayerProfiles.userId, userId))
      .limit(1);
    const unlocked = Array.isArray(pp?.unlockedCosmeticsJson) ? [...pp.unlockedCosmeticsJson] : [];
    if (unlocked.includes(slug)) {
      throw new Error('Ya tienes desbloqueado este cosmético.');
    }

    if (item.unlockCondition === 'PARTY_FIRST_WIN' && Number(pp?.totalWins || 0) < 1) {
      throw new Error('Gana al menos 1 partida de MyStudent Party para desbloquearlo.');
    }
    if (item.unlockCondition === 'PARTY_MVP_UNLOCK' && Number(pp?.totalMvp || 0) < 1) {
      throw new Error('Consigue 1 premio MVP en MyStudent Party para desbloquearlo.');
    }

    const [profileRow] = await tx
      .select({ studyCoins: profiles.studyCoins })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1);
    if (!profileRow || profileRow.studyCoins < item.priceCoins) {
      throw new Error(`Necesitas ${item.priceCoins} Study Coins para desbloquear ${item.name}.`);
    }

    const [existingSpend] = await tx
      .select({ id: coinTransactions.id })
      .from(coinTransactions)
      .where(
        and(
          eq(coinTransactions.userId, userId),
          eq(coinTransactions.sourceType, 'PARTY_COSMETIC'),
          eq(coinTransactions.sourceId, slug)
        )
      )
      .limit(1);

    let nextBalance = profileRow.studyCoins;
    if (!existingSpend && item.priceCoins > 0) {
      const [updated] = await tx
        .update(profiles)
        .set({
          studyCoins: sql`${profiles.studyCoins} - ${item.priceCoins}`,
          updatedAt: new Date(),
        })
        .where(and(eq(profiles.id, userId), gte(profiles.studyCoins, item.priceCoins)))
        .returning({ studyCoins: profiles.studyCoins });
      if (!updated) throw new Error('Saldo insuficiente de Study Coins.');
      nextBalance = updated.studyCoins;

      await tx.insert(coinTransactions).values({
        userId,
        amount: -item.priceCoins,
        txType: 'SPEND',
        sourceType: 'PARTY_COSMETIC',
        sourceId: slug,
        description: `Cosmético Party: ${item.name}`,
        balanceAfter: nextBalance,
      });
    }

    unlocked.push(slug);
    await tx
      .insert(partyPlayerProfiles)
      .values({
        userId,
        avatarConfigJson: DEFAULT_PARTY_AVATAR,
        unlockedCosmeticsJson: unlocked,
      })
      .onConflictDoUpdate({
        target: partyPlayerProfiles.userId,
        set: { unlockedCosmeticsJson: unlocked, updatedAt: new Date() },
      });

    return { unlocked, studyCoins: nextBalance, itemName: item.name };
  });

  broadcastToUser(userId, { type: 'gamification:updated', payload: { refresh: true } });
  broadcastToUser(userId, { type: 'party:profile_updated', payload: { cosmeticSlug: slug } });
  return result;
}

async function emitSystemChat(roomId: string, content: string, messageType: 'SYSTEM' | 'GUESS_CORRECT' = 'SYSTEM') {
  const [inserted] = await db
    .insert(partyChatMessages)
    .values({
      roomId,
      senderId: null,
      messageType,
      content,
    })
    .returning();

  const item: PartyChatMessageItem = {
    id: inserted.id,
    roomId,
    senderId: null,
    senderName: 'MyStudent Party',
    messageType,
    content: inserted.content,
    createdAt: inserted.createdAt.toISOString(),
  };

  broadcastToRoom(`party:${roomId}`, {
    type: 'party:chat',
    payload: { roomId, message: item },
  });
}

async function broadcastPartyRoomRefresh(
  roomId: string,
  eventType = 'party:state',
  opts?: { forceHub?: boolean; reason?: string; stateVersion?: number; visibility?: string; status?: string }
) {
  let stateVersion = opts?.stateVersion;
  let visibility = opts?.visibility;
  let status = opts?.status;

  if (stateVersion === undefined || !visibility || !status) {
    try {
      const [r] = await db
        .select({
          stateVersion: partyRooms.stateVersion,
          visibility: partyRooms.visibility,
          status: partyRooms.status,
        })
        .from(partyRooms)
        .where(eq(partyRooms.id, roomId))
        .limit(1);
      if (r) {
        stateVersion = Number(r.stateVersion || 1);
        visibility = r.visibility;
        status = r.status;
      }
    } catch {
      // keep undefined fallback
    }
  }

  const ts = Date.now();
  broadcastToRoom(`party:${roomId}`, {
    type: eventType,
    payload: {
      roomId,
      stateVersion: stateVersion ?? null,
      status: status ?? null,
      reason: opts?.reason || null,
      updatedAt: ts,
    },
  });

  if (visibility === 'PUBLIC' || opts?.forceHub) {
    broadcastToPartyHub({
      type: 'party:hub_room_updated',
      payload: { roomId, stateVersion: stateVersion ?? null, status: status ?? null, updatedAt: ts },
    });
  }

  broadcastToPartyAdmin({
    type: 'party:admin_update',
    payload: { scope: 'rooms', roomId, stateVersion: stateVersion ?? null, status: status ?? null, updatedAt: ts },
  });
}

export async function listPublicPartyRooms(userId: string) {
  await ensurePartyCosmeticsSeeded();
  const rows = await db
    .select()
    .from(partyRooms)
    .where(and(ne(partyRooms.status, 'CLOSED')))
    .orderBy(desc(partyRooms.updatedAt))
    .limit(40);

  if (rows.length === 0) return { publicRooms: [], myRooms: [] };

  const roomIds = rows.map((r) => r.id);
  const memberRows = await db
    .select({
      roomId: partyRoomPlayers.roomId,
      userId: partyRoomPlayers.userId,
      role: partyRoomPlayers.role,
      status: partyRoomPlayers.status,
    })
    .from(partyRoomPlayers)
    .where(inArray(partyRoomPlayers.roomId, roomIds));

  const hostIds = Array.from(new Set(rows.map((r) => r.hostId)));
  const hostRows = await db
    .select({ id: profiles.id, displayName: profiles.displayName })
    .from(profiles)
    .where(inArray(profiles.id, hostIds));
  const hostMap = new Map(hostRows.map((h) => [h.id, h.displayName || 'Estudiante']));

  const toSummary = (r: typeof partyRooms.$inferSelect): PartyRoomSummary => {
    const members = memberRows.filter(
      (m) => m.roomId === r.id && (m.status === 'ACTIVE' || m.status === 'DISCONNECTED')
    );
    const playersCount = members.filter((m) => m.role !== 'SPECTATOR').length;
    const specCount = members.filter((m) => m.role === 'SPECTATOR').length;
    const blockMeta = getRoomBlockSettings(r.settingsJson);
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      visibility: r.visibility as PartyVisibility,
      status: r.status as PartyRoomSummary['status'],
      hostId: r.hostId,
      hostName: hostMap.get(r.hostId) || 'Anfitrión',
      maxPlayers: r.maxPlayers,
      minPlayers: r.minPlayers,
      allowSpectators: r.allowSpectators,
      autoStart: r.autoStart,
      voteNextGame: r.voteNextGame,
      voiceEnabled: r.voiceEnabled,
      selectedGames: (r.selectedGames || []).filter(isValidPartyGameType),
      currentGame: isValidPartyGameType(r.currentGame) ? r.currentGame : null,
      roundDurationSec: r.roundDurationSec,
      targetScore: r.targetScore,
      totalRounds: r.totalRounds,
      currentRound: r.currentRound,
      roundsPerGame: blockMeta.roundsPerGame,
      currentGameRound: blockMeta.currentGameRound,
      gameBlockNumber: blockMeta.gameBlockNumber,
      phase: r.phase,
      phaseEndsAt: r.phaseEndsAt ? r.phaseEndsAt.toISOString() : null,
      playerCount: playersCount,
      spectatorCount: specCount,
      stateVersion: Number(r.stateVersion || 1),
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  };

  const myRoomIds = new Set(
    memberRows
      .filter((m) => m.userId === userId && (m.status === 'ACTIVE' || m.status === 'DISCONNECTED'))
      .map((m) => m.roomId)
  );

  const myRooms = rows.filter((r) => myRoomIds.has(r.id)).map(toSummary);
  const publicRooms = rows
    .filter((r) => r.visibility === 'PUBLIC' && r.status !== 'FINISHED')
    .map(toSummary);

  return { publicRooms, myRooms };
}

export async function createPartyRoom(
  hostId: string,
  input: {
    name?: string;
    visibility?: PartyVisibility;
    maxPlayers?: number;
    allowSpectators?: boolean;
    autoStart?: boolean;
    voteNextGame?: boolean;
    voiceEnabled?: boolean;
    selectedGames?: PartyGameType[];
    roundDurationSec?: number;
    targetScore?: number;
    totalRounds?: number;
    roundsPerGame?: number;
  }
) {
  await ensurePartyCosmeticsSeeded();
  await getOrCreatePartyProfile(hostId);

  const [bundle, sanctions] = await Promise.all([
    getPartyRuntimeBundle(),
    assertUserCanAccessParty(hostId),
  ]);

  if (bundle.global.maintenanceMode) {
    throw new Error(bundle.global.maintenanceMessage);
  }

  const visibility: PartyVisibility = input.visibility === 'PUBLIC' ? 'PUBLIC' : 'PRIVATE';
  if (visibility === 'PUBLIC' && !bundle.global.publicRoomsEnabled) {
    throw new Error('Las salas públicas están desactivadas temporalmente.');
  }
  if (visibility === 'PRIVATE' && !bundle.global.privateRoomsEnabled) {
    throw new Error('Las salas privadas están desactivadas temporalmente.');
  }

  const allowedGameSet = new Set(
    bundle.games
      .filter((g) => g.isEnabled && (visibility === 'PUBLIC' ? g.publicEnabled : g.privateEnabled))
      .map((g) => g.gameType)
  );
  if (allowedGameSet.size === 0) {
    throw new Error('No hay minijuegos habilitados para este tipo de sala ahora mismo.');
  }

  const maxAllowedPlayers = Math.max(2, Math.min(8, bundle.global.maxPlayersPerRoom));
  const minPlayers = Math.min(maxAllowedPlayers, visibility === 'PUBLIC' ? 3 : 2);
  const maxPlayers = Math.max(minPlayers, Math.min(maxAllowedPlayers, Number(input.maxPlayers || maxAllowedPlayers)));
  const cleanNameRes = sanitizePartyText(input.name || 'Sala MyStudent Party', 48);
  const name = cleanNameRes.ok ? cleanNameRes.clean : 'Sala MyStudent Party';
  const requestedGames = Array.isArray(input.selectedGames)
    ? Array.from(new Set(input.selectedGames.filter(isValidPartyGameType)))
    : [];
  const validGames = requestedGames.filter((g) => allowedGameSet.has(g));
  if (requestedGames.length > 0 && validGames.length === 0) {
    throw new Error('Los minijuegos seleccionados están desactivados temporalmente por administración.');
  }
  const selectedGames: PartyGameType[] =
    validGames.length > 0 ? validGames : Array.from(allowedGameSet);

  const defaultDur = bundle.global.defaultRoundDurationSec || 75;
  const maxDur = Math.max(30, bundle.global.maxRoundDurationSec || 180);
  const roundDurationSec = Math.max(30, Math.min(maxDur, Number(input.roundDurationSec || defaultDur)));
  const maxRoundsLimit = Math.max(1, bundle.global.maxTotalRounds || 12);
  const roundsPerGame = Math.max(1, Math.min(6, Math.round(Number(input.roundsPerGame || 3))));
  const totalRounds = Math.max(
    1,
    Math.min(maxRoundsLimit, Number(input.totalRounds || Math.min(roundsPerGame * 2, maxRoundsLimit)))
  );
  const targetScore = Math.max(0, Math.min(5000, Number(input.targetScore || 0)));
  const hasVoiceSanction = sanctions.some((s) => s.sanctionType === 'VOICE_MUTE');
  const voiceEnabled = bundle.global.voiceEnabled
    ? input.voiceEnabled !== undefined
      ? Boolean(input.voiceEnabled)
      : true
    : false;

  let code = generateRoomCode();
  for (let i = 0; i < 6; i++) {
    const [dup] = await db
      .select({ id: partyRooms.id })
      .from(partyRooms)
      .where(eq(partyRooms.code, code))
      .limit(1);
    if (!dup) break;
    code = generateRoomCode();
  }

  const [room] = await db
    .insert(partyRooms)
    .values({
      code,
      name,
      visibility,
      status: 'LOBBY',
      hostId,
      maxPlayers,
      minPlayers,
      allowSpectators: input.allowSpectators !== false,
      autoStart: Boolean(input.autoStart),
      voteNextGame: input.voteNextGame !== false,
      voiceEnabled,
      selectedGames,
      currentGame: selectedGames[0],
      roundDurationSec,
      targetScore,
      totalRounds,
      currentRound: 0,
      phase: 'LOBBY',
      settingsJson: {
        roundsPerGame,
        currentGameRound: 0,
        gameBlockNumber: 0,
      },
    })
    .returning();

  await db.insert(partyRoomPlayers).values({
    roomId: room.id,
    userId: hostId,
    role: 'HOST',
    status: 'ACTIVE',
    isReady: true,
    isConnected: true,
    mutedByMod: hasVoiceSanction,
  });

  await emitSystemChat(
    room.id,
    `Sala creada (${room.visibility === 'PUBLIC' ? 'Pública' : 'Privada'}). Código: ${room.code}`
  );
  await broadcastPartyRoomRefresh(room.id, 'party:state', {
    forceHub: visibility === 'PUBLIC',
    stateVersion: Number(room.stateVersion || 1),
    visibility: room.visibility,
    status: room.status,
  });

  return getPartyRoomState(room.id, hostId, { skipClockAdvance: true });
}

export async function matchmakePublicParty(
  userId: string,
  preferredGame?: PartyGameType,
  autoCreateIfEmpty = true
) {
  await ensurePartyCosmeticsSeeded();
  await getOrCreatePartyProfile(userId);

  const bundle = await getPartyRuntimeBundle();
  await assertUserCanAccessParty(userId);

  if (bundle.global.maintenanceMode) {
    throw new Error(bundle.global.maintenanceMessage);
  }
  if (!bundle.global.matchmakingEnabled) {
    throw new Error('El emparejamiento rápido está desactivado temporalmente.');
  }
  if (!bundle.global.publicRoomsEnabled) {
    throw new Error('Las partidas públicas están desactivadas temporalmente.');
  }

  const cooldownMs = Math.max(0, bundle.global.matchmakingCooldownSec) * 1000;
  if (cooldownMs > 0) {
    const lastTs = matchmakeCooldownMap.get(userId) || 0;
    const waitMs = cooldownMs - (Date.now() - lastTs);
    if (waitMs > 0) {
      throw new Error(`Espera ${Math.ceil(waitMs / 1000)}s antes de volver a buscar partida.`);
    }
  }
  matchmakeCooldownMap.set(userId, Date.now());

  const enabledMatchmakingGames = new Set(
    bundle.games
      .filter((g) => g.isEnabled && g.matchmakingEnabled && g.publicEnabled)
      .map((g) => g.gameType)
  );
  if (preferredGame && !enabledMatchmakingGames.has(preferredGame)) {
    throw new Error('El emparejamiento para este minijuego está desactivado temporalmente.');
  }
  if (enabledMatchmakingGames.size === 0) {
    throw new Error('No hay minijuegos con emparejamiento habilitado ahora mismo.');
  }

  try {
    const candidates = await db
      .select()
      .from(partyRooms)
      .where(and(eq(partyRooms.visibility, 'PUBLIC'), eq(partyRooms.status, 'LOBBY')))
      .orderBy(desc(partyRooms.updatedAt))
      .limit(20);

    for (const room of candidates) {
      const members = await db
        .select()
        .from(partyRoomPlayers)
        .where(eq(partyRoomPlayers.roomId, room.id));
      const kicked = members.some((m) => m.userId === userId && m.status === 'KICKED');
      if (kicked) continue;
      const activePlayers = members.filter(
        (m) => (m.status === 'ACTIVE' || m.status === 'DISCONNECTED') && m.role !== 'SPECTATOR'
      );
      if (activePlayers.length >= room.maxPlayers) continue;
      const roomGames = Array.isArray(room.selectedGames) ? room.selectedGames : [];
      if (!roomGames.some((g) => enabledMatchmakingGames.has(g as PartyGameType))) continue;
      if (preferredGame && !roomGames.includes(preferredGame)) {
        continue;
      }
      try {
        const state = await joinPartyRoom(userId, { roomId: room.id, requirePlayerSeat: true });
        return { matchedExisting: true, state };
      } catch (joinErr) {
        if (joinErr instanceof Error && joinErr.message.startsWith('SEAT_UNAVAILABLE:')) {
          continue;
        }
        throw joinErr;
      }
    }

    if (!autoCreateIfEmpty) {
      throw new Error('No hay salas públicas disponibles ahora mismo.');
    }

    const chosenLabel =
      preferredGame && PARTY_GAMES_CATALOG.find((g) => g.id === preferredGame)?.shortTitle;
    const fallbackGames = Array.from(enabledMatchmakingGames);
    const state = await createPartyRoom(userId, {
      name: chosenLabel ? `Partida Pública · ${chosenLabel}` : 'Partida Pública Party',
      visibility: 'PUBLIC',
      maxPlayers: bundle.global.maxPlayersPerRoom,
      allowSpectators: true,
      autoStart: true,
      voteNextGame: true,
      voiceEnabled: bundle.global.voiceEnabled,
      selectedGames: preferredGame
        ? [preferredGame, ...fallbackGames.filter((id) => id !== preferredGame)]
        : fallbackGames,
      roundDurationSec: bundle.global.defaultRoundDurationSec,
      roundsPerGame: 3,
      totalRounds: Math.min(6, bundle.global.maxTotalRounds),
    });

    return { matchedExisting: false, state };
  } catch (err) {
    if (
      err instanceof Error &&
      !err.message.includes('No hay salas públicas') &&
      !err.message.includes('suspendido')
    ) {
      void recordPartySystemEvent({
        category: 'MATCHMAKING_ERROR',
        severity: 'WARN',
        gameType: preferredGame || null,
        actorId: userId,
        message: `Error en matchmaking: ${err.message}`,
      });
    }
    throw err;
  }
}

export async function joinPartyRoom(
  userId: string,
  params: { roomId?: string; code?: string; asSpectator?: boolean; requirePlayerSeat?: boolean }
) {
  await ensurePartyCosmeticsSeeded();
  await getOrCreatePartyProfile(userId);

  const [bundle, sanctions] = await Promise.all([
    getPartyRuntimeBundle(),
    assertUserCanAccessParty(userId),
  ]);
  if (bundle.global.maintenanceMode) {
    throw new Error(bundle.global.maintenanceMessage);
  }
  const hasVoiceSanction = sanctions.some((s) => s.sanctionType === 'VOICE_MUTE');

  let targetRoomId = params.roomId;
  if (!targetRoomId && params.code) {
    const cleanCode = String(params.code).trim().toUpperCase();
    const [row] = await db
      .select({ id: partyRooms.id })
      .from(partyRooms)
      .where(eq(partyRooms.code, cleanCode))
      .limit(1);
    targetRoomId = row?.id;
  }

  if (!targetRoomId) {
    throw new Error('Sala de MyStudent Party no encontrada o ya cerrada.');
  }

  return withRoomLock(targetRoomId, async () => {
    const [uProf] = await db
      .select({ displayName: profiles.displayName })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1);
    const displayName = uProf?.displayName || 'Estudiante';

    const outcome = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM party_rooms WHERE id = ${targetRoomId}::uuid FOR UPDATE`);

      const [lockedRoom] = await tx
        .select()
        .from(partyRooms)
        .where(eq(partyRooms.id, targetRoomId))
        .limit(1);
      if (!lockedRoom || lockedRoom.status === 'CLOSED') {
        throw new Error('Sala de MyStudent Party no encontrada o ya cerrada.');
      }

      const members = await tx
        .select()
        .from(partyRoomPlayers)
        .where(eq(partyRoomPlayers.roomId, lockedRoom.id));

      const existing = members.find((m) => m.userId === userId);
      if (existing?.status === 'KICKED') {
        throw new Error('Has sido expulsado de esta sala y no puedes volver a entrar.');
      }

      if (existing && (existing.status === 'ACTIVE' || existing.status === 'DISCONNECTED')) {
        if (params.requirePlayerSeat && existing.role === 'SPECTATOR') {
          throw new Error('SEAT_UNAVAILABLE: Solo queda plaza de espectador en esta sala.');
        }
        const changedStatus = existing.status !== 'ACTIVE' || !existing.isConnected;
        await tx
          .update(partyRoomPlayers)
          .set({
            status: 'ACTIVE',
            isConnected: true,
            lastSeenAt: new Date(),
            ...(hasVoiceSanction ? { mutedByMod: true } : {}),
          })
          .where(eq(partyRoomPlayers.id, existing.id));
        if (changedStatus) {
          await tx
            .update(partyRooms)
            .set({ updatedAt: new Date() })
            .where(eq(partyRooms.id, lockedRoom.id));
        }
        return {
          reconnected: true,
          changedStatus,
          assignedRole: existing.role as PartyPlayerRole,
          visibility: lockedRoom.visibility,
        };
      }

      const activePlayers = members.filter(
        (m) => (m.status === 'ACTIVE' || m.status === 'DISCONNECTED') && m.role !== 'SPECTATOR'
      );
      const wantsSpectator = Boolean(params.asSpectator) || lockedRoom.status !== 'LOBBY';

      if (params.requirePlayerSeat && (wantsSpectator || activePlayers.length >= lockedRoom.maxPlayers)) {
        throw new Error('SEAT_UNAVAILABLE: La sala acaba de llenarse o ya inició la partida.');
      }

      if (wantsSpectator && !lockedRoom.allowSpectators) {
        throw new Error(
          lockedRoom.status !== 'LOBBY'
            ? 'La partida ya está en curso y esta sala no admite espectadores.'
            : 'Esta sala no permite espectadores.'
        );
      }

      if (!wantsSpectator && activePlayers.length >= lockedRoom.maxPlayers && !lockedRoom.allowSpectators) {
        throw new Error(`La sala está llena (máximo ${lockedRoom.maxPlayers} jugadores).`);
      }

      const assignedRole: PartyPlayerRole =
        wantsSpectator || activePlayers.length >= lockedRoom.maxPlayers
          ? 'SPECTATOR'
          : lockedRoom.hostId === userId
          ? 'HOST'
          : 'PLAYER';

      if (existing) {
        await tx
          .update(partyRoomPlayers)
          .set({
            role: assignedRole,
            status: 'ACTIVE',
            isReady: assignedRole === 'HOST',
            isConnected: true,
            mutedByMod: existing.mutedByMod || hasVoiceSanction,
            lastSeenAt: new Date(),
          })
          .where(eq(partyRoomPlayers.id, existing.id));
      } else {
        await tx.insert(partyRoomPlayers).values({
          roomId: lockedRoom.id,
          userId,
          role: assignedRole,
          status: 'ACTIVE',
          isReady: assignedRole === 'HOST',
          isConnected: true,
          mutedByMod: hasVoiceSanction,
        });
      }

      await tx
        .update(partyRooms)
        .set({ updatedAt: new Date() })
        .where(eq(partyRooms.id, lockedRoom.id));

      return {
        reconnected: false,
        changedStatus: true,
        assignedRole,
        visibility: lockedRoom.visibility,
      };
    });

    if (!outcome.reconnected) {
      await emitSystemChat(
        targetRoomId,
        outcome.assignedRole === 'SPECTATOR'
          ? `${displayName} se unió como espectador.`
          : `${displayName} se unió a la sala.`
      );
    }

    if (outcome.changedStatus) {
      await broadcastPartyRoomRefresh(targetRoomId, 'party:state', {
        forceHub: outcome.visibility === 'PUBLIC',
      });
    }

    return getPartyRoomState(targetRoomId, userId, { skipClockAdvance: true });
  });
}

export async function leavePartyRoom(userId: string, roomId: string) {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
    if (!room) return { ok: true };

    const members = await db
      .select()
      .from(partyRoomPlayers)
      .where(eq(partyRoomPlayers.roomId, roomId));
    const me = members.find((m) => m.userId === userId);
    if (!me || me.status === 'LEFT' || me.status === 'KICKED') return { ok: true };

    const [uProf] = await db
      .select({ displayName: profiles.displayName })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1);

    await db
      .update(partyRoomPlayers)
      .set({ status: 'LEFT', isConnected: false, isReady: false, lastSeenAt: new Date() })
      .where(eq(partyRoomPlayers.id, me.id));

    forceRemoveUserFromRoomRealtime(`party:${roomId}`, userId, 'Has salido de la sala Party.');

    const remaining = members.filter(
      (m) => m.userId !== userId && (m.status === 'ACTIVE' || m.status === 'DISCONNECTED')
    );

    if (remaining.length === 0) {
      await db
        .update(partyRooms)
        .set({ status: 'CLOSED', phase: 'CLOSED', phaseEndsAt: null, updatedAt: new Date() })
        .where(eq(partyRooms.id, roomId));
      await broadcastPartyRoomRefresh(roomId, 'party:room_closed', {
        forceHub: room.visibility === 'PUBLIC',
        status: 'CLOSED',
      });
      return { ok: true, closed: true };
    }

    let touchedRoom = false;
    if (room.hostId === userId) {
      const sortedRemaining = [...remaining].sort((a, b) => {
        if (a.role !== 'SPECTATOR' && b.role === 'SPECTATOR') return -1;
        if (a.role === 'SPECTATOR' && b.role !== 'SPECTATOR') return 1;
        return new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime();
      });
      const nextHost = sortedRemaining[0];
      await db
        .update(partyRoomPlayers)
        .set({ role: 'HOST', isReady: true })
        .where(eq(partyRoomPlayers.id, nextHost.id));
      await db
        .update(partyRooms)
        .set({ hostId: nextHost.userId, updatedAt: new Date() })
        .where(eq(partyRooms.id, roomId));
      touchedRoom = true;
      const [nhProf] = await db
        .select({ displayName: profiles.displayName })
        .from(profiles)
        .where(eq(profiles.id, nextHost.userId))
        .limit(1);
      await emitSystemChat(
        roomId,
        `${uProf?.displayName || 'Anfitrión'} salió. ${nhProf?.displayName || 'Otro jugador'} es el nuevo anfitrión.`
      );
    } else {
      await emitSystemChat(roomId, `${uProf?.displayName || 'Un jugador'} abandonó la sala.`);
    }

    // Mid-match protection so remaining players never get stuck
    const remainingPlayers = remaining.filter((m) => m.role !== 'SPECTATOR');
    if ((room.status === 'IN_GAME' || room.status === 'ROUND_RESULTS') && remainingPlayers.length < 2) {
      await finalizePartyMatchInternal(roomId, 'Partida finalizada porque no quedan suficientes jugadores activos.');
      return { ok: true };
    }

    if (room.status === 'IN_GAME' && me.role !== 'SPECTATOR') {
      const [latestRoom] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
      const [activeRound] = await db
        .select()
        .from(partyRounds)
        .where(and(eq(partyRounds.roomId, roomId), eq(partyRounds.status, 'ACTIVE')))
        .orderBy(desc(partyRounds.roundNumber))
        .limit(1);
      if (latestRoom && activeRound) {
        const pub = { ...(activeRound.publicStateJson || {}) } as Record<string, unknown>;
        if (activeRound.gameType === 'DRAW_GUESS') {
          const drawerId = String(pub.drawerId || '');
          const guessed = (pub.guessedUserIds as string[]) || [];
          const remainingGuessers = remainingPlayers.filter((p) => p.userId !== drawerId).length;
          if (drawerId === userId || guessed.length >= remainingGuessers) {
            await resolveDrawGuessRound(latestRoom, activeRound);
            return { ok: true };
          }
        } else if (activeRound.gameType === 'IMPOSTOR') {
          if (latestRoom.phase === 'CLUES') {
            const turnOrder = (pub.turnOrder as string[]) || [];
            const curIdx = Number(pub.currentTurnIndex || 0);
            if (turnOrder[curIdx] === userId) {
              const clues = [
                ...((pub.clues as Array<{ userId: string; displayName: string; clue: string; lap: number }>) || []),
                {
                  userId,
                  displayName: uProf?.displayName || 'Jugador',
                  clue: '(salió de la sala)',
                  lap: Number(pub.lap || 1),
                },
              ];
              await advanceImpostorTurnOrDebate(latestRoom, activeRound, { ...pub, clues });
              return { ok: true };
            }
          } else if (latestRoom.phase === 'DEBATE') {
            const votes = await db
              .select()
              .from(partyRoundSubmissions)
              .where(and(eq(partyRoundSubmissions.roundId, activeRound.id), eq(partyRoundSubmissions.submissionType, 'VOTE')));
            const remainingVoters = votes.filter((v) => remainingPlayers.some((p) => p.userId === v.userId));
            if (remainingVoters.length >= remainingPlayers.length) {
              await resolveImpostorVoting(latestRoom, activeRound);
              return { ok: true };
            }
          }
        } else if (activeRound.gameType === 'TRUTH_OR_LIE') {
          const presenterId = String(pub.presenterId || '');
          if (latestRoom.phase === 'PRESENTER_SETUP' && presenterId === userId) {
            const [secRow] = await db
              .select()
              .from(partyRoundSecrets)
              .where(eq(partyRoundSecrets.roundId, activeRound.id))
              .limit(1);
            const sec = (secRow?.secretPayloadJson || {}) as {
              fallbackPrompt?: { id: string; mode: string; statement: string; isTrue: boolean; explanation: string };
            };
            const fb = sec.fallbackPrompt || TRUTH_OR_LIE_PROMPTS[0];
            const votingEnds = new Date(Date.now() + 30000);
            await db
              .update(partyRounds)
              .set({
                publicStateJson: {
                  ...pub,
                  selectedMode: fb.mode,
                  statementText: fb.statement,
                  promptId: fb.id,
                },
                endsAt: votingEnds,
              })
              .where(eq(partyRounds.id, activeRound.id));
            await db
              .update(partyRoundSecrets)
              .set({
                secretPayloadJson: { ...sec, isTrue: fb.isTrue, explanation: fb.explanation },
              })
              .where(eq(partyRoundSecrets.roundId, activeRound.id));
            await db
              .update(partyRooms)
              .set({ phase: 'VOTING', phaseEndsAt: votingEnds, updatedAt: new Date() })
              .where(eq(partyRooms.id, roomId));
            await broadcastPartyRoomRefresh(roomId);
            return { ok: true };
          } else if (latestRoom.phase === 'VOTING') {
            const votes = await db
              .select()
              .from(partyRoundSubmissions)
              .where(and(eq(partyRoundSubmissions.roundId, activeRound.id), eq(partyRoundSubmissions.submissionType, 'VOTE')));
            const needed = remainingPlayers.filter((p) => p.userId !== presenterId).length;
            if (votes.length >= needed) {
              await resolveTruthOrLieRound(latestRoom, activeRound);
              return { ok: true };
            }
          }
        } else if (activeRound.gameType === 'MOST_LIKELY') {
          const votes = await db
            .select()
            .from(partyRoundSubmissions)
            .where(and(eq(partyRoundSubmissions.roundId, activeRound.id), eq(partyRoundSubmissions.submissionType, 'VOTE')));
          const remainingVotes = votes.filter((v) => remainingPlayers.some((p) => p.userId === v.userId));
          if (remainingVotes.length >= remainingPlayers.length) {
            await resolveMostLikelyRound(latestRoom, activeRound);
            return { ok: true };
          }
        } else if (activeRound.gameType === 'GUESS_PLAYER' || activeRound.gameType === 'GUESS_COUNTRY') {
          const answered = (pub.answeredUserIds as string[]) || [];
          if (remainingPlayers.every((p) => answered.includes(p.userId))) {
            await resolveProgressiveClueRound(latestRoom, activeRound);
            return { ok: true };
          }
        }
      }
    }

    if (!touchedRoom) {
      await touchPartyRoomVersion(roomId);
    }
    await broadcastPartyRoomRefresh(roomId, 'party:state', { forceHub: room.visibility === 'PUBLIC' });
    return { ok: true };
  });
}

export async function kickPartyPlayer(actorId: string, roomId: string, targetUserId: string) {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
    if (!room) throw new Error('Sala no encontrada.');
    if (room.hostId !== actorId) throw new Error('Solo el anfitrión puede expulsar jugadores.');
    if (targetUserId === actorId) throw new Error('No puedes expulsarte a ti mismo.');

    const [target] = await db
      .select()
      .from(partyRoomPlayers)
      .where(and(eq(partyRoomPlayers.roomId, roomId), eq(partyRoomPlayers.userId, targetUserId)))
      .limit(1);
    if (!target) throw new Error('Jugador no encontrado en la sala.');

    await db
      .update(partyRoomPlayers)
      .set({ status: 'KICKED', isConnected: false, isReady: false })
      .where(eq(partyRoomPlayers.id, target.id));

    forceRemoveUserFromRoomRealtime(
      `party:${roomId}`,
      targetUserId,
      'Has sido expulsado de la sala por el anfitrión.'
    );
    await emitSystemChat(roomId, 'Un participante fue retirado de la sala por el anfitrión.');
    await touchPartyRoomVersion(roomId);
    await broadcastPartyRoomRefresh(roomId, 'party:state', { forceHub: room.visibility === 'PUBLIC' });
    return { ok: true };
  });
}

export async function togglePartyPlayerVoiceMute(
  actorId: string,
  roomId: string,
  targetUserId: string,
  muted: boolean
) {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
    if (!room) throw new Error('Sala no encontrada.');
    if (room.hostId !== actorId) throw new Error('Solo el anfitrión puede silenciar micrófonos.');

    await db
      .update(partyRoomPlayers)
      .set({ mutedByMod: muted })
      .where(and(eq(partyRoomPlayers.roomId, roomId), eq(partyRoomPlayers.userId, targetUserId)));

    forceMuteUserVoiceRealtime(`party:${roomId}`, targetUserId, muted);
    await touchPartyRoomVersion(roomId);
    await broadcastPartyRoomRefresh(roomId);
    return { ok: true };
  });
}

export async function updatePartyRoomSettings(
  actorId: string,
  roomId: string,
  patch: {
    name?: string;
    visibility?: PartyVisibility;
    maxPlayers?: number;
    allowSpectators?: boolean;
    autoStart?: boolean;
    voteNextGame?: boolean;
    voiceEnabled?: boolean;
    selectedGames?: PartyGameType[];
    roundDurationSec?: number;
    targetScore?: number;
    totalRounds?: number;
    roundsPerGame?: number;
  }
) {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
    if (!room) throw new Error('Sala no encontrada.');
    if (room.hostId !== actorId) throw new Error('Solo el anfitrión puede editar la sala.');

    const bundle = await getPartyRuntimeBundle();
    const enabledGameSet = new Set(bundle.games.filter((g) => g.isEnabled).map((g) => g.gameType));
    const maxAllowedPlayers = Math.max(2, Math.min(8, bundle.global.maxPlayersPerRoom));
    const maxDur = Math.max(30, bundle.global.maxRoundDurationSec || 180);
    const maxRoundsLimit = Math.max(1, bundle.global.maxTotalRounds || 12);

    const updates: Partial<typeof partyRooms.$inferInsert> = { updatedAt: new Date() };
    if (typeof patch.name === 'string') {
      const clean = sanitizePartyText(patch.name, 48);
      if (clean.ok) updates.name = clean.clean;
    }
    if (patch.visibility === 'PUBLIC' || patch.visibility === 'PRIVATE') {
      if (patch.visibility === 'PUBLIC' && !bundle.global.publicRoomsEnabled) {
        throw new Error('Las salas públicas están desactivadas temporalmente.');
      }
      if (patch.visibility === 'PRIVATE' && !bundle.global.privateRoomsEnabled) {
        throw new Error('Las salas privadas están desactivadas temporalmente.');
      }
      updates.visibility = patch.visibility;
      updates.minPlayers = patch.visibility === 'PUBLIC' ? Math.min(3, maxAllowedPlayers) : 2;
    }
    if (typeof patch.maxPlayers === 'number') {
      const effectiveMin = updates.minPlayers ?? room.minPlayers;
      updates.maxPlayers = Math.max(effectiveMin, Math.min(maxAllowedPlayers, Math.round(patch.maxPlayers)));
    }
    if (typeof patch.allowSpectators === 'boolean') updates.allowSpectators = patch.allowSpectators;
    if (typeof patch.autoStart === 'boolean') updates.autoStart = patch.autoStart;
    if (typeof patch.voteNextGame === 'boolean') updates.voteNextGame = patch.voteNextGame;
    if (typeof patch.voiceEnabled === 'boolean') {
      updates.voiceEnabled = bundle.global.voiceEnabled ? patch.voiceEnabled : false;
    }
    if (Array.isArray(patch.selectedGames)) {
      const valid = Array.from(new Set(patch.selectedGames.filter(isValidPartyGameType))).filter((g) =>
        enabledGameSet.has(g)
      );
      if (valid.length === 0) {
        throw new Error('Debes mantener al menos un minijuego habilitado.');
      }
      updates.selectedGames = valid;
    }
    if (typeof patch.roundDurationSec === 'number') {
      updates.roundDurationSec = Math.max(30, Math.min(maxDur, Math.round(patch.roundDurationSec)));
    }
    if (typeof patch.targetScore === 'number') {
      updates.targetScore = Math.max(0, Math.min(5000, Math.round(patch.targetScore)));
    }
    if (typeof patch.totalRounds === 'number') {
      updates.totalRounds = Math.max(1, Math.min(maxRoundsLimit, Math.round(patch.totalRounds)));
    }
    if (typeof patch.roundsPerGame === 'number') {
      const curSettings = (room.settingsJson || {}) as Record<string, unknown>;
      updates.settingsJson = {
        ...curSettings,
        roundsPerGame: Math.max(1, Math.min(6, Math.round(patch.roundsPerGame))),
      };
    }

    await db.update(partyRooms).set(updates).where(eq(partyRooms.id, roomId));
    await broadcastPartyRoomRefresh(roomId, 'party:state', { forceHub: true });
    return getPartyRoomState(roomId, actorId, { skipClockAdvance: true });
  });
}

export async function togglePlayerReady(userId: string, roomId: string, ready?: boolean) {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
    if (!room || room.status !== 'LOBBY') throw new Error('Solo puedes marcar listo en el lobby.');

    const [player] = await db
      .select()
      .from(partyRoomPlayers)
      .where(and(eq(partyRoomPlayers.roomId, roomId), eq(partyRoomPlayers.userId, userId)))
      .limit(1);
    if (!player || player.status !== 'ACTIVE' || player.role === 'SPECTATOR') {
      throw new Error('Solo los jugadores activos pueden marcar listo.');
    }

    const nextReady = typeof ready === 'boolean' ? ready : !player.isReady;
    await db
      .update(partyRoomPlayers)
      .set({ isReady: nextReady, lastSeenAt: new Date() })
      .where(eq(partyRoomPlayers.id, player.id));

    if (room.autoStart && nextReady) {
      const allPlayers = await db
        .select()
        .from(partyRoomPlayers)
        .where(
          and(
            eq(partyRoomPlayers.roomId, roomId),
            eq(partyRoomPlayers.status, 'ACTIVE'),
            ne(partyRoomPlayers.role, 'SPECTATOR')
          )
        );
      const allReady = allPlayers.length >= room.minPlayers && allPlayers.every((p) => p.isReady);
      if (allReady) {
        await startPartyMatchInternal(room.hostId, roomId);
        return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
      }
    }

    await touchPartyRoomVersion(roomId);
    await broadcastPartyRoomRefresh(roomId);
    return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
  });
}

// =========================================================================
// AUTHORITATIVE ROUND ENGINE (ALL 6 MINIGAMES)
// =========================================================================

async function createNextRound(roomId: string, forcedGame?: PartyGameType) {
  const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
  if (!room) throw new Error('Sala no encontrada.');

  const activePlayers = await db
    .select({
      player: partyRoomPlayers,
      displayName: profiles.displayName,
    })
    .from(partyRoomPlayers)
    .innerJoin(profiles, eq(partyRoomPlayers.userId, profiles.id))
    .where(
      and(
        eq(partyRoomPlayers.roomId, roomId),
        eq(partyRoomPlayers.status, 'ACTIVE'),
        ne(partyRoomPlayers.role, 'SPECTATOR')
      )
    );

  if (activePlayers.length < room.minPlayers) {
    throw new Error(
      `Se necesitan al menos ${room.minPlayers} jugadores activos para iniciar (${activePlayers.length} actuales).`
    );
  }

  const bundle = await getPartyRuntimeBundle();
  const enabledSet = new Set(bundle.games.filter((g) => g.isEnabled).map((g) => g.gameType));
  const nextRoundNum = room.currentRound + 1;
  const allowedGames = (room.selectedGames || [])
    .filter(isValidPartyGameType)
    .filter((g) => enabledSet.has(g));
  const fallbackPool = bundle.games.filter((g) => g.isEnabled).map((g) => g.gameType);
  const gamePool: PartyGameType[] =
    allowedGames.length > 0 ? allowedGames : fallbackPool.length > 0 ? fallbackPool : ['IMPOSTOR'];
  if (enabledSet.size === 0) {
    throw new Error('Todos los minijuegos están desactivados temporalmente por administración.');
  }
  const currentValidGame =
    isValidPartyGameType(room.currentGame) && enabledSet.has(room.currentGame)
      ? room.currentGame
      : null;
  const blockNext = computeNextRoundBlockState({
    currentRound: room.currentRound,
    currentGame: currentValidGame,
    gamePool,
    forcedGame:
      forcedGame && isValidPartyGameType(forcedGame) && enabledSet.has(forcedGame)
        ? forcedGame
        : undefined,
    settingsJson: room.settingsJson,
  });
  const gameType: PartyGameType = blockNext.gameType;

  const prevRounds = await db
    .select({ summaryJson: partyRounds.summaryJson, gameType: partyRounds.gameType })
    .from(partyRounds)
    .where(eq(partyRounds.roomId, roomId));
  const usedIds = new Set<string>(
    prevRounds
      .map((r) => (r.summaryJson as { datasetId?: string } | null)?.datasetId)
      .filter((x): x is string => Boolean(x))
  );

  const now = new Date();
  let publicState: Record<string, unknown> = {};
  let secretState: Record<string, unknown> = {};
  let phase = 'ACTIVE';
  let phaseEndsAt = new Date(now.getTime() + room.roundDurationSec * 1000);
  const roundEndsAt = new Date(now.getTime() + Math.max(room.roundDurationSec, 90) * 1000);

  if (gameType === 'IMPOSTOR') {
    const pool = IMPOSTOR_WORDS.filter((w) => !usedIds.has(w.id));
    const entry = (pool.length > 0 ? pool : IMPOSTOR_WORDS)[
      Math.floor(Math.random() * (pool.length > 0 ? pool.length : IMPOSTOR_WORDS.length))
    ];
    const impostorCount = activePlayers.length >= 6 ? 2 : 1;
    const shuffledIds = shuffleArray(activePlayers.map((p) => p.player.userId));
    const impostorIds = shuffledIds.slice(0, impostorCount);
    const turnOrder = shuffleArray(activePlayers.map((p) => p.player.userId));
    const maxLaps = activePlayers.length >= 6 ? 1 : 2;
    phase = 'CLUES';
    phaseEndsAt = new Date(now.getTime() + 25 * 1000);
    publicState = {
      datasetId: entry.id,
      category: entry.category,
      impostorCount,
      turnOrder,
      currentTurnIndex: 0,
      lap: 1,
      maxLaps,
      clues: [],
      earlyVoteUserIds: [],
    };
    secretState = {
      datasetId: entry.id,
      secretWord: entry.word,
      impostorHint: entry.hint,
      impostorIds,
    };
  } else if (gameType === 'DRAW_GUESS') {
    const pool = DRAW_GUESS_WORDS.filter((w) => !usedIds.has(w.id));
    const entry = (pool.length > 0 ? pool : DRAW_GUESS_WORDS)[
      Math.floor(Math.random() * (pool.length > 0 ? pool.length : DRAW_GUESS_WORDS.length))
    ];
    const drawer = activePlayers[(nextRoundNum - 1) % activePlayers.length];
    phase = 'DRAWING';
    phaseEndsAt = new Date(now.getTime() + room.roundDurationSec * 1000);
    publicState = {
      datasetId: entry.id,
      drawerId: drawer.player.userId,
      drawerName: drawer.displayName || 'Artista',
      category: `${entry.category} · ${entry.difficulty}`,
      wordLength: entry.word.replace(/\s+/g, '').length,
      wordPattern: maskDrawWord(entry.word),
      guessedUserIds: [],
      guessOrder: [],
      strokes: [],
    };
    secretState = {
      datasetId: entry.id,
      drawerId: drawer.player.userId,
      secretWord: entry.word,
      aliases: [entry.word, ...entry.aliases],
    };
  } else if (gameType === 'GUESS_PLAYER') {
    const pool = FOOTBALLERS_DATASET.filter((f) => !usedIds.has(f.id));
    const entry = (pool.length > 0 ? pool : FOOTBALLERS_DATASET)[
      Math.floor(Math.random() * (pool.length > 0 ? pool.length : FOOTBALLERS_DATASET.length))
    ];
    const allClues = [
      { label: 'Nacionalidad y Posición', value: `${entry.nationality} · ${entry.position}` },
      { label: 'Liga / Época', value: entry.leagueOrEra },
      { label: 'Clubes', value: entry.clubs },
      { label: 'Selección', value: entry.nationalTeam },
      { label: 'Trayectoria y Estilo', value: `${entry.trajectoryHint} ${entry.playstyle}` },
    ];
    const stepMs = Math.max(8, Math.floor(room.roundDurationSec / 5)) * 1000;
    phase = 'CLUE_PROGRESS';
    phaseEndsAt = new Date(now.getTime() + stepMs);
    publicState = {
      datasetId: entry.id,
      mode: 'GUESS_PLAYER',
      clueStep: 1,
      maxClues: allClues.length,
      stepDurationMs: stepMs,
      revealedClues: [allClues[0]],
      options: shuffleArray([entry.name, ...entry.decoyOptions]),
      answeredUserIds: [],
      correctUserIds: [],
      attemptCounts: {},
    };
    secretState = {
      datasetId: entry.id,
      answer: entry.name,
      aliases: [entry.name, ...entry.aliases],
      allClues,
      subtitle: `${entry.nationality} · ${entry.position}`,
      facts: [entry.clubs, entry.nationalTeam, entry.trajectoryHint, entry.playstyle],
    };
  } else if (gameType === 'GUESS_COUNTRY') {
    const pool = COUNTRIES_DATASET.filter((c) => !usedIds.has(c.id));
    const entry = (pool.length > 0 ? pool : COUNTRIES_DATASET)[
      Math.floor(Math.random() * (pool.length > 0 ? pool.length : COUNTRIES_DATASET.length))
    ];
    const allClues = [
      { label: 'Bandera y Continente', value: entry.continent },
      { label: 'Idioma principal', value: entry.language },
      { label: 'Capital', value: entry.capital },
      { label: 'Geografía', value: entry.geographyClue },
      { label: 'Lugares emblemáticos', value: entry.landmarkClue },
    ];
    const stepMs = Math.max(8, Math.floor(room.roundDurationSec / 5)) * 1000;
    phase = 'CLUE_PROGRESS';
    phaseEndsAt = new Date(now.getTime() + stepMs);
    publicState = {
      datasetId: entry.id,
      mode: 'GUESS_COUNTRY',
      clueStep: 1,
      maxClues: allClues.length,
      stepDurationMs: stepMs,
      flagIso2: entry.iso2,
      countryColors: entry.colors,
      revealedClues: [allClues[0]],
      options: shuffleArray([entry.nameEs, ...entry.decoyOptions]),
      answeredUserIds: [],
      correctUserIds: [],
      attemptCounts: {},
    };
    secretState = {
      datasetId: entry.id,
      answer: entry.nameEs,
      aliases: [entry.nameEs, ...entry.aliases],
      allClues,
      subtitle: `${entry.continent} · Capital: ${entry.capital}`,
      facts: [`Idioma: ${entry.language}`, entry.geographyClue, entry.landmarkClue],
    };
  } else if (gameType === 'MOST_LIKELY') {
    const pool = MOST_LIKELY_PROMPTS.filter((p) => !usedIds.has(p.id));
    const entry = (pool.length > 0 ? pool : MOST_LIKELY_PROMPTS)[
      Math.floor(Math.random() * (pool.length > 0 ? pool.length : MOST_LIKELY_PROMPTS.length))
    ];
    phase = 'VOTING';
    phaseEndsAt = new Date(now.getTime() + Math.min(45, room.roundDurationSec) * 1000);
    publicState = {
      datasetId: entry.id,
      promptId: entry.id,
      category: entry.category,
      promptText: entry.text,
      skipVoteUserIds: [],
    };
    secretState = {
      datasetId: entry.id,
    };
  } else {
    // TRUTH_OR_LIE
    const presenter = activePlayers[(nextRoundNum - 1) % activePlayers.length];
    const pool = TRUTH_OR_LIE_PROMPTS.filter((p) => !usedIds.has(p.id));
    const fallbackPrompt = (pool.length > 0 ? pool : TRUTH_OR_LIE_PROMPTS)[
      Math.floor(Math.random() * (pool.length > 0 ? pool.length : TRUTH_OR_LIE_PROMPTS.length))
    ];
    phase = 'PRESENTER_SETUP';
    phaseEndsAt = new Date(now.getTime() + 28 * 1000);
    publicState = {
      datasetId: fallbackPrompt.id,
      presenterId: presenter.player.userId,
      presenterName: presenter.displayName || 'Presentador',
      selectedMode: fallbackPrompt.mode,
      statementText: null,
      promptId: null,
      skipRequestedUserIds: [],
    };
    secretState = {
      datasetId: fallbackPrompt.id,
      presenterId: presenter.player.userId,
      fallbackPrompt,
      isTrue: fallbackPrompt.isTrue,
      explanation: fallbackPrompt.explanation,
    };
  }

  const [round] = await db
    .insert(partyRounds)
    .values({
      roomId,
      roundNumber: nextRoundNum,
      gameType,
      status: 'ACTIVE',
      publicStateJson: publicState,
      startedAt: now,
      endsAt: phaseEndsAt,
    })
    .returning();

  await db.insert(partyRoundSecrets).values({
    roundId: round.id,
    roomId,
    secretPayloadJson: secretState,
  });

  const prevSettings = (room.settingsJson || {}) as Record<string, unknown>;
  await db
    .update(partyRooms)
    .set({
      status: 'IN_GAME',
      currentGame: gameType,
      currentRound: nextRoundNum,
      phase,
      phaseEndsAt,
      settingsJson: {
        ...prevSettings,
        roundsPerGame: blockNext.roundsPerGame,
        currentGameRound: blockNext.currentGameRound,
        gameBlockNumber: blockNext.gameBlockNumber,
      },
      updatedAt: now,
    })
    .where(eq(partyRooms.id, roomId));

  const gameMeta = PARTY_GAMES_CATALOG.find((g) => g.id === gameType);
  await emitSystemChat(
    roomId,
    `Ronda ${nextRoundNum} (${blockNext.currentGameRound}/${blockNext.roundsPerGame}): ${gameMeta?.title || gameType}`
  );
  await broadcastPartyRoomRefresh(roomId);
  return round;
}

async function startPartyMatchInternal(actorId: string, roomId: string) {
  const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
  if (!room) throw new Error('Sala no encontrada.');
  if (room.hostId !== actorId) throw new Error('Solo el anfitrión puede iniciar la partida.');
  if (room.status !== 'LOBBY') throw new Error('La partida ya ha comenzado.');

  const bundle = await getPartyRuntimeBundle();
  if (bundle.global.maintenanceMode) {
    throw new Error(bundle.global.maintenanceMessage);
  }

  await db
    .update(partyRoomPlayers)
    .set({ score: 0, roundWins: 0, mvpScore: 0, statsJson: {} })
    .where(eq(partyRoomPlayers.roomId, roomId));

  const blockMeta = getRoomBlockSettings(room.settingsJson);
  await db
    .update(partyRooms)
    .set({
      currentRound: 0,
      matchSummaryJson: null,
      rewardsGranted: false,
      settingsJson: {
        ...((room.settingsJson || {}) as Record<string, unknown>),
        roundsPerGame: blockMeta.roundsPerGame,
        currentGameRound: 0,
        gameBlockNumber: 0,
      },
      updatedAt: new Date(),
    })
    .where(eq(partyRooms.id, roomId));

  const firstRound = await createNextRound(roomId);
  void recordPartySystemEvent({
    category: 'MATCH_EVENT',
    severity: 'INFO',
    gameType: firstRound.gameType,
    roomId,
    actorId,
    message: `Partida iniciada en sala "${room.name}" (${room.code})`,
  });
  return getPartyRoomState(roomId, actorId, { skipClockAdvance: true });
}

export async function startPartyMatch(actorId: string, roomId: string) {
  return withRoomLock(roomId, () => startPartyMatchInternal(actorId, roomId));
}

export async function returnPartyRoomToLobby(actorId: string, roomId: string) {
  return withRoomLock(roomId, async () => {
    const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
    if (!room) throw new Error('Sala no encontrada.');
    if (room.hostId !== actorId) throw new Error('Solo el anfitrión puede volver al lobby.');

    await db.delete(partyRounds).where(eq(partyRounds.roomId, roomId));
    await db
      .update(partyRoomPlayers)
      .set({
        score: 0,
        roundWins: 0,
        mvpScore: 0,
        statsJson: {},
        isReady: sql`CASE WHEN ${partyRoomPlayers.role} = 'HOST' THEN true ELSE false END`,
      })
      .where(eq(partyRoomPlayers.roomId, roomId));

    const blockMeta = getRoomBlockSettings(room.settingsJson);
    await db
      .update(partyRooms)
      .set({
        status: 'LOBBY',
        phase: 'LOBBY',
        phaseEndsAt: null,
        currentRound: 0,
        matchSummaryJson: null,
        rewardsGranted: false,
        settingsJson: {
          ...((room.settingsJson || {}) as Record<string, unknown>),
          roundsPerGame: blockMeta.roundsPerGame,
          currentGameRound: 0,
          gameBlockNumber: 0,
        },
        updatedAt: new Date(),
      })
      .where(eq(partyRooms.id, roomId));

    await emitSystemChat(roomId, 'La sala ha vuelto al lobby para una nueva partida.');
    await broadcastPartyRoomRefresh(roomId, 'party:state', { forceHub: true });
    return getPartyRoomState(roomId, actorId, { skipClockAdvance: true });
  });
}

async function applyPointsDelta(
  roomId: string,
  deltaMap: Record<string, number>,
  winnerIds: string[],
  mvpDeltaMap: Record<string, number> = {}
) {
  const players = await db
    .select()
    .from(partyRoomPlayers)
    .where(and(eq(partyRoomPlayers.roomId, roomId), ne(partyRoomPlayers.role, 'SPECTATOR')));

  for (const p of players) {
    const pts = Number(deltaMap[p.userId] || 0);
    const mvp = Number(mvpDeltaMap[p.userId] || 0);
    const won = winnerIds.includes(p.userId) ? 1 : 0;
    if (pts === 0 && mvp === 0 && won === 0) continue;
    await db
      .update(partyRoomPlayers)
      .set({
        score: sql`${partyRoomPlayers.score} + ${pts}`,
        roundWins: sql`${partyRoomPlayers.roundWins} + ${won}`,
        mvpScore: sql`${partyRoomPlayers.mvpScore} + ${mvp}`,
      })
      .where(eq(partyRoomPlayers.id, p.id));
  }
}

async function finishRoundAndMaybeMatch(
  room: typeof partyRooms.$inferSelect,
  round: typeof partyRounds.$inferSelect,
  publicState: Record<string, unknown>,
  headline: string,
  detail: string,
  pointsDelta: Record<string, number>,
  winnerIds: string[],
  mvpDelta: Record<string, number> = {}
) {
  await applyPointsDelta(room.id, pointsDelta, winnerIds, mvpDelta);

  const now = new Date();
  const roundResults = { headline, detail, pointsDelta, winnerIds };
  const updatedPublic = {
    ...publicState,
    roundResults,
  };

  await db
    .update(partyRounds)
    .set({
      status: 'REVEALED',
      publicStateJson: updatedPublic,
      summaryJson: {
        datasetId: publicState.datasetId || null,
        headline,
        detail,
        winnerIds,
        pointsDelta,
      },
      revealedAt: now,
    })
    .where(eq(partyRounds.id, round.id));

  roundStrokesCache.delete(round.id);

  // Check if match end reached (by rounds or target score)
  const updatedPlayers = await db
    .select()
    .from(partyRoomPlayers)
    .where(
      and(
        eq(partyRoomPlayers.roomId, room.id),
        eq(partyRoomPlayers.status, 'ACTIVE'),
        ne(partyRoomPlayers.role, 'SPECTATOR')
      )
    );
  const reachedTarget =
    room.targetScore > 0 && updatedPlayers.some((p) => p.score >= room.targetScore);
  const isFinalRound = round.roundNumber >= room.totalRounds || reachedTarget;

  if (isFinalRound) {
    const nextPhaseEnds = new Date(now.getTime() + 7000);
    await db
      .update(partyRooms)
      .set({
        status: 'ROUND_RESULTS',
        phase: 'FINAL_PENDING',
        phaseEndsAt: nextPhaseEnds,
        updatedAt: now,
      })
      .where(eq(partyRooms.id, room.id));
  } else {
    const blockMeta = getRoomBlockSettings(room.settingsJson);
    const blockCompleted = blockMeta.currentGameRound >= blockMeta.roundsPerGame;
    const openGameVote = blockCompleted && room.voteNextGame;
    const nextPhaseEnds = new Date(
      now.getTime() + (openGameVote ? 13000 : blockCompleted ? 7000 : 5500)
    );
    await db
      .update(partyRooms)
      .set({
        status: 'ROUND_RESULTS',
        phase: openGameVote ? 'GAME_VOTE' : 'ROUND_RESULTS',
        phaseEndsAt: nextPhaseEnds,
        updatedAt: now,
      })
      .where(eq(partyRooms.id, room.id));
  }

  await emitSystemChat(room.id, `${headline} · ${detail}`);
  await broadcastPartyRoomRefresh(room.id);
}

async function resolveImpostorVoting(
  room: typeof partyRooms.$inferSelect,
  round: typeof partyRounds.$inferSelect
) {
  const pub = { ...(round.publicStateJson || {}) } as Record<string, unknown>;
  const [secRow] = await db
    .select()
    .from(partyRoundSecrets)
    .where(eq(partyRoundSecrets.roundId, round.id))
    .limit(1);
  const sec = (secRow?.secretPayloadJson || {}) as {
    secretWord?: string;
    impostorHint?: string;
    impostorIds?: string[];
  };

  const impostorIds = Array.isArray(sec.impostorIds) ? sec.impostorIds : [];
  const subs = await db
    .select()
    .from(partyRoundSubmissions)
    .where(and(eq(partyRoundSubmissions.roundId, round.id), eq(partyRoundSubmissions.submissionType, 'VOTE')));

  const voteCounts: Record<string, number> = {};
  const votesByUser: Record<string, string> = {};
  for (const s of subs) {
    const targetId = String((s.payloadJson as { targetUserId?: string })?.targetUserId || '');
    if (!targetId) continue;
    votesByUser[s.userId] = targetId;
    voteCounts[targetId] = (voteCounts[targetId] || 0) + 1;
  }

  const maxVotes = Math.max(0, ...Object.values(voteCounts));
  const topTargets = Object.entries(voteCounts)
    .filter(([, cnt]) => cnt === maxVotes && maxVotes > 0)
    .map(([uid]) => uid);

  const caughtImpostors = topTargets.filter((uid) => impostorIds.includes(uid));

  if (topTargets.length === 1 && caughtImpostors.length === 1) {
    // Caught impostor gets 15s final word-guess steal attempt
    const now = new Date();
    const endsAt = new Date(now.getTime() + 15000);
    const nextPub = {
      ...pub,
      caughtImpostorIds: caughtImpostors,
      voteCounts,
      votesByUser,
    };
    await db
      .update(partyRounds)
      .set({ publicStateJson: nextPub, endsAt })
      .where(eq(partyRounds.id, round.id));
    await db
      .update(partyRooms)
      .set({ phase: 'IMPOSTOR_GUESS', phaseEndsAt: endsAt, updatedAt: now })
      .where(eq(partyRooms.id, room.id));
    await emitSystemChat(
      room.id,
      '¡El grupo señaló al impostor! Tiene 15 s para intentar adivinar la palabra secreta.'
    );
    await broadcastPartyRoomRefresh(room.id);
    return;
  }

  // Impostor escaped (innocent voted out, tie, or no votes)
  const activePlayers = await db
    .select()
    .from(partyRoomPlayers)
    .where(
      and(
        eq(partyRoomPlayers.roomId, room.id),
        eq(partyRoomPlayers.status, 'ACTIVE'),
        ne(partyRoomPlayers.role, 'SPECTATOR')
      )
    );
  const delta: Record<string, number> = {};
  const mvpDelta: Record<string, number> = {};
  for (const p of activePlayers) {
    if (impostorIds.includes(p.userId)) {
      delta[p.userId] = 170;
      mvpDelta[p.userId] = 40;
    } else if (votesByUser[p.userId] && impostorIds.includes(votesByUser[p.userId])) {
      delta[p.userId] = 25;
      mvpDelta[p.userId] = 10;
    }
  }

  const reveal = {
    secretWord: sec.secretWord || '',
    impostorHint: sec.impostorHint || '',
    impostorIds,
    voteCounts,
    votesByUser,
    outcome: 'IMPOSTOR_ESCAPED',
  };

  await finishRoundAndMaybeMatch(
    room,
    round,
    { ...pub, reveal },
    '¡El impostor logró escapar!',
    `La palabra secreta era "${sec.secretWord}".`,
    delta,
    impostorIds,
    mvpDelta
  );
}

async function resolveDrawGuessRound(
  room: typeof partyRooms.$inferSelect,
  round: typeof partyRounds.$inferSelect
) {
  const pub = { ...(round.publicStateJson || {}) } as {
    drawerId?: string;
    guessedUserIds?: string[];
    guessOrder?: Array<{ userId: string; displayName: string; points: number }>;
    strokes?: PartyDrawStroke[];
  };
  const [secRow] = await db
    .select()
    .from(partyRoundSecrets)
    .where(eq(partyRoundSecrets.roundId, round.id))
    .limit(1);
  const sec = (secRow?.secretPayloadJson || {}) as { secretWord?: string };

  const cachedStrokes = roundStrokesCache.get(round.id);
  const strokes = cachedStrokes || pub.strokes || [];
  const guessOrder = pub.guessOrder || [];
  const drawerId = pub.drawerId || '';

  const delta: Record<string, number> = {};
  const mvpDelta: Record<string, number> = {};
  for (const g of guessOrder) {
    delta[g.userId] = (delta[g.userId] || 0) + g.points;
    mvpDelta[g.userId] = Math.round(g.points / 4);
  }
  if (drawerId && guessOrder.length > 0) {
    const drawerPts = Math.min(180, 45 + guessOrder.length * 30);
    delta[drawerId] = (delta[drawerId] || 0) + drawerPts;
    mvpDelta[drawerId] = 35;
  }

  const winnerIds = guessOrder.length > 0 ? [guessOrder[0].userId, ...(drawerId ? [drawerId] : [])] : [];
  await finishRoundAndMaybeMatch(
    room,
    round,
    { ...pub, strokes, revealWord: sec.secretWord || '' },
    guessOrder.length > 0 ? '¡Palabra descubierta!' : 'Tiempo agotado en Dibuja y Adivina',
    `La palabra secreta era "${sec.secretWord}".`,
    delta,
    Array.from(new Set(winnerIds)),
    mvpDelta
  );
}

async function resolveProgressiveClueRound(
  room: typeof partyRooms.$inferSelect,
  round: typeof partyRounds.$inferSelect
) {
  const pub = { ...(round.publicStateJson || {}) } as {
    mode?: string;
    correctUserIds?: string[];
  };
  const [secRow] = await db
    .select()
    .from(partyRoundSecrets)
    .where(eq(partyRoundSecrets.roundId, round.id))
    .limit(1);
  const sec = (secRow?.secretPayloadJson || {}) as {
    answer?: string;
    subtitle?: string;
    facts?: string[];
    allClues?: Array<{ label: string; value: string }>;
  };

  const subs = await db
    .select()
    .from(partyRoundSubmissions)
    .where(and(eq(partyRoundSubmissions.roundId, round.id), eq(partyRoundSubmissions.isCorrect, true)));

  const delta: Record<string, number> = {};
  const mvpDelta: Record<string, number> = {};
  let bestUserId: string | null = null;
  let bestPts = -1;

  for (const s of subs) {
    delta[s.userId] = (delta[s.userId] || 0) + s.pointsAwarded;
    mvpDelta[s.userId] = Math.round(s.pointsAwarded / 4);
    if (s.pointsAwarded > bestPts) {
      bestPts = s.pointsAwarded;
      bestUserId = s.userId;
    }
  }

  const winnerIds = bestUserId ? [bestUserId] : [];
  const reveal = {
    answer: sec.answer || '',
    subtitle: sec.subtitle || '',
    facts: sec.facts || [],
  };

  await finishRoundAndMaybeMatch(
    room,
    round,
    {
      ...pub,
      revealedClues: sec.allClues || [],
      reveal,
    },
    `Respuesta: ${sec.answer}`,
    sec.subtitle || 'Ronda completada.',
    delta,
    winnerIds,
    mvpDelta
  );
}

async function resolveMostLikelyRound(
  room: typeof partyRooms.$inferSelect,
  round: typeof partyRounds.$inferSelect
) {
  const pub = { ...(round.publicStateJson || {}) } as Record<string, unknown>;
  const subs = await db
    .select()
    .from(partyRoundSubmissions)
    .where(and(eq(partyRoundSubmissions.roundId, round.id), eq(partyRoundSubmissions.submissionType, 'VOTE')));

  const voteCounts: Record<string, number> = {};
  const votesByUser: Record<string, string> = {};
  for (const s of subs) {
    const targetId = String((s.payloadJson as { targetUserId?: string })?.targetUserId || '');
    if (!targetId) continue;
    votesByUser[s.userId] = targetId;
    voteCounts[targetId] = (voteCounts[targetId] || 0) + 1;
  }

  const maxVotes = Math.max(0, ...Object.values(voteCounts));
  const winnerIds = Object.entries(voteCounts)
    .filter(([, cnt]) => cnt === maxVotes && maxVotes > 0)
    .map(([uid]) => uid);

  const delta: Record<string, number> = {};
  const mvpDelta: Record<string, number> = {};
  for (const wId of winnerIds) {
    delta[wId] = (delta[wId] || 0) + 75;
    mvpDelta[wId] = 25;
  }
  for (const [voterId, targetId] of Object.entries(votesByUser)) {
    if (winnerIds.includes(targetId)) {
      delta[voterId] = (delta[voterId] || 0) + 60;
      mvpDelta[voterId] = (mvpDelta[voterId] || 0) + 15;
    }
  }

  const reveal = {
    voteCounts,
    votesByUser,
    winnerIds,
    isTie: winnerIds.length > 1,
  };

  await finishRoundAndMaybeMatch(
    room,
    round,
    { ...pub, reveal },
    winnerIds.length > 1 ? '¡Empate en la votación!' : 'Resultado de la votación',
    subs.length > 0 ? `${subs.length} votos registrados.` : 'Sin votos registrados.',
    delta,
    winnerIds,
    mvpDelta
  );
}

async function resolveTruthOrLieRound(
  room: typeof partyRooms.$inferSelect,
  round: typeof partyRounds.$inferSelect
) {
  const pub = { ...(round.publicStateJson || {}) } as {
    presenterId?: string;
    statementText?: string;
    selectedMode?: string;
  };
  const [secRow] = await db
    .select()
    .from(partyRoundSecrets)
    .where(eq(partyRoundSecrets.roundId, round.id))
    .limit(1);
  const sec = (secRow?.secretPayloadJson || {}) as {
    isTrue?: boolean;
    explanation?: string;
    presenterId?: string;
  };

  const isTrue = Boolean(sec.isTrue);
  const subs = await db
    .select()
    .from(partyRoundSubmissions)
    .where(and(eq(partyRoundSubmissions.roundId, round.id), eq(partyRoundSubmissions.submissionType, 'VOTE')));

  const votesByUser: Record<string, boolean> = {};
  const correctVoterIds: string[] = [];
  let fooledCount = 0;

  const delta: Record<string, number> = {};
  const mvpDelta: Record<string, number> = {};
  for (const s of subs) {
    const choice = Boolean((s.payloadJson as { isTrue?: boolean })?.isTrue);
    votesByUser[s.userId] = choice;
    if (choice === isTrue) {
      correctVoterIds.push(s.userId);
      delta[s.userId] = 100;
      mvpDelta[s.userId] = 20;
    } else {
      fooledCount++;
    }
  }

  const presenterId = sec.presenterId || pub.presenterId || '';
  if (presenterId && fooledCount > 0) {
    delta[presenterId] = (delta[presenterId] || 0) + fooledCount * 50;
    mvpDelta[presenterId] = fooledCount * 15;
  }

  const winnerIds =
    fooledCount >= correctVoterIds.length && presenterId
      ? [presenterId]
      : correctVoterIds;

  const reveal = {
    isTrue,
    explanation: sec.explanation || '',
    votesByUser,
    correctVoterIds,
    fooledCount,
  };

  await finishRoundAndMaybeMatch(
    room,
    round,
    { ...pub, reveal },
    isTrue ? '¡Era VERDAD!' : '¡Era MENTIRA!',
    sec.explanation || (fooledCount > 0 ? `Engañó a ${fooledCount} jugador(es).` : 'Todos acertaron.'),
    delta,
    winnerIds,
    mvpDelta
  );
}

async function finalizePartyMatchInternal(roomId: string, customReason?: string) {
  const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
  if (!room || room.status === 'FINISHED' || room.status === 'CLOSED') return;

  const playersRows = await db
    .select({
      player: partyRoomPlayers,
      displayName: profiles.displayName,
      partyProfile: partyPlayerProfiles,
    })
    .from(partyRoomPlayers)
    .innerJoin(profiles, eq(partyRoomPlayers.userId, profiles.id))
    .leftJoin(partyPlayerProfiles, eq(partyRoomPlayers.userId, partyPlayerProfiles.userId))
    .where(
      and(
        eq(partyRoomPlayers.roomId, roomId),
        ne(partyRoomPlayers.role, 'SPECTATOR'),
        ne(partyRoomPlayers.status, 'KICKED')
      )
    );

  const sorted = [...playersRows].sort((a, b) => {
    const hybridA = a.player.score + a.player.roundWins * 35;
    const hybridB = b.player.score + b.player.roundWins * 35;
    if (hybridB !== hybridA) return hybridB - hybridA;
    return b.player.mvpScore - a.player.mvpScore;
  });

  const topHybrid = sorted[0] ? sorted[0].player.score + sorted[0].player.roundWins * 35 : 0;
  const winnerIds = sorted
    .filter((r) => r.player.score + r.player.roundWins * 35 === topHybrid)
    .map((r) => r.player.userId);

  const mvpSorted = [...playersRows].sort((a, b) => {
    if (b.player.mvpScore !== a.player.mvpScore) return b.player.mvpScore - a.player.mvpScore;
    return b.player.score - a.player.score;
  });
  const mvpUserId = mvpSorted[0]?.player.userId || null;

  const roundsRows = await db
    .select()
    .from(partyRounds)
    .where(eq(partyRounds.roomId, roomId))
    .orderBy(partyRounds.roundNumber);

  const nameMap = new Map(playersRows.map((p) => [p.player.userId, p.displayName || 'Estudiante']));

  const [bundle, activeRules] = await Promise.all([
    getPartyRuntimeBundle(),
    isPartyAdminSchemaReady().then((ok) =>
      ok ? db.select().from(partyRewardsRules).where(eq(partyRewardsRules.isActive, true)) : []
    ),
  ]);
  const econ = bundle.global.economyConfigJson;
  const lastRoundGame = (roundsRows[roundsRows.length - 1]?.gameType || room.currentGame) as PartyGameType | null;
  const gameRuntime = bundle.games.find((g) => g.gameType === lastRoundGame);
  const effectiveXpScale = ((econ.globalXpMultiplier || 100) / 100) * ((gameRuntime?.xpMultiplier ?? 100) / 100);
  const effectiveCoinsScale =
    ((econ.globalCoinsMultiplier || 100) / 100) * ((gameRuntime?.coinsMultiplier ?? 100) / 100);

  const podium = await Promise.all(
    sorted.map(async (row, idx) => {
      const rank = idx + 1;
      const isWinner = winnerIds.includes(row.player.userId);
      const isMvp = row.player.userId === mvpUserId;
      const rawXp =
        (econ.baseXp ?? 25) +
        Math.min(80, Math.round(row.player.score / 8)) +
        (isWinner ? econ.winnerXpBonus ?? 35 : 0) +
        (isMvp ? econ.mvpXpBonus ?? 15 : 0);
      const rawCoins =
        (econ.baseCoins ?? 6) +
        (rank === 1
          ? econ.rank1Coins ?? 14
          : rank === 2
          ? econ.rank2Coins ?? 9
          : rank === 3
          ? econ.rank3Coins ?? 6
          : econ.otherCoins ?? 3) +
        (isMvp ? econ.mvpCoinsBonus ?? 4 : 0);
      const baseXp = Math.max(0, Math.round(rawXp * effectiveXpScale));
      const baseCoins = Math.max(0, Math.round(rawCoins * effectiveCoinsScale));

      if (!room.rewardsGranted) {
        const sourceId = `party-match:${room.id}:${row.player.userId}`;
        try {
          await awardXpAndEvaluate(row.player.userId, {
            amount: baseXp,
            sourceType: 'PARTY_MATCH',
            sourceId,
            description: `MyStudent Party (${room.name}) · Puesto #${rank}`,
          });
          let postStats = {
            matches: (row.partyProfile?.totalMatches || 0) + 1,
            wins: (row.partyProfile?.totalWins || 0) + (isWinner ? 1 : 0),
            mvps: (row.partyProfile?.totalMvp || 0) + (isMvp ? 1 : 0),
            points: (row.partyProfile?.totalPoints || 0) + row.player.score,
          };

          await db.transaction(async (tx) => {
            await awardCoinsIdempotent(
              tx,
              row.player.userId,
              baseCoins,
              'PARTY_MATCH',
              sourceId,
              `Recompensa MyStudent Party · Puesto #${rank}`
            );

            const [curPP] = await tx
              .select()
              .from(partyPlayerProfiles)
              .where(eq(partyPlayerProfiles.userId, row.player.userId))
              .limit(1);
            const curGameStats = (curPP?.gameStatsJson || {}) as Record<string, Record<string, number>>;
            const unlocked = Array.isArray(curPP?.unlockedCosmeticsJson)
              ? [...curPP.unlockedCosmeticsJson]
              : [];
            if (isWinner && !unlocked.includes('hair_beanie')) {
              unlocked.push('hair_beanie');
            }
            if (isMvp && !unlocked.includes('acc_crown')) {
              unlocked.push('acc_crown');
            }
            const [savedPP] = await tx
              .insert(partyPlayerProfiles)
              .values({
                userId: row.player.userId,
                avatarConfigJson: DEFAULT_PARTY_AVATAR,
                unlockedCosmeticsJson: unlocked,
                totalMatches: 1,
                totalWins: isWinner ? 1 : 0,
                totalMvp: isMvp ? 1 : 0,
                totalPoints: row.player.score,
                gameStatsJson: curGameStats,
              })
              .onConflictDoUpdate({
                target: partyPlayerProfiles.userId,
                set: {
                  unlockedCosmeticsJson: unlocked,
                  totalMatches: sql`${partyPlayerProfiles.totalMatches} + 1`,
                  totalWins: sql`${partyPlayerProfiles.totalWins} + ${isWinner ? 1 : 0}`,
                  totalMvp: sql`${partyPlayerProfiles.totalMvp} + ${isMvp ? 1 : 0}`,
                  totalPoints: sql`${partyPlayerProfiles.totalPoints} + ${row.player.score}`,
                  updatedAt: new Date(),
                },
              })
              .returning();

            if (savedPP) {
              postStats = {
                matches: savedPP.totalMatches,
                wins: savedPP.totalWins,
                mvps: savedPP.totalMvp,
                points: savedPP.totalPoints,
              };
            }

            await tx.insert(notifications).values({
              userId: row.player.userId,
              type: 'ACHIEVEMENT',
              title: isWinner ? '¡Victoria en MyStudent Party!' : 'Partida Party completada',
              body: `Puesto #${rank} en "${room.name}" (+${baseXp} XP, +${baseCoins} Study Coins).`,
              linkPath: '/party',
            });
          });

          // Evaluar reglas dinámicas configurables desde Administración de Party
          for (const rule of activeRules) {
            const metricValue =
              rule.targetMetric === 'WINS'
                ? postStats.wins
                : rule.targetMetric === 'MVPS'
                ? postStats.mvps
                : rule.targetMetric === 'POINTS'
                ? postStats.points
                : postStats.matches;
            if (metricValue >= rule.targetValue) {
              const ruleSourceId = `party-rule:${rule.id}:${row.player.userId}`;
              if (rule.xpReward > 0) {
                await awardXpAndEvaluate(row.player.userId, {
                  amount: rule.xpReward,
                  sourceType: 'PARTY_RULE',
                  sourceId: ruleSourceId,
                  description: `Logro Party: ${rule.title}`,
                });
              }
              if (rule.coinsReward > 0) {
                await db.transaction(async (tx) => {
                  await awardCoinsIdempotent(
                    tx,
                    row.player.userId,
                    rule.coinsReward,
                    'PARTY_RULE',
                    ruleSourceId,
                    `Logro Party: ${rule.title}`
                  );
                });
              }
            }
          }
        } catch (err) {
          console.error('[Party] Reward grant error:', err);
          void recordPartySystemEvent({
            category: 'GAME_ERROR',
            severity: 'ERROR',
            gameType: lastRoundGame,
            roomId,
            targetUserId: row.player.userId,
            message: `Error otorgando recompensas Party: ${err instanceof Error ? err.message : 'Error desconocido'}`,
          });
        }
      }

      return {
        rank,
        userId: row.player.userId,
        displayName: row.displayName || 'Estudiante',
        score: row.player.score,
        roundWins: row.player.roundWins,
        mvpScore: row.player.mvpScore,
        avatarConfig: parseAvatarConfig(row.partyProfile?.avatarConfigJson),
        xpReward: baseXp,
        coinsReward: baseCoins,
      };
    })
  );

  const recognitions: PartyMatchSummary['recognitions'] = [];
  if (mvpUserId) {
    recognitions.push({
      badge: 'MVP',
      title: 'Jugador Más Valioso',
      userId: mvpUserId,
      displayName: nameMap.get(mvpUserId) || 'Estudiante',
      detail: 'Mejor impacto global en rondas y bonificaciones.',
    });
  }
  const mostRoundWins = [...playersRows].sort((a, b) => b.player.roundWins - a.player.roundWins)[0];
  if (mostRoundWins && mostRoundWins.player.roundWins > 0) {
    recognitions.push({
      badge: 'RACHAS',
      title: 'Rey de Rondas',
      userId: mostRoundWins.player.userId,
      displayName: mostRoundWins.displayName || 'Estudiante',
      detail: `${mostRoundWins.player.roundWins} ronda(s) ganadas.`,
    });
  }

  const roundsHistory = roundsRows.map((r) => {
    const sum = (r.summaryJson || {}) as { headline?: string; winnerIds?: string[] };
    return {
      roundNumber: r.roundNumber,
      gameType: r.gameType as PartyGameType,
      headline: sum.headline || 'Ronda finalizada',
      winnerNames: (sum.winnerIds || []).map((id) => nameMap.get(id) || 'Jugador'),
    };
  });

  const matchSummary: PartyMatchSummary = {
    winnerIds,
    mvpUserId,
    podium,
    recognitions,
    roundsHistory,
  };

  await db
    .update(partyRooms)
    .set({
      status: 'FINISHED',
      phase: 'FINISHED',
      phaseEndsAt: null,
      matchSummaryJson: matchSummary as unknown as Record<string, unknown>,
      rewardsGranted: true,
      updatedAt: new Date(),
    })
    .where(eq(partyRooms.id, roomId));

  void recordPartySystemEvent({
    category: 'MATCH_EVENT',
    severity: 'INFO',
    gameType: lastRoundGame,
    roomId,
    message: `Partida finalizada en "${room.name}" · ${podium.length} jugadores`,
  });

  await emitSystemChat(
    roomId,
    customReason ||
      `¡Partida finalizada! Ganador: ${winnerIds.map((id) => nameMap.get(id) || 'Jugador').join(', ')}.`
  );
  for (const row of podium) {
    broadcastToUser(row.userId, { type: 'gamification:updated', payload: { refresh: true } });
    broadcastToUser(row.userId, { type: 'party:profile_updated', payload: { roomId, matchFinished: true } });
  }
  await broadcastPartyRoomRefresh(roomId, 'party:match_finished', {
    forceHub: true,
    reason: customReason,
    status: 'FINISHED',
  });
  broadcastToPartyAdmin({ type: 'party:admin_update', payload: { scope: 'economy', roomId } });
}

export async function finalizePartyMatch(roomId: string) {
  return withRoomLock(roomId, () => finalizePartyMatchInternal(roomId));
}

export async function advancePartyRoomClockIfNeeded(roomId: string) {
  try {
    await withRoomLock(roomId, () => advancePartyRoomClockInternal(roomId));
  } catch (err) {
    console.error('[Party] Clock advance error:', err);
    void recordPartySystemEvent({
      category: 'SYNC_ERROR',
      severity: 'ERROR',
      roomId,
      message: `Error al avanzar reloj/ronda de sala: ${err instanceof Error ? err.message : 'Error desconocido'}`,
    });
  }
}

async function advancePartyRoomClockInternal(roomId: string) {
  const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
  if (!room || room.status === 'LOBBY' || room.status === 'FINISHED' || room.status === 'CLOSED') {
    return;
  }
  if (!room.phaseEndsAt) return;
  const nowMs = Date.now();
  if (nowMs < new Date(room.phaseEndsAt).getTime()) return;

  if (room.status === 'ROUND_RESULTS') {
    if (room.phase === 'FINAL_PENDING') {
      await finalizePartyMatchInternal(room.id);
      return;
    }
    const [latestRound] = await db
      .select()
      .from(partyRounds)
      .where(eq(partyRounds.roomId, room.id))
      .orderBy(desc(partyRounds.roundNumber))
      .limit(1);

    let nextGame: PartyGameType | undefined;
    if (room.phase === 'GAME_VOTE' && room.voteNextGame && latestRound) {
      const votes = await db
        .select()
        .from(partyRoundSubmissions)
        .where(
          and(
            eq(partyRoundSubmissions.roundId, latestRound.id),
            eq(partyRoundSubmissions.submissionType, 'GAME_VOTE')
          )
        );
      if (votes.length > 0) {
        const counts: Record<string, number> = {};
        for (const v of votes) {
          const g = String((v.payloadJson as { gameType?: string })?.gameType || '');
          if (isValidPartyGameType(g)) counts[g] = (counts[g] || 0) + 1;
        }
        const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
        if (top && isValidPartyGameType(top[0])) nextGame = top[0];
      }
    }

    await createNextRound(room.id, nextGame);
    return;
  }

  const [round] = await db
    .select()
    .from(partyRounds)
    .where(and(eq(partyRounds.roomId, room.id), eq(partyRounds.status, 'ACTIVE')))
    .orderBy(desc(partyRounds.roundNumber))
    .limit(1);
  if (!round) return;

  if (round.gameType === 'IMPOSTOR') {
    const pub = { ...(round.publicStateJson || {}) } as {
      turnOrder?: string[];
      currentTurnIndex?: number;
      lap?: number;
      maxLaps?: number;
      clues?: Array<{ userId: string; displayName: string; clue: string; lap: number }>;
    };
    if (room.phase === 'CLUES') {
      // Auto-skip timed-out clue turn
      const turnOrder = pub.turnOrder || [];
      const curIdx = Number(pub.currentTurnIndex || 0);
      const curUserId = turnOrder[curIdx];
      const clues = [...(pub.clues || [])];
      if (curUserId) {
        clues.push({
          userId: curUserId,
          displayName: 'Jugador',
          clue: '(sin pista a tiempo)',
          lap: Number(pub.lap || 1),
        });
      }
      await advanceImpostorTurnOrDebate(room, round, { ...pub, clues });
      return;
    }
    if (room.phase === 'DEBATE') {
      await resolveImpostorVoting(room, round);
      return;
    }
    if (room.phase === 'IMPOSTOR_GUESS') {
      // Impostor failed to guess in time -> crew wins
      const [secRow] = await db
        .select()
        .from(partyRoundSecrets)
        .where(eq(partyRoundSecrets.roundId, round.id))
        .limit(1);
      const sec = (secRow?.secretPayloadJson || {}) as {
        secretWord?: string;
        impostorHint?: string;
        impostorIds?: string[];
      };
      const impostorIds = sec.impostorIds || [];
      const activePlayers = await db
        .select()
        .from(partyRoomPlayers)
        .where(
          and(
            eq(partyRoomPlayers.roomId, room.id),
            eq(partyRoomPlayers.status, 'ACTIVE'),
            ne(partyRoomPlayers.role, 'SPECTATOR')
          )
        );
      const crewIds = activePlayers.filter((p) => !impostorIds.includes(p.userId)).map((p) => p.userId);
      const delta: Record<string, number> = {};
      const mvpDelta: Record<string, number> = {};
      for (const cid of crewIds) {
        delta[cid] = 130;
        mvpDelta[cid] = 30;
      }
      await finishRoundAndMaybeMatch(
        room,
        round,
        {
          ...pub,
          reveal: {
            secretWord: sec.secretWord || '',
            impostorHint: sec.impostorHint || '',
            impostorIds,
            voteCounts: (pub as Record<string, unknown>).voteCounts || {},
            votesByUser: (pub as Record<string, unknown>).votesByUser || {},
            outcome: 'CREW_CAUGHT_WIN',
          },
        },
        '¡El grupo gana la ronda!',
        `El impostor fue descubierto y no acertó "${sec.secretWord}".`,
        delta,
        crewIds,
        mvpDelta
      );
      return;
    }
  } else if (round.gameType === 'DRAW_GUESS') {
    await resolveDrawGuessRound(room, round);
  } else if (round.gameType === 'GUESS_PLAYER' || round.gameType === 'GUESS_COUNTRY') {
    const pub = { ...(round.publicStateJson || {}) } as {
      clueStep?: number;
      maxClues?: number;
      stepDurationMs?: number;
    };
    const [secRow] = await db
      .select()
      .from(partyRoundSecrets)
      .where(eq(partyRoundSecrets.roundId, round.id))
      .limit(1);
    const sec = (secRow?.secretPayloadJson || {}) as {
      allClues?: Array<{ label: string; value: string }>;
    };
    const nextStep = Number(pub.clueStep || 1) + 1;
    const maxClues = Number(pub.maxClues || 5);
    if (nextStep <= maxClues && sec.allClues) {
      const nextEnds = new Date(Date.now() + Number(pub.stepDurationMs || 12000));
      await db
        .update(partyRounds)
        .set({
          publicStateJson: {
            ...pub,
            clueStep: nextStep,
            revealedClues: sec.allClues.slice(0, nextStep),
          },
          endsAt: nextEnds,
        })
        .where(eq(partyRounds.id, round.id));
      await db
        .update(partyRooms)
        .set({ phaseEndsAt: nextEnds, updatedAt: new Date() })
        .where(eq(partyRooms.id, room.id));
      await broadcastPartyRoomRefresh(room.id);
      return;
    }
    await resolveProgressiveClueRound(room, round);
  } else if (round.gameType === 'MOST_LIKELY') {
    await resolveMostLikelyRound(room, round);
  } else if (round.gameType === 'TRUTH_OR_LIE') {
    const pub = { ...(round.publicStateJson || {}) } as Record<string, unknown>;
    if (room.phase === 'PRESENTER_SETUP') {
      const [secRow] = await db
        .select()
        .from(partyRoundSecrets)
        .where(eq(partyRoundSecrets.roundId, round.id))
        .limit(1);
      const sec = (secRow?.secretPayloadJson || {}) as {
        fallbackPrompt?: { id: string; mode: string; statement: string; isTrue: boolean; explanation: string };
      };
      const fb = sec.fallbackPrompt || TRUTH_OR_LIE_PROMPTS[0];
      const votingEnds = new Date(Date.now() + 30000);
      await db
        .update(partyRounds)
        .set({
          publicStateJson: {
            ...pub,
            selectedMode: fb.mode,
            statementText: fb.statement,
            promptId: fb.id,
          },
          endsAt: votingEnds,
        })
        .where(eq(partyRounds.id, round.id));
      await db
        .update(partyRoundSecrets)
        .set({
          secretPayloadJson: {
            ...sec,
            isTrue: fb.isTrue,
            explanation: fb.explanation,
          },
        })
        .where(eq(partyRoundSecrets.roundId, round.id));
      await db
        .update(partyRooms)
        .set({ phase: 'VOTING', phaseEndsAt: votingEnds, updatedAt: new Date() })
        .where(eq(partyRooms.id, room.id));
      await broadcastPartyRoomRefresh(room.id);
      return;
    }
    await resolveTruthOrLieRound(room, round);
  }
}

async function advanceImpostorTurnOrDebate(
  room: typeof partyRooms.$inferSelect,
  round: typeof partyRounds.$inferSelect,
  pub: Record<string, unknown>
) {
  const turnOrder = (pub.turnOrder as string[]) || [];
  let currentTurnIndex = Number(pub.currentTurnIndex || 0) + 1;
  let lap = Number(pub.lap || 1);
  const maxLaps = Number(pub.maxLaps || 2);
  const now = new Date();

  if (currentTurnIndex >= turnOrder.length) {
    lap++;
    currentTurnIndex = 0;
  }

  if (lap > maxLaps) {
    const debateSec = Math.min(120, Math.max(45, room.roundDurationSec));
    const endsAt = new Date(now.getTime() + debateSec * 1000);
    await db
      .update(partyRounds)
      .set({
        publicStateJson: { ...pub, currentTurnIndex: 0, lap: maxLaps },
        endsAt,
      })
      .where(eq(partyRounds.id, round.id));
    await db
      .update(partyRooms)
      .set({ phase: 'DEBATE', phaseEndsAt: endsAt, updatedAt: now })
      .where(eq(partyRooms.id, room.id));
    await emitSystemChat(room.id, '¡Ronda de pistas completada! Comienza el debate y la votación.');
    await broadcastPartyRoomRefresh(room.id);
    return;
  }

  const nextEnds = new Date(now.getTime() + 25000);
  await db
    .update(partyRounds)
    .set({
      publicStateJson: { ...pub, currentTurnIndex, lap },
      endsAt: nextEnds,
    })
    .where(eq(partyRounds.id, round.id));
  await db
    .update(partyRooms)
    .set({ phaseEndsAt: nextEnds, updatedAt: now })
    .where(eq(partyRooms.id, room.id));
  await broadcastPartyRoomRefresh(room.id);
}

// Tick all active Party rooms so timers advance smoothly without needing polls
let partyTickerStarted = false;
export function startPartyClockTicker() {
  if (partyTickerStarted) return;
  partyTickerStarted = true;
  setInterval(async () => {
    if (!isDatabaseConfigured()) return;
    const ready = await isPartySchemaReady();
    if (!ready) return;
    try {
      const dueRooms = await db
        .select({ id: partyRooms.id })
        .from(partyRooms)
        .where(
          and(
            inArray(partyRooms.status, ['IN_GAME', 'ROUND_RESULTS']),
            sql`${partyRooms.phaseEndsAt} IS NOT NULL AND ${partyRooms.phaseEndsAt} <= NOW()`
          )
        )
        .limit(20);
      for (const r of dueRooms) {
        await advancePartyRoomClockIfNeeded(r.id);
      }
    } catch {
      // ignore transient ticker failures
    }
  }, 1000).unref();
}

export async function submitPartyGameAction(
  userId: string,
  roomId: string,
  action: {
    type: string;
    clue?: string;
    targetUserId?: string;
    guess?: string;
    isTrue?: boolean;
    statement?: string;
    mode?: 'PERSONAL_SAFE' | 'CURIOSIDADES' | 'CULTURA_GENERAL' | 'SITUACIONES' | 'RAPIDAS';
    promptId?: string;
    gameType?: PartyGameType;
    strokes?: PartyDrawStroke[];
    drawAction?: 'push' | 'undo' | 'clear';
  }
) {
  return withRoomLock(roomId, async () => {
  await advancePartyRoomClockInternal(roomId);

  const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
  if (!room) throw new Error('Sala no encontrada.');

  const players = await db
    .select({ player: partyRoomPlayers, displayName: profiles.displayName })
    .from(partyRoomPlayers)
    .innerJoin(profiles, eq(partyRoomPlayers.userId, profiles.id))
    .where(
      and(
        eq(partyRoomPlayers.roomId, roomId),
        eq(partyRoomPlayers.status, 'ACTIVE'),
        ne(partyRoomPlayers.role, 'SPECTATOR')
      )
    );
  const me = players.find((p) => p.player.userId === userId);
  if (!me) throw new Error('Solo los jugadores activos de la partida pueden enviar acciones.');

  if (action.type === 'NEXT_ROUND') {
    if (room.hostId !== userId) throw new Error('Solo el anfitrión puede avanzar manualmente.');
    if (room.status === 'ROUND_RESULTS') {
      if (room.phase === 'FINAL_PENDING') {
        await finalizePartyMatchInternal(roomId);
      } else {
        await db
          .update(partyRooms)
          .set({ phaseEndsAt: new Date(Date.now() - 1000) })
          .where(eq(partyRooms.id, roomId));
        await advancePartyRoomClockInternal(roomId);
      }
    }
    return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
  }

  if (action.type === 'VOTE_NEXT_GAME') {
    if (room.status !== 'ROUND_RESULTS' || room.phase !== 'GAME_VOTE' || !room.voteNextGame) {
      throw new Error('La votación del siguiente minijuego no está activa.');
    }
    if (!isValidPartyGameType(action.gameType)) throw new Error('Minijuego no válido.');
    const [latestRound] = await db
      .select()
      .from(partyRounds)
      .where(eq(partyRounds.roomId, roomId))
      .orderBy(desc(partyRounds.roundNumber))
      .limit(1);
    if (!latestRound) throw new Error('Ronda no encontrada.');

    await db
      .insert(partyRoundSubmissions)
      .values({
        roundId: latestRound.id,
        roomId,
        userId,
        submissionType: 'GAME_VOTE',
        turnKey: 'next-game',
        payloadJson: { gameType: action.gameType },
      })
      .onConflictDoUpdate({
        target: [
          partyRoundSubmissions.roundId,
          partyRoundSubmissions.userId,
          partyRoundSubmissions.submissionType,
          partyRoundSubmissions.turnKey,
        ],
        set: { payloadJson: { gameType: action.gameType } },
      });

    const allGameVotes = await db
      .select()
      .from(partyRoundSubmissions)
      .where(
        and(
          eq(partyRoundSubmissions.roundId, latestRound.id),
          eq(partyRoundSubmissions.submissionType, 'GAME_VOTE')
        )
      );
    if (allGameVotes.length >= players.length) {
      await db
        .update(partyRooms)
        .set({ phaseEndsAt: new Date(Date.now() - 1000) })
        .where(eq(partyRooms.id, roomId));
      await advancePartyRoomClockInternal(roomId);
    } else {
      await touchPartyRoomVersion(roomId);
      await broadcastPartyRoomRefresh(roomId);
    }
    return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
  }

  const [round] = await db
    .select()
    .from(partyRounds)
    .where(and(eq(partyRounds.roomId, roomId), eq(partyRounds.status, 'ACTIVE')))
    .orderBy(desc(partyRounds.roundNumber))
    .limit(1);
  if (!round) throw new Error('No hay ninguna ronda activa ahora mismo.');

  const [secRow] = await db
    .select()
    .from(partyRoundSecrets)
    .where(eq(partyRoundSecrets.roundId, round.id))
    .limit(1);
  const secret = (secRow?.secretPayloadJson || {}) as Record<string, unknown>;
  const pub = { ...(round.publicStateJson || {}) } as Record<string, unknown>;

  // ---- JUEGO 1: IMPOSTOR ----
  if (round.gameType === 'IMPOSTOR') {
    if (action.type === 'IMPOSTOR_CLUE') {
      if (room.phase !== 'CLUES') throw new Error('Ya terminó la fase de pistas.');
      const turnOrder = (pub.turnOrder as string[]) || [];
      const curIdx = Number(pub.currentTurnIndex || 0);
      if (turnOrder[curIdx] !== userId) throw new Error('Aún no es tu turno para dar pista.');

      const sanitized = sanitizePartyText(action.clue || '', 36);
      if (!sanitized.ok) throw new Error(sanitized.reason || 'Pista no válida.');
      const secretWord = String(secret.secretWord || '');
      if (normalizeGuessText(sanitized.clean).includes(normalizeGuessText(secretWord))) {
        throw new Error('Tu pista no puede contener la palabra secreta.');
      }

      const lap = Number(pub.lap || 1);
      await db
        .insert(partyRoundSubmissions)
        .values({
          roundId: round.id,
          roomId,
          userId,
          submissionType: 'CLUE',
          turnKey: `lap-${lap}`,
          payloadJson: { clue: sanitized.clean, lap },
        })
        .onConflictDoNothing();

      const clues = [
        ...((pub.clues as Array<{ userId: string; displayName: string; clue: string; lap: number }>) || []),
        { userId, displayName: me.displayName || 'Jugador', clue: sanitized.clean, lap },
      ];
      await advanceImpostorTurnOrDebate(room, round, { ...pub, clues });
      return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
    }

    if (action.type === 'IMPOSTOR_EARLY_VOTE') {
      if (room.phase !== 'DEBATE') throw new Error('Solo disponible durante el debate.');
      const earlyIds = Array.from(new Set([...((pub.earlyVoteUserIds as string[]) || []), userId]));
      await db
        .update(partyRounds)
        .set({ publicStateJson: { ...pub, earlyVoteUserIds: earlyIds } })
        .where(eq(partyRounds.id, round.id));

      const votes = await db
        .select()
        .from(partyRoundSubmissions)
        .where(and(eq(partyRoundSubmissions.roundId, round.id), eq(partyRoundSubmissions.submissionType, 'VOTE')));
      if (earlyIds.length > Math.floor(players.length / 2) && votes.length >= Math.max(2, players.length - 1)) {
        await resolveImpostorVoting(room, round);
      } else {
        await touchPartyRoomVersion(roomId);
        await broadcastPartyRoomRefresh(roomId);
      }
      return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
    }

    if (action.type === 'IMPOSTOR_VOTE') {
      if (room.phase !== 'DEBATE') throw new Error('La votación no está abierta.');
      const targetId = String(action.targetUserId || '');
      if (!players.some((p) => p.player.userId === targetId)) {
        throw new Error('Jugador votado no válido.');
      }
      await db
        .insert(partyRoundSubmissions)
        .values({
          roundId: round.id,
          roomId,
          userId,
          submissionType: 'VOTE',
          turnKey: 'impostor-vote',
          payloadJson: { targetUserId: targetId },
        })
        .onConflictDoNothing();

      const allVotes = await db
        .select()
        .from(partyRoundSubmissions)
        .where(and(eq(partyRoundSubmissions.roundId, round.id), eq(partyRoundSubmissions.submissionType, 'VOTE')));
      if (allVotes.length >= players.length) {
        await resolveImpostorVoting(room, round);
      } else {
        await touchPartyRoomVersion(roomId);
        await broadcastPartyRoomRefresh(roomId);
      }
      return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
    }

    if (action.type === 'IMPOSTOR_GUESS_WORD') {
      if (room.phase !== 'IMPOSTOR_GUESS') throw new Error('No estás en fase de intento final.');
      const caught = (pub.caughtImpostorIds as string[]) || [];
      if (!caught.includes(userId)) throw new Error('Solo el impostor descubierto puede intentar adivinar.');
      const guess = sanitizePartyText(action.guess || '', 48);
      if (!guess.ok) throw new Error('Escribe una palabra.');

      const secretWord = String(secret.secretWord || '');
      const impostorIds = (secret.impostorIds as string[]) || [];
      const matched = isAcceptedAnswer(guess.clean, [secretWord]);
      const delta: Record<string, number> = {};
      const mvpDelta: Record<string, number> = {};

      if (matched) {
        for (const impId of impostorIds) {
          delta[impId] = 180;
          mvpDelta[impId] = 45;
        }
        await finishRoundAndMaybeMatch(
          room,
          round,
          {
            ...pub,
            impostorGuessedWord: guess.clean,
            reveal: {
              secretWord,
              impostorHint: String(secret.impostorHint || ''),
              impostorIds,
              voteCounts: pub.voteCounts || {},
              votesByUser: pub.votesByUser || {},
              outcome: 'IMPOSTOR_WORD_STEAL',
            },
          },
          '¡Robo épico del impostor!',
          `Descubierto, pero adivinó "${secretWord}" en el último segundo.`,
          delta,
          impostorIds,
          mvpDelta
        );
      } else {
        const crewIds = players.filter((p) => !impostorIds.includes(p.player.userId)).map((p) => p.player.userId);
        for (const cid of crewIds) {
          delta[cid] = 135;
          mvpDelta[cid] = 30;
        }
        await finishRoundAndMaybeMatch(
          room,
          round,
          {
            ...pub,
            impostorGuessedWord: guess.clean,
            reveal: {
              secretWord,
              impostorHint: String(secret.impostorHint || ''),
              impostorIds,
              voteCounts: pub.voteCounts || {},
              votesByUser: pub.votesByUser || {},
              outcome: 'CREW_CAUGHT_WIN',
            },
          },
          '¡El grupo gana la ronda!',
          `El impostor falló con "${guess.clean}". La palabra era "${secretWord}".`,
          delta,
          crewIds,
          mvpDelta
        );
      }
      return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
    }
  }

  // ---- JUEGO 2: DIBUJA Y ADIVINA ----
  if (round.gameType === 'DRAW_GUESS') {
    const drawerId = String(secret.drawerId || pub.drawerId || '');
    if (action.type === 'DRAW_SYNC') {
      if (userId !== drawerId) throw new Error('Solo quien dibuja puede modificar el lienzo.');
      const curStrokes = roundStrokesCache.get(round.id) || (pub.strokes as PartyDrawStroke[]) || [];
      let nextStrokes = [...curStrokes];
      if (action.drawAction === 'clear') {
        nextStrokes = [];
      } else if (action.drawAction === 'undo') {
        nextStrokes.pop();
      } else if (Array.isArray(action.strokes)) {
        for (const st of action.strokes.slice(-8)) {
          const idx = nextStrokes.findIndex((s) => s.strokeId === st.strokeId);
          if (idx >= 0) nextStrokes[idx] = st;
          else nextStrokes.push(st);
        }
        if (nextStrokes.length > 220) nextStrokes = nextStrokes.slice(-220);
      }
      roundStrokesCache.set(round.id, nextStrokes);
      await db
        .update(partyRounds)
        .set({ publicStateJson: { ...pub, strokes: nextStrokes } })
        .where(eq(partyRounds.id, round.id));
      broadcastToRoom(`party:${roomId}`, {
        type: 'party:draw_sync',
        payload: { roomId, roundId: round.id, drawAction: action.drawAction, strokes: nextStrokes },
      });
      return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
    }

    if (action.type === 'GUESS') {
      if (userId === drawerId) throw new Error('Quien dibuja no puede enviar respuestas.');
      if (!checkRateLimit(guessRateWindow, `${roomId}:${userId}`, 6, 4000)) {
        throw new Error('Espera un momento antes de volver a intentar.');
      }
      const guessedUserIds = [...((pub.guessedUserIds as string[]) || [])];
      if (guessedUserIds.includes(userId)) {
        return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
      }
      const clean = sanitizePartyText(action.guess || '', 60);
      if (!clean.ok) throw new Error('Escribe tu respuesta.');

      const aliases = (secret.aliases as string[]) || [String(secret.secretWord || '')];
      const matched = isAcceptedAnswer(clean.clean, aliases);
      if (!matched) {
        return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
      }

      const endsMs = round.endsAt ? new Date(round.endsAt).getTime() : Date.now() + 20000;
      const totalMs = Math.max(1000, room.roundDurationSec * 1000);
      const ratio = Math.max(0.25, Math.min(1, (endsMs - Date.now()) / totalMs));
      const pts = Math.round(60 + 90 * ratio);

      await db
        .insert(partyRoundSubmissions)
        .values({
          roundId: round.id,
          roomId,
          userId,
          submissionType: 'GUESS',
          turnKey: 'draw-guess',
          payloadJson: { matched: true },
          isCorrect: true,
          pointsAwarded: pts,
        })
        .onConflictDoNothing();

      guessedUserIds.push(userId);
      const guessOrder = [
        ...((pub.guessOrder as Array<{ userId: string; displayName: string; points: number }>) || []),
        { userId, displayName: me.displayName || 'Jugador', points: pts },
      ];
      await db
        .update(partyRounds)
        .set({ publicStateJson: { ...pub, guessedUserIds, guessOrder } })
        .where(eq(partyRounds.id, round.id));

      await emitSystemChat(roomId, `¡${me.displayName} acertó el dibujo! (+${pts} pts)`, 'GUESS_CORRECT');

      const guessersCount = players.filter((p) => p.player.userId !== drawerId).length;
      if (guessedUserIds.length >= guessersCount) {
        const [refetchedRound] = await db.select().from(partyRounds).where(eq(partyRounds.id, round.id)).limit(1);
        if (refetchedRound) await resolveDrawGuessRound(room, refetchedRound);
      } else {
        await touchPartyRoomVersion(roomId);
        await broadcastPartyRoomRefresh(roomId);
      }
      return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
    }
  }

  // ---- JUEGOS 3 y 4: ADIVINA EL JUGADOR / ADIVINA EL PAÍS ----
  if (round.gameType === 'GUESS_PLAYER' || round.gameType === 'GUESS_COUNTRY') {
    if (action.type === 'GUESS') {
      if (!checkRateLimit(guessRateWindow, `${roomId}:${userId}`, 5, 4000)) {
        throw new Error('Espera un segundo entre intentos.');
      }
      const correctUserIds = [...((pub.correctUserIds as string[]) || [])];
      const answeredUserIds = [...((pub.answeredUserIds as string[]) || [])];
      const attemptCounts = { ...((pub.attemptCounts as Record<string, number>) || {}) };

      if (correctUserIds.includes(userId)) {
        return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
      }
      const usedAttempts = Number(attemptCounts[userId] || 0);
      if (usedAttempts >= 3) {
        throw new Error('Has agotado tus 3 intentos en esta ronda.');
      }

      const clean = sanitizePartyText(action.guess || '', 64);
      if (!clean.ok) throw new Error('Escribe o selecciona una respuesta.');

      const aliases = (secret.aliases as string[]) || [String(secret.answer || '')];
      const matched = isAcceptedAnswer(clean.clean, aliases);
      attemptCounts[userId] = usedAttempts + 1;

      if (!matched) {
        if (attemptCounts[userId] >= 3 && !answeredUserIds.includes(userId)) {
          answeredUserIds.push(userId);
        }
        await db
          .update(partyRounds)
          .set({ publicStateJson: { ...pub, attemptCounts, answeredUserIds } })
          .where(eq(partyRounds.id, round.id));
        if (answeredUserIds.length >= players.length) {
          const [refetchedRound] = await db.select().from(partyRounds).where(eq(partyRounds.id, round.id)).limit(1);
          if (refetchedRound) await resolveProgressiveClueRound(room, refetchedRound);
        } else {
          await touchPartyRoomVersion(roomId);
          await broadcastPartyRoomRefresh(roomId);
        }
        return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
      }

      const clueStep = Number(pub.clueStep || 1);
      const stepPointsMap: Record<number, number> = { 1: 180, 2: 145, 3: 115, 4: 85, 5: 60 };
      const pts = Math.max(45, (stepPointsMap[clueStep] || 60) - usedAttempts * 10);

      await db
        .insert(partyRoundSubmissions)
        .values({
          roundId: round.id,
          roomId,
          userId,
          submissionType: 'GUESS',
          turnKey: 'progressive-guess',
          payloadJson: { matched: true, clueStep },
          isCorrect: true,
          pointsAwarded: pts,
        })
        .onConflictDoNothing();

      correctUserIds.push(userId);
      if (!answeredUserIds.includes(userId)) answeredUserIds.push(userId);

      await db
        .update(partyRounds)
        .set({
          publicStateJson: { ...pub, attemptCounts, correctUserIds, answeredUserIds },
        })
        .where(eq(partyRounds.id, round.id));

      await emitSystemChat(roomId, `¡${me.displayName} acertó en la pista ${clueStep}! (+${pts} pts)`, 'GUESS_CORRECT');

      if (answeredUserIds.length >= players.length) {
        const [refetchedRound] = await db.select().from(partyRounds).where(eq(partyRounds.id, round.id)).limit(1);
        if (refetchedRound) await resolveProgressiveClueRound(room, refetchedRound);
      } else {
        await touchPartyRoomVersion(roomId);
        await broadcastPartyRoomRefresh(roomId);
      }
      return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
    }
  }

  // ---- JUEGO 5: QUIÉN ES MÁS PROBABLE ----
  if (round.gameType === 'MOST_LIKELY') {
    if (action.type === 'MOST_LIKELY_VOTE') {
      const targetId = String(action.targetUserId || '');
      if (!players.some((p) => p.player.userId === targetId)) {
        throw new Error('Selecciona a un jugador válido de la sala.');
      }
      await db
        .insert(partyRoundSubmissions)
        .values({
          roundId: round.id,
          roomId,
          userId,
          submissionType: 'VOTE',
          turnKey: 'most-likely',
          payloadJson: { targetUserId: targetId },
        })
        .onConflictDoNothing();

      const allVotes = await db
        .select()
        .from(partyRoundSubmissions)
        .where(and(eq(partyRoundSubmissions.roundId, round.id), eq(partyRoundSubmissions.submissionType, 'VOTE')));
      if (allVotes.length >= players.length) {
        await resolveMostLikelyRound(room, round);
      } else {
        await touchPartyRoomVersion(roomId);
        await broadcastPartyRoomRefresh(roomId);
      }
      return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
    }

    if (action.type === 'MOST_LIKELY_SKIP') {
      const skipIds = Array.from(new Set([...((pub.skipVoteUserIds as string[]) || []), userId]));
      if (skipIds.length > Math.floor(players.length / 2)) {
        const curPromptId = String(pub.promptId || '');
        const { item } = pickRandomItem(MOST_LIKELY_PROMPTS.filter((p) => p.id !== curPromptId));
        await db.delete(partyRoundSubmissions).where(eq(partyRoundSubmissions.roundId, round.id));
        const endsAt = new Date(Date.now() + 35000);
        await db
          .update(partyRounds)
          .set({
            publicStateJson: {
              ...pub,
              datasetId: item.id,
              promptId: item.id,
              category: item.category,
              promptText: item.text,
              skipVoteUserIds: [],
            },
            endsAt,
          })
          .where(eq(partyRounds.id, round.id));
        await db
          .update(partyRooms)
          .set({ phaseEndsAt: endsAt, updatedAt: new Date() })
          .where(eq(partyRooms.id, roomId));
        await emitSystemChat(roomId, 'Pregunta saltada por mayoría del grupo.');
      } else {
        await db
          .update(partyRounds)
          .set({ publicStateJson: { ...pub, skipVoteUserIds: skipIds } })
          .where(eq(partyRounds.id, round.id));
        await touchPartyRoomVersion(roomId);
      }
      await broadcastPartyRoomRefresh(roomId);
      return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
    }
  }

  // ---- JUEGO 6: VERDAD O MENTIRA ----
  if (round.gameType === 'TRUTH_OR_LIE') {
    const presenterId = String(secret.presenterId || pub.presenterId || '');
    if (action.type === 'TRUTH_OR_LIE_PRESENT') {
      if (room.phase !== 'PRESENTER_SETUP') throw new Error('Ya comenzó la votación.');
      if (userId !== presenterId) throw new Error('Solo el presentador elige la afirmación.');

      const mode = action.mode || 'CURIOSIDADES';
      let statementText = '';
      let isTrue = Boolean(action.isTrue);
      let explanation = '';
      let promptId: string | null = null;

      if (action.promptId) {
        const found = TRUTH_OR_LIE_PROMPTS.find((p) => p.id === action.promptId);
        if (!found) throw new Error('Afirmación rápida no encontrada.');
        statementText = found.statement;
        isTrue = found.isTrue;
        explanation = found.explanation;
        promptId = found.id;
      } else if (typeof action.statement === 'string' && action.statement.trim()) {
        const clean = sanitizePartyText(action.statement, 160);
        if (!clean.ok) throw new Error(clean.reason || 'Afirmación no válida.');
        statementText = clean.clean;
        explanation = isTrue
          ? `${me.displayName} confirmó que su afirmación era verdadera.`
          : `${me.displayName} confesó que se la había inventado.`;
      } else {
        const pool = TRUTH_OR_LIE_PROMPTS.filter((p) => p.mode === mode);
        const picked = (pool.length > 0 ? pool : TRUTH_OR_LIE_PROMPTS)[
          Math.floor(Math.random() * (pool.length > 0 ? pool.length : TRUTH_OR_LIE_PROMPTS.length))
        ];
        statementText = picked.statement;
        isTrue = picked.isTrue;
        explanation = picked.explanation;
        promptId = picked.id;
      }

      const votingEnds = new Date(Date.now() + 30000);
      await db
        .update(partyRounds)
        .set({
          publicStateJson: {
            ...pub,
            selectedMode: mode,
            statementText,
            promptId,
          },
          endsAt: votingEnds,
        })
        .where(eq(partyRounds.id, round.id));
      await db
        .update(partyRoundSecrets)
        .set({
          secretPayloadJson: {
            ...secret,
            isTrue,
            explanation,
          },
        })
        .where(eq(partyRoundSecrets.roundId, round.id));
      await db
        .update(partyRooms)
        .set({ phase: 'VOTING', phaseEndsAt: votingEnds, updatedAt: new Date() })
        .where(eq(partyRooms.id, roomId));
      await broadcastPartyRoomRefresh(roomId);
      return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
    }

    if (action.type === 'TRUTH_OR_LIE_VOTE') {
      if (room.phase !== 'VOTING') throw new Error('La votación no está abierta.');
      if (userId === presenterId) throw new Error('El presentador no vota su propia frase.');
      await db
        .insert(partyRoundSubmissions)
        .values({
          roundId: round.id,
          roomId,
          userId,
          submissionType: 'VOTE',
          turnKey: 'truth-or-lie',
          payloadJson: { isTrue: Boolean(action.isTrue) },
        })
        .onConflictDoNothing();

      const allVotes = await db
        .select()
        .from(partyRoundSubmissions)
        .where(and(eq(partyRoundSubmissions.roundId, round.id), eq(partyRoundSubmissions.submissionType, 'VOTE')));
      const votersNeeded = players.filter((p) => p.player.userId !== presenterId).length;
      if (allVotes.length >= votersNeeded) {
        await resolveTruthOrLieRound(room, round);
      } else {
        await touchPartyRoomVersion(roomId);
        await broadcastPartyRoomRefresh(roomId);
      }
      return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
    }
  }

  return getPartyRoomState(roomId, userId, { skipClockAdvance: true });
  });
}

export async function sendPartyChatMessage(userId: string, roomId: string, rawContent: string) {
  const [bundle, sanctions] = await Promise.all([
    getPartyRuntimeBundle(),
    assertUserCanAccessParty(userId),
  ]);
  if (!bundle.global.chatEnabled) {
    throw new Error('El chat de salas está desactivado temporalmente por administración.');
  }
  const chatMute = sanctions.find((s) => s.sanctionType === 'CHAT_MUTE');
  if (chatMute) {
    const exp = chatMute.expiresAt ? ` hasta ${chatMute.expiresAt.toLocaleString('es-ES')}` : '';
    throw new Error(`Tienes el chat silenciado${exp}. Motivo: ${chatMute.reason}`);
  }

  if (!checkRateLimit(chatRateWindow, `${roomId}:${userId}`, 5, 5000)) {
    throw new Error('Estás enviando mensajes demasiado rápido. Espera unos segundos.');
  }

  const sanitized = sanitizePartyText(rawContent, 240);
  if (!sanitized.ok) {
    throw new Error(sanitized.reason || 'Mensaje no válido.');
  }

  const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
  if (!room || room.status === 'CLOSED') throw new Error('Sala no encontrada.');

  const [member] = await db
    .select()
    .from(partyRoomPlayers)
    .where(and(eq(partyRoomPlayers.roomId, roomId), eq(partyRoomPlayers.userId, userId)))
    .limit(1);
  if (!member || member.status !== 'ACTIVE') {
    throw new Error('Debes estar dentro de la sala para enviar mensajes.');
  }

  const [uProf] = await db
    .select({ displayName: profiles.displayName })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);

  // Guard active games against accidental secret leaks or direct answers in room chat
  if (room.status === 'IN_GAME' && member.role !== 'SPECTATOR') {
    const [activeRound] = await db
      .select()
      .from(partyRounds)
      .where(and(eq(partyRounds.roomId, roomId), eq(partyRounds.status, 'ACTIVE')))
      .orderBy(desc(partyRounds.roundNumber))
      .limit(1);
    if (activeRound) {
      const [secRow] = await db
        .select()
        .from(partyRoundSecrets)
        .where(eq(partyRoundSecrets.roundId, activeRound.id))
        .limit(1);
      const sec = (secRow?.secretPayloadJson || {}) as {
        drawerId?: string;
        secretWord?: string;
        answer?: string;
        aliases?: string[];
      };

      if (activeRound.gameType === 'DRAW_GUESS') {
        if (sec.drawerId === userId) {
          if (isAcceptedAnswer(sanitized.clean, sec.aliases || [sec.secretWord || ''])) {
            throw new Error('No puedes escribir la palabra secreta en el chat mientras dibujas.');
          }
        } else if (isAcceptedAnswer(sanitized.clean, sec.aliases || [sec.secretWord || ''])) {
          await submitPartyGameAction(userId, roomId, { type: 'GUESS', guess: sanitized.clean });
          return { interceptedAsGuess: true };
        }
      } else if (activeRound.gameType === 'GUESS_PLAYER' || activeRound.gameType === 'GUESS_COUNTRY') {
        if (isAcceptedAnswer(sanitized.clean, sec.aliases || [sec.answer || ''])) {
          await submitPartyGameAction(userId, roomId, { type: 'GUESS', guess: sanitized.clean });
          return { interceptedAsGuess: true };
        }
      } else if (activeRound.gameType === 'IMPOSTOR') {
        const normMsg = normalizeGuessText(sanitized.clean);
        const normWord = normalizeGuessText(sec.secretWord || '');
        if (normWord && normMsg.includes(normWord)) {
          throw new Error('No escribas la palabra secreta directamente en el chat.');
        }
      }
    }
  }

  const [inserted] = await db
    .insert(partyChatMessages)
    .values({
      roomId,
      senderId: userId,
      messageType: 'CHAT',
      content: sanitized.clean,
    })
    .returning();

  const item: PartyChatMessageItem = {
    id: inserted.id,
    roomId,
    senderId: userId,
    senderName: uProf?.displayName || 'Estudiante',
    messageType: 'CHAT',
    content: inserted.content,
    createdAt: inserted.createdAt.toISOString(),
  };

  broadcastToRoom(`party:${roomId}`, {
    type: 'party:chat',
    payload: { roomId, message: item },
  });

  return { interceptedAsGuess: false, message: item };
}

export async function createPartyReport(
  reporterId: string,
  input: {
    roomId?: string;
    targetUserId?: string;
    targetType: 'USER' | 'PROMPT' | 'MESSAGE';
    promptRef?: string;
    reason: string;
    details?: string;
  }
) {
  const cleanReason = sanitizePartyText(input.reason, 120);
  if (!cleanReason.ok) throw new Error('Indica el motivo del reporte.');
  const cleanDetails = sanitizePartyText(input.details || '', 400).clean || '';

  const [report] = await db
    .insert(partyReports)
    .values({
      roomId: input.roomId || null,
      reporterId,
      targetUserId: input.targetUserId || null,
      targetType: input.targetType,
      promptRef: input.promptRef || null,
      reason: cleanReason.clean,
      details: cleanDetails,
    })
    .returning();

  broadcastToPartyAdmin({
    type: 'party:admin_update',
    payload: { scope: 'moderation', reportId: report.id, roomId: input.roomId || null },
  });

  return report;
}

export async function getPartyRoomState(
  roomId: string,
  viewerId: string,
  opts?: { skipClockAdvance?: boolean }
): Promise<PartyRoomStateResponse> {
  if (!opts?.skipClockAdvance) {
    await advancePartyRoomClockIfNeeded(roomId);
  }

  const [room] = await db.select().from(partyRooms).where(eq(partyRooms.id, roomId)).limit(1);
  if (!room) throw new Error('Sala Party no encontrada.');

  const memberRows = await db
    .select({
      player: partyRoomPlayers,
      displayName: profiles.displayName,
      username: profiles.username,
      level: profiles.level,
      rankTitle: profiles.rankTitle,
      avatarConfigJson: partyPlayerProfiles.avatarConfigJson,
    })
    .from(partyRoomPlayers)
    .innerJoin(profiles, eq(partyRoomPlayers.userId, profiles.id))
    .leftJoin(partyPlayerProfiles, eq(partyRoomPlayers.userId, partyPlayerProfiles.userId))
    .where(
      and(
        eq(partyRoomPlayers.roomId, roomId),
        inArray(partyRoomPlayers.status, ['ACTIVE', 'DISCONNECTED'])
      )
    );

  const viewerMembership = memberRows.find((m) => m.player.userId === viewerId);
  if (!viewerMembership && room.visibility !== 'PUBLIC') {
    throw new Error('No tienes acceso a esta sala privada.');
  }

  const onlineWsIds = new Set(getRoomOnlineUserIds(`party:${roomId}`));
  const toPlayerSummary = (row: (typeof memberRows)[number]): PartyPlayerSummary => ({
    userId: row.player.userId,
    displayName: row.displayName || 'Estudiante',
    username: row.username,
    level: row.level,
    rankTitle: row.rankTitle,
    role: row.player.role as PartyPlayerRole,
    status: row.player.status as PartyPlayerSummary['status'],
    isReady: row.player.isReady,
    isConnected: row.player.isConnected || onlineWsIds.has(row.player.userId),
    score: row.player.score,
    roundWins: row.player.roundWins,
    mvpScore: row.player.mvpScore,
    mutedByMod: row.player.mutedByMod,
    avatarConfig: parseAvatarConfig(row.avatarConfigJson),
    statsJson: row.player.statsJson,
  });

  const players = memberRows
    .filter((m) => m.player.role !== 'SPECTATOR')
    .map(toPlayerSummary)
    .sort((a, b) => b.score - a.score || a.displayName.localeCompare(b.displayName));

  const spectators = memberRows
    .filter((m) => m.player.role === 'SPECTATOR')
    .map(toPlayerSummary);

  const hostEntry = memberRows.find((m) => m.player.userId === room.hostId);

  const blockMeta = getRoomBlockSettings(room.settingsJson);
  const roomSummary: PartyRoomSummary = {
    id: room.id,
    code: room.code,
    name: room.name,
    visibility: room.visibility as PartyVisibility,
    status: room.status as PartyRoomSummary['status'],
    hostId: room.hostId,
    hostName: hostEntry?.displayName || 'Anfitrión',
    maxPlayers: room.maxPlayers,
    minPlayers: room.minPlayers,
    allowSpectators: room.allowSpectators,
    autoStart: room.autoStart,
    voteNextGame: room.voteNextGame,
    voiceEnabled: room.voiceEnabled,
    selectedGames: (room.selectedGames || []).filter(isValidPartyGameType),
    currentGame: isValidPartyGameType(room.currentGame) ? room.currentGame : null,
    roundDurationSec: room.roundDurationSec,
    targetScore: room.targetScore,
    totalRounds: room.totalRounds,
    currentRound: room.currentRound,
    roundsPerGame: blockMeta.roundsPerGame,
    currentGameRound: blockMeta.currentGameRound,
    gameBlockNumber: blockMeta.gameBlockNumber,
    phase: room.phase,
    phaseEndsAt: room.phaseEndsAt ? room.phaseEndsAt.toISOString() : null,
    playerCount: players.length,
    spectatorCount: spectators.length,
    stateVersion: Number(room.stateVersion || 1),
    createdAt: room.createdAt.toISOString(),
    updatedAt: room.updatedAt.toISOString(),
  };

  // Fetch active or latest round safely projected per viewer
  let activeRoundView: PartyRoundPublicView | null = null;
  if (room.status === 'IN_GAME' || room.status === 'ROUND_RESULTS') {
    const [latestRound] = await db
      .select()
      .from(partyRounds)
      .where(eq(partyRounds.roomId, roomId))
      .orderBy(desc(partyRounds.roundNumber))
      .limit(1);

    if (latestRound) {
      const [secRow] = await db
        .select()
        .from(partyRoundSecrets)
        .where(eq(partyRoundSecrets.roundId, latestRound.id))
        .limit(1);
      const sec = (secRow?.secretPayloadJson || {}) as Record<string, unknown>;
      const pub = (latestRound.publicStateJson || {}) as Record<string, unknown>;

      const submissions = await db
        .select()
        .from(partyRoundSubmissions)
        .where(eq(partyRoundSubmissions.roundId, latestRound.id));

      const viewerSecret: PartyRoundPublicView['viewerSecret'] = {};
      if (!viewerMembership || viewerMembership.player.role === 'SPECTATOR') {
        viewerSecret.role = 'SPECTATOR';
      }

      const gameType = latestRound.gameType as PartyGameType;
      activeRoundView = {
        roundId: latestRound.id,
        roundNumber: latestRound.roundNumber,
        gameType,
        status: latestRound.status as PartyRoundPublicView['status'],
        phase: room.phase,
        startedAt: latestRound.startedAt.toISOString(),
        endsAt: latestRound.endsAt ? latestRound.endsAt.toISOString() : null,
        phaseEndsAt: room.phaseEndsAt ? room.phaseEndsAt.toISOString() : null,
        viewerSecret,
        roundResults: pub.roundResults as PartyRoundPublicView['roundResults'],
      };

      if (gameType === 'IMPOSTOR') {
        const impostorIds = (sec.impostorIds as string[]) || [];
        const isImpostor = impostorIds.includes(viewerId);
        if (viewerMembership && viewerMembership.player.role !== 'SPECTATOR') {
          viewerSecret.role = isImpostor ? 'IMPOSTOR' : 'CREW';
          if (isImpostor) {
            viewerSecret.impostorHint = String(sec.impostorHint || '');
            viewerSecret.secretWord = null;
          } else {
            viewerSecret.secretWord = String(sec.secretWord || '');
            viewerSecret.impostorHint = null;
          }
        }
        const turnOrder = (pub.turnOrder as string[]) || [];
        const curIdx = Number(pub.currentTurnIndex || 0);
        const votesCastUserIds = submissions
          .filter((s) => s.submissionType === 'VOTE')
          .map((s) => s.userId);

        activeRoundView.impostorState = {
          category: String(pub.category || ''),
          impostorCount: Number(pub.impostorCount || 1),
          turnOrder,
          currentTurnIndex: curIdx,
          currentTurnUserId: turnOrder[curIdx] || null,
          lap: Number(pub.lap || 1),
          maxLaps: Number(pub.maxLaps || 2),
          clues: (pub.clues as PartyRoundPublicView['impostorState'] extends infer T ? T extends { clues: infer C } ? C : never : never) || [],
          votesCastUserIds,
          earlyVoteUserIds: (pub.earlyVoteUserIds as string[]) || [],
          caughtImpostorIds: pub.caughtImpostorIds as string[] | undefined,
          impostorGuessedWord: pub.impostorGuessedWord as string | undefined,
          reveal:
            latestRound.status !== 'ACTIVE'
              ? (pub.reveal as NonNullable<PartyRoundPublicView['impostorState']>['reveal'])
              : undefined,
        };
      } else if (gameType === 'DRAW_GUESS') {
        const drawerId = String(pub.drawerId || sec.drawerId || '');
        if (viewerId === drawerId) {
          viewerSecret.role = 'DRAWER';
          viewerSecret.secretWord = String(sec.secretWord || '');
        }
        const cachedStrokes = roundStrokesCache.get(latestRound.id);
        activeRoundView.drawState = {
          drawerId,
          drawerName: String(pub.drawerName || 'Artista'),
          category: String(pub.category || ''),
          wordLength: Number(pub.wordLength || 0),
          wordPattern: String(pub.wordPattern || ''),
          guessedUserIds: (pub.guessedUserIds as string[]) || [],
          guessOrder: (pub.guessOrder as Array<{ userId: string; displayName: string; points: number }>) || [],
          strokes: cachedStrokes || (pub.strokes as PartyDrawStroke[]) || [],
          revealWord: latestRound.status !== 'ACTIVE' ? String(pub.revealWord || sec.secretWord || '') : undefined,
        };
      } else if (gameType === 'GUESS_PLAYER' || gameType === 'GUESS_COUNTRY') {
        const clueStep = Number(pub.clueStep || 1);
        const stepPointsMap: Record<number, number> = { 1: 180, 2: 145, 3: 115, 4: 85, 5: 60 };
        activeRoundView.progressiveState = {
          mode: gameType,
          clueStep,
          maxClues: Number(pub.maxClues || 5),
          revealedClues: (pub.revealedClues as Array<{ label: string; value: string }>) || [],
          flagIso2: pub.flagIso2 as string | undefined,
          countryColors: pub.countryColors as string[] | undefined,
          options: (pub.options as string[]) || [],
          potentialPoints: stepPointsMap[clueStep] || 60,
          answeredUserIds: (pub.answeredUserIds as string[]) || [],
          correctUserIds: (pub.correctUserIds as string[]) || [],
          attemptCounts: (pub.attemptCounts as Record<string, number>) || {},
          reveal:
            latestRound.status !== 'ACTIVE'
              ? (pub.reveal as NonNullable<PartyRoundPublicView['progressiveState']>['reveal'])
              : undefined,
        };
      } else if (gameType === 'MOST_LIKELY') {
        const votesCastUserIds = submissions
          .filter((s) => s.submissionType === 'VOTE')
          .map((s) => s.userId);
        activeRoundView.mostLikelyState = {
          promptId: String(pub.promptId || ''),
          category: String(pub.category || ''),
          promptText: String(pub.promptText || ''),
          votesCastUserIds,
          skipVoteUserIds: (pub.skipVoteUserIds as string[]) || [],
          reveal:
            latestRound.status !== 'ACTIVE'
              ? (pub.reveal as NonNullable<PartyRoundPublicView['mostLikelyState']>['reveal'])
              : undefined,
        };
      } else if (gameType === 'TRUTH_OR_LIE') {
        const presenterId = String(pub.presenterId || sec.presenterId || '');
        if (viewerId === presenterId) {
          viewerSecret.role = 'PRESENTER';
          viewerSecret.isTrueSecret = Boolean(sec.isTrue);
        }
        const votesCastUserIds = submissions
          .filter((s) => s.submissionType === 'VOTE')
          .map((s) => s.userId);
        activeRoundView.truthOrLieState = {
          presenterId,
          presenterName: String(pub.presenterName || 'Presentador'),
          selectedMode: (pub.selectedMode as NonNullable<PartyRoundPublicView['truthOrLieState']>['selectedMode']) || 'CURIOSIDADES',
          statementText: (pub.statementText as string | null) || null,
          promptId: (pub.promptId as string | null) || null,
          votesCastUserIds,
          skipRequestedUserIds: (pub.skipRequestedUserIds as string[]) || [],
          reveal:
            latestRound.status !== 'ACTIVE'
              ? (pub.reveal as NonNullable<PartyRoundPublicView['truthOrLieState']>['reveal'])
              : undefined,
        };
      }

      if (room.status === 'ROUND_RESULTS' && room.phase === 'GAME_VOTE' && room.voteNextGame) {
        const gameVoteSubs = submissions.filter((s) => s.submissionType === 'GAME_VOTE');
        const votesByUser: Record<string, PartyGameType> = {};
        const counts: Record<string, number> = {};
        for (const s of gameVoteSubs) {
          const g = (s.payloadJson as { gameType?: PartyGameType })?.gameType;
          if (g && isValidPartyGameType(g)) {
            votesByUser[s.userId] = g;
            counts[g] = (counts[g] || 0) + 1;
          }
        }
        const topVote = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] as
          | PartyGameType
          | undefined;
        let voteOptions = roomSummary.selectedGames;
        if (voteOptions.length < 2) {
          const bundle = await getPartyRuntimeBundle();
          const allEnabled = bundle.games.filter((g) => g.isEnabled).map((g) => g.gameType);
          if (allEnabled.length >= 2) voteOptions = allEnabled;
        }
        activeRoundView.nextGameVotes = {
          options: voteOptions,
          votesByUser,
          winningGame: topVote || null,
        };
      }
    }
  }

  const chatRows = await db
    .select({
      msg: partyChatMessages,
      senderName: profiles.displayName,
    })
    .from(partyChatMessages)
    .leftJoin(profiles, eq(partyChatMessages.senderId, profiles.id))
    .where(and(eq(partyChatMessages.roomId, roomId), eq(partyChatMessages.isDeleted, false)))
    .orderBy(desc(partyChatMessages.createdAt))
    .limit(50);

  const chatMessages: PartyChatMessageItem[] = chatRows.reverse().map((r) => ({
    id: r.msg.id,
    roomId: r.msg.roomId,
    senderId: r.msg.senderId,
    senderName: r.msg.senderId ? r.senderName || 'Estudiante' : 'MyStudent Party',
    messageType: r.msg.messageType as PartyChatMessageItem['messageType'],
    content: r.msg.content,
    createdAt: r.msg.createdAt.toISOString(),
  }));

  return {
    room: roomSummary,
    myUserId: viewerId,
    myRole: (viewerMembership?.player.role as PartyPlayerRole) || 'SPECTATOR',
    players,
    spectators,
    activeRound: activeRoundView,
    chatMessages,
    matchSummary: (room.matchSummaryJson as PartyMatchSummary | null) || null,
    voicePeers: getRoomVoicePeersList(`party:${roomId}`),
  };
}

export function handleRealtimeDrawStroke(
  roundId: string,
  stroke: PartyDrawStroke,
  action: 'stroke' | 'undo' | 'clear' = 'stroke'
) {
  const cur = roundStrokesCache.get(roundId) || [];
  let next = [...cur];
  if (action === 'clear') {
    next = [];
  } else if (action === 'undo') {
    next.pop();
  } else {
    const idx = next.findIndex((s) => s.strokeId === stroke.strokeId);
    if (idx >= 0) next[idx] = stroke;
    else next.push(stroke);
    if (next.length > 220) next = next.slice(-220);
  }
  roundStrokesCache.set(roundId, next);
}
