import { Router, type Request, type Response } from 'express';
import { count, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  importedMedia,
  importedPlaylists,
  mediaAnalysisJobs,
  userConnections,
} from '../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import {
  disconnectAndRevokeConnection,
  getAllProviderCapabilities,
  getConnectProviderDiagnosticsForAdmin,
  getGoogleWorkspaceServerConfig,
  getRecentIntegrationLogsForAdmin,
  getSafeGoogleWorkspaceAdminConfig,
  listUserConnections,
  logIntegrationSync,
  saveGoogleWorkspaceServerConfig,
  upsertUserConnection,
  verifyAndCheckProviderConnection,
  type ConnectProvider,
} from '../services/connect/ConnectionService.ts';
import { getTokenEncryptionDiagnostics } from '../services/connect/tokenCrypto.ts';
import {
  attachYoutubeTranscript,
  deleteImportedMedia,
  importCanvaExportFile,
  importExternalLink,
  listRemoteCanvaDesigns,
  listUserImportedMedia,
  saveMediaResultToWorkspace,
  startUploadedVideoAnalysis,
  transformImportedMedia,
  type TransformationType,
} from '../services/connect/MediaAnalysisService.ts';
import {
  buildSpotifyAuthorizeUrl,
  deleteImportedPlaylist,
  exchangeSpotifyCodeAndConnect,
  importSpotifyPlaylist,
  listRemoteSpotifyPlaylists,
  listUserImportedPlaylists,
  updateImportedPlaylistCategory,
} from '../services/connect/SpotifyImportService.ts';
import {
  importGoogleDoc,
  importGoogleDriveFile,
  linkClassroomCourseToSubject,
  listAndSyncClassroomCourses,
  listGoogleDriveFiles,
  resolveGoogleWorkspaceAccessToken,
  syncClassroomCourseContent,
  syncGoogleConnectionMetadata,
} from '../services/connect/GoogleWorkspaceService.ts';
import {
  OAUTH_NONCE_COOKIE,
  consumeOAuthStateEntry,
  createOAuthStateEntry,
  getCallbackUriDiagnostics,
  getProviderRedirectUri,
  renderConnectCallbackHtml,
} from '../services/connect/oauthState.ts';

const router = Router();
const VALID_PROVIDERS = new Set<string>([
  'youtube',
  'canva',
  'spotify',
  'google_drive',
  'google_docs',
  'google_classroom',
  'google_all',
]);

function extractGoogleBearer(req: Request): string {
  const custom = req.header('x-google-access-token');
  if (custom) return custom.replace(/^Bearer\s+/i, '').trim();
  const bodyToken = typeof req.body?.googleAccessToken === 'string' ? req.body.googleAccessToken : '';
  if (bodyToken) return bodyToken.replace(/^Bearer\s+/i, '').trim();
  return '';
}

function buildCanvaAuthorizeUrl(state: string, codeChallenge: string, customRedirectUri?: string): string {
  const clientId = (process.env['CANVA_CLIENT_ID'] || '').trim();
  if (!clientId) {
    throw new Error('Falta configurar CANVA_CLIENT_ID en las variables del servidor.');
  }
  const redirectUri = customRedirectUri || getProviderRedirectUri('canva');
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'design:meta:read design:content:read',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
  return `https://www.canva.com/api/oauth/authorize?${params.toString()}`;
}

async function exchangeCanvaCodeAndConnect(params: {
  userId: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<void> {
  const clientId = (process.env['CANVA_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['CANVA_CLIENT_SECRET'] || '').trim();
  if (!clientId || !clientSecret) {
    throw new Error('Falta configurar CANVA_CLIENT_ID o CANVA_CLIENT_SECRET.');
  }
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const tokenResp = await fetch('https://api.canva.com/rest/v1/oauth/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: params.code,
      code_verifier: params.codeVerifier,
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
    throw new Error(tokenData.error_description || tokenData.error || 'No se pudo completar OAuth con Canva.');
  }

  let accountName = 'Cuenta Canva';
  let accountId = '';
  try {
    const meResp = await fetch('https://api.canva.com/rest/v1/users/me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (meResp.ok) {
      const me = (await meResp.json()) as { team_user?: { user_id?: string; display_name?: string } };
      accountId = me.team_user?.user_id || '';
      accountName = me.team_user?.display_name || 'Cuenta Canva';
    }
  } catch {
    // optional profile name
  }

  await upsertUserConnection({
    userId: params.userId,
    provider: 'canva',
    status: 'CONNECTED',
    externalAccountId: accountId,
    externalAccountName: accountName,
    scopes: (tokenData.scope || 'design:meta:read design:content:read').split(/\s+/).filter(Boolean),
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || '',
    expiresInSeconds: Number(tokenData.expires_in || 3600),
    lastError: '',
  });

  await logIntegrationSync({
    userId: params.userId,
    provider: 'canva',
    action: 'oauth_connect',
    status: 'SUCCESS',
    details: 'Cuenta Canva conectada.',
  });
}

// Public popup OAuth callbacks registered in server.ts (/auth/callback/spotify & /auth/callback/canva)
export async function handleSpotifyOAuthCallback(req: Request, res: Response) {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const nonce = (req as Request & { cookies?: Record<string, string> }).cookies?.[OAUTH_NONCE_COOKIE];

  res.clearCookie(OAUTH_NONCE_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
  });

  if (error || !code) {
    res
      .status(400)
      .type('html')
      .send(renderConnectCallbackHtml({ provider: 'spotify', success: false, errorMessage: error || 'Autorización cancelada.' }));
    return;
  }

  const entry = consumeOAuthStateEntry('spotify', state, nonce);
  if (!entry) {
    res
      .status(400)
      .type('html')
      .send(
        renderConnectCallbackHtml({
          provider: 'spotify',
          success: false,
          errorMessage: 'Estado de seguridad inválido o caducado. Reintenta conectar Spotify.',
        })
      );
    return;
  }

  try {
    await exchangeSpotifyCodeAndConnect({
      userId: entry.userId,
      code,
      redirectUri: entry.redirectUri,
    });
    res.type('html').send(renderConnectCallbackHtml({ provider: 'spotify', success: true }));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error intercambiando token con Spotify.';
    await logIntegrationSync({
      userId: entry.userId,
      provider: 'spotify',
      action: 'oauth_connect',
      status: 'ERROR',
      details: msg,
    });
    res.status(500).type('html').send(renderConnectCallbackHtml({ provider: 'spotify', success: false, errorMessage: msg }));
  }
}

export async function handleCanvaOAuthCallback(req: Request, res: Response) {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const nonce = (req as Request & { cookies?: Record<string, string> }).cookies?.[OAUTH_NONCE_COOKIE];

  res.clearCookie(OAUTH_NONCE_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
  });

  if (error || !code) {
    res
      .status(400)
      .type('html')
      .send(renderConnectCallbackHtml({ provider: 'canva', success: false, errorMessage: error || 'Autorización cancelada.' }));
    return;
  }

  const entry = consumeOAuthStateEntry('canva', state, nonce);
  if (!entry) {
    res
      .status(400)
      .type('html')
      .send(
        renderConnectCallbackHtml({
          provider: 'canva',
          success: false,
          errorMessage: 'Estado de seguridad inválido o caducado. Reintenta conectar Canva.',
        })
      );
    return;
  }

  try {
    await exchangeCanvaCodeAndConnect({
      userId: entry.userId,
      code,
      codeVerifier: entry.codeVerifier,
      redirectUri: entry.redirectUri,
    });
    res.type('html').send(renderConnectCallbackHtml({ provider: 'canva', success: true }));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error intercambiando token con Canva.';
    await logIntegrationSync({
      userId: entry.userId,
      provider: 'canva',
      action: 'oauth_connect',
      status: 'ERROR',
      details: msg,
    });
    res.status(500).type('html').send(renderConnectCallbackHtml({ provider: 'canva', success: false, errorMessage: msg }));
  }
}

router.use(requireAuth);

// 1. Connection & Capabilities Overview
router.get('/status', async (req: AuthRequest, res) => {
  try {
    const [connections, capabilities, gwConfig] = await Promise.all([
      listUserConnections(req.profile!.id),
      getAllProviderCapabilities(),
      getGoogleWorkspaceServerConfig(),
    ]);
    const cbDiag = getCallbackUriDiagnostics();
    res.json({
      connections,
      capabilities,
      callbackUrls: {
        spotify: cbDiag.spotify,
        canva: cbDiag.canva,
      },
      callbackUriDiagnostics: cbDiag,
      googleWorkspaceClient: {
        configured: gwConfig.configured,
        clientId: gwConfig.clientId,
        apiKey: gwConfig.apiKey,
        appId: gwConfig.projectNumber,
        missingConfig: gwConfig.missingConfig,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'No se pudo obtener el estado de conexiones.' });
  }
});

router.post('/verify/:provider', async (req: AuthRequest, res) => {
  try {
    const provider = String(req.params.provider || '') as ConnectProvider;
    if (!VALID_PROVIDERS.has(provider) || provider === ('google_all' as string)) {
      return res.status(400).json({ error: 'Proveedor no reconocido.' });
    }
    const result = await verifyAndCheckProviderConnection({
      userId: req.profile!.id,
      provider,
      googleAccessToken: extractGoogleBearer(req),
    });
    const connections = await listUserConnections(req.profile!.id);
    res.json({ ...result, connections });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'No se pudo comprobar la conexión.' });
  }
});

router.post('/disconnect', async (req: AuthRequest, res) => {
  try {
    const provider = String(req.body?.provider || '') as ConnectProvider;
    if (!VALID_PROVIDERS.has(provider)) {
      return res.status(400).json({ error: 'Proveedor no reconocido.' });
    }
    await disconnectAndRevokeConnection({ userId: req.profile!.id, provider });
    const connections = await listUserConnections(req.profile!.id);
    res.json({ ok: true, connections });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'No se pudo desconectar la cuenta.' });
  }
});

// 2. 3P OAuth URL Generators (Spotify & Canva)
router.get('/oauth/:provider/url', async (req: AuthRequest, res) => {
  try {
    const provider = String(req.params.provider || '');
    if (provider !== 'spotify' && provider !== 'canva') {
      return res.status(400).json({ error: 'Proveedor OAuth no compatible con flujo popup externo.' });
    }
    const caps = await getAllProviderCapabilities();
    if (!caps[provider].moduleEnabled) {
      return res.status(403).json({ error: 'Esta integración está desactivada temporalmente por administración.' });
    }
    if (!caps[provider].configured) {
      return res.status(400).json({
        error: `Falta configurar credenciales en el servidor: ${caps[provider].missingEnvVars.join(', ')}.`,
      });
    }

    const redirectUri = getProviderRedirectUri(provider, req);
    const { state, nonce, codeChallenge } = createOAuthStateEntry({
      provider,
      userId: req.profile!.id,
      redirectUri,
    });

    res.cookie(OAUTH_NONCE_COOKIE, nonce, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
      maxAge: 10 * 60 * 1000,
    });

    const url =
      provider === 'spotify'
        ? buildSpotifyAuthorizeUrl(state, redirectUri)
        : buildCanvaAuthorizeUrl(state, codeChallenge, redirectUri);

    res.json({ url, provider, redirectUri });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo generar enlace OAuth.' });
  }
});

// 3. Media Analysis (YouTube, Canva, Web, Video Upload, Educational Transformations)
router.get('/media', async (req: AuthRequest, res) => {
  try {
    const data = await listUserImportedMedia(req.profile!.id);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Error cargando contenido importado.' });
  }
});

router.post('/media/import-link', async (req: AuthRequest, res) => {
  try {
    const url = String(req.body?.url || '').trim();
    const subjectId = req.body?.subjectId ? String(req.body.subjectId) : null;
    const userTranscript = req.body?.userTranscript ? String(req.body.userTranscript) : undefined;
    const media = await importExternalLink({
      userId: req.profile!.id,
      url,
      subjectId,
      userTranscript,
    });
    res.json({ media });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo analizar el enlace.' });
  }
});

router.post('/media/:id/transcript', async (req: AuthRequest, res) => {
  try {
    const media = await attachYoutubeTranscript({
      userId: req.profile!.id,
      mediaId: String(req.params.id),
      transcript: String(req.body?.transcript || ''),
    });
    res.json({ media });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo adjuntar la transcripción.' });
  }
});

router.post('/media/canva-export', async (req: AuthRequest, res) => {
  try {
    const media = await importCanvaExportFile({
      userId: req.profile!.id,
      mediaId: req.body?.mediaId ? String(req.body.mediaId) : undefined,
      subjectId: req.body?.subjectId ? String(req.body.subjectId) : null,
      fileName: String(req.body?.fileName || 'diseno-canva.pdf'),
      mimeType: String(req.body?.mimeType || 'application/pdf'),
      dataBase64: String(req.body?.dataBase64 || ''),
    });
    res.json({ media });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo procesar el archivo de Canva.' });
  }
});

router.post('/media/upload-video', async (req: AuthRequest, res) => {
  try {
    const result = await startUploadedVideoAnalysis({
      userId: req.profile!.id,
      subjectId: req.body?.subjectId ? String(req.body.subjectId) : null,
      fileName: String(req.body?.fileName || 'video.mp4'),
      mimeType: String(req.body?.mimeType || 'video/mp4'),
      dataBase64: String(req.body?.dataBase64 || ''),
    });
    res.status(202).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo iniciar el análisis del vídeo.' });
  }
});

router.post('/media/:id/transform', async (req: AuthRequest, res) => {
  try {
    const validTypes = new Set<TransformationType>([
      'summary',
      'notes',
      'outline',
      'flashcards',
      'exercises',
      'exam',
      'quiz',
      'glossary',
      'explanation',
      'study_plan',
    ]);
    const transformationType = String(req.body?.transformationType || 'summary') as TransformationType;
    if (!validTypes.has(transformationType)) {
      return res.status(400).json({ error: 'Tipo de transformación educativa no válido.' });
    }
    const result = await transformImportedMedia({
      userId: req.profile!.id,
      mediaId: String(req.params.id),
      transformationType,
      customInstructions: req.body?.customInstructions ? String(req.body.customInstructions) : undefined,
    });
    res.json({ result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo transformar el recurso.' });
  }
});

router.post('/results/:id/save', async (req: AuthRequest, res) => {
  try {
    const destination = String(req.body?.destination || 'notes');
    if (destination !== 'notes' && destination !== 'materials' && destination !== 'study_room') {
      return res.status(400).json({ error: 'Destino de guardado no válido.' });
    }
    const saved = await saveMediaResultToWorkspace({
      userId: req.profile!.id,
      resultId: String(req.params.id),
      destination,
      subjectId: req.body?.subjectId ? String(req.body.subjectId) : null,
      roomId: req.body?.roomId ? String(req.body.roomId) : null,
    });
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo guardar el resultado.' });
  }
});

router.get('/canva/designs', async (req: AuthRequest, res) => {
  try {
    const designs = await listRemoteCanvaDesigns(req.profile!.id);
    res.json({ designs });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'No se pudieron cargar tus diseños de Canva.';
    const status = msg.includes('(401)') || msg.includes('caduc') ? 401 : msg.includes('(403)') || msg.includes('Permisos') ? 403 : 400;
    res.status(status).json({ error: msg });
  }
});

router.delete('/media/:id', async (req: AuthRequest, res) => {
  try {
    const ok = await deleteImportedMedia(req.profile!.id, String(req.params.id));
    if (!ok) return res.status(404).json({ error: 'Recurso no encontrado.' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'No se pudo eliminar.' });
  }
});

// 4. Spotify Music Import ("Mis listas")
router.get('/spotify/remote-playlists', async (req: AuthRequest, res) => {
  try {
    const playlists = await listRemoteSpotifyPlaylists(req.profile!.id);
    res.json({ playlists });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudieron cargar tus listas de Spotify.' });
  }
});

router.post('/spotify/import', async (req: AuthRequest, res) => {
  try {
    const data = await importSpotifyPlaylist({
      userId: req.profile!.id,
      playlistUrlOrId: String(req.body?.playlistUrlOrId || ''),
      category: req.body?.category ? String(req.body.category) : undefined,
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo importar la lista de Spotify.' });
  }
});

router.get('/spotify/playlists', async (req: AuthRequest, res) => {
  try {
    const playlists = await listUserImportedPlaylists(req.profile!.id);
    res.json({ playlists });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'No se pudieron leer Mis listas.' });
  }
});

router.patch('/spotify/playlists/:id', async (req: AuthRequest, res) => {
  try {
    const updated = await updateImportedPlaylistCategory(
      req.profile!.id,
      String(req.params.id),
      String(req.body?.category || 'estudio')
    );
    if (!updated) return res.status(404).json({ error: 'Lista no encontrada.' });
    res.json({ playlist: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo actualizar la lista.' });
  }
});

router.delete('/spotify/playlists/:id', async (req: AuthRequest, res) => {
  try {
    const ok = await deleteImportedPlaylist(req.profile!.id, String(req.params.id));
    if (!ok) return res.status(404).json({ error: 'Lista no encontrada.' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'No se pudo eliminar la lista.' });
  }
});

// 5. Google Workspace (Drive, Docs, Classroom) using ephemeral Bearer token from Firebase Auth
router.post('/google/sync-session', async (req: AuthRequest, res) => {
  try {
    const token = extractGoogleBearer(req);
    const info = await syncGoogleConnectionMetadata({
      userId: req.profile!.id,
      accessToken: token,
      accountName: req.body?.accountName ? String(req.body.accountName) : undefined,
    });
    const connections = await listUserConnections(req.profile!.id);
    res.json({ ok: true, email: info.email || '', connections });
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'No se pudo validar la sesión de Google.' });
  }
});

router.get('/google/drive/files', async (req: AuthRequest, res) => {
  try {
    const token = await resolveGoogleWorkspaceAccessToken(req.profile!.id, extractGoogleBearer(req));
    const files = await listGoogleDriveFiles({
      userId: req.profile!.id,
      accessToken: token,
      query: typeof req.query['q'] === 'string' ? req.query['q'] : undefined,
    });
    res.json({ files });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Error listando archivos de Google Drive.' });
  }
});

router.post('/google/drive/import', async (req: AuthRequest, res) => {
  try {
    const token = await resolveGoogleWorkspaceAccessToken(req.profile!.id, extractGoogleBearer(req));
    const media = await importGoogleDriveFile({
      userId: req.profile!.id,
      accessToken: token,
      fileId: String(req.body?.fileId || ''),
      subjectId: req.body?.subjectId ? String(req.body.subjectId) : null,
    });
    res.json({ media });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Error importando archivo de Google Drive.' });
  }
});

router.post('/google/docs/import', async (req: AuthRequest, res) => {
  try {
    const token = await resolveGoogleWorkspaceAccessToken(req.profile!.id, extractGoogleBearer(req));
    const media = await importGoogleDoc({
      userId: req.profile!.id,
      accessToken: token,
      documentId: String(req.body?.documentId || ''),
      subjectId: req.body?.subjectId ? String(req.body.subjectId) : null,
    });
    res.json({ media });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Error importando Google Doc.' });
  }
});

router.post('/google/classroom/courses', async (req: AuthRequest, res) => {
  try {
    const token = await resolveGoogleWorkspaceAccessToken(req.profile!.id, extractGoogleBearer(req));
    const courses = await listAndSyncClassroomCourses({
      userId: req.profile!.id,
      accessToken: token,
    });
    res.json({ courses });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Error cargando cursos de Google Classroom.' });
  }
});

router.post('/google/classroom/courses/:mappingId/link', async (req: AuthRequest, res) => {
  try {
    const mapping = await linkClassroomCourseToSubject({
      userId: req.profile!.id,
      mappingId: String(req.params.mappingId),
      subjectId: req.body?.subjectId ? String(req.body.subjectId) : null,
      createSubjectIfNull: Boolean(req.body?.createSubjectIfNull),
    });
    res.json({ mapping });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Error vinculando curso.' });
  }
});

router.post('/google/classroom/courses/:externalCourseId/sync', async (req: AuthRequest, res) => {
  try {
    const token = await resolveGoogleWorkspaceAccessToken(req.profile!.id, extractGoogleBearer(req));
    const data = await syncClassroomCourseContent({
      userId: req.profile!.id,
      accessToken: token,
      externalCourseId: String(req.params.externalCourseId),
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Error sincronizando contenido de Classroom.' });
  }
});

// 6. Admin Panel Connect Overview (Zero PII / Zero Tokens / Zero Raw Secrets)
router.get('/admin/google-workspace-config', requireRole(['ADMIN', 'SUPERADMIN']), async (_req: AuthRequest, res) => {
  try {
    const config = await getGoogleWorkspaceServerConfig();
    res.json(getSafeGoogleWorkspaceAdminConfig(config));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Error obteniendo configuración de Google Workspace.' });
  }
});

router.post('/admin/google-workspace-config', requireRole(['ADMIN', 'SUPERADMIN']), async (req: AuthRequest, res) => {
  try {
    const clientId = String(req.body?.clientId || '');
    const apiKey = String(req.body?.apiKey || '');
    const projectId = String(req.body?.projectId || '');
    const projectNumber = String(req.body?.projectNumber || '');
    const updated = await saveGoogleWorkspaceServerConfig({
      clientId,
      apiKey,
      projectId,
      projectNumber,
      userId: req.profile?.id,
    });
    res.json({ ok: true, config: getSafeGoogleWorkspaceAdminConfig(updated) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Error guardando configuración de Google Workspace.' });
  }
});

router.get('/admin/overview', requireRole(['ADMIN', 'SUPERADMIN']), async (_req: AuthRequest, res) => {
  try {
    const [capabilities, recentLogs, rawGwConfig] = await Promise.all([
      getAllProviderCapabilities(),
      getRecentIntegrationLogsForAdmin(35),
      getGoogleWorkspaceServerConfig(),
    ]);

    const [providerDiagnostics] = await Promise.all([
      getConnectProviderDiagnosticsForAdmin(capabilities),
    ]);

    let totals = {
      connectedAccounts: 0,
      importedMedia: 0,
      importedPlaylists: 0,
      failedJobs: 0,
    };

    if (isDatabaseConfigured()) {
      const [[connCount], [mediaCount], [plCount], [failedCount]] = await Promise.all([
        db.select({ value: count() }).from(userConnections).where(eq(userConnections.status, 'CONNECTED')),
        db.select({ value: count() }).from(importedMedia),
        db.select({ value: count() }).from(importedPlaylists),
        db.select({ value: count() }).from(mediaAnalysisJobs).where(eq(mediaAnalysisJobs.status, 'FAILED')),
      ]);
      totals = {
        connectedAccounts: Number(connCount?.value || 0),
        importedMedia: Number(mediaCount?.value || 0),
        importedPlaylists: Number(plCount?.value || 0),
        failedJobs: Number(failedCount?.value || 0),
      };
    }

    const cbDiag = getCallbackUriDiagnostics();
    const tokenEncryption = getTokenEncryptionDiagnostics();
    const googleWorkspaceConfig = getSafeGoogleWorkspaceAdminConfig(rawGwConfig);

    res.json({
      capabilities,
      providerDiagnostics,
      tokenEncryption,
      callbackUrls: {
        spotify: cbDiag.spotify,
        canva: cbDiag.canva,
      },
      callbackUriDiagnostics: cbDiag,
      googleWorkspaceConfig,
      totals,
      recentLogs,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Error obteniendo resumen de integraciones.' });
  }
});

export default router;
