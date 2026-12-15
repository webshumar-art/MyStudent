import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Edit3,
  History,
  Lock,
  Plus,
  Save,
  Sliders,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import type {
  AnnualEvaluationSummary,
  Grade,
  GradeHistoryEntry,
  GradeType,
  GradingCategory,
  RoundingMode,
  Subject,
  SubjectTermConfig,
} from '../../types/mystudent.ts';

interface SubjectGradingOverview {
  subject: Subject;
  categories: GradingCategory[];
  termConfigs: SubjectTermConfig[];
  annual: AnnualEvaluationSummary;
}

interface GradingOverviewResponse {
  schemaReady: boolean;
  subjectsOverview: SubjectGradingOverview[];
  globalSummary: {
    termAverages: Array<{ term: number; average: number | null }>;
    annualAverage: number | null;
  };
  historyByGrade: Record<string, GradeHistoryEntry[]>;
}

const ROUNDING_LABELS: Array<{ value: RoundingMode; label: string }> = [
  { value: 'TWO_DECIMALS', label: '2 decimales' },
  { value: 'ONE_DECIMAL', label: '1 decimal' },
  { value: 'INTEGER', label: 'Entero (sin decimales)' },
  { value: 'NONE', label: 'Exacto (sin redondear)' },
];

export function GradingWorkspace({
  subjects,
  grades,
  fixedSubjectId,
  onOpenNewGrade,
  onDataChanged,
}: {
  subjects: Subject[];
  grades: Grade[];
  fixedSubjectId?: string;
  onOpenNewGrade: (presetSubjectId?: string, presetTerm?: 1 | 2 | 3) => void;
  onDataChanged: () => void;
}) {
  const { showToast } = useToast();
  const [overview, setOverview] = useState<GradingOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    fixedSubjectId || subjects[0]?.id || ''
  );
  const [activeTab, setActiveTab] = useState<1 | 2 | 3 | 'ANNUAL'>(1);

  // Category editor drafts
  const [catDrafts, setCatDrafts] = useState<Array<{ id?: string; name: string; weightPct: string }>>([]);
  const [savingCats, setSavingCats] = useState(false);

  // Official grade + rounding drafts
  const [roundingDraft, setRoundingDraft] = useState<RoundingMode>('TWO_DECIMALS');
  const [officialScoreDraft, setOfficialScoreDraft] = useState('');
  const [officialMaxDraft, setOfficialMaxDraft] = useState('10');
  const [officialLabelDraft, setOfficialLabelDraft] = useState('');
  const [officialCommentDraft, setOfficialCommentDraft] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  // Annual weights drafts
  const [annualW1, setAnnualW1] = useState('33.34');
  const [annualW2, setAnnualW2] = useState('33.33');
  const [annualW3, setAnnualW3] = useState('33.33');

  // Edit grade modal
  const [editingGrade, setEditingGrade] = useState<Grade | null>(null);
  const [editName, setEditName] = useState('');
  const [editScore, setEditScore] = useState('');
  const [editMaxScore, setEditMaxScore] = useState('10');
  const [editType, setEditType] = useState<GradeType>('NUMERIC');
  const [editLabel, setEditLabel] = useState('');
  const [editTerm, setEditTerm] = useState<1 | 2 | 3>(1);
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editCounts, setEditCounts] = useState(true);
  const [editComment, setEditComment] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editPubType, setEditPubType] = useState<'UNCHANGED' | 'IMMEDIATE' | 'SCHEDULED' | 'MANUAL'>('UNCHANGED');
  const [editPubAt, setEditPubAt] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // History modal
  const [historyGrade, setHistoryGrade] = useState<Grade | null>(null);

  useEffect(() => {
    if (fixedSubjectId) {
      setSelectedSubjectId(fixedSubjectId);
    } else if (!selectedSubjectId && subjects.length > 0) {
      setSelectedSubjectId(subjects[0].id);
    } else if (selectedSubjectId && !subjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(subjects[0]?.id || '');
    }
  }, [fixedSubjectId, subjects, selectedSubjectId]);

  const loadOverview = useCallback(async () => {
    try {
      const qs = fixedSubjectId ? `?subjectId=${encodeURIComponent(fixedSubjectId)}` : '';
      const data = await apiFetch<GradingOverviewResponse>(`/api/academic/grading/overview${qs}`);
      setOverview(data);
    } catch {
      // Non-fatal fallback
    } finally {
      setLoading(false);
    }
  }, [fixedSubjectId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, grades.length]);

  const activeSubjectOverview = useMemo(() => {
    if (!overview) return null;
    const id = fixedSubjectId || selectedSubjectId;
    return overview.subjectsOverview.find((so) => so.subject.id === id) || overview.subjectsOverview[0] || null;
  }, [overview, fixedSubjectId, selectedSubjectId]);

  // Sync drafts when switching subject or term tab
  useEffect(() => {
    if (!activeSubjectOverview) return;
    if (activeTab === 'ANNUAL') {
      const annual = activeSubjectOverview.annual;
      setRoundingDraft(annual.roundingMode);
      setAnnualW1(String(annual.annualWeights.t1));
      setAnnualW2(String(annual.annualWeights.t2));
      setAnnualW3(String(annual.annualWeights.t3));
      setOfficialScoreDraft(
        annual.officialAnnualGrade.score !== null ? String(annual.officialAnnualGrade.score) : ''
      );
      setOfficialMaxDraft(String(annual.officialAnnualGrade.maxScore || 10));
      setOfficialLabelDraft(annual.officialAnnualGrade.label || '');
      setOfficialCommentDraft(annual.officialAnnualGrade.comment || '');
      setCatDrafts([]);
      return;
    }

    const termCats = activeSubjectOverview.categories.filter((c) => Number(c.term) === activeTab);
    setCatDrafts(
      termCats.map((c) => ({ id: c.id, name: c.name, weightPct: String(c.weightPct) }))
    );

    const termSummary = activeSubjectOverview.annual.terms[activeTab - 1];
    setRoundingDraft(termSummary.roundingMode);
    setOfficialScoreDraft(
      termSummary.officialGrade.score !== null ? String(termSummary.officialGrade.score) : ''
    );
    setOfficialMaxDraft(String(termSummary.officialGrade.maxScore || 10));
    setOfficialLabelDraft(termSummary.officialGrade.label || '');
    setOfficialCommentDraft(termSummary.officialGrade.comment || '');
  }, [activeSubjectOverview, activeTab]);

  const weightDraftSum = useMemo(() => {
    const total = catDrafts.reduce((acc, c) => acc + (Number(c.weightPct) || 0), 0);
    return Math.round(total * 100) / 100;
  }, [catDrafts]);

  const annualWeightSum = useMemo(() => {
    const total = (Number(annualW1) || 0) + (Number(annualW2) || 0) + (Number(annualW3) || 0);
    return Math.round(total * 100) / 100;
  }, [annualW1, annualW2, annualW3]);

  const saveCategories = async () => {
    if (!activeSubjectOverview || activeTab === 'ANNUAL') return;
    if (catDrafts.length > 0 && Math.abs(weightDraftSum - 100) > 0.05) {
      showToast(`Las categorías deben sumar exactamente 100% (ahora suman ${weightDraftSum}%).`, 'error');
      return;
    }
    setSavingCats(true);
    try {
      await apiFetch('/api/academic/grading/categories/bulk', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: activeSubjectOverview.subject.id,
          term: activeTab,
          categories: catDrafts.map((c) => ({
            id: c.id,
            name: c.name.trim(),
            weightPct: Number(c.weightPct || 0),
          })),
        }),
      });
      showToast('Ponderaciones guardadas.', 'success');
      await loadOverview();
      onDataChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudieron guardar las categorías.', 'error');
    } finally {
      setSavingCats(false);
    }
  };

  const saveTermConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubjectOverview) return;
    const termNum = activeTab === 'ANNUAL' ? 0 : activeTab;
    if (activeTab === 'ANNUAL' && Math.abs(annualWeightSum - 100) > 0.05) {
      showToast(`Los pesos de los 3 trimestres deben sumar 100% (ahora ${annualWeightSum}%).`, 'error');
      return;
    }
    setSavingConfig(true);
    try {
      await apiFetch('/api/academic/grading/term-config', {
        method: 'PUT',
        body: JSON.stringify({
          subjectId: activeSubjectOverview.subject.id,
          term: termNum,
          roundingMode: roundingDraft,
          officialScore: officialScoreDraft.trim() === '' ? null : Number(officialScoreDraft),
          officialMaxScore: Number(officialMaxDraft || 10),
          officialLabel: officialLabelDraft.trim(),
          officialComment: officialCommentDraft.trim(),
          ...(activeTab === 'ANNUAL'
            ? {
                annualWeightsJson: {
                  t1: Number(annualW1 || 0),
                  t2: Number(annualW2 || 0),
                  t3: Number(annualW3 || 0),
                },
              }
            : {}),
        }),
      });
      showToast('Configuración y nota oficial guardadas.', 'success');
      await loadOverview();
      onDataChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar la configuración.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const openEditModal = (g: Grade) => {
    setEditingGrade(g);
    setEditName(g.assessmentName);
    setEditScore(String(g.score));
    setEditMaxScore(String(g.maxScore));
    setEditType((g.gradeType as GradeType) || 'NUMERIC');
    setEditLabel(g.gradeLabel || '');
    const t = ([1, 2, 3].includes(Number(g.term)) ? Number(g.term) : 1) as 1 | 2 | 3;
    setEditTerm(t);
    setEditCategoryId(g.categoryId || '');
    setEditCounts(g.countsTowardAverage !== false);
    setEditComment(g.comment || '');
    setEditReason('');
    setEditPubType('UNCHANGED');
    setEditPubAt('');
  };

  const submitGradeEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGrade) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/api/academic/grades/${editingGrade.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          assessmentName: editName.trim(),
          score: editType === 'PASS_FAIL' ? (editLabel === 'Apto' ? 10 : 0) : Number(editScore || 0),
          maxScore: editType === 'NUMERIC' ? Number(editMaxScore || 10) : 10,
          gradeType: editType,
          gradeLabel: editType === 'NUMERIC' ? '' : editLabel,
          term: editTerm,
          categoryId: editCategoryId || null,
          countsTowardAverage: editCounts,
          comment: editComment.trim(),
          reason: editReason.trim() || 'Actualización desde panel de evaluaciones',
          ...(editPubType !== 'UNCHANGED'
            ? {
                publication: {
                  publicationType: editPubType,
                  scheduledAt:
                    editPubType === 'SCHEDULED' && editPubAt
                      ? new Date(editPubAt).toISOString()
                      : null,
                  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid',
                },
              }
            : {}),
        }),
      });
      showToast('Calificación actualizada y registrada en historial.', 'success');
      setEditingGrade(null);
      await loadOverview();
      onDataChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar la nota.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const deleteGrade = async (id: string) => {
    try {
      await apiFetch(`/api/academic/grades/${id}`, { method: 'DELETE' });
      showToast('Calificación eliminada.', 'info');
      await loadOverview();
      onDataChanged();
    } catch {
      showToast('No se pudo eliminar la nota.', 'error');
    }
  };

  if (loading && !overview) {
    return (
      <div className="ms-surface rounded-2xl p-6 text-xs text-slate-500">
        Cargando sistema inteligente de evaluaciones...
      </div>
    );
  }

  if (subjects.length === 0) {
    return null;
  }

  const subjectGrades = activeSubjectOverview
    ? grades.filter((g) => g.subjectId === activeSubjectOverview.subject.id)
    : [];

  const termGrades =
    activeTab === 'ANNUAL'
      ? subjectGrades
      : subjectGrades.filter((g) => {
          if (g.term && [1, 2, 3].includes(Number(g.term))) return Number(g.term) === activeTab;
          const m = new Date(g.gradedAt).getMonth() + 1;
          const inferred = m >= 9 ? 1 : m <= 3 ? 2 : 3;
          return inferred === activeTab;
        });

  const activeTermSummary =
    activeSubjectOverview && activeTab !== 'ANNUAL'
      ? activeSubjectOverview.annual.terms[activeTab - 1]
      : null;

  const subjectCategoriesForEdit = activeSubjectOverview
    ? activeSubjectOverview.categories.filter((c) => Number(c.term) === editTerm)
    : [];

  return (
    <div className="space-y-5">
      {/* Global multi-subject term bar when not locked to one subject */}
      {!fixedSubjectId && overview && (
        <div className="ms-surface rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Resumen global del curso
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--ms-text-muted)]">Asignatura:</span>
              <Select
                value={selectedSubjectId}
                onChange={setSelectedSubjectId}
                options={subjects.map((s) => ({ value: s.id, label: s.name }))}
                className="min-w-[190px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {overview.globalSummary.termAverages.map((ta) => (
              <div
                key={ta.term}
                className="rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-3.5 py-2.5"
              >
                <p className="text-[11px] font-medium text-slate-500">Media {ta.term}.º Trimestre</p>
                <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                  {ta.average !== null ? `${ta.average}/10` : '—'}
                </p>
              </div>
            ))}
            <div className="rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/60 px-3.5 py-2.5">
              <p className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                Media anual global
              </p>
              <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-blue-700 dark:text-blue-200">
                {overview.globalSummary.annualAverage !== null
                  ? `${overview.globalSummary.annualAverage}/10`
                  : '—'}
              </p>
            </div>
          </div>
        </div>
      )}

      {activeSubjectOverview && (
        <div className="ms-surface rounded-3xl p-5 sm:p-6 space-y-5">
          {/* Header + Term Tabs */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className="h-3 w-3 rounded-full shrink-0"
                style={{ backgroundColor: activeSubjectOverview.subject.color }}
              />
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Evaluaciones y ponderaciones ·{' '}
                  <span className="notranslate" translate="no">
                    {activeSubjectOverview.subject.name}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  La media calculada se adapta a tus porcentajes y nunca sobrescribe tu nota oficial manual.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl ms-surface-inset">
                {([1, 2, 3, 'ANNUAL'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      activeTab === tab
                        ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab === 'ANNUAL' ? 'Resumen anual' : `${tab}.º Trim.`}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  onOpenNewGrade(
                    activeSubjectOverview.subject.id,
                    activeTab === 'ANNUAL' ? 1 : activeTab
                  )
                }
                className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[36px] text-xs font-semibold text-white whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nueva nota</span>
              </button>
            </div>
          </div>

          {/* KPI Strip: Calculated Average vs Manual Official Grade */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-white/80 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {activeTab === 'ANNUAL'
                  ? 'Media anual calculada (MyStudent)'
                  : `Media ${activeTab}.º Trimestre (MyStudent)`}
              </p>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold tabular-nums text-blue-700 dark:text-blue-300">
                  {activeTab === 'ANNUAL'
                    ? activeSubjectOverview.annual.calculatedAnnual !== null
                      ? `${activeSubjectOverview.annual.calculatedAnnual}/10`
                      : '—'
                    : activeTermSummary?.calculatedAverage !== null && activeTermSummary
                    ? `${activeTermSummary.calculatedAverage}/10`
                    : '—'}
                </span>
                {activeTermSummary && activeTermSummary.calculationMethod === 'WEIGHTED' && (
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    ({activeTermSummary.evaluatedWeightPct}% evaluado)
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                {activeTab === 'ANNUAL'
                  ? `Basada en ${activeSubjectOverview.annual.evaluatedTermsCount} trimestre(s) evaluados`
                  : activeTermSummary?.calculationMethod === 'WEIGHTED'
                  ? 'Cálculo ponderado por categorías'
                  : activeTermSummary?.calculationMethod === 'SIMPLE'
                  ? 'Media simple (sin categorías ponderadas)'
                  : 'Sin notas computables en este trimestre'}
              </p>
            </div>

            <div className="rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-800/50 p-4 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                <Lock className="w-3 h-3" />
                <span>
                  {activeTab === 'ANNUAL'
                    ? 'Nota oficial final (manual)'
                    : `Nota oficial ${activeTab}.º Trim. (manual)`}
                </span>
              </p>
              {(() => {
                const off =
                  activeTab === 'ANNUAL'
                    ? activeSubjectOverview.annual.officialAnnualGrade
                    : activeTermSummary?.officialGrade;
                return off && off.score !== null ? (
                  <>
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                        {off.score}/{off.maxScore}
                      </span>
                      {off.label && (
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          · {off.label}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80 truncate">
                      {off.comment || 'Guardada manualmente · No se sobrescribe automáticamente'}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-mono text-2xl font-bold text-slate-400">—</p>
                    <p className="text-[11px] text-slate-500">
                      Introduce la nota de tu boletín oficial abajo.
                    </p>
                  </>
                );
              })()}
            </div>

            {/* Cross-term Evolution mini visualization */}
            <div className="rounded-2xl bg-white/80 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <span>Evolución T1 → T3</span>
                {activeSubjectOverview.annual.trendDelta !== null && (
                  <span
                    className={`font-mono tabular-nums ${
                      activeSubjectOverview.annual.trendDelta >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {activeSubjectOverview.annual.trendDelta >= 0 ? '+' : ''}
                    {activeSubjectOverview.annual.trendDelta}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 items-end h-12 pt-1">
                {activeSubjectOverview.annual.terms.map((t) => {
                  const val = t.calculatedAverage;
                  const pct = val !== null ? Math.max(8, Math.min(100, (val / 10) * 100)) : 6;
                  return (
                    <div key={t.term} className="flex flex-col items-center justify-end h-full gap-1">
                      <div className="w-full flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t-md transition-all ${
                            val !== null
                              ? 'bg-blue-600/85 dark:bg-blue-500/85'
                              : 'bg-slate-200 dark:bg-slate-800'
                          }`}
                          style={{ height: `${pct}%` }}
                          title={`Trimestre ${t.term}: ${val !== null ? `${val}/10` : 'Sin notas'}`}
                        />
                      </div>
                      <span className="text-[10px] font-mono tabular-nums text-slate-500">
                        T{t.term} {val !== null ? val : '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* TERM VIEW: WEIGHTED CATEGORIES + MANUAL OFFICIAL GRADE + GRADES LIST */}
          {activeTab !== 'ANNUAL' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Weighting Categories Configurator */}
              <div className="lg:col-span-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-blue-600" />
                    <span>Categorías y porcentajes ({activeTab}.º Trimestre)</span>
                  </h4>
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      catDrafts.length === 0 || Math.abs(weightDraftSum - 100) <= 0.05
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    Suma: {weightDraftSum}%
                  </span>
                </div>

                {catDrafts.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Sin categorías configuradas (se aplica media simple). Añade categorías si tu profesor evalúa por bloques (ej. Exámenes 60%, Trabajos 40%).
                  </p>
                ) : (
                  <div className="space-y-2">
                    {catDrafts.map((cat, idx) => {
                      const breakdown = activeTermSummary?.categoryBreakdown.find(
                        (b) => b.categoryId === cat.id
                      );
                      return (
                        <div key={cat.id || `new-${idx}`} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={cat.name}
                            onChange={(e) =>
                              setCatDrafts((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it))
                              )
                            }
                            placeholder="Ej. Exámenes"
                            className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                          />
                          <div className="flex items-center gap-1 w-24">
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              max="100"
                              value={cat.weightPct}
                              onChange={(e) =>
                                setCatDrafts((prev) =>
                                  prev.map((it, i) =>
                                    i === idx ? { ...it, weightPct: e.target.value } : it
                                  )
                                )
                              }
                              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono tabular-nums text-right"
                            />
                            <span className="text-xs text-slate-500">%</span>
                          </div>
                          {breakdown && breakdown.averageOnTen !== null && (
                            <span className="font-mono text-[11px] font-semibold tabular-nums text-blue-600 dark:text-blue-400 w-14 text-right">
                              {breakdown.averageOnTen}/10
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setCatDrafts((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label="Quitar categoría"
                            className="p-1 text-slate-400 hover:text-red-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCatDrafts((prev) => [...prev, { name: '', weightPct: '0' }])
                    }
                    className="ms-surface-inset inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Añadir categoría</span>
                  </button>

                  <button
                    type="button"
                    disabled={savingCats || (catDrafts.length > 0 && Math.abs(weightDraftSum - 100) > 0.05)}
                    onClick={() => void saveCategories()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingCats ? 'Guardando...' : 'Guardar ponderación'}</span>
                  </button>
                </div>
              </div>

              {/* Manual Official Term Grade + Rounding Config */}
              <form
                onSubmit={saveTermConfig}
                className="lg:col-span-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Nota oficial manual y redondeo ({activeTab}.º Trimestre)</span>
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Nota oficial
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={officialScoreDraft}
                      onChange={(e) => setOfficialScoreDraft(e.target.value)}
                      placeholder="Ej. 8"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Sobre</label>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      value={officialMaxDraft}
                      onChange={(e) => setOfficialMaxDraft(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <Select
                      label="Redondeo"
                      value={roundingDraft}
                      onChange={(val) => setRoundingDraft(val as RoundingMode)}
                      options={ROUNDING_LABELS.map((r) => ({ value: r.value, label: r.label }))}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={officialLabelDraft}
                    onChange={(e) => setOfficialLabelDraft(e.target.value)}
                    placeholder="Mención oficial (ej. Notable, Apto)"
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={officialCommentDraft}
                    onChange={(e) => setOfficialCommentDraft(e.target.value)}
                    placeholder="Observación del boletín..."
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={savingConfig}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{savingConfig ? 'Guardando...' : 'Guardar nota oficial'}</span>
                  </button>
                </div>
              </form>
            </div>
          ) : (
            /* ANNUAL SUMMARY CONFIG + COMPARISON TABLE */
            <div className="space-y-4">
              <form
                onSubmit={saveTermConfig}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                    Pesos trimestrales para nota anual y nota oficial final
                  </h4>
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      Math.abs(annualWeightSum - 100) <= 0.05
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600'
                    }`}
                  >
                    Suma trimestres: {annualWeightSum}%
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Peso T1 (%)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={annualW1}
                      onChange={(e) => setAnnualW1(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Peso T2 (%)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={annualW2}
                      onChange={(e) => setAnnualW2(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Peso T3 (%)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={annualW3}
                      onChange={(e) => setAnnualW3(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <Select
                      label="Redondeo anual"
                      value={roundingDraft}
                      onChange={(val) => setRoundingDraft(val as RoundingMode)}
                      options={ROUNDING_LABELS.map((r) => ({ value: r.value, label: r.label }))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Nota oficial final</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={officialScoreDraft}
                      onChange={(e) => setOfficialScoreDraft(e.target.value)}
                      placeholder="Ej. 8"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={savingConfig || Math.abs(annualWeightSum - 100) > 0.05}
                      className="w-full rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {savingConfig ? 'Guardando...' : 'Guardar anual'}
                    </button>
                  </div>
                </div>
              </form>

              <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/80 dark:bg-slate-900/80 text-slate-500 border-b border-slate-200/80 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Evaluación</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Notas</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Media calculada</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Nota oficial manual</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800">
                    {activeSubjectOverview.annual.terms.map((ts) => (
                      <tr key={ts.term}>
                        <td className="px-4 py-2.5 font-semibold text-slate-800 dark:text-slate-100">
                          {ts.term}.º Trimestre
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                          {ts.gradesCount}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                          {ts.calculatedAverage !== null ? `${ts.calculatedAverage}/10` : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                          {ts.officialGrade.score !== null
                            ? `${ts.officialGrade.score}/${ts.officialGrade.maxScore}`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Term / Subject Grades Table */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {activeTab === 'ANNUAL'
                ? `Todas las calificaciones del curso (${termGrades.length})`
                : `Calificaciones del ${activeTab}.º Trimestre (${termGrades.length})`}
            </h4>
            {termGrades.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No hay calificaciones registradas en esta vista todavía.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/70 dark:bg-slate-900/60 text-slate-500 border-b border-slate-200/70 dark:border-slate-800">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold">Evaluación</th>
                      <th className="px-3.5 py-2.5 font-semibold">Categoría</th>
                      <th className="px-3.5 py-2.5 font-semibold">Fecha</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Nota</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {termGrades.map((g) => {
                      const catName = g.categoryId
                        ? activeSubjectOverview.categories.find((c) => c.id === g.categoryId)?.name || '—'
                        : 'Sin categoría';
                      const histCount = overview?.historyByGrade?.[g.id]?.length || 0;
                      return (
                        <tr key={g.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                          <td className="px-3.5 py-2.5">
                            <p className="font-semibold text-slate-900 dark:text-white notranslate" translate="no">
                              {g.assessmentName}
                            </p>
                            {g.comment && <p className="text-[11px] text-slate-500">{g.comment}</p>}
                            {g.countsTowardAverage === false && (
                              <span className="text-[10px] text-amber-600 dark:text-amber-400">
                                No computa en la media
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-300">{catName}</td>
                          <td className="px-3.5 py-2.5 font-mono tabular-nums text-slate-500">
                            {new Date(g.gradedAt).toLocaleDateString('es-ES')}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono font-bold tabular-nums text-blue-700 dark:text-blue-300">
                            {g.gradeType && g.gradeType !== 'NUMERIC' && g.gradeLabel
                              ? g.gradeLabel
                              : `${g.score}/${g.maxScore}`}
                          </td>
                          <td className="px-3.5 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              {histCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setHistoryGrade(g)}
                                  title={`Historial (${histCount} cambios)`}
                                  className="rounded-lg p-1.5 text-slate-400 hover:text-blue-600"
                                >
                                  <History className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditModal(g)}
                                title="Editar nota"
                                className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteGrade(g.id)}
                                title="Eliminar nota"
                                className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Edit Grade (logs history automatically) */}
      <Modal
        open={Boolean(editingGrade)}
        onClose={() => setEditingGrade(null)}
        title="Editar calificación"
      >
        <form onSubmit={submitGradeEdit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Nombre de la prueba</label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <Select
              label="Trimestre"
              value={String(editTerm)}
              onChange={(val) => {
                setEditTerm(Number(val) as 1 | 2 | 3);
                setEditCategoryId('');
              }}
              options={[
                { value: '1', label: '1.er Trimestre' },
                { value: '2', label: '2.º Trimestre' },
                { value: '3', label: '3.er Trimestre' },
              ]}
            />

            <Select
              label="Categoría"
              value={editCategoryId}
              onChange={setEditCategoryId}
              options={[
                { value: '', label: 'Sin categoría' },
                ...subjectCategoriesForEdit.map((c) => ({
                  value: c.id,
                  label: `${c.name} (${c.weightPct}%)`,
                })),
              ]}
            />

            <Select
              label="Tipo"
              value={editType}
              onChange={(val) => setEditType(val as GradeType)}
              options={[
                { value: 'NUMERIC', label: 'Numérica' },
                { value: 'PASS_FAIL', label: 'Apto / No apto' },
                { value: 'QUALITATIVE', label: 'Cualitativa' },
              ]}
            />
          </div>

          {editType === 'NUMERIC' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Calificación</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={editScore}
                  onChange={(e) => setEditScore(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Nota máxima</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={editMaxScore}
                  onChange={(e) => setEditMaxScore(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
            </div>
          ) : editType === 'PASS_FAIL' ? (
            <Select
              label="Resultado"
              value={editLabel || 'Apto'}
              onChange={setEditLabel}
              options={[
                { value: 'Apto', label: 'Apto' },
                { value: 'No apto', label: 'No apto' },
              ]}
            />
          ) : (
            <div>
              <label className="block text-xs font-medium mb-1">Valoración cualitativa</label>
              <input
                type="text"
                required
                value={editLabel}
                onChange={(e) => setEditLabel(e.target.value)}
                placeholder="Sobresaliente, Muy bien..."
                className="w-full rounded-xl ms-surface-inset px-3 py-2 text-sm text-[var(--ms-text)]"
              />
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-[var(--ms-text-muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={editCounts}
              onChange={(e) => setEditCounts(e.target.checked)}
            />
            <span>Computar esta nota en la media calculada</span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={editComment}
              onChange={(e) => setEditComment(e.target.value)}
              placeholder="Comentario opcional"
              className="rounded-xl ms-surface-inset px-3 py-2 text-xs text-[var(--ms-text)]"
            />
            <input
              type="text"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="Motivo de edición (ej. Revisión)"
              className="rounded-xl ms-surface-inset px-3 py-2 text-xs text-[var(--ms-text)]"
            />
          </div>

          <div className="rounded-xl ms-surface-inset p-3 space-y-2">
            <Select
              label="Visibilidad en MyStudent Family"
              value={editPubType}
              onChange={(val) =>
                setEditPubType(
                  val as 'UNCHANGED' | 'IMMEDIATE' | 'SCHEDULED' | 'MANUAL'
                )
              }
              options={[
                { value: 'UNCHANGED', label: 'Mantener estado actual de publicación' },
                { value: 'IMMEDIATE', label: 'Publicar inmediatamente para familia' },
                { value: 'SCHEDULED', label: 'Programar fecha de publicación' },
                { value: 'MANUAL', label: 'Ocultar / dejar privada (solo manual)' },
              ]}
            />
            {editPubType === 'SCHEDULED' && (
              <input
                type="datetime-local"
                required
                value={editPubAt}
                onChange={(e) => setEditPubAt(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-mono"
              />
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingGrade(null)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {savingEdit ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Grade Edit History */}
      <Modal
        open={Boolean(historyGrade)}
        onClose={() => setHistoryGrade(null)}
        title={`Historial de cambios · ${historyGrade?.assessmentName || ''}`}
      >
        {historyGrade && (
          <div className="space-y-3">
            {(overview?.historyByGrade?.[historyGrade.id] || []).map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {entry.previousLabel || `${entry.previousScore}/${entry.previousMaxScore}`} →{' '}
                    {entry.newLabel || `${entry.newScore}/${entry.newMaxScore}`}
                  </span>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {new Date(entry.changedAt).toLocaleString('es-ES')}
                  </span>
                </div>
                {entry.reason && <p className="text-slate-600 dark:text-slate-300">{entry.reason}</p>}
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
