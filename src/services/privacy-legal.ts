import { eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  DEFAULT_PRIVACY_SETTINGS,
  legalCompliancePlaceholders,
  type ProfilePrivacySettings,
} from '../db/schema.ts';
import { sanitizeAppearancePreferences } from '../types/appearance.ts';

export type AgeTier = 'UNDER_14' | 'TEEN_14_17' | 'ADULT' | 'UNDECLARED';

export function computeAgeTier(birthDateStr?: string | Date | null): {
  ageYears: number | null;
  ageTier: AgeTier;
  normalizedBirthDate: string | null;
} {
  if (!birthDateStr) {
    return { ageYears: null, ageTier: 'UNDECLARED', normalizedBirthDate: null };
  }

  const raw =
    birthDateStr instanceof Date
      ? birthDateStr.toISOString().slice(0, 10)
      : String(birthDateStr).trim().slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return { ageYears: null, ageTier: 'UNDECLARED', normalizedBirthDate: null };
  }

  const [y, m, d] = raw.split('-').map(Number);
  const dob = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(dob.getTime()) ||
    dob.getUTCFullYear() !== y ||
    dob.getUTCMonth() !== m - 1 ||
    dob.getUTCDate() !== d
  ) {
    return { ageYears: null, ageTier: 'UNDECLARED', normalizedBirthDate: null };
  }

  const now = new Date();
  if (dob.getTime() > now.getTime()) {
    return { ageYears: null, ageTier: 'UNDECLARED', normalizedBirthDate: null };
  }

  let age = now.getUTCFullYear() - y;
  const monthDiff = now.getUTCMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < d)) {
    age -= 1;
  }

  if (age < 5 || age > 110) {
    return { ageYears: null, ageTier: 'UNDECLARED', normalizedBirthDate: null };
  }

  const ageTier: AgeTier = age < 14 ? 'UNDER_14' : age < 18 ? 'TEEN_14_17' : 'ADULT';
  return { ageYears: age, ageTier, normalizedBirthDate: raw };
}

export function normalizePrivacySettings(
  raw: unknown,
  ageTier: AgeTier | string = 'UNDECLARED',
  existingAppearance?: ProfilePrivacySettings['appearance']
): ProfilePrivacySettings {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<ProfilePrivacySettings>;
  const isMinor = ageTier === 'UNDER_14' || ageTier === 'TEEN_14_17';

  const validFriendReq = ['ANYONE', 'CLASSES_AND_GROUPS', 'NOBODY'] as const;
  const validDmFrom = ['FRIENDS_ONLY', 'CLASSES_AND_GROUPS', 'NOBODY'] as const;

  const highPrivacyMode =
    typeof input.highPrivacyMode === 'boolean' ? input.highPrivacyMode : isMinor;

  const allowFriendRequestsFrom = validFriendReq.includes(
    input.allowFriendRequestsFrom as (typeof validFriendReq)[number]
  )
    ? (input.allowFriendRequestsFrom as ProfilePrivacySettings['allowFriendRequestsFrom'])
    : isMinor
    ? 'CLASSES_AND_GROUPS'
    : DEFAULT_PRIVACY_SETTINGS.allowFriendRequestsFrom;

  const allowDirectMessagesFrom = validDmFrom.includes(
    input.allowDirectMessagesFrom as (typeof validDmFrom)[number]
  )
    ? (input.allowDirectMessagesFrom as ProfilePrivacySettings['allowDirectMessagesFrom'])
    : isMinor
    ? 'FRIENDS_ONLY'
    : DEFAULT_PRIVACY_SETTINGS.allowDirectMessagesFrom;

  const appearanceSource = input.appearance ?? existingAppearance;

  return {
    showBioPublicly:
      typeof input.showBioPublicly === 'boolean' ? input.showBioPublicly : !isMinor,
    showCoursePublicly:
      typeof input.showCoursePublicly === 'boolean' ? input.showCoursePublicly : false,
    showSchoolPublicly:
      typeof input.showSchoolPublicly === 'boolean'
        ? isMinor
          ? false
          : input.showSchoolPublicly
        : false,
    allowFriendRequestsFrom,
    allowDirectMessagesFrom,
    highPrivacyMode,
    ...(appearanceSource
      ? { appearance: sanitizeAppearancePreferences(appearanceSource) }
      : {}),
  };
}

export const PLACEHOLDER_FIELD_LABELS: Array<{
  key: keyof typeof legalCompliancePlaceholders.$inferSelect;
  label: string;
}> = [
  { key: 'controllerIdentity', label: 'Identidad o razón social del titular / responsable' },
  { key: 'taxIdNif', label: 'NIF / CIF fiscal' },
  { key: 'legalAddress', label: 'Domicilio social / legal de notificaciones' },
  { key: 'fiscalAddress', label: 'Domicilio fiscal' },
  { key: 'legalContactEmail', label: 'Email oficial de contacto legal' },
  { key: 'dpoContact', label: 'Contacto de Delegado/a de Protección de Datos o privacidad' },
  { key: 'legalRepresentatives', label: 'Representantes legales autorizados' },
  { key: 'contractedProcessors', label: 'Lista verificada de encargados del tratamiento' },
  { key: 'dataLocationsTransfers', label: 'Ubicación de servidores y transferencias internacionales' },
  { key: 'retentionSchedules', label: 'Plazos exactos de conservación por categoría de dato' },
  { key: 'legalBasesMatrix', label: 'Matriz definitiva de bases jurídicas por tratamiento' },
];

export async function ensureLegalPlaceholderRow(): Promise<
  typeof legalCompliancePlaceholders.$inferSelect
> {
  if (!isDatabaseConfigured()) {
    return {
      id: 'default',
      controllerIdentity: '',
      taxIdNif: '',
      legalAddress: '',
      fiscalAddress: '',
      legalContactEmail: '',
      dpoContact: '',
      legalRepresentatives: '',
      contractedProcessors: '',
      dataLocationsTransfers: '',
      retentionSchedules: '',
      legalBasesMatrix: '',
      lastLegalReviewNote: '',
      under14RegistrationEnabled: false,
      minorUnder14ProcedureValidated: false,
      updatedBy: null,
      updatedAt: new Date(),
    };
  }
  const [existing] = await db
    .select()
    .from(legalCompliancePlaceholders)
    .where(eq(legalCompliancePlaceholders.id, 'default'))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(legalCompliancePlaceholders)
    .values({ id: 'default' })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  const [fallback] = await db
    .select()
    .from(legalCompliancePlaceholders)
    .where(eq(legalCompliancePlaceholders.id, 'default'))
    .limit(1);
  return fallback;
}

export function getPlaceholderChecklist(
  row: typeof legalCompliancePlaceholders.$inferSelect
) {
  const missingFields = PLACEHOLDER_FIELD_LABELS.filter(
    (item) => !String(row[item.key] || '').trim()
  ).map((item) => ({ key: item.key, label: item.label }));

  const totalCount = PLACEHOLDER_FIELD_LABELS.length;
  const completedCount = totalCount - missingFields.length;

  return {
    totalCount,
    completedCount,
    missingFields,
    allLegalFieldsFilled: missingFields.length === 0,
    under14Ready:
      Boolean(row.minorUnder14ProcedureValidated) && Boolean(row.under14RegistrationEnabled),
  };
}
