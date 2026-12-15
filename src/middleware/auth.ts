import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import {
  db,
  getDbConnectionErrorMessage,
  isDatabaseConfigured,
  isDatabaseOfflineError,
  markDatabaseOffline,
} from '../db/index.ts';
import { DEFAULT_PRIVACY_SETTINGS, profiles } from '../db/schema.ts';
import { verifySupabaseToken } from '../services/supabase-admin.ts';

export type UserRole =
  | 'STUDENT'
  | 'PARENT'
  | 'LEGAL_GUARDIAN'
  | 'MODERATOR'
  | 'ADMIN'
  | 'SUPERADMIN';

export type ProfileRecord = typeof profiles.$inferSelect;

export interface AuthRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    emailVerified: boolean;
    name?: string;
    picture?: string;
  };
  profile?: ProfileRecord;
}

export function isSuperAdmin(role?: string | null): boolean {
  return role === 'SUPERADMIN';
}

export function isAdminRole(role?: string | null): boolean {
  return role === 'SUPERADMIN' || role === 'ADMIN';
}

export function isStaffRole(role?: string | null): boolean {
  return role === 'SUPERADMIN' || role === 'ADMIN' || role === 'MODERATOR';
}

export function isFamilyAccountRole(role?: string | null): boolean {
  return role === 'PARENT' || role === 'LEGAL_GUARDIAN';
}

const mockProfilesByUid = new Map<string, ProfileRecord>();
const mockProfilesById = new Map<string, ProfileRecord>();

export function updateMockProfileById(
  id: string,
  patch: Partial<ProfileRecord>
): ProfileRecord | null {
  const existing = mockProfilesById.get(id);
  if (!existing) return null;
  const updated: ProfileRecord = {
    ...existing,
    ...patch,
    updatedAt: new Date(),
  };
  mockProfilesById.set(id, updated);
  mockProfilesByUid.set(updated.uid, updated);
  return updated;
}

export function deleteMockProfileById(id: string): void {
  const existing = mockProfilesById.get(id);
  if (existing) {
    mockProfilesByUid.delete(existing.uid);
    mockProfilesById.delete(id);
  }
}

export async function getOrCreateProfile(
  uid: string,
  email: string,
  metadata?: Record<string, unknown>,
  emailVerified = false
): Promise<ProfileRecord> {
  const safeEmail = email || `${uid}@no-email.local`;
  const rawName = String(metadata?.full_name || metadata?.name || '').trim();
  const metaFirst = String(metadata?.first_name || '').trim();
  const metaLast = String(metadata?.last_name || '').trim();
  const parts = rawName.split(/\s+/).filter(Boolean);

  const firstName = metaFirst || parts[0] || '';
  const lastName = metaLast || parts.slice(1).join(' ');
  const displayName = `${firstName} ${lastName}`.trim() || rawName;
  const picture =
    typeof metadata?.avatar_url === 'string'
      ? metadata.avatar_url
      : typeof metadata?.picture === 'string'
      ? metadata.picture
      : undefined;

  const metaUsername =
    typeof metadata?.username === 'string' ? metadata.username.trim().toLowerCase() : '';
  const rawAccountType = String(metadata?.account_type || metadata?.role || '')
    .trim()
    .toUpperCase();
  const initialRole: 'STUDENT' | 'PARENT' | 'LEGAL_GUARDIAN' =
    rawAccountType === 'PARENT' || rawAccountType === 'LEGAL_GUARDIAN'
      ? rawAccountType
      : 'STUDENT';
  const metaEducationLevel =
    typeof metadata?.education_level === 'string' ? metadata.education_level.trim() : '';
  const metaCourse = typeof metadata?.course === 'string' ? metadata.course.trim() : '';

  const getOrCreateMockProfile = (): ProfileRecord => {
    const existingMock = mockProfilesByUid.get(uid);
    if (existingMock) {
      const updatedMock: ProfileRecord = {
        ...existingMock,
        email: safeEmail,
        emailVerified,
        lastActiveAt: new Date(),
      };
      mockProfilesByUid.set(uid, updatedMock);
      mockProfilesById.set(updatedMock.id, updatedMock);
      return updatedMock;
    }

    const now = new Date();
    const validMetaUsername = /^[a-z0-9_]{3,24}$/.test(metaUsername) ? metaUsername : null;
    const createdMock: ProfileRecord = {
      id: uid,
      uid,
      email: safeEmail,
      username: validMetaUsername,
      firstName,
      lastName,
      displayName,
      bio: '',
      avatarUrl: picture || null,
      educationLevel: initialRole === 'STUDENT' ? metaEducationLevel || 'ESO' : 'Familia',
      course: initialRole === 'STUDENT' ? metaCourse || '' : '',
      role: initialRole,
      status: 'ACTIVE',
      statusReason: '',
      suspendedUntil: null,
      blockedAt: null,
      emailVerified,
      xp: 0,
      level: 1,
      rankTitle: 'Aprendiz',
      streakDays: 0,
      bestStreakDays: 0,
      lastActivityDate: null,
      studyCoins: 0,
      equippedFrameId: null,
      equippedBadgeId: null,
      equippedThemeId: null,
      equippedDecorationId: null,
      equippedAccessoryId: null,
      equippedAvatarId: null,
      equippedTitle: null,
      featuredAchievementIds: [],
      preferredLocale: 'es',
      onboardingCompleted: false,
      onboardingStep: 1,
      referredById: null,
      scheduleShowWeekends: false,
      scheduleAlternatingEnabled: false,
      scheduleWeekAStart: null,
      birthDate: null,
      ageTier: 'UNDECLARED',
      schoolName: '',
      privacySettings: DEFAULT_PRIVACY_SETTINGS,
      under14AccessLocked: false,
      accountDeletionRequestedAt: null,
      accountDeletionScheduledFor: null,
      lastSeenAt: now,
      lastRoute: 'dashboard',
      lastSubTab: '',
      currentActivity: '',
      lastActiveAt: now,
      createdAt: now,
      updatedAt: now,
    };
    mockProfilesByUid.set(uid, createdMock);
    mockProfilesById.set(createdMock.id, createdMock);
    return createdMock;
  };

  if (!isDatabaseConfigured()) {
    return getOrCreateMockProfile();
  }

  try {
    const existing = await db.select().from(profiles).where(eq(profiles.uid, uid)).limit(1);
    if (existing.length > 0) {
      const current = existing[0];
      const now = new Date();
      const shouldSyncVerified = current.emailVerified !== emailVerified;
      const shouldSyncActivity =
        now.getTime() - new Date(current.lastActiveAt).getTime() > 5 * 60 * 1000;

      if (shouldSyncActivity || shouldSyncVerified || current.email !== safeEmail) {
        const [updated] = await db
          .update(profiles)
          .set({
            lastActiveAt: shouldSyncActivity ? now : current.lastActiveAt,
            email: safeEmail,
            emailVerified,
          })
          .where(eq(profiles.id, current.id))
          .returning();
        return updated;
      }
      return current;
    }

    let validMetaUsername: string | null = null;
    if (/^[a-z0-9_]{3,24}$/.test(metaUsername)) {
      const collision = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.username, metaUsername))
        .limit(1);
      if (collision.length === 0) {
        validMetaUsername = metaUsername;
      }
    }

    const [created] = await db
      .insert(profiles)
      .values({
        uid,
        email: safeEmail,
        emailVerified,
        username: validMetaUsername,
        firstName,
        lastName,
        displayName,
        avatarUrl: picture || null,
        educationLevel: initialRole === 'STUDENT' ? metaEducationLevel || 'ESO' : 'Familia',
        course: initialRole === 'STUDENT' ? metaCourse || '' : '',
        onboardingCompleted: false,
        onboardingStep: 1,
        role: initialRole,
        status: 'ACTIVE',
      })
      .onConflictDoUpdate({
        target: profiles.uid,
        set: { email: safeEmail, emailVerified, lastActiveAt: new Date() },
      })
      .returning();

    return created;
  } catch (error) {
    if (isDatabaseOfflineError(error)) {
      markDatabaseOffline(error);
      return getOrCreateMockProfile();
    }
    console.error('Database error in getOrCreateProfile:', error);
    const msg = getDbConnectionErrorMessage(error);
    const err = new Error(msg, { cause: error }) as Error & { isDbError?: boolean };
    err.isDbError = true;
    throw err;
  }
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No autorizado: falta el token de sesión.' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const sbUser = await verifySupabaseToken(token);
    if (!sbUser) {
      return res.status(401).json({ error: 'Sesión inválida o caducada. Inicia sesión de nuevo.' });
    }

    const metadata = (sbUser.user_metadata || {}) as Record<string, unknown>;
    const emailVerified = Boolean(sbUser.email_confirmed_at);
    req.authUser = {
      uid: sbUser.id,
      email: sbUser.email || '',
      emailVerified,
      name: String(metadata.full_name || metadata.name || ''),
      picture: typeof metadata.avatar_url === 'string' ? metadata.avatar_url : undefined,
    };

    let profile = await getOrCreateProfile(
      sbUser.id,
      sbUser.email || '',
      metadata,
      emailVerified
    );

    if (profile.status === 'BLOCKED') {
      return res.status(403).json({
        error: profile.statusReason
          ? `Tu cuenta ha sido bloqueada permanentemente: ${profile.statusReason}`
          : 'Tu cuenta ha sido bloqueada permanentemente por el equipo de administración.',
        code: 'ACCOUNT_BLOCKED',
      });
    }

    if (profile.status === 'SUSPENDED') {
      if (profile.suspendedUntil && new Date(profile.suspendedUntil).getTime() <= Date.now()) {
        const [reactivated] = await db
          .update(profiles)
          .set({
            status: 'ACTIVE',
            statusReason: '',
            suspendedUntil: null,
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, profile.id))
          .returning();
        if (reactivated) {
          profile = reactivated;
        }
      } else {
        return res.status(403).json({
          error: profile.statusReason
            ? `Tu cuenta ha sido suspendida: ${profile.statusReason}`
            : 'Tu cuenta ha sido suspendida por incumplir las normas de la comunidad.',
          code: 'ACCOUNT_SUSPENDED',
          suspendedUntil: profile.suspendedUntil || null,
        });
      }
    }

    req.profile = profile;
    next();
  } catch (error) {
    const isDb = Boolean((error as { isDbError?: boolean })?.isDbError);
    console.error('Supabase auth verification error:', error);
    if (isDb) {
      return res.status(503).json({
        error:
          error instanceof Error
            ? error.message
            : 'No se pudo conectar con la base de datos PostgreSQL de Supabase.',
        code: 'DATABASE_UNAVAILABLE',
      });
    }
    return res.status(401).json({ error: 'Sesión inválida o caducada. Inicia sesión de nuevo.' });
  }
};

export const requireOnboarded = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.profile) {
    return res.status(401).json({ error: 'No autorizado.' });
  }
  if (!req.profile.onboardingCompleted) {
    return res.status(403).json({
      error: 'Debes completar tu perfil académico antes de usar esta función.',
      code: 'ONBOARDING_REQUIRED',
    });
  }
  next();
};

export const requireRole = (allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.profile) {
      return res.status(401).json({ error: 'No autorizado.' });
    }
    const role = req.profile.role as UserRole;
    // SUPERADMIN inherits ADMIN capabilities whenever ADMIN is allowed
    const effectiveMatch =
      allowedRoles.includes(role) || (role === 'SUPERADMIN' && allowedRoles.includes('ADMIN'));
    if (!effectiveMatch) {
      return res.status(403).json({
        error: 'No tienes permisos suficientes para acceder a este recurso.',
        code: 'FORBIDDEN',
      });
    }
    next();
  };
};
