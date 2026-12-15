import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../../db/index.ts';
import { familyAccessLogs, familyLinks, familyPermissions } from '../../db/schema.ts';

export const FAMILY_PERMISSION_KEYS = [
  'grades',
  'exams',
  'subjects',
  'topics',
  'progress',
  'tasks',
  'calendar',
] as const;

export type FamilyPermissionKey = (typeof FAMILY_PERMISSION_KEYS)[number];

export type FamilyRelationshipType =
  | 'MOTHER'
  | 'FATHER'
  | 'LEGAL_GUARDIAN'
  | 'TUTOR'
  | 'OTHER';

export type FamilyLinkStatus = 'pending' | 'accepted' | 'rejected' | 'revoked' | 'expired';

export type PublicationType = 'IMMEDIATE' | 'SCHEDULED' | 'MANUAL';
export type PublicationStatus = 'PRIVATE' | 'SCHEDULED' | 'PUBLISHED' | 'CANCELLED';

export const DEFAULT_FAMILY_PERMISSIONS: Record<FamilyPermissionKey, boolean> = {
  grades: true,
  exams: true,
  subjects: true,
  topics: true,
  progress: true,
  tasks: false,
  calendar: true,
};

export const FAMILY_PERMISSION_LABELS: Record<
  FamilyPermissionKey,
  { label: string; description: string }
> = {
  grades: {
    label: 'Notas y calificaciones',
    description: 'Ver únicamente las calificaciones que hayas publicado para tu familia.',
  },
  exams: {
    label: 'Evaluaciones y exámenes',
    description: 'Consultar exámenes próximos, temario previsto y estado de preparación.',
  },
  subjects: {
    label: 'Asignaturas',
    description: 'Ver el listado de asignaturas, docentes y descripción básica del curso.',
  },
  topics: {
    label: 'Temas estudiados y contenidos compartidos',
    description: 'Consultar el avance del temario por asignatura y apuntes compartidos.',
  },
  progress: {
    label: 'Progreso académico',
    description: 'Acceder a gráficas de evolución longitudinal y actividad académica.',
  },
  tasks: {
    label: 'Tareas y actividades',
    description: 'Ver entregas pendientes y actividades académicas completadas.',
  },
  calendar: {
    label: 'Calendario académico',
    description: 'Ver fechas de exámenes, eventos y próximas publicaciones programadas.',
  },
};

export class FamilyAccessError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 403, code = 'FAMILY_ACCESS_DENIED') {
    super(message);
    this.name = 'FamilyAccessError';
    this.status = status;
    this.code = code;
  }
}

function getSecretPepper(): string {
  return (
    process.env.FAMILY_INVITE_SECRET ||
    process.env.CONNECT_TOKEN_ENCRYPTION_KEY ||
    process.env.TOKEN_ENCRYPTION_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'mystudent-family-dev-pepper-change-in-prod'
  );
}

function deriveAesKey(): Buffer {
  return crypto.createHash('sha256').update(`family-code:${getSecretPepper()}`).digest();
}

export function hashFamilySecret(raw: string): string {
  return crypto
    .createHmac('sha256', getSecretPepper())
    .update(String(raw || '').trim())
    .digest('hex');
}

export function normalizeFamilyCode(raw: string): string {
  const alnum = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const stripped = alnum.startsWith('FAM') ? alnum.slice(3) : alnum;
  if (stripped.length === 8) {
    return `FAM-${stripped.slice(0, 4)}-${stripped.slice(4, 8)}`;
  }
  return String(raw || '').trim().toUpperCase();
}

export function generateFamilyInviteToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export function generateFamilyInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (len: number) => {
    const bytes = crypto.randomBytes(len);
    let out = '';
    for (let i = 0; i < len; i += 1) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  };
  return `FAM-${pick(4)}-${pick(4)}`;
}

export function maskFamilyCode(code: string): string {
  const normalized = normalizeFamilyCode(code);
  const parts = normalized.split('-');
  if (parts.length === 3) {
    return `${parts[0]}-••••-${parts[2]}`;
  }
  return `FAM-••••-${normalized.slice(-4)}`;
}

export function encryptFamilyInviteCode(plainCode: string): string {
  const key = deriveAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainCode, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptFamilyInviteCode(payload: string): string | null {
  if (!payload) return null;
  try {
    const [ivB64, tagB64, dataB64] = payload.split('.');
    if (!ivB64 || !tagB64 || !dataB64) return null;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      deriveAesKey(),
      Buffer.from(ivB64, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]);
    return dec.toString('utf8');
  } catch {
    return null;
  }
}

export function isFamilyRole(role?: string | null): boolean {
  return role === 'PARENT' || role === 'LEGAL_GUARDIAN';
}

export function isPureStudentRole(role?: string | null): boolean {
  return role === 'STUDENT';
}

export function sanitizeRelationshipType(raw: unknown): FamilyRelationshipType {
  const val = String(raw || '')
    .trim()
    .toUpperCase();
  if (val === 'MOTHER' || val === 'FATHER' || val === 'LEGAL_GUARDIAN' || val === 'TUTOR') {
    return val;
  }
  return 'OTHER';
}

export function sanitizePermissionsMap(
  input?: Partial<Record<string, boolean>> | null,
  fallback: Record<FamilyPermissionKey, boolean> = DEFAULT_FAMILY_PERMISSIONS
): Record<FamilyPermissionKey, boolean> {
  const out: Record<FamilyPermissionKey, boolean> = { ...fallback };
  if (!input || typeof input !== 'object') return out;
  for (const key of FAMILY_PERMISSION_KEYS) {
    if (typeof input[key] === 'boolean') {
      out[key] = Boolean(input[key]);
    }
  }
  return out;
}

/**
 * Pure server-side visibility check for a single grade publication record.
 * NEVER trusts client clocks; evaluates strictly against server `now`.
 */
export function isGradeVisibleToFamily(
  publication:
    | {
        status?: string | null;
        publishedAt?: Date | string | null;
        scheduledAt?: Date | string | null;
      }
    | null
    | undefined,
  now: Date = new Date()
): boolean {
  if (!publication) return false;
  if (publication.status !== 'PUBLISHED') return false;
  if (!publication.publishedAt) return false;
  const publishedMs = new Date(publication.publishedAt).getTime();
  if (Number.isNaN(publishedMs)) return false;
  return publishedMs <= now.getTime();
}

export async function getAcceptedFamilyLink(familyUserId: string, studentId: string) {
  if (!familyUserId || !studentId || familyUserId === studentId) {
    throw new FamilyAccessError('Acceso no autorizado al expediente del estudiante.', 403);
  }
  const [link] = await db
    .select()
    .from(familyLinks)
    .where(
      and(
        eq(familyLinks.familyUserId, familyUserId),
        eq(familyLinks.studentId, studentId),
        eq(familyLinks.status, 'accepted')
      )
    )
    .limit(1);

  if (!link) {
    throw new FamilyAccessError(
      'No tienes un vínculo familiar activo con este estudiante.',
      403,
      'FAMILY_LINK_REQUIRED'
    );
  }
  return link;
}

export async function getLinkPermissionsMap(
  familyLinkId: string
): Promise<Record<FamilyPermissionKey, boolean>> {
  const rows = await db
    .select()
    .from(familyPermissions)
    .where(eq(familyPermissions.familyLinkId, familyLinkId));

  const map: Record<FamilyPermissionKey, boolean> = {
    grades: false,
    exams: false,
    subjects: false,
    topics: false,
    progress: false,
    tasks: false,
    calendar: false,
  };
  for (const row of rows) {
    if ((FAMILY_PERMISSION_KEYS as readonly string[]).includes(row.permissionKey)) {
      map[row.permissionKey as FamilyPermissionKey] = Boolean(row.enabled);
    }
  }
  return map;
}

export async function assertFamilyPermission(
  familyUserId: string,
  studentId: string,
  permissionKey: FamilyPermissionKey
) {
  const link = await getAcceptedFamilyLink(familyUserId, studentId);
  const perms = await getLinkPermissionsMap(link.id);
  if (!perms[permissionKey]) {
    throw new FamilyAccessError(
      `El estudiante no ha habilitado el permiso "${FAMILY_PERMISSION_LABELS[permissionKey].label}" para tu cuenta.`,
      403,
      'FAMILY_PERMISSION_DENIED'
    );
  }
  return { link, permissions: perms };
}

export async function recordFamilyAccessLog(params: {
  familyLinkId: string;
  studentId: string;
  familyUserId: string;
  action: string;
  resourceType?: string;
  resourceId?: string | null;
  metadata?: Record<string, unknown>;
}) {
  if (!isDatabaseConfigured()) return;
  try {
    await db.insert(familyAccessLogs).values({
      familyLinkId: params.familyLinkId,
      studentId: params.studentId,
      familyUserId: params.familyUserId,
      action: params.action,
      resourceType: params.resourceType || 'PORTAL',
      resourceId: params.resourceId || null,
      metadataJson: params.metadata || {},
    });
  } catch (err) {
    console.warn('recordFamilyAccessLog warning:', err instanceof Error ? err.message : err);
  }
}
