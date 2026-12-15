import crypto from 'node:crypto';

const globalKeyStore = globalThis as typeof globalThis & {
  __mystudentConnectEphemeralKey?: Buffer;
};

export type TokenEncryptionKeySource =
  | 'CONNECT_TOKEN_ENCRYPTION_KEY'
  | 'TOKEN_ENCRYPTION_KEY'
  | 'FILE_SIGNING_SECRET'
  | 'SUPABASE_SERVICE_ROLE_KEY'
  | 'EPHEMERAL_IN_MEMORY';

export interface TokenEncryptionDiagnostics {
  keySource: TokenEncryptionKeySource;
  persistentKeyConfigured: boolean;
  hasDedicatedConnectKey: boolean;
}

function deriveKeyFromSecret(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

function getOrderedCandidateSecrets(): Array<{ source: TokenEncryptionKeySource; key: Buffer }> {
  const candidates: Array<{ source: TokenEncryptionKeySource; secret: string }> = [
    {
      source: 'CONNECT_TOKEN_ENCRYPTION_KEY',
      secret: (process.env['CONNECT_TOKEN_ENCRYPTION_KEY'] || '').trim(),
    },
    {
      source: 'TOKEN_ENCRYPTION_KEY',
      secret: (process.env['TOKEN_ENCRYPTION_KEY'] || '').trim(),
    },
    {
      source: 'FILE_SIGNING_SECRET',
      secret: (process.env['FILE_SIGNING_SECRET'] || '').trim(),
    },
    {
      source: 'SUPABASE_SERVICE_ROLE_KEY',
      secret: (process.env['SUPABASE_SERVICE_ROLE_KEY'] || '').trim(),
    },
  ];

  const resolved: Array<{ source: TokenEncryptionKeySource; key: Buffer }> = [];
  for (const item of candidates) {
    if (item.secret) {
      resolved.push({
        source: item.source,
        key: deriveKeyFromSecret(item.secret),
      });
    }
  }
  return resolved;
}

function getEphemeralKey(): Buffer {
  if (!globalKeyStore.__mystudentConnectEphemeralKey) {
    globalKeyStore.__mystudentConnectEphemeralKey = crypto.randomBytes(32);
  }
  return globalKeyStore.__mystudentConnectEphemeralKey;
}

function getPrimaryKey(): Buffer {
  const candidates = getOrderedCandidateSecrets();
  if (candidates.length > 0) {
    return candidates[0].key;
  }
  return getEphemeralKey();
}

export function getTokenEncryptionDiagnostics(): TokenEncryptionDiagnostics {
  const candidates = getOrderedCandidateSecrets();
  const keySource: TokenEncryptionKeySource =
    candidates.length > 0 ? candidates[0].source : 'EPHEMERAL_IN_MEMORY';
  return {
    keySource,
    persistentKeyConfigured: candidates.length > 0,
    hasDedicatedConnectKey: Boolean((process.env['CONNECT_TOKEN_ENCRYPTION_KEY'] || '').trim()),
  };
}

export function encryptConnectSecret(plaintext: string): string {
  const value = String(plaintext || '');
  if (!value) return '';
  const key = getPrimaryKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptConnectSecret(payload: string): string {
  const raw = String(payload || '').trim();
  if (!raw) return '';
  const parts = raw.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Formato de credencial cifrada no válido.');
  }
  const iv = Buffer.from(parts[1], 'base64url');
  const authTag = Buffer.from(parts[2], 'base64url');
  const encrypted = Buffer.from(parts[3], 'base64url');

  const keysToTry: Buffer[] = [
    ...getOrderedCandidateSecrets().map((c) => c.key),
    ...(globalKeyStore.__mystudentConnectEphemeralKey
      ? [globalKeyStore.__mystudentConnectEphemeralKey]
      : []),
  ];

  let lastErr: unknown = null;
  for (const key of keysToTry) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(authTag);
      const plain = Buffer.concat([decipher.update(encrypted), decipher.final()]);
      return plain.toString('utf8');
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('No se pudo descifrar la credencial almacenada.');
}
