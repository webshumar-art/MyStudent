import crypto from 'crypto';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _dbOffline: boolean | undefined;
}

function isValidPostgresUri(val?: string): val is string {
  if (!val) return false;
  const cleaned = val.trim().replace(/^["']|["']$/g, '');
  return cleaned.startsWith('postgresql://') || cleaned.startsWith('postgres://');
}

export function getSupabaseConnectionString(): string | undefined {
  const candidates = [process.env.SUPABASE_DB_URL, process.env.DATABASE_URL];
  for (const c of candidates) {
    if (isValidPostgresUri(c)) {
      return c.trim().replace(/^["']|["']$/g, '');
    }
  }
  return undefined;
}

export function hasInvalidSupabaseDbVar(): boolean {
  const rawSb = process.env.SUPABASE_DB_URL?.trim();
  const rawDb = process.env.DATABASE_URL?.trim();
  const hasAny = Boolean(rawSb || rawDb);
  return hasAny && !getSupabaseConnectionString();
}

export function getDatabaseProvider(): 'supabase' | 'cloudsql' {
  return getSupabaseConnectionString() || hasInvalidSupabaseDbVar() ? 'supabase' : 'cloudsql';
}

interface ParsedPgConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  hadUnencodedAtInPassword: boolean;
}

function safeDecode(val: string): string {
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

export function parsePostgresUrlSafely(rawUrl: string): ParsedPgConfig | null {
  const trimmed = rawUrl.trim().replace(/^["']|["']$/g, '');
  const protoIdx = trimmed.indexOf('://');
  if (protoIdx === -1) return null;

  const rest = trimmed.slice(protoIdx + 3);
  const lastAt = rest.lastIndexOf('@');
  if (lastAt === -1) return null;

  const creds = rest.slice(0, lastAt);
  const hostAndPath = rest.slice(lastAt + 1);
  const hadUnencodedAtInPassword = creds.includes('@');

  const firstColon = creds.indexOf(':');
  const user = firstColon === -1 ? safeDecode(creds) : safeDecode(creds.slice(0, firstColon));
  const password = firstColon === -1 ? '' : safeDecode(creds.slice(firstColon + 1));

  const slashIdx = hostAndPath.indexOf('/');
  const hostPort = slashIdx === -1 ? hostAndPath : hostAndPath.slice(0, slashIdx);
  const pathAndQuery = slashIdx === -1 ? 'postgres' : hostAndPath.slice(slashIdx + 1);
  const queryIdx = pathAndQuery.indexOf('?');
  const database =
    (queryIdx === -1 ? pathAndQuery : pathAndQuery.slice(0, queryIdx)) || 'postgres';

  const portColon = hostPort.lastIndexOf(':');
  let host = hostPort;
  let port = 5432;
  if (portColon !== -1 && !hostPort.endsWith(']')) {
    const portNum = Number(hostPort.slice(portColon + 1));
    if (!Number.isNaN(portNum) && portNum > 0) {
      host = hostPort.slice(0, portColon);
      port = portNum;
    }
  }
  host = host.replace(/^\[|\]$/g, '');

  return {
    host,
    port,
    user,
    password,
    database,
    hadUnencodedAtInPassword,
  };
}

export function isDirectIpv6SupabaseHost(host?: string | null): boolean {
  if (!host) return false;
  return /^db\.[a-z0-9-]+\.supabase\.co$/i.test(host.trim());
}

export function extractSupabaseProjectRef(): string | null {
  const sbUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const match = sbUrl.match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
  return match?.[1] ?? null;
}

function isPlaceholderPassword(password: string): boolean {
  const normalized = password.trim().toLowerCase();
  if (!normalized) return true;
  return (
    normalized === '[your-password]' ||
    normalized === 'your-password' ||
    normalized === 'your_password' ||
    normalized === '[your_password]' ||
    normalized === '<password>' ||
    normalized === 'password'
  );
}

function isBracketWrappedPassword(password: string): boolean {
  const trimmed = password.trim();
  return /^\[.+\]$/.test(trimmed) && !isPlaceholderPassword(trimmed);
}

export function getSafeDbDiagnostics() {
  const raw = getSupabaseConnectionString();
  if (!raw) {
    if (hasInvalidSupabaseDbVar()) {
      return {
        provider: 'supabase' as const,
        validUrlFormat: false,
        hint: 'SUPABASE_DB_URL debe ser una URI PostgreSQL válida (postgresql://...)',
      };
    }
    return { provider: 'cloudsql' as const, host: process.env.SQL_HOST || null };
  }
  const parsed = parsePostgresUrlSafely(raw);
  if (!parsed) {
    return {
      provider: 'supabase' as const,
      validUrlFormat: false,
      hint: 'No se pudo extraer host/usuario de SUPABASE_DB_URL.',
    };
  }
  const ipv6OnlyDirectHost = isDirectIpv6SupabaseHost(parsed.host);
  const isPoolerHost = /\.pooler\.supabase\.com$/i.test(parsed.host);
  const projectRef = extractSupabaseProjectRef();
  const effectiveUser =
    isPoolerHost && parsed.user === 'postgres' && projectRef
      ? `postgres.${projectRef}`
      : parsed.user;
  const poolerUserHasProjectRef = !isPoolerHost || /^postgres\.[a-z0-9-]+$/i.test(effectiveUser);
  const hasPlaceholderPassword = isPlaceholderPassword(parsed.password);
  const hasBracketWrappedPassword = isBracketWrappedPassword(parsed.password);

  let hint: string | undefined;
  if (ipv6OnlyDirectHost) {
    hint =
      'El host directo db.*.supabase.co solo usa IPv6. Cambia SUPABASE_DB_URL por la URI de Session pooler (...pooler.supabase.com:5432) en Supabase -> Connect.';
  } else if (hasPlaceholderPassword) {
    hint =
      'La contraseña en SUPABASE_DB_URL sigue teniendo el texto de ejemplo ([YOUR-PASSWORD]). Sustitúyelo por tu contraseña real de base de datos.';
  } else if (hasBracketWrappedPassword) {
    hint =
      'La contraseña en SUPABASE_DB_URL está envuelta entre corchetes [...]. Quita los corchetes [ y ] alrededor de la contraseña.';
  } else if (!poolerUserHasProjectRef) {
    hint =
      'En Session pooler de Supabase el usuario debe tener el formato postgres.<project-ref>.';
  }

  return {
    provider: 'supabase' as const,
    validUrlFormat: true,
    host: parsed.host,
    port: parsed.port,
    database: parsed.database,
    hadUnencodedAtInPassword: parsed.hadUnencodedAtInPassword,
    ipv6OnlyDirectHost,
    poolerUserHasProjectRef,
    hasPlaceholderPassword,
    hasBracketWrappedPassword,
    ...(hint ? { hint } : {}),
  };
}

export function extractPgErrorDetails(err: unknown): { code?: string; message: string } {
  let curr: unknown = err;
  let code: string | undefined;
  const messages: string[] = [];

  for (let i = 0; i < 4 && curr && typeof curr === 'object'; i++) {
    const obj = curr as { code?: unknown; message?: unknown; cause?: unknown };
    if (!code && typeof obj.code === 'string') {
      code = obj.code;
    }
    if (typeof obj.message === 'string' && obj.message) {
      messages.push(obj.message);
    }
    curr = obj.cause;
  }

  return {
    code,
    message: messages.join(' | ') || String(err),
  };
}

export function getDbConnectionErrorMessage(err?: unknown): string {
  if (hasInvalidSupabaseDbVar()) {
    return 'La variable SUPABASE_DB_URL no es válida. Pega la URI del Session Pooler de Supabase (postgresql://...).';
  }
  const diag = getSafeDbDiagnostics();
  if ('ipv6OnlyDirectHost' in diag && diag.ipv6OnlyDirectHost) {
    return 'El host directo db.*.supabase.co solo usa IPv6. En Supabase -> Connect selecciona «Session pooler» (...pooler.supabase.com:5432) y actualiza SUPABASE_DB_URL.';
  }
  if ('hasPlaceholderPassword' in diag && diag.hasPlaceholderPassword) {
    return 'En SUPABASE_DB_URL dejaste el marcador [YOUR-PASSWORD] sin reemplazar. Sustitúyelo por tu contraseña real de PostgreSQL en Supabase (o restablécela en Project Settings -> Database).';
  }
  if ('hasBracketWrappedPassword' in diag && diag.hasBracketWrappedPassword) {
    return 'En SUPABASE_DB_URL dejaste los corchetes [...] alrededor de tu contraseña. Elimina [ y ] dejando solo la contraseña real.';
  }

  const { code, message } = err ? extractPgErrorDetails(err) : { message: '' };
  if (code === '28P01' || /password authentication failed/i.test(message)) {
    return 'Contraseña de PostgreSQL incorrecta en SUPABASE_DB_URL (error 28P01). Verifica que no tenga corchetes [...] ni caracteres especiales sin codificar, o restablece la contraseña en Supabase -> Project Settings -> Database -> Reset database password.';
  }
  if (/tenant or user not found/i.test(message)) {
    return 'Usuario o región de Session Pooler incorrecto en SUPABASE_DB_URL. Copia de nuevo la cadena exacta de Supabase -> Connect -> Session pooler (usuario postgres.<project-ref>).';
  }

  return 'No se pudo conectar con la base de datos de Supabase para sincronizar tu perfil.';
}

export function isDatabaseOfflineError(err: unknown): boolean {
  const { code, message } = extractPgErrorDetails(err);
  if (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ETIMEDOUT' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENETUNREACH' ||
    code === '28P01' ||
    code === '3D000' ||
    code === '57P01' ||
    code === '57P03'
  ) {
    return true;
  }
  return /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|password authentication failed|tenant or user not found|Connection terminated/i.test(
    message
  );
}

export function isDatabaseConfigured(): boolean {
  if (global._dbOffline) return false;
  const sbUrl = getSupabaseConnectionString();
  if (sbUrl) {
    const diag = getSafeDbDiagnostics();
    if (
      ('ipv6OnlyDirectHost' in diag && diag.ipv6OnlyDirectHost) ||
      ('hasPlaceholderPassword' in diag && diag.hasPlaceholderPassword) ||
      ('hasBracketWrappedPassword' in diag && diag.hasBracketWrappedPassword)
    ) {
      return false;
    }
    return true;
  }
  if (hasInvalidSupabaseDbVar()) return false;
  return Boolean(process.env.SQL_HOST?.trim());
}

function createMockPool(): Pool {
  const mockClient = {
    query: async () => ({ rows: [], rowCount: 0 }),
    release: () => {},
  };
  return {
    query: async () => ({ rows: [], rowCount: 0 }),
    connect: async () => mockClient,
    end: async () => {},
    on: () => {},
  } as unknown as Pool;
}

function normalizeWritePayload(payload: unknown): Record<string, unknown>[] {
  const items = Array.isArray(payload) ? payload : payload ? [payload] : [{}];
  const now = new Date();
  return items.map((item) => ({
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    ...(item && typeof item === 'object' ? (item as Record<string, unknown>) : {}),
  }));
}

function createDrizzleMock() {
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d?: { data?: unknown }) => d?.data ?? {},
    update: async (d?: { data?: unknown }) => d?.data ?? {},
    delete: async () => ({}),
  };

  const makeChain = (mode: 'read' | 'write', writeRows: Record<string, unknown>[] = []): unknown => {
    const resolveValue = mode === 'write' ? writeRows : [];
    const fn = () => makeChain(mode, writeRows);
    return new Proxy(fn, {
      get: (_, prop) => {
        if (prop === 'then') {
          return (onFulfilled?: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
            Promise.resolve(resolveValue).then(onFulfilled, onRejected);
        }
        if (prop === 'catch') {
          return (onRejected?: (e: unknown) => unknown) =>
            Promise.resolve(resolveValue).catch(onRejected);
        }
        if (prop === 'finally') {
          return (onFinally?: () => void) => Promise.resolve(resolveValue).finally(onFinally);
        }
        if (prop === 'values' || prop === 'set') {
          return (payload: unknown) => makeChain('write', normalizeWritePayload(payload));
        }
        return () => makeChain(mode, writeRows);
      },
      apply: () => makeChain(mode, writeRows),
    });
  };

  return new Proxy(
    {},
    {
      get: (_, prop) => {
        if (prop === 'query') {
          return new Proxy({}, { get: () => noOp });
        }
        if (prop === 'execute') {
          return async () => ({ rows: [], rowCount: 0 });
        }
        if (prop === 'transaction') {
          return async (cb: (tx: unknown) => Promise<unknown>) => cb(createDrizzleMock());
        }
        if (prop === 'insert' || prop === 'update') {
          return () => makeChain('write', normalizeWritePayload({}));
        }
        return () => makeChain('read', []);
      },
    }
  ) as unknown as ReturnType<typeof drizzle<typeof schema>>;
}

export const createPool = () => {
  if (!global._postgresPool) {
    if (!isDatabaseConfigured()) {
      console.warn('[AI Studio] Database unavailable or unconfigured — using in-memory mock');
      global._postgresPool = createMockPool();
      return global._postgresPool;
    }

    const supabaseUrl = getSupabaseConnectionString();

    if (supabaseUrl) {
      const parsed = parsePostgresUrlSafely(supabaseUrl);
      const projectRef = extractSupabaseProjectRef();
      const poolMax = Math.max(2, Number(process.env.DB_POOL_MAX || 5));
      const poolConfig: PoolConfig = parsed
        ? {
            host: parsed.host,
            port: parsed.port,
            user:
              /\.pooler\.supabase\.com$/i.test(parsed.host) &&
              parsed.user === 'postgres' &&
              projectRef
                ? `postgres.${projectRef}`
                : parsed.user,
            password: parsed.password,
            database: parsed.database,
            ssl: { rejectUnauthorized: false },
            max: poolMax,
            idleTimeoutMillis: 15000,
            allowExitOnIdle: true,
            connectionTimeoutMillis: 15000,
          }
        : {
            connectionString: supabaseUrl,
            ssl: { rejectUnauthorized: false },
            max: poolMax,
            idleTimeoutMillis: 15000,
            allowExitOnIdle: true,
            connectionTimeoutMillis: 15000,
          };

      global._postgresPool = new Pool(poolConfig);
    } else if (process.env.SQL_HOST?.trim()) {
      global._postgresPool = new Pool({
        host: process.env.SQL_HOST,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: process.env.SQL_DB_NAME,
        max: Math.max(2, Number(process.env.DB_POOL_MAX || 5)),
        idleTimeoutMillis: 15000,
        allowExitOnIdle: true,
        connectionTimeoutMillis: 15000,
      });
    } else {
      console.warn('[AI Studio] Database not configured — using in-memory mock');
      global._postgresPool = createMockPool();
    }

    global._postgresPool.on?.('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export function getPgPool(): Pool {
  return createPool();
}

let db: ReturnType<typeof drizzle<typeof schema>>;
try {
  if (!isDatabaseConfigured()) {
    db = createDrizzleMock();
  } else {
    const pool = createPool();
    db = drizzle(pool, { schema });
  }
} catch {
  console.warn('[AI Studio] Database not connected — using mock');
  db = createDrizzleMock();
}

export function markDatabaseOffline(err?: unknown): void {
  if (global._dbOffline) return;
  global._dbOffline = true;
  const details = err ? extractPgErrorDetails(err).message : 'unreachable';
  console.warn(`[AI Studio] Database connection failed (${details}) — switching to in-memory mock`);
  global._postgresPool = createMockPool();
  db = createDrizzleMock();
}

export { db };
