import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FAMILY_PERMISSIONS,
  decryptFamilyInviteCode,
  encryptFamilyInviteCode,
  generateFamilyInviteCode,
  generateFamilyInviteToken,
  hashFamilySecret,
  isFamilyRole,
  isGradeVisibleToFamily,
  isPureStudentRole,
  maskFamilyCode,
  normalizeFamilyCode,
  sanitizePermissionsMap,
  sanitizeRelationshipType,
} from '../src/services/family/FamilySecurityService.ts';
import {
  resolvePublicationState,
  sanitizeTimezone,
} from '../src/services/family/GradePublicationService.ts';
import {
  buildPathForTarget,
  normalizeRouteTarget,
  parsePathnameToTarget,
} from '../src/lib/routing.ts';

test('1. Family invite codes and tokens generate safely, normalize, mask, hash, and round-trip encrypt', () => {
  const code = generateFamilyInviteCode();
  assert.match(code, /^FAM-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(normalizeFamilyCode(code.toLowerCase().replace(/-/g, '')), code);
  assert.equal(maskFamilyCode(code), `FAM-••••-${code.slice(-4)}`);

  const token = generateFamilyInviteToken();
  assert.ok(token.length >= 24);
  assert.equal(hashFamilySecret(token), hashFamilySecret(token));
  assert.notEqual(hashFamilySecret(token), token);

  const encrypted = encryptFamilyInviteCode(code);
  assert.notEqual(encrypted, code);
  assert.equal(decryptFamilyInviteCode(encrypted), code);
  assert.equal(decryptFamilyInviteCode('invalid.payload'), null);
});

test('2. Family role & relationship sanitization enforces least-privilege defaults', () => {
  assert.equal(isFamilyRole('PARENT'), true);
  assert.equal(isFamilyRole('LEGAL_GUARDIAN'), true);
  assert.equal(isFamilyRole('STUDENT'), false);
  assert.equal(isFamilyRole('ADMIN'), false);

  assert.equal(isPureStudentRole('STUDENT'), true);
  assert.equal(isPureStudentRole('PARENT'), false);

  assert.equal(sanitizeRelationshipType('mother'), 'MOTHER');
  assert.equal(sanitizeRelationshipType('legal_guardian'), 'LEGAL_GUARDIAN');
  assert.equal(sanitizeRelationshipType('unknown_rel'), 'OTHER');

  // Tasks stay disabled by default until student explicitly enables them
  assert.equal(DEFAULT_FAMILY_PERMISSIONS.tasks, false);
  assert.equal(DEFAULT_FAMILY_PERMISSIONS.grades, true);

  const merged = sanitizePermissionsMap({ tasks: true, grades: false });
  assert.equal(merged.tasks, true);
  assert.equal(merged.grades, false);
  assert.equal(merged.exams, true);
});

test('3. Grade publication resolution validates IMMEDIATE, MANUAL, and SCHEDULED UTC rules', () => {
  const now = new Date('2026-10-15T10:00:00.000Z');

  const immediate = resolvePublicationState({ publicationType: 'IMMEDIATE' }, now);
  assert.equal(immediate.status, 'PUBLISHED');
  assert.equal(immediate.publishedAt?.toISOString(), now.toISOString());
  assert.equal(immediate.scheduledAt, null);

  const manual = resolvePublicationState({ publicationType: 'MANUAL' }, now);
  assert.equal(manual.status, 'PRIVATE');
  assert.equal(manual.publishedAt, null);
  assert.equal(manual.scheduledAt, null);

  const future = resolvePublicationState(
    {
      publicationType: 'SCHEDULED',
      scheduledAt: '2026-10-20T16:30:00.000Z',
      timezone: 'Europe/Madrid',
    },
    now
  );
  assert.equal(future.status, 'SCHEDULED');
  assert.equal(future.scheduledAt?.toISOString(), '2026-10-20T16:30:00.000Z');
  assert.equal(future.publishedAt, null);

  assert.throws(
    () =>
      resolvePublicationState(
        {
          publicationType: 'SCHEDULED',
          scheduledAt: '2026-10-15T09:50:00.000Z',
        },
        now
      ),
    /posteriores al momento actual/
  );

  assert.equal(sanitizeTimezone('Invalid/Timezone_XYZ'), 'Europe/Madrid');
  assert.equal(sanitizeTimezone('America/Mexico_City'), 'America/Mexico_City');
});

test('4. isGradeVisibleToFamily enforces strict server-clock visibility', () => {
  const now = new Date('2026-10-15T12:00:00.000Z');

  assert.equal(isGradeVisibleToFamily(null, now), false);
  assert.equal(
    isGradeVisibleToFamily({ status: 'PRIVATE', publishedAt: null }, now),
    false
  );
  assert.equal(
    isGradeVisibleToFamily({ status: 'CANCELLED', publishedAt: '2026-10-10T10:00:00.000Z' }, now),
    false
  );
  assert.equal(
    isGradeVisibleToFamily(
      {
        status: 'SCHEDULED',
        scheduledAt: '2026-10-15T11:59:00.000Z',
        publishedAt: null,
      },
      now
    ),
    false
  );
  assert.equal(
    isGradeVisibleToFamily(
      {
        status: 'PUBLISHED',
        publishedAt: '2026-10-15T12:05:00.000Z',
      },
      now
    ),
    false
  );
  assert.equal(
    isGradeVisibleToFamily(
      {
        status: 'PUBLISHED',
        publishedAt: '2026-10-15T12:00:00.000Z',
      },
      now
    ),
    true
  );
});

test('5. Fluid Experience & Family RBAC routing isolates PARENT/LEGAL_GUARDIAN from student workspaces', () => {
  assert.deepEqual(normalizeRouteTarget('dashboard', undefined, 'PARENT'), {
    route: 'family',
    subTab: 'overview',
  });
  assert.deepEqual(normalizeRouteTarget('ai', undefined, 'LEGAL_GUARDIAN'), {
    route: 'family',
    subTab: 'overview',
  });
  assert.deepEqual(normalizeRouteTarget('calendar', undefined, 'PARENT'), {
    route: 'family',
    subTab: 'calendar',
  });
  assert.deepEqual(normalizeRouteTarget('profile', 'family', 'PARENT'), {
    route: 'profile',
    subTab: 'account',
  });
  assert.deepEqual(normalizeRouteTarget('profile', 'support', 'LEGAL_GUARDIAN'), {
    route: 'profile',
    subTab: 'support',
  });

  // Student routing supports 5-space Fluid Experience (/mas, /estudio/calendario, /perfil/familia)
  assert.deepEqual(parsePathnameToTarget('/mas', 'STUDENT'), { route: 'more' });
  assert.equal(buildPathForTarget('more'), '/mas');
  assert.deepEqual(parsePathnameToTarget('/estudio/calendario', 'STUDENT'), {
    route: 'study',
    subTab: 'calendar',
  });
  assert.deepEqual(parsePathnameToTarget('/estudio/horario', 'STUDENT'), {
    route: 'study',
    subTab: 'schedule',
  });
  assert.deepEqual(parsePathnameToTarget('/family/notas', 'PARENT'), {
    route: 'family',
    subTab: 'grades',
  });
  assert.deepEqual(parsePathnameToTarget('/perfil/familia', 'STUDENT'), {
    route: 'profile',
    subTab: 'family',
  });
});
