import React, { useEffect, useState } from 'react';
import { Award, Calendar, Clock, HelpCircle, X } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import type { Exam, GradeType, Subject } from '../../types/mystudent.ts';

interface PendingExam extends Exam {
  subject: Subject | null;
}

export function ExamFollowUpPrompt() {
  const { profile, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [queue, setQueue] = useState<PendingExam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [enteringGrade, setEnteringGrade] = useState(false);
  const [saving, setSaving] = useState(false);

  // Grade form fields
  const [subjectId, setSubjectId] = useState('');
  const [gradeType, setGradeType] = useState<GradeType>('NUMERIC');
  const [score, setScore] = useState('');
  const [maxScore, setMaxScore] = useState('10');
  const [gradeLabel, setGradeLabel] = useState('Apto');
  const [term, setTerm] = useState<1 | 2 | 3>(1);
  const [comment, setComment] = useState('');

  const sessionKey = profile?.id ? `mystudent_exam_followup_seen_${profile.id}` : null;

  const markSeenInSession = (examId: string) => {
    if (!sessionKey) return;
    try {
      const raw = sessionStorage.getItem(sessionKey);
      const prev: string[] = raw ? JSON.parse(raw) : [];
      if (!prev.includes(examId)) {
        sessionStorage.setItem(sessionKey, JSON.stringify([...prev, examId]));
      }
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    if (!profile?.id || !profile.onboardingCompleted) return;
    let active = true;

    const load = async () => {
      try {
        const [pendingRes, subjRes] = await Promise.all([
          apiFetch<{ pendingExams: PendingExam[] }>('/api/academic/exams/pending-followups'),
          apiFetch<{ subjects: Subject[] }>('/api/academic/subjects').catch(() => ({ subjects: [] })),
        ]);
        if (!active) return;

        let seenIds: string[] = [];
        try {
          const raw = sessionKey ? sessionStorage.getItem(sessionKey) : null;
          seenIds = raw ? JSON.parse(raw) : [];
        } catch {
          seenIds = [];
        }

        const unprompted = (pendingRes.pendingExams || []).filter((ex) => !seenIds.includes(ex.id));
        setSubjects(subjRes.subjects || []);
        setQueue(unprompted);
        if (unprompted[0]) {
          setSubjectId(unprompted[0].subjectId || subjRes.subjects?.[0]?.id || '');
          setGradeType((unprompted[0].gradeType as GradeType) || 'NUMERIC');
          setTerm(([1, 2, 3].includes(Number(unprompted[0].term)) ? Number(unprompted[0].term) : 1) as 1 | 2 | 3);
        }
      } catch {
        // non-blocking
      }
    };

    const timer = window.setTimeout(load, 1100);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [profile?.id, profile?.onboardingCompleted, sessionKey]);

  const currentExam = queue[0] || null;

  useEffect(() => {
    if (!currentExam) return;
    setEnteringGrade(false);
    setScore('');
    setMaxScore('10');
    setGradeLabel('Apto');
    setComment('');
    setSubjectId(currentExam.subjectId || subjects[0]?.id || '');
    setGradeType((currentExam.gradeType as GradeType) || 'NUMERIC');
    setTerm(([1, 2, 3].includes(Number(currentExam.term)) ? Number(currentExam.term) : 1) as 1 | 2 | 3);
  }, [currentExam, subjects]);

  if (!currentExam) return null;

  const advanceQueue = () => {
    markSeenInSession(currentExam.id);
    setQueue((prev) => prev.slice(1));
  };

  const handleAction = async (action: 'NO_GRADE_YET' | 'POSTPONE' | 'NOT_HELD') => {
    setSaving(true);
    try {
      await apiFetch(`/api/academic/exams/${currentExam.id}/grade-followup`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          ...(action === 'POSTPONE' ? { postponeHours: 24 } : {}),
        }),
      });
      if (action === 'POSTPONE') {
        showToast('Te lo volveremos a recordar más adelante.', 'info');
      } else if (action === 'NOT_HELD') {
        showToast('Examen marcado como no realizado.', 'info');
      } else {
        showToast('El examen queda pendiente de nota.', 'info');
      }
      window.dispatchEvent(new CustomEvent('mystudent:academic-refresh'));
      advanceQueue();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar el examen.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectId) {
      showToast('Selecciona una asignatura para guardar la calificación.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload =
        gradeType === 'NUMERIC'
          ? {
              action: 'SUBMIT_GRADE',
              subjectId,
              gradeType,
              score: Number(score),
              maxScore: Number(maxScore || 10),
              term,
              comment: comment.trim(),
              countsTowardAverage: true,
            }
          : gradeType === 'PASS_FAIL'
          ? {
              action: 'SUBMIT_GRADE',
              subjectId,
              gradeType,
              score: gradeLabel === 'Apto' ? 10 : 0,
              maxScore: 10,
              gradeLabel,
              term,
              comment: comment.trim(),
              countsTowardAverage: true,
            }
          : {
              action: 'SUBMIT_GRADE',
              subjectId,
              gradeType,
              score: 0,
              maxScore: 10,
              gradeLabel: gradeLabel.trim() || 'Evaluado',
              term,
              comment: comment.trim(),
              countsTowardAverage: false,
            };

      const res = await apiFetch<{ reward?: { xpAdded: number } | null }>(
        `/api/academic/exams/${currentExam.id}/grade-followup`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );

      if (res.reward?.xpAdded) {
        showToast(`Nota guardada y vinculada al examen (+${res.reward.xpAdded} XP)`, 'success');
        refreshProfile();
      } else {
        showToast('Nota guardada y vinculada al examen.', 'success');
      }
      window.dispatchEvent(new CustomEvent('mystudent:academic-refresh'));
      advanceQueue();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo registrar la nota.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const subjectName = currentExam.subject?.name || 'tu asignatura';

  return (
    <div
      role="dialog"
      aria-label="Seguimiento post-examen"
      className="fixed bottom-4 right-4 z-40 w-[calc(100vw-2rem)] max-w-md ms-spotlight-glass rounded-[var(--ms-radius-modal)] border border-[var(--ms-border-strong)] shadow-2xl p-5 space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-200"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className="h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 text-white shadow-sm"
            style={{ backgroundColor: currentExam.subject?.color || '#2563EB' }}
          >
            <Award className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
              ¿Qué tal ha ido tu examen?{queue.length > 1 ? ` · 1 de ${queue.length}` : ''}
            </p>
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white leading-snug mt-0.5">
              Has tenido un examen de <span className="notranslate" translate="no">{subjectName}</span>. ¿Ya sabes qué nota has sacado?
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5 tabular-nums">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span className="font-medium text-slate-700 dark:text-slate-200 notranslate" translate="no">
                {currentExam.title}
              </span>
              <span>·</span>
              <span>{new Date(currentExam.examDate).toLocaleDateString('es-ES')}</span>
              {(currentExam.startTime || currentExam.examTime) && (
                <>
                  <span>·</span>
                  <Clock className="w-3 h-3 shrink-0" />
                  <span>{currentExam.startTime || currentExam.examTime}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={advanceQueue}
          aria-label="Cerrar aviso por ahora"
          className="rounded-xl p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!enteringGrade ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => setEnteringGrade(true)}
            className="liquid-btn-primary rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white text-center sm:col-span-2"
          >
            Introducir nota ahora
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleAction('NO_GRADE_YET')}
            className="ms-surface-inset rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
          >
            Todavía no tengo la nota
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleAction('POSTPONE')}
            className="ms-surface-inset rounded-xl px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
          >
            Posponer
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleAction('NOT_HELD')}
            className="sm:col-span-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-red-600 hover:bg-red-50/70 dark:hover:bg-red-950/30 transition-colors flex items-center justify-center gap-1.5"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>El examen no se ha realizado</span>
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmitGrade} className="space-y-3 pt-1 border-t border-slate-200/70 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-2.5">
            <Select
              label="Asignatura"
              required
              value={subjectId}
              onChange={setSubjectId}
              placeholder="Selecciona..."
              options={subjects.map((s) => ({ value: s.id, label: s.name }))}
            />
            <Select
              label="Evaluación"
              value={String(term)}
              onChange={(val) => setTerm(Number(val) as 1 | 2 | 3)}
              options={[
                { value: '1', label: '1.er Trimestre' },
                { value: '2', label: '2.º Trimestre' },
                { value: '3', label: '3.er Trimestre' },
              ]}
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Select
              label="Tipo"
              value={gradeType}
              onChange={(val) => setGradeType(val as GradeType)}
              options={[
                { value: 'NUMERIC', label: 'Numérica' },
                { value: 'PASS_FAIL', label: 'Apto / No apto' },
                { value: 'QUALITATIVE', label: 'Cualitativa' },
              ]}
            />

            {gradeType === 'NUMERIC' ? (
              <>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--ms-text-muted)] mb-1">Nota</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={score}
                    onChange={(e) => setScore(e.target.value)}
                    placeholder="8.5"
                    className="w-full rounded-xl ms-surface-inset px-2.5 py-2 text-xs font-mono tabular-nums text-[var(--ms-text)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--ms-text-muted)] mb-1">Sobre</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={maxScore}
                    onChange={(e) => setMaxScore(e.target.value)}
                    className="w-full rounded-xl ms-surface-inset px-2.5 py-2 text-xs font-mono tabular-nums text-[var(--ms-text)]"
                  />
                </div>
              </>
            ) : gradeType === 'PASS_FAIL' ? (
              <div className="col-span-2">
                <Select
                  label="Resultado"
                  value={gradeLabel}
                  onChange={setGradeLabel}
                  options={[
                    { value: 'Apto', label: 'Apto' },
                    { value: 'No apto', label: 'No apto' },
                  ]}
                />
              </div>
            ) : (
              <div className="col-span-2">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Valoración</label>
                <input
                  type="text"
                  required
                  value={gradeLabel}
                  onChange={(e) => setGradeLabel(e.target.value)}
                  placeholder="Sobresaliente, Notable..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                />
              </div>
            )}
          </div>

          <input
            type="text"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Comentario u observación opcional..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setEnteringGrade(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium"
            >
              Volver
            </button>
            <button
              type="submit"
              disabled={saving}
              className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {saving ? 'Guardando...' : 'Guardar nota'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
