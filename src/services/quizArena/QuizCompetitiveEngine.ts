import type {
  QuizArenaMode,
  QuizIntermissionLeaderboard,
  QuizIntermissionLeaderboardEntry,
  QuizNicknameRules,
  QuizQuestionDistributionOption,
  QuizQuestionOption,
  QuizQuestionOrder,
  QuizQuestionResultsSummary,
  QuizRoomConfig,
} from '../../types/quizArena.ts';

export const DEFAULT_NICKNAME_RULES: QuizNicknameRules = {
  minLength: 2,
  maxLength: 18,
};

export const DEFAULT_ROOM_CONFIG: QuizRoomConfig = {
  questionCountLimit: null,
  questionDurationSec: null,
  leaderboardDurationSec: 5,
  allowCustomNicknames: false,
  allowAnswerChange: false,
  questionOrder: 'ORIGINAL',
};

const RESERVED_IMPERSONATION_TOKENS = [
  'admin',
  'administrador',
  'administrator',
  'moderador',
  'moderator',
  'mod',
  'mystudent',
  'soporte',
  'support',
  'staff',
  'sistema',
  'system',
  'oficial',
  'official',
  'ceo',
  'owner',
];

const PROFANITY_TOKENS = [
  'puta',
  'puto',
  'mierda',
  'cabron',
  'gilipollas',
  'imbecil',
  'subnormal',
  'maricon',
  'zorra',
  'follar',
  'cojones',
  'verga',
  'pendejo',
  'joder',
  'hijoputa',
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'nigger',
  'faggot',
  'whore',
  'nazi',
  'hitler',
];

export function normalizeComparisonToken(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/[@$!]/g, (ch) => (ch === '@' ? 'a' : ch === '$' ? 's' : 'i'))
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeNicknameRaw(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFC')
    .replace(/<[^>]*>/g, '')
    .replace(/[<>]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface NicknameValidationResult {
  valid: boolean;
  cleaned: string | null;
  error?: string;
}

export function validateAndModerateNickname(
  raw: unknown,
  rules: QuizNicknameRules = DEFAULT_NICKNAME_RULES,
  existingRoomPlayers: Array<{
    userId: string;
    accountDisplayName: string;
    customNickname?: string | null;
  }> = [],
  selfUserId?: string
): NicknameValidationResult {
  const cleaned = sanitizeNicknameRaw(raw);
  if (!cleaned) {
    return { valid: true, cleaned: null };
  }

  const minLen = Math.max(2, rules.minLength || 2);
  const maxLen = Math.min(30, Math.max(minLen + 2, rules.maxLength || 18));

  if (cleaned.length < minLen) {
    return {
      valid: false,
      cleaned: null,
      error: `El apodo debe tener al menos ${minLen} caracteres.`,
    };
  }
  if (cleaned.length > maxLen) {
    return {
      valid: false,
      cleaned: null,
      error: `El apodo no puede superar los ${maxLen} caracteres.`,
    };
  }

  if (!/[\p{L}\p{N}]/u.test(cleaned)) {
    return {
      valid: false,
      cleaned: null,
      error: 'El apodo debe contener letras o números.',
    };
  }

  if (/https?:\/\/|www\./i.test(cleaned)) {
    return {
      valid: false,
      cleaned: null,
      error: 'No se permiten enlaces dentro del apodo.',
    };
  }

  const normalized = normalizeComparisonToken(cleaned);
  const compact = normalized.replace(/\s+/g, '');
  const words = normalized.split(' ').filter(Boolean);

  for (const reserved of RESERVED_IMPERSONATION_TOKENS) {
    if (words.includes(reserved) || compact === reserved) {
      return {
        valid: false,
        cleaned: null,
        error: 'Ese apodo utiliza un término reservado de administración o sistema.',
      };
    }
  }

  for (const bad of PROFANITY_TOKENS) {
    if (words.includes(bad) || (bad.length >= 4 && compact.includes(bad))) {
      return {
        valid: false,
        cleaned: null,
        error: 'El apodo contiene lenguaje no permitido en MyStudent.',
      };
    }
  }

  for (const other of existingRoomPlayers) {
    if (selfUserId && other.userId === selfUserId) continue;
    const otherNick = other.customNickname ? normalizeComparisonToken(other.customNickname) : '';
    const otherReal = normalizeComparisonToken(other.accountDisplayName || '');
    if ((otherNick && otherNick === normalized) || (otherReal && otherReal === normalized)) {
      return {
        valid: false,
        cleaned: null,
        error: 'Otro jugador de la sala ya está usando ese nombre o apodo.',
      };
    }
  }

  return { valid: true, cleaned };
}

export function sanitizeRoomConfig(
  raw: Record<string, unknown> | undefined | null,
  _mode?: QuizArenaMode | string,
  totalQuizQuestions?: number
): QuizRoomConfig {
  const src = raw || {};

  let questionCountLimit: number | null = null;
  if (src.questionCountLimit !== null && src.questionCountLimit !== undefined && src.questionCountLimit !== '') {
    const num = Math.round(Number(src.questionCountLimit));
    if (Number.isFinite(num) && num >= 1) {
      const cap = totalQuizQuestions && totalQuizQuestions > 0 ? totalQuizQuestions : 50;
      questionCountLimit = Math.max(1, Math.min(cap, num));
    }
  }

  let questionDurationSec: number | null = null;
  if (src.questionDurationSec !== null && src.questionDurationSec !== undefined && src.questionDurationSec !== '') {
    const num = Math.round(Number(src.questionDurationSec));
    if (Number.isFinite(num) && num >= 1) {
      questionDurationSec = Math.max(8, Math.min(90, num));
    }
  }

  const lbRaw = Number(src.leaderboardDurationSec);
  const leaderboardDurationSec = Number.isFinite(lbRaw)
    ? Math.max(3, Math.min(15, Math.round(lbRaw)))
    : DEFAULT_ROOM_CONFIG.leaderboardDurationSec;

  const questionOrder: QuizQuestionOrder =
    String(src.questionOrder || '').toUpperCase() === 'SHUFFLED' ? 'SHUFFLED' : 'ORIGINAL';

  return {
    questionCountLimit,
    questionDurationSec,
    leaderboardDurationSec,
    allowCustomNicknames: Boolean(src.allowCustomNicknames),
    allowAnswerChange: Boolean(src.allowAnswerChange),
    questionOrder,
  };
}

export function selectOrderedQuestions<T extends { id: string; position?: number }>(
  questions: T[],
  config: QuizRoomConfig,
  rng: () => number = Math.random
): T[] {
  const copy = [...questions];
  if (config.questionOrder === 'SHUFFLED') {
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
  } else {
    copy.sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0));
  }

  if (config.questionCountLimit && config.questionCountLimit > 0) {
    return copy.slice(0, Math.min(copy.length, config.questionCountLimit));
  }
  return copy;
}

export function isAnswerRevealPhase(phase: string | undefined | null): boolean {
  return (
    phase === 'ANSWER_REVEAL' ||
    phase === 'QUESTION_RESULTS' ||
    phase === 'LEADERBOARD' ||
    phase === 'NEXT_QUESTION' ||
    phase === 'PODIUM' ||
    phase === 'ENDED'
  );
}

export function buildQuestionDistributionStats(params: {
  roundIndex: number;
  questionType: string;
  options: QuizQuestionOption[];
  correctAnswer: Record<string, unknown>;
  answers: Array<{
    userId: string;
    answerJson: Record<string, unknown>;
    isCorrect: boolean;
  }>;
  totalEligiblePlayers: number;
}): QuizQuestionResultsSummary {
  const { roundIndex, questionType, options, correctAnswer, answers, totalEligiblePlayers } = params;
  const totalPlayers = Math.max(totalEligiblePlayers, answers.length);
  const answeredCount = answers.length;
  const correctCount = answers.filter((a) => a.isCorrect).length;
  const incorrectCount = answeredCount - correctCount;
  const unansweredCount = Math.max(0, totalPlayers - answeredCount);

  const type = String(questionType || 'MULTIPLE_CHOICE').toUpperCase();
  const distribution: QuizQuestionDistributionOption[] = [];

  if (type === 'SEQUENCE' || type === 'SHORT_ANSWER') {
    distribution.push(
      {
        optionId: '__correct',
        label: 'Respuestas correctas',
        count: correctCount,
        percentage: answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0,
        isCorrect: true,
      },
      {
        optionId: '__incorrect',
        label: 'Respuestas incorrectas',
        count: incorrectCount,
        percentage: answeredCount > 0 ? Math.round((incorrectCount / answeredCount) * 100) : 0,
        isCorrect: false,
      }
    );
  } else {
    const correctOptionId = String(correctAnswer?.optionId || '');
    const countMap = new Map<string, number>();
    for (const ans of answers) {
      const optId = String(ans.answerJson?.optionId || '');
      if (optId) {
        countMap.set(optId, (countMap.get(optId) || 0) + 1);
      }
    }
    for (const opt of options) {
      const cnt = countMap.get(opt.id) || 0;
      distribution.push({
        optionId: opt.id,
        label: opt.text,
        count: cnt,
        percentage: answeredCount > 0 ? Math.round((cnt / answeredCount) * 100) : 0,
        isCorrect: opt.id === correctOptionId,
      });
    }
  }

  return {
    roundIndex,
    totalPlayers,
    answeredCount,
    correctCount,
    incorrectCount,
    unansweredCount,
    distribution,
  };
}

export interface LeaderboardPlayerInput {
  userId: string;
  displayName: string;
  accountDisplayName: string;
  isCustomNickname: boolean;
  avatarId: string;
  avatarColor: string;
  avatarUrl: string | null;
  teamKey: 'NONE' | 'TEAM_A' | 'TEAM_B';
  score: number;
  correctCount: number;
  maxStreak: number;
  streak: number;
  status: string;
}

export function computeIntermissionLeaderboard(params: {
  roundIndex: number;
  totalRounds: number;
  players: LeaderboardPlayerInput[];
  previousRanks: Record<string, number>;
  roundPointsByUser: Record<string, number>;
  viewerUserId: string;
}): QuizIntermissionLeaderboard {
  const { roundIndex, totalRounds, players, previousRanks, roundPointsByUser, viewerUserId } = params;

  const sorted = [...players].sort(
    (a, b) =>
      b.score - a.score ||
      b.correctCount - a.correctCount ||
      b.maxStreak - a.maxStreak ||
      a.displayName.localeCompare(b.displayName, 'es')
  );

  // Competition rank preserving ties: 1, 1, 3
  const ranks: number[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].score === sorted[i - 1].score) {
      ranks.push(ranks[i - 1]);
    } else {
      ranks.push(i + 1);
    }
  }

  const leaderScore = sorted[0]?.score ?? 0;

  const entries: QuizIntermissionLeaderboardEntry[] = sorted.map((p, idx) => {
    const rank = ranks[idx];
    const prevRank = previousRanks[p.userId] ?? null;
    const rankDelta = prevRank !== null ? prevRank - rank : 0;

    // Closest competitor strictly ahead in score
    let aheadPlayer: LeaderboardPlayerInput | null = null;
    for (let j = idx - 1; j >= 0; j--) {
      if (sorted[j].score > p.score) {
        aheadPlayer = sorted[j];
        break;
      }
    }

    const gapToAhead = aheadPlayer ? Math.max(0, aheadPlayer.score - p.score) : 0;
    const gapToLeader = Math.max(0, leaderScore - p.score);

    return {
      userId: p.userId,
      displayName: p.displayName,
      accountDisplayName: p.accountDisplayName,
      isCustomNickname: p.isCustomNickname,
      avatarId: p.avatarId,
      avatarColor: p.avatarColor,
      avatarUrl: p.avatarUrl,
      teamKey: p.teamKey,
      rank,
      previousRank: prevRank,
      rankDelta,
      score: p.score,
      roundPoints: roundPointsByUser[p.userId] ?? 0,
      gapToAhead,
      aheadPlayerName: aheadPlayer ? aheadPlayer.displayName : null,
      gapToLeader,
      correctCount: p.correctCount,
      streak: p.streak,
      status: p.status,
    };
  });

  const me = entries.find((e) => e.userId === viewerUserId) || null;
  const tiedWithMe = me ? entries.filter((e) => e.rank === me.rank && e.userId !== me.userId) : [];
  const tiedAtMyRank = tiedWithMe.length > 0;

  let personalMessage = 'Sigue sumando puntos en la siguiente pregunta.';
  if (me) {
    if (tiedAtMyRank) {
      const otherName = tiedWithMe[0]?.displayName;
      personalMessage =
        tiedWithMe.length === 1 && otherName
          ? `Estás empatado en el ${me.rank}.º puesto con ${otherName}.`
          : `Estás empatado en el ${me.rank}.º puesto (${tiedWithMe.length + 1} jugadores).`;
    } else if (me.rank === 1) {
      const second = entries.find((e) => e.rank > 1);
      if (second && me.score > second.score) {
        const lead = me.score - second.score;
        personalMessage = `¡Vas 1.º! Estás liderando la partida con +${lead.toLocaleString('es-ES')} pts de ventaja.`;
      } else {
        personalMessage = '¡Vas 1.º! Estás liderando la partida.';
      }
    } else if (me.rankDelta >= 2) {
      personalMessage = `¡Gran remontada! Has subido ${me.rankDelta} posiciones hasta el ${me.rank}.º puesto${
        me.aheadPlayerName ? ` (a ${me.gapToAhead.toLocaleString('es-ES')} pts de ${me.aheadPlayerName})` : ''
      }.`;
    } else if (me.aheadPlayerName && me.gapToAhead > 0) {
      personalMessage = `Vas ${me.rank}.º, a ${me.gapToAhead.toLocaleString('es-ES')} puntos de ${me.aheadPlayerName}.`;
    } else if (me.rankDelta === 1) {
      personalMessage = `Has subido 1 posición hasta el ${me.rank}.º puesto.`;
    } else {
      personalMessage = `Ocupas el ${me.rank}.º puesto con ${me.score.toLocaleString('es-ES')} puntos.`;
    }
  }

  return {
    roundIndex,
    totalRounds,
    personalMessage,
    myRank: me?.rank ?? null,
    myScore: me?.score ?? 0,
    myRankDelta: me?.rankDelta ?? 0,
    tiedAtMyRank,
    entries,
  };
}
