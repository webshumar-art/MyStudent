export type RoundingMode = 'TWO_DECIMALS' | 'ONE_DECIMAL' | 'INTEGER' | 'NONE';
export type GradeType = 'NUMERIC' | 'PASS_FAIL' | 'QUALITATIVE';
export type ExamStatus = 'UPCOMING' | 'PENDING_GRADE' | 'GRADED' | 'CANCELLED';
export type ExamFollowupOutcome = 'SUBMITTED' | 'NO_GRADE_YET' | 'POSTPONED' | 'NOT_HELD';

export interface GradeInput {
  id: string;
  subjectId: string;
  categoryId?: string | null;
  examId?: string | null;
  term?: number | null;
  gradeType?: GradeType | string;
  gradeLabel?: string;
  countsTowardAverage?: boolean;
  assessmentName: string;
  score: number;
  maxScore: number;
  gradedAt: Date | string;
  comment?: string;
}

export interface GradingCategoryInput {
  id: string;
  subjectId: string;
  term: number;
  name: string;
  weightPct: number;
  orderIndex?: number;
}

export interface OfficialTermGradeInput {
  term: number;
  roundingMode?: RoundingMode | string;
  officialScore?: number | null;
  officialMaxScore?: number | null;
  officialLabel?: string;
  officialComment?: string;
  officialUpdatedAt?: Date | string | null;
  annualWeightsJson?: { t1: number; t2: number; t3: number };
}

export interface CategoryEvaluationBreakdown {
  categoryId: string;
  name: string;
  weightPct: number;
  gradesCount: number;
  averageOnTen: number | null;
  weightedContribution: number | null;
}

export interface TermEvaluationSummary {
  term: number;
  roundingMode: RoundingMode;
  gradesCount: number;
  countedGradesCount: number;
  hasCategories: boolean;
  totalConfiguredWeightPct: number;
  weightsValid: boolean;
  evaluatedWeightPct: number;
  categoryBreakdown: CategoryEvaluationBreakdown[];
  uncategorizedGradesCount: number;
  uncategorizedAverageOnTen: number | null;
  rawCalculatedAverage: number | null;
  calculatedAverage: number | null;
  calculationMethod: 'WEIGHTED' | 'SIMPLE' | 'NONE';
  officialGrade: {
    score: number | null;
    maxScore: number;
    scoreOnTen: number | null;
    label: string;
    comment: string;
    updatedAt: string | null;
  };
}

export interface AnnualEvaluationSummary {
  roundingMode: RoundingMode;
  annualWeights: { t1: number; t2: number; t3: number };
  weightsValid: boolean;
  terms: TermEvaluationSummary[];
  rawCalculatedAnnual: number | null;
  calculatedAnnual: number | null;
  evaluatedTermsCount: number;
  officialAnnualGrade: {
    score: number | null;
    maxScore: number;
    scoreOnTen: number | null;
    label: string;
    comment: string;
    updatedAt: string | null;
  };
  trendDelta: number | null;
}

export function normalizeRoundingMode(raw?: string | null): RoundingMode {
  if (raw === 'ONE_DECIMAL' || raw === 'INTEGER' || raw === 'NONE' || raw === 'TWO_DECIMALS') {
    return raw;
  }
  return 'TWO_DECIMALS';
}

export function applyRounding(value: number | null, mode: RoundingMode): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  switch (mode) {
    case 'INTEGER':
      return Math.round(value);
    case 'ONE_DECIMAL':
      return Math.round(value * 10) / 10;
    case 'TWO_DECIMALS':
      return Math.round(value * 100) / 100;
    case 'NONE':
    default:
      return Math.round(value * 10000) / 10000;
  }
}

export function normalizeGradeToTen(grade: Pick<GradeInput, 'score' | 'maxScore' | 'gradeType' | 'gradeLabel' | 'countsTowardAverage'>): number | null {
  if (grade.countsTowardAverage === false) return null;
  const max = Number(grade.maxScore);
  const score = Number(grade.score);
  if (!Number.isFinite(score) || !Number.isFinite(max) || max <= 0) {
    if (grade.gradeType === 'PASS_FAIL') {
      const lbl = (grade.gradeLabel || '').trim().toLowerCase();
      if (lbl === 'apto' || lbl === 'pass' || lbl === 'aprobado') return 10;
      if (lbl === 'no apto' || lbl === 'fail' || lbl === 'suspenso') return 0;
    }
    return null;
  }
  const normalized = (score / max) * 10;
  return Math.max(0, Math.min(10, normalized));
}

export function validateWeightsSum(weights: number[]): { total: number; valid: boolean } {
  const total = Math.round(weights.reduce((acc, w) => acc + (Number.isFinite(w) ? w : 0), 0) * 100) / 100;
  if (weights.length === 0) return { total: 0, valid: true };
  return { total, valid: Math.abs(total - 100) <= 0.05 };
}

export function inferTermFromDate(dateValue: Date | string | null | undefined): 1 | 2 | 3 {
  const d = dateValue ? new Date(dateValue) : new Date();
  if (isNaN(d.getTime())) return 1;
  const month = d.getMonth() + 1; // 1..12
  if (month >= 9 && month <= 12) return 1;
  if (month >= 1 && month <= 3) return 2;
  return 3;
}

export function computeTermEvaluation(params: {
  term: 1 | 2 | 3;
  grades: GradeInput[];
  categories: GradingCategoryInput[];
  officialConfig?: OfficialTermGradeInput | null;
}): TermEvaluationSummary {
  const roundingMode = normalizeRoundingMode(params.officialConfig?.roundingMode);
  const termGrades = params.grades.filter((g) => (g.term ? Number(g.term) === params.term : inferTermFromDate(g.gradedAt) === params.term));
  const countedGrades = termGrades.filter((g) => normalizeGradeToTen(g) !== null);
  const termCategories = [...params.categories]
    .filter((c) => Number(c.term) === params.term)
    .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

  const hasCategories = termCategories.length > 0;
  const weightCheck = validateWeightsSum(termCategories.map((c) => Number(c.weightPct)));

  const categoryBreakdown: CategoryEvaluationBreakdown[] = termCategories.map((cat) => {
    const catGrades = countedGrades.filter((g) => g.categoryId === cat.id);
    if (catGrades.length === 0) {
      return {
        categoryId: cat.id,
        name: cat.name,
        weightPct: Number(cat.weightPct),
        gradesCount: 0,
        averageOnTen: null,
        weightedContribution: null,
      };
    }
    const vals = catGrades.map((g) => normalizeGradeToTen(g)!);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const roundedAvg = applyRounding(avg, roundingMode);
    return {
      categoryId: cat.id,
      name: cat.name,
      weightPct: Number(cat.weightPct),
      gradesCount: catGrades.length,
      averageOnTen: roundedAvg,
      weightedContribution: Math.round(avg * (Number(cat.weightPct) / 100) * 1000) / 1000,
    };
  });

  const categorizedIds = new Set(termCategories.map((c) => c.id));
  const uncategorized = countedGrades.filter((g) => !g.categoryId || !categorizedIds.has(g.categoryId));
  const uncategorizedAverageOnTen =
    uncategorized.length > 0
      ? applyRounding(
          uncategorized.reduce((acc, g) => acc + normalizeGradeToTen(g)!, 0) / uncategorized.length,
          roundingMode
        )
      : null;

  let rawCalculatedAverage: number | null = null;
  let evaluatedWeightPct = 0;
  let calculationMethod: 'WEIGHTED' | 'SIMPLE' | 'NONE' = 'NONE';

  if (hasCategories) {
    let weightedSum = 0;
    for (const cat of categoryBreakdown) {
      if (cat.gradesCount > 0 && cat.averageOnTen !== null && cat.weightPct > 0) {
        const rawCatGrades = countedGrades.filter((g) => g.categoryId === cat.categoryId);
        const rawCatAvg =
          rawCatGrades.reduce((acc, g) => acc + normalizeGradeToTen(g)!, 0) / rawCatGrades.length;
        weightedSum += rawCatAvg * cat.weightPct;
        evaluatedWeightPct += cat.weightPct;
      }
    }
    if (evaluatedWeightPct > 0) {
      rawCalculatedAverage = weightedSum / evaluatedWeightPct;
      calculationMethod = 'WEIGHTED';
    } else if (countedGrades.length > 0) {
      rawCalculatedAverage =
        countedGrades.reduce((acc, g) => acc + normalizeGradeToTen(g)!, 0) / countedGrades.length;
      calculationMethod = 'SIMPLE';
    }
  } else if (countedGrades.length > 0) {
    rawCalculatedAverage =
      countedGrades.reduce((acc, g) => acc + normalizeGradeToTen(g)!, 0) / countedGrades.length;
    calculationMethod = 'SIMPLE';
  }

  const offScore =
    params.officialConfig?.officialScore !== undefined && params.officialConfig?.officialScore !== null
      ? Number(params.officialConfig.officialScore)
      : null;
  const offMax = Number(params.officialConfig?.officialMaxScore || 10) || 10;
  const offOnTen = offScore !== null && offMax > 0 ? applyRounding((offScore / offMax) * 10, roundingMode) : null;

  return {
    term: params.term,
    roundingMode,
    gradesCount: termGrades.length,
    countedGradesCount: countedGrades.length,
    hasCategories,
    totalConfiguredWeightPct: weightCheck.total,
    weightsValid: weightCheck.valid,
    evaluatedWeightPct: Math.round(evaluatedWeightPct * 100) / 100,
    categoryBreakdown,
    uncategorizedGradesCount: uncategorized.length,
    uncategorizedAverageOnTen,
    rawCalculatedAverage: rawCalculatedAverage !== null ? Math.round(rawCalculatedAverage * 10000) / 10000 : null,
    calculatedAverage: applyRounding(rawCalculatedAverage, roundingMode),
    calculationMethod,
    officialGrade: {
      score: offScore,
      maxScore: offMax,
      scoreOnTen: offOnTen,
      label: params.officialConfig?.officialLabel || '',
      comment: params.officialConfig?.officialComment || '',
      updatedAt: params.officialConfig?.officialUpdatedAt
        ? new Date(params.officialConfig.officialUpdatedAt).toISOString()
        : null,
    },
  };
}

export function computeAnnualEvaluation(params: {
  grades: GradeInput[];
  categories: GradingCategoryInput[];
  termConfigs: OfficialTermGradeInput[];
}): AnnualEvaluationSummary {
  const configByTerm = new Map<number, OfficialTermGradeInput>();
  for (const cfg of params.termConfigs) {
    configByTerm.set(Number(cfg.term), cfg);
  }
  const annualCfg = configByTerm.get(0);
  const roundingMode = normalizeRoundingMode(annualCfg?.roundingMode);
  const rawWeights = annualCfg?.annualWeightsJson || { t1: 33.34, t2: 33.33, t3: 33.33 };
  const weights = {
    t1: Number(rawWeights.t1 ?? 33.34),
    t2: Number(rawWeights.t2 ?? 33.33),
    t3: Number(rawWeights.t3 ?? 33.33),
  };
  const annualWeightCheck = validateWeightsSum([weights.t1, weights.t2, weights.t3]);

  const terms = ([1, 2, 3] as const).map((t) =>
    computeTermEvaluation({
      term: t,
      grades: params.grades,
      categories: params.categories,
      officialConfig: configByTerm.get(t) || null,
    })
  );

  const termWeightList = [weights.t1, weights.t2, weights.t3];
  let weightedSum = 0;
  let activeWeight = 0;
  const evaluatedTerms: number[] = [];

  terms.forEach((termSummary, idx) => {
    const val = termSummary.rawCalculatedAverage;
    const w = termWeightList[idx];
    if (val !== null && w > 0) {
      weightedSum += val * w;
      activeWeight += w;
      evaluatedTerms.push(val);
    }
  });

  const rawCalculatedAnnual = activeWeight > 0 ? weightedSum / activeWeight : null;
  const calculatedAnnual = applyRounding(rawCalculatedAnnual, roundingMode);

  let trendDelta: number | null = null;
  const withAvg = terms.filter((t) => t.calculatedAverage !== null);
  if (withAvg.length >= 2) {
    const first = withAvg[0].calculatedAverage!;
    const last = withAvg[withAvg.length - 1].calculatedAverage!;
    trendDelta = Math.round((last - first) * 100) / 100;
  }

  const offScore =
    annualCfg?.officialScore !== undefined && annualCfg?.officialScore !== null
      ? Number(annualCfg.officialScore)
      : null;
  const offMax = Number(annualCfg?.officialMaxScore || 10) || 10;
  const offOnTen = offScore !== null && offMax > 0 ? applyRounding((offScore / offMax) * 10, roundingMode) : null;

  return {
    roundingMode,
    annualWeights: weights,
    weightsValid: annualWeightCheck.valid,
    terms,
    rawCalculatedAnnual: rawCalculatedAnnual !== null ? Math.round(rawCalculatedAnnual * 10000) / 10000 : null,
    calculatedAnnual,
    evaluatedTermsCount: evaluatedTerms.length,
    officialAnnualGrade: {
      score: offScore,
      maxScore: offMax,
      scoreOnTen: offOnTen,
      label: annualCfg?.officialLabel || '',
      comment: annualCfg?.officialComment || '',
      updatedAt: annualCfg?.officialUpdatedAt ? new Date(annualCfg.officialUpdatedAt).toISOString() : null,
    },
    trendDelta,
  };
}

export function getExamScheduledTimestamp(exam: {
  examDate: Date | string;
  startTime?: string | null;
  endTime?: string | null;
  examTime?: string | null;
}): Date | null {
  const base = new Date(exam.examDate);
  if (isNaN(base.getTime())) return null;

  const targetTime = (exam.endTime || exam.startTime || exam.examTime || '').trim();
  if (/^\d{2}:\d{2}/.test(targetTime)) {
    const [hh, mm] = targetTime.split(':').map(Number);
    if (Number.isInteger(hh) && Number.isInteger(mm)) {
      const combined = new Date(base);
      combined.setHours(hh, mm, 0, 0);
      return combined;
    }
  }
  return base;
}

export function deriveExamEffectiveStatus(
  exam: {
    status?: string | null;
    linkedGradeId?: string | null;
    gradePromptOutcome?: string | null;
    examDate: Date | string;
    startTime?: string | null;
    endTime?: string | null;
    examTime?: string | null;
  },
  now: Date = new Date()
): ExamStatus {
  if (exam.status === 'CANCELLED' || exam.gradePromptOutcome === 'NOT_HELD') {
    return 'CANCELLED';
  }
  if (exam.linkedGradeId || exam.status === 'GRADED' || exam.gradePromptOutcome === 'SUBMITTED') {
    return 'GRADED';
  }
  const scheduled = getExamScheduledTimestamp(exam);
  if (scheduled && scheduled.getTime() <= now.getTime()) {
    return 'PENDING_GRADE';
  }
  return 'UPCOMING';
}

export function isExamPendingFollowup(
  exam: {
    status?: string | null;
    linkedGradeId?: string | null;
    gradePromptOutcome?: string | null;
    gradePromptPostponedUntil?: Date | string | null;
    examDate: Date | string;
    startTime?: string | null;
    endTime?: string | null;
    examTime?: string | null;
  },
  now: Date = new Date()
): boolean {
  const effective = deriveExamEffectiveStatus(exam, now);
  if (effective !== 'PENDING_GRADE') return false;
  if (exam.gradePromptPostponedUntil) {
    const postponedUntil = new Date(exam.gradePromptPostponedUntil);
    if (!isNaN(postponedUntil.getTime()) && postponedUntil.getTime() > now.getTime()) {
      return false;
    }
  }
  return true;
}
