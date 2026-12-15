import type {
  QuizArenaMode,
  QuizDifficulty,
  QuizEventKey,
  QuizPowerupKey,
  QuizQuestionOption,
  QuizQuestionPublic,
  QuizQuestionType,
} from '../../types/quizArena.ts';

export function normalizeShortAnswer(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s.,/-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateQuestionAnswer(
  questionType: QuizQuestionType | string,
  correctAnswerJson: Record<string, unknown>,
  submitted: Record<string, unknown>
): boolean {
  const type = String(questionType || 'MULTIPLE_CHOICE').toUpperCase();

  if (type === 'SEQUENCE') {
    const expected = Array.isArray(correctAnswerJson.order)
      ? correctAnswerJson.order.map((x) => String(x))
      : [];
    const actual = Array.isArray(submitted.order)
      ? submitted.order.map((x) => String(x))
      : [];
    if (expected.length === 0 || expected.length !== actual.length) return false;
    return expected.every((val, idx) => val === actual[idx]);
  }

  if (type === 'SHORT_ANSWER') {
    const actualNorm = normalizeShortAnswer(submitted.text ?? submitted.value ?? '');
    if (!actualNorm) return false;
    const acceptedRaw = Array.isArray(correctAnswerJson.accepted)
      ? correctAnswerJson.accepted
      : correctAnswerJson.text
      ? [correctAnswerJson.text]
      : [];
    const acceptedSet = acceptedRaw.map((item) => normalizeShortAnswer(item)).filter(Boolean);
    return acceptedSet.includes(actualNorm);
  }

  // MULTIPLE_CHOICE | TRUE_FALSE | IMAGE_QUIZ | MEMORY | OBSERVATION
  const expectedId = String(correctAnswerJson.optionId ?? '').trim();
  const actualId = String(submitted.optionId ?? '').trim();
  if (!expectedId || !actualId) return false;
  return expectedId === actualId;
}

export interface ScoreCalculationInput {
  isCorrect: boolean;
  pointsBase: number;
  timeLimitSec: number;
  responseMs: number;
  currentStreak: number;
  eventMultiplier: number;
  eventKey?: QuizEventKey | string | null;
  shieldActive?: boolean;
}

export interface ScoreCalculationOutput {
  pointsAwarded: number;
  speedBonus: number;
  streakBonus: number;
  nextStreak: number;
  usedShield: boolean;
}

export function calculateQuizScore(input: ScoreCalculationInput): ScoreCalculationOutput {
  const base = Math.max(200, Math.min(2000, Math.round(input.pointsBase || 800)));
  const limitMs = Math.max(5000, (input.timeLimitSec || 20) * 1000);
  const clampedMs = Math.max(0, Math.min(limitMs, input.responseMs || 0));

  if (!input.isCorrect) {
    if (input.shieldActive) {
      return {
        pointsAwarded: 0,
        speedBonus: 0,
        streakBonus: 0,
        nextStreak: input.currentStreak,
        usedShield: true,
      };
    }
    return {
      pointsAwarded: 0,
      speedBonus: 0,
      streakBonus: 0,
      nextStreak: 0,
      usedShield: false,
    };
  }

  const nextStreak = input.currentStreak + 1;
  const remainingRatio = Math.max(0, Math.min(1, (limitMs - clampedMs) / limitMs));
  const speedBonus = Math.round(remainingRatio * 400);
  const streakBonus = Math.min(200, Math.max(0, (nextStreak - 1) * 50));

  const mult = Number.isFinite(input.eventMultiplier) && input.eventMultiplier > 0 ? input.eventMultiplier : 1;
  let total = Math.round((base + speedBonus + streakBonus) * mult);

  if (input.eventKey === 'MYSTERY_QUESTION') {
    total += 350;
  } else if (input.eventKey === 'PERFECT_STREAK' && nextStreak >= 2) {
    total += 250;
  }

  return {
    pointsAwarded: Math.max(0, total),
    speedBonus,
    streakBonus,
    nextStreak,
    usedShield: false,
  };
}

export function computeHintEffect(
  questionType: QuizQuestionType | string,
  options: QuizQuestionOption[],
  correctAnswer: Record<string, unknown>
): { eliminatedOptionIds: string[]; clueText: string } {
  const type = String(questionType || 'MULTIPLE_CHOICE').toUpperCase();

  if (type === 'SHORT_ANSWER') {
    const accepted = Array.isArray(correctAnswer.accepted)
      ? String(correctAnswer.accepted[0] || '')
      : String(correctAnswer.text || '');
    const clean = accepted.trim();
    if (!clean) return { eliminatedOptionIds: [], clueText: 'Revisa los términos clave.' };
    return {
      eliminatedOptionIds: [],
      clueText: `Empieza por "${clean.slice(0, 1).toUpperCase()}" y tiene ${clean.length} caracteres.`,
    };
  }

  if (type === 'SEQUENCE') {
    const order = Array.isArray(correctAnswer.order) ? correctAnswer.order.map(String) : [];
    const firstId = order[0];
    const firstOpt = options.find((o) => o.id === firstId);
    return {
      eliminatedOptionIds: [],
      clueText: firstOpt ? `El primer elemento es "${firstOpt.text}".` : 'Ordena desde el valor inicial.',
    };
  }

  const correctId = String(correctAnswer.optionId || '');
  const wrongIds = options.filter((o) => o.id !== correctId).map((o) => o.id);
  const removeCount = wrongIds.length >= 3 ? 2 : wrongIds.length >= 2 ? 1 : 0;
  return {
    eliminatedOptionIds: wrongIds.slice(0, removeCount),
    clueText: removeCount > 0 ? `Se descartaron ${removeCount} opciones incorrectas.` : 'Fíjate bien en el enunciado.',
  };
}

export function selectEventForRound(params: {
  mode: QuizArenaMode | string;
  roundIndex: number;
  totalRounds: number;
  autoEventsEnabled: boolean;
}): QuizEventKey | null {
  if (!params.autoEventsEnabled) return null;
  const { mode, roundIndex, totalRounds } = params;

  if (totalRounds >= 3 && roundIndex === totalRounds - 1) {
    return 'FINAL_SHOWDOWN';
  }

  if (mode === 'TEAM_BATTLE' && roundIndex > 0 && roundIndex % 3 === 2) {
    return 'TEAM_CHALLENGE';
  }

  if (mode === 'RANDOM_SHOW') {
    const rotation: QuizEventKey[] = [
      'DOUBLE_POINTS',
      'SPEED_ROUND',
      'MYSTERY_QUESTION',
      'PERFECT_STREAK',
      'MEMORY_FLASH',
      'OBSERVATION_CHALLENGE',
    ];
    return rotation[roundIndex % rotation.length];
  }

  if (roundIndex === 2) return 'DOUBLE_POINTS';
  if (roundIndex === 4) return 'SPEED_ROUND';
  if (roundIndex === 6) return 'PERFECT_STREAK';
  return null;
}

export function getEffectiveModeForRound(mode: QuizArenaMode | string, roundIndex: number): QuizArenaMode {
  if (mode !== 'RANDOM_SHOW') {
    const allowed: QuizArenaMode[] = [
      'QUIZ_CLASSIC',
      'QUIZ_RACE',
      'TEAM_BATTLE',
      'SURVIVAL_QUIZ',
      'RANDOM_SHOW',
    ];
    return allowed.includes(mode as QuizArenaMode) ? (mode as QuizArenaMode) : 'QUIZ_CLASSIC';
  }
  const pool: QuizArenaMode[] = ['QUIZ_CLASSIC', 'QUIZ_RACE', 'SURVIVAL_QUIZ', 'QUIZ_CLASSIC'];
  return pool[roundIndex % pool.length];
}

export function sanitizeQuestionForClient(
  q: {
    id: string;
    position: number;
    questionType: string;
    prompt: string;
    imageUrl: string | null;
    optionsJson: QuizQuestionOption[];
    revealMs: number;
    timeLimitSec: number;
    difficulty: string;
    pointsBase: number;
    explanation: string;
    correctAnswerJson: Record<string, unknown>;
  },
  revealAnswers: boolean
): QuizQuestionPublic {
  return {
    id: q.id,
    position: q.position,
    questionType: (q.questionType as QuizQuestionType) || 'MULTIPLE_CHOICE',
    prompt: q.prompt,
    imageUrl: q.imageUrl,
    options: Array.isArray(q.optionsJson) ? q.optionsJson : [],
    revealMs: q.revealMs ?? 3500,
    timeLimitSec: q.timeLimitSec ?? 20,
    difficulty: (q.difficulty as QuizDifficulty) || 'MEDIUM',
    pointsBase: q.pointsBase ?? 800,
    ...(revealAnswers
      ? {
          explanation: q.explanation || '',
          correctAnswer: q.correctAnswerJson || {},
        }
      : {}),
  };
}

export const POWERUP_LIMITS: Record<QuizPowerupKey, number> = {
  HINT: 1,
  SECOND_CHANCE: 1,
  DOUBLE_XP: 1,
  SHIELD: 1,
};

export function generateQuizRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}
