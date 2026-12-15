import { apiFetch } from './api.ts';
import type { ConnectStatusResponse } from '../modules/connect/types.ts';

export const GOOGLE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/documents.readonly',
  'https://www.googleapis.com/auth/classroom.courses.readonly',
  'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
  'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
  'https://www.googleapis.com/auth/classroom.announcements.readonly',
] as const;

// Strictly in-memory OAuth access token cache (never stored in localStorage, sessionStorage, or cookies).
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;
let cachedGoogleEmail: string | null = null;
let cachedGoogleDisplayName: string | null = null;
let activeAuthPromise: Promise<{ accessToken: string; email: string; displayName: string }> | null = null;

const sessionListeners = new Set<() => void>();
function notifySessionListeners() {
  for (const listener of sessionListeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
}

export function subscribeGoogleWorkspaceSession(listener: () => void): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

let cachedClientConfig: {
  configured: boolean;
  clientId: string;
  apiKey: string;
  appId: string;
  missingConfig: string[];
} | null = null;
let clientConfigFetchedAt = 0;

export async function getGoogleWorkspaceClientConfig(forceRefresh = false): Promise<{
  configured: boolean;
  clientId: string;
  apiKey: string;
  appId: string;
  missingConfig: string[];
}> {
  if (!forceRefresh && cachedClientConfig && Date.now() - clientConfigFetchedAt < 15000) {
    return cachedClientConfig;
  }
  const statusRes = await apiFetch<ConnectStatusResponse>('/api/connect/status');
  const gw = statusRes.googleWorkspaceClient;
  cachedClientConfig = {
    configured: Boolean(gw?.configured),
    clientId: gw?.clientId || '',
    apiKey: gw?.apiKey || '',
    appId: gw?.appId || '',
    missingConfig: gw?.missingConfig || [],
  };
  clientConfigFetchedAt = Date.now();
  return cachedClientConfig;
}

export function getGoogleWorkspaceToken(): string | null {
  if (!cachedAccessToken) return null;
  if (Date.now() >= cachedTokenExpiresAt - 60_000) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
    notifySessionListeners();
    return null;
  }
  return cachedAccessToken;
}

export function getCachedGoogleEmail(): string | null {
  return cachedGoogleEmail;
}

export function getCachedGoogleDisplayName(): string | null {
  return cachedGoogleDisplayName;
}

// Lazy-load Google Identity Services (GSI) script
let gisScriptPromise: Promise<void> | null = null;

export function loadGoogleIdentityServices(): Promise<void> {
  if (gisScriptPromise) return gisScriptPromise;
  gisScriptPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      resolve();
      return;
    }
    const win = window as unknown as { google?: { accounts?: { oauth2?: unknown } } };
    if (win.google?.accounts?.oauth2) {
      resolve();
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve());
      existingScript.addEventListener('error', () => {
        gisScriptPromise = null;
        reject(new Error('No se pudo cargar Google Identity Services.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('No se pudo cargar Google Identity Services (GSI). Comprueba la conexión.'));
    };
    document.head.appendChild(script);
  });
  return gisScriptPromise;
}

export async function clearGoogleWorkspaceSession(): Promise<void> {
  const tokenToRevoke = cachedAccessToken;
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  cachedGoogleEmail = null;
  cachedGoogleDisplayName = null;
  notifySessionListeners();

  if (tokenToRevoke && typeof window !== 'undefined') {
    try {
      const win = window as unknown as {
        google?: {
          accounts?: {
            oauth2?: {
              revoke?: (token: string, done: () => void) => void;
            };
          };
        };
      };
      if (win.google?.accounts?.oauth2?.revoke) {
        win.google.accounts.oauth2.revoke(tokenToRevoke, () => {});
      }
    } catch {
      // non-fatal revocation
    }
  }
}

export async function signInWithGoogleWorkspace(params?: {
  clientId?: string;
}): Promise<{
  accessToken: string;
  email: string;
  displayName: string;
}> {
  // Prevent duplicate concurrent popup requests
  if (activeAuthPromise) return activeAuthPromise;

  activeAuthPromise = (async () => {
    let clientId = params?.clientId?.trim();
    if (!clientId) {
      const cfg = await getGoogleWorkspaceClientConfig();
      if (!cfg.configured || !cfg.clientId) {
        const missing =
          cfg.missingConfig && cfg.missingConfig.length > 0
            ? cfg.missingConfig.join(', ')
            : 'GOOGLE_WORKSPACE_CLIENT_ID';
        throw new Error(
          `Falta configurar Google Workspace en MyStudent Integrations (${missing}). Configúralo en las variables de entorno o en el Panel de Administración.`
        );
      }
      clientId = cfg.clientId;
    }

    await loadGoogleIdentityServices();

    const win = window as unknown as {
      google?: {
        accounts?: {
          oauth2?: {
            initTokenClient: (config: {
              client_id: string;
              scope: string;
              callback: (tokenResponse: {
                access_token?: string;
                expires_in?: number | string;
                error?: string;
                error_description?: string;
                error_uri?: string;
              }) => void;
              error_callback?: (err: { type: string; message?: string }) => void;
            }) => {
              requestAccessToken: (options?: { prompt?: string }) => void;
            };
          };
        };
      };
    };

    const oauth2 = win.google?.accounts?.oauth2;
    if (!oauth2?.initTokenClient) {
      throw new Error('Google Identity Services no está disponible en este navegador.');
    }

    const tokenResponse = await new Promise<{
      access_token: string;
      expires_in: number;
    }>((resolve, reject) => {
      let resolved = false;

      const tokenClient = oauth2.initTokenClient({
        client_id: clientId!,
        scope: GOOGLE_WORKSPACE_SCOPES.join(' '),
        callback: (resp) => {
          if (resolved) return;
          if (resp.error) {
            resolved = true;
            if (resp.error === 'access_denied') {
              reject(new Error('Autorización cancelada por el usuario.'));
            } else {
              reject(
                new Error(
                  resp.error_description || resp.error || 'Error en la autorización de Google Workspace.'
                )
              );
            }
            return;
          }
          if (!resp.access_token) {
            resolved = true;
            reject(new Error('Google no devolvió ningún token de acceso.'));
            return;
          }
          resolved = true;
          const exp = Number(resp.expires_in) || 3599;
          resolve({ access_token: resp.access_token, expires_in: exp });
        },
        error_callback: (err) => {
          if (resolved) return;
          resolved = true;
          if (err.type === 'popup_closed') {
            reject(new Error('La ventana de Google se cerró antes de completar la autorización.'));
          } else if (err.type === 'popup_blocked') {
            reject(
              new Error(
                'Tu navegador bloqueó el popup de Google. Permite ventanas emergentes para MyStudent e inténtalo de nuevo.'
              )
            );
          } else {
            reject(new Error(err.message || 'Error al abrir la ventana de Google Identity Services.'));
          }
        },
      });

      tokenClient.requestAccessToken({ prompt: 'consent' });
    });

    const accessToken = tokenResponse.access_token;
    cachedAccessToken = accessToken;
    cachedTokenExpiresAt = Date.now() + Math.max(60, tokenResponse.expires_in - 60) * 1000;

    // Sync session with backend to register connections and retrieve user email
    const syncRes = await apiFetch<{ ok: boolean; email?: string }>('/api/connect/google/sync-session', {
      method: 'POST',
      headers: {
        'x-google-access-token': accessToken,
      },
      body: JSON.stringify({}),
    });

    cachedGoogleEmail = syncRes.email || null;
    cachedGoogleDisplayName = syncRes.email ? syncRes.email.split('@')[0] : 'Cuenta Google';
    notifySessionListeners();

    return {
      accessToken,
      email: cachedGoogleEmail || '',
      displayName: cachedGoogleDisplayName,
    };
  })().finally(() => {
    activeAuthPromise = null;
  });

  return activeAuthPromise;
}

export async function ensureGoogleWorkspaceToken(params?: {
  clientId?: string;
}): Promise<string> {
  const existing = getGoogleWorkspaceToken();
  if (existing) return existing;
  const { accessToken } = await signInWithGoogleWorkspace(params);
  return accessToken;
}

// Lazy-load Google Picker API script
let pickerScriptPromise: Promise<void> | null = null;

function loadGooglePickerApi(): Promise<void> {
  if (pickerScriptPromise) return pickerScriptPromise;
  pickerScriptPromise = new Promise((resolve, reject) => {
    const win = window as unknown as {
      gapi?: { load: (mod: string, cb: () => void) => void };
      google?: { picker?: unknown };
    };
    if (win.google?.picker) {
      resolve();
      return;
    }

    const loadPickerModule = () => {
      if (!win.gapi?.load) {
        reject(new Error('No se pudo inicializar Google API.'));
        return;
      }
      win.gapi.load('picker', () => resolve());
    };

    if (win.gapi?.load) {
      loadPickerModule();
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>('script[src="https://apis.google.com/js/api.js"]');
    if (existingScript) {
      existingScript.addEventListener('load', loadPickerModule);
      existingScript.addEventListener('error', () => {
        pickerScriptPromise = null;
        reject(new Error('No se pudo cargar Google Drive Picker.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = loadPickerModule;
    script.onerror = () => {
      pickerScriptPromise = null;
      reject(new Error('No se pudo cargar Google Drive Picker.'));
    };
    document.head.appendChild(script);
  });
  return pickerScriptPromise;
}

export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
}

export async function openGoogleDrivePicker(params: {
  accessToken: string;
  apiKey?: string;
  appId?: string;
}): Promise<PickedDriveFile[]> {
  await loadGooglePickerApi();

  let apiKey = params.apiKey?.trim();
  let appId = params.appId?.trim();

  if (!apiKey || !appId) {
    const cfg = await getGoogleWorkspaceClientConfig();
    apiKey = apiKey || cfg.apiKey;
    appId = appId || cfg.appId;
  }

  if (!apiKey) {
    throw new Error(
      'Falta configurar GOOGLE_WORKSPACE_API_KEY para utilizar Google Picker en MyStudent Integrations.'
    );
  }

  const win = window as unknown as {
    google?: {
      picker?: {
        ViewId: { DOCS: string };
        Action: { PICKED: string; CANCEL: string };
        Feature: { MULTISELECT_ENABLED: string };
        DocsView: new (viewId?: string) => {
          setIncludeFolders: (v: boolean) => unknown;
          setSelectFolderEnabled: (v: boolean) => unknown;
        };
        PickerBuilder: new () => {
          setOrigin: (origin: string) => unknown;
          setOAuthToken: (token: string) => unknown;
          setDeveloperKey: (key: string) => unknown;
          setAppId: (appId: string) => unknown;
          addView: (view: unknown) => unknown;
          enableFeature: (feature: string) => unknown;
          setCallback: (
            cb: (data: {
              action: string;
              docs?: Array<{ id: string; name: string; mimeType: string }>;
            }) => void
          ) => unknown;
          build: () => { setVisible: (v: boolean) => void };
        };
      };
    };
  };

  const pickerApi = win.google?.picker;
  if (!pickerApi) {
    throw new Error('Google Picker no está disponible en el navegador.');
  }

  return new Promise((resolve) => {
    const view = new pickerApi.DocsView(pickerApi.ViewId.DOCS);
    view.setIncludeFolders(true);
    view.setSelectFolderEnabled(false);

    const builder = new pickerApi.PickerBuilder();
    builder.setOrigin(window.location.origin);
    builder.setOAuthToken(params.accessToken);
    builder.setDeveloperKey(apiKey!);
    if (appId && /^\d+$/.test(appId)) {
      builder.setAppId(appId);
    }
    builder.addView(view);
    builder.enableFeature(pickerApi.Feature.MULTISELECT_ENABLED);
    builder.setCallback((data) => {
      if (data.action === pickerApi.Action.PICKED && Array.isArray(data.docs)) {
        resolve(
          data.docs.map((d) => ({
            id: String(d.id),
            name: String(d.name || 'Archivo de Drive'),
            mimeType: String(d.mimeType || ''),
          }))
        );
      } else if (data.action === pickerApi.Action.CANCEL) {
        resolve([]);
      }
    });
    const picker = builder.build();
    picker.setVisible(true);
  });
}

export async function connectExternalOAuthPopup(
  provider: 'spotify' | 'canva'
): Promise<{ success: boolean; error?: string }> {
  const { url } = await apiFetch<{ url: string; provider: string }>(
    `/api/connect/oauth/${provider}/url`
  );

  const width = 560;
  const height = 700;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));

  const popup = window.open(
    url,
    `mystudent_connect_${provider}`,
    `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
  );

  if (!popup) {
    throw new Error(
      'Tu navegador bloqueó la ventana emergente de autorización. Permite popups para MyStudent e inténtalo de nuevo.'
    );
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: { success: boolean; error?: string }) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
      try {
        if (!popup.closed) popup.close();
      } catch {
        // ignore COOP cross-origin close error
      }
      resolve(res);
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as {
        type?: string;
        provider?: string;
        success?: boolean;
        error?: string;
      } | null;
      if (!data || data.provider !== provider) return;
      if (event.source && event.source !== popup) return;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        finish({ success: true });
        return;
      }
      if (data.type === 'OAUTH_AUTH_ERROR') {
        finish({ success: false, error: data.error || 'Error de autorización.' });
        return;
      }
      if (data.type === 'mystudent:oauth-complete') {
        finish({
          success: Boolean(data.success),
          error: data.error || undefined,
        });
      }
    };

    window.addEventListener('message', onMessage);

    const pollTimer = window.setInterval(() => {
      try {
        if (popup.closed) {
          void apiFetch<ConnectStatusResponse>('/api/connect/status')
            .then((statusRes) => {
              const conn = statusRes.connections.find((c) => c.provider === provider);
              if (conn?.status === 'CONNECTED') {
                finish({ success: true });
              } else {
                finish({
                  success: false,
                  error: conn?.lastError || 'Autorización cerrada antes de completarse.',
                });
              }
            })
            .catch(() => {
              finish({ success: false, error: 'Ventana de autorización cerrada.' });
            });
        }
      } catch {
        // ignore closed check errors
      }
    }, 650);

    const timeoutTimer = window.setTimeout(() => {
      finish({ success: false, error: 'Tiempo de espera agotado conectando la cuenta.' });
    }, 5 * 60 * 1000);
  });
}
