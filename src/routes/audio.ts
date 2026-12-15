import { Router } from 'express';
import { asc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  audioPlaylists,
  audioPlaylistTracks,
  audioTracks,
  userAudioPreferences,
  type SavedAudioPresetItem,
} from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { isAudioSchemaReady } from '../services/audio/audioSchema.ts';
import {
  BUILTIN_AUDIO_PLAYLISTS,
  BUILTIN_AUDIO_TRACKS,
  ensureAudioCatalogSeeded,
} from '../services/audio/catalogSeed.ts';

const router = Router();
router.use(requireAuth);
const requireAdmin = requireRole(['ADMIN']);

const VALID_EQ_PRESETS = new Set(['balanced', 'warm', 'clarity', 'deep']);

const DEFAULT_PREFS = {
  musicVolume: 45,
  masterAmbientVolume: 80,
  eqPreset: 'balanced' as const,
  sfxEnabled: true,
  sfxVolume: 40,
  autoSyncPomodoro: false,
  voiceCoexistenceMode: 'DUCK' as const,
  shuffleEnabled: false,
  repeatMode: 'ALL' as const,
  lastTrackSlug: 'lofi-midnight-campus',
  lastPlaylistSlug: 'focus-session',
  ambientMixJson: {} as Record<string, number>,
  savedPresetsJson: [] as SavedAudioPresetItem[],
};

let studioColumnsEnsured = false;

async function ensureAudioStudioColumns(): Promise<void> {
  if (studioColumnsEnsured) return;
  try {
    await db.execute(sql`
      ALTER TABLE IF EXISTS public.user_audio_preferences
        ADD COLUMN IF NOT EXISTS master_ambient_volume integer NOT NULL DEFAULT 80,
        ADD COLUMN IF NOT EXISTS eq_preset text NOT NULL DEFAULT 'balanced',
        ADD COLUMN IF NOT EXISTS saved_presets_json jsonb NOT NULL DEFAULT '[]'::jsonb
    `);
    studioColumnsEnsured = true;
  } catch {
    // Non-fatal: fallback gracefully if permissions differ
  }
}

function sanitizeAudioSlug(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function sanitizeAmbientMix(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries: Array<[string, number]> = [];
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 24)) {
    const key = String(k).slice(0, 48);
    const val = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
    if (val > 0 && key) entries.push([key, val]);
  }
  return Object.fromEntries(entries);
}

function sanitizeSavedPreset(raw: unknown): SavedAudioPresetItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const name = String(r.name || '').trim().slice(0, 60);
  if (!name) return null;
  const eqRaw = String(r.eqPreset || 'balanced');
  const eqPreset = VALID_EQ_PRESETS.has(eqRaw)
    ? (eqRaw as SavedAudioPresetItem['eqPreset'])
    : 'balanced';

  return {
    id:
      String(r.id || '')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 50) || `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    icon: String(r.icon || 'headphones').slice(0, 32),
    trackSlug: typeof r.trackSlug === 'string' && r.trackSlug ? r.trackSlug.slice(0, 100) : null,
    playlistSlug:
      typeof r.playlistSlug === 'string' && r.playlistSlug ? r.playlistSlug.slice(0, 100) : null,
    musicVolume: Math.max(0, Math.min(100, Math.round(Number(r.musicVolume ?? 45)))),
    masterAmbientVolume: Math.max(0, Math.min(100, Math.round(Number(r.masterAmbientVolume ?? 80)))),
    eqPreset,
    ambientMix: sanitizeAmbientMix(r.ambientMix),
    createdAt:
      typeof r.createdAt === 'string' && r.createdAt
        ? r.createdAt.slice(0, 40)
        : new Date().toISOString(),
  };
}

function sanitizeSavedPresetsList(raw: unknown): SavedAudioPresetItem[] {
  if (!Array.isArray(raw)) return [];
  const items: SavedAudioPresetItem[] = [];
  for (const item of raw.slice(0, 30)) {
    const clean = sanitizeSavedPreset(item);
    if (clean) items.push(clean);
  }
  return items;
}

router.get('/catalog', async (req: AuthRequest, res) => {
  try {
    const schemaReady = await ensureAudioCatalogSeeded();
    const userId = req.profile!.id;

    if (!schemaReady) {
      return res.json({
        schemaReady: false,
        tracks: BUILTIN_AUDIO_TRACKS,
        playlists: BUILTIN_AUDIO_PLAYLISTS,
        preferences: DEFAULT_PREFS,
      });
    }

    await ensureAudioStudioColumns();

    const [trackRows, playlistRows, plTrackRows, prefRows] = await Promise.all([
      db
        .select()
        .from(audioTracks)
        .where(eq(audioTracks.isActive, true))
        .orderBy(asc(audioTracks.displayOrder), asc(audioTracks.createdAt)),
      db
        .select()
        .from(audioPlaylists)
        .where(eq(audioPlaylists.isActive, true))
        .orderBy(asc(audioPlaylists.displayOrder)),
      db.select().from(audioPlaylistTracks).orderBy(asc(audioPlaylistTracks.position)),
      db
        .select()
        .from(userAudioPreferences)
        .where(eq(userAudioPreferences.userId, userId))
        .limit(1),
    ]);

    const tracks = trackRows.length > 0 ? trackRows : BUILTIN_AUDIO_TRACKS;
    const slugById = new Map(tracks.map((t) => [t.id, t.slug]));

    const playlists =
      playlistRows.length > 0
        ? playlistRows.map((pl) => ({
            ...pl,
            trackSlugs: plTrackRows
              .filter((pt) => pt.playlistId === pl.id)
              .map((pt) => slugById.get(pt.trackId))
              .filter((s): s is string => Boolean(s)),
          }))
        : BUILTIN_AUDIO_PLAYLISTS;

    const p = prefRows[0];
    const preferences = p
      ? {
          musicVolume: p.musicVolume,
          masterAmbientVolume: p.masterAmbientVolume ?? 80,
          eqPreset: VALID_EQ_PRESETS.has(p.eqPreset) ? p.eqPreset : 'balanced',
          sfxEnabled: p.sfxEnabled,
          sfxVolume: p.sfxVolume,
          autoSyncPomodoro: p.autoSyncPomodoro,
          voiceCoexistenceMode: p.voiceCoexistenceMode,
          shuffleEnabled: p.shuffleEnabled,
          repeatMode: p.repeatMode,
          lastTrackSlug: p.lastTrackSlug,
          lastPlaylistSlug: p.lastPlaylistSlug,
          ambientMixJson: p.ambientMixJson || {},
          savedPresetsJson: Array.isArray(p.savedPresetsJson) ? p.savedPresetsJson : [],
        }
      : DEFAULT_PREFS;

    res.json({
      schemaReady: true,
      tracks,
      playlists,
      preferences,
    });
  } catch (error) {
    console.error('GET /api/audio/catalog error:', error);
    res.json({
      schemaReady: false,
      tracks: BUILTIN_AUDIO_TRACKS,
      playlists: BUILTIN_AUDIO_PLAYLISTS,
      preferences: DEFAULT_PREFS,
    });
  }
});

router.put('/preferences', async (req: AuthRequest, res) => {
  try {
    const schemaReady = await isAudioSchemaReady();
    const userId = req.profile!.id;
    const b = req.body || {};

    const clamped = {
      musicVolume:
        b.musicVolume !== undefined
          ? Math.max(0, Math.min(100, Math.round(Number(b.musicVolume))))
          : undefined,
      masterAmbientVolume:
        b.masterAmbientVolume !== undefined
          ? Math.max(0, Math.min(100, Math.round(Number(b.masterAmbientVolume))))
          : undefined,
      eqPreset: VALID_EQ_PRESETS.has(String(b.eqPreset || ''))
        ? String(b.eqPreset)
        : undefined,
      sfxEnabled: b.sfxEnabled !== undefined ? Boolean(b.sfxEnabled) : undefined,
      sfxVolume:
        b.sfxVolume !== undefined
          ? Math.max(0, Math.min(100, Math.round(Number(b.sfxVolume))))
          : undefined,
      autoSyncPomodoro:
        b.autoSyncPomodoro !== undefined ? Boolean(b.autoSyncPomodoro) : undefined,
      voiceCoexistenceMode: ['DUCK', 'PAUSE', 'INDEPENDENT'].includes(
        String(b.voiceCoexistenceMode || '')
      )
        ? String(b.voiceCoexistenceMode)
        : undefined,
      shuffleEnabled: b.shuffleEnabled !== undefined ? Boolean(b.shuffleEnabled) : undefined,
      repeatMode: ['OFF', 'ONE', 'ALL'].includes(String(b.repeatMode || ''))
        ? String(b.repeatMode)
        : undefined,
      lastTrackSlug:
        typeof b.lastTrackSlug === 'string'
          ? b.lastTrackSlug.slice(0, 100)
          : b.lastTrackSlug === null
          ? null
          : undefined,
      lastPlaylistSlug:
        typeof b.lastPlaylistSlug === 'string'
          ? b.lastPlaylistSlug.slice(0, 100)
          : b.lastPlaylistSlug === null
          ? null
          : undefined,
      ambientMixJson:
        b.ambientMixJson && typeof b.ambientMixJson === 'object' && !Array.isArray(b.ambientMixJson)
          ? sanitizeAmbientMix(b.ambientMixJson)
          : undefined,
      savedPresetsJson:
        b.savedPresetsJson !== undefined
          ? sanitizeSavedPresetsList(b.savedPresetsJson)
          : undefined,
    };

    if (!schemaReady) {
      return res.json({
        persistedInDb: false,
        preferences: {
          ...DEFAULT_PREFS,
          ...Object.fromEntries(Object.entries(clamped).filter(([, v]) => v !== undefined)),
        },
      });
    }

    await ensureAudioStudioColumns();

    const [existing] = await db
      .select()
      .from(userAudioPreferences)
      .where(eq(userAudioPreferences.userId, userId))
      .limit(1);

    const nextValues = {
      musicVolume: clamped.musicVolume ?? existing?.musicVolume ?? DEFAULT_PREFS.musicVolume,
      masterAmbientVolume:
        clamped.masterAmbientVolume ??
        existing?.masterAmbientVolume ??
        DEFAULT_PREFS.masterAmbientVolume,
      eqPreset: clamped.eqPreset ?? existing?.eqPreset ?? DEFAULT_PREFS.eqPreset,
      sfxEnabled: clamped.sfxEnabled ?? existing?.sfxEnabled ?? DEFAULT_PREFS.sfxEnabled,
      sfxVolume: clamped.sfxVolume ?? existing?.sfxVolume ?? DEFAULT_PREFS.sfxVolume,
      autoSyncPomodoro:
        clamped.autoSyncPomodoro ?? existing?.autoSyncPomodoro ?? DEFAULT_PREFS.autoSyncPomodoro,
      voiceCoexistenceMode:
        clamped.voiceCoexistenceMode ??
        existing?.voiceCoexistenceMode ??
        DEFAULT_PREFS.voiceCoexistenceMode,
      shuffleEnabled:
        clamped.shuffleEnabled ?? existing?.shuffleEnabled ?? DEFAULT_PREFS.shuffleEnabled,
      repeatMode: clamped.repeatMode ?? existing?.repeatMode ?? DEFAULT_PREFS.repeatMode,
      lastTrackSlug:
        clamped.lastTrackSlug !== undefined
          ? clamped.lastTrackSlug
          : (existing?.lastTrackSlug ?? DEFAULT_PREFS.lastTrackSlug),
      lastPlaylistSlug:
        clamped.lastPlaylistSlug !== undefined
          ? clamped.lastPlaylistSlug
          : (existing?.lastPlaylistSlug ?? DEFAULT_PREFS.lastPlaylistSlug),
      ambientMixJson:
        clamped.ambientMixJson ?? existing?.ambientMixJson ?? DEFAULT_PREFS.ambientMixJson,
      savedPresetsJson:
        clamped.savedPresetsJson ?? existing?.savedPresetsJson ?? DEFAULT_PREFS.savedPresetsJson,
      updatedAt: new Date(),
    };

    const [saved] = await db
      .insert(userAudioPreferences)
      .values({ userId, ...nextValues })
      .onConflictDoUpdate({
        target: userAudioPreferences.userId,
        set: nextValues,
      })
      .returning();

    res.json({ persistedInDb: true, preferences: saved });
  } catch (error) {
    console.error('PUT /api/audio/preferences error:', error);
    res.status(500).json({ error: 'No se pudieron guardar tus preferencias de audio.' });
  }
});

router.post('/presets', async (req: AuthRequest, res) => {
  try {
    const clean = sanitizeSavedPreset(req.body);
    if (!clean) {
      return res.status(400).json({ error: 'Nombre de combinación inválido.' });
    }
    const schemaReady = await isAudioSchemaReady();
    if (!schemaReady) {
      return res.json({ persistedInDb: false, preset: clean });
    }
    await ensureAudioStudioColumns();
    const userId = req.profile!.id;

    const [existing] = await db
      .select()
      .from(userAudioPreferences)
      .where(eq(userAudioPreferences.userId, userId))
      .limit(1);

    const currentPresets = Array.isArray(existing?.savedPresetsJson)
      ? [...existing.savedPresetsJson]
      : [];
    const idx = currentPresets.findIndex((p) => p.id === clean.id);
    if (idx >= 0) {
      currentPresets[idx] = clean;
    } else {
      currentPresets.unshift(clean);
    }
    const trimmed = currentPresets.slice(0, 30);

    await db
      .insert(userAudioPreferences)
      .values({
        userId,
        ...DEFAULT_PREFS,
        ...(existing ? existing : {}),
        savedPresetsJson: trimmed,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userAudioPreferences.userId,
        set: { savedPresetsJson: trimmed, updatedAt: new Date() },
      });

    res.status(201).json({ persistedInDb: true, preset: clean, savedPresetsJson: trimmed });
  } catch (error) {
    console.error('POST /api/audio/presets error:', error);
    res.status(500).json({ error: 'No se pudo guardar la combinación.' });
  }
});

router.delete('/presets/:id', async (req: AuthRequest, res) => {
  try {
    const presetId = String(req.params.id || '');
    const schemaReady = await isAudioSchemaReady();
    if (!schemaReady) {
      return res.json({ persistedInDb: false, deletedId: presetId });
    }
    await ensureAudioStudioColumns();
    const userId = req.profile!.id;

    const [existing] = await db
      .select()
      .from(userAudioPreferences)
      .where(eq(userAudioPreferences.userId, userId))
      .limit(1);

    const currentPresets = Array.isArray(existing?.savedPresetsJson)
      ? existing.savedPresetsJson.filter((p) => p.id !== presetId)
      : [];

    if (existing) {
      await db
        .update(userAudioPreferences)
        .set({ savedPresetsJson: currentPresets, updatedAt: new Date() })
        .where(eq(userAudioPreferences.userId, userId));
    }

    res.json({ persistedInDb: true, deletedId: presetId, savedPresetsJson: currentPresets });
  } catch (error) {
    console.error('DELETE /api/audio/presets/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la combinación.' });
  }
});

router.post('/tracks/:slug/play', async (req: AuthRequest, res) => {
  try {
    const schemaReady = await isAudioSchemaReady();
    if (!schemaReady) return res.json({ ok: true });
    await db
      .update(audioTracks)
      .set({ playCount: sql`${audioTracks.playCount} + 1` })
      .where(eq(audioTracks.slug, String(req.params.slug)));
    res.json({ ok: true });
  } catch {
    res.json({ ok: true });
  }
});

// ==================== ADMIN AUDIO MANAGEMENT ====================

router.get('/admin/catalog', requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const schemaReady = await ensureAudioCatalogSeeded();
    if (!schemaReady) {
      return res.json({
        schemaReady: false,
        tracks: BUILTIN_AUDIO_TRACKS,
        playlists: BUILTIN_AUDIO_PLAYLISTS,
      });
    }

    const [tracks, playlists, ptRows] = await Promise.all([
      db.select().from(audioTracks).orderBy(asc(audioTracks.displayOrder), asc(audioTracks.createdAt)),
      db.select().from(audioPlaylists).orderBy(asc(audioPlaylists.displayOrder)),
      db.select().from(audioPlaylistTracks).orderBy(asc(audioPlaylistTracks.position)),
    ]);

    const slugById = new Map(tracks.map((t) => [t.id, t.slug]));
    res.json({
      schemaReady: true,
      tracks,
      playlists: playlists.map((pl) => ({
        ...pl,
        trackSlugs: ptRows
          .filter((pt) => pt.playlistId === pl.id)
          .map((pt) => slugById.get(pt.trackId))
          .filter((s): s is string => Boolean(s)),
      })),
    });
  } catch (error) {
    console.error('GET /api/audio/admin/catalog error:', error);
    res.status(500).json({ error: 'No se pudo cargar el catálogo de audio.' });
  }
});

router.post('/admin/tracks', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const schemaReady = await isAudioSchemaReady();
    if (!schemaReady) {
      return res.status(503).json({
        error: 'Ejecuta la migración SQL 0022 para gestionar pistas personalizadas en base de datos.',
      });
    }

    const title = String(req.body?.title || '').trim().slice(0, 120);
    const sourceUrl = String(req.body?.sourceUrl || '').trim().slice(0, 500);
    if (!title || !sourceUrl) {
      return res.status(400).json({ error: 'Título y URL de audio válidos son obligatorios.' });
    }
    if (
      !sourceUrl.startsWith('/audio/') &&
      !sourceUrl.startsWith('https://') &&
      !sourceUrl.startsWith('synth://')
    ) {
      return res
        .status(400)
        .json({ error: 'La URL de audio debe empezar por /audio/, https:// o synth://.' });
    }

    const baseSlug = sanitizeAudioSlug(String(req.body?.slug || title)) || `track-${Date.now()}`;
    const slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;

    const [created] = await db
      .insert(audioTracks)
      .values({
        slug,
        title,
        artist: String(req.body?.artist || 'MyStudent Sound Lab').trim().slice(0, 100),
        category: String(req.body?.category || 'Lo-fi').trim().slice(0, 40),
        sourceUrl,
        licenseType: String(req.body?.licenseType || 'ORIGINAL_PLATFORM').slice(0, 40),
        licenseNote: String(req.body?.licenseNote || 'Recurso verificado').slice(0, 240),
        durationSeconds: Math.max(5, Math.min(36000, Number(req.body?.durationSeconds || 240))),
        bpm: req.body?.bpm ? Number(req.body.bpm) : null,
        energyLevel: Math.max(1, Math.min(5, Number(req.body?.energyLevel || 2))),
        recommendedMode: ['study', 'focus', 'rest'].includes(String(req.body?.recommendedMode || ''))
          ? String(req.body.recommendedMode)
          : 'study',
        isActive: req.body?.isActive !== false,
        isFeatured: Boolean(req.body?.isFeatured),
        displayOrder: Number(req.body?.displayOrder || 50),
        createdBy: req.profile!.id,
      })
      .returning();

    res.status(201).json({ track: created });
  } catch (error) {
    console.error('POST /api/audio/admin/tracks error:', error);
    res.status(500).json({ error: 'No se pudo añadir la pista de audio.' });
  }
});

router.patch('/admin/tracks/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const schemaReady = await isAudioSchemaReady();
    if (!schemaReady) {
      return res.status(503).json({
        error: 'Ejecuta la migración SQL 0022 para editar pistas en base de datos.',
      });
    }

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (req.body?.title !== undefined) patch.title = String(req.body.title).trim().slice(0, 120);
    if (req.body?.artist !== undefined) patch.artist = String(req.body.artist).trim().slice(0, 100);
    if (req.body?.category !== undefined) patch.category = String(req.body.category).trim().slice(0, 40);
    if (req.body?.isActive !== undefined) patch.isActive = Boolean(req.body.isActive);
    if (req.body?.isFeatured !== undefined) patch.isFeatured = Boolean(req.body.isFeatured);
    if (req.body?.recommendedMode !== undefined) {
      patch.recommendedMode = String(req.body.recommendedMode).slice(0, 20);
    }
    if (req.body?.licenseNote !== undefined) {
      patch.licenseNote = String(req.body.licenseNote).slice(0, 240);
    }

    const [updated] = await db
      .update(audioTracks)
      .set(patch)
      .where(eq(audioTracks.id, String(req.params.id)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Pista no encontrada.' });
    res.json({ track: updated });
  } catch (error) {
    console.error('PATCH /api/audio/admin/tracks/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la pista.' });
  }
});

router.delete('/admin/tracks/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const schemaReady = await isAudioSchemaReady();
    if (!schemaReady) {
      return res.status(503).json({ error: 'Migración SQL 0022 pendiente.' });
    }
    const [deleted] = await db
      .delete(audioTracks)
      .where(eq(audioTracks.id, String(req.params.id)))
      .returning({ id: audioTracks.id });
    if (!deleted) return res.status(404).json({ error: 'Pista no encontrada.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /api/audio/admin/tracks/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la pista.' });
  }
});

router.post('/admin/playlists', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const schemaReady = await isAudioSchemaReady();
    if (!schemaReady) {
      return res.status(503).json({ error: 'Migración SQL 0022 pendiente.' });
    }
    const title = String(req.body?.title || '').trim().slice(0, 100);
    if (!title) return res.status(400).json({ error: 'El nombre de la lista es obligatorio.' });

    const slug = `${sanitizeAudioSlug(title) || 'playlist'}-${Math.random().toString(36).slice(2, 5)}`;
    const [created] = await db
      .insert(audioPlaylists)
      .values({
        slug,
        title,
        description: String(req.body?.description || '').trim().slice(0, 250),
        category: String(req.body?.category || 'Concentración').trim().slice(0, 40),
        accentColor: String(req.body?.accentColor || '#2563EB').slice(0, 20),
        isOfficial: true,
        isActive: req.body?.isActive !== false,
        displayOrder: Number(req.body?.displayOrder || 20),
        createdBy: req.profile!.id,
      })
      .returning();

    const trackIds = Array.isArray(req.body?.trackIds) ? req.body.trackIds.map(String) : [];
    for (let i = 0; i < trackIds.length; i++) {
      await db
        .insert(audioPlaylistTracks)
        .values({ playlistId: created.id, trackId: trackIds[i], position: i + 1 })
        .onConflictDoNothing();
    }

    res.status(201).json({ playlist: created });
  } catch (error) {
    console.error('POST /api/audio/admin/playlists error:', error);
    res.status(500).json({ error: 'No se pudo crear la playlist.' });
  }
});

router.patch('/admin/playlists/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const schemaReady = await isAudioSchemaReady();
    if (!schemaReady) {
      return res.status(503).json({ error: 'Migración SQL 0022 pendiente.' });
    }
    const playlistId = String(req.params.id);
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (req.body?.title !== undefined) patch.title = String(req.body.title).trim().slice(0, 100);
    if (req.body?.description !== undefined) {
      patch.description = String(req.body.description).trim().slice(0, 250);
    }
    if (req.body?.category !== undefined) patch.category = String(req.body.category).trim().slice(0, 40);
    if (req.body?.isActive !== undefined) patch.isActive = Boolean(req.body.isActive);

    const [updated] = await db
      .update(audioPlaylists)
      .set(patch)
      .where(eq(audioPlaylists.id, playlistId))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Lista no encontrada.' });

    if (Array.isArray(req.body?.trackIds)) {
      await db.delete(audioPlaylistTracks).where(eq(audioPlaylistTracks.playlistId, playlistId));
      const ids = req.body.trackIds.map(String);
      for (let i = 0; i < ids.length; i++) {
        await db
          .insert(audioPlaylistTracks)
          .values({ playlistId, trackId: ids[i], position: i + 1 })
          .onConflictDoNothing();
      }
    }

    res.json({ playlist: updated });
  } catch (error) {
    console.error('PATCH /api/audio/admin/playlists/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la lista.' });
  }
});

export default router;
