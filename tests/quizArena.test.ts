import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateQuizScore,
  computeHintEffect,
  normalizeShortAnswer,
  validateQuestionAnswer,
} from '../src/services/quizArena/QuizEngine.ts';

test('1. normalizeShortAnswer normalizes accents, spaces, and casing deterministically', () => {
  assert.equal(normalizeShortAnswer('  París  '), 'paris');
  assert.equal(normalizeShortAnswer('Árbol-verde.'), 'arbol-verde.');
  assert.equal(normalizeShortAnswer('ADN   Polimerasa'), 'adn polimerasa');
  assert.equal(normalizeShortAnswer('CÉLULA'), 'celula');
  assert.equal(normalizeShortAnswer(''), '');
});

test('2. validateQuestionAnswer handles all 7 question types accurately', () => {
  // 1: MULTIPLE_CHOICE
  assert.equal(
    validateQuestionAnswer('MULTIPLE_CHOICE', { optionId: 'opt_b' }, { optionId: 'opt_b' }),
    true
  );
  assert.equal(
    validateQuestionAnswer('MULTIPLE_CHOICE', { optionId: 'opt_b' }, { optionId: 'opt_a' }),
    false
  );

  // 2: TRUE_FALSE
  assert.equal(
    validateQuestionAnswer('TRUE_FALSE', { optionId: 'opt_true' }, { optionId: 'opt_true' }),
    true
  );
  assert.equal(
    validateQuestionAnswer('TRUE_FALSE', { optionId: 'opt_true' }, { optionId: 'opt_false' }),
    false
  );

  // 3: IMAGE_QUIZ
  assert.equal(
    validateQuestionAnswer('IMAGE_QUIZ', { optionId: 'opt_c' }, { optionId: 'opt_c' }),
    true
  );

  // 4: SEQUENCE
  assert.equal(
    validateQuestionAnswer(
      'SEQUENCE',
      { order: ['seq_1', 'seq_2', 'seq_3'] },
      { order: ['seq_1', 'seq_2', 'seq_3'] }
    ),
    true
  );
  assert.equal(
    validateQuestionAnswer(
      'SEQUENCE',
      { order: ['seq_1', 'seq_2', 'seq_3'] },
      { order: ['seq_2', 'seq_1', 'seq_3'] }
    ),
    false
  );

  // 5: MEMORY
  assert.equal(
    validateQuestionAnswer('MEMORY', { optionId: 'mem_target' }, { optionId: 'mem_target' }),
    true
  );

  // 6: OBSERVATION
  assert.equal(
    validateQuestionAnswer('OBSERVATION', { optionId: 'obs_4' }, { optionId: 'obs_4' }),
    true
  );

  // 7: SHORT_ANSWER (supports accepted array and text string, with accent invariance)
  assert.equal(
    validateQuestionAnswer(
      'SHORT_ANSWER',
      { accepted: ['mitocondria', 'la mitocondria'] },
      { text: '  Mitocondria  ' }
    ),
    true
  );
  assert.equal(
    validateQuestionAnswer(
      'SHORT_ANSWER',
      { accepted: ['oxígeno', 'oxigeno'] },
      { text: 'Oxigeno' }
    ),
    true
  );
  assert.equal(
    validateQuestionAnswer(
      'SHORT_ANSWER',
      { text: 'fotosíntesis' },
      { text: 'Fotosintesis' }
    ),
    true
  );
  assert.equal(
    validateQuestionAnswer(
      'SHORT_ANSWER',
      { accepted: ['gravedad'] },
      { text: 'inercia' }
    ),
    false
  );
});

test('3. calculateQuizScore accurately computes base score, speed bonus, and streak bonuses', () => {
  // Fast correct answer (1000ms response time on 20s question)
  const fastScore = calculateQuizScore({
    isCorrect: true,
    pointsBase: 800,
    timeLimitSec: 20,
    responseMs: 1000,
    currentStreak: 0,
    eventMultiplier: 1,
  });

  assert.equal(fastScore.nextStreak, 1);
  assert.ok(fastScore.speedBonus > 350, 'Fast response yields high speed bonus');
  assert.equal(fastScore.streakBonus, 0); // streak = 1 has 0 streak bonus
  assert.ok(fastScore.pointsAwarded >= 1150);

  // Consecutive streak gives streak bonus (+50 per streak beyond 1, max 200)
  const streakScore = calculateQuizScore({
    isCorrect: true,
    pointsBase: 800,
    timeLimitSec: 20,
    responseMs: 10000,
    currentStreak: 3,
    eventMultiplier: 1,
  });

  assert.equal(streakScore.nextStreak, 4);
  assert.equal(streakScore.streakBonus, 150); // (4-1)*50 = 150

  // Event multiplier: DOUBLE_POINTS
  const eventScore = calculateQuizScore({
    isCorrect: true,
    pointsBase: 800,
    timeLimitSec: 20,
    responseMs: 10000,
    currentStreak: 0,
    eventMultiplier: 2,
    eventKey: 'DOUBLE_POINTS',
  });

  assert.ok(eventScore.pointsAwarded >= 1600, 'Double points doubles total score');

  // Wrong answer resets streak
  const wrongScore = calculateQuizScore({
    isCorrect: false,
    pointsBase: 800,
    timeLimitSec: 20,
    responseMs: 5000,
    currentStreak: 5,
    eventMultiplier: 1,
  });

  assert.equal(wrongScore.pointsAwarded, 0);
  assert.equal(wrongScore.nextStreak, 0);
  assert.equal(wrongScore.usedShield, false);

  // Wrong answer with shield preserves streak
  const shieldScore = calculateQuizScore({
    isCorrect: false,
    pointsBase: 800,
    timeLimitSec: 20,
    responseMs: 5000,
    currentStreak: 5,
    eventMultiplier: 1,
    shieldActive: true,
  });

  assert.equal(shieldScore.pointsAwarded, 0);
  assert.equal(shieldScore.nextStreak, 5);
  assert.equal(shieldScore.usedShield, true);
});

test('4. computeHintEffect eliminates incorrect options and generates clues', () => {
  const options = [
    { id: 'opt_1', text: 'Opción 1' },
    { id: 'opt_2', text: 'Opción 2' },
    { id: 'opt_3', text: 'Opción 3' },
    { id: 'opt_4', text: 'Opción 4' },
  ];

  const hint5050 = computeHintEffect('MULTIPLE_CHOICE', options, { optionId: 'opt_2' });
  assert.equal(hint5050.eliminatedOptionIds.length, 2, 'Eliminates 2 wrong options');
  assert.equal(hint5050.eliminatedOptionIds.includes('opt_2'), false, 'Never eliminates the correct option');

  const shortClue = computeHintEffect('SHORT_ANSWER', [], { text: 'Cervantes' });
  assert.ok(shortClue.clueText.includes('Empieza por "C"'));
  assert.ok(shortClue.clueText.includes('9 caracteres'));
});
