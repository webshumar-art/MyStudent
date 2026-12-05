import React, { useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CalendarCheck,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Presentation,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { FocusExpandable, FocusTriggerButton } from '../../components/ui/FocusMode.tsx';
import { RichMathProse } from './AIPizarra.tsx';
import type {
  AIAssessmentItem,
  AIGeneratedMaterialItem,
  AIStudyPlanItem,
  WhiteboardLesson,
} from './types.ts';

interface InlineSummaryCardProps {
  material: AIGeneratedMaterialItem;
  onSavedNote?: () => void;
}

export function InlineSummaryCard({ material, onSavedNote }: InlineSummaryCardProps) {
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [savedNoteId, setSavedNoteId] = useState<string | null>(material.linkedNoteId || null);

  const payload = (material.payload || {}) as {
    summaryMarkdown?: string;
    highlights?: string[];
  };
  const highlights = Array.isArray(payload.highlights) ? payload.highlights : [];

  const handleSaveNote = async () => {
    setSaving(true);
    try {
      const res = await apiFetch<{ note?: { id: string }; alreadySaved?: boolean }>(
        `/api/ai/materials/${material.id}/save-note`,
        { method: 'POST' }
      );
      if (res.note?.id) setSavedNoteId(res.note.id);
      showToast(
        res.alreadySaved ? 'Ya estaba guardado en Mis apuntes.' : 'Resumen guardado en Mis apuntes (+15 XP).',
        'success'
      );
      onSavedNote?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar en apuntes.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <FocusExpandable
      title={material.title}
      subtitle="Resumen estructurado"
      mode="overlay"
      maxWidthClass="max-w-6xl"
      className="mt-3"
    >
      {({ isFocused, toggleFocus }) => (
        <div
          className={`rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-white/95 dark:bg-slate-900/95 ${
            isFocused ? 'flex-1 min-h-full p-5 sm:p-8 space-y-5' : 'p-4 space-y-3'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                Resumen estructurado
              </p>
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {material.title}
              </h4>
            </div>
            <div className="flex items-center gap-1.5">
              <FocusTriggerButton isFocused={isFocused} onClick={toggleFocus} />
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveNote()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{saving ? 'Guardando...' : savedNoteId ? 'Guardado en apuntes' : 'Guardar en apuntes'}</span>
              </button>
            </div>
          </div>

          {payload.summaryMarkdown && <RichMathProse text={payload.summaryMarkdown} />}

          {highlights.length > 0 && (
            <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/35 border border-blue-100 dark:border-blue-900/50 p-3 space-y-1.5">
              <p className="text-xs font-semibold text-blue-800 dark:text-blue-200">Ideas clave</p>
              <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
                {highlights.map((h, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </FocusExpandable>
  );
}

interface InlineFlashcardsCardProps {
  material: AIGeneratedMaterialItem;
}

export function InlineFlashcardsCard({ material }: InlineFlashcardsCardProps) {
  const { showToast } = useToast();
  const cards = Array.isArray((material.payload as { cards?: unknown[] })?.cards)
    ? ((material.payload as { cards: Array<{ front: string; back: string; tag?: string }> }).cards)
    : [];
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [savingEase, setSavingEase] = useState<string | null>(null);
  const [ratings, setRatings] = useState<Record<number, 'EASY' | 'NORMAL' | 'HARD'>>({});

  if (cards.length === 0) return null;
  const current = cards[Math.min(index, cards.length - 1)];

  const handleRate = async (ease: 'EASY' | 'NORMAL' | 'HARD') => {
    setSavingEase(ease);
    try {
      await apiFetch(`/api/ai/flashcards/${material.id}/progress`, {
        method: 'POST',
        body: JSON.stringify({ cardIndex: index, ease }),
      });
      setRatings((prev) => ({ ...prev, [index]: ease }));
      if (index < cards.length - 1) {
        setFlipped(false);
        setIndex((i) => i + 1);
      } else {
        showToast('Repaso de mazo completado.', 'success');
      }
    } catch {
      showToast('No se pudo guardar el progreso de la tarjeta.', 'error');
    } finally {
      setSavingEase(null);
    }
  };

  return (
    <FocusExpandable
      title={material.title}
      subtitle={`Mazo de Flashcards · Tarjeta ${index + 1} de ${cards.length}`}
      mode="overlay"
      maxWidthClass="max-w-5xl"
      className="mt-3"
    >
      {({ isFocused, toggleFocus }) => {
        const progressPct = Math.round(((index + 1) / Math.max(1, cards.length)) * 100);
        return (
          <div
            className={
              isFocused
                ? 'flex-1 h-full flex flex-col justify-between gap-6 py-2'
                : 'rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-white/95 dark:bg-slate-900/95 p-4 space-y-3'
            }
          >
            <div className="space-y-3 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    Mazo de Flashcards
                  </p>
                  <h4
                    className={`font-display font-bold text-slate-900 dark:text-white ${
                      isFocused ? 'text-xl sm:text-2xl' : 'text-sm'
                    }`}
                  >
                    {material.title}
                  </h4>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-xs sm:text-sm font-mono font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                    {index + 1} / {cards.length}
                  </span>
                  <FocusTriggerButton isFocused={isFocused} onClick={toggleFocus} compact={!isFocused} />
                </div>
              </div>

              {isFocused && (
                <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className={`w-full ${
                isFocused
                  ? 'flex-1 min-h-[50vh] rounded-3xl p-8 sm:p-14 gap-5 glass-panel shadow-lg'
                  : 'min-h-[140px] rounded-2xl p-5 gap-2 border'
              } text-center flex flex-col items-center justify-center transition-all ${
                flipped
                  ? 'border-blue-400 bg-blue-50/80 dark:bg-blue-950/40'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950/70 hover:border-blue-300'
              }`}
            >
              <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                {flipped
                  ? 'Respuesta'
                  : current.tag
                  ? `Pregunta · ${current.tag}`
                  : 'Pregunta · Pulsa para girar'}
              </span>
              <div className={isFocused ? 'max-w-3xl text-lg sm:text-2xl leading-relaxed' : 'max-w-lg'}>
                <RichMathProse text={flipped ? current.back : current.front} className="text-center font-medium" />
              </div>
              <span className="text-[11px] text-slate-400 dark:text-slate-500 pt-2">
                {flipped ? 'Pulsa para volver a la pregunta' : 'Pulsa para ver la respuesta'}
              </span>
            </button>

            <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => {
                    setFlipped(false);
                    setIndex((i) => Math.max(0, i - 1));
                  }}
                  className="glass-control inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 min-h-[42px] text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Anterior</span>
                </button>
                <button
                  type="button"
                  disabled={index >= cards.length - 1}
                  onClick={() => {
                    setFlipped(false);
                    setIndex((i) => Math.min(cards.length - 1, i + 1));
                  }}
                  className="glass-control inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 min-h-[42px] text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
                >
                  <span>Siguiente</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(['HARD', 'NORMAL', 'EASY'] as const).map((ease) => {
                  const label = ease === 'EASY' ? 'Fácil' : ease === 'NORMAL' ? 'Normal' : 'Difícil';
                  const selected = ratings[index] === ease;
                  return (
                    <button
                      key={ease}
                      type="button"
                      disabled={savingEase !== null}
                      onClick={() => void handleRate(ease)}
                      className={`rounded-xl px-4 py-2.5 min-h-[42px] text-xs font-semibold transition-colors whitespace-nowrap ${
                        selected
                          ? 'liquid-btn-primary'
                          : ease === 'EASY'
                          ? 'border border-emerald-200 dark:border-emerald-800 bg-emerald-50/75 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70'
                          : ease === 'HARD'
                          ? 'border border-amber-200 dark:border-amber-800 bg-amber-50/75 dark:bg-amber-950/35 text-amber-800 dark:text-amber-300 hover:bg-amber-100/70'
                          : 'border border-blue-200 dark:border-blue-800 bg-blue-50/75 dark:bg-blue-950/35 text-blue-700 dark:text-blue-300 hover:bg-blue-100/70'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      }}
    </FocusExpandable>
  );
}

interface InlineAssessmentCardProps {
  assessment: AIAssessmentItem;
  onExplainInWhiteboard?: (prompt: string, subjectId: string | null) => void;
}

export function InlineAssessmentCard({
  assessment: initialAssessment,
  onExplainInWhiteboard,
}: InlineAssessmentCardProps) {
  const { showToast } = useToast();
  const [assessment, setAssessment] = useState<AIAssessmentItem>(initialAssessment);
  const [answers, setAnswers] = useState<Record<string, string>>(initialAssessment.answersJson || {});
  const [submitting, setSubmitting] = useState(false);

  const isSubmitted = assessment.status === 'SUBMITTED';

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const res = await apiFetch<{ assessment: AIAssessmentItem }>(
        `/api/ai/assessments/${assessment.id}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answers }),
        }
      );
      setAssessment(res.assessment);
      showToast(`Corrección completada: ${res.assessment.scorePercent ?? 0}%`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo corregir el test.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FocusExpandable
      title={assessment.title}
      subtitle={`${assessment.kind === 'DIAGNOSTIC' ? 'Diagnóstico de nivel' : 'Test interactivo'} · ${assessment.difficulty}`}
      mode="overlay"
      maxWidthClass="max-w-6xl"
      className="mt-3"
    >
      {({ isFocused, toggleFocus }) => (
    <div
      className={`rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-white/95 dark:bg-slate-900/95 ${
        isFocused ? 'flex-1 min-h-full p-5 sm:p-8 space-y-5' : 'p-4 space-y-4'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            {assessment.kind === 'DIAGNOSTIC' ? 'Diagnóstico de nivel' : 'Test interactivo'} ·{' '}
            {assessment.difficulty}
          </p>
          <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            {assessment.title}
          </h4>
        </div>
        <div className="flex items-center gap-2">
          {isSubmitted && assessment.scorePercent !== null && (
            <span className="rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-3 py-1.5 text-xs font-mono font-bold tabular-nums text-blue-700 dark:text-blue-300">
              Nota: {assessment.scorePercent}%
            </span>
          )}
          <FocusTriggerButton isFocused={isFocused} onClick={toggleFocus} />
        </div>
      </div>

      <div className="space-y-3">
        {assessment.questionsJson.map((q) => {
          const key = String(q.index);
          const fb = assessment.feedbackJson?.[key];
          const val = answers[key] || '';

          return (
            <div
              key={q.index}
              className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 mr-1.5">
                    {q.index + 1}.
                  </span>
                  <RichMathProse text={q.prompt} className="inline-block" />
                </div>
                {fb && (
                  <span
                    className={`text-[11px] font-semibold shrink-0 ${
                      fb.isCorrect ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {fb.isCorrect ? 'Correcta' : 'Revisar'}
                  </span>
                )}
              </div>

              {q.options && q.options.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {q.options.map((opt, optIdx) => {
                    const selected = val === opt;
                    return (
                      <button
                        key={optIdx}
                        type="button"
                        disabled={isSubmitted}
                        onClick={() => setAnswers((prev) => ({ ...prev, [key]: opt }))}
                        className={`rounded-xl border px-3 py-2 min-h-[40px] text-left text-xs transition-colors ${
                          selected
                            ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-100 font-semibold'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-blue-300'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <input
                  type="text"
                  disabled={isSubmitted}
                  value={val}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [key]: e.target.value }))}
                  placeholder="Escribe tu respuesta..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 min-h-[40px] text-xs text-slate-900 dark:text-white"
                />
              )}

              {fb && (
                <div className="rounded-lg bg-white/85 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 p-2.5 text-xs space-y-1">
                  <p className="text-slate-700 dark:text-slate-200">
                    <strong>Solución:</strong> {fb.correctAnswer}
                  </p>
                  {fb.explanation && (
                    <p className="text-slate-500 dark:text-slate-400">{fb.explanation}</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!isSubmitted ? (
        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleSubmit()}
          className="liquid-btn-primary w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 min-h-[44px] text-xs font-semibold disabled:opacity-50"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>{submitting ? 'Corrigiendo...' : 'Corregir y evaluar'}</span>
        </button>
      ) : (
        <div className="space-y-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 p-3.5 text-xs">
          {assessment.recommendations && (
            <p className="text-slate-700 dark:text-slate-200">{assessment.recommendations}</p>
          )}
          {assessment.weakConcepts && assessment.weakConcepts.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-slate-600 dark:text-slate-300">
                <strong>Conceptos a reforzar:</strong> {assessment.weakConcepts.join(', ')}
              </p>
              {onExplainInWhiteboard && (
                <button
                  type="button"
                  onClick={() =>
                    onExplainInWhiteboard(
                      `Explícame paso a paso en la pizarra estos conceptos que fallé en el test "${assessment.title}": ${assessment.weakConcepts.join(', ')}`,
                      assessment.subjectId
                    )
                  }
                  className="inline-flex items-center gap-1.5 font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <Presentation className="w-3.5 h-3.5" />
                  <span>Repasar en Pizarra</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
      )}
    </FocusExpandable>
  );
}

interface InlineStudyPlanCardProps {
  plan: AIStudyPlanItem;
}

export function InlineStudyPlanCard({ plan: initialPlan }: InlineStudyPlanCardProps) {
  const { showToast } = useToast();
  const [plan, setPlan] = useState<AIStudyPlanItem>(initialPlan);
  const [syncing, setSyncing] = useState(false);

  const handleToggle = async (sessionId: string) => {
    try {
      const res = await apiFetch<{ plan: AIStudyPlanItem }>(
        `/api/ai/study-plans/${plan.id}/toggle-session`,
        {
          method: 'PATCH',
          body: JSON.stringify({ sessionId }),
        }
      );
      setPlan(res.plan);
    } catch {
      showToast('No se pudo actualizar la sesión.', 'error');
    }
  };

  const handleSyncCalendar = async () => {
    setSyncing(true);
    try {
      const res = await apiFetch<{ plan: AIStudyPlanItem; createdCount?: number }>(
        `/api/ai/study-plans/${plan.id}/sync-calendar`,
        { method: 'POST' }
      );
      setPlan(res.plan);
      showToast(
        res.createdCount
          ? `${res.createdCount} sesiones añadidas a tu calendario.`
          : 'Todas las sesiones ya estaban sincronizadas.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo sincronizar.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <FocusExpandable
      title={plan.title}
      subtitle={`Plan de estudio · Progreso ${plan.progressPercent}%`}
      mode="overlay"
      maxWidthClass="max-w-6xl"
      className="mt-3"
    >
      {({ isFocused, toggleFocus }) => (
        <div
          className={`rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-white/95 dark:bg-slate-900/95 ${
            isFocused ? 'flex-1 min-h-full p-5 sm:p-8 space-y-5' : 'p-4 space-y-3'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                Plan de estudio · Progreso {plan.progressPercent}%
              </p>
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {plan.title}
              </h4>
            </div>
            <div className="flex items-center gap-1.5">
              <FocusTriggerButton isFocused={isFocused} onClick={toggleFocus} compact />
              <button
                type="button"
                disabled={syncing}
                onClick={() => void handleSyncCalendar()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-blue-50/70 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <CalendarCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{syncing ? 'Sincronizando...' : 'Sincronizar calendario'}</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(plan.sessionsJson || []).map((s) => (
              <label
                key={s.id}
                className="py-2.5 flex items-start gap-3 cursor-pointer text-xs"
              >
                <input
                  type="checkbox"
                  checked={Boolean(s.completed)}
                  onChange={() => void handleToggle(s.id)}
                  className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <div className="min-w-0 flex-1">
                  <p
                    className={`font-medium ${
                      s.completed
                        ? 'line-through text-slate-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {s.subjectName}: {s.topic}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {s.date} · {s.startTime} ({s.durationMinutes} min) · {s.technique}
                  </p>
                </div>
              </label>
            ))}
          </div>
        </div>
      )}
    </FocusExpandable>
  );
}

interface InlineWhiteboardCardProps {
  lesson: WhiteboardLesson;
  materialId?: string | null;
  onOpenWhiteboard: (lesson: WhiteboardLesson, materialId?: string | null) => void;
  onOpenCamera?: () => void;
}

export function InlineWhiteboardCard({
  lesson,
  materialId,
  onOpenWhiteboard,
  onOpenCamera,
}: InlineWhiteboardCardProps) {
  if (lesson.needsRetake) {
    return (
      <div className="mt-3 rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-amber-900 dark:text-amber-200">
              Fotografía poco legible — por seguridad no se resolvieron datos inciertos
            </p>
            <p className="text-amber-800 dark:text-amber-300">
              {lesson.retakeReason || 'Sube una imagen más nítida y bien iluminada para resolverlo.'}
            </p>
          </div>
        </div>
        {onOpenCamera && (
          <button
            type="button"
            onClick={onOpenCamera}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap shrink-0"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Repetir foto</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Pizarra interactiva · {lesson.blocks.length} bloques</span>
        </div>
        <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
          {lesson.title}
        </h4>
        {lesson.summary && (
          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{lesson.summary}</p>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onOpenWhiteboard(lesson, materialId)}
          className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <Presentation className="w-3.5 h-3.5" />
          <span>Abrir en Pizarra</span>
        </button>
      </div>
    </div>
  );
}
