import crypto from 'crypto';
import { Router } from 'express';
import { and, count, eq, ne } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  classMembers,
  classScheduleEntries,
  exams,
  grades,
  groupMembers,
  notes,
  notifications,
  notificationPreferences,
  platformSettings,
  profiles,
  referrals,
  reminders,
  studySessions,
  subjects,
  tasks,
} from '../db/schema.ts';
import {
  deleteMockProfileById,
  isFamilyAccountRole,
  requireAuth,
  updateMockProfileById,
  type AuthRequest,
  type ProfileRecord,
} from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rate-limit.ts';
import { calculateLevelInfo, ensureStructuralCatalogs } from '../services/gamification.ts';
import { acceptInvitationCodeOrToken } from '../services/growth.ts';
import { redeemFamilyInvitation } from '../services/family/FamilyService.ts';
import {
  getActiveCreatorRank,
  markCreatorReferralOnboardingCompleted,
} from '../services/creator/CreatorService.ts';
import { deleteSupabaseUser } from '../services/supabase-admin.ts';
import { trackAnalyticsEvent } from '../services/analytics.ts';
import { sanitizeAppearancePreferences } from '../types/appearance.ts';

const mockSubjectsByUser = new Map<
  string,
  Array<{ id: string; userId: string; name: string; color: string; description: string }>
>();
const mockScheduleByUser = new Map<
  string,
  Array<{
    id: string;
    userId: string;
    subjectId: string | null;
    subjectName: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    classroom: string;
    teacher: string;
    color: string;
  }>
>();

async function saveProfilePatch(
  current: ProfileRecord,
  patch: Partial<ProfileRecord>
): Promise<ProfileRecord> {
  if (!isDatabaseConfigured()) {
    return (
      updateMockProfileById(current.id, patch) || {
        ...current,
        ...patch,
        updatedAt: new Date(),
      }
    );
  }
  const [updated] = await db
    .update(profiles)
    .set(patch)
    .where(eq(profiles.id, current.id))
    .returning();
  return updated || { ...current, ...patch };
}

const router = Router();

const onboardingLimiter = createRateLimiter({
  name: 'onboarding-step',
  windowMs: 60 * 1000,
  maxRequests: 30,
});

function formatProfile(
  p: NonNullable<AuthRequest['profile']>,
  emailVerified = false,
  creatorRank: 'CREATOR' | 'CREATOR_PLUS' | 'CREATOR_PARTNER' | null = null
) {
  return {
    id: p.id,
    email: p.email,
    emailVerified,
    username: p.username,
    firstName: p.firstName,
    lastName: p.lastName,
    displayName: p.displayName,
    bio: p.bio,
    avatarUrl: p.avatarUrl,
    educationLevel: p.educationLevel,
    course: p.course,
    role: p.role,
    status: p.status,
    statusReason: p.statusReason || '',
    suspendedUntil: p.suspendedUntil || null,
    blockedAt: p.blockedAt || null,
    xp: p.xp,
    level: p.level,
    rankTitle: p.rankTitle,
    streakDays: p.streakDays,
    bestStreakDays: (p as { bestStreakDays?: number }).bestStreakDays ?? 0,
    lastActivityDate: (p as { lastActivityDate?: string | null }).lastActivityDate ?? null,
    studyCoins: (p as { studyCoins?: number }).studyCoins ?? 0,
    equippedFrameId: (p as { equippedFrameId?: string | null }).equippedFrameId ?? null,
    equippedBadgeId: (p as { equippedBadgeId?: string | null }).equippedBadgeId ?? null,
    equippedThemeId: (p as { equippedThemeId?: string | null }).equippedThemeId ?? null,
    equippedDecorationId:
      (p as { equippedDecorationId?: string | null }).equippedDecorationId ?? null,
    featuredAchievementIds: p.featuredAchievementIds,
    preferredLocale: p.preferredLocale,
    onboardingCompleted: p.onboardingCompleted,
    onboardingStep: p.onboardingStep ?? 1,
    birthDate: p.birthDate || null,
    ageTier: p.ageTier || 'UNDECLARED',
    schoolName: p.schoolName || '',
    privacySettings: p.privacySettings || {
      showBioPublicly: true,
      showCoursePublicly: false,
      showSchoolPublicly: false,
      allowFriendRequestsFrom: 'ANYONE',
      allowDirectMessagesFrom: 'FRIENDS_ONLY',
      highPrivacyMode: false,
    },
    under14AccessLocked: Boolean(p.under14AccessLocked),
    accountDeletionRequestedAt: p.accountDeletionRequestedAt || null,
    accountDeletionScheduledFor: p.accountDeletionScheduledFor || null,
    creatorRank,
    createdAt: p.createdAt,
    levelInfo: calculateLevelInfo(p.xp),
  };
}

router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureStructuralCatalogs();
    const p = req.profile!;
    const creatorRank = await getActiveCreatorRank(p.id);
    res.json({
      profile: formatProfile(p, req.authUser?.emailVerified ?? false, creatorRank),
    });
  } catch (error) {
    console.error('Error fetching /auth/me:', error);
    res.status(500).json({ error: 'No se pudo cargar tu sesión.' });
  }
});

router.get('/check-username', requireAuth, async (req: AuthRequest, res) => {
  try {
    const raw = String(req.query.username || '').trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(raw)) {
      return res.json({ available: false, reason: 'Usa 3-24 caracteres (letras, números o _).' });
    }
    const existing = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(eq(profiles.username, raw), ne(profiles.id, req.profile!.id)))
      .limit(1);
    res.json({ available: existing.length === 0 });
  } catch (error) {
    console.error('Error checking username:', error);
    res.status(500).json({ error: 'No se pudo comprobar el nombre de usuario.' });
  }
});

// Get saved onboarding state so students never lose progress across reloads
router.get('/onboarding/state', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    if (!isDatabaseConfigured()) {
      return res.json({
        onboardingStep: req.profile!.onboardingStep || 1,
        onboardingCompleted: req.profile!.onboardingCompleted,
        subjects: mockSubjectsByUser.get(userId) || [],
        scheduleEntries: mockScheduleByUser.get(userId) || [],
        classesCount: 0,
        groupsCount: 0,
      });
    }
    const [mySubjects, mySchedule, myClassesCount, myGroupsCount] = await Promise.all([
      db.select().from(subjects).where(eq(subjects.userId, userId)),
      db.select().from(classScheduleEntries).where(eq(classScheduleEntries.userId, userId)),
      db.select({ value: count() }).from(classMembers).where(eq(classMembers.userId, userId)),
      db.select({ value: count() }).from(groupMembers).where(eq(groupMembers.userId, userId)),
    ]);

    res.json({
      onboardingStep: req.profile!.onboardingStep || 1,
      onboardingCompleted: req.profile!.onboardingCompleted,
      subjects: mySubjects,
      scheduleEntries: mySchedule,
      classesCount: Number(myClassesCount[0]?.value || 0),
      groupsCount: Number(myGroupsCount[0]?.value || 0),
    });
  } catch (error) {
    console.error('GET /auth/onboarding/state error:', error);
    res.status(500).json({ error: 'No se pudo cargar el progreso del onboarding.' });
  }
});

const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

// Incremental 6-step onboarding progression
router.post('/onboarding/step', requireAuth, onboardingLimiter, async (req: AuthRequest, res) => {
  try {
    const p = req.profile!;
    const userId = p.id;
    const step = Number(req.body.step || 1);
    const action = req.body.action === 'skip' ? 'skip' : 'save';

    const [regSetting] = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.key, 'general'))
      .limit(1);

    if (
      regSetting &&
      regSetting.value &&
      regSetting.value.allowRegistration === false &&
      !p.onboardingCompleted
    ) {
      return res
        .status(403)
        .json({ error: 'El registro de nuevos estudiantes está temporalmente cerrado.' });
    }

    if (step === 1) {
      const firstName = String(req.body.firstName || '').trim();
      const lastName = String(req.body.lastName || '').trim();
      const username = String(req.body.username || '').trim().toLowerCase();
      const bio = String(req.body.bio || '').trim().slice(0, 400);
      const avatarUrl =
        req.body.avatarUrl !== undefined
          ? req.body.avatarUrl === null
            ? null
            : String(req.body.avatarUrl).trim()
          : p.avatarUrl;

      if (!firstName || !lastName) {
        return res.status(400).json({ error: 'Nombre y apellidos son obligatorios.' });
      }
      if (!/^[a-z0-9_]{3,24}$/.test(username)) {
        return res.status(400).json({
          error: 'El nombre de usuario debe tener entre 3 y 24 caracteres (letras, números o _).',
        });
      }

      const collision = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(and(eq(profiles.username, username), ne(profiles.id, userId)))
        .limit(1);

      if (collision.length > 0) {
        return res.status(409).json({ error: 'Ese nombre de usuario ya está en uso.' });
      }

      const requestedAccountType = String(req.body.accountType || '')
        .trim()
        .toUpperCase();
      const canSetAccountType =
        !p.onboardingCompleted &&
        (p.role === 'STUDENT' || p.role === 'PARENT' || p.role === 'LEGAL_GUARDIAN') &&
        (requestedAccountType === 'STUDENT' ||
          requestedAccountType === 'PARENT' ||
          requestedAccountType === 'LEGAL_GUARDIAN');
      const nextRole = canSetAccountType ? requestedAccountType : p.role;

      const updated = await saveProfilePatch(p, {
        firstName,
        lastName,
        displayName: `${firstName} ${lastName}`.trim(),
        username,
        bio,
        avatarUrl,
        ...(canSetAccountType
          ? {
              role: nextRole,
              ...(isFamilyAccountRole(nextRole) ? { educationLevel: 'Familia', course: '' } : {}),
            }
          : {}),
        onboardingStep: Math.max(
          p.onboardingStep || 1,
          isFamilyAccountRole(nextRole) ? 5 : 2
        ),
        updatedAt: new Date(),
      });

      return res.json({ profile: formatProfile(updated, req.authUser?.emailVerified) });
    }

    if (step === 2) {
      const educationLevel = String(req.body.educationLevel || '').trim();
      const course = String(req.body.course || '').trim();
      if (!educationLevel || !course) {
        return res.status(400).json({ error: 'Selecciona tu nivel educativo y tu curso.' });
      }

      const updated = await saveProfilePatch(p, {
        educationLevel,
        course,
        onboardingStep: Math.max(p.onboardingStep || 1, 3),
        updatedAt: new Date(),
      });

      return res.json({ profile: formatProfile(updated, req.authUser?.emailVerified) });
    }

    if (step === 3) {
      if (action !== 'skip' && Array.isArray(req.body.subjects)) {
        const existing = !isDatabaseConfigured()
          ? mockSubjectsByUser.get(userId) || []
          : await db.select().from(subjects).where(eq(subjects.userId, userId));
        const existingNames = new Set(existing.map((s) => s.name.trim().toLowerCase()));

        const toInsert: Array<{ userId: string; name: string; color: string; description: string }> =
          [];
        for (const item of req.body.subjects.slice(0, 15)) {
          const name = String(item?.name || '').trim().slice(0, 80);
          const color = /^#[0-9a-fA-F]{6}$/.test(String(item?.color || ''))
            ? String(item.color)
            : '#2563EB';
          if (name && !existingNames.has(name.toLowerCase())) {
            existingNames.add(name.toLowerCase());
            toInsert.push({ userId, name, color, description: '' });
          }
        }
        if (toInsert.length > 0) {
          if (!isDatabaseConfigured()) {
            const list = mockSubjectsByUser.get(userId) || [];
            list.push(...toInsert.map((item) => ({ id: crypto.randomUUID(), ...item })));
            mockSubjectsByUser.set(userId, list);
          } else {
            await db.insert(subjects).values(toInsert);
          }
        }
      }

      const updated = await saveProfilePatch(p, {
        onboardingStep: Math.max(p.onboardingStep || 1, 4),
        updatedAt: new Date(),
      });

      return res.json({ profile: formatProfile(updated, req.authUser?.emailVerified) });
    }

    if (step === 4) {
      if (action !== 'skip' && Array.isArray(req.body.entries)) {
        const mySubjects = !isDatabaseConfigured()
          ? mockSubjectsByUser.get(userId) || []
          : await db.select().from(subjects).where(eq(subjects.userId, userId));
        const subjectByName = new Map(mySubjects.map((s) => [s.name.toLowerCase(), s]));

        const toInsert: Array<{
          userId: string;
          subjectId: string | null;
          subjectName: string;
          dayOfWeek: number;
          startTime: string;
          endTime: string;
          classroom: string;
          teacher: string;
          color: string;
        }> = [];

        for (const raw of req.body.entries.slice(0, 20)) {
          const subjectName = String(raw?.subjectName || '').trim().slice(0, 80);
          const dayOfWeek = Number(raw?.dayOfWeek);
          const startTime = String(raw?.startTime || '').trim();
          const endTime = String(raw?.endTime || '').trim();
          const classroom = String(raw?.classroom || '').trim().slice(0, 60);
          const teacher = String(raw?.teacher || '').trim().slice(0, 80);
          if (
            !subjectName ||
            !Number.isInteger(dayOfWeek) ||
            dayOfWeek < 1 ||
            dayOfWeek > 7 ||
            !HHMM_REGEX.test(startTime) ||
            !HHMM_REGEX.test(endTime) ||
            endTime <= startTime
          ) {
            continue;
          }
          const matchedSubj = subjectByName.get(subjectName.toLowerCase());
          const color = /^#[0-9a-fA-F]{6}$/.test(String(raw?.color || ''))
            ? String(raw.color)
            : matchedSubj?.color || '#2563EB';
          toInsert.push({
            userId,
            subjectId: matchedSubj?.id || null,
            subjectName,
            dayOfWeek,
            startTime,
            endTime,
            classroom,
            teacher,
            color,
          });
        }

        if (toInsert.length > 0) {
          if (!isDatabaseConfigured()) {
            const list = mockScheduleByUser.get(userId) || [];
            list.push(...toInsert.map((item) => ({ id: crypto.randomUUID(), ...item })));
            mockScheduleByUser.set(userId, list);
          } else {
            await db.insert(classScheduleEntries).values(toInsert);
          }
        }
      }

      const updated = await saveProfilePatch(p, {
        onboardingStep: Math.max(p.onboardingStep || 1, 5),
        updatedAt: new Date(),
      });

      return res.json({ profile: formatProfile(updated, req.authUser?.emailVerified) });
    }

    if (step === 5) {
      let joinResult: Awaited<ReturnType<typeof acceptInvitationCodeOrToken>> | null = null;
      let familyLinkedMessage: string | null = null;
      const code = String(req.body.code || '').trim();
      const familyInviteCode = String(req.body.familyInviteCode || '').trim();

      if (action !== 'skip' && familyInviteCode && isDatabaseConfigured()) {
        try {
          const familyRes = await redeemFamilyInvitation(userId, {
            codeOrToken: familyInviteCode,
            relationshipType: req.body.relationshipType || 'PARENT',
            minorConsentAcknowledged: Boolean(req.body.minorConsentAcknowledged),
          });
          familyLinkedMessage = familyRes.message;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'No se pudo procesar la invitación familiar.';
          return res.status(400).json({ error: msg });
        }
      } else if (action !== 'skip' && code && isDatabaseConfigured()) {
        joinResult = await acceptInvitationCodeOrToken(userId, code);
        if (!joinResult.ok) {
          return res.status(joinResult.status).json({ error: joinResult.error });
        }
      }

      const updated = await saveProfilePatch(p, {
        onboardingStep: Math.max(p.onboardingStep || 1, 6),
        updatedAt: new Date(),
      });

      return res.json({
        profile: formatProfile(updated, req.authUser?.emailVerified),
        joined: joinResult,
        familyLinkedMessage,
      });
    }

    if (step === 6) {
      const isFamily = isFamilyAccountRole(p.role);
      if (!p.username || !p.firstName || !p.lastName || (!isFamily && !p.course)) {
        return res.status(400).json({
          error: isFamily
            ? 'Completa primero tu perfil familiar (paso 1).'
            : 'Completa primero tu perfil y nivel educativo (pasos 1 y 2).',
        });
      }

      const now = new Date();
      const updated = await saveProfilePatch(p, {
        onboardingCompleted: true,
        onboardingStep: 6,
        updatedAt: now,
      });

      // Mark referral onboarding conversion if referred
      if (isDatabaseConfigured()) {
        await db
          .update(referrals)
          .set({ onboardingCompletedAt: now })
          .where(eq(referrals.referredUserId, userId));
        await markCreatorReferralOnboardingCompleted(userId);

        void trackAnalyticsEvent({
          eventName: 'onboarding_completed',
          module: 'auth',
          userId,
        });
      }

      const creatorRank = await getActiveCreatorRank(userId);
      return res.json({ profile: formatProfile(updated, req.authUser?.emailVerified, creatorRank) });
    }

    return res.status(400).json({ error: 'Paso de onboarding no válido.' });
  } catch (error) {
    console.error('POST /auth/onboarding/step error:', error);
    res.status(500).json({ error: 'No se pudo guardar este paso del onboarding.' });
  }
});

// Direct legacy onboarding endpoint (kept compatible)
router.post('/onboarding', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [regSetting] = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.key, 'general'))
      .limit(1);

    if (
      regSetting &&
      regSetting.value &&
      regSetting.value.allowRegistration === false &&
      !req.profile!.onboardingCompleted
    ) {
      return res
        .status(403)
        .json({ error: 'El registro de nuevos estudiantes está temporalmente cerrado.' });
    }

    const firstName = String(req.body.firstName || '').trim();
    const lastName = String(req.body.lastName || '').trim();
    const username = String(req.body.username || '').trim().toLowerCase();
    const requestedAccountType = String(req.body.accountType || '')
      .trim()
      .toUpperCase();
    const nextRole =
      requestedAccountType === 'PARENT' || requestedAccountType === 'LEGAL_GUARDIAN'
        ? requestedAccountType
        : req.profile!.role === 'PARENT' || req.profile!.role === 'LEGAL_GUARDIAN'
        ? req.profile!.role
        : 'STUDENT';
    const isFamily = isFamilyAccountRole(nextRole);
    const educationLevel = isFamily
      ? 'Familia'
      : String(req.body.educationLevel || '').trim();
    const course = isFamily ? '' : String(req.body.course || '').trim();

    if (!firstName || !lastName || (!isFamily && (!educationLevel || !course))) {
      return res.status(400).json({ error: 'Todos los campos obligatorios deben completarse.' });
    }
    if (!/^[a-z0-9_]{3,24}$/.test(username)) {
      return res.status(400).json({
        error: 'El nombre de usuario debe tener entre 3 y 24 caracteres alfanuméricos o guion bajo.',
      });
    }

    const collision = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(eq(profiles.username, username), ne(profiles.id, req.profile!.id)))
      .limit(1);

    if (collision.length > 0) {
      return res.status(409).json({ error: 'Ese nombre de usuario ya está en uso.' });
    }

    const displayName = `${firstName} ${lastName}`.trim();
    const now = new Date();

    const updated = await saveProfilePatch(req.profile!, {
      firstName,
      lastName,
      displayName,
      username,
      ...(req.profile!.role === 'STUDENT' || isFamilyAccountRole(req.profile!.role)
        ? { role: nextRole }
        : {}),
      educationLevel,
      course,
      onboardingCompleted: true,
      onboardingStep: 6,
      updatedAt: now,
    });

    if (isDatabaseConfigured()) {
      await db
        .update(referrals)
        .set({ onboardingCompletedAt: now })
        .where(eq(referrals.referredUserId, req.profile!.id));
      await markCreatorReferralOnboardingCompleted(req.profile!.id);
    }

    res.json({ profile: formatProfile(updated, req.authUser?.emailVerified) });
  } catch (error) {
    console.error('Onboarding error:', error);
    res.status(500).json({ error: 'No se pudo completar tu registro académico.' });
  }
});

router.patch('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const p = req.profile!;
    const firstName =
      req.body.firstName !== undefined ? String(req.body.firstName).trim() : p.firstName;
    const lastName =
      req.body.lastName !== undefined ? String(req.body.lastName).trim() : p.lastName;
    const displayName =
      req.body.displayName !== undefined
        ? String(req.body.displayName).trim()
        : req.body.firstName !== undefined || req.body.lastName !== undefined
        ? `${firstName} ${lastName}`.trim()
        : p.displayName || `${firstName} ${lastName}`.trim();
    const bio = req.body.bio !== undefined ? String(req.body.bio).slice(0, 400) : p.bio;
    const educationLevel =
      req.body.educationLevel !== undefined
        ? String(req.body.educationLevel).trim()
        : p.educationLevel;
    const course = req.body.course !== undefined ? String(req.body.course).trim() : p.course;
    const avatarUrl =
      req.body.avatarUrl !== undefined
        ? req.body.avatarUrl === null
          ? null
          : String(req.body.avatarUrl).trim()
        : p.avatarUrl;
    const rawLocale =
      req.body.preferredLocale !== undefined
        ? String(req.body.preferredLocale).trim().toLowerCase()
        : p.preferredLocale;
    const preferredLocale = rawLocale.startsWith('ca')
      ? 'ca'
      : rawLocale.startsWith('en')
      ? 'en'
      : 'es';
    const featuredAchievementIds = Array.isArray(req.body.featuredAchievementIds)
      ? req.body.featuredAchievementIds.map(String).slice(0, 4)
      : p.featuredAchievementIds;

    if (!firstName || !lastName || !displayName) {
      return res.status(400).json({ error: 'El nombre y apellidos no pueden quedar vacíos.' });
    }

    const updated = await saveProfilePatch(p, {
      firstName,
      lastName,
      displayName,
      bio,
      educationLevel,
      course,
      avatarUrl,
      preferredLocale,
      featuredAchievementIds,
      updatedAt: new Date(),
    });

    res.json({ profile: formatProfile(updated, req.authUser?.emailVerified) });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el perfil.' });
  }
});

router.patch('/appearance', requireAuth, async (req: AuthRequest, res) => {
  try {
    const p = req.profile!;
    const currentPrivacy = p.privacySettings || {
      showBioPublicly: true,
      showCoursePublicly: false,
      showSchoolPublicly: false,
      allowFriendRequestsFrom: 'ANYONE',
      allowDirectMessagesFrom: 'FRIENDS_ONLY',
      highPrivacyMode: false,
    };

    const currentAppearance = currentPrivacy.appearance
      ? sanitizeAppearancePreferences(currentPrivacy.appearance)
      : undefined;
    const nextAppearance = sanitizeAppearancePreferences(req.body, currentAppearance);

    const updated = await saveProfilePatch(p, {
      privacySettings: {
        ...currentPrivacy,
        appearance: nextAppearance,
      },
      updatedAt: new Date(),
    });

    res.json({
      appearance: nextAppearance,
      profile: formatProfile(updated, req.authUser?.emailVerified),
    });
  } catch (error) {
    console.error('PATCH /auth/appearance error:', error);
    res.status(500).json({ error: 'No se pudo guardar tu configuración de apariencia.' });
  }
});

// Self-service personal data export (Privacy & GDPR / student transparency)
router.get('/export-data', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [
      userSubjects,
      userTasks,
      userExams,
      userGrades,
      userNotes,
      userSchedule,
      userSessions,
      userReminders,
      userPrefs,
      userNotifs,
    ] = await Promise.all([
      db.select().from(subjects).where(eq(subjects.userId, userId)),
      db.select().from(tasks).where(eq(tasks.userId, userId)),
      db.select().from(exams).where(eq(exams.userId, userId)),
      db.select().from(grades).where(eq(grades.userId, userId)),
      db.select().from(notes).where(eq(notes.userId, userId)),
      db.select().from(classScheduleEntries).where(eq(classScheduleEntries.userId, userId)),
      db.select().from(studySessions).where(eq(studySessions.userId, userId)),
      db.select().from(reminders).where(eq(reminders.userId, userId)),
      db.select().from(notificationPreferences).where(eq(notificationPreferences.userId, userId)),
      db.select().from(notifications).where(eq(notifications.userId, userId)),
    ]);

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="mystudent-datos-${req.profile!.username || 'estudiante'}.json"`
    );
    res.json({
      exportedAt: new Date().toISOString(),
      profile: formatProfile(req.profile!, req.authUser?.emailVerified),
      subjects: userSubjects,
      tasks: userTasks,
      exams: userExams,
      grades: userGrades,
      notes: userNotes,
      schedule: userSchedule,
      studySessions: userSessions,
      reminders: userReminders,
      notificationPreferences: userPrefs[0] || null,
      notifications: userNotifs,
    });
  } catch (error) {
    console.error('GET /auth/export-data error:', error);
    res.status(500).json({ error: 'No se pudo exportar tu copia de datos.' });
  }
});

// Self-service account deletion (Privacy & Minor Safety requirement)
router.delete('/account', requireAuth, async (req: AuthRequest, res) => {
  try {
    const confirmation = String(req.body?.confirmation || '').trim().toUpperCase();
    if (confirmation !== 'ELIMINAR') {
      return res.status(400).json({
        error: 'Escribe ELIMINAR para confirmar el borrado definitivo de tu cuenta.',
      });
    }

    const profileId = req.profile!.id;
    const uid = req.authUser!.uid;

    if (!isDatabaseConfigured()) {
      deleteMockProfileById(profileId);
    } else {
      await db.delete(profiles).where(eq(profiles.id, profileId));
    }
    await deleteSupabaseUser(uid);

    res.json({ deleted: true });
  } catch (error) {
    console.error('DELETE /auth/account error:', error);
    res.status(500).json({ error: 'No se pudo eliminar tu cuenta.' });
  }
});

export default router;
