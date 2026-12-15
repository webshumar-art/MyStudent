import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Eye,
  HelpCircle,
  Lightbulb,
  Sparkles,
  Timer,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  QuizArenaEventInfo,
  QuizQuestionOption,
  QuizQuestionPublic,
  QuizQuestionType,
} from '../../types/quizArena.ts';

interface QuizQuestionRendererProps {
  question: QuizQuestionPublic;
  phase: string;
  timeRemainingSec: number;
  timeLimitSec: number;
  isAnswered: boolean;
  selectedAnswer: Record<string, unknown> | null;
  myResult?: {
    isCorrect: boolean;
    pointsAwarded: number;
    speedBonus: number;
    streakBonus: number;
  } | null;
  eliminatedOptionIds?: string[];
  hintClue?: string | null;
  activeEvent?: QuizArenaEventInfo | null;
  disabled?: boolean;
  onSelectAnswer: (answer: Record<string, unknown>) => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export const QuizQuestionRenderer: React.FC<QuizQuestionRendererProps> = ({
  question,
  phase,
  timeRemainingSec,
  timeLimitSec,
  isAnswered,
  selectedAnswer,
  myResult,
  eliminatedOptionIds = [],
  hintClue = null,
  activeEvent = null,
  disabled = false,
  onSelectAnswer,
}) => {
  const isReveal = phase === 'REVEAL';
  const isLocked = isAnswered || isReveal || disabled;

  // Sequence state
  const [sequenceOrder, setSequenceOrder] = useState<QuizQuestionOption[]>([]);
  // Short answer state
  const [shortAnswerText, setShortAnswerText] = useState('');
  // Memory flash state
  const [memoryFlashRevealed, setMemoryFlashRevealed] = useState(true);

  // Initialize sequence order
  useEffect(() => {
    if (question.questionType === 'SEQUENCE') {
      const initial = [...question.options];
      setSequenceOrder(initial);
    } else {
      setSequenceOrder([]);
    }
    setShortAnswerText('');
    setMemoryFlashRevealed(true);
  }, [question.id, question.questionType]);

  // Handle memory flash hide timer
  useEffect(() => {
    if (question.questionType === 'MEMORY') {
      const flashSec = Math.max(2, Math.min(6, Math.round((question.revealMs || 3500) / 1000)));
      const timer = setTimeout(() => {
        setMemoryFlashRevealed(false);
      }, flashSec * 1000);
      return () => clearTimeout(timer);
    }
  }, [question.id, question.questionType, question.revealMs]);

  // Keyboard shortcut listener (1-4 or A-D for multiple choice)
  useEffect(() => {
    if (isLocked) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (['MULTIPLE_CHOICE', 'TRUE_FALSE', 'IMAGE_QUIZ', 'OBSERVATION', 'MEMORY'].includes(question.questionType)) {
        let index = -1;
        if (e.key === '1' || e.key.toUpperCase() === 'A') index = 0;
        if (e.key === '2' || e.key.toUpperCase() === 'B') index = 1;
        if (e.key === '3' || e.key.toUpperCase() === 'C') index = 2;
        if (e.key === '4' || e.key.toUpperCase() === 'D') index = 3;

        if (index >= 0 && index < question.options.length) {
          const opt = question.options[index];
          if (!eliminatedOptionIds.includes(opt.id)) {
            onSelectAnswer({ optionId: opt.id });
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLocked, question.options, question.questionType, eliminatedOptionIds, onSelectAnswer]);

  // Progress percentage
  const timePercent = useMemo(() => {
    const total = Math.max(1, timeLimitSec);
    const left = Math.max(0, Math.min(total, timeRemainingSec));
    return (left / total) * 100;
  }, [timeRemainingSec, timeLimitSec]);

  // Timer color
  const timerColorClass = useMemo(() => {
    if (timePercent > 50) return 'from-emerald-500 to-teal-400';
    if (timePercent > 20) return 'from-amber-500 to-yellow-400';
    return 'from-rose-500 to-red-500 animate-pulse';
  }, [timePercent]);

  // Sequence handlers
  const moveSequenceItem = (fromIdx: number, toIdx: number) => {
    if (isLocked || toIdx < 0 || toIdx >= sequenceOrder.length) return;
    const updated = [...sequenceOrder];
    const [moved] = updated.splice(fromIdx, 1);
    updated.splice(toIdx, 0, moved);
    setSequenceOrder(updated);
  };

  const handleConfirmSequence = () => {
    if (isLocked) return;
    const order = sequenceOrder.map((o) => o.id);
    onSelectAnswer({ order });
  };

  const handleConfirmShortAnswer = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked || !shortAnswerText.trim()) return;
    onSelectAnswer({ text: shortAnswerText.trim() });
  };

  const selectedOptionId = (selectedAnswer?.optionId as string) || '';

  return (
    <div className="w-full max-w-3xl mx-auto flex flex-col gap-6 select-none">
      {/* Top Timer Bar & Active Event Banner */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-mono">
              <Timer className="w-3.5 h-3.5 text-indigo-500" />
              {timeRemainingSec.toFixed(1)}s
            </span>
            <span className="text-slate-400 dark:text-slate-500">·</span>
            <span className="uppercase tracking-wider font-mono">
              {question.questionType.replace('_', ' ')}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {activeEvent && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-xs font-medium">
                <Zap className="w-3 h-3 text-amber-500 fill-amber-500" />
                {activeEvent.name} ({activeEvent.multiplier}x)
              </span>
            )}
            <span className="font-mono text-indigo-600 dark:text-indigo-400 font-semibold">
              +{question.pointsBase} pts
            </span>
          </div>
        </div>

        {/* Progress bar */}
        <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden shadow-inner">
          <div
            className={`h-full bg-gradient-to-r ${timerColorClass} transition-all duration-300 ease-linear rounded-full`}
            style={{ width: `${timePercent}%` }}
          />
        </div>
      </div>

      {/* Question Prompt Card */}
      <div className="relative rounded-2xl p-6 sm:p-8 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-xl flex flex-col gap-4 text-center">
        {hintClue && (
          <div className="inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs font-medium self-center animate-fade-in">
            <Lightbulb className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
            <span>Pista: {hintClue}</span>
          </div>
        )}

        <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-snug tracking-tight">
          {question.prompt}
        </h2>

        {/* Optional Image or Diagram */}
        {question.imageUrl && (
          <div className="mt-2 flex justify-center">
            {question.imageUrl.startsWith('data:image/svg') || question.imageUrl.startsWith('<svg') ? (
              <div
                className="max-w-md w-full max-h-56 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 flex items-center justify-center overflow-hidden"
                dangerouslySetInnerHTML={{
                  __html: question.imageUrl.startsWith('<svg')
                    ? question.imageUrl
                    : decodeURIComponent(question.imageUrl.replace('data:image/svg+xml;utf8,', '')),
                }}
              />
            ) : (
              <img
                src={question.imageUrl}
                alt="Diagrama de la pregunta"
                className="max-h-56 rounded-xl object-contain border border-slate-200 dark:border-slate-700/60 shadow-md"
              />
            )}
          </div>
        )}

        {/* Memory Flash Banner */}
        {question.questionType === 'MEMORY' && memoryFlashRevealed && (
          <div className="mt-3 p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200 text-sm flex items-center justify-center gap-3 animate-pulse">
            <Eye className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <span className="font-semibold">¡MEMORIZA LA RESPUESTA RÁPIDAMENTE! Se ocultará en segundos...</span>
          </div>
        )}
      </div>

      {/* Answer Area by Question Type */}
      <div className="w-full">
        {/* 1 & 3: MULTIPLE_CHOICE / IMAGE_QUIZ / OBSERVATION / MEMORY */}
        {['MULTIPLE_CHOICE', 'IMAGE_QUIZ', 'OBSERVATION', 'MEMORY'].includes(question.questionType) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {question.options.map((opt, idx) => {
              const isEliminated = eliminatedOptionIds.includes(opt.id);
              const isSelected = selectedOptionId === opt.id;
              const isCorrectOption =
                isReveal &&
                question.correctAnswer &&
                String(question.correctAnswer.optionId) === opt.id;
              const isWrongSelected = isReveal && isSelected && !isCorrectOption;

              let buttonStyle =
                'bg-white/80 dark:bg-slate-900/80 border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:border-indigo-400 dark:hover:border-indigo-500 shadow-sm';

              if (isSelected && !isReveal) {
                buttonStyle =
                  'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-500 dark:border-indigo-400 text-indigo-950 dark:text-white ring-2 ring-indigo-500/30';
              } else if (isCorrectOption) {
                buttonStyle =
                  'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-500 dark:border-emerald-400 text-emerald-900 dark:text-emerald-100 ring-2 ring-emerald-500/40';
              } else if (isWrongSelected) {
                buttonStyle =
                  'bg-rose-50 dark:bg-rose-950/70 border-rose-500 dark:border-rose-400 text-rose-900 dark:text-rose-100 ring-2 ring-rose-500/40';
              } else if (isEliminated) {
                buttonStyle =
                  'opacity-30 line-through bg-slate-100 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-400 cursor-not-allowed';
              }

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isLocked || isEliminated}
                  onClick={() => onSelectAnswer({ optionId: opt.id })}
                  className={`relative flex items-center gap-3.5 p-4 rounded-2xl border text-left transition-all duration-200 ${buttonStyle} group focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500`}
                >
                  <span
                    className={`w-8 h-8 shrink-0 rounded-xl flex items-center justify-center font-bold text-sm font-mono transition-colors ${
                      isCorrectOption
                        ? 'bg-emerald-500 text-white'
                        : isWrongSelected
                        ? 'bg-rose-500 text-white'
                        : isSelected
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 group-hover:bg-indigo-100 dark:group-hover:bg-indigo-900/50 group-hover:text-indigo-600'
                    }`}
                  >
                    {isCorrectOption ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : isWrongSelected ? (
                      <XCircle className="w-4 h-4" />
                    ) : (
                      OPTION_LETTERS[idx] || idx + 1
                    )}
                  </span>

                  <span className="flex-1 font-medium text-sm sm:text-base leading-snug">
                    {opt.text}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* 2: TRUE_FALSE */}
        {question.questionType === 'TRUE_FALSE' && (
          <div className="grid grid-cols-2 gap-4">
            {question.options.map((opt) => {
              const isTrue =
                opt.text.toLowerCase().includes('verdadero') ||
                opt.id.toLowerCase().includes('true');
              const isSelected = selectedOptionId === opt.id;
              const isCorrectOption =
                isReveal &&
                question.correctAnswer &&
                String(question.correctAnswer.optionId) === opt.id;
              const isWrongSelected = isReveal && isSelected && !isCorrectOption;

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isLocked}
                  onClick={() => onSelectAnswer({ optionId: opt.id })}
                  className={`flex flex-col items-center justify-center gap-3 p-6 sm:p-8 rounded-2xl border transition-all duration-200 text-center ${
                    isCorrectOption
                      ? 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-500 text-emerald-900 dark:text-emerald-100 ring-4 ring-emerald-500/20'
                      : isWrongSelected
                      ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-500 text-rose-900 dark:text-rose-100 ring-4 ring-rose-500/20'
                      : isSelected
                      ? isTrue
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-900 dark:text-emerald-100 ring-2 ring-emerald-500'
                        : 'bg-rose-50 dark:bg-rose-950/50 border-rose-500 text-rose-900 dark:text-rose-100 ring-2 ring-rose-500'
                      : isTrue
                      ? 'bg-white/80 dark:bg-slate-900/80 border-slate-200 dark:border-slate-800 text-emerald-700 dark:text-emerald-400 hover:border-emerald-400 hover:bg-emerald-50/30'
                      : 'bg-white/80 dark:bg-slate-900/80 border-slate-200 dark:border-slate-800 text-rose-700 dark:text-rose-400 hover:border-rose-400 hover:bg-rose-50/30'
                  }`}
                >
                  <div
                    className={`w-14 h-14 rounded-2xl flex items-center justify-center text-white ${
                      isTrue ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  >
                    {isTrue ? (
                      <CheckCircle2 className="w-8 h-8" />
                    ) : (
                      <XCircle className="w-8 h-8" />
                    )}
                  </div>
                  <span className="font-bold text-lg sm:text-xl">{opt.text}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* 4: SEQUENCE */}
        {question.questionType === 'SEQUENCE' && (
          <div className="flex flex-col gap-3">
            <div className="text-xs text-slate-500 dark:text-slate-400 text-center font-medium">
              Ordena los elementos cronológica o lógicamente de arriba hacia abajo:
            </div>

            <div className="flex flex-col gap-2">
              {sequenceOrder.map((opt, idx) => (
                <div
                  key={opt.id}
                  className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 shadow-sm transition-all"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 font-mono font-bold text-xs flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <span className="font-medium text-sm text-slate-800 dark:text-slate-200">
                      {opt.text}
                    </span>
                  </div>

                  {!isLocked && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveSequenceItem(idx, idx - 1)}
                        disabled={idx === 0}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/40 text-slate-600 dark:text-slate-300 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                        title="Mover arriba"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSequenceItem(idx, idx + 1)}
                        disabled={idx === sequenceOrder.length - 1}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/40 text-slate-600 dark:text-slate-300 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                        title="Mover abajo"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {!isLocked && (
              <button
                type="button"
                onClick={handleConfirmSequence}
                className="mt-2 w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 text-white font-semibold shadow-lg shadow-indigo-500/25 transition-all text-sm flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                Confirmar Orden
              </button>
            )}
          </div>
        )}

        {/* 7: SHORT_ANSWER */}
        {question.questionType === 'SHORT_ANSWER' && (
          <form onSubmit={handleConfirmShortAnswer} className="flex flex-col gap-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={shortAnswerText}
                onChange={(e) => setShortAnswerText(e.target.value)}
                disabled={isLocked}
                placeholder="Escribe tu respuesta aquí..."
                autoFocus
                className="flex-1 px-4 py-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm text-base"
              />
              <button
                type="submit"
                disabled={isLocked || !shortAnswerText.trim()}
                className="px-6 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold transition-all shadow-md text-sm shrink-0 flex items-center gap-2"
              >
                Enviar
              </button>
            </div>

            {isReveal && question.correctAnswer && (
              <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300">
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  Respuestas válidas:{' '}
                </span>
                {Array.isArray(question.correctAnswer.accepted)
                  ? question.correctAnswer.accepted.join(', ')
                  : String(question.correctAnswer.text || '')}
              </div>
            )}
          </form>
        )}
      </div>

      {/* Answer feedback summary during reveal */}
      {isReveal && myResult && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between animate-fade-in ${
            myResult.isCorrect
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-3">
            {myResult.isCorrect ? (
              <CheckCircle2 className="w-6 h-6 text-emerald-500 shrink-0" />
            ) : (
              <XCircle className="w-6 h-6 text-rose-500 shrink-0" />
            )}
            <div>
              <p className="font-bold text-sm">
                {myResult.isCorrect ? '¡Correcto!' : '¡Respuesta incorrecta!'}
              </p>
              {question.explanation && (
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {question.explanation}
                </p>
              )}
            </div>
          </div>

          {myResult.isCorrect && (
            <div className="text-right font-mono">
              <span className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                +{myResult.pointsAwarded} pts
              </span>
              {(myResult.speedBonus > 0 || myResult.streakBonus > 0) && (
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  {myResult.speedBonus > 0 && `+${myResult.speedBonus} vel `}
                  {myResult.streakBonus > 0 && `+${myResult.streakBonus} racha`}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
