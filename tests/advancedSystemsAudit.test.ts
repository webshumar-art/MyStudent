import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateQuizScore,
  computeHintEffect,
  validateQuestionAnswer,
} from '../src/services/quizArena/QuizEngine.ts';
import {
  sanitizeQuizImageSource,
  sanitizeSafeHttpOrAppUrl,
} from '../src/lib/urlSafety.ts';
import { reconcileRecoveredActivities } from '../src/services/activityPersistence/ActivityRecoveryManager.ts';

test('1. QuizEngine validates all 7 question types accurately', () => {
  // Option-based types
  for (const qType of ['MULTIPLE_CHOICE', 'TRUE_FALSE', 'IMAGE_QUIZ', 'MEMORY', 'OBSERVATION']) {
    assert.equal(validateQuestionAnswer(qType, { optionId: 'opt_2' }, { optionId: 'opt_2' }), true);
    assert.equal(validateQuestionAnswer(qType, { optionId: 'opt_2' }, { optionId: 'opt_1' }), false);
  }

  // SEQUENCE
  assert.equal(
    validateQuestionAnswer('SEQUENCE', { order: ['opt_1', 'opt_2', 'opt_3', 'opt_4'] }, { order: ['opt_1', 'opt_2', 'opt_3', 'opt_4'] }),
    true
  );
  assert.equal(
    validateQuestionAnswer('SEQUENCE', { order: ['opt_1', 'opt_2', 'opt_3', 'opt_4'] }, { order: ['opt_2', 'opt_1', 'opt_3', 'opt_4'] }),
    false
  );

  // SHORT_ANSWER (case-insensitive & accent-insensitive normalization)
  assert.equal(
    validateQuestionAnswer('SHORT_ANSWER', { accepted: ['Selección natural'], text: 'Selección natural' }, { text: '  seleccion natural ' }),
    true
  );
  assert.equal(
    validateQuestionAnswer('SHORT_ANSWER', { accepted: ['1492'], text: '1492' }, { text: '1493' }),
    false
  );
});

test('2. QuizEngine score calculation & hints work with streak, shield and events', () => {
  const win = calculateQuizScore({
    isCorrect: true,
    pointsBase: 800,
    timeLimitSec: 20,
    responseMs: 2000,
    currentStreak: 2,
    eventMultiplier: 2,
    eventKey: 'DOUBLE_POINTS',
  });
  assert.equal(win.nextStreak, 3);
  assert.ok(win.pointsAwarded > 1600);

  const shielded = calculateQuizScore({
    isCorrect: false,
    pointsBase: 800,
    timeLimitSec: 20,
    responseMs: 5000,
    currentStreak: 4,
    eventMultiplier: 1,
    shieldActive: true,
  });
  assert.equal(shielded.usedShield, true);
  assert.equal(shielded.nextStreak, 4);

  const hint = computeHintEffect(
    'MULTIPLE_CHOICE',
    [
      { id: 'opt_1', text: 'A' },
      { id: 'opt_2', text: 'B' },
      { id: 'opt_3', text: 'C' },
      { id: 'opt_4', text: 'D' },
    ],
    { optionId: 'opt_2' }
  );
  assert.equal(hint.eliminatedOptionIds.length, 2);
  assert.equal(hint.eliminatedOptionIds.includes('opt_2'), false);
});

test('3. URL & SVG sanitization blocks unsafe schemes and inline scripts', () => {
  assert.equal(sanitizeSafeHttpOrAppUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeSafeHttpOrAppUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeSafeHttpOrAppUrl('/api/files/portfolio/doc.pdf'), '/api/files/portfolio/doc.pdf');
  assert.equal(sanitizeSafeHttpOrAppUrl('https://mystudent.example/resource'), 'https://mystudent.example/resource');

  // Unsafe SVG data URI rejected
  assert.equal(
    sanitizeQuizImageSource('data:image/svg+xml;utf8,%3Csvg%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E%3C%2Fsvg%3E'),
    null
  );

  // Raw SVG gets stripped of scripts and converted into safe data URI
  const sanitizedSvg = sanitizeQuizImageSource('<svg onload="alert(1)"><script>evil()</script><circle cx="10" cy="10" r="5"/></svg>');
  assert.ok(sanitizedSvg && sanitizedSvg.startsWith('data:image/svg+xml;utf8,'));
  assert.equal(decodeURIComponent(sanitizedSvg).includes('<script'), false);
  assert.equal(decodeURIComponent(sanitizedSvg).includes('onload='), false);
});

test('4. ActivityRecoveryManager preserves active QUIZ_ARENA_MATCH and prunes stale rooms', () => {
  const nowIso = new Date().toISOString();
  const recovered = reconcileRecoveredActivities({
    userId: 'user-1',
    sessionId: 'sess-1',
    tabId: 'tab-1',
    localItems: [
      {
        activityKey: 'QUIZ_ARENA_MATCH:room-live',
        kind: 'QUIZ_ARENA_MATCH',
        title: 'Quiz de Física',
        subtitle: 'Sala AB12CD',
        status: 'ACTIVE',
        route: 'quiz_arena',
        resourceId: 'room-live',
        sessionId: 'sess-1',
        activeTabId: 'tab-1',
        startedAt: nowIso,
        updatedAt: nowIso,
        lastHeartbeatAt: nowIso,
        state: {},
      },
      {
        activityKey: 'QUIZ_ARENA_MATCH:room-closed',
        kind: 'QUIZ_ARENA_MATCH',
        title: 'Sala cerrada',
        subtitle: 'Finalizada',
        status: 'ACTIVE',
        route: 'quiz_arena',
        resourceId: 'room-closed',
        sessionId: 'sess-1',
        activeTabId: 'tab-1',
        startedAt: nowIso,
        updatedAt: nowIso,
        lastHeartbeatAt: nowIso,
        state: {},
      },
    ],
    serverPayload: {
      serverTime: nowIso,
      activities: [],
      reconciled: {
        studySession: null,
        studyRooms: [],
        partyRooms: [],
        quizArenaRooms: [{ roomId: 'room-live', code: 'AB12CD', title: 'Quiz de Física', mode: 'QUIZ_CLASSIC', status: 'ACTIVE', lastSeenAt: nowIso }],
      },
    },
  });

  const ids = recovered.items.map((a) => a.resourceId);
  assert.equal(ids.includes('room-live'), true);
  assert.equal(ids.includes('room-closed'), false);
  assert.equal(recovered.activeQuizArenaRoomId, 'room-live');
});

test('5. QuizQuestionRenderer contains zero dangerouslySetInnerHTML calls', () => {
  const rendererPath = path.resolve(process.cwd(), 'src/modules/quiz-arena/QuizQuestionRenderer.tsx');
  const source = fs.readFileSync(rendererPath, 'utf8');
  assert.equal(source.includes('dangerouslySetInnerHTML'), false);
});

test('6. Official SQL seed mystudent_quiz_arena_seed.sql meets completeness and safety requirements', () => {
  const sqlPath = path.resolve(process.cwd(), 'mystudent_quiz_arena_seed.sql');
  const sqlText = fs.readFileSync(sqlPath, 'utf8');

  assert.equal(sqlText.includes('BEGIN;'), true);
  assert.equal(sqlText.includes('COMMIT;'), true);
  assert.equal(sqlText.includes('http://'), false);
  assert.equal(sqlText.includes('https://'), false);

  const requiredSubjects = [
    'Matemáticas',
    'Física',
    'Química',
    'Biología',
    'Historia',
    'Geografía',
    'Lengua castellana',
    'Inglés',
    'Tecnología',
    'Informática',
    'Cultura general',
    'Razonamiento lógico',
  ];
  for (const subj of requiredSubjects) {
    assert.ok(sqlText.includes(`'${subj}'`), `Missing subject in SQL seed: ${subj}`);
  }

  // Count seeded official quiz slugs and total inserted questions
  const quizSlugs = sqlText.match(/'oficial-[a-z0-9-]+'/g) || [];
  assert.ok(quizSlugs.length >= 12, `Expected >= 12 official quizzes, found ${quizSlugs.length}`);

  const questionRows = sqlText.match(/\(v_quiz_id,\s*\d+,\s*'/g) || [];
  assert.equal(questionRows.length, 144, `Expected 144 verified questions (12 per quiz), found ${questionRows.length}`);
});
