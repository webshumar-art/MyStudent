import { Router } from 'express';
import { asc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  audioPlaylists,
  audioPlaylistTracks,
  audioTracks,
  userAudioPreferences,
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

const DEFAULT_PREFS = {
  musicVolume: 45,
  sfxEnabled: true,
  sfxVolume: 40,
  autoSyncPomodoro: false,
  voiceCoexistenceMode: 'DUCK' as const,
  shuffleEnabled: false,
  repeatMode: 'ALL' as const,
  lastTrackSlug: 'lofi-midnight-campus',
  lastPlaylistSlug: 'focus-session',
  ambientMixJson: {} as Record<string, number>,
};

function sanitizeAudioSlug(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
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

    const preferences = prefRows[0]
      ? {
          musicVolume: prefRows[0].musicVolume,
          sfxEnabled: prefRows[0].sfxEnabled,
          sfxVolume: prefRows[0].sfxVolume,
          autoSyncPomodoro: prefRows[0].autoSyncPomodoro,
          voiceCoexistenceMode: prefRows[0].voiceCoexistenceMode,
          shuffleEnabled: prefRows[0].shuffleEnabled,
          repeatMode: prefRows[0].repeatMode,
          lastTrackSlug: prefRows[0].lastTrackSlug,
          lastPlaylistSlug: prefRows[0].lastPlaylistSlug,
          ambientMixJson: prefRows[0].ambientMixJson || {},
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
        typeof b.lastTrackSlug === 'string' ? b.lastTrackSlug.slice(0, 100) : undefined,
      lastPlaylistSlug:
        typeof b.lastPlaylistSlug === 'string' ? b.lastPlaylistSlug.slice(0, 100) : undefined,
      ambientMixJson:
        b.ambientMixJson && typeof b.ambientMixJson === 'object' && !Array.isArray(b.ambientMixJson)
          ? Object.fromEntries(
              Object.entries(b.ambientMixJson as Record<string, unknown>)
                .slice(0, 8)
                .map(([k, v]) => [String(k).slice(0, 40), Math.max(0, Math.min(100, Number(v) || 0))])
            )
          : undefined,
    };

    if (!schemaReady) {
      return res.json({
        persistedInDb: false,
        preferences: { ...DEFAULT_PREFS, ...Object.fromEntries(Object.entries(clamped).filter(([, v]) => v !== undefined)) },
      });
    }

    const [existing] = await db
      .select()
      .from(userAudioPreferences)
      .where(eq(userAudioPreferences.userId, userId))
      .limit(1);

    const nextValues = {
      musicVolume: clamped.musicVolume ?? existing?.musicVolume ?? DEFAULT_PREFS.musicVolume,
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
    if (!sourceUrl.startsWith('/audio/') && !sourceUrl.startsWith('https://')) {
      return res.status(400).json({ error: 'La URL de audio debe empezar por /audio/ o https://.' });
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
        durationSeconds: Math.max(5, Math.min(36000, Number(req.body?.durationSeconds || 120))),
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
