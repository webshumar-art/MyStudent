import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Clock,
  Send,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import {
  DIFFICULTY_LABELS,
  QUESTION_TYPE_LABELS,
  type CandidateAnswerItem,
  type CandidateAttempt,
  type QuestionDifficulty,
  type QuestionType,
} from './types.ts';

interface ExamRunnerViewProps {
  initialAttempt: CandidateAttempt;
  onExit: (updatedAttempt?: CandidateAttempt) => void;
}

interface LocalAnswerState {
  selectedOptionIds: string[];
  textAnswer: string;
  isFlagged: boolean;
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ExamRunnerView({ initialAttempt, onExit }: ExamRunnerViewProps) {
  const { showToast } = useToast();

  const [attempt, setAttempt] = useState<CandidateAttempt>(initialAttempt);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(initialAttempt.remainingSeconds);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('saved');
  const [lastSavedTime, setLastSavedTime] = useState<string>('');
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [answersMap, setAnswersMap] = useState<Record<string, LocalAnswerState>>(() => {
    const map: Record<string, LocalAnswerState> = {};
    for (const q of initialAttempt.questionSnapshot) {
      const existing = initialAttempt.answers.find((a) => a.questionId === q.questionId);
      map[q.questionId] = {
        selectedOptionIds: existing?.selectedOptionIds || [],
        textAnswer: existing?.textAnswer || '',
        isFlagged: Boolean(existing?.isFlagged),
      };
    }
    return map;
  });

  const debounceRef = useRef<number | null>(null);
  const autoSubmittedRef = useRef(false);
  const questions = attempt.questionSnapshot;
  const activeQuestion = questions[currentIndex];
  const isFinished = attempt.status !== 'IN_PROGRESS';

  const persistAnswer = useCallback(
    async (questionId: string, state: LocalAnswerState) => {
      if (attempt.status !== 'IN_PROGRESS') return;
      setSaveState('saving');
      try {
        const res = await apiFetch<{ saved: boolean; savedAt: string; remainingSeconds: number }>(
          `/api/recruitment/attempts/${attempt.id}/answer`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              questionId,
              selectedOptionIds: state.selectedOptionIds,
              textAnswer: state.textAnswer,
              isFlagged: state.isFlagged,
            }),
          }
        );
        setSaveState('saved');
        setLastSavedTime(
          new Date(res.savedAt).toLocaleTimeString('es-ES', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
        if (typeof res.remainingSeconds === 'number') {
          setRemainingSeconds(res.remainingSeconds);
        }
      } catch (err) {
        setSaveState('error');
        const msg = err instanceof Error ? err.message : '';
        if (/finalizado|cerrado|entregado/i.test(msg)) {
          try {
            const refreshed = await apiFetch<{ attempt: CandidateAttempt }>(
              `/api/recruitment/attempts/${attempt.id}`
            );
            setAttempt(refreshed.attempt);
          } catch {
            // ignore
          }
        }
      }
    },
    [attempt.id, attempt.status]
  );

  // Sync with server on mount / reconnection
  useEffect(() => {
    let active = true;
    apiFetch<{ attempt: CandidateAttempt }>(`/api/recruitment/attempts/${initialAttempt.id}`)
      .then((res) => {
        if (!active) return;
        setAttempt(res.attempt);
        setRemainingSeconds(res.attempt.remainingSeconds);
        const restored: Record<string, LocalAnswerState> = {};
        for (const q of res.attempt.questionSnapshot) {
          const a = res.attempt.answers.find((item: CandidateAnswerItem) => item.questionId === q.questionId);
          restored[q.questionId] = {
            selectedOptionIds: a?.selectedOptionIds || [],
            textAnswer: a?.textAnswer || '',
            isFlagged: Boolean(a?.isFlagged),
          };
        }
        setAnswersMap(restored);
      })
      .catch(() => {
        // fallback cleanly to initialAttempt
      });
    return () => {
      active = false;
    };
  }, [initialAttempt.id]);

  const handleSubmitExam = useCallback(
    async (isAuto = false) => {
      if (submitting || attempt.status !== 'IN_PROGRESS') return;
      setSubmitting(true);
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
      }

      try {
        if (activeQuestion) {
          const activeAns = answersMap[activeQuestion.questionId];
          if (activeAns) {
            await persistAnswer(activeQuestion.questionId, activeAns).catch(() => undefined);
          }
        }
        const res = await apiFetch<{ attempt: CandidateAttempt }>(
          `/api/recruitment/attempts/${attempt.id}/submit`,
          { method: 'POST' }
        );
        setAttempt(res.attempt);
        setConfirmOpen(false);
        setSummaryOpen(false);
        showToast(
          isAuto
            ? 'Tiempo agotado: tu examen se ha entregado automáticamente con el progreso guardado.'
            : 'Examen entregado correctamente.',
          'success'
        );
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'No se pudo entregar el examen.',
          'error'
        );
      } finally {
        setSubmitting(false);
      }
    },
    [activeQuestion, answersMap, attempt.id, attempt.status, persistAnswer, showToast, submitting]
  );

  // Countdown timer
  useEffect(() => {
    if (isFinished) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          if (!autoSubmittedRef.current) {
            autoSubmittedRef.current = true;
            void handleSubmitExam(true);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isFinished, handleSubmitExam]);

  const isQuestionAnswered = useCallback(
    (questionId: string) => {
      const a = answersMap[questionId];
      if (!a) return false;
      return a.selectedOptionIds.length > 0 || a.textAnswer.trim().length > 0;
    },
    [answersMap]
  );

  const stats = useMemo(() => {
    let answered = 0;
    let flagged = 0;
    for (const q of questions) {
      if (isQuestionAnswered(q.questionId)) answered += 1;
      if (answersMap[q.questionId]?.isFlagged) flagged += 1;
    }
    const percent = questions.length > 0 ? Math.round((answered / questions.length) * 100) : 0;
    return { answered, flagged, unanswered: questions.length - answered, percent };
  }, [answersMap, isQuestionAnswered, questions]);

  const updateAnswer = (
    questionId: string,
    updater: (prev: LocalAnswerState) => LocalAnswerState,
    immediateSave: boolean
  ) => {
    if (isFinished) return;
    setAnswersMap((prev) => {
      const current = prev[questionId] || { selectedOptionIds: [], textAnswer: '', isFlagged: false };
      const nextState = updater(current);
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
      }
      if (immediateSave) {
        void persistAnswer(questionId, nextState);
      } else {
        setSaveState('saving');
        debounceRef.current = window.setTimeout(() => {
          void persistAnswer(questionId, nextState);
        }, 650);
      }
      return { ...prev, [questionId]: nextState };
    });
  };

  if (isFinished) {
    const evalLabel =
      attempt.evaluationStatus === 'COMPLETED'
        ? 'Evaluación completada'
        : attempt.evaluationStatus === 'PARTIALLY_GRADED'
        ? 'Corrección parcial en curso'
        : 'Pendiente de revisión humana (desarrollo/casos)';

    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
            <div>
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                Evaluación entregada · Intento #{attempt.attemptNumber} · Puesto {attempt.targetRole}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
                {attempt.examTitle}
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                Estado de evaluación: <strong>{evalLabel}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onExit(attempt)}
              className="rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:opacity-95 whitespace-nowrap shrink-0"
            >
              Volver a mis candidaturas
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500">
                {attempt.evaluationStatus === 'COMPLETED' ? 'Nota final' : 'Resultado provisional'}
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {attempt.percentage ?? 0}%
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {attempt.totalScore ?? 0} / {attempt.maxScore ?? 0} pts
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500">Preguntas correctas</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-600">
                {attempt.correctCount ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Objetivas: {attempt.objectiveScore ?? 0}/{attempt.objectiveMaxScore ?? 0} pts
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500">Incorrectas / Pendientes</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {attempt.incorrectCount ?? 0} / {attempt.pendingManualCount ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500">Incorrectas · Por corregir</p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500">Tiempo empleado</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {formatTimer(attempt.timeSpentSeconds)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {attempt.status === 'AUTO_EXPIRED' ? 'Cierre por límite' : 'Entrega manual'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-xs text-slate-600 dark:text-slate-300">
            Nota importante: La puntuación es un indicador técnico orientativo y no otorga permisos automáticamente. Un administrador revisará tus respuestas de desarrollo, tu candidatura completa y el historial antes de emitir una resolución.
          </div>

          {Array.isArray(attempt.categoryBreakdown) && attempt.categoryBreakdown.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Desglose por categoría del temario
              </h2>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Categoría</th>
                      <th className="px-4 py-2.5 font-medium text-right">Correctas</th>
                      <th className="px-4 py-2.5 font-medium text-right">Incorrectas</th>
                      <th className="px-4 py-2.5 font-medium text-right">Pendientes</th>
                      <th className="px-4 py-2.5 font-medium text-right">Puntuación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {attempt.categoryBreakdown.map((cat) => (
                      <tr key={cat.categoryId}>
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                          {cat.categoryName}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-600">
                          {cat.correctCount}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-red-600">
                          {cat.incorrectCount}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-600">
                          {cat.pendingCount}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                          {cat.earned}/{cat.max} ({cat.percentage}%)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const activeAnswer = activeQuestion
    ? answersMap[activeQuestion.questionId] || {
        selectedOptionIds: [],
        textAnswer: '',
        isFlagged: false,
      }
    : null;

  const isLowTime = remainingSeconds <= 300;

  return (
    <div className="space-y-6">
      {/* Top bar of integrated exam */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Evaluación integrada · {attempt.targetRole}</span>
              <span aria-hidden="true">·</span>
              <span>Intento #{attempt.attemptNumber}</span>
              <span aria-hidden="true">·</span>
              <span>
                {saveState === 'saving'
                  ? 'Guardando progreso...'
                  : saveState === 'error'
                  ? 'Error al guardar (reintentando al avanzar)'
                  : lastSavedTime
                  ? `Guardado automáticamente (${lastSavedTime})`
                  : 'Autoguardado activo'}
              </span>
            </div>
            <h1 className="mt-1 font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate">
              {attempt.examTitle}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 font-mono text-sm font-bold tabular-nums ${
                isLowTime
                  ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
                  : 'border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{formatTimer(remainingSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={() => setSummaryOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Revisar y entregar</span>
            </button>

            <button
              type="button"
              onClick={() => onExit(attempt)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Salir (pausa segura)
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
            <span>
              Progreso: {stats.answered} de {questions.length} respondidas ({stats.percent}%)
            </span>
            <span>{stats.flagged} marcada(s) para revisar</span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-200"
              style={{ width: `${stats.percent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main split workspace: Navigator + Question card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Question navigator */}
        <aside className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Navegación de preguntas
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {currentIndex + 1}/{questions.length}
            </span>
          </div>

          <div className="grid grid-cols-6 sm:grid-cols-8 lg:grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const answered = isQuestionAnswered(q.questionId);
              const flagged = Boolean(answersMap[q.questionId]?.isFlagged);
              const isCurrent = idx === currentIndex;
              return (
                <button
                  key={q.questionId}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`relative h-10 rounded-lg border text-xs font-mono font-semibold tabular-nums transition-colors ${
                    isCurrent
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : answered
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {idx + 1}
                  {flagged && (
                    <span
                      title="Marcada para revisar"
                      className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 border border-white dark:border-slate-900"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs text-slate-500">
            <div className="flex items-center justify-between">
              <span>Respondidas</span>
              <span className="font-mono tabular-nums text-emerald-600 font-semibold">
                {stats.answered}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Sin responder</span>
              <span className="font-mono tabular-nums">{stats.unanswered}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Marcadas</span>
              <span className="font-mono tabular-nums text-amber-600 font-semibold">
                {stats.flagged}
              </span>
            </div>
          </div>
        </aside>

        {/* Active question area */}
        {activeQuestion && activeAnswer && (
          <section className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Pregunta {currentIndex + 1} de {questions.length}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{activeQuestion.categoryName}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {QUESTION_TYPE_LABELS[activeQuestion.questionType as QuestionType] ||
                      activeQuestion.questionType}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {DIFFICULTY_LABELS[activeQuestion.difficulty as QuestionDifficulty] ||
                      activeQuestion.difficulty}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{activeQuestion.points} pts</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  updateAnswer(
                    activeQuestion.questionId,
                    (prev) => ({ ...prev, isFlagged: !prev.isFlagged }),
                    true
                  )
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeAnswer.isFlagged
                    ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>{activeAnswer.isFlagged ? 'Marcada para revisar' : 'Marcar pregunta'}</span>
              </button>
            </div>

            {activeQuestion.scenarioContext && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 space-y-1">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Contexto de la situación
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {activeQuestion.scenarioContext}
                </p>
              </div>
            )}

            <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white leading-relaxed">
              {activeQuestion.prompt}
            </h2>

            {/* Answer input by question type */}
            {activeQuestion.options.length > 0 ? (
              <div className="space-y-2.5">
                {activeQuestion.questionType === 'MULTIPLE_CHOICE' && (
                  <p className="text-xs text-slate-500">
                    Selección múltiple: marca todas las opciones que consideres correctas.
                  </p>
                )}
                {activeQuestion.options.map((opt) => {
                  const isMulti = activeQuestion.questionType === 'MULTIPLE_CHOICE';
                  const checked = activeAnswer.selectedOptionIds.includes(opt.id);
                  return (
                    <label
                      key={opt.id}
                      className={`flex items-start gap-3 rounded-xl border p-4 cursor-pointer transition-colors ${
                        checked
                          ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <input
                        type={isMulti ? 'checkbox' : 'radio'}
                        name={`q-${activeQuestion.questionId}`}
                        checked={checked}
                        onChange={() => {
                          updateAnswer(
                            activeQuestion.questionId,
                            (prev) => {
                              if (isMulti) {
                                const exists = prev.selectedOptionIds.includes(opt.id);
                                return {
                                  ...prev,
                                  selectedOptionIds: exists
                                    ? prev.selectedOptionIds.filter((x) => x !== opt.id)
                                    : [...prev.selectedOptionIds, opt.id],
                                };
                              }
                              return { ...prev, selectedOptionIds: [opt.id] };
                            },
                            true
                          );
                        }}
                        className="mt-0.5 h-4 w-4 text-blue-600"
                      />
                      <span className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                        {opt.text}
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Redacta tu respuesta razonada paso a paso</span>
                  <span className="font-mono tabular-nums">
                    {activeAnswer.textAnswer.length} / 6000
                  </span>
                </div>
                <textarea
                  rows={7}
                  value={activeAnswer.textAnswer}
                  onChange={(e) =>
                    updateAnswer(
                      activeQuestion.questionId,
                      (prev) => ({ ...prev, textAnswer: e.target.value }),
                      false
                    )
                  }
                  placeholder="Explica con claridad qué herramientas de MyStudent utilizarías, qué límites éticos o de privacidad aplicarías y cómo justificarías la resolución..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}

            {/* Navigation Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Anterior</span>
              </button>

              <div className="flex items-center gap-2">
                {currentIndex < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
                  >
                    <span>Siguiente</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSummaryOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Resumen antes de entregar</span>
                  </button>
                )}
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Pre-submit summary modal */}
      <Modal
        open={summaryOpen}
        onClose={() => setSummaryOpen(false)}
        title="Resumen previo a la entrega"
        subtitle="Revisa el estado de todas tus preguntas antes de enviar definitivamente el intento."
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-xs text-slate-500">Respondidas</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-600">
                {stats.answered}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-xs text-slate-500">Sin responder</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                {stats.unanswered}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-xs text-slate-500">Marcadas</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-600">
                {stats.flagged}
              </p>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
            {questions.map((q, idx) => {
              const answered = isQuestionAnswered(q.questionId);
              const flagged = Boolean(answersMap[q.questionId]?.isFlagged);
              return (
                <button
                  key={q.questionId}
                  type="button"
                  onClick={() => {
                    setCurrentIndex(idx);
                    setSummaryOpen(false);
                  }}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 text-xs"
                >
                  <span className="truncate text-slate-800 dark:text-slate-200">
                    <strong className="font-mono tabular-nums mr-2">#{idx + 1}</strong>
                    {q.prompt}
                  </span>
                  <span className="shrink-0 font-medium text-slate-500">
                    {flagged ? 'Marcada · ' : ''}
                    {answered ? (
                      <span className="text-emerald-600">Respondida</span>
                    ) : (
                      <span className="text-amber-600">Pendiente</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {stats.unanswered > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Tienes {stats.unanswered} pregunta(s) sin responder. Puedes hacer clic en cualquiera de la lista para completarla o continuar con la entrega.
              </span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSummaryOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              Seguir revisando
            </button>
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Continuar a entrega final
            </button>
          </div>
        </div>
      </Modal>

      {/* Final confirmation modal */}
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirmar entrega definitiva"
        subtitle="Una vez entregado, no podrás modificar tus respuestas ni volver a enviar este intento."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Vas a entregar <strong>{attempt.examTitle}</strong> con{' '}
            <strong className="font-mono tabular-nums">
              {stats.answered}/{questions.length}
            </strong>{' '}
            preguntas respondidas.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setConfirmOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmitExam(false)}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting ? 'Entregando...' : 'Sí, entregar examen'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
