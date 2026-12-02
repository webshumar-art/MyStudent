import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CalendarCheck,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  HelpCircle,
  Layers,
  Loader2,
  Presentation,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { HomeworkCameraModal } from './HomeworkCameraModal.tsx';
import type {
  AIAssessmentItem,
  AIDocumentItem,
  AIExamOption,
  AIFlashcardProgressItem,
  AIGeneratedMaterialItem,
  AINoteOption,
  AIStorageMode,
  AIStudyPlanItem,
  AISubjectOption,
  WhiteboardLesson,
} from './types.ts';

interface AIStudyToolsProps {
  activeTool: 'summarize' | 'flashcards' | 'assessments' | 'homework' | 'study_plan';
  subjects: AISubjectOption[];
  documents: AIDocumentItem[];
  notes: AINoteOption[];
  exams: AIExamOption[];
  initialSubjectId?: string | null;
  initialPrompt?: string;
  initialNoteId?: string | null;
  onCreditsChanged: () => void;
  onAskTutor: (prompt: string, subjectId?: string | null) => void;
  onUploadDocument?: (
    file: File,
    subjectId: string | null,
    storageMode?: AIStorageMode
  ) => Promise<AIDocumentItem | null>;
  onOpenWhiteboard?: (payload: {
    prompt?: string;
    lesson?: WhiteboardLesson | null;
    subjectId?: string | null;
  }) => void;
}

const SUMMARY_MODES = [
  { id: 'BRIEF', label: 'Resumen breve' },
  { id: 'COMPLETE', label: 'Resumen completo' },
  { id: 'SECTIONS', label: 'Por secciones' },
  { id: 'OUTLINE', label: 'Esquema de estudio' },
  { id: 'CONCEPTS', label: 'Conceptos clave' },
  { id: 'DEFINITIONS', label: 'Definiciones' },
  { id: 'DATES', label: 'Fechas / hechos' },
  { id: 'FORMULAS', label: 'Fórmulas' },
  { id: 'KEYWORDS', label: 'Palabras clave' },
  { id: 'REVIEW_QUESTIONS', label: 'Preguntas de repaso' },
] as const;

const QUESTION_TYPES = [
  { id: 'MULTIPLE_CHOICE', label: 'Opción múltiple' },
  { id: 'TRUE_FALSE', label: 'Verdadero / Falso' },
  { id: 'SHORT_ANSWER', label: 'Respuesta corta' },
  { id: 'FILL_BLANK', label: 'Completar huecos' },
  { id: 'ESSAY', label: 'Desarrollo' },
  { id: 'PRACTICAL', label: 'Caso práctico' },
] as const;

export function AIStudyTools({
  activeTool,
  subjects,
  documents,
  notes,
  exams,
  initialSubjectId,
  initialPrompt,
  initialNoteId,
  onCreditsChanged,
  onAskTutor,
  onUploadDocument,
  onOpenWhiteboard,
}: AIStudyToolsProps) {
  const { showToast } = useToast();

  // Shared context pickers
  const [subjectId, setSubjectId] = useState(initialSubjectId || '');
  const [docId, setDocId] = useState('');
  const [noteId, setNoteId] = useState(initialNoteId || '');

  // Saved data
  const [materials, setMaterials] = useState<AIGeneratedMaterialItem[]>([]);
  const [flashProgress, setFlashProgress] = useState<AIFlashcardProgressItem[]>([]);
  const [assessments, setAssessments] = useState<AIAssessmentItem[]>([]);
  const [studyPlans, setStudyPlans] = useState<AIStudyPlanItem[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // Summarizer state
  const [summaryMode, setSummaryMode] = useState<(typeof SUMMARY_MODES)[number]['id']>('BRIEF');
  const [summaryText, setSummaryText] = useState(initialPrompt || '');
  const [summaryTitle, setSummaryTitle] = useState('');
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [activeSummary, setActiveSummary] = useState<AIGeneratedMaterialItem | null>(null);
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);

  // Flashcards state
  const [flashTopic, setFlashTopic] = useState(initialPrompt || '');
  const [flashCount, setFlashCount] = useState(10);
  const [generatingFlash, setGeneratingFlash] = useState(false);
  const [activeDeck, setActiveDeck] = useState<AIGeneratedMaterialItem | null>(null);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Assessment (Tests & Diagnostics) state
  const [assessKind, setAssessKind] = useState<'TEST' | 'DIAGNOSTIC'>('TEST');
  const [assessTopic, setAssessTopic] = useState(initialPrompt || '');
  const [assessCount, setAssessCount] = useState<5 | 10 | 15 | 20>(10);
  const [assessDifficulty, setAssessDifficulty] = useState<'EASY' | 'MEDIUM' | 'HARD'>('MEDIUM');
  const [selectedQTypes, setSelectedQTypes] = useState<string[]>([
    'MULTIPLE_CHOICE',
    'TRUE_FALSE',
    'SHORT_ANSWER',
  ]);
  const [practiceWithSolutions, setPracticeWithSolutions] = useState(false);
  const [generatingAssess, setGeneratingAssess] = useState(false);
  const [activeAssessment, setActiveAssessment] = useState<AIAssessmentItem | null>(null);
  const [answersMap, setAnswersMap] = useState<Record<string, string>>({});
  const [submittingAssess, setSubmittingAssess] = useState(false);

  // Homework state
  const [hwMode, setHwMode] = useState<'STEP_BY_STEP' | 'CHECK_WORK' | 'HINT_ONLY'>('STEP_BY_STEP');
  const [hwPrompt, setHwPrompt] = useState(initialPrompt || '');
  const [generatingHw, setGeneratingHw] = useState(false);
  const [activeHomework, setActiveHomework] = useState<AIGeneratedMaterialItem | null>(null);
  const [hwCameraOpen, setHwCameraOpen] = useState(false);
  const [uploadingHwPhoto, setUploadingHwPhoto] = useState(false);

  // Study Planner state
  const [planHorizon, setPlanHorizon] = useState<'DAILY' | 'WEEKLY' | 'EXAM_PREP'>('WEEKLY');
  const [hoursPerDay, setHoursPerDay] = useState(2);
  const [preferredWindow, setPreferredWindow] = useState('Tarde (16:30–20:30)');
  const [examDate, setExamDate] = useState('');
  const [planGoal, setPlanGoal] = useState(initialPrompt || '');
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [activePlan, setActivePlan] = useState<AIStudyPlanItem | null>(null);
  const [syncingCalendar, setSyncingCalendar] = useState(false);

  useEffect(() => {
    if (initialSubjectId !== undefined) setSubjectId(initialSubjectId || '');
  }, [initialSubjectId]);

  useEffect(() => {
    if (initialNoteId !== undefined) setNoteId(initialNoteId || '');
  }, [initialNoteId]);

  useEffect(() => {
    if (!initialPrompt) return;
    setSummaryText((prev) => prev || initialPrompt);
    setFlashTopic((prev) => prev || initialPrompt);
    setAssessTopic((prev) => prev || initialPrompt);
    setHwPrompt((prev) => prev || initialPrompt);
    setPlanGoal((prev) => prev || initialPrompt);
  }, [initialPrompt]);

  const loadAll = useCallback(async () => {
    try {
      const [matRes, assessRes, planRes] = await Promise.all([
        apiFetch<{
          materials: AIGeneratedMaterialItem[];
          flashcardProgress: AIFlashcardProgressItem[];
        }>('/api/ai/materials'),
        apiFetch<{ assessments: AIAssessmentItem[] }>('/api/ai/assessments'),
        apiFetch<{ plans: AIStudyPlanItem[] }>('/api/ai/study-plans'),
      ]);
      setMaterials(matRes.materials);
      setFlashProgress(matRes.flashcardProgress);
      setAssessments(assessRes.assessments);
      setStudyPlans(planRes.plans);

      setActiveSummary((prev) => prev || matRes.materials.find((m) => m.materialType === 'SUMMARY') || null);
      setActiveDeck((prev) => prev || matRes.materials.find((m) => m.materialType === 'FLASHCARDS') || null);
      setActiveHomework((prev) => prev || matRes.materials.find((m) => m.materialType === 'HOMEWORK') || null);
      setActiveAssessment((prev) => prev || assessRes.assessments[0] || null);
      setActivePlan((prev) => prev || planRes.plans[0] || null);
    } catch {
      // ignore initial non-blocking load issues
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveAsNote = async (materialId: string) => {
    setSavingNoteId(materialId);
    try {
      const res = await apiFetch<{ alreadySaved?: boolean }>(`/api/ai/materials/${materialId}/save-note`, {
        method: 'POST',
      });
      showToast(
        res.alreadySaved ? 'Ya estaba guardado en Mis apuntes.' : 'Guardado en Mis apuntes (+15 XP).',
        'success'
      );
      void loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar como apunte.', 'error');
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleDeleteMaterial = async (id: string) => {
    try {
      await apiFetch(`/api/ai/materials/${id}`, { method: 'DELETE' });
      if (activeSummary?.id === id) setActiveSummary(null);
      if (activeDeck?.id === id) setActiveDeck(null);
      if (activeHomework?.id === id) setActiveHomework(null);
      void loadAll();
      showToast('Elemento eliminado.', 'success');
    } catch {
      showToast('No se pudo eliminar.', 'error');
    }
  };

  // Context Picker Bar shared at top of tools
  const ContextSelectors = (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
      <select
        value={subjectId}
        onChange={(e) => setSubjectId(e.target.value)}
        aria-label="Asignatura"
        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
      >
        <option value="">Asignatura (opcional)</option>
        {subjects.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>

      <select
        value={noteId}
        onChange={(e) => setNoteId(e.target.value)}
        aria-label="Usar apunte guardado"
        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
      >
        <option value="">Usar apunte de MyStudent (opcional)</option>
        {notes.map((n) => (
          <option key={n.id} value={n.id}>
            {n.title} ({n.category})
          </option>
        ))}
      </select>

      <select
        value={docId}
        onChange={(e) => setDocId(e.target.value)}
        aria-label="Usar documento subido"
        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
      >
        <option value="">Usar documento IA (opcional)</option>
        {documents.map((d) => (
          <option key={d.id} value={d.id}>
            {d.fileName}
          </option>
        ))}
      </select>
    </div>
  );

  // ==================== 1. SUMMARIZER ====================
  if (activeTool === 'summarize') {
    const summaries = materials.filter((m) => m.materialType === 'SUMMARY');
    const handleGenerateSummary = async (e: React.FormEvent) => {
      e.preventDefault();
      setGeneratingSummary(true);
      try {
        const res = await apiFetch<{ material: AIGeneratedMaterialItem }>('/api/ai/summarize', {
          method: 'POST',
          body: JSON.stringify({
            subjectId: subjectId || null,
            documentIds: docId ? [docId] : [],
            noteIds: noteId ? [noteId] : [],
            sourceText: summaryText,
            title: summaryTitle || undefined,
            summaryMode,
          }),
        });
        setActiveSummary(res.material);
        onCreditsChanged();
        void loadAll();
        showToast('Resumen generado y guardado.', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudo generar el resumen.', 'error');
      } finally {
        setGeneratingSummary(false);
      }
    };

    const payload = (activeSummary?.payload || {}) as {
      summaryMode?: string;
      summaryMarkdown?: string;
      highlights?: string[];
      items?: Array<{ label: string; detail: string }>;
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleGenerateSummary}
          className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-4 h-fit"
        >
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Resumidor inteligente
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Resume tus documentos, apuntes o texto pegado en 10 formatos de estudio.
            </p>
          </div>

          {ContextSelectors}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Formato de salida
            </label>
            <select
              value={summaryMode}
              onChange={(e) => setSummaryMode(e.target.value as (typeof SUMMARY_MODES)[number]['id'])}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            >
              {SUMMARY_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <input
            type="text"
            value={summaryTitle}
            onChange={(e) => setSummaryTitle(e.target.value)}
            placeholder="Título del resumen (opcional)"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />

          <textarea
            rows={5}
            value={summaryText}
            onChange={(e) => setSummaryText(e.target.value)}
            placeholder="Pega aquí tus apuntes o contenido (opcional si elegiste un documento o apunte arriba)..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs"
          />

          <button
            type="submit"
            disabled={generatingSummary}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 py-2.5 min-h-[44px] text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {generatingSummary ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Generando resumen...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Generar resumen</span>
              </>
            )}
          </button>

          {summaries.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Resúmenes guardados ({summaries.length})
              </p>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {summaries.map((s) => (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs ${
                      activeSummary?.id === s.id
                        ? 'bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveSummary(s)}
                      className="flex-1 text-left truncate font-medium"
                    >
                      {s.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteMaterial(s.id)}
                      className="text-slate-400 hover:text-red-500 p-1"
                      aria-label="Eliminar resumen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>

        <section className="lg:col-span-7 glass-panel rounded-2xl p-5 sm:p-6">
          {!activeSummary ? (
            <EmptyState
              icon={<FileText className="w-5 h-5" />}
              title={loadingData ? 'Cargando resúmenes...' : 'Sin resumen seleccionado'}
              description="Genera un nuevo resumen o selecciona uno guardado para leerlo y guardarlo en Mis apuntes."
            />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <p className="text-xs text-slate-400">
                    {SUMMARY_MODES.find((m) => m.id === payload.summaryMode)?.label || 'Resumen'} ·{' '}
                    {new Date(activeSummary.createdAt).toLocaleDateString('es-ES')}
                  </p>
                  <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {activeSummary.title}
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={savingNoteId === activeSummary.id}
                  onClick={() => void handleSaveAsNote(activeSummary.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Save className="w-3.5 h-3.5 text-blue-600" />
                  <span>
                    {activeSummary.linkedNoteId ? 'Guardado en apuntes' : 'Guardar en Mis apuntes'}
                  </span>
                </button>
              </div>

              <div className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {payload.summaryMarkdown}
              </div>

              {Array.isArray(payload.highlights) && payload.highlights.length > 0 && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 p-4 space-y-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Puntos clave
                  </p>
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                    {payload.highlights.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                </div>
              )}

              {Array.isArray(payload.items) && payload.items.length > 0 && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {payload.items.map((item, i) => (
                    <div key={i} className="py-2.5">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {item.label}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        {item.detail}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  // ==================== 2. FLASHCARDS ====================
  if (activeTool === 'flashcards') {
    const decks = materials.filter((m) => m.materialType === 'FLASHCARDS');
    const handleGenerateFlashcards = async (e: React.FormEvent) => {
      e.preventDefault();
      setGeneratingFlash(true);
      try {
        const res = await apiFetch<{ material: AIGeneratedMaterialItem }>('/api/ai/flashcards', {
          method: 'POST',
          body: JSON.stringify({
            subjectId: subjectId || null,
            documentIds: docId ? [docId] : [],
            noteIds: noteId ? [noteId] : [],
            topicOrText: flashTopic,
            count: flashCount,
          }),
        });
        setActiveDeck(res.material);
        setCardIndex(0);
        setFlipped(false);
        onCreditsChanged();
        void loadAll();
        showToast('Mazo de flashcards creado.', 'success');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'No se pudieron generar las flashcards.',
          'error'
        );
      } finally {
        setGeneratingFlash(false);
      }
    };

    const cards = (
      (activeDeck?.payload as { cards?: Array<{ front: string; back: string; hint?: string; concept?: string }> })
        ?.cards || []
    );
    const currentCard = cards[cardIndex];
    const deckProgress = flashProgress.filter((p) => p.materialId === activeDeck?.id);
    const masteredCount = deckProgress.filter((p) => p.mastered).length;

    const rateCard = async (ease: 'EASY' | 'NORMAL' | 'HARD') => {
      if (!activeDeck) return;
      try {
        await apiFetch(`/api/ai/flashcards/${activeDeck.id}/progress`, {
          method: 'POST',
          body: JSON.stringify({ cardIndex, ease }),
        });
        void loadAll();
        setFlipped(false);
        setCardIndex((prev) => (prev + 1 < cards.length ? prev + 1 : 0));
      } catch {
        showToast('No se pudo guardar el progreso.', 'error');
      }
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleGenerateFlashcards}
          className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-4 h-fit"
        >
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Generador de Flashcards
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tarjetas interactivas con repaso espaciado y seguimiento de dominio.
            </p>
          </div>

          {ContextSelectors}

          <textarea
            rows={3}
            value={flashTopic}
            onChange={(e) => setFlashTopic(e.target.value)}
            placeholder="Tema concreto o contenido para convertir en tarjetas..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs"
          />

          <div className="flex items-center justify-between gap-3">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Número de tarjetas
            </label>
            <select
              value={flashCount}
              onChange={(e) => setFlashCount(Number(e.target.value))}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              {[6, 10, 15, 20].map((n) => (
                <option key={n} value={n}>
                  {n} tarjetas
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={generatingFlash}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 py-2.5 min-h-[44px] text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {generatingFlash ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Creando flashcards...</span>
              </>
            ) : (
              <>
                <Layers className="w-4 h-4" />
                <span>Generar mazo</span>
              </>
            )}
          </button>

          {decks.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Tus mazos ({decks.length})
              </p>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {decks.map((d) => (
                  <div
                    key={d.id}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs ${
                      activeDeck?.id === d.id
                        ? 'bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDeck(d);
                        setCardIndex(0);
                        setFlipped(false);
                      }}
                      className="flex-1 text-left truncate font-medium"
                    >
                      {d.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteMaterial(d.id)}
                      className="text-slate-400 hover:text-red-500 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>

        <section className="lg:col-span-7 glass-panel rounded-2xl p-5 sm:p-6">
          {!activeDeck || !currentCard ? (
            <EmptyState
              icon={<Layers className="w-5 h-5" />}
              title="Elige o genera un mazo de flashcards"
              description="Estudia volteando tarjetas y marca cuáles dominas para programar el repaso."
            />
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    {activeDeck.title}
                  </h3>
                  <p className="text-xs text-slate-500 tabular-nums">
                    Tarjeta {cardIndex + 1} de {cards.length} · Dominadas: {masteredCount}/{cards.length}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveAsNote(activeDeck.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Guardar como apunte</span>
                </button>
              </div>

              {/* Flip Card */}
              <div
                onClick={() => setFlipped((f) => !f)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setFlipped((f) => !f);
                  }
                }}
                className="perspective-1000 cursor-pointer select-none"
              >
                <div
                  className={`relative min-h-[240px] w-full transition-transform duration-300 preserve-3d ${
                    flipped ? 'rotate-y-180' : ''
                  }`}
                >
                  {/* Front */}
                  <div className="absolute inset-0 backface-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-6 flex flex-col items-center justify-center text-center">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400 mb-3">
                      {currentCard.concept || 'Pregunta'}
                    </span>
                    <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      {currentCard.front}
                    </p>
                    {currentCard.hint && (
                      <p className="mt-3 text-xs text-slate-500">Pista: {currentCard.hint}</p>
                    )}
                    <span className="mt-5 text-[11px] text-slate-400">
                      Toca para ver la respuesta
                    </span>
                  </div>

                  {/* Back */}
                  <div className="absolute inset-0 backface-hidden rotate-y-180 rounded-2xl border border-violet-200 dark:border-violet-800 bg-violet-50/50 dark:bg-violet-950/30 p-6 flex flex-col items-center justify-center text-center">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400 mb-3">
                      Respuesta
                    </span>
                    <p className="text-base font-medium text-slate-900 dark:text-white leading-relaxed">
                      {currentCard.back}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setFlipped(false);
                    setCardIndex((prev) => (prev - 1 + cards.length) % cards.length);
                  }}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium"
                >
                  Anterior
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void rateCard('HARD')}
                    className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300"
                  >
                    Difícil
                  </button>
                  <button
                    type="button"
                    onClick={() => void rateCard('NORMAL')}
                    className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300"
                  >
                    Normal
                  </button>
                  <button
                    type="button"
                    onClick={() => void rateCard('EASY')}
                    className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                  >
                    Fácil (Dominada)
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setFlipped(false);
                    setCardIndex((prev) => (prev + 1) % cards.length);
                  }}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium"
                >
                  Siguiente
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  // ==================== 3. ASSESSMENTS (TESTS & DIAGNOSTIC) ====================
  if (activeTool === 'assessments') {
    const toggleQType = (id: string) => {
      setSelectedQTypes((prev) =>
        prev.includes(id)
          ? prev.length > 1
            ? prev.filter((x) => x !== id)
            : prev
          : [...prev, id]
      );
    };

    const handleGenerateAssessment = async (e: React.FormEvent) => {
      e.preventDefault();
      setGeneratingAssess(true);
      try {
        const endpoint = assessKind === 'DIAGNOSTIC' ? '/api/ai/diagnostic' : '/api/ai/tests';
        const res = await apiFetch<{ assessment: AIAssessmentItem }>(endpoint, {
          method: 'POST',
          body: JSON.stringify({
            subjectId: subjectId || null,
            documentIds: docId ? [docId] : [],
            noteIds: noteId ? [noteId] : [],
            topic: assessTopic,
            questionCount: assessCount,
            difficulty: assessDifficulty,
            questionTypes: selectedQTypes,
            practiceWithSolutions,
          }),
        });
        setActiveAssessment(res.assessment);
        setAnswersMap({});
        onCreditsChanged();
        void loadAll();
        showToast('Evaluación generada.', 'success');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'No se pudo generar la evaluación.',
          'error'
        );
      } finally {
        setGeneratingAssess(false);
      }
    };

    const handleSubmitAssessment = async () => {
      if (!activeAssessment) return;
      setSubmittingAssess(true);
      try {
        const res = await apiFetch<{ assessment: AIAssessmentItem }>(
          `/api/ai/assessments/${activeAssessment.id}/submit`,
          {
            method: 'POST',
            body: JSON.stringify({ answers: answersMap }),
          }
        );
        setActiveAssessment(res.assessment);
        void loadAll();
        showToast(`Corrección completada: ${res.assessment.scorePercent ?? 0}%`, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudo corregir el test.', 'error');
      } finally {
        setSubmittingAssess(false);
      }
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleGenerateAssessment}
          className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-4 h-fit"
        >
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Tests y Diagnóstico de nivel
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Practica sin ver respuestas hasta enviar, con corrección automática y detección de lagunas.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs">
            <button
              type="button"
              onClick={() => setAssessKind('TEST')}
              className={`rounded-lg py-1.5 font-medium ${
                assessKind === 'TEST'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Test práctico
            </button>
            <button
              type="button"
              onClick={() => setAssessKind('DIAGNOSTIC')}
              className={`rounded-lg py-1.5 font-medium ${
                assessKind === 'DIAGNOSTIC'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              Diagnóstico
            </button>
          </div>

          {ContextSelectors}

          <input
            type="text"
            value={assessTopic}
            onChange={(e) => setAssessTopic(e.target.value)}
            placeholder="Tema a evaluar (ej. Derivadas, Revolución Industrial...)"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <select
              value={assessCount}
              onChange={(e) => setAssessCount(Number(e.target.value) as 5 | 10 | 15 | 20)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            >
              {[5, 10, 15, 20].map((n) => (
                <option key={n} value={n}>
                  {n} preguntas
                </option>
              ))}
            </select>

            <select
              value={assessDifficulty}
              onChange={(e) => setAssessDifficulty(e.target.value as 'EASY' | 'MEDIUM' | 'HARD')}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            >
              <option value="EASY">Dificultad fácil</option>
              <option value="MEDIUM">Dificultad media</option>
              <option value="HARD">Dificultad alta</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Tipos de pregunta
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {QUESTION_TYPES.map((qt) => (
                <label
                  key={qt.id}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-xs cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedQTypes.includes(qt.id)}
                    onChange={() => toggleQType(qt.id)}
                  />
                  <span>{qt.label}</span>
                </label>
              ))}
            </div>
          </div>

          {assessKind === 'TEST' && (
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={practiceWithSolutions}
                onChange={(e) => setPracticeWithSolutions(e.target.checked)}
              />
              <span>Modo práctica guiada (ver soluciones durante el test)</span>
            </label>
          )}

          <button
            type="submit"
            disabled={generatingAssess}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 py-2.5 min-h-[44px] text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {generatingAssess ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Preparando preguntas...</span>
              </>
            ) : (
              <>
                <ClipboardCheck className="w-4 h-4" />
                <span>{assessKind === 'DIAGNOSTIC' ? 'Iniciar diagnóstico' : 'Generar test'}</span>
              </>
            )}
          </button>

          {assessments.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Evaluaciones recientes
              </p>
              <div className="space-y-1 max-h-44 overflow-y-auto">
                {assessments.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setActiveAssessment(a);
                      setAnswersMap(a.answersJson || {});
                    }}
                    className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs text-left ${
                      activeAssessment?.id === a.id
                        ? 'bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="truncate font-medium">{a.title}</span>
                    <span className="font-mono tabular-nums shrink-0 text-slate-400">
                      {a.status === 'SUBMITTED' ? `${a.scorePercent ?? 0}%` : 'Pendiente'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>

        <section className="lg:col-span-7 glass-panel rounded-2xl p-5 sm:p-6">
          {!activeAssessment ? (
            <EmptyState
              icon={<ClipboardCheck className="w-5 h-5" />}
              title="Genera tu primer test o diagnóstico"
              description="Las respuestas correctas permanecen ocultas hasta que envíes tu intento."
            />
          ) : (
            <div className="space-y-5">
              <div className="border-b border-slate-100 dark:border-slate-800 pb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-400">
                    {activeAssessment.kind === 'DIAGNOSTIC' ? 'Diagnóstico de nivel' : 'Test'} ·{' '}
                    {activeAssessment.questionsJson.length} preguntas
                  </p>
                  <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {activeAssessment.title}
                  </h3>
                </div>
                {activeAssessment.status === 'SUBMITTED' && (
                  <div className="text-right">
                    <p className="font-mono text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
                      {activeAssessment.scorePercent ?? 0}%
                    </p>
                    <p className="text-[11px] text-slate-400">Puntuación final</p>
                  </div>
                )}
              </div>

              {activeAssessment.status === 'SUBMITTED' && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-2.5 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Diagnóstico y recomendaciones
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {activeAssessment.recommendations}
                  </p>
                  {activeAssessment.weakConcepts.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-amber-700 dark:text-amber-400 font-medium">
                        Conceptos a reforzar: {activeAssessment.weakConcepts.join(', ')}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onAskTutor(
                            `Explícame con claridad y ejemplos estos conceptos que fallé en mi evaluación: ${activeAssessment.weakConcepts.join(', ')}`,
                            activeAssessment.subjectId
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Repasar con Tutor IA</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-4">
                {activeAssessment.questionsJson.map((q) => {
                  const key = String(q.index);
                  const fb = activeAssessment.feedbackJson?.[key];
                  const val = answersMap[key] ?? activeAssessment.answersJson?.[key] ?? '';
                  const isSubmitted = activeAssessment.status === 'SUBMITTED';

                  return (
                    <div
                      key={q.index}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-slate-900 dark:text-white">
                          <span className="font-mono text-xs text-slate-400 mr-2">#{q.index}</span>
                          {q.prompt}
                        </p>
                        <span className="text-[11px] text-slate-400 shrink-0">{q.concept}</span>
                      </div>

                      {q.options && q.options.length > 0 ? (
                        <div className="space-y-1.5">
                          {q.options.map((opt) => (
                            <label
                              key={opt}
                              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs cursor-pointer transition-colors ${
                                val === opt
                                  ? 'border-blue-400 bg-blue-50/70 dark:bg-blue-950/30 text-blue-900 dark:text-blue-200'
                                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`q-${q.index}`}
                                value={opt}
                                disabled={isSubmitted}
                                checked={val === opt}
                                onChange={(e) =>
                                  setAnswersMap((prev) => ({ ...prev, [key]: e.target.value }))
                                }
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      ) : (
                        <textarea
                          rows={q.type === 'ESSAY' || q.type === 'PRACTICAL' ? 3 : 2}
                          disabled={isSubmitted}
                          value={val}
                          onChange={(e) =>
                            setAnswersMap((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          placeholder="Escribe tu respuesta..."
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-xs"
                        />
                      )}

                      {(fb || (activeAssessment.practiceWithSolutions && q.correctAnswer)) && (
                        <div
                          className={`rounded-lg p-3 text-xs space-y-1 ${
                            fb
                              ? fb.isCorrect
                                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                                : 'bg-red-50/70 dark:bg-red-950/30 text-red-900 dark:text-red-200'
                              : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {fb && <p className="font-semibold">{fb.feedback}</p>}
                          {(fb?.explanation || q.explanation) && (
                            <p>{fb?.explanation || q.explanation}</p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {activeAssessment.status === 'IN_PROGRESS' && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={submittingAssess}
                    onClick={() => void handleSubmitAssessment()}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 min-h-[44px] text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {submittingAssess ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Corrigiendo...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Finalizar y corregir</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  // ==================== 4. HOMEWORK HELPER ====================
  if (activeTool === 'homework') {
    const homeworkList = materials.filter((m) => m.materialType === 'HOMEWORK');
    const handleHomework = async (e: React.FormEvent) => {
      e.preventDefault();
      setGeneratingHw(true);
      try {
        const res = await apiFetch<{ material: AIGeneratedMaterialItem }>('/api/ai/homework', {
          method: 'POST',
          body: JSON.stringify({
            subjectId: subjectId || null,
            documentIds: docId ? [docId] : [],
            noteIds: noteId ? [noteId] : [],
            prompt: hwPrompt,
            helpMode: hwMode,
          }),
        });
        setActiveHomework(res.material);
        onCreditsChanged();
        void loadAll();
        showToast('Guía de deberes lista.', 'success');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'No se pudo procesar el ejercicio.',
          'error'
        );
      } finally {
        setGeneratingHw(false);
      }
    };

    const payload = (activeHomework?.payload || {}) as {
      stepsMarkdown?: string;
      keyTakeaway?: string;
      needsRetake?: boolean;
      retakeReason?: string;
      whiteboardLesson?: WhiteboardLesson | null;
    };

    const handleHwPhotoCapture = async (file: File) => {
      if (!onUploadDocument) return;
      setUploadingHwPhoto(true);
      try {
        const doc = await onUploadDocument(file, subjectId || null, 'TEMPORARY');
        if (doc) setDocId(doc.id);
      } finally {
        setUploadingHwPhoto(false);
      }
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleHomework}
          className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-4 h-fit"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Ayuda paso a paso con deberes
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pega el enunciado o fotografía el ejercicio para entender cada paso.
              </p>
            </div>
            {onUploadDocument && (
              <button
                type="button"
                disabled={uploadingHwPhoto}
                onClick={() => setHwCameraOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                {uploadingHwPhoto ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                )}
                <span>Fotografiar</span>
              </button>
            )}
          </div>

          {ContextSelectors}

          <select
            value={hwMode}
            onChange={(e) =>
              setHwMode(e.target.value as 'STEP_BY_STEP' | 'CHECK_WORK' | 'HINT_ONLY')
            }
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="STEP_BY_STEP">Explicación completa en 6 pasos</option>
            <option value="CHECK_WORK">Revisar y corregir mi intento</option>
            <option value="HINT_ONLY">Solo pistas para pensarlo yo</option>
          </select>

          <textarea
            rows={5}
            value={hwPrompt}
            onChange={(e) => setHwPrompt(e.target.value)}
            placeholder="Escribe el ejercicio, ecuación, frase o duda..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs"
          />

          <button
            type="submit"
            disabled={generatingHw}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 py-2.5 min-h-[44px] text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {generatingHw ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Analizando ejercicio...</span>
              </>
            ) : (
              <>
                <HelpCircle className="w-4 h-4" />
                <span>Obtener ayuda guiada</span>
              </>
            )}
          </button>

          {homeworkList.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1 max-h-44 overflow-y-auto">
              {homeworkList.map((h) => (
                <div
                  key={h.id}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs ${
                    activeHomework?.id === h.id
                      ? 'bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveHomework(h)}
                    className="flex-1 text-left truncate font-medium"
                  >
                    {h.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteMaterial(h.id)}
                    className="text-slate-400 hover:text-red-500 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </form>

        <section className="lg:col-span-7 glass-panel rounded-2xl p-5 sm:p-6">
          {!activeHomework ? (
            <EmptyState
              icon={<BookOpen className="w-5 h-5" />}
              title="Sin ejercicio seleccionado"
              description="Envía un problema o fotografía tu ejercicio para recibir una resolución didáctica paso a paso."
            />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {activeHomework.title}
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {onOpenWhiteboard && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenWhiteboard({
                          lesson: payload.whiteboardLesson || null,
                          prompt: payload.stepsMarkdown || hwPrompt || activeHomework.title,
                          subjectId: activeHomework.subjectId || subjectId || null,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-white hover:bg-violet-700 whitespace-nowrap"
                    >
                      <Presentation className="w-3.5 h-3.5" />
                      <span>Ver solución en Pizarra IA</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleSaveAsNote(activeHomework.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 min-h-[36px] text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Guardar en apuntes</span>
                  </button>
                </div>
              </div>

              {payload.needsRetake && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      {payload.retakeReason ||
                        'La imagen adjunta no se lee con total claridad. Repite la fotografía con mejor luz o enfoque.'}
                    </span>
                  </div>
                  {onUploadDocument && (
                    <button
                      type="button"
                      onClick={() => setHwCameraOpen(true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700 whitespace-nowrap"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Repetir foto</span>
                    </button>
                  )}
                </div>
              )}

              <div className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {payload.stepsMarkdown}
              </div>
              {payload.keyTakeaway && (
                <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 p-3.5 text-xs text-blue-900 dark:text-blue-200">
                  <strong>Para recordar:</strong> {payload.keyTakeaway}
                </div>
              )}
            </div>
          )}
        </section>

        <HomeworkCameraModal
          open={hwCameraOpen}
          onClose={() => setHwCameraOpen(false)}
          onCapture={handleHwPhotoCapture}
        />
      </div>
    );
  }

  // ==================== 5. SMART STUDY PLANNER ====================
  const handleGeneratePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneratingPlan(true);
    try {
      const res = await apiFetch<{ plan: AIStudyPlanItem }>('/api/ai/study-plan', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: subjectId || null,
          horizon: planHorizon,
          hoursPerDay,
          preferredWindow,
          examDate: examDate || null,
          goal: planGoal,
        }),
      });
      setActivePlan(res.plan);
      onCreditsChanged();
      void loadAll();
      showToast('Plan de estudio generado.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo generar el plan.', 'error');
    } finally {
      setGeneratingPlan(false);
    }
  };

  const togglePlanSession = async (sessionId: string) => {
    if (!activePlan) return;
    try {
      const res = await apiFetch<{ plan: AIStudyPlanItem }>(
        `/api/ai/study-plans/${activePlan.id}/toggle-session`,
        {
          method: 'PATCH',
          body: JSON.stringify({ sessionId }),
        }
      );
      setActivePlan(res.plan);
      void loadAll();
    } catch {
      showToast('No se pudo actualizar la sesión.', 'error');
    }
  };

  const syncPlanToCalendar = async () => {
    if (!activePlan) return;
    setSyncingCalendar(true);
    try {
      const res = await apiFetch<{
        plan: AIStudyPlanItem;
        createdCount: number;
        skippedDuplicates: number;
      }>(`/api/ai/study-plans/${activePlan.id}/sync-calendar`, {
        method: 'POST',
      });
      setActivePlan(res.plan);
      showToast(
        `Calendario actualizado: ${res.createdCount} sesiones añadidas (${res.skippedDuplicates} ya sincronizadas).`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo sincronizar con el calendario.',
        'error'
      );
    } finally {
      setSyncingCalendar(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleGeneratePlan}
        className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-4 h-fit"
      >
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Planificador de estudio inteligente
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Organiza bloques reales respetando tu horario de clases, exámenes y deberes pendientes.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs">
          {[
            { id: 'DAILY', label: 'Hoy' },
            { id: 'WEEKLY', label: 'Semanal' },
            { id: 'EXAM_PREP', label: 'Examen' },
          ].map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => setPlanHorizon(h.id as 'DAILY' | 'WEEKLY' | 'EXAM_PREP')}
              className={`rounded-lg py-1.5 font-medium ${
                planHorizon === h.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              {h.label}
            </button>
          ))}
        </div>

        <select
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="">Todas mis asignaturas activas</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        {exams.length > 0 && (
          <select
            value={examDate}
            onChange={(e) => setExamDate(e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="">Fecha examen objetivo (opcional)</option>
            {exams.map((ex) => (
              <option key={ex.id} value={ex.examDate.slice(0, 10)}>
                {ex.title} ({new Date(ex.examDate).toLocaleDateString('es-ES')})
              </option>
            ))}
          </select>
        )}

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div>
            <label className="block text-slate-500 mb-1">Horas al día</label>
            <input
              type="number"
              min={0.5}
              max={8}
              step={0.5}
              value={hoursPerDay}
              onChange={(e) => setHoursPerDay(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 tabular-nums"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Franja preferida</label>
            <input
              type="text"
              value={preferredWindow}
              onChange={(e) => setPreferredWindow(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>
        </div>

        <input
          type="text"
          value={planGoal}
          onChange={(e) => setPlanGoal(e.target.value)}
          placeholder="Objetivo concreto (opcional)"
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
        />

        <button
          type="submit"
          disabled={generatingPlan}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 py-2.5 min-h-[44px] text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
        >
          {generatingPlan ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Creando plan realista...</span>
            </>
          ) : (
            <>
              <Calendar className="w-4 h-4" />
              <span>Generar plan personalizado</span>
            </>
          )}
        </button>

        {studyPlans.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1 max-h-44 overflow-y-auto">
            {studyPlans.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setActivePlan(p)}
                className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs text-left ${
                  activePlan?.id === p.id
                    ? 'bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="truncate font-medium">{p.title}</span>
                <span className="font-mono tabular-nums text-slate-400">{p.progressPercent}%</span>
              </button>
            ))}
          </div>
        )}
      </form>

      <section className="lg:col-span-7 glass-panel rounded-2xl p-5 sm:p-6">
        {!activePlan ? (
          <EmptyState
            icon={<RotateCcw className="w-5 h-5" />}
            title="Sin plan activo"
            description="Genera un plan basado en tus exámenes, deberes y disponibilidad real."
          />
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {activePlan.title}
                </h3>
                {activePlan.goal && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {activePlan.goal}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={syncingCalendar}
                onClick={() => void syncPlanToCalendar()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <CalendarCheck className="w-3.5 h-3.5" />
                <span>{syncingCalendar ? 'Sincronizando...' : 'Añadir al Calendario'}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Progreso del plan</span>
                <span className="font-mono font-semibold tabular-nums">
                  {activePlan.progressPercent}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all"
                  style={{ width: `${activePlan.progressPercent}%` }}
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {activePlan.sessionsJson.map((s) => (
                <div key={s.id} className="py-3 flex items-start justify-between gap-3">
                  <label className="flex items-start gap-3 cursor-pointer flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={Boolean(s.completed)}
                      onChange={() => void togglePlanSession(s.id)}
                      className="mt-1 rounded"
                    />
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          s.completed
                            ? 'line-through text-slate-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {s.subjectName} — {s.topic}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {s.date} · {s.startTime} ({s.durationMinutes} min) · {s.technique}
                      </p>
                    </div>
                  </label>

                  {s.syncedEventId && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 shrink-0">
                      <Check className="w-3 h-3" />
                      Calendario
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
