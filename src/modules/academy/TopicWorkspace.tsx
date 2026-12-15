import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Heart,
  HelpCircle,
  Layers,
  Lightbulb,
  MessageSquare,
  Play,
  Presentation,
  RotateCw,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { TopicInteractiveVisual } from './TopicInteractiveVisual.tsx';

export interface TopicLesson {
  id: string;
  slug: string;
  title: string;
  summary: string;
  contentMarkdown: string;
  examples: Array<{ title: string; scenario: string; steps: string[] }>;
  glossary: Array<{ term: string; definition: string }>;
  reviewQuestions: Array<{ question: string; keyAnswer: string }>;
  estimatedMinutes: number;
  displayOrder: number;
  progressStatus: string;
}

export interface TopicFlashcard {
  id: string;
  slug: string;
  frontText: string;
  backText: string;
  hint: string;
  categoryTag: string;
  difficulty: string;
  userStatus: 'NEW' | 'LEARNING' | 'KNOWN';
  timesReviewed: number;
}

export interface TopicQuestion {
  id: string;
  questionType: 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'TRUE_FALSE';
  difficulty: string;
  questionMode: 'TEST' | 'QUICK' | 'PRACTICE';
  prompt: string;
  scenarioContext: string;
  options: Array<{ id: string; text: string }>;
  displayOrder: number;
  hasWrongHistory?: boolean;
}

export interface TopicDetailPayload {
  migration0015Applied: boolean;
  topic: {
    id: string;
    slug: string;
    title: string;
    description: string;
    difficulty: 'BASIC' | 'INTERMEDIATE' | 'ADVANCED';
    diagramType: string;
    estimatedMinutes: number;
    keyFacts: Array<{ title: string; detail: string }>;
    solvedExamples: Array<{
      title: string;
      problem: string;
      steps: string[];
      answer: string;
    }>;
    resources: Array<{ title: string; kind: string; description: string }>;
    subject: { id: string; slug: string; title: string; accentColor: string } | null;
    category: { id: string; slug: string; title: string } | null;
    isFavorite: boolean;
  };
  lessons: TopicLesson[];
  flashcards: TopicFlashcard[];
  questions: TopicQuestion[];
  wrongQuestions: TopicQuestion[];
  recentAttempts: Array<{
    id: string;
    score: number;
    maxScore: number;
    percentage: number;
    createdAt: string;
  }>;
}

interface GradedResult {
  questionId: string;
  prompt: string;
  selectedIds: string[];
  correctOptionIds: string[];
  isCorrect: boolean;
  explanation: string;
  stepByStepSolution?: string;
}

type StudyModeTab = 'study' | 'flashcards' | 'practice' | 'test' | 'mistakes';

const DIFFICULTY_LABEL: Record<string, string> = {
  BASIC: 'Básico',
  INTERMEDIATE: 'Intermedio',
  ADVANCED: 'Avanzado',
};

interface TopicWorkspaceProps {
  topicSlug: string;
  initialMode?: StudyModeTab;
  onBack: () => void;
}

export function TopicWorkspace({ topicSlug, initialMode = 'study', onBack }: TopicWorkspaceProps) {
  const { showToast } = useToast();
  const [data, setData] = useState<TopicDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<StudyModeTab>(initialMode);
  const [activeLessonId, setActiveLessonId] = useState<string>('');
  const [completingLesson, setCompletingLesson] = useState(false);

  // Flashcards state
  const [fcIndex, setFcIndex] = useState(0);
  const [fcFlipped, setFcFlipped] = useState(false);
  const [fcHintVisible, setFcHintVisible] = useState(false);

  // Practice / Test / Quick / Mistakes state
  const [quizVariant, setQuizVariant] = useState<'TEST' | 'QUICK'>('TEST');
  const [quickIdx, setQuickIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [gradedPayload, setGradedPayload] = useState<{
    attempt: { score: number; maxScore: number; percentage: number };
    results: GradedResult[];
    reward?: { xpAdded?: number; coinsAdded?: number } | null;
  } | null>(null);

  const loadTopic = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await apiFetch<TopicDetailPayload>(`/api/academy/topics/${topicSlug}`);
      setData(payload);
      if (payload.lessons.length > 0) {
        setActiveLessonId((prev) =>
          payload.lessons.some((l) => l.id === prev) ? prev : payload.lessons[0].id
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo cargar el tema.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [showToast, topicSlug]);

  useEffect(() => {
    void loadTopic();
  }, [loadTopic]);

  const activeLesson = useMemo(
    () => data?.lessons.find((l) => l.id === activeLessonId) || data?.lessons[0] || null,
    [data, activeLessonId]
  );

  const practiceQuestions = useMemo(() => {
    if (!data) return [];
    const dedicated = data.questions.filter((q) => q.questionMode === 'PRACTICE');
    return dedicated.length > 0 ? dedicated : data.questions;
  }, [data]);

  const testQuestions = useMemo(() => {
    if (!data) return [];
    if (quizVariant === 'QUICK') {
      const quickOnly = data.questions.filter((q) => q.questionMode === 'QUICK');
      return (quickOnly.length >= 3 ? quickOnly : data.questions).slice(0, 5);
    }
    return data.questions;
  }, [data, quizVariant]);

  const toggleFavorite = async () => {
    if (!data) return;
    try {
      const res = await apiFetch<{ isFavorite: boolean }>(
        `/api/academy/favorites/${data.topic.id}`,
        {
          method: 'POST',
          body: JSON.stringify({ favorite: !data.topic.isFavorite }),
        }
      );
      setData((prev) =>
        prev ? { ...prev, topic: { ...prev.topic, isFavorite: res.isFavorite } } : prev
      );
      showToast(
        res.isFavorite ? 'Tema añadido a favoritos.' : 'Tema quitado de favoritos.',
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo actualizar favoritos.',
        'error'
      );
    }
  };

  const handleMarkLessonCompleted = async (lessonId: string) => {
    setCompletingLesson(true);
    try {
      const res = await apiFetch<{
        progress: { status: string };
        reward?: { xpAdded?: number; coinsAdded?: number } | null;
      }>(`/api/academy/lessons/${lessonId}/progress`, {
        method: 'POST',
        body: JSON.stringify({ status: 'COMPLETED', addSeconds: 180 }),
      });

      setData((prev) =>
        prev
          ? {
              ...prev,
              lessons: prev.lessons.map((l) =>
                l.id === lessonId ? { ...l, progressStatus: res.progress.status || 'COMPLETED' } : l
              ),
            }
          : prev
      );

      if (res.reward?.xpAdded) {
        showToast(
          `Lección completada (+${res.reward.xpAdded} XP · +${res.reward.coinsAdded || 0} Coins).`,
          'success'
        );
      } else {
        showToast('Lección marcada como completada.', 'success');
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo guardar el progreso.',
        'error'
      );
    } finally {
      setCompletingLesson(false);
    }
  };

  const handleFlashcardReview = async (fcId: string, status: 'LEARNING' | 'KNOWN') => {
    try {
      await apiFetch(`/api/academy/flashcards/${fcId}/review`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              flashcards: prev.flashcards.map((fc) =>
                fc.id === fcId
                  ? { ...fc, userStatus: status, timesReviewed: fc.timesReviewed + 1 }
                  : fc
              ),
            }
          : prev
      );
      setFcFlipped(false);
      setFcHintVisible(false);
      if (data && fcIndex < data.flashcards.length - 1) {
        setFcIndex((i) => i + 1);
      }
    } catch {
      showToast('No se pudo guardar el repaso de la tarjeta.', 'error');
    }
  };

  const toggleOption = (q: TopicQuestion, optId: string) => {
    setAnswers((prev) => {
      const current = prev[q.id] || [];
      if (q.questionType === 'MULTIPLE_CHOICE') {
        const next = current.includes(optId)
          ? current.filter((x) => x !== optId)
          : [...current, optId];
        return { ...prev, [q.id]: next };
      }
      return { ...prev, [q.id]: [optId] };
    });
  };

  const handleSubmitQuiz = async (
    submitMode: 'TEST' | 'QUICK' | 'PRACTICE' | 'MISTAKE_REVIEW',
    targetQuestions: TopicQuestion[]
  ) => {
    if (!data || targetQuestions.length === 0) return;
    setSubmittingQuiz(true);
    try {
      const payload = {
        mode: submitMode,
        questionIds: targetQuestions.map((q) => q.id),
        answers: targetQuestions.map((q) => ({
          questionId: q.id,
          selectedIds: answers[q.id] || [],
        })),
      };
      const res = await apiFetch<{
        attempt: { score: number; maxScore: number; percentage: number };
        results: GradedResult[];
        reward?: { xpAdded?: number; coinsAdded?: number } | null;
      }>(`/api/academy/topics/${data.topic.id}/practice-submit`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setGradedPayload(res);
      if (res.reward?.xpAdded) {
        showToast(
          `Excelente resultado (${res.attempt.percentage}%): +${res.reward.xpAdded} XP · +${res.reward.coinsAdded || 0} Coins.`,
          'success'
        );
      } else {
        showToast(
          `Evaluación corregida: ${res.attempt.score}/${res.attempt.maxScore} (${res.attempt.percentage}%).`,
          res.attempt.percentage >= 70 ? 'success' : 'info'
        );
      }
      await loadTopic();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo corregir la evaluación.',
        'error'
      );
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const resetQuizView = (nextMode: StudyModeTab) => {
    setMode(nextMode);
    setAnswers({});
    setGradedPayload(null);
    setQuickIdx(0);
  };

  if (loading || !data) {
    return <LoadingState rows={4} label="Cargando espacio de estudio del tema" />;
  }

  const { topic, lessons, flashcards, wrongQuestions } = data;
  const completedLessons = lessons.filter((l) => l.progressStatus === 'COMPLETED').length;
  const knownFlashcards = flashcards.filter((f) => f.userStatus === 'KNOWN').length;
  const activeCard = flashcards[fcIndex] || flashcards[0] || null;

  const renderMarkdownBlocks = (md: string) => {
    return md.split('\n\n').map((block, idx) => {
      const trimmed = block.trim();
      if (!trimmed) return null;
      if (trimmed.startsWith('## ')) {
        return (
          <h3 key={idx} className="font-display text-lg font-bold text-slate-900 dark:text-white pt-2">
            {trimmed.replace(/^##\s+/, '')}
          </h3>
        );
      }
      if (trimmed.startsWith('### ')) {
        return (
          <h4 key={idx} className="font-display text-sm font-semibold text-blue-700 dark:text-blue-300 pt-1">
            {trimmed.replace(/^###\s+/, '')}
          </h4>
        );
      }
      if (trimmed.startsWith('- ') || trimmed.startsWith('1. ')) {
        const lines = trimmed.split('\n');
        return (
          <ul key={idx} className="space-y-1.5 pl-4 list-disc text-sm text-slate-700 dark:text-slate-300">
            {lines.map((line, i) => (
              <li key={i}>{line.replace(/^(-|\d+\.)\s+/, '')}</li>
            ))}
          </ul>
        );
      }
      return (
        <p key={idx} className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
          {trimmed}
        </p>
      );
    });
  };

  const renderQuestionList = (
    list: TopicQuestion[],
    submitMode: 'TEST' | 'QUICK' | 'PRACTICE' | 'MISTAKE_REVIEW',
    singleQuestionMode = false
  ) => {
    if (list.length === 0) {
      return (
        <EmptyState
          icon={<Target className="w-6 h-6" />}
          title="Sin preguntas pendientes en esta modalidad"
          description={
            submitMode === 'MISTAKE_REVIEW'
              ? '¡Genial! No tienes errores pendientes de repasar en este tema.'
              : 'Este tema todavía no tiene ejercicios configurados en este modo.'
          }
        />
      );
    }

    if (gradedPayload) {
      return (
        <div className="space-y-4">
          <div className="rounded-2xl ms-surface p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Resultado obtenido</p>
              <p className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {gradedPayload.attempt.score}/{gradedPayload.attempt.maxScore} aciertos ·{' '}
                {gradedPayload.attempt.percentage}%
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setAnswers({});
                setGradedPayload(null);
                setQuickIdx(0);
              }}
              className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
            >
              Repetir intento
            </button>
          </div>

          <div className="space-y-3">
            {gradedPayload.results.map((r, i) => (
              <div
                key={r.questionId}
                className={`rounded-2xl border p-4 space-y-2 text-xs ${
                  r.isCorrect
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20'
                    : 'border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/20'
                }`}
              >
                <p className="font-semibold text-sm text-slate-900 dark:text-white">
                  {i + 1}. {r.prompt}
                </p>
                <p className={r.isCorrect ? 'text-emerald-700 dark:text-emerald-300 font-semibold' : 'text-red-700 dark:text-red-300 font-semibold'}>
                  {r.isCorrect ? 'Respuesta correcta' : 'Respuesta incorrecta (añadida a Repaso de errores)'}
                </p>
                {r.explanation && (
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{r.explanation}</p>
                )}
                {r.stepByStepSolution && (
                  <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400 bg-white/60 dark:bg-slate-950/40 rounded-lg p-2.5">
                    Resolución: {r.stepByStepSolution}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    }

    const visibleList = singleQuestionMode ? [list[Math.min(quickIdx, list.length - 1)]] : list;

    return (
      <div className="space-y-4">
        {singleQuestionMode && (
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-mono tabular-nums">
              Pregunta {Math.min(quickIdx + 1, list.length)} de {list.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={quickIdx <= 0}
                onClick={() => setQuickIdx((i) => Math.max(0, i - 1))}
                className="rounded-lg ms-surface-inset px-2.5 py-1 disabled:opacity-40"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={quickIdx >= list.length - 1}
                onClick={() => setQuickIdx((i) => Math.min(list.length - 1, i + 1))}
                className="rounded-lg ms-surface-inset px-2.5 py-1 disabled:opacity-40"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}

        {visibleList.map((q, idx) => {
          const selected = answers[q.id] || [];
          const displayNumber = singleQuestionMode ? quickIdx + 1 : idx + 1;
          return (
            <div key={q.id} className="rounded-2xl ms-surface p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Ejercicio {displayNumber} · {DIFFICULTY_LABEL[q.difficulty] || q.difficulty}
                </span>
                {q.questionType === 'MULTIPLE_CHOICE' && (
                  <span className="text-blue-600 dark:text-blue-400 font-medium">
                    Selección múltiple
                  </span>
                )}
              </div>
              {q.scenarioContext && (
                <p className="rounded-xl ms-surface-inset px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                  {q.scenarioContext}
                </p>
              )}
              <p className="font-medium text-sm text-slate-900 dark:text-white">{q.prompt}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {q.options.map((opt) => {
                  const active = selected.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleOption(q, opt.id)}
                      className={`text-left rounded-xl border px-3.5 py-3 text-xs transition-colors min-h-[44px] ${
                        active
                          ? 'border-blue-500 bg-blue-50/80 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 font-semibold'
                          : 'ms-surface-inset text-slate-700 dark:text-slate-200 hover:border-blue-300'
                      }`}
                    >
                      {opt.text}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        <div className="flex items-center justify-end">
          <button
            type="button"
            disabled={submittingQuiz}
            onClick={() => void handleSubmitQuiz(submitMode, list)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{submittingQuiz ? 'Corrigiendo...' : 'Corregir y ver explicación'}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Topic Header */}
      <div className="rounded-3xl ms-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white/90 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver al explorador</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleFavorite()}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              topic.isFavorite
                ? 'bg-rose-600 text-white shadow-sm'
                : 'ms-surface-inset text-slate-700 dark:text-slate-200 hover:text-rose-600'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${topic.isFavorite ? 'fill-current' : ''}`} />
            <span>{topic.isFavorite ? 'Guardado en favoritos' : 'Añadir a favoritos'}</span>
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-blue-600 dark:text-blue-400">
              {topic.subject?.title || 'Materia'}
            </span>
            {topic.category && (
              <>
                <span aria-hidden="true">·</span>
                <span>{topic.category.title}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>Nivel {DIFFICULTY_LABEL[topic.difficulty] || topic.difficulty}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Clock className="w-3 h-3" />
              {topic.estimatedMinutes} min
            </span>
          </div>

          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            {topic.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
            {topic.description}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                const facts = (topic.keyFacts || [])
                  .slice(0, 4)
                  .map((k) => `- ${k.title}: ${k.detail}`)
                  .join('\n');
                window.dispatchEvent(
                  new CustomEvent('mystudent:navigate', {
                    detail: {
                      route: 'ai',
                      aiTool: 'whiteboard',
                      aiPrompt: `Explícame paso a paso en la pizarra el tema "${topic.title}" (${
                        topic.subject?.title || 'Academy'
                      }).\n\n${facts || topic.description}`,
                    },
                  })
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-xl liquid-btn-primary px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Presentation className="w-3.5 h-3.5" />
              <span>Explicar en Pizarra IA</span>
            </button>

            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('mystudent:navigate', {
                    detail: {
                      route: 'ai',
                      aiTool: 'chat',
                      aiPrompt: `Tengo dudas sobre el tema "${topic.title}" (${
                        topic.subject?.title || 'Academy'
                      }): ${topic.description}`,
                    },
                  })
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white/90 dark:hover:bg-slate-800"
            >
              <MessageSquare className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Tutor IA</span>
            </button>

            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('mystudent:navigate', {
                    detail: { route: 'study', subTab: 'focus' },
                  })
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white/90 dark:hover:bg-slate-800"
            >
              <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Ir a Estudiar</span>
            </button>
          </div>
        </div>

        {/* Study Modes Navigation */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200/70 dark:border-white/10">
          {[
            { id: 'study' as const, label: `Estudiar (${completedLessons}/${lessons.length})`, icon: <BookOpen className="w-3.5 h-3.5" /> },
            { id: 'flashcards' as const, label: `Flashcards (${knownFlashcards}/${flashcards.length})`, icon: <Layers className="w-3.5 h-3.5" /> },
            { id: 'practice' as const, label: `Modo práctica (${practiceQuestions.length})`, icon: <Play className="w-3.5 h-3.5" /> },
            { id: 'test' as const, label: 'Test y rápidas', icon: <Target className="w-3.5 h-3.5" /> },
            { id: 'mistakes' as const, label: `Repaso de errores (${wrongQuestions.length})`, icon: <RotateCw className="w-3.5 h-3.5" /> },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => resetQuizView(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[40px] ${
                mode === t.id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'ms-surface-inset text-slate-700 dark:text-slate-200 hover:bg-white/90 dark:hover:bg-slate-800/70'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* MODE 1: ESTUDIAR */}
      {mode === 'study' && (
        <div className="space-y-6">
          <TopicInteractiveVisual diagramType={topic.diagramType} />

          {topic.keyFacts && topic.keyFacts.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-amber-500" />
                <span>Puntos clave que debes recordar</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {topic.keyFacts.map((kf, idx) => (
                  <div key={idx} className="rounded-2xl ms-surface p-4 space-y-1">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">{kf.title}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {kf.detail}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Lessons Selector + Reader */}
          {lessons.length > 0 && activeLesson && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-4 rounded-2xl ms-surface p-4 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 px-2">
                  Lecciones del tema
                </p>
                {lessons.map((l, idx) => {
                  const active = l.id === activeLesson.id;
                  const done = l.progressStatus === 'COMPLETED';
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setActiveLessonId(l.id)}
                      className={`w-full rounded-xl px-3 py-2.5 text-left transition-colors flex items-start justify-between gap-2 text-xs ${
                        active
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'ms-surface-inset text-slate-700 dark:text-slate-200 hover:bg-white/90 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="font-medium leading-snug">
                        {idx + 1}. {l.title}
                      </span>
                      {done && (
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-emerald-500'}`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <article className="lg:col-span-8 rounded-2xl ms-surface p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/70 dark:border-white/10 pb-4">
                  <div>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      Lectura guiada · {activeLesson.estimatedMinutes} min
                    </p>
                    <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
                      {activeLesson.title}
                    </h2>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                      {activeLesson.summary}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={completingLesson || activeLesson.progressStatus === 'COMPLETED'}
                    onClick={() => void handleMarkLessonCompleted(activeLesson.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap ${
                      activeLesson.progressStatus === 'COMPLETED'
                        ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                        : 'bg-blue-600 text-white hover:bg-blue-700'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {activeLesson.progressStatus === 'COMPLETED'
                        ? 'Lección completada'
                        : completingLesson
                        ? 'Guardando...'
                        : 'Marcar completada'}
                    </span>
                  </button>
                </div>

                <div className="space-y-3">{renderMarkdownBlocks(activeLesson.contentMarkdown)}</div>

                {activeLesson.glossary && activeLesson.glossary.length > 0 && (
                  <div className="rounded-xl ms-surface-inset p-4 space-y-2">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Glosario del tema
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      {activeLesson.glossary.map((g, i) => (
                        <div key={i}>
                          <strong className="text-slate-900 dark:text-white">{g.term}: </strong>
                          <span className="text-slate-600 dark:text-slate-300">{g.definition}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            </section>
          )}

          {/* Solved Step-by-Step Examples */}
          {topic.solvedExamples && topic.solvedExamples.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600" />
                <span>Ejemplos resueltos paso a paso</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {topic.solvedExamples.map((ex, idx) => (
                  <div key={idx} className="rounded-2xl ms-surface p-5 space-y-3 text-xs">
                    <h3 className="font-semibold text-sm text-slate-900 dark:text-white">{ex.title}</h3>
                    <p className="rounded-xl ms-surface-inset px-3 py-2 font-mono text-slate-800 dark:text-slate-200">
                      {ex.problem}
                    </p>
                    <ol className="space-y-1.5 pl-4 list-decimal text-slate-600 dark:text-slate-300">
                      {ex.steps.map((s, si) => (
                        <li key={si}>{s}</li>
                      ))}
                    </ol>
                    <p className="font-semibold text-emerald-700 dark:text-emerald-300 pt-1">
                      Resultado: {ex.answer}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* MODE 2: FLASHCARDS / MEMORIZAR */}
      {mode === 'flashcards' && (
        <div className="space-y-5">
          {!activeCard ? (
            <EmptyState
              icon={<Layers className="w-6 h-6" />}
              title="Sin tarjetas de memorización aún"
              description="Este tema no tiene flashcards publicadas todavía."
            />
          ) : (
            <div className="max-w-2xl mx-auto space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-mono tabular-nums">
                  Tarjeta {fcIndex + 1} de {flashcards.length} · {activeCard.categoryTag}
                </span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {knownFlashcards} dominadas
                </span>
              </div>

              <div
                onClick={() => setFcFlipped((f) => !f)}
                className="cursor-pointer perspective-1000 min-h-[240px]"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setFcFlipped((f) => !f);
                  }
                }}
              >
                <div
                  className={`relative w-full min-h-[240px] transition-transform duration-500 preserve-3d ${
                    fcFlipped ? 'rotate-y-180' : ''
                  }`}
                >
                  <div className="absolute inset-0 backface-hidden rounded-3xl ms-surface p-8 flex flex-col items-center justify-center text-center space-y-3">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      Concepto / Pregunta · Pulsa para girar
                    </span>
                    <p className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      {activeCard.frontText}
                    </p>
                    {fcHintVisible && activeCard.hint && (
                      <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 rounded-xl px-3 py-1.5">
                        Pista: {activeCard.hint}
                      </p>
                    )}
                  </div>

                  <div className="absolute inset-0 backface-hidden rotate-y-180 rounded-3xl ms-surface p-8 flex flex-col items-center justify-center text-center space-y-3 border-blue-400/50">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      Respuesta verificada
                    </span>
                    <p className="text-base font-medium text-slate-800 dark:text-slate-100 leading-relaxed">
                      {activeCard.backText}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={fcIndex <= 0}
                    onClick={() => {
                      setFcIndex((i) => Math.max(0, i - 1));
                      setFcFlipped(false);
                      setFcHintVisible(false);
                    }}
                    className="rounded-xl ms-surface-inset p-2.5 disabled:opacity-40"
                    aria-label="Tarjeta anterior"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={fcIndex >= flashcards.length - 1}
                    onClick={() => {
                      setFcIndex((i) => Math.min(flashcards.length - 1, i + 1));
                      setFcFlipped(false);
                      setFcHintVisible(false);
                    }}
                    className="rounded-xl ms-surface-inset p-2.5 disabled:opacity-40"
                    aria-label="Siguiente tarjeta"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  {activeCard.hint && (
                    <button
                      type="button"
                      onClick={() => setFcHintVisible((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-xl ms-surface-inset px-3 py-2 text-xs font-medium"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>Pista</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleFlashcardReview(activeCard.id, 'LEARNING')}
                    className="rounded-xl ms-surface-inset px-4 py-2 text-xs font-semibold text-amber-700 dark:text-amber-300"
                  >
                    Seguir repasando
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleFlashcardReview(activeCard.id, 'KNOWN')}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Ya me la sé
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 3: MODO PRÁCTICA */}
      {mode === 'practice' && renderQuestionList(practiceQuestions, 'PRACTICE', true)}

      {/* MODE 4: TEST Y PREGUNTAS RÁPIDAS */}
      {mode === 'test' && (
        <div className="space-y-4">
          <div className="rounded-2xl ms-surface p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <Zap className="w-4 h-4 text-blue-600" />
              <span>Elige cómo evaluarte en este tema:</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setQuizVariant('TEST');
                  setAnswers({});
                  setGradedPayload(null);
                }}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold ${
                  quizVariant === 'TEST'
                    ? 'bg-blue-600 text-white'
                    : 'ms-surface-inset text-slate-700 dark:text-slate-200'
                }`}
              >
                Test completo ({data.questions.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuizVariant('QUICK');
                  setAnswers({});
                  setGradedPayload(null);
                  setQuickIdx(0);
                }}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold ${
                  quizVariant === 'QUICK'
                    ? 'bg-blue-600 text-white'
                    : 'ms-surface-inset text-slate-700 dark:text-slate-200'
                }`}
              >
                Preguntas rápidas (1 a la vez)
              </button>
            </div>
          </div>

          {renderQuestionList(testQuestions, quizVariant, quizVariant === 'QUICK')}
        </div>
      )}

      {/* MODE 5: REPASO DE ERRORES */}
      {mode === 'mistakes' && renderQuestionList(wrongQuestions, 'MISTAKE_REVIEW', false)}
    </div>
  );
}
