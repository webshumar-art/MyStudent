import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  FolderTree,
  GraduationCap,
  HelpCircle,
  Layers,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { Select } from '../../components/ui/FormControls.tsx';

interface AdminSubject {
  id: string;
  slug: string;
  title: string;
  description: string;
  iconName: string;
  accentColor: string;
  displayOrder: number;
  isPublished: boolean;
}

interface AdminCategory {
  id: string;
  subjectId: string;
  slug: string;
  title: string;
  description: string;
  displayOrder: number;
  isPublished: boolean;
}

interface AdminTopic {
  id: string;
  slug: string;
  title: string;
  description: string;
  subjectId: string | null;
  categoryId: string | null;
  difficulty: 'BASIC' | 'INTERMEDIATE' | 'ADVANCED';
  diagramType: string;
  estimatedMinutes: number;
  popularityCount: number;
  isPublished: boolean;
  isArchived: boolean;
  syncStatus?: string;
}

interface AdminLesson {
  id: string;
  moduleId: string;
  topicTitle?: string;
  slug: string;
  title: string;
  summary: string;
  contentMarkdown: string;
  versionNumber: number;
  estimatedMinutes: number;
  isPublished: boolean;
  needsReview: boolean;
}

interface AdminFlashcard {
  id: string;
  moduleId: string;
  topicTitle?: string;
  frontText: string;
  backText: string;
  hint: string;
  categoryTag: string;
  difficulty: string;
}

interface AdminQuestion {
  id: string;
  moduleId: string;
  topicTitle?: string;
  questionType: 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'TRUE_FALSE';
  difficulty: string;
  questionMode: 'TEST' | 'QUICK' | 'PRACTICE';
  prompt: string;
  options: Array<{ id: string; text: string }>;
  correctOptionIds: string[];
  explanation: string;
  stepByStepSolution: string;
}

interface AdminCatalogPayload {
  migration0015Applied: boolean;
  subjects: AdminSubject[];
  categories: AdminCategory[];
  topics: AdminTopic[];
  lessons: AdminLesson[];
  flashcards: AdminFlashcard[];
  practiceQuestions: AdminQuestion[];
  needsReviewCount: number;
}

type CmsTab = 'topics' | 'subjects' | 'flashcards' | 'questions';

const DIFFICULTY_LABELS: Record<string, string> = {
  BASIC: 'Básico',
  INTERMEDIATE: 'Intermedio',
  ADVANCED: 'Avanzado',
};

export function AdminAcademyPanel() {
  const { showToast } = useToast();
  const [data, setData] = useState<AdminCatalogPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [cmsTab, setCmsTab] = useState<CmsTab>('topics');
  const [selectedTopicId, setSelectedTopicId] = useState<string>('ALL');

  // Create Subject Modal
  const [subjModal, setSubjModal] = useState(false);
  const [subjTitle, setSubjTitle] = useState('');
  const [subjDesc, setSubjDesc] = useState('');
  const [subjColor, setSubjColor] = useState('#2563EB');

  // Create Category Modal
  const [catModal, setCatModal] = useState(false);
  const [catSubjectId, setCatSubjectId] = useState('');
  const [catTitle, setCatTitle] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Create Topic Modal
  const [topicModal, setTopicModal] = useState(false);
  const [topicTitle, setTopicTitle] = useState('');
  const [topicDesc, setTopicDesc] = useState('');
  const [topicSubjId, setTopicSubjId] = useState('');
  const [topicCatId, setTopicCatId] = useState('');
  const [topicDifficulty, setTopicDifficulty] = useState<'BASIC' | 'INTERMEDIATE' | 'ADVANCED'>('BASIC');
  const [topicDiagram, setTopicDiagram] = useState('none');
  const [topicMinutes, setTopicMinutes] = useState(20);

  // Create Lesson Modal
  const [lessonModal, setLessonModal] = useState(false);
  const [lessonTopicId, setLessonTopicId] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonSummary, setLessonSummary] = useState('');
  const [lessonMarkdown, setLessonMarkdown] = useState('');

  // Create Flashcard Modal
  const [fcModal, setFcModal] = useState(false);
  const [fcTopicId, setFcTopicId] = useState('');
  const [fcFront, setFcFront] = useState('');
  const [fcBack, setFcBack] = useState('');
  const [fcHint, setFcHint] = useState('');

  // Create Question Modal
  const [qModal, setQModal] = useState(false);
  const [qTopicId, setQTopicId] = useState('');
  const [qMode, setQMode] = useState<'TEST' | 'QUICK' | 'PRACTICE'>('TEST');
  const [qDifficulty, setQDifficulty] = useState<'BASIC' | 'INTERMEDIATE' | 'ADVANCED'>('BASIC');
  const [qPrompt, setQPrompt] = useState('');
  const [qOptA, setQOptA] = useState('');
  const [qOptB, setQOptB] = useState('');
  const [qOptC, setQOptC] = useState('');
  const [qOptD, setQOptD] = useState('');
  const [qCorrectId, setQCorrectId] = useState('a');
  const [qExplanation, setQExplanation] = useState('');

  const [saving, setSaving] = useState(false);

  const loadCms = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<AdminCatalogPayload>('/api/academy/admin/catalog');
      setData(res);
      if (res.subjects.length > 0 && !catSubjectId) {
        setCatSubjectId(res.subjects[0].id);
        setTopicSubjId(res.subjects[0].id);
      }
      if (res.topics.length > 0 && !lessonTopicId) {
        setLessonTopicId(res.topics[0].id);
        setFcTopicId(res.topics[0].id);
        setQTopicId(res.topics[0].id);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo cargar el CMS de Academy.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [catSubjectId, lessonTopicId, showToast]);

  useEffect(() => {
    void loadCms();
  }, [loadCms]);

  const subjectMap = useMemo(
    () => new Map((data?.subjects || []).map((s) => [s.id, s])),
    [data]
  );
  const categoryMap = useMemo(
    () => new Map((data?.categories || []).map((c) => [c.id, c])),
    [data]
  );

  const toggleTopicPublished = async (topic: AdminTopic) => {
    try {
      await apiFetch(`/api/academy/admin/topics/${topic.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPublished: !topic.isPublished }),
      });
      showToast(topic.isPublished ? 'Tema pasado a borrador.' : 'Tema publicado.', 'success');
      void loadCms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al actualizar tema.', 'error');
    }
  };

  const toggleTopicArchive = async (topic: AdminTopic) => {
    try {
      await apiFetch(`/api/academy/admin/topics/${topic.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isArchived: !topic.isArchived }),
      });
      showToast(topic.isArchived ? 'Tema restaurado.' : 'Tema archivado.', 'success');
      void loadCms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al archivar tema.', 'error');
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/academy/admin/subjects', {
        method: 'POST',
        body: JSON.stringify({ title: subjTitle, description: subjDesc, accentColor: subjColor }),
      });
      setSubjModal(false);
      setSubjTitle('');
      setSubjDesc('');
      showToast('Asignatura creada correctamente.', 'success');
      void loadCms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la asignatura.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/academy/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ subjectId: catSubjectId, title: catTitle, description: catDesc }),
      });
      setCatModal(false);
      setCatTitle('');
      setCatDesc('');
      showToast('Categoría creada.', 'success');
      void loadCms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la categoría.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/academy/admin/topics', {
        method: 'POST',
        body: JSON.stringify({
          title: topicTitle,
          description: topicDesc,
          subjectId: topicSubjId || null,
          categoryId: topicCatId || null,
          difficulty: topicDifficulty,
          diagramType: topicDiagram,
          estimatedMinutes: topicMinutes,
        }),
      });
      setTopicModal(false);
      setTopicTitle('');
      setTopicDesc('');
      showToast('Tema creado correctamente.', 'success');
      void loadCms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear el tema.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/academy/admin/lessons', {
        method: 'POST',
        body: JSON.stringify({
          moduleId: lessonTopicId,
          title: lessonTitle,
          summary: lessonSummary,
          contentMarkdown: lessonMarkdown,
        }),
      });
      setLessonModal(false);
      setLessonTitle('');
      setLessonSummary('');
      setLessonMarkdown('');
      showToast('Lección publicada.', 'success');
      void loadCms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la lección.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateFlashcard = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/academy/admin/flashcards', {
        method: 'POST',
        body: JSON.stringify({
          moduleId: fcTopicId,
          frontText: fcFront,
          backText: fcBack,
          hint: fcHint,
        }),
      });
      setFcModal(false);
      setFcFront('');
      setFcBack('');
      setFcHint('');
      showToast('Flashcard añadida.', 'success');
      void loadCms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la flashcard.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const options = [
        { id: 'a', text: qOptA.trim() },
        { id: 'b', text: qOptB.trim() },
        { id: 'c', text: qOptC.trim() },
        { id: 'd', text: qOptD.trim() },
      ].filter((o) => o.text.length > 0);

      await apiFetch('/api/academy/admin/practice-questions', {
        method: 'POST',
        body: JSON.stringify({
          moduleId: qTopicId,
          questionType: 'SINGLE_CHOICE',
          questionMode: qMode,
          difficulty: qDifficulty,
          prompt: qPrompt.trim(),
          options,
          correctOptionIds: [qCorrectId],
          explanation: qExplanation.trim(),
        }),
      });
      setQModal(false);
      setQPrompt('');
      setQOptA('');
      setQOptB('');
      setQOptC('');
      setQOptD('');
      setQExplanation('');
      showToast('Pregunta creada correctamente.', 'success');
      void loadCms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la pregunta.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) {
    return <LoadingState rows={4} label="Cargando gestión educativa de MyStudent Academy" />;
  }

  if (!data) return null;

  const filteredLessons = data.lessons.filter(
    (l) => selectedTopicId === 'ALL' || l.moduleId === selectedTopicId
  );
  const filteredFlashcards = data.flashcards.filter(
    (f) => selectedTopicId === 'ALL' || f.moduleId === selectedTopicId
  );
  const filteredQuestions = data.practiceQuestions.filter(
    (q) => selectedTopicId === 'ALL' || q.moduleId === selectedTopicId
  );

  return (
    <div className="space-y-6">
      {/* Header & CMS Subtabs */}
      <div className="rounded-3xl ms-surface p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <GraduationCap className="w-4 h-4" />
              <span>CMS Educativo · MyStudent Academy para Estudiantes</span>
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white">
              Asignaturas, temas, flashcards y evaluaciones
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {data.subjects.length} asignaturas · {data.categories.length} categorías ·{' '}
              {data.topics.length} temas · {data.flashcards.length} flashcards ·{' '}
              {data.practiceQuestions.length} preguntas
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadCms()}
            className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Actualizar</span>
          </button>
        </div>

        {!data.migration0015Applied && (
          <div className="rounded-2xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-100">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              Mostrando catálogo verificado en modo lectura. Para crear o editar asignaturas, temas o flashcards en base de datos, aplica manualmente en Supabase la migración{' '}
              <code className="font-mono">
                supabase/manual_migrations/202601010015_academy_student_hub_and_recruitment_training.sql
              </code>
              .
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--ms-border-subtle)]">
          <div className="flex flex-wrap items-center gap-4 border-b border-[var(--ms-border-subtle)]" role="tablist">
            {[
              { id: 'topics' as const, label: `Temas y lecciones (${data.topics.length})`, icon: <BookOpen className="w-3.5 h-3.5" /> },
              { id: 'subjects' as const, label: `Asignaturas y categorías (${data.subjects.length})`, icon: <FolderTree className="w-3.5 h-3.5" /> },
              { id: 'flashcards' as const, label: `Flashcards (${data.flashcards.length})`, icon: <Layers className="w-3.5 h-3.5" /> },
              { id: 'questions' as const, label: `Preguntas (${data.practiceQuestions.length})`, icon: <HelpCircle className="w-3.5 h-3.5" /> },
            ].map((t) => {
              const active = cmsTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCmsTab(t.id)}
                  className={`relative inline-flex items-center gap-1.5 pb-2.5 pt-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'text-[var(--ms-electric)]'
                      : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                  {active && (
                    <span className="pointer-events-none absolute left-0 right-0 -bottom-px h-[2px] rounded-full bg-[var(--ms-electric)]" />
                  )}
                </button>
              );
            })}
          </div>

          <Select
            value={selectedTopicId}
            onChange={setSelectedTopicId}
            className="min-w-[220px]"
            options={[
              { value: 'ALL', label: 'Todos los temas' },
              ...data.topics.map((t) => ({ value: t.id, label: t.title })),
            ]}
          />
        </div>
      </div>

      {/* TAB 1: TEMAS Y LECCIONES */}
      {cmsTab === 'topics' && (
        <div className="space-y-6">
          <section className="rounded-3xl ms-surface p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Catálogo de temas ({data.topics.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setTopicModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nuevo tema</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLessonModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nueva lección</span>
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-200/60 dark:divide-white/10 rounded-2xl border border-slate-200/70 dark:border-white/10 overflow-hidden">
              {data.topics.map((t) => (
                <div
                  key={t.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-slate-500">
                      <span className="font-semibold text-blue-600 dark:text-blue-400">
                        {(t.subjectId && subjectMap.get(t.subjectId)?.title) || 'Asignatura'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{(t.categoryId && categoryMap.get(t.categoryId)?.title) || 'Categoría'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{DIFFICULTY_LABELS[t.difficulty] || t.difficulty}</span>
                      <span aria-hidden="true">·</span>
                      <span className={t.isArchived ? 'text-slate-400' : t.isPublished ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                        {t.isArchived ? 'Archivado' : t.isPublished ? 'Publicado' : 'Borrador'}
                      </span>
                    </div>
                    <p className="font-semibold text-sm text-slate-900 dark:text-white">{t.title}</p>
                    <p className="text-slate-600 dark:text-slate-300 line-clamp-1">{t.description}</p>
                  </div>

                  {data.migration0015Applied && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void toggleTopicPublished(t)}
                        className="rounded-xl ms-surface-inset px-3 py-1.5 font-medium"
                      >
                        {t.isPublished ? 'Ocultar' : 'Publicar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleTopicArchive(t)}
                        className="inline-flex items-center gap-1 rounded-xl ms-surface-inset px-3 py-1.5 font-medium text-slate-600 dark:text-slate-300"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>{t.isArchived ? 'Restaurar' : 'Archivar'}</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-3xl ms-surface p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Lecciones detalladas ({filteredLessons.length})
            </h3>
            <div className="divide-y divide-slate-200/60 dark:divide-white/10 rounded-2xl border border-slate-200/70 dark:border-white/10">
              {filteredLessons.map((l) => (
                <div key={l.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-slate-500">
                      {l.topicTitle} · v{l.versionNumber} · {l.estimatedMinutes} min
                    </p>
                    <p className="font-semibold text-slate-900 dark:text-white text-sm">{l.title}</p>
                    <p className="text-slate-600 dark:text-slate-300 line-clamp-1">{l.summary}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {l.isPublished ? 'Activa' : 'Borrador'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: ASIGNATURAS Y CATEGORÍAS */}
      {cmsTab === 'subjects' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-3xl ms-surface p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Asignaturas ({data.subjects.length})
              </h3>
              <button
                type="button"
                onClick={() => setSubjModal(true)}
                className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Añadir asignatura</span>
              </button>
            </div>
            <div className="space-y-2.5">
              {data.subjects.map((s) => (
                <div key={s.id} className="rounded-2xl ms-surface-inset p-3.5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: s.accentColor }}
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white">{s.title}</p>
                      <p className="text-slate-500 truncate">{s.description}</p>
                    </div>
                  </div>
                  <span className="font-mono text-slate-400">#{s.displayOrder}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-3xl ms-surface p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Categorías ({data.categories.length})
              </h3>
              <button
                type="button"
                onClick={() => setCatModal(true)}
                className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Añadir categoría</span>
              </button>
            </div>
            <div className="space-y-2.5">
              {data.categories.map((c) => (
                <div key={c.id} className="rounded-2xl ms-surface-inset p-3.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-[11px] text-blue-600 dark:text-blue-400 font-semibold">
                      {subjectMap.get(c.subjectId)?.title || 'Asignatura'}
                    </p>
                    <p className="font-semibold text-slate-900 dark:text-white">{c.title}</p>
                    <p className="text-slate-500 truncate">{c.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: FLASHCARDS */}
      {cmsTab === 'flashcards' && (
        <section className="rounded-3xl ms-surface p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Banco de Flashcards ({filteredFlashcards.length})
            </h3>
            <button
              type="button"
              onClick={() => setFcModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nueva flashcard</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredFlashcards.map((fc) => (
              <div key={fc.id} className="rounded-2xl ms-surface-inset p-4 flex items-start justify-between gap-3 text-xs">
                <div className="space-y-1 min-w-0">
                  <p className="text-blue-600 dark:text-blue-400 font-semibold">{fc.topicTitle}</p>
                  <p className="font-semibold text-slate-900 dark:text-white">{fc.frontText}</p>
                  <p className="text-slate-600 dark:text-slate-300">{fc.backText}</p>
                </div>
                {data.migration0015Applied && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/academy/admin/flashcards/${fc.id}`, { method: 'DELETE' });
                      showToast('Flashcard eliminada.', 'success');
                      void loadCms();
                    }}
                    className="rounded-lg p-1.5 text-red-500 hover:bg-red-500/10 shrink-0"
                    aria-label="Eliminar flashcard"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 4: PREGUNTAS Y TESTS */}
      {cmsTab === 'questions' && (
        <section className="rounded-3xl ms-surface p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Banco de preguntas y tests ({filteredQuestions.length})
            </h3>
            <button
              type="button"
              onClick={() => setQModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nueva pregunta</span>
            </button>
          </div>
          <div className="divide-y divide-slate-200/60 dark:divide-white/10 rounded-2xl border border-slate-200/70 dark:border-white/10">
            {filteredQuestions.map((q) => (
              <div key={q.id} className="p-4 flex items-start justify-between gap-3 text-xs">
                <div className="space-y-1 min-w-0">
                  <p className="text-slate-500">
                    {q.topicTitle} · Modo {q.questionMode} · {DIFFICULTY_LABELS[q.difficulty] || q.difficulty}
                  </p>
                  <p className="font-semibold text-sm text-slate-900 dark:text-white">{q.prompt}</p>
                  <p className="text-emerald-700 dark:text-emerald-300">
                    Correcta(s): {q.correctOptionIds.join(', ')} · {q.explanation}
                  </p>
                </div>
                {data.migration0015Applied && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/academy/admin/practice-questions/${q.id}`, {
                        method: 'DELETE',
                      });
                      showToast('Pregunta eliminada.', 'success');
                      void loadCms();
                    }}
                    className="rounded-lg p-1.5 text-red-500 hover:bg-red-500/10 shrink-0"
                    aria-label="Eliminar pregunta"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* MODALS */}
      <Modal open={subjModal} onClose={() => setSubjModal(false)} title="Nueva asignatura">
        <form onSubmit={handleCreateSubject} className="space-y-3 text-xs">
          <input
            required
            value={subjTitle}
            onChange={(e) => setSubjTitle(e.target.value)}
            placeholder="Título (ej. Física y Química)"
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
          />
          <textarea
            rows={2}
            value={subjDesc}
            onChange={(e) => setSubjDesc(e.target.value)}
            placeholder="Descripción breve"
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
          />
          <label className="flex items-center justify-between">
            <span>Color identificador</span>
            <input type="color" value={subjColor} onChange={(e) => setSubjColor(e.target.value)} />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-blue-600 py-2.5 font-semibold text-white"
          >
            {saving ? 'Guardando...' : 'Crear asignatura'}
          </button>
        </form>
      </Modal>

      <Modal open={catModal} onClose={() => setCatModal(false)} title="Nueva categoría">
        <form onSubmit={handleCreateCategory} className="space-y-3 text-xs">
          <Select
            value={catSubjectId}
            onChange={setCatSubjectId}
            options={data.subjects.map((s) => ({ value: s.id, label: s.title }))}
          />
          <input
            required
            value={catTitle}
            onChange={(e) => setCatTitle(e.target.value)}
            placeholder="Título de la categoría"
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
          />
          <textarea
            rows={2}
            value={catDesc}
            onChange={(e) => setCatDesc(e.target.value)}
            placeholder="Descripción"
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-blue-600 py-2.5 font-semibold text-white"
          >
            {saving ? 'Guardando...' : 'Crear categoría'}
          </button>
        </form>
      </Modal>

      <Modal open={topicModal} onClose={() => setTopicModal(false)} title="Nuevo tema de estudio">
        <form onSubmit={handleCreateTopic} className="space-y-3 text-xs">
          <Select
            value={topicSubjId}
            onChange={setTopicSubjId}
            options={data.subjects.map((s) => ({ value: s.id, label: s.title }))}
          />
          <Select
            value={topicCatId}
            onChange={setTopicCatId}
            options={[
              { value: '', label: 'Selecciona categoría (opcional)' },
              ...data.categories
                .filter((c) => c.subjectId === topicSubjId)
                .map((c) => ({ value: c.id, label: c.title })),
            ]}
          />
          <input
            required
            value={topicTitle}
            onChange={(e) => setTopicTitle(e.target.value)}
            placeholder="Título del tema"
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
          />
          <textarea
            rows={2}
            value={topicDesc}
            onChange={(e) => setTopicDesc(e.target.value)}
            placeholder="Descripción pedagógica"
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              value={topicDifficulty}
              onChange={(val) =>
                setTopicDifficulty(val as 'BASIC' | 'INTERMEDIATE' | 'ADVANCED')
              }
              options={[
                { value: 'BASIC', label: 'Básico' },
                { value: 'INTERMEDIATE', label: 'Intermedio' },
                { value: 'ADVANCED', label: 'Avanzado' },
              ]}
            />
            <Select
              value={topicDiagram}
              onChange={setTopicDiagram}
              options={[
                { value: 'none', label: 'Sin visualizador especial' },
                { value: 'equation_steps', label: 'Laboratorio de ecuaciones' },
                { value: 'geometry', label: 'Simulador geometría' },
                { value: 'periodic_table', label: 'Tabla periódica' },
                { value: 'geography_capitals', label: 'Tabla de capitales' },
                { value: 'timeline', label: 'Línea temporal' },
                { value: 'grammar_table', label: 'Matriz de verbos' },
                { value: 'web_code', label: 'Box Model CSS' },
              ]}
            />
          </div>
          <input
            type="number"
            min={5}
            max={120}
            value={topicMinutes}
            onChange={(e) => setTopicMinutes(Number(e.target.value))}
            placeholder="Duración estimada (min)"
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-blue-600 py-2.5 font-semibold text-white"
          >
            {saving ? 'Guardando...' : 'Crear tema'}
          </button>
        </form>
      </Modal>

      <Modal open={lessonModal} onClose={() => setLessonModal(false)} title="Nueva lección">
        <form onSubmit={handleCreateLesson} className="space-y-3 text-xs">
          <Select
            value={lessonTopicId}
            onChange={setLessonTopicId}
            options={data.topics.map((t) => ({ value: t.id, label: t.title }))}
          />
          <input
            required
            value={lessonTitle}
            onChange={(e) => setLessonTitle(e.target.value)}
            placeholder="Título de la lección"
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
          />
          <input
            value={lessonSummary}
            onChange={(e) => setLessonSummary(e.target.value)}
            placeholder="Resumen de 1 frase"
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
          />
          <textarea
            required
            rows={5}
            value={lessonMarkdown}
            onChange={(e) => setLessonMarkdown(e.target.value)}
            placeholder="Contenido estructurado en Markdown (usa ## y ### para subtítulos)..."
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-blue-600 py-2.5 font-semibold text-white"
          >
            {saving ? 'Publicando...' : 'Publicar lección'}
          </button>
        </form>
      </Modal>

      <Modal open={fcModal} onClose={() => setFcModal(false)} title="Nueva flashcard">
        <form onSubmit={handleCreateFlashcard} className="space-y-3 text-xs">
          <Select
            value={fcTopicId}
            onChange={setFcTopicId}
            options={data.topics.map((t) => ({ value: t.id, label: t.title }))}
          />
          <input
            required
            value={fcFront}
            onChange={(e) => setFcFront(e.target.value)}
            placeholder="Anverso (pregunta o concepto)"
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
          />
          <textarea
            required
            rows={3}
            value={fcBack}
            onChange={(e) => setFcBack(e.target.value)}
            placeholder="Reverso (respuesta verificada)"
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
          />
          <input
            value={fcHint}
            onChange={(e) => setFcHint(e.target.value)}
            placeholder="Pista breve (opcional)"
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-blue-600 py-2.5 font-semibold text-white"
          >
            {saving ? 'Guardando...' : 'Añadir flashcard'}
          </button>
        </form>
      </Modal>

      <Modal open={qModal} onClose={() => setQModal(false)} title="Nueva pregunta / test">
        <form onSubmit={handleCreateQuestion} className="space-y-3 text-xs">
          <Select
            value={qTopicId}
            onChange={setQTopicId}
            options={data.topics.map((t) => ({ value: t.id, label: t.title }))}
          />
          <div className="grid grid-cols-2 gap-2">
            <Select
              value={qMode}
              onChange={(val) => setQMode(val as 'TEST' | 'QUICK' | 'PRACTICE')}
              options={[
                { value: 'TEST', label: 'Modo Test' },
                { value: 'QUICK', label: 'Preguntas rápidas' },
                { value: 'PRACTICE', label: 'Modo práctica' },
              ]}
            />
            <Select
              value={qDifficulty}
              onChange={(val) =>
                setQDifficulty(val as 'BASIC' | 'INTERMEDIATE' | 'ADVANCED')
              }
              options={[
                { value: 'BASIC', label: 'Básico' },
                { value: 'INTERMEDIATE', label: 'Intermedio' },
                { value: 'ADVANCED', label: 'Avanzado' },
              ]}
            />
          </div>
          <textarea
            required
            rows={2}
            value={qPrompt}
            onChange={(e) => setQPrompt(e.target.value)}
            placeholder="Enunciado de la pregunta"
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <input required value={qOptA} onChange={(e) => setQOptA(e.target.value)} placeholder="Opción A" className="rounded-xl ms-surface-inset px-3 py-2" />
            <input required value={qOptB} onChange={(e) => setQOptB(e.target.value)} placeholder="Opción B" className="rounded-xl ms-surface-inset px-3 py-2" />
            <input value={qOptC} onChange={(e) => setQOptC(e.target.value)} placeholder="Opción C" className="rounded-xl ms-surface-inset px-3 py-2" />
            <input value={qOptD} onChange={(e) => setQOptD(e.target.value)} placeholder="Opción D" className="rounded-xl ms-surface-inset px-3 py-2" />
          </div>
          <Select
            value={qCorrectId}
            onChange={setQCorrectId}
            options={[
              { value: 'a', label: 'Respuesta correcta: Opción A' },
              { value: 'b', label: 'Respuesta correcta: Opción B' },
              { value: 'c', label: 'Respuesta correcta: Opción C' },
              { value: 'd', label: 'Respuesta correcta: Opción D' },
            ]}
          />
          <textarea
            rows={2}
            value={qExplanation}
            onChange={(e) => setQExplanation(e.target.value)}
            placeholder="Explicación que verá el alumno tras responder"
            className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-blue-600 py-2.5 font-semibold text-white"
          >
            {saving ? 'Guardando...' : 'Guardar pregunta'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
