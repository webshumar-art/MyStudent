import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildQuestionDistributionStats,
  computeIntermissionLeaderboard,
  isAnswerRevealPhase,
  sanitizeNicknameRaw,
  sanitizeRoomConfig,
  selectOrderedQuestions,
  validateAndModerateNickname,
} from '../src/services/quizArena/QuizCompetitiveEngine.ts';
import { PORTAL_BASE_ZINDEX, PORTAL_ROOT_IDS } from '../src/components/ui/PortalLayer.tsx';

test('1. isAnswerRevealPhase blocks premature reveal in early phases and opens only from ANSWER_REVEAL onward', () => {
  assert.equal(isAnswerRevealPhase('LOBBY'), false);
  assert.equal(isAnswerRevealPhase('COUNTDOWN'), false);
  assert.equal(isAnswerRevealPhase('QUESTION_INTRO'), false);
  assert.equal(isAnswerRevealPhase('ANSWERING'), false);
  assert.equal(isAnswerRevealPhase('ANSWER_LOCKED'), false);

  assert.equal(isAnswerRevealPhase('ANSWER_REVEAL'), true);
  assert.equal(isAnswerRevealPhase('QUESTION_RESULTS'), true);
  assert.equal(isAnswerRevealPhase('LEADERBOARD'), true);
  assert.equal(isAnswerRevealPhase('NEXT_QUESTION'), true);
  assert.equal(isAnswerRevealPhase('PODIUM'), true);
  assert.equal(isAnswerRevealPhase('ENDED'), true);
});

test('2. validateAndModerateNickname sanitizes HTML/control chars, enforces bounds, blocks impersonation/profanity, and blocks room duplicates', () => {
  assert.equal(sanitizeNicknameRaw('  <b>Profe\u200B</b>\n  Quiz  '), 'Profe Quiz');

  // Empty clears custom nickname cleanly
  const cleared = validateAndModerateNickname('   ', { minLength: 2, maxLength: 18 }, [], 'u1');
  assert.equal(cleared.valid, true);
  assert.equal(cleared.cleaned, null);

  // Configurable min/max lengths from admin settings
  const tooShort = validateAndModerateNickname('Ana', { minLength: 4, maxLength: 12 }, [], 'u1');
  assert.equal(tooShort.valid, false);
  assert.match(tooShort.error || '', /al menos 4/i);

  const tooLong = validateAndModerateNickname('NombreSuperLargoQuiz', { minLength: 2, maxLength: 12 }, [], 'u1');
  assert.equal(tooLong.valid, false);
  assert.match(tooLong.error || '', /superar los 12/i);

  // Reserved impersonation terms
  assert.equal(validateAndModerateNickname('Admin Oficial', { minLength: 2, maxLength: 18 }, [], 'u1').valid, false);
  assert.equal(validateAndModerateNickname('MyStudent', { minLength: 2, maxLength: 18 }, [], 'u1').valid, false);

  // Profanity even with leetspeak / diacritics
  assert.equal(validateAndModerateNickname('pút4', { minLength: 2, maxLength: 18 }, [], 'u1').valid, false);
  assert.equal(validateAndModerateNickname('m13rd4', { minLength: 2, maxLength: 18 }, [], 'u1').valid, false);

  // Links and non-alphanumeric strings
  assert.equal(validateAndModerateNickname('https://spam.es', { minLength: 2, maxLength: 24 }, [], 'u1').valid, false);
  assert.equal(validateAndModerateNickname('***', { minLength: 2, maxLength: 18 }, [], 'u1').valid, false);

  // Duplicates in the same room (both customNickname and accountDisplayName)
  const roomPlayers = [
    { userId: 'u1', accountDisplayName: 'Lucía Gómez', customNickname: 'RayoAzul' },
    { userId: 'u2', accountDisplayName: 'Carlos Pérez', customNickname: null },
  ];
  assert.equal(
    validateAndModerateNickname('rayo azul', { minLength: 2, maxLength: 18 }, roomPlayers, 'u3').valid,
    true
  );
  assert.equal(
    validateAndModerateNickname('RayoAzul', { minLength: 2, maxLength: 18 }, roomPlayers, 'u3').valid,
    false
  );
  assert.equal(
    validateAndModerateNickname('Carlos Perez', { minLength: 2, maxLength: 18 }, roomPlayers, 'u3').valid,
    false
  );
  // Same player can re-save their own nickname
  const selfEdit = validateAndModerateNickname('RayoAzul', { minLength: 2, maxLength: 18 }, roomPlayers, 'u1');
  assert.equal(selfEdit.valid, true);
  assert.equal(selfEdit.cleaned, 'RayoAzul');
});

test('3. sanitizeRoomConfig and selectOrderedQuestions enforce competitive boundaries and question ordering', () => {
  const cfg = sanitizeRoomConfig(
    {
      questionCountLimit: 99,
      questionDurationSec: 3, // clamped to 8
      leaderboardDurationSec: 99, // clamped to 15
      allowCustomNicknames: true,
      allowAnswerChange: true,
      questionOrder: 'SHUFFLED',
    },
    'CLASSIC',
    12
  );

  assert.equal(cfg.questionCountLimit, 12);
  assert.equal(cfg.questionDurationSec, 8);
  assert.equal(cfg.leaderboardDurationSec, 15);
  assert.equal(cfg.allowCustomNicknames, true);
  assert.equal(cfg.allowAnswerChange, true);
  assert.equal(cfg.questionOrder, 'SHUFFLED');

  const source = [
    { id: 'q3', position: 3 },
    { id: 'q1', position: 1 },
    { id: 'q2', position: 2 },
    { id: 'q4', position: 4 },
  ];

  const ordered = selectOrderedQuestions(source, { ...cfg, questionOrder: 'ORIGINAL', questionCountLimit: 3 });
  assert.deepEqual(
    ordered.map((q) => q.id),
    ['q1', 'q2', 'q3']
  );

  const shuffled = selectOrderedQuestions(source, { ...cfg, questionOrder: 'SHUFFLED', questionCountLimit: 4 }, () => 0.1);
  assert.equal(shuffled.length, 4);
  assert.deepEqual(
    [...shuffled.map((q) => q.id)].sort(),
    ['q1', 'q2', 'q3', 'q4']
  );
});

test('4. buildQuestionDistributionStats computes exact counts and percentages across question types', () => {
  const mcStats = buildQuestionDistributionStats({
    roundIndex: 1,
    questionType: 'MULTIPLE_CHOICE',
    options: [
      { id: 'a', text: 'Madrid' },
      { id: 'b', text: 'Lisboa' },
      { id: 'c', text: 'París' },
    ],
    correctAnswer: { optionId: 'a' },
    answers: [
      { userId: 'u1', answerJson: { optionId: 'a' }, isCorrect: true },
      { userId: 'u2', answerJson: { optionId: 'a' }, isCorrect: true },
      { userId: 'u3', answerJson: { optionId: 'c' }, isCorrect: false },
    ],
    totalEligiblePlayers: 4,
  });

  assert.equal(mcStats.totalPlayers, 4);
  assert.equal(mcStats.answeredCount, 3);
  assert.equal(mcStats.correctCount, 2);
  assert.equal(mcStats.incorrectCount, 1);
  assert.equal(mcStats.unansweredCount, 1);
  assert.equal(mcStats.distribution.find((d) => d.optionId === 'a')?.count, 2);
  assert.equal(mcStats.distribution.find((d) => d.optionId === 'a')?.percentage, 67);
  assert.equal(mcStats.distribution.find((d) => d.optionId === 'a')?.isCorrect, true);

  const seqStats = buildQuestionDistributionStats({
    roundIndex: 2,
    questionType: 'SEQUENCE',
    options: [],
    correctAnswer: { order: ['1', '2'] },
    answers: [
      { userId: 'u1', answerJson: { order: ['1', '2'] }, isCorrect: true },
      { userId: 'u2', answerJson: { order: ['2', '1'] }, isCorrect: false },
    ],
    totalEligiblePlayers: 2,
  });
  assert.equal(seqStats.distribution.length, 2);
  assert.equal(seqStats.distribution[0].percentage, 50);
});

test('5. computeIntermissionLeaderboard computes tie ranks (1, 1, 3), rankDelta, score gaps, and truthful Spanish messages', () => {
  const players = [
    {
      userId: 'u1',
      displayName: 'Alfa',
      accountDisplayName: 'Ana',
      isCustomNickname: true,
      avatarId: 'owl',
      avatarColor: '#3b82f6',
      avatarUrl: null,
      teamKey: 'NONE' as const,
      score: 1500,
      correctCount: 2,
      maxStreak: 2,
      streak: 2,
      status: 'READY',
    },
    {
      userId: 'u2',
      displayName: 'Beta',
      accountDisplayName: 'Beto',
      isCustomNickname: true,
      avatarId: 'fox',
      avatarColor: '#10b981',
      avatarUrl: null,
      teamKey: 'NONE' as const,
      score: 1500,
      correctCount: 2,
      maxStreak: 1,
      streak: 1,
      status: 'READY',
    },
    {
      userId: 'u3',
      displayName: 'Gamma',
      accountDisplayName: 'Gema',
      isCustomNickname: false,
      avatarId: 'cat',
      avatarColor: '#f59e0b',
      avatarUrl: null,
      teamKey: 'NONE' as const,
      score: 1120,
      correctCount: 1,
      maxStreak: 1,
      streak: 1,
      status: 'READY',
    },
  ];

  const tiedView = computeIntermissionLeaderboard({
    roundIndex: 2,
    totalRounds: 5,
    players,
    previousRanks: { u1: 2, u2: 1, u3: 5 },
    roundPointsByUser: { u1: 900, u2: 700, u3: 1120 },
    viewerUserId: 'u1',
  });

  assert.deepEqual(
    tiedView.entries.map((e) => e.rank),
    [1, 1, 3]
  );
  assert.equal(tiedView.tiedAtMyRank, true);
  assert.match(tiedView.personalMessage, /empatado en el 1\.º puesto/i);
  assert.equal(tiedView.entries[0].rankDelta, 1);
  assert.equal(tiedView.entries[2].rankDelta, 2);
  assert.equal(tiedView.entries[2].gapToAhead, 380);

  const comebackView = computeIntermissionLeaderboard({
    roundIndex: 2,
    totalRounds: 5,
    players,
    previousRanks: { u1: 1, u2: 2, u3: 5 },
    roundPointsByUser: { u1: 900, u2: 700, u3: 1120 },
    viewerUserId: 'u3',
  });
  assert.match(comebackView.personalMessage, /remontada.*2 posiciones/i);
});

test('6. Portal layer ordering and Quiz Arena non-early-reveal / modal portal invariants hold', () => {
  assert.ok(PORTAL_BASE_ZINDEX.modal < PORTAL_BASE_ZINDEX.confirm);
  assert.ok(PORTAL_BASE_ZINDEX.confirm < PORTAL_BASE_ZINDEX.alert);
  assert.ok(PORTAL_BASE_ZINDEX.alert < PORTAL_BASE_ZINDEX.popover);
  assert.equal(PORTAL_ROOT_IDS.modal, 'mystudent-modal-root');

  const quizHub = fs.readFileSync(path.resolve('src/modules/quiz-arena/QuizArenaHubView.tsx'), 'utf8');
  const quizLobby = fs.readFileSync(path.resolve('src/modules/quiz-arena/QuizArenaLobbyView.tsx'), 'utf8');
  const quizService = fs.readFileSync(path.resolve('src/services/quizArena/QuizArenaService.ts'), 'utf8');

  assert.equal(quizHub.includes('fixed inset-0'), false, 'QuizArenaHubView must not render raw fixed inset-0 overlays');
  assert.equal(quizLobby.includes('fixed inset-0'), false, 'QuizArenaLobbyView must not render raw fixed inset-0 overlays');
  assert.equal(quizHub.includes('<GlobalModal'), true, 'QuizArenaHubView must use GlobalModal');
  assert.equal(quizLobby.includes('<GlobalModal'), true, 'QuizArenaLobbyView must use GlobalModal');

  assert.equal(
    quizService.includes('Respuesta registrada — esperando fin del tiempo'),
    true,
    'QuizArenaService must keep delayed reveal message without grading feedback during ANSWERING'
  );
  assert.equal(
    quizService.includes('isCorrect: null'),
    true,
    'QuizArenaService must not leak isCorrect during ANSWERING'
  );
  assert.equal(
    quizService.includes("phase !== 'ANSWERING'"),
    true,
    'QuizArenaService must enforce phase === ANSWERING during answer submission'
  );
});
