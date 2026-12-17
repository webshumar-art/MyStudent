import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { importedPlaylists, importedPlaylistTracks } from '../../db/schema.ts';
import {
  getValidProviderAccessToken,
  logIntegrationSync,
  upsertUserConnection,
} from './ConnectionService.ts';
import { getProviderRedirectUri } from './oauthState.ts';

const SPOTIFY_SCOPES = 'playlist-read-private playlist-read-collaborative';

interface SpotifyPlaylistApi {
  id: string;
  name: string;
  description?: string;
  images?: Array<{ url: string }>;
  external_urls?: { spotify?: string };
  owner?: { display_name?: string; id?: string };
  collaborative?: boolean;
  public?: boolean | null;
  snapshot_id?: string;
  tracks?: { total?: number };
}

interface SpotifyTrackApiItem {
  track?: {
    id?: string | null;
    name?: string;
    duration_ms?: number;
    track_number?: number;
    external_urls?: { spotify?: string };
    artists?: Array<{ name?: string }>;
    album?: { name?: string; images?: Array<{ url: string }> };
  } | null;
}

export function buildSpotifyAuthorizeUrl(state: string, customRedirectUri?: string): string {
  const clientId = (process.env['SPOTIFY_CLIENT_ID'] || '').trim();
  if (!clientId) {
    throw new Error('Falta configurar SPOTIFY_CLIENT_ID en las variables del servidor.');
  }
  const redirectUri = customRedirectUri || getProviderRedirectUri('spotify');
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: SPOTIFY_SCOPES,
    redirect_uri: redirectUri,
    state,
    show_dialog: 'true',
  });
  return `https://accounts.spotify.com/authorize?${params.toString()}`;
}

export async function exchangeSpotifyCodeAndConnect(params: {
  userId: string;
  code: string;
  redirectUri: string;
}): Promise<void> {
  const clientId = (process.env['SPOTIFY_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['SPOTIFY_CLIENT_SECRET'] || '').trim();
  if (!clientId || !clientSecret) {
    throw new Error('Falta configurar SPOTIFY_CLIENT_ID o SPOTIFY_CLIENT_SECRET.');
  }

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const tokenResp = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: params.code,
      redirect_uri: params.redirectUri,
    }),
  });

  const tokenData = (await tokenResp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error_description?: string;
    error?: string;
  };

  if (!tokenResp.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || tokenData.error || 'No se pudo completar OAuth con Spotify.');
  }

  const profileResp = await fetch('https://api.spotify.com/v1/me', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const profileJson = profileResp.ok
    ? ((await profileResp.json().catch(() => ({}))) as { id?: string; display_name?: string })
    : {};

  await upsertUserConnection({
    userId: params.userId,
    provider: 'spotify',
    status: 'CONNECTED',
    externalAccountId: profileJson.id || '',
    externalAccountName: profileJson.display_name || profileJson.id || 'Cuenta Spotify',
    scopes: (tokenData.scope || SPOTIFY_SCOPES).split(/\s+/).filter(Boolean),
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || '',
    expiresInSeconds: Number(tokenData.expires_in || 3600),
    lastError: '',
  });

  await logIntegrationSync({
    userId: params.userId,
    provider: 'spotify',
    action: 'oauth_connect',
    status: 'SUCCESS',
    details: 'Cuenta Spotify conectada con permisos de solo lectura de listas.',
  });
}

async function getSpotifyAppClientToken(): Promise<string | null> {
  const clientId = (process.env['SPOTIFY_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['SPOTIFY_CLIENT_SECRET'] || '').trim();
  if (!clientId || !clientSecret) return null;
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const resp = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
  });
  if (!resp.ok) return null;
  const json = (await resp.json().catch(() => ({}))) as { access_token?: string };
  return json.access_token || null;
}

export async function listRemoteSpotifyPlaylists(userId: string, overrideAccessToken?: string) {
  const token = overrideAccessToken || (await getValidProviderAccessToken(userId, 'spotify'));
  const playlists: Array<{
    id: string;
    externalPlaylistId: string;
    name: string;
    description: string;
    coverUrl: string;
    externalUrl: string;
    ownerName: string;
    isCollaborative: boolean;
    collaborative: boolean;
    isPublic: boolean;
    trackCount: number;
  }> = [];

  let nextUrl: string | null = 'https://api.spotify.com/v1/me/playlists?limit=50';
  let pageCount = 0;
  while (nextUrl && pageCount < 6) {
    pageCount += 1;
    const resp = await fetch(nextUrl, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(9000),
    });
    if (!resp.ok) {
      if (resp.status === 401) {
        const authMsg = 'Tu sesión de Spotify caducó (401). Pulsa Reconectar para continuar.';
        await upsertUserConnection({ userId, provider: 'spotify', status: 'EXPIRED', lastError: authMsg });
        await logIntegrationSync({ userId, provider: 'spotify', action: 'list_playlists', status: 'ERROR', details: authMsg });
        throw new Error(authMsg);
      }
      if (resp.status === 403) {
        const permMsg =
          'Permisos insuficientes (403) en Spotify. Verifica los scopes playlist-read-private/collaborative o añade tu cuenta en User Management si la app está en Development Mode.';
        await upsertUserConnection({ userId, provider: 'spotify', status: 'ERROR', lastError: permMsg });
        await logIntegrationSync({ userId, provider: 'spotify', action: 'list_playlists', status: 'ERROR', details: permMsg });
        throw new Error(permMsg);
      }
      throw new Error(`Spotify respondió con estado ${resp.status} al listar tus playlists.`);
    }
    const page = (await resp.json()) as { items?: SpotifyPlaylistApi[]; next?: string | null };
    for (const p of page.items || []) {
      playlists.push({
        id: p.id,
        externalPlaylistId: p.id,
        name: p.name || 'Playlist sin título',
        description: p.description || '',
        coverUrl: p.images?.[0]?.url || '',
        externalUrl: p.external_urls?.spotify || `https://open.spotify.com/playlist/${p.id}`,
        ownerName: p.owner?.display_name || p.owner?.id || '',
        isCollaborative: Boolean(p.collaborative),
        collaborative: Boolean(p.collaborative),
        isPublic: p.public !== false,
        trackCount: Number(p.tracks?.total || 0),
      });
    }
    nextUrl = page.next || null;
  }

  return playlists;
}

export function extractSpotifyPlaylistId(input: string): string {
  const trimmed = String(input || '').trim();
  if (/^[A-Za-z0-9]{15,30}$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const match = parsed.pathname.match(/\/playlist\/([A-Za-z0-9]+)/);
    if (match) return match[1];
  } catch {
    // ignore
  }
  const uriMatch = trimmed.match(/spotify:playlist:([A-Za-z0-9]+)/i);
  if (uriMatch) return uriMatch[1];
  throw new Error('Introduce un enlace o ID de playlist de Spotify válido.');
}

export async function importSpotifyPlaylist(params: {
  userId: string;
  playlistUrlOrId: string;
  category?: string;
}) {
  const startedAt = Date.now();
  const playlistId = extractSpotifyPlaylistId(params.playlistUrlOrId);

  let token: string | null = null;
  try {
    token = await getValidProviderAccessToken(params.userId, 'spotify');
  } catch {
    token = await getSpotifyAppClientToken();
  }

  if (!token) {
    throw new Error(
      'Conecta tu cuenta de Spotify (o configura las credenciales de Spotify en el servidor) para importar listas.'
    );
  }

  const metaResp = await fetch(`https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(9000),
  });
  if (!metaResp.ok) {
    throw new Error(
      metaResp.status === 404
        ? 'No se encontró la playlist en Spotify o es privada sin autorización.'
        : `Spotify rechazó la consulta (${metaResp.status}).`
    );
  }

  const pl = (await metaResp.json()) as SpotifyPlaylistApi;
  const rawTracks: SpotifyTrackApiItem[] = [];
  let tracksUrl: string | null = `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}/tracks?limit=100`;
  let pages = 0;

  while (tracksUrl && pages < 5) {
    pages += 1;
    const trResp = await fetch(tracksUrl, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(9000),
    });
    if (!trResp.ok) break;
    const trPage = (await trResp.json()) as { items?: SpotifyTrackApiItem[]; next?: string | null };
    rawTracks.push(...(trPage.items || []));
    tracksUrl = trPage.next || null;
  }

  const [existing] = await db
    .select()
    .from(importedPlaylists)
    .where(
      and(
        eq(importedPlaylists.userId, params.userId),
        eq(importedPlaylists.provider, 'spotify'),
        eq(importedPlaylists.externalPlaylistId, playlistId)
      )
    )
    .limit(1);

  const now = new Date();
  const [savedPlaylist] = existing
    ? await db
        .update(importedPlaylists)
        .set({
          name: pl.name || 'Playlist de Spotify',
          description: pl.description || '',
          coverUrl: pl.images?.[0]?.url || '',
          externalUrl: pl.external_urls?.spotify || `https://open.spotify.com/playlist/${playlistId}`,
          ownerName: pl.owner?.display_name || pl.owner?.id || '',
          isCollaborative: Boolean(pl.collaborative),
          isPublic: pl.public !== false,
          trackCount: Number(pl.tracks?.total ?? rawTracks.length),
          category: params.category || existing.category || 'estudio',
          snapshotId: pl.snapshot_id || '',
          lastSyncedAt: now,
          updatedAt: now,
        })
        .where(eq(importedPlaylists.id, existing.id))
        .returning()
    : await db
        .insert(importedPlaylists)
        .values({
          userId: params.userId,
          provider: 'spotify',
          externalPlaylistId: playlistId,
          name: pl.name || 'Playlist de Spotify',
          description: pl.description || '',
          coverUrl: pl.images?.[0]?.url || '',
          externalUrl: pl.external_urls?.spotify || `https://open.spotify.com/playlist/${playlistId}`,
          ownerName: pl.owner?.display_name || pl.owner?.id || '',
          isCollaborative: Boolean(pl.collaborative),
          isPublic: pl.public !== false,
          trackCount: Number(pl.tracks?.total ?? rawTracks.length),
          category: params.category || 'estudio',
          snapshotId: pl.snapshot_id || '',
          lastSyncedAt: now,
        })
        .returning();

  // Replace synced tracks snapshot deterministically to avoid duplicates
  await db.delete(importedPlaylistTracks).where(eq(importedPlaylistTracks.playlistId, savedPlaylist.id));

  const trackValues = rawTracks
    .map((item, idx) => {
      const t = item.track;
      if (!t || !t.name) return null;
      return {
        playlistId: savedPlaylist.id,
        userId: params.userId,
        externalTrackId: t.id || `pos-${idx}`,
        title: t.name.slice(0, 220),
        artistsText: (t.artists || []).map((a) => a.name).filter(Boolean).join(', ').slice(0, 250),
        albumName: (t.album?.name || '').slice(0, 220),
        albumCoverUrl: t.album?.images?.[0]?.url || '',
        durationMs: Number(t.duration_ms || 0),
        externalUrl: t.external_urls?.spotify || '',
        trackNumber: Number(t.track_number || idx + 1),
        position: idx,
      };
    })
    .filter(Boolean) as Array<typeof importedPlaylistTracks.$inferInsert>;

  if (trackValues.length > 0) {
    await db.insert(importedPlaylistTracks).values(trackValues);
  }

  await logIntegrationSync({
    userId: params.userId,
    provider: 'spotify',
    action: 'import_playlist',
    status: 'SUCCESS',
    details: `Playlist ${savedPlaylist.name} (${trackValues.length} pistas)`,
    durationMs: Date.now() - startedAt,
  });

  const tracks = await db
    .select()
    .from(importedPlaylistTracks)
    .where(eq(importedPlaylistTracks.playlistId, savedPlaylist.id))
    .orderBy(importedPlaylistTracks.position);

  const formattedTracks = tracks.map((t) => ({
    ...t,
    artists: t.artistsText,
    album: t.albumName,
    trackOrder: t.position,
  }));

  return {
    playlist: {
      ...savedPlaylist,
      title: savedPlaylist.name,
      tracks: formattedTracks,
    },
    tracks: formattedTracks,
  };
}

export async function listUserImportedPlaylists(userId: string) {
  const playlists = await db
    .select()
    .from(importedPlaylists)
    .where(eq(importedPlaylists.userId, userId))
    .orderBy(desc(importedPlaylists.lastSyncedAt));

  const tracks = await db
    .select()
    .from(importedPlaylistTracks)
    .where(eq(importedPlaylistTracks.userId, userId))
    .orderBy(importedPlaylistTracks.position);

  const byPlaylist = new Map<string, Array<(typeof tracks)[number] & { artists: string; album: string; trackOrder: number }>>();
  for (const t of tracks) {
    const arr = byPlaylist.get(t.playlistId) || [];
    arr.push({
      ...t,
      artists: t.artistsText,
      album: t.albumName,
      trackOrder: t.position,
    });
    byPlaylist.set(t.playlistId, arr);
  }

  return playlists.map((p) => ({
    ...p,
    title: p.name,
    tracks: byPlaylist.get(p.id) || [],
  }));
}

export async function updateImportedPlaylistCategory(userId: string, playlistId: string, category: string) {
  const cleanCat = String(category || 'estudio').trim().slice(0, 40) || 'estudio';
  const [updated] = await db
    .update(importedPlaylists)
    .set({ category: cleanCat, updatedAt: new Date() })
    .where(and(eq(importedPlaylists.id, playlistId), eq(importedPlaylists.userId, userId)))
    .returning();
  return updated || null;
}

export async function deleteImportedPlaylist(userId: string, playlistId: string): Promise<boolean> {
  const [deleted] = await db
    .delete(importedPlaylists)
    .where(and(eq(importedPlaylists.id, playlistId), eq(importedPlaylists.userId, userId)))
    .returning({ id: importedPlaylists.id });
  return Boolean(deleted);
}

export async function getImportedPlaylistsContextForAI(
  userId: string,
  playlistIds?: string[]
): Promise<string> {
  const all = await listUserImportedPlaylists(userId);
  const filtered =
    playlistIds && playlistIds.length > 0
      ? all.filter((p) => playlistIds.includes(p.id))
      : all.slice(0, 4);

  if (filtered.length === 0) return '';

  return filtered
    .map((p) => {
      const topTracks = p.tracks
        .slice(0, 12)
        .map((t, i) => `  ${i + 1}. "${t.title}" — ${t.artistsText || 'Artista'} (${Math.round((t.durationMs || 0) / 1000)}s)`)
        .join('\n');
      return `Lista de Spotify "${p.name}" [Categoría: ${p.category}, ${p.trackCount} canciones, Solo metadatos importados]:\n${topTracks}`;
    })
    .join('\n\n');
}
