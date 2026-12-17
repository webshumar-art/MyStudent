import crypto from 'node:crypto';
import type { Request } from 'express';

export type OAuth3PProvider = 'spotify' | 'canva';

export const OAUTH_NONCE_COOKIE = 'oauth_state_nonce';
const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;

export interface PendingOAuthStateEntry {
  provider: OAuth3PProvider;
  userId: string;
  nonceHash: string;
  codeVerifier: string;
  redirectUri: string;
  expiresAt: number;
}

const globalOAuthStore = globalThis as typeof globalThis & {
  __mystudentConnectPendingStates?: Map<string, PendingOAuthStateEntry>;
};

const pendingStates = (globalOAuthStore.__mystudentConnectPendingStates ??= new Map());

export function getAppUrl(req?: Request): string {
  if (req) {
    const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https').toString().split(',')[0].trim();
    const host = (req.headers['x-forwarded-host'] || req.headers['host'] || '').toString().split(',')[0].trim();
    if (host) {
      let cleanHost = host;
      if (cleanHost.includes('google.com/url')) {
        try {
          const u = new URL(`https://${cleanHost}`);
          const q = u.searchParams.get('q');
          if (q) cleanHost = new URL(q).host;
        } catch {
          // ignore
        }
      }
      return `${proto}://${cleanHost}`;
    }
  }
  const raw = (process.env['APP_URL'] || 'http://localhost:3000').trim();
  if (raw.includes('google.com/url')) {
    try {
      const u = new URL(raw);
      const q = u.searchParams.get('q');
      if (q) return q.replace(/\/+$/, '');
    } catch {
      // ignore
    }
  }
  return raw.replace(/\/+$/, '');
}

export function getExpectedAppOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isTrustedMutationOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return new URL(originHeader).origin === getExpectedAppOrigin();
  } catch {
    return false;
  }
}

export function getProviderRedirectUri(provider: OAuth3PProvider, req?: Request): string {
  if (provider === 'spotify') {
    const custom = (process.env['SPOTIFY_REDIRECT_URI'] || '').trim();
    if (custom && !custom.includes('google.com/url')) return custom.replace(/\/+$/, '');
    return `${getAppUrl(req)}/auth/callback/spotify`;
  }
  const custom = (process.env['CANVA_REDIRECT_URI'] || '').trim();
  if (custom && !custom.includes('google.com/url')) return custom.replace(/\/+$/, '');
  return `${getAppUrl(req)}/auth/callback/canva`;
}

export function getCallbackUriDiagnostics() {
  const appUrl = getAppUrl();
  return {
    appUrl,
    spotify: getProviderRedirectUri('spotify'),
    canva: getProviderRedirectUri('canva'),
    spotifyCustomOverride: Boolean((process.env['SPOTIFY_REDIRECT_URI'] || '').trim()),
    canvaCustomOverride: Boolean((process.env['CANVA_REDIRECT_URI'] || '').trim()),
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createPkceChallenge(verifier: string): string {
  return crypto.createHash('sha256').update(verifier, 'utf8').digest('base64url');
}

export function createOAuthStateEntry(params: {
  provider: OAuth3PProvider;
  userId: string;
  redirectUri: string;
}): { state: string; nonce: string; codeVerifier: string; codeChallenge: string } {
  const now = Date.now();
  for (const [k, v] of pendingStates.entries()) {
    if (v.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = crypto.randomBytes(48).toString('base64url');
  const codeChallenge = createPkceChallenge(codeVerifier);

  pendingStates.set(state, {
    provider: params.provider,
    userId: params.userId,
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    redirectUri: params.redirectUri,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeVerifier, codeChallenge };
}

export function consumeOAuthStateEntry(
  provider: OAuth3PProvider,
  incomingState: string | undefined,
  cookieNonce: string | undefined
): PendingOAuthStateEntry | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single-use strictly
  if (entry.provider !== provider) return null;
  if (entry.expiresAt <= Date.now()) return null;

  const expected = Buffer.from(entry.nonceHash, 'utf8');
  const actual = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return null;
  }
  return entry;
}

export function renderConnectCallbackHtml(params: {
  provider: OAuth3PProvider;
  success: boolean;
  errorMessage?: string;
}): string {
  const payload = params.success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider: params.provider }
    : {
        type: 'OAUTH_AUTH_ERROR',
        provider: params.provider,
        error: params.errorMessage || 'Authentication failed',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const titleText = params.success
    ? 'Conexión completada en MyStudent'
    : 'No se pudo completar la conexión';
  const bodyText = params.success
    ? 'Cuenta conectada correctamente. Esta ventana se cerrará automáticamente.'
    : params.errorMessage || 'Error durante la autorización. Puedes cerrar esta ventana e intentarlo de nuevo.';

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${titleText}</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #f4f8ff; color: #0f172a; display: flex; min-height: 100vh; align-items: center; justify-content: center; margin: 0; padding: 24px; }
      .card { max-width: 420px; background: rgba(255,255,255,0.92); border: 1px solid rgba(148,163,184,0.25); border-radius: 20px; padding: 24px; text-align: center; box-shadow: 0 18px 40px -20px rgba(37,99,235,0.28); }
      h1 { font-size: 16px; margin: 0 0 8px; }
      p { font-size: 13px; color: #475569; margin: 0; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${titleText}</h1>
      <p>${bodyText.replace(/</g, '&lt;')}</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(msg, window.location.origin);
            window.close();
          } else {
            window.location.href = '/';
          }
        } catch (e) {
          try { window.close(); } catch (_) {}
        }
      })();
    </script>
  </body>
</html>`;
}
