import fs from 'node:fs';
import path from 'node:path';
import { and, desc, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { integrationSyncLogs, platformSettings, userConnections } from '../../db/schema.ts';
import { getMergedPlatformSettings } from '../platformSettings.ts';
import {
  decryptConnectSecret,
  encryptConnectSecret,
  getTokenEncryptionDiagnostics,
} from './tokenCrypto.ts';

export type ConnectProvider =
  | 'youtube'
  | 'canva'
  | 'spotify'
  | 'google_drive'
  | 'google_docs'
  | 'google_classroom';

export type ConnectionStatusCode =
  | 'CONNECTED'
  | 'NOT_CONNECTED'
  | 'NEEDS_CONFIG'
  | 'DISABLED_BY_ADMIN'
  | 'EXPIRED'
  | 'ERROR'
  | 'REVOKED';

export interface ConnectProviderCapabilities {
  provider: ConnectProvider;
  label: string;
  moduleEnabled: boolean;
  configured: boolean;
  authKind: 'oauth_3p' | 'google_workspace' | 'public_plus_key' | 'oauth_or_export';
  missingEnvVars: string[];
  requiredScopes: string[];
  notes: string;
}

export interface SafeUserConnectionDTO {
  provider: ConnectProvider;
  label: string;
  status: ConnectionStatusCode;
  moduleEnabled: boolean;
  configured: boolean;
  authKind: ConnectProviderCapabilities['authKind'];
  missingEnvVars: string[];
  requiredScopes: string[];
  grantedScopes: string[];
  externalAccountId: string;
  externalAccountName: string;
  tokenExpiresAt: string | null;
  connectedAt: string | null;
  lastSyncAt: string | null;
  lastError: string;
  hasServerSessionToken: boolean;
  metadata: Record<string, unknown>;
}

const PROVIDER_META: Record<
  ConnectProvider,
  {
    label: string;
    moduleKey: string;
    authKind: ConnectProviderCapabilities['authKind'];
    scopes: string[];
    notes: string;
  }
> = {
  youtube: {
    label: 'YouTube',
    moduleKey: 'connectYoutube',
    authKind: 'public_plus_key',
    scopes: ['public_oembed', 'youtube.readonly (opcional API key)'],
    notes: 'Usa oEmbed público y transcripción autorizada; YOUTUBE_API_KEY amplía metadatos.',
  },
  canva: {
    label: 'Canva',
    moduleKey: 'connectCanva',
    authKind: 'oauth_or_export',
    scopes: ['design:meta:read', 'design:content:read'],
    notes: 'Requiere CANVA_CLIENT_ID, CANVA_CLIENT_SECRET y Redirect URI coincidente en Canva Developer.',
  },
  spotify: {
    label: 'Spotify',
    moduleKey: 'connectSpotify',
    authKind: 'oauth_3p',
    scopes: ['playlist-read-private', 'playlist-read-collaborative'],
    notes: 'Requiere SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET y Redirect URI exacta en Spotify Dashboard.',
  },
  google_drive: {
    label: 'Google Drive',
    moduleKey: 'connectGoogleDrive',
    authKind: 'google_workspace',
    scopes: [
      'https://www.googleapis.com/auth/drive.file',
      'https://www.googleapis.com/auth/drive.metadata.readonly',
    ],
    notes: 'Usa Google Identity Services + Picker del proyecto independiente MyStudent Integrations.',
  },
  google_docs: {
    label: 'Google Docs',
    moduleKey: 'connectGoogleDocs',
    authKind: 'google_workspace',
    scopes: ['https://www.googleapis.com/auth/documents.readonly'],
    notes: 'Importa Google Docs en modo solo lectura mediante Google Docs API.',
  },
  google_classroom: {
    label: 'Google Classroom',
    moduleKey: 'connectGoogleClassroom',
    authKind: 'google_workspace',
    scopes: [
      'https://www.googleapis.com/auth/classroom.courses.readonly',
      'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
      'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
      'https://www.googleapis.com/auth/classroom.announcements.readonly',
    ],
    notes: 'Sincroniza cursos, tareas, materiales y anuncios en modo lectura.',
  },
};

export interface GoogleWorkspaceDiagnostics {
  source: 'env' | 'database' | 'mixed' | 'unconfigured';
  clientIdFormatOk: boolean;
  apiKeyFormatOk: boolean;
  projectNumberFormatOk: boolean;
  projectAlignmentOk: boolean;
  projectAlignmentMessage: string;
  encryptedAtRest: boolean;
}

export interface GoogleWorkspaceServerConfig {
  configured: boolean;
  clientId: string;
  apiKey: string;
  projectId: string;
  projectNumber: string;
  missingConfig: string[];
  diagnostics?: GoogleWorkspaceDiagnostics;
}

export interface SafeAdminGoogleWorkspaceConfig {
  configured: boolean;
  clientId: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  projectId: string;
  projectNumber: string;
  missingConfig: string[];
  diagnostics: GoogleWorkspaceDiagnostics;
}

export function maskSecretPreview(secret: string): string {
  const clean = String(secret || '').trim();
  if (!clean) return '';
  if (clean.length <= 8) return '••••••••';
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export function validateGoogleWorkspaceProjectConsistency(params: {
  clientId: string;
  apiKey: string;
  projectId: string;
  projectNumber: string;
  source?: GoogleWorkspaceDiagnostics['source'];
  encryptedAtRest?: boolean;
}): GoogleWorkspaceDiagnostics {
  const clientId = params.clientId.trim();
  const apiKey = params.apiKey.trim();
  const projectId = params.projectId.trim();
  const projectNumber = params.projectNumber.trim();

  const clientIdFormatOk = !clientId || clientId.endsWith('.apps.googleusercontent.com');
  const apiKeyFormatOk = !apiKey || apiKey.startsWith('AIza');
  const projectNumberFormatOk = !projectNumber || /^\d+$/.test(projectNumber);

  const clientNumMatch = clientId.match(/^(\d+)-/);
  const clientProjectNumberPrefix = clientNumMatch?.[1] || '';

  let projectAlignmentOk = true;
  let projectAlignmentMessage = '';

  if (clientId && !clientIdFormatOk) {
    projectAlignmentOk = false;
    projectAlignmentMessage =
      'El Client ID debe terminar en .apps.googleusercontent.com y pertenecer a MyStudent Integrations.';
  } else if (apiKey && !apiKeyFormatOk) {
    projectAlignmentOk = false;
    projectAlignmentMessage =
      'La API Key de Google Cloud suele comenzar por AIza... Verifica que sea la clave de Picker del proyecto.';
  } else if (projectNumber && !projectNumberFormatOk) {
    projectAlignmentOk = false;
    projectAlignmentMessage =
      'GOOGLE_WORKSPACE_PROJECT_NUMBER debe ser estrictamente numérico para usarlo como appId de Google Picker.';
  } else if (projectId && !projectNumber) {
    projectAlignmentOk = false;
    projectAlignmentMessage =
      'Falta GOOGLE_WORKSPACE_PROJECT_NUMBER (numérico). Google Picker lo necesita como appId; no uses el Project ID textual.';
  } else if (
    clientProjectNumberPrefix &&
    projectNumber &&
    clientProjectNumberPrefix !== projectNumber
  ) {
    projectAlignmentOk = false;
    projectAlignmentMessage = `El prefijo numérico del Client ID (${clientProjectNumberPrefix}) no coincide con GOOGLE_WORKSPACE_PROJECT_NUMBER (${projectNumber}). Comprueba que ambos pertenezcan al proyecto MyStudent Integrations.`;
  } else if (clientId && apiKey && projectId && projectNumber) {
    projectAlignmentMessage =
      'Credenciales alineadas con el formato esperado para el proyecto independiente MyStudent Integrations.';
  }

  return {
    source: params.source || 'unconfigured',
    clientIdFormatOk,
    apiKeyFormatOk,
    projectNumberFormatOk,
    projectAlignmentOk,
    projectAlignmentMessage,
    encryptedAtRest: Boolean(params.encryptedAtRest),
  };
}

let cachedDbWorkspaceConfig: {
  clientId?: string;
  apiKey?: string;
  projectId?: string;
  projectNumber?: string;
  encryptedAtRest?: boolean;
  fetchedAt: number;
} | null = null;

export async function getGoogleWorkspaceServerConfig(): Promise<GoogleWorkspaceServerConfig> {
  const envClientId = (process.env['GOOGLE_WORKSPACE_CLIENT_ID'] || '').trim();
  const envApiKey = (process.env['GOOGLE_WORKSPACE_API_KEY'] || '').trim();
  const envProjectId = (process.env['GOOGLE_WORKSPACE_PROJECT_ID'] || '').trim();
  const envProjectNumber = (process.env['GOOGLE_WORKSPACE_PROJECT_NUMBER'] || '').trim();

  let dbClientId = '';
  let dbApiKey = '';
  let dbProjectId = '';
  let dbProjectNumber = '';
  let dbEncryptedAtRest = false;

  if ((!envClientId || !envApiKey || !envProjectId || !envProjectNumber) && isDatabaseConfigured()) {
    if (cachedDbWorkspaceConfig && Date.now() - cachedDbWorkspaceConfig.fetchedAt < 10000) {
      dbClientId = cachedDbWorkspaceConfig.clientId || '';
      dbApiKey = cachedDbWorkspaceConfig.apiKey || '';
      dbProjectId = cachedDbWorkspaceConfig.projectId || '';
      dbProjectNumber = cachedDbWorkspaceConfig.projectNumber || '';
      dbEncryptedAtRest = Boolean(cachedDbWorkspaceConfig.encryptedAtRest);
    } else {
      try {
        const [row] = await db
          .select()
          .from(platformSettings)
          .where(eq(platformSettings.key, 'google_workspace_config'))
          .limit(1);
        if (row?.value && typeof row.value === 'object') {
          const val = row.value as Record<string, unknown>;
          const isEncryptedRow = Boolean(val['encrypted'] && typeof val['payload'] === 'string');
          const rawPayload = isEncryptedRow
            ? JSON.parse(decryptConnectSecret(String(val['payload'])))
            : val;

          dbClientId = String(rawPayload['clientId'] || '').trim();
          dbApiKey = String(rawPayload['apiKey'] || '').trim();
          dbProjectId = String(rawPayload['projectId'] || '').trim();
          dbProjectNumber = String(rawPayload['projectNumber'] || '').trim();
          dbEncryptedAtRest = isEncryptedRow;

          cachedDbWorkspaceConfig = {
            clientId: dbClientId,
            apiKey: dbApiKey,
            projectId: dbProjectId,
            projectNumber: dbProjectNumber,
            encryptedAtRest: dbEncryptedAtRest,
            fetchedAt: Date.now(),
          };
        }
      } catch {
        // non-fatal
      }
    }
  }

  const clientId = envClientId || dbClientId;
  const apiKey = envApiKey || dbApiKey;
  const projectId = envProjectId || dbProjectId;
  const explicitNumber = envProjectNumber || dbProjectNumber;
  const projectNumber = explicitNumber || (/^\d+$/.test(projectId) ? projectId : '');

  const missingConfig: string[] = [];
  if (!clientId) missingConfig.push('GOOGLE_WORKSPACE_CLIENT_ID');
  if (!apiKey) missingConfig.push('GOOGLE_WORKSPACE_API_KEY');
  if (!projectId) missingConfig.push('GOOGLE_WORKSPACE_PROJECT_ID');
  if (!projectNumber) missingConfig.push('GOOGLE_WORKSPACE_PROJECT_NUMBER');

  const hasAnyEnv = Boolean(envClientId || envApiKey || envProjectId || envProjectNumber);
  const hasAnyDb = Boolean(dbClientId || dbApiKey || dbProjectId || dbProjectNumber);
  const source: GoogleWorkspaceDiagnostics['source'] =
    hasAnyEnv && hasAnyDb ? 'mixed' : hasAnyEnv ? 'env' : hasAnyDb ? 'database' : 'unconfigured';

  const diagnostics = validateGoogleWorkspaceProjectConsistency({
    clientId,
    apiKey,
    projectId,
    projectNumber,
    source,
    encryptedAtRest: source === 'env' ? true : dbEncryptedAtRest,
  });

  return {
    configured: Boolean(clientId && apiKey && projectId),
    clientId,
    apiKey,
    projectId,
    projectNumber,
    missingConfig,
    diagnostics,
  };
}

export function getSafeGoogleWorkspaceAdminConfig(
  cfg: GoogleWorkspaceServerConfig
): SafeAdminGoogleWorkspaceConfig {
  return {
    configured: cfg.configured,
    clientId: cfg.clientId,
    hasApiKey: Boolean(cfg.apiKey),
    apiKeyMasked: maskSecretPreview(cfg.apiKey),
    projectId: cfg.projectId,
    projectNumber: cfg.projectNumber,
    missingConfig: cfg.missingConfig,
    diagnostics:
      cfg.diagnostics ||
      validateGoogleWorkspaceProjectConsistency({
        clientId: cfg.clientId,
        apiKey: cfg.apiKey,
        projectId: cfg.projectId,
        projectNumber: cfg.projectNumber,
      }),
  };
}

export async function saveGoogleWorkspaceServerConfig(params: {
  clientId: string;
  apiKey: string;
  projectId: string;
  projectNumber?: string;
  userId?: string;
}): Promise<GoogleWorkspaceServerConfig> {
  if (!isDatabaseConfigured()) {
    throw new Error('Base de datos no disponible para guardar la configuración.');
  }

  const existingCfg = await getGoogleWorkspaceServerConfig();
  const cleanClientId = params.clientId.trim();
  const incomingApiKey = params.apiKey.trim();
  const cleanApiKey =
    !incomingApiKey || incomingApiKey.includes('••••')
      ? existingCfg.apiKey
      : incomingApiKey;
  const cleanProjectId = params.projectId.trim();
  const rawNumber = (params.projectNumber || '').trim();
  if (rawNumber && !/^\d+$/.test(rawNumber)) {
    throw new Error(
      'GOOGLE_WORKSPACE_PROJECT_NUMBER debe contener solo dígitos numéricos (es el appId de Google Picker).'
    );
  }
  const cleanProjectNumber = rawNumber || (/^\d+$/.test(cleanProjectId) ? cleanProjectId : '');

  const rawJson = JSON.stringify({
    clientId: cleanClientId,
    apiKey: cleanApiKey,
    projectId: cleanProjectId,
    projectNumber: cleanProjectNumber,
    updatedAt: new Date().toISOString(),
  });

  const encDiag = getTokenEncryptionDiagnostics();
  let encryptedAtRest = false;
  let storedValue: unknown = {
    clientId: cleanClientId,
    apiKey: cleanApiKey,
    projectId: cleanProjectId,
    projectNumber: cleanProjectNumber,
    updatedAt: new Date().toISOString(),
  };

  if (encDiag.persistentKeyConfigured) {
    try {
      const encrypted = encryptConnectSecret(rawJson);
      if (encrypted) {
        encryptedAtRest = true;
        storedValue = {
          encrypted: true,
          payload: encrypted,
          updatedAt: new Date().toISOString(),
        };
      }
    } catch {
      // fallback only if crypto fails unexpectedly
    }
  }

  const [existing] = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.key, 'google_workspace_config'))
    .limit(1);

  if (existing) {
    await db
      .update(platformSettings)
      .set({
        value: storedValue as Record<string, unknown>,
        updatedBy: params.userId || null,
        updatedAt: new Date(),
      })
      .where(eq(platformSettings.id, existing.id));
  } else {
    await db.insert(platformSettings).values({
      key: 'google_workspace_config',
      value: storedValue as Record<string, unknown>,
      updatedBy: params.userId || null,
    });
  }

  cachedDbWorkspaceConfig = {
    clientId: cleanClientId,
    apiKey: cleanApiKey,
    projectId: cleanProjectId,
    projectNumber: cleanProjectNumber,
    encryptedAtRest,
    fetchedAt: Date.now(),
  };

  return getGoogleWorkspaceServerConfig();
}

export async function getAllProviderCapabilities(): Promise<Record<ConnectProvider, ConnectProviderCapabilities>> {
  const [settings, gwConfig] = await Promise.all([
    getMergedPlatformSettings(),
    getGoogleWorkspaceServerConfig(),
  ]);
  const hasGoogleWorkspace = gwConfig.configured;
  const hasSpotify = Boolean(
    (process.env['SPOTIFY_CLIENT_ID'] || '').trim() &&
      (process.env['SPOTIFY_CLIENT_SECRET'] || '').trim()
  );
  const hasCanva = Boolean(
    (process.env['CANVA_CLIENT_ID'] || '').trim() &&
      (process.env['CANVA_CLIENT_SECRET'] || '').trim()
  );
  const hasYoutubeKey = Boolean((process.env['YOUTUBE_API_KEY'] || '').trim());

  const make = (provider: ConnectProvider): ConnectProviderCapabilities => {
    const meta = PROVIDER_META[provider];
    const moduleEnabled = settings.modulesEnabled[meta.moduleKey] !== false;
    let configured = true;
    const missingEnvVars: string[] = [];

    if (provider === 'spotify') {
      configured = hasSpotify;
      if (!(process.env['SPOTIFY_CLIENT_ID'] || '').trim()) missingEnvVars.push('SPOTIFY_CLIENT_ID');
      if (!(process.env['SPOTIFY_CLIENT_SECRET'] || '').trim()) {
        missingEnvVars.push('SPOTIFY_CLIENT_SECRET');
      }
    } else if (provider === 'canva') {
      configured = hasCanva;
      if (!(process.env['CANVA_CLIENT_ID'] || '').trim()) missingEnvVars.push('CANVA_CLIENT_ID');
      if (!(process.env['CANVA_CLIENT_SECRET'] || '').trim()) missingEnvVars.push('CANVA_CLIENT_SECRET');
    } else if (provider === 'youtube') {
      // YouTube works via oEmbed + user-supplied transcripts, enhanced by optional YOUTUBE_API_KEY
      configured = true;
      if (!hasYoutubeKey) missingEnvVars.push('YOUTUBE_API_KEY (opcional para metadata ampliada)');
    } else {
      configured = hasGoogleWorkspace;
      if (!hasGoogleWorkspace) {
        missingEnvVars.push(...gwConfig.missingConfig);
      }
    }

    return {
      provider,
      label: meta.label,
      moduleEnabled,
      configured,
      authKind: meta.authKind,
      missingEnvVars,
      requiredScopes: meta.scopes,
      notes: meta.notes,
    };
  };

  return {
    youtube: make('youtube'),
    canva: make('canva'),
    spotify: make('spotify'),
    google_drive: make('google_drive'),
    google_docs: make('google_docs'),
    google_classroom: make('google_classroom'),
  };
}

export async function logIntegrationSync(params: {
  userId?: string | null;
  provider: string;
  action: string;
  status: 'SUCCESS' | 'ERROR' | 'REVOKED';
  details?: string;
  durationMs?: number;
}): Promise<void> {
  if (!isDatabaseConfigured()) return;
  try {
    await db.insert(integrationSyncLogs).values({
      userId: params.userId || null,
      provider: params.provider,
      action: params.action,
      status: params.status,
      details: String(params.details || '').slice(0, 500),
      durationMs: Math.max(0, Math.round(params.durationMs || 0)),
    });
  } catch (err) {
    console.warn('[AI Connect] Failed to write integration_sync_logs:', err);
  }
}

export async function listUserConnections(userId: string): Promise<SafeUserConnectionDTO[]> {
  const caps = await getAllProviderCapabilities();
  const rows = isDatabaseConfigured()
    ? await db.select().from(userConnections).where(eq(userConnections.userId, userId))
    : [];
  const rowMap = new Map(rows.map((r) => [r.provider as ConnectProvider, r]));

  const orderedProviders: ConnectProvider[] = [
    'google_drive',
    'google_docs',
    'google_classroom',
    'spotify',
    'canva',
    'youtube',
  ];

  return orderedProviders.map((provider) => {
    const cap = caps[provider];
    const row = rowMap.get(provider);

    let status: ConnectionStatusCode = 'NOT_CONNECTED';
    if (!cap.moduleEnabled) {
      status = 'DISABLED_BY_ADMIN';
    } else if (provider !== 'youtube' && !cap.configured) {
      status = 'NEEDS_CONFIG';
    } else if (row) {
      const dbStatus = String(row.status || 'NOT_CONNECTED').toUpperCase();
      if (dbStatus === 'CONNECTED') {
        if (
          cap.authKind === 'oauth_3p' &&
          row.tokenExpiresAt &&
          new Date(row.tokenExpiresAt).getTime() <= Date.now() &&
          !row.refreshTokenEnc
        ) {
          status = 'EXPIRED';
        } else if (cap.authKind === 'oauth_3p' && !row.accessTokenEnc) {
          status = 'NOT_CONNECTED';
        } else if (
          cap.authKind === 'google_workspace' &&
          row.tokenExpiresAt &&
          new Date(row.tokenExpiresAt).getTime() <= Date.now() &&
          !row.refreshTokenEnc
        ) {
          status = 'EXPIRED';
        } else {
          status = 'CONNECTED';
        }
      } else if (dbStatus === 'EXPIRED' || dbStatus === 'ERROR' || dbStatus === 'REVOKED') {
        status = dbStatus as ConnectionStatusCode;
      }
    }

    return {
      provider,
      label: cap.label,
      status,
      moduleEnabled: cap.moduleEnabled,
      configured: cap.configured,
      authKind: cap.authKind,
      missingEnvVars: cap.missingEnvVars,
      requiredScopes: cap.requiredScopes,
      grantedScopes: Array.isArray(row?.scopesJson) ? row!.scopesJson : [],
      externalAccountId: row?.externalAccountId || '',
      externalAccountName: row?.externalAccountName || '',
      tokenExpiresAt: row?.tokenExpiresAt ? new Date(row.tokenExpiresAt).toISOString() : null,
      connectedAt: row?.createdAt ? new Date(row.createdAt).toISOString() : null,
      lastSyncAt: row?.lastSyncAt ? new Date(row.lastSyncAt).toISOString() : null,
      lastError: row?.lastError || '',
      hasServerSessionToken: Boolean(row?.accessTokenEnc),
      metadata: (row?.metadataJson as Record<string, unknown>) || {},
    };
  });
}

export async function upsertUserConnection(params: {
  userId: string;
  provider: ConnectProvider;
  status: 'CONNECTED' | 'EXPIRED' | 'ERROR' | 'REVOKED' | 'NOT_CONNECTED';
  externalAccountId?: string;
  externalAccountName?: string;
  scopes?: string[];
  accessToken?: string;
  refreshToken?: string;
  expiresInSeconds?: number;
  metadata?: Record<string, unknown>;
  lastError?: string;
}): Promise<void> {
  if (!isDatabaseConfigured()) return;
  const accessTokenEnc = params.accessToken ? encryptConnectSecret(params.accessToken) : undefined;
  const refreshTokenEnc = params.refreshToken ? encryptConnectSecret(params.refreshToken) : undefined;
  const tokenExpiresAt =
    typeof params.expiresInSeconds === 'number' && params.expiresInSeconds > 0
      ? new Date(Date.now() + params.expiresInSeconds * 1000)
      : undefined;
  const now = new Date();

  const [existing] = await db
    .select()
    .from(userConnections)
    .where(and(eq(userConnections.userId, params.userId), eq(userConnections.provider, params.provider)))
    .limit(1);

  if (existing) {
    await db
      .update(userConnections)
      .set({
        status: params.status,
        externalAccountId: params.externalAccountId ?? existing.externalAccountId,
        externalAccountName: params.externalAccountName ?? existing.externalAccountName,
        scopesJson: params.scopes ?? existing.scopesJson,
        accessTokenEnc: accessTokenEnc !== undefined ? accessTokenEnc : existing.accessTokenEnc,
        refreshTokenEnc: refreshTokenEnc !== undefined ? refreshTokenEnc : existing.refreshTokenEnc,
        tokenExpiresAt: tokenExpiresAt !== undefined ? tokenExpiresAt : existing.tokenExpiresAt,
        metadataJson: params.metadata
          ? { ...(existing.metadataJson || {}), ...params.metadata }
          : existing.metadataJson,
        lastError: params.lastError !== undefined ? params.lastError : '',
        lastSyncAt: params.status === 'CONNECTED' ? now : existing.lastSyncAt,
        updatedAt: now,
      })
      .where(eq(userConnections.id, existing.id));
    return;
  }

  await db.insert(userConnections).values({
    userId: params.userId,
    provider: params.provider,
    status: params.status,
    externalAccountId: params.externalAccountId || '',
    externalAccountName: params.externalAccountName || '',
    scopesJson: params.scopes || [],
    accessTokenEnc: accessTokenEnc || '',
    refreshTokenEnc: refreshTokenEnc || '',
    tokenExpiresAt: tokenExpiresAt || null,
    metadataJson: params.metadata || {},
    lastError: params.lastError || '',
    lastSyncAt: params.status === 'CONNECTED' ? now : null,
  });
}

async function refreshSpotifyToken(refreshToken: string) {
  const clientId = (process.env['SPOTIFY_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['SPOTIFY_CLIENT_SECRET'] || '').trim();
  if (!clientId || !clientSecret) {
    throw new Error('Credenciales de Spotify no configuradas en el servidor.');
  }
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const resp = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };
  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'No se pudo renovar el token de Spotify.');
  }
  return data;
}

async function refreshCanvaToken(refreshToken: string) {
  const clientId = (process.env['CANVA_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['CANVA_CLIENT_SECRET'] || '').trim();
  if (!clientId || !clientSecret) {
    throw new Error('Credenciales de Canva no configuradas en el servidor.');
  }
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const resp = await fetch('https://api.canva.com/rest/v1/oauth/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };
  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'No se pudo renovar el token de Canva.');
  }
  return data;
}

export async function getValidProviderAccessToken(
  userId: string,
  provider: 'spotify' | 'canva'
): Promise<string> {
  if (!isDatabaseConfigured()) {
    throw new Error(`Tu cuenta de ${PROVIDER_META[provider].label} no está conectada.`);
  }
  const [row] = await db
    .select()
    .from(userConnections)
    .where(and(eq(userConnections.userId, userId), eq(userConnections.provider, provider)))
    .limit(1);

  if (!row || row.status !== 'CONNECTED' || !row.accessTokenEnc) {
    throw new Error(`Tu cuenta de ${PROVIDER_META[provider].label} no está conectada.`);
  }

  const expiresSoon =
    row.tokenExpiresAt && new Date(row.tokenExpiresAt).getTime() <= Date.now() + 45_000;

  if (!expiresSoon) {
    return decryptConnectSecret(row.accessTokenEnc);
  }

  if (!row.refreshTokenEnc) {
    await db
      .update(userConnections)
      .set({
        status: 'EXPIRED',
        lastError: 'La sesión expiró y requiere volver a autorizar.',
        updatedAt: new Date(),
      })
      .where(eq(userConnections.id, row.id));
    throw new Error(`Tu sesión de ${PROVIDER_META[provider].label} ha caducado. Vuelve a conectar la cuenta.`);
  }

  try {
    const plainRefresh = decryptConnectSecret(row.refreshTokenEnc);
    const refreshed =
      provider === 'spotify'
        ? await refreshSpotifyToken(plainRefresh)
        : await refreshCanvaToken(plainRefresh);

    await upsertUserConnection({
      userId,
      provider,
      status: 'CONNECTED',
      accessToken: refreshed.access_token!,
      refreshToken: refreshed.refresh_token || plainRefresh,
      expiresInSeconds: Number(refreshed.expires_in || 3600),
      lastError: '',
    });
    return refreshed.access_token!;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error renovando credenciales';
    await db
      .update(userConnections)
      .set({
        status: 'EXPIRED',
        lastError: message,
        updatedAt: new Date(),
      })
      .where(eq(userConnections.id, row.id));
    throw new Error(message);
  }
}

export async function disconnectAndRevokeConnection(params: {
  userId: string;
  provider: ConnectProvider | 'google_all';
}): Promise<void> {
  const providersToRevoke: ConnectProvider[] =
    params.provider === 'google_all'
      ? ['google_drive', 'google_docs', 'google_classroom']
      : [params.provider];

  for (const prov of providersToRevoke) {
    const [existing] = await db
      .select()
      .from(userConnections)
      .where(and(eq(userConnections.userId, params.userId), eq(userConnections.provider, prov)))
      .limit(1);

    if (existing && existing.accessTokenEnc) {
      try {
        const token = decryptConnectSecret(existing.accessTokenEnc);
        if (prov === 'canva' && token) {
          const clientId = (process.env['CANVA_CLIENT_ID'] || '').trim();
          const clientSecret = (process.env['CANVA_CLIENT_SECRET'] || '').trim();
          if (clientId && clientSecret) {
            const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
            await fetch('https://api.canva.com/rest/v1/oauth/revoke', {
              method: 'POST',
              headers: {
                Authorization: `Basic ${basic}`,
                'Content-Type': 'application/x-www-form-urlencoded',
              },
              body: new URLSearchParams({ token }),
            }).catch(() => {});
          }
        }
      } catch {
        // ignore decrypt/revoke errors when wiping tokens locally
      }
    }

    if (existing) {
      await db
        .update(userConnections)
        .set({
          status: 'REVOKED',
          accessTokenEnc: '',
          refreshTokenEnc: '',
          tokenExpiresAt: null,
          scopesJson: [],
          lastError: '',
          updatedAt: new Date(),
        })
        .where(eq(userConnections.id, existing.id));
    }

    await logIntegrationSync({
      userId: params.userId,
      provider: prov,
      action: 'disconnect',
      status: 'REVOKED',
      details: 'Conexión revocada y credenciales locales eliminadas.',
    });
  }
}

export async function getStoredGoogleWorkspaceToken(userId: string): Promise<string> {
  if (!isDatabaseConfigured()) return '';
  const rows = await db
    .select()
    .from(userConnections)
    .where(eq(userConnections.userId, userId));

  const googleRows = rows.filter(
    (r) =>
      (r.provider === 'google_drive' || r.provider === 'google_docs' || r.provider === 'google_classroom') &&
      r.status === 'CONNECTED' &&
      Boolean(r.accessTokenEnc)
  );

  for (const row of googleRows) {
    if (row.tokenExpiresAt && new Date(row.tokenExpiresAt).getTime() <= Date.now() + 15_000) {
      continue;
    }
    try {
      const plain = decryptConnectSecret(row.accessTokenEnc);
      if (plain) return plain;
    } catch {
      // try next row
    }
  }
  return '';
}

export async function markGoogleWorkspaceConnectionsExpired(
  userId: string,
  reason = 'Tu sesión de Google Workspace ha caducado. Pulsa "Reconectar" para continuar.'
): Promise<void> {
  if (!isDatabaseConfigured()) return;
  for (const prov of ['google_drive', 'google_docs', 'google_classroom'] as const) {
    await db
      .update(userConnections)
      .set({
        status: 'EXPIRED',
        accessTokenEnc: '',
        lastError: reason,
        updatedAt: new Date(),
      })
      .where(and(eq(userConnections.userId, userId), eq(userConnections.provider, prov)))
      .catch(() => {});
  }
}

export async function verifyAndCheckProviderConnection(params: {
  userId: string;
  provider: ConnectProvider;
  googleAccessToken?: string;
}): Promise<{ ok: boolean; status: ConnectionStatusCode; message: string }> {
  const { userId, provider } = params;
  const caps = await getAllProviderCapabilities();
  const cap = caps[provider];

  if (!cap.moduleEnabled) {
    return { ok: false, status: 'DISABLED_BY_ADMIN', message: 'Integración deshabilitada por administración.' };
  }
  if (provider !== 'youtube' && !cap.configured) {
    return {
      ok: false,
      status: 'NEEDS_CONFIG',
      message: `Faltan credenciales en servidor: ${cap.missingEnvVars.join(', ')}`,
    };
  }

  if (provider === 'youtube') {
    await logIntegrationSync({
      userId,
      provider: 'youtube',
      action: 'verify_connection',
      status: 'SUCCESS',
      details: 'Análisis de YouTube operativo por enlace y transcripción.',
    });
    return { ok: true, status: 'CONNECTED', message: 'YouTube operativo por enlace y transcripción.' };
  }

  if (provider === 'spotify' || provider === 'canva') {
    try {
      const token = await getValidProviderAccessToken(userId, provider);
      const endpoint =
        provider === 'spotify'
          ? 'https://api.spotify.com/v1/me'
          : 'https://api.canva.com/rest/v1/users/me';
      const resp = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        const isAuth = resp.status === 401;
        const isPerm = resp.status === 403;
        const msg = isAuth
          ? `Token de ${cap.label} revocado o caducado. Pulsa Reconectar.`
          : isPerm
          ? `Permisos insuficientes (403) en ${cap.label}. Revisa los scopes concedidos o usuarios de prueba.`
          : `${cap.label} respondió con código ${resp.status}.`;
        await upsertUserConnection({
          userId,
          provider,
          status: isAuth ? 'EXPIRED' : 'ERROR',
          lastError: msg,
        });
        await logIntegrationSync({ userId, provider, action: 'verify_connection', status: 'ERROR', details: msg });
        return { ok: false, status: isAuth ? 'EXPIRED' : 'ERROR', message: msg };
      }

      await upsertUserConnection({
        userId,
        provider,
        status: 'CONNECTED',
        lastError: '',
      });
      await logIntegrationSync({
        userId,
        provider,
        action: 'verify_connection',
        status: 'SUCCESS',
        details: `Conexión con ${cap.label} verificada correctamente.`,
      });
      return { ok: true, status: 'CONNECTED', message: `${cap.label} conectado y verificado.` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : `No se pudo verificar ${cap.label}.`;
      return { ok: false, status: 'ERROR', message: msg };
    }
  }

  // Google Workspace provider check
  const token = (params.googleAccessToken || '').trim() || (await getStoredGoogleWorkspaceToken(userId));
  if (!token) {
    await markGoogleWorkspaceConnectionsExpired(
      userId,
      'Falta el token de sesión de Google Workspace. Pulsa "Continuar con Google" para reactivar la sesión.'
    );
    return {
      ok: false,
      status: 'EXPIRED',
      message: 'No hay sesión activa de Google Workspace. Pulsa "Continuar con Google" para autorizar.',
    };
  }

  try {
    const resp = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(7000) }
    );
    const info = (await resp.json().catch(() => ({}))) as {
      aud?: string;
      scope?: string;
      email?: string;
      sub?: string;
      expires_in?: string;
      error_description?: string;
    };
    if (!resp.ok || info.error_description) {
      await markGoogleWorkspaceConnectionsExpired(userId);
      await logIntegrationSync({
        userId,
        provider,
        action: 'verify_connection',
        status: 'ERROR',
        details: 'Token de Google Workspace caducado o revocado.',
      });
      return {
        ok: false,
        status: 'EXPIRED',
        message: 'Tu sesión de Google Workspace caducó. Pulsa "Continuar con Google" para renovarla.',
      };
    }

    const gwConfig = await getGoogleWorkspaceServerConfig();
    if (gwConfig.configured && gwConfig.clientId && info.aud && info.aud !== gwConfig.clientId) {
      const audMsg = 'El token de acceso no corresponde al Client ID autorizado de MyStudent Integrations.';
      await upsertUserConnection({ userId, provider, status: 'ERROR', lastError: audMsg });
      return { ok: false, status: 'ERROR', message: audMsg };
    }

    const scopes = String(info.scope || '').split(/\s+/).filter(Boolean);
    const hasRequiredScope =
      provider === 'google_drive'
        ? scopes.some((s) => s.includes('drive'))
        : provider === 'google_docs'
        ? scopes.some((s) => s.includes('documents') || s.includes('drive'))
        : scopes.some((s) => s.includes('classroom'));

    if (!hasRequiredScope) {
      const scopeMsg = `Faltan permisos (scopes) requeridos para ${cap.label}. Pulsa "Continuar con Google" y acepta los permisos.`;
      await upsertUserConnection({ userId, provider, status: 'ERROR', lastError: scopeMsg });
      return { ok: false, status: 'ERROR', message: scopeMsg };
    }
    const expiresSec = Number.parseInt(info.expires_in || '3600', 10) || 3600;
    await upsertUserConnection({
      userId,
      provider,
      status: 'CONNECTED',
      externalAccountId: info.sub || '',
      externalAccountName: info.email || 'Cuenta Google Workspace',
      scopes,
      accessToken: token,
      expiresInSeconds: expiresSec,
      lastError: '',
    });
    await logIntegrationSync({
      userId,
      provider,
      action: 'verify_connection',
      status: 'SUCCESS',
      details: `Sesión Google verificada (${info.email || 'Workspace'}).`,
    });
    return {
      ok: true,
      status: 'CONNECTED',
      message: `Sesión de ${cap.label} verificada (${info.email || 'Google Workspace'}).`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error consultando verificación con Google.';
    return { ok: false, status: 'ERROR', message: msg };
  }
}

export async function getRecentIntegrationLogsForAdmin(limit = 40) {
  if (!isDatabaseConfigured()) return [];
  return db
    .select({
      id: integrationSyncLogs.id,
      provider: integrationSyncLogs.provider,
      action: integrationSyncLogs.action,
      status: integrationSyncLogs.status,
      details: integrationSyncLogs.details,
      durationMs: integrationSyncLogs.durationMs,
      createdAt: integrationSyncLogs.createdAt,
    })
    .from(integrationSyncLogs)
    .orderBy(desc(integrationSyncLogs.createdAt))
    .limit(limit);
}

export interface AdminProviderDiagnostic {
  provider: ConnectProvider;
  configured: boolean;
  moduleEnabled: boolean;
  statusLabel:
    | 'Configurado'
    | 'Pendiente de credenciales'
    | 'Conectado'
    | 'Error de autorización'
    | 'Error de permisos'
    | 'Deshabilitado';
  connectedCount: number;
  authErrorCount: number;
  permissionErrorCount: number;
  lastErrorSummary: string;
}

export async function getConnectProviderDiagnosticsForAdmin(
  capabilities: Record<ConnectProvider, ConnectProviderCapabilities>
): Promise<Record<ConnectProvider, AdminProviderDiagnostic>> {
  const providers: ConnectProvider[] = [
    'google_drive',
    'google_docs',
    'google_classroom',
    'spotify',
    'canva',
    'youtube',
  ];

  const counters = new Map<
    ConnectProvider,
    { connectedCount: number; authErrorCount: number; permissionErrorCount: number; lastErrorSummary: string }
  >();
  for (const p of providers) {
    counters.set(p, {
      connectedCount: 0,
      authErrorCount: 0,
      permissionErrorCount: 0,
      lastErrorSummary: '',
    });
  }

  if (isDatabaseConfigured()) {
    const rows = await db
      .select({
        provider: userConnections.provider,
        status: userConnections.status,
        lastError: userConnections.lastError,
      })
      .from(userConnections);

    for (const row of rows) {
      const p = row.provider as ConnectProvider;
      const bucket = counters.get(p);
      if (!bucket) continue;
      const st = String(row.status || '').toUpperCase();
      const errText = String(row.lastError || '').trim();

      if (st === 'CONNECTED') {
        bucket.connectedCount += 1;
      } else if (st === 'EXPIRED' || st === 'REVOKED') {
        bucket.authErrorCount += 1;
      } else if (st === 'ERROR') {
        if (/permiso|scope|403|forbidden|autorizad/i.test(errText)) {
          bucket.permissionErrorCount += 1;
        } else {
          bucket.authErrorCount += 1;
        }
      }

      if (errText && !bucket.lastErrorSummary) {
        bucket.lastErrorSummary = errText.slice(0, 180);
      }
    }
  }

  const out = {} as Record<ConnectProvider, AdminProviderDiagnostic>;
  for (const p of providers) {
    const cap = capabilities[p];
    const bucket = counters.get(p)!;
    let statusLabel: AdminProviderDiagnostic['statusLabel'];
    if (!cap.moduleEnabled) {
      statusLabel = 'Deshabilitado';
    } else if (p !== 'youtube' && !cap.configured) {
      statusLabel = 'Pendiente de credenciales';
    } else if (bucket.permissionErrorCount > 0 && bucket.connectedCount === 0) {
      statusLabel = 'Error de permisos';
    } else if (bucket.authErrorCount > 0 && bucket.connectedCount === 0) {
      statusLabel = 'Error de autorización';
    } else if (bucket.connectedCount > 0) {
      statusLabel = 'Conectado';
    } else {
      statusLabel = 'Configurado';
    }

    out[p] = {
      provider: p,
      configured: cap.configured,
      moduleEnabled: cap.moduleEnabled,
      statusLabel,
      connectedCount: bucket.connectedCount,
      authErrorCount: bucket.authErrorCount,
      permissionErrorCount: bucket.permissionErrorCount,
      lastErrorSummary: bucket.lastErrorSummary,
    };
  }
  return out;
}
