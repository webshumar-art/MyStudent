import { Router } from 'express';
import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  gameMatchHistory,
  gamePlayerLoadouts,
  gameStats,
  profiles,
  storeItems,
  userInventory,
} from '../db/schema.ts';
import { requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import {
  DEFAULT_GAME_APPEARANCE,
  GAME_COSMETICS_CATALOG,
  sanitizeAppearance,
} from '../games/hideAndSeek/cosmetics.ts';
import { HIDE_SEEK_DEFAULT_MAP_ID, HIDE_SEEK_MAP_LIST } from '../games/hideAndSeek/maps.ts';
import { isHideSeekMapId } from '../games/hideAndSeek/protocol.ts';
import { calculateLevelInfo, ensureStructuralCatalogs } from '../services/gamification.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

router.get('/catalog', async (req: AuthRequest, res) => {
  try {
    await ensureStructuralCatalogs();
    const userId = req.profile!.id;
    const gameSlugs = GAME_COSMETICS_CATALOG.map((item) => item.slug);
    const [dbStoreItems, inventory] = await Promise.all([
      db.select().from(storeItems).where(inArray(storeItems.slug, gameSlugs)),
      db.select({ itemId: userInventory.itemId }).from(userInventory).where(eq(userInventory.userId, userId)),
    ]);

    const ownedIds = new Set(inventory.map((row) => row.itemId));
    const storeBySlug = new Map(dbStoreItems.map((row) => [row.slug, row]));
    const level = calculateLevelInfo(req.profile!.xp).level;

    res.json({
      maps: HIDE_SEEK_MAP_LIST.map((map) => ({
        id: map.id,
        name: map.name,
        subtitle: map.subtitle,
        description: map.description,
        ambiance: map.ambiance,
        accentColor: map.accentColor,
        propsCatalog: map.propsCatalog,
      })),
      cosmetics: GAME_COSMETICS_CATALOG.map((item) => {
        const storeItem = storeBySlug.get(item.slug);
        return {
          ...item,
          storeItemId: storeItem?.id ?? null,
          owned: storeItem ? ownedIds.has(storeItem.id) : false,
          levelMet: level >= item.minLevel,
        };
      }),
    });
  } catch (error) {
    console.error('GET /games/catalog error:', error);
    res.status(500).json({ error: 'No se pudo cargar el catálogo de juegos.' });
  }
});

router.get('/profile', async (req: AuthRequest, res) => {
  try {
    await ensureStructuralCatalogs();
    const userId = req.profile!.id;
    const gameSlugs = GAME_COSMETICS_CATALOG.map((item) => item.slug);

    const [[loadout], [stats], [freshProfile], dbStoreItems, inventory, recentMatches] = await Promise.all([
      db.select().from(gamePlayerLoadouts).where(eq(gamePlayerLoadouts.userId, userId)).limit(1),
      db.select().from(gameStats).where(eq(gameStats.userId, userId)).limit(1),
      db
        .select({
          id: profiles.id,
          displayName: profiles.displayName,
          xp: profiles.xp,
          level: profiles.level,
          rankTitle: profiles.rankTitle,
          studyCoins: profiles.studyCoins,
        })
        .from(profiles)
        .where(eq(profiles.id, userId))
        .limit(1),
      db.select().from(storeItems).where(inArray(storeItems.slug, gameSlugs)),
      db.select({ itemId: userInventory.itemId }).from(userInventory).where(eq(userInventory.userId, userId)),
      db.select().from(gameMatchHistory).orderBy(desc(gameMatchHistory.createdAt)).limit(15),
    ]);

    const ownedIds = new Set(inventory.map((row) => row.itemId));
    const ownedSlugs = dbStoreItems.filter((item) => ownedIds.has(item.id)).map((item) => item.slug);
    const ownedSlugSet = new Set(ownedSlugs);
    const levelInfo = calculateLevelInfo(freshProfile?.xp ?? req.profile!.xp);

    const appearance = sanitizeAppearance(
      loadout
        ? {
            primaryColor: loadout.primaryColor,
            secondaryColor: loadout.secondaryColor,
            hairColor: loadout.hairColor,
            skinColor: loadout.skinColor,
            hatSlug: loadout.hatSlug,
            accessorySlug: loadout.accessorySlug,
            trailSlug: loadout.trailSlug,
            celebrationSlug: loadout.celebrationSlug,
          }
        : DEFAULT_GAME_APPEARANCE,
      ownedSlugSet
    );

    const myRecentMatches = recentMatches.filter((m) =>
      Array.isArray(m.resultsJson) && m.resultsJson.some((entry) => entry.profileId === userId)
    );

    res.json({
      progression: {
        xp: freshProfile?.xp ?? req.profile!.xp,
        level: levelInfo.level,
        rankTitle: levelInfo.rankTitle,
        progressPercent: levelInfo.progressPercent,
        studyCoins: freshProfile?.studyCoins ?? req.profile!.studyCoins,
      },
      appearance,
      preferences: {
        preferredMapId: isHideSeekMapId(loadout?.preferredMapId)
          ? loadout!.preferredMapId
          : HIDE_SEEK_DEFAULT_MAP_ID,
        lowSpecLobby: loadout?.lowSpecLobby ?? false,
        soundEnabled: loadout?.soundEnabled ?? true,
      },
      ownedCosmeticSlugs: ownedSlugs,
      stats: {
        matchesPlayed: stats?.matchesPlayed ?? 0,
        matchesWon: stats?.matchesWon ?? 0,
        seekerWins: stats?.seekerWins ?? 0,
        hiderWins: stats?.hiderWins ?? 0,
        propHuntWins: stats?.propHuntWins ?? 0,
        capturesCount: stats?.capturesCount ?? 0,
        totalScore: stats?.totalScore ?? 0,
      },
      recentMatches: myRecentMatches.slice(0, 8),
    });
  } catch (error) {
    console.error('GET /games/profile error:', error);
    res.status(500).json({ error: 'No se pudo cargar tu perfil de jugador.' });
  }
});

router.put('/loadout', async (req: AuthRequest, res) => {
  try {
    await ensureStructuralCatalogs();
    const userId = req.profile!.id;
    const gameSlugs = GAME_COSMETICS_CATALOG.map((item) => item.slug);
    const [dbStoreItems, inventory] = await Promise.all([
      db.select().from(storeItems).where(inArray(storeItems.slug, gameSlugs)),
      db.select({ itemId: userInventory.itemId }).from(userInventory).where(eq(userInventory.userId, userId)),
    ]);

    const ownedIds = new Set(inventory.map((row) => row.itemId));
    const ownedSlugSet = new Set(dbStoreItems.filter((item) => ownedIds.has(item.id)).map((item) => item.slug));

    const body = (req.body || {}) as Record<string, unknown>;
    const sanitized = sanitizeAppearance(
      {
        primaryColor: typeof body.primaryColor === 'string' ? body.primaryColor : undefined,
        secondaryColor: typeof body.secondaryColor === 'string' ? body.secondaryColor : undefined,
        hairColor: typeof body.hairColor === 'string' ? body.hairColor : undefined,
        skinColor: typeof body.skinColor === 'string' ? body.skinColor : undefined,
        hatSlug: typeof body.hatSlug === 'string' ? body.hatSlug : null,
        accessorySlug: typeof body.accessorySlug === 'string' ? body.accessorySlug : null,
        trailSlug: typeof body.trailSlug === 'string' ? body.trailSlug : null,
        celebrationSlug: typeof body.celebrationSlug === 'string' ? body.celebrationSlug : null,
      },
      ownedSlugSet
    );

    const preferredMapId = isHideSeekMapId(body.preferredMapId)
      ? body.preferredMapId
      : HIDE_SEEK_DEFAULT_MAP_ID;
    const lowSpecLobby = Boolean(body.lowSpecLobby);
    const soundEnabled = body.soundEnabled === undefined ? true : Boolean(body.soundEnabled);

    await db
      .insert(gamePlayerLoadouts)
      .values({
        userId,
        ...sanitized,
        preferredMapId,
        lowSpecLobby,
        soundEnabled,
      })
      .onConflictDoUpdate({
        target: gamePlayerLoadouts.userId,
        set: {
          ...sanitized,
          preferredMapId,
          lowSpecLobby,
          soundEnabled,
          updatedAt: new Date(),
        },
      });

    res.json({
      appearance: sanitized,
      preferences: {
        preferredMapId,
        lowSpecLobby,
        soundEnabled,
      },
    });
  } catch (error) {
    console.error('PUT /games/loadout error:', error);
    res.status(500).json({ error: 'No se pudo guardar tu personalización.' });
  }
});

export default router;
