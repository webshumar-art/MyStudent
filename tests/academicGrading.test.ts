import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRounding,
  computeAnnualEvaluation,
  computeTermEvaluation,
  deriveExamEffectiveStatus,
  isExamPendingFollowup,
  validateWeightsSum,
} from '../src/services/academic/GradingService.ts';

test('1. validateWeightsSum verifies 100% category weight rules', () => {
  assert.deepEqual(validateWeightsSum([60, 25, 15]), { total: 100, valid: true });
  assert.deepEqual(validateWeightsSum([33.34, 33.33, 33.33]), { total: 100, valid: true });
  assert.equal(validateWeightsSum([60, 20]).valid, false);
  assert.deepEqual(validateWeightsSum([]), { total: 0, valid: true });
});

test('2. applyRounding handles TWO_DECIMALS, ONE_DECIMAL, INTEGER, and NONE accurately', () => {
  assert.equal(applyRounding(7.6667, 'TWO_DECIMALS'), 7.67);
  assert.equal(applyRounding(7.6667, 'ONE_DECIMAL'), 7.7);
  assert.equal(applyRounding(7.6667, 'INTEGER'), 8);
  assert.equal(applyRounding(7.6667, 'NONE'), 7.6667);
  assert.equal(applyRounding(null, 'TWO_DECIMALS'), null);
});

test('3. computeTermEvaluation computes proportional weighted average and isolates official manual grade', () => {
  const categories = [
    { id: 'c1', subjectId: 's1', term: 1, name: 'Exámenes', weightPct: 70, orderIndex: 0 },
    { id: 'c2', subjectId: 's1', term: 1, name: 'Prácticas', weightPct: 30, orderIndex: 1 },
  ];
  const grades = [
    {
      id: 'g1',
      subjectId: 's1',
      categoryId: 'c1',
      term: 1,
      assessmentName: 'Parcial 1',
      score: 8,
      maxScore: 10,
      gradedAt: '2026-10-15',
    },
    {
      id: 'g2',
      subjectId: 's1',
      categoryId: 'c2',
      term: 1,
      assessmentName: 'Laboratorio',
      score: 9,
      maxScore: 10,
      gradedAt: '2026-10-20',
    },
    {
      id: 'g3',
      subjectId: 's1',
      categoryId: 'c1',
      term: 1,
      assessmentName: 'Simulacro informativo',
      score: 4,
      maxScore: 10,
      countsTowardAverage: false,
      gradedAt: '2026-10-22',
    },
  ];

  const summary = computeTermEvaluation({
    term: 1,
    grades,
    categories,
    officialConfig: {
      term: 1,
      roundingMode: 'ONE_DECIMAL',
      officialScore: 9,
      officialMaxScore: 10,
      officialLabel: 'Sobresaliente',
    },
  });

  // 8 * 0.70 + 9 * 0.30 = 5.6 + 2.7 = 8.3 (g3 excluded because countsTowardAverage === false)
  assert.equal(summary.calculationMethod, 'WEIGHTED');
  assert.equal(summary.calculatedAverage, 8.3);
  assert.equal(summary.countedGradesCount, 2);
  // Official manual grade remains strictly isolated from calculated average
  assert.equal(summary.officialGrade.score, 9);
  assert.equal(summary.officialGrade.scoreOnTen, 9);
  assert.equal(summary.officialGrade.label, 'Sobresaliente');
});

test('4. computeAnnualEvaluation calculates weighted annual average and term-to-term trend delta', () => {
  const summary = computeAnnualEvaluation({
    grades: [
      { id: 'g1', subjectId: 's1', term: 1, assessmentName: 'T1', score: 6, maxScore: 10, gradedAt: '2025-11-10' },
      { id: 'g2', subjectId: 's1', term: 2, assessmentName: 'T2', score: 8, maxScore: 10, gradedAt: '2026-02-15' },
      { id: 'g3', subjectId: 's1', term: 3, assessmentName: 'T3', score: 9, maxScore: 10, gradedAt: '2026-05-20' },
    ],
    categories: [],
    termConfigs: [
      { term: 0, roundingMode: 'TWO_DECIMALS', annualWeightsJson: { t1: 20, t2: 30, t3: 50 } },
    ],
  });

  // 6 * 0.2 + 8 * 0.3 + 9 * 0.5 = 1.2 + 2.4 + 4.5 = 8.1
  assert.equal(summary.calculatedAnnual, 8.1);
  assert.equal(summary.evaluatedTermsCount, 3);
  assert.equal(summary.trendDelta, 3); // 9 - 6
});

test('5. past ungraded exams NEVER auto-complete; they remain PENDING_GRADE until graded or cancelled', () => {
  const now = new Date('2026-05-15T16:00:00Z');

  const pastExam = {
    status: 'UPCOMING',
    linkedGradeId: null,
    gradePromptOutcome: null,
    examDate: '2026-05-10T09:00:00Z',
    startTime: '09:00',
    endTime: '10:30',
  };
  assert.equal(deriveExamEffectiveStatus(pastExam, now), 'PENDING_GRADE');
  assert.equal(isExamPendingFollowup(pastExam, now), true);

  const postponedExam = {
    ...pastExam,
    gradePromptOutcome: 'POSTPONED',
    gradePromptPostponedUntil: '2026-05-16T09:00:00Z',
  };
  assert.equal(deriveExamEffectiveStatus(postponedExam, now), 'PENDING_GRADE');
  assert.equal(isExamPendingFollowup(postponedExam, now), false);

  const gradedExam = {
    ...pastExam,
    linkedGradeId: 'grade-123',
    status: 'GRADED',
  };
  assert.equal(deriveExamEffectiveStatus(gradedExam, now), 'GRADED');
  assert.equal(isExamPendingFollowup(gradedExam, now), false);

  const cancelledExam = {
    ...pastExam,
    status: 'CANCELLED',
    gradePromptOutcome: 'NOT_HELD',
  };
  assert.equal(deriveExamEffectiveStatus(cancelledExam, now), 'CANCELLED');
  assert.equal(isExamPendingFollowup(cancelledExam, now), false);
});
