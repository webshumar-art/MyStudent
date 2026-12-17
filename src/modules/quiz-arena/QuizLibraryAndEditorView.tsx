import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Copy,
  Edit3,
  Flag,
  Heart,
  Play,
  Plus,
  Search,
  Send,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { sanitizeQuizImageSource } from '../../lib/urlSafety.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import {
  GlobalModal,
  ModalFormField,
  ModalOptionCard,
} from '../../components/ui/GlobalModalSystem.tsx';
import type { QuizArenaMode, QuizDifficulty, QuizQuestionType } from '../../types/quizArena.ts';

interface CategoryItem {
  id: string;
  slug: string;
  name: string;
  icon: string;
}

interface QuizSummary {
  id: string;
  creatorId: string;
  creatorName: string;
  categoryId: string | null;
  category: CategoryItem | null;
  title: string;
  description: string;
  subject: string;
  educationLevel: string;
  language: string;
  visibility: string;
  status: string;
  moderationReason?: string;
  isOfficial: boolean;
  defaultTimeSec: number;
  powerupsEnabled: boolean;
  questionCount: number;
  playCount: number;
  favoriteCount: number;
  avgRating: number;
  ratingsCount: number;
  isFavorited: boolean;
}

interface QuizRatingItem {
  id: string;
  rating: number;
  comment: string;
  userName: string;
  createdAt: string;
}

interface QuestionDraft {
  id: string;
  position: number;
  questionType: QuizQuestionType;
  prompt: string;
  explanation: string;
  imageUrl: string;
  options: Array<{ id: string; text: string }>;
  correctAnswer: Record<string, unknown>;
  revealMs: number;
  pointsBase: number;
  timeLimitSec: number;
  difficulty: QuizDifficulty;
}

interface QuizLibraryAndEditorViewProps {
  onPlayQuiz: (quizId: string, mode: QuizArenaMode) => void;
}

const QUESTION_TYPES: Array<{ value: QuizQuestionType; label: string }> = [
  { value: 'MULTIPLE_CHOICE', label: 'Opción múltiple' },
  { value: 'TRUE_FALSE', label: 'Verdadero / Falso' },
  { value: 'IMAGE_QUIZ', label: 'Quiz visual / Imagen' },
  { value: 'OBSERVATION', label: 'Observación / Diagrama' },
  { value: 'MEMORY', label: 'Memoria rápida' },
  { value: 'SEQUENCE', label: 'Ordenar secuencia' },
  { value: 'SHORT_ANSWER', label: 'Respuesta corta' },
];

export const QuizLibraryAndEditorView: React.FC<QuizLibraryAndEditorViewProps> = ({
  onPlayQuiz,
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'official' | 'community' | 'mine' | 'favorites' | 'EDITOR'>('official');
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedDifficulty, setSelectedDifficulty] = useState('ALL');
  const [selectedLanguage, setSelectedLanguage] = useState('ALL');
  const [sortBy, setSortBy] = useState<'popular' | 'rating' | 'recent'>('popular');

  // Detail modal
  const [detailQuiz, setDetailQuiz] = useState<QuizSummary | null>(null);
  const [detailRatings, setDetailRatings] = useState<QuizRatingItem[]>([]);
  const [selectedMode, setSelectedMode] = useState<QuizArenaMode>('QUIZ_CLASSIC');
  const [ratingScore, setRatingScore] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);

  // Report modal
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('Contenido erróneo o inapropiado');
  const [reportDetails, setReportDetails] = useState('');

  // Editor state
  const [editingQuizId, setEditingQuizId] = useState<string | null>(null);
  const [editorTitle, setEditorTitle] = useState('');
  const [editorDesc, setEditorDesc] = useState('');
  const [editorCategoryId, setEditorCategoryId] = useState('');
  const [editorSubject, setEditorSubject] = useState('Matemáticas');
  const [editorLanguage, setEditorLanguage] = useState<'es' | 'ca' | 'en'>('es');
  const [editorVisibility, setEditorVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [editorTime, setEditorTime] = useState(20);
  const [editorPowerups, setEditorPowerups] = useState(true);
  const [editorQuestions, setEditorQuestions] = useState<QuestionDraft[]>([]);
  const [savingQuiz, setSavingQuiz] = useState(false);

  const isStaff = ['ADMIN', 'SUPERADMIN', 'MODERATOR'].includes(String(user?.role || '').toUpperCase());

  const fetchMeta = useCallback(async () => {
    try {
      const res = await apiFetch<{ categories: CategoryItem[] }>('/api/quiz-arena/meta');
      if (Array.isArray(res?.categories)) {
        setCategories(res.categories);
        if (!editorCategoryId && res.categories[0]) {
          setEditorCategoryId(res.categories[0].id);
        }
      }
    } catch {
      // ignore
    }
  }, [editorCategoryId]);

  const fetchQuizzes = useCallback(async () => {
    if (activeTab === 'EDITOR') return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('scope', activeTab);
      params.set('sort', sortBy);
      if (selectedCategory !== 'ALL') params.set('categoryId', selectedCategory);
      if (selectedDifficulty !== 'ALL') params.set('difficulty', selectedDifficulty);
      if (selectedLanguage !== 'ALL') params.set('language', selectedLanguage);
      if (search.trim()) params.set('search', search.trim());

      const res = await apiFetch<{ quizzes: QuizSummary[] }>(`/api/quiz-arena/quizzes?${params.toString()}`);
      setQuizzes(Array.isArray(res?.quizzes) ? res.quizzes : []);
    } catch {
      setQuizzes([]);
    } finally {
      setLoading(false);
    }
  }, [activeTab, sortBy, selectedCategory, selectedDifficulty, selectedLanguage, search]);

  useEffect(() => {
    void fetchMeta();
  }, [fetchMeta]);

  useEffect(() => {
    void fetchQuizzes();
  }, [fetchQuizzes]);

  const openQuizDetail = async (quiz: QuizSummary) => {
    setDetailQuiz(quiz);
    setDetailRatings([]);
    try {
      const res = await apiFetch<{ quiz: QuizSummary; ratings: QuizRatingItem[] }>(
        `/api/quiz-arena/quizzes/${quiz.id}`
      );
      if (res?.quiz) setDetailQuiz(res.quiz);
      if (Array.isArray(res?.ratings)) setDetailRatings(res.ratings);
    } catch {
      // keep summary
    }
  };

  const handleToggleFavorite = async (quizId: string) => {
    try {
      const res = await apiFetch<{ favorited: boolean }>(
        `/api/quiz-arena/quizzes/${quizId}/favorite`,
        { method: 'POST' }
      );
      setQuizzes((prev) =>
        prev.map((q) =>
          q.id === quizId
            ? {
                ...q,
                isFavorited: res.favorited,
                favoriteCount: Math.max(0, q.favoriteCount + (res.favorited ? 1 : -1)),
              }
            : q
        )
      );
      if (detailQuiz?.id === quizId) {
        setDetailQuiz((prev) => (prev ? { ...prev, isFavorited: res.favorited } : null));
      }
    } catch {
      showToast('No se pudo actualizar favoritos', 'error');
    }
  };

  const handleRateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailQuiz) return;
    setSubmittingRating(true);
    try {
      const res = await apiFetch<{ avgRating: number; ratingsCount: number }>(
        `/api/quiz-arena/quizzes/${detailQuiz.id}/rate`,
        {
          method: 'POST',
          body: JSON.stringify({ rating: ratingScore, comment: ratingComment.trim() }),
        }
      );
      showToast('¡Valoración guardada!', 'success');
      setRatingComment('');
      setDetailQuiz((prev) =>
        prev ? { ...prev, avgRating: res.avgRating, ratingsCount: res.ratingsCount } : null
      );
      void openQuizDetail(detailQuiz);
      void fetchQuizzes();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No se pudo valorar', 'error');
    } finally {
      setSubmittingRating(false);
    }
  };

  const handleDuplicateQuiz = async (quizId: string) => {
    try {
      await apiFetch(`/api/quiz-arena/quizzes/${quizId}/duplicate`, { method: 'POST' });
      showToast('Quiz duplicado en "Mis Quizzes" como borrador.', 'success');
      setDetailQuiz(null);
      setActiveTab('mine');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No se pudo duplicar', 'error');
    }
  };

  const handleDeleteQuiz = async (quizId: string) => {
    try {
      await apiFetch(`/api/quiz-arena/quizzes/${quizId}`, { method: 'DELETE' });
      showToast('Quiz eliminado.', 'info');
      setDetailQuiz(null);
      void fetchQuizzes();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar', 'error');
    }
  };

  const handleSubmitReview = async (quizId: string) => {
    try {
      await apiFetch(`/api/quiz-arena/quizzes/${quizId}/submit-review`, { method: 'POST' });
      showToast('Quiz enviado a revisión del equipo moderador.', 'success');
      setDetailQuiz(null);
      void fetchQuizzes();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No se pudo enviar a revisión', 'error');
    }
  };

  const handleReportQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTargetId) return;
    try {
      await apiFetch('/api/quiz-arena/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'QUIZ',
          targetId: reportTargetId,
          reason: reportReason,
          details: reportDetails.trim(),
        }),
      });
      showToast('Reporte enviado al equipo de moderación.', 'success');
      setReportTargetId(null);
      setReportDetails('');
    } catch {
      showToast('Error al enviar reporte.', 'error');
    }
  };

  const makeBlankQuestion = (type: QuizQuestionType = 'MULTIPLE_CHOICE', pos = 1): QuestionDraft => {
    const newId = `q_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    let options = [
      { id: `${newId}_1`, text: 'Opción A' },
      { id: `${newId}_2`, text: 'Opción B' },
      { id: `${newId}_3`, text: 'Opción C' },
      { id: `${newId}_4`, text: 'Opción D' },
    ];
    let correctAnswer: Record<string, unknown> = { optionId: `${newId}_1` };

    if (type === 'TRUE_FALSE') {
      options = [
        { id: `${newId}_t`, text: 'Verdadero' },
        { id: `${newId}_f`, text: 'Falso' },
      ];
      correctAnswer = { optionId: `${newId}_t` };
    } else if (type === 'SEQUENCE') {
      options = [
        { id: `${newId}_s1`, text: 'Paso 1' },
        { id: `${newId}_s2`, text: 'Paso 2' },
        { id: `${newId}_s3`, text: 'Paso 3' },
      ];
      correctAnswer = { order: [`${newId}_s1`, `${newId}_s2`, `${newId}_s3`] };
    } else if (type === 'SHORT_ANSWER') {
      options = [];
      correctAnswer = { text: 'Respuesta', accepted: ['Respuesta'] };
    }

    return {
      id: newId,
      position: pos,
      questionType: type,
      prompt: '',
      explanation: '',
      imageUrl: '',
      options,
      correctAnswer,
      revealMs: 3500,
      pointsBase: 800,
      timeLimitSec: editorTime,
      difficulty: 'MEDIUM',
    };
  };

  const startNewQuiz = () => {
    setEditingQuizId(null);
    setEditorTitle('');
    setEditorDesc('');
    setEditorSubject('Matemáticas');
    setEditorLanguage('es');
    setEditorVisibility('PUBLIC');
    setEditorTime(20);
    setEditorPowerups(true);
    setEditorQuestions([makeBlankQuestion('MULTIPLE_CHOICE', 1)]);
    setActiveTab('EDITOR');
  };

  const loadQuizIntoEditor = async (quizId: string) => {
    try {
      const res = await apiFetch<{
        quiz: QuizSummary;
        questions: Array<{
          id: string;
          position: number;
          questionType: QuizQuestionType;
          prompt: string;
          explanation?: string;
          imageUrl: string | null;
          options: Array<{ id: string; text: string }>;
          correctAnswer?: Record<string, unknown>;
          revealMs: number;
          pointsBase: number;
          timeLimitSec: number;
          difficulty: QuizDifficulty;
        }>;
      }>(`/api/quiz-arena/quizzes/${quizId}`);

      setEditingQuizId(res.quiz.id);
      setEditorTitle(res.quiz.title);
      setEditorDesc(res.quiz.description || '');
      setEditorCategoryId(res.quiz.categoryId || categories[0]?.id || '');
      setEditorSubject(res.quiz.subject || 'General');
      setEditorLanguage((res.quiz.language as 'es' | 'ca' | 'en') || 'es');
      setEditorVisibility((res.quiz.visibility as 'PUBLIC' | 'PRIVATE') || 'PUBLIC');
      setEditorTime(res.quiz.defaultTimeSec || 20);
      setEditorPowerups(res.quiz.powerupsEnabled !== false);
      setEditorQuestions(
        res.questions.map((q, idx) => ({
          id: q.id,
          position: idx + 1,
          questionType: q.questionType,
          prompt: q.prompt,
          explanation: q.explanation || '',
          imageUrl: q.imageUrl || '',
          options: Array.isArray(q.options) ? q.options : [],
          correctAnswer: q.correctAnswer || {},
          revealMs: q.revealMs || 3500,
          pointsBase: q.pointsBase || 800,
          timeLimitSec: q.timeLimitSec || 20,
          difficulty: q.difficulty || 'MEDIUM',
        }))
      );
      setDetailQuiz(null);
      setActiveTab('EDITOR');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'No se pudo cargar el quiz para editar', 'error');
    }
  };

  const handleSaveQuiz = async (mode: 'DRAFT' | 'REVIEW' | 'PUBLISHED') => {
    if (!editorTitle.trim()) {
      showToast('Ingresa un título para el quiz', 'error');
      return;
    }
    if (editorQuestions.length < 1 || editorQuestions.some((q) => !q.prompt.trim())) {
      showToast('Todas las preguntas deben tener enunciado.', 'error');
      return;
    }

    setSavingQuiz(true);
    try {
      const targetStatus =
        mode === 'DRAFT'
          ? 'DRAFT'
          : mode === 'REVIEW'
          ? 'UNDER_REVIEW'
          : isStaff
          ? 'PUBLISHED'
          : 'PUBLISHED';

      const payload = {
        ...(editingQuizId ? { id: editingQuizId } : {}),
        title: editorTitle.trim(),
        description: editorDesc.trim(),
        categoryId: editorCategoryId || null,
        subject: editorSubject.trim() || 'General',
        language: editorLanguage,
        visibility: editorVisibility,
        defaultTimeSec: editorTime,
        powerupsEnabled: editorPowerups,
        status: targetStatus,
        questions: editorQuestions.map((q) => ({
          questionType: q.questionType,
          prompt: q.prompt.trim(),
          explanation: q.explanation.trim(),
          imageUrl: q.imageUrl.trim() || null,
          options: q.options,
          correctAnswer:
            q.questionType === 'SEQUENCE'
              ? { order: q.options.map((o) => o.id) }
              : q.correctAnswer,
          revealMs: q.revealMs,
          timeLimitSec: q.timeLimitSec,
          difficulty: q.difficulty,
          pointsBase: q.pointsBase,
        })),
      };

      const url = editingQuizId ? `/api/quiz-arena/quizzes/${editingQuizId}` : '/api/quiz-arena/quizzes';
      const method = editingQuizId ? 'PUT' : 'POST';
      await apiFetch<{ quiz: QuizSummary }>(url, {
        method,
        body: JSON.stringify(payload),
      });

      showToast(
        targetStatus === 'DRAFT'
          ? 'Borrador guardado en Mis Quizzes'
          : targetStatus === 'UNDER_REVIEW'
          ? 'Quiz enviado a revisión del administrador'
          : '¡Quiz publicado con éxito!',
        'success'
      );
      setEditingQuizId(null);
      setActiveTab('mine');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Error al guardar el quiz', 'error');
    } finally {
      setSavingQuiz(false);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-6 px-1 py-2">
      {/* Top Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'official', label: 'Quizzes Oficiales' },
              { id: 'community', label: 'Comunidad' },
              { id: 'mine', label: 'Mis Quizzes' },
              { id: 'favorites', label: 'Favoritos' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                activeTab === t.id
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}

          <button
            type="button"
            onClick={startNewQuiz}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center gap-1.5 ${
              activeTab === 'EDITOR'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50'
            }`}
          >
            <Plus className="w-4 h-4" />
            {editingQuizId && activeTab === 'EDITOR' ? 'Editando Quiz' : 'Crear Quiz'}
          </button>
        </div>

        {activeTab !== 'EDITOR' && (
          <span className="text-xs text-slate-500 font-mono">{quizzes.length} quizzes</span>
        )}
      </div>

      {/* Editor View */}
      {activeTab === 'EDITOR' ? (
        <div className="flex flex-col gap-6">
          <div className="rounded-3xl p-6 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-indigo-600" />
                {editingQuizId ? 'Editar Quiz' : 'Creador de Quizzes Interactivos'}
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('mine')}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                Volver a Mis Quizzes
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="md:col-span-2 flex flex-col gap-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-300">Título *</label>
                <input
                  type="text"
                  value={editorTitle}
                  onChange={(e) => setEditorTitle(e.target.value)}
                  placeholder="Ej: Desafío de Física Cuántica"
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-300">Categoría</label>
                <select
                  value={editorCategoryId}
                  onChange={(e) => setEditorCategoryId(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-300">Materia</label>
                <input
                  type="text"
                  value={editorSubject}
                  onChange={(e) => setEditorSubject(e.target.value)}
                  placeholder="Ej: Matemáticas"
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-300">Idioma</label>
                <select
                  value={editorLanguage}
                  onChange={(e) => setEditorLanguage(e.target.value as 'es' | 'ca' | 'en')}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                >
                  <option value="es">Español</option>
                  <option value="ca">Català</option>
                  <option value="en">English</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Tiempo base (seg)
                </label>
                <input
                  type="number"
                  min={8}
                  max={60}
                  value={editorTime}
                  onChange={(e) => setEditorTime(Number(e.target.value))}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>

              <div className="md:col-span-3 flex flex-col gap-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-300">Descripción</label>
                <textarea
                  value={editorDesc}
                  onChange={(e) => setEditorDesc(e.target.value)}
                  placeholder="Describe qué practicarán los estudiantes..."
                  rows={2}
                  className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>

              <div className="md:col-span-3 flex flex-wrap items-center gap-6">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Visibilidad:</span>
                  <select
                    value={editorVisibility}
                    onChange={(e) => setEditorVisibility(e.target.value as 'PUBLIC' | 'PRIVATE')}
                    className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  >
                    <option value="PUBLIC">Público</option>
                    <option value="PRIVATE">Privado</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editorPowerups}
                    onChange={(e) => setEditorPowerups(e.target.checked)}
                  />
                  <span>Permitir potenciadores en este quiz</span>
                </label>
              </div>
            </div>
          </div>

          {/* Question List */}
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                Preguntas ({editorQuestions.length})
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                {QUESTION_TYPES.map((qt) => (
                  <button
                    key={qt.value}
                    type="button"
                    onClick={() =>
                      setEditorQuestions((prev) => [
                        ...prev,
                        makeBlankQuestion(qt.value, prev.length + 1),
                      ])
                    }
                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-700 dark:text-slate-300 text-xs font-semibold"
                  >
                    + {qt.label}
                  </button>
                ))}
              </div>
            </div>

            {editorQuestions.map((q, idx) => {
              const previewImg = sanitizeQuizImageSource(q.imageUrl);
              return (
                <div
                  key={q.id}
                  className="rounded-2xl p-5 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                        #{idx + 1} · {QUESTION_TYPES.find((t) => t.value === q.questionType)?.label}
                      </span>
                      <select
                        value={q.difficulty}
                        onChange={(e) => {
                          const updated = [...editorQuestions];
                          updated[idx].difficulty = e.target.value as QuizDifficulty;
                          setEditorQuestions(updated);
                        }}
                        className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px]"
                      >
                        <option value="EASY">Fácil</option>
                        <option value="MEDIUM">Medio</option>
                        <option value="HARD">Difícil</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => {
                          const arr = [...editorQuestions];
                          [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                          setEditorQuestions(arr);
                        }}
                        className="p-1 rounded-lg text-slate-400 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === editorQuestions.length - 1}
                        onClick={() => {
                          const arr = [...editorQuestions];
                          [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
                          setEditorQuestions(arr);
                        }}
                        className="p-1 rounded-lg text-slate-400 hover:text-slate-700 disabled:opacity-30"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditorQuestions(editorQuestions.filter((item) => item.id !== q.id))
                        }
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={q.prompt}
                    onChange={(e) => {
                      const updated = [...editorQuestions];
                      updated[idx].prompt = e.target.value;
                      setEditorQuestions(updated);
                    }}
                    placeholder="Enunciado de la pregunta..."
                    className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-medium"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        value={q.imageUrl}
                        onChange={(e) => {
                          const updated = [...editorQuestions];
                          updated[idx].imageUrl = e.target.value;
                          setEditorQuestions(updated);
                        }}
                        placeholder="URL de imagen o SVG seguro (opcional)"
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={8}
                        max={60}
                        value={q.timeLimitSec}
                        onChange={(e) => {
                          const updated = [...editorQuestions];
                          updated[idx].timeLimitSec = Number(e.target.value);
                          setEditorQuestions(updated);
                        }}
                        className="w-1/2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                        title="Segundos"
                      />
                      <input
                        type="number"
                        min={300}
                        max={1500}
                        step={50}
                        value={q.pointsBase}
                        onChange={(e) => {
                          const updated = [...editorQuestions];
                          updated[idx].pointsBase = Number(e.target.value);
                          setEditorQuestions(updated);
                        }}
                        className="w-1/2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                        title="Puntos base"
                      />
                    </div>
                  </div>

                  {previewImg && (
                    <img
                      src={previewImg}
                      alt="Vista previa"
                      className="max-h-32 w-fit rounded-xl border border-slate-200 dark:border-slate-700 p-1"
                    />
                  )}

                  {/* Options by type */}
                  {['MULTIPLE_CHOICE', 'TRUE_FALSE', 'IMAGE_QUIZ', 'OBSERVATION', 'MEMORY'].includes(
                    q.questionType
                  ) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, optIdx) => (
                        <div
                          key={opt.id}
                          className={`flex items-center gap-2 p-2.5 rounded-xl border ${
                            String(q.correctAnswer.optionId) === opt.id
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400'
                              : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`correct_${q.id}`}
                            checked={String(q.correctAnswer.optionId) === opt.id}
                            onChange={() => {
                              const updated = [...editorQuestions];
                              updated[idx].correctAnswer = { optionId: opt.id };
                              setEditorQuestions(updated);
                            }}
                          />
                          <input
                            type="text"
                            value={opt.text}
                            onChange={(e) => {
                              const updated = [...editorQuestions];
                              updated[idx].options[optIdx].text = e.target.value;
                              setEditorQuestions(updated);
                            }}
                            className="flex-1 bg-transparent text-xs font-medium focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {q.questionType === 'SEQUENCE' && (
                    <div className="flex flex-col gap-2">
                      <span className="text-[11px] text-slate-500">
                        Introduce los pasos en el orden correcto (el juego los barajará):
                      </span>
                      {q.options.map((opt, optIdx) => (
                        <div key={opt.id} className="flex items-center gap-2">
                          <span className="font-mono text-xs text-indigo-500 w-5">{optIdx + 1}.</span>
                          <input
                            type="text"
                            value={opt.text}
                            onChange={(e) => {
                              const updated = [...editorQuestions];
                              updated[idx].options[optIdx].text = e.target.value;
                              updated[idx].correctAnswer = {
                                order: updated[idx].options.map((o) => o.id),
                              };
                              setEditorQuestions(updated);
                            }}
                            className="flex-1 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {q.questionType === 'SHORT_ANSWER' && (
                    <div className="flex flex-col gap-1.5 text-xs">
                      <label className="font-semibold text-slate-600 dark:text-slate-300">
                        Respuestas aceptadas (separadas por coma):
                      </label>
                      <input
                        type="text"
                        value={
                          Array.isArray(q.correctAnswer.accepted)
                            ? (q.correctAnswer.accepted as string[]).join(', ')
                            : String(q.correctAnswer.text || '')
                        }
                        onChange={(e) => {
                          const list = e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean);
                          const updated = [...editorQuestions];
                          updated[idx].correctAnswer = {
                            text: list[0] || '',
                            accepted: list,
                          };
                          setEditorQuestions(updated);
                        }}
                        placeholder="Ej: París, Paris"
                        className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                  )}

                  <input
                    type="text"
                    value={q.explanation}
                    onChange={(e) => {
                      const updated = [...editorQuestions];
                      updated[idx].explanation = e.target.value;
                      setEditorQuestions(updated);
                    }}
                    placeholder="Explicación educativa tras revelar la respuesta (opcional)..."
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                </div>
              );
            })}

            <div className="flex flex-wrap items-center justify-end gap-3 mt-4">
              <button
                type="button"
                onClick={() => handleSaveQuiz('DRAFT')}
                disabled={savingQuiz}
                className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs"
              >
                Guardar Borrador
              </button>
              <button
                type="button"
                onClick={() => handleSaveQuiz('REVIEW')}
                disabled={savingQuiz}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-sm"
              >
                Enviar a Revisión
              </button>
              <button
                type="button"
                onClick={() => handleSaveQuiz('PUBLISHED')}
                disabled={savingQuiz}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md"
              >
                {savingQuiz ? 'Guardando...' : 'Publicar Ahora'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Quizzes Library Explorer */
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por materia, tema o palabras clave..."
                className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
              />
            </div>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <option value="ALL">Todas las categorías</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={selectedDifficulty}
              onChange={(e) => setSelectedDifficulty(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <option value="ALL">Cualquier dificultad</option>
              <option value="EASY">Fácil</option>
              <option value="MEDIUM">Medio</option>
              <option value="HARD">Difícil</option>
            </select>

            <select
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <option value="ALL">Todos los idiomas</option>
              <option value="es">Español</option>
              <option value="ca">Català</option>
              <option value="en">English</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'popular' | 'rating' | 'recent')}
              className="px-3 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <option value="popular">Más jugados</option>
              <option value="rating">Mejor valorados</option>
              <option value="recent">Más recientes</option>
            </select>
          </div>

          {loading ? (
            <div className="min-h-[300px] flex items-center justify-center">
              <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : quizzes.length === 0 ? (
            <div className="min-h-[250px] rounded-3xl bg-white/40 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center p-6 gap-2">
              <BookOpen className="w-10 h-10 text-slate-400 mb-1" />
              <p className="font-bold text-slate-700 dark:text-slate-200">No se encontraron quizzes</p>
              <p className="text-xs text-slate-400 max-w-xs">
                Prueba con otros filtros o crea tu propio quiz personalizado.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {quizzes.map((quiz) => (
                <div
                  key={quiz.id}
                  className="rounded-3xl p-5 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600 shadow-sm transition-all flex flex-col justify-between gap-4 group"
                >
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold text-[11px] uppercase tracking-wider">
                          {quiz.subject || quiz.category?.name || 'General'}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono uppercase text-slate-500">
                          {quiz.language || 'es'}
                        </span>
                        {quiz.isOfficial && (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                            Oficial
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(quiz.id)}
                        className={`p-1.5 rounded-xl transition-colors ${
                          quiz.isFavorited ? 'text-rose-500' : 'text-slate-400 hover:text-rose-500'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${quiz.isFavorited ? 'fill-rose-500' : ''}`} />
                      </button>
                    </div>

                    <h3 className="font-bold text-base text-slate-900 dark:text-white line-clamp-1 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                      {quiz.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {quiz.description || 'Pon a prueba tus conocimientos con este quiz interactivo.'}
                    </p>

                    {activeTab === 'mine' && (
                      <div className="flex flex-col gap-1">
                        <span className="text-[11px] font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                          Estado: {quiz.status}
                        </span>
                        {quiz.status === 'REJECTED' && quiz.moderationReason && (
                          <span className="text-[11px] text-rose-600 dark:text-rose-400">
                            Motivo: {quiz.moderationReason}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono">
                      <span>{quiz.questionCount} preg.</span>
                      <span>·</span>
                      <span>{quiz.playCount} partidas</span>
                      <span>·</span>
                      <span className="flex items-center gap-1 text-amber-500">
                        <Star className="w-3 h-3 fill-amber-500" />
                        {quiz.ratingsCount > 0 ? quiz.avgRating.toFixed(1) : 'Nuevo'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openQuizDetail(quiz)}
                        className="flex-1 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
                      >
                        Detalles
                      </button>
                      <button
                        type="button"
                        onClick={() => onPlayQuiz(quiz.id, 'QUIZ_CLASSIC')}
                        disabled={quiz.questionCount === 0}
                        className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold transition-all shadow-md shadow-indigo-500/20 flex items-center justify-center gap-1.5"
                      >
                        <Play className="w-3.5 h-3.5 fill-white" />
                        Jugar
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Quiz Detail Modal */}
      <GlobalModal
        open={Boolean(detailQuiz)}
        onClose={() => setDetailQuiz(null)}
        maxWidthClass="max-w-2xl"
        eyebrow={`${detailQuiz?.subject || detailQuiz?.category?.name || 'General'} · por ${detailQuiz?.creatorName || ''}`}
        title={detailQuiz?.title || ''}
        subtitle={detailQuiz?.description}
        icon={<BookOpen className="w-5 h-5" />}
        footer={
          detailQuiz ? (
            <div className="w-full flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDetailQuiz(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--ms-text-muted)] hover:bg-[var(--ms-surface-inset)] whitespace-nowrap shrink-0"
              >
                Cerrar
              </button>
              <button
                type="button"
                disabled={detailQuiz.questionCount === 0}
                onClick={() => {
                  const qId = detailQuiz.id;
                  setDetailQuiz(null);
                  onPlayQuiz(qId, selectedMode);
                }}
                className="liquid-btn-primary px-5 py-2.5 rounded-2xl font-bold text-xs flex items-center gap-2 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 fill-white" />
                Crear Sala con este Quiz
              </button>
            </div>
          ) : null
        }
      >
        {detailQuiz && (
          <div className="space-y-5">
            {/* Action toolbar */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => handleToggleFavorite(detailQuiz.id)}
                className="px-3 py-1.5 rounded-xl ms-surface-inset hover:border-rose-400 text-[var(--ms-text)] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Heart className={`w-3.5 h-3.5 ${detailQuiz.isFavorited ? 'fill-rose-500 text-rose-500' : ''}`} />
                {detailQuiz.isFavorited ? 'En favoritos' : 'Favorito'}
              </button>

              <button
                type="button"
                onClick={() => handleDuplicateQuiz(detailQuiz.id)}
                className="px-3 py-1.5 rounded-xl ms-surface-inset text-[var(--ms-text)] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                Duplicar
              </button>

              <button
                type="button"
                onClick={() => setReportTargetId(detailQuiz.id)}
                className="px-3 py-1.5 rounded-xl ms-surface-inset text-[var(--ms-text)] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Flag className="w-3.5 h-3.5" />
                Reportar
              </button>

              {(detailQuiz.creatorId === user?.id || isStaff) && (
                <>
                  <button
                    type="button"
                    onClick={() => loadQuizIntoEditor(detailQuiz.id)}
                    className="px-3 py-1.5 rounded-xl bg-indigo-500/12 border border-indigo-500/30 text-indigo-600 dark:text-indigo-300 font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Editar
                  </button>

                  {['DRAFT', 'REJECTED'].includes(detailQuiz.status) && (
                    <button
                      type="button"
                      onClick={() => handleSubmitReview(detailQuiz.id)}
                      className="px-3 py-1.5 rounded-xl bg-amber-500 text-slate-950 font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Enviar a revisión
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDeleteQuiz(detailQuiz.id)}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Eliminar
                  </button>
                </>
              )}
            </div>

            {/* Mode selection */}
            <div className="space-y-2.5">
              <label className="block text-xs font-bold text-[var(--ms-text-muted)] uppercase tracking-wider">
                Selecciona Modo de Juego
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {[
                  { mode: 'QUIZ_CLASSIC', label: 'Clásico', desc: 'Puntos por precisión y rachas' },
                  { mode: 'QUIZ_RACE', label: 'Carrera 2D', desc: 'Meta en pista con velocidad' },
                  { mode: 'TEAM_BATTLE', label: 'Equipos', desc: 'Duelo Azul vs Naranja' },
                  { mode: 'SURVIVAL_QUIZ', label: 'Supervivencia', desc: '3 vidas máximas por ronda' },
                  { mode: 'RANDOM_SHOW', label: 'Random Show', desc: 'Eventos y reglas dinámicas' },
                ].map((m) => (
                  <ModalOptionCard
                    key={m.mode}
                    selected={selectedMode === m.mode}
                    onClick={() => setSelectedMode(m.mode as QuizArenaMode)}
                    title={m.label}
                    description={m.desc}
                  />
                ))}
              </div>
            </div>

            {/* Ratings */}
            <form onSubmit={handleRateQuiz} className="rounded-2xl p-4 ms-surface-inset flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[var(--ms-text)]">
                  Valorar este quiz ({detailQuiz.ratingsCount} valoraciones ·{' '}
                  {detailQuiz.ratingsCount > 0 ? detailQuiz.avgRating.toFixed(1) : 'Sin votos'})
                </span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRatingScore(n)}
                      className="p-0.5"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          n <= ratingScore ? 'text-amber-500 fill-amber-500' : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={ratingComment}
                  onChange={(e) => setRatingComment(e.target.value)}
                  placeholder="Comentario breve sobre la calidad del quiz (opcional)..."
                  maxLength={240}
                  className="flex-1 px-3 py-2 rounded-xl ms-surface text-xs text-[var(--ms-text)]"
                />
                <button
                  type="submit"
                  disabled={submittingRating}
                  className="liquid-btn-primary px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Enviar
                </button>
              </div>
              {detailRatings.length > 0 && (
                <div className="flex flex-col gap-1.5 max-h-28 overflow-y-auto pt-1">
                  {detailRatings.slice(0, 5).map((r) => (
                    <div key={r.id} className="text-[11px] text-[var(--ms-text-muted)] flex items-center justify-between gap-2">
                      <span>
                        <strong className="text-[var(--ms-text)]">{r.userName}</strong>: {r.comment || `${r.rating} estrellas`}
                      </span>
                      <span className="text-amber-500 font-mono tabular-nums">{r.rating}★</span>
                    </div>
                  ))}
                </div>
              )}
            </form>
          </div>
        )}
      </GlobalModal>

      {/* Report Modal */}
      <GlobalModal
        open={Boolean(reportTargetId)}
        onClose={() => {
          setReportTargetId(null);
          setReportDetails('');
        }}
        layer="confirm"
        maxWidthClass="max-w-md"
        eyebrow="Moderación Quiz Arena"
        title="Reportar Quiz"
        subtitle="Cuéntanos qué problema has encontrado para que el equipo lo revise."
        icon={<Flag className="w-5 h-5 text-rose-500" />}
        isDirty={Boolean(reportDetails.trim())}
        footer={
          <div className="w-full flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setReportTargetId(null);
                setReportDetails('');
              }}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--ms-text-muted)] hover:bg-[var(--ms-surface-inset)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="qa-library-report-form"
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
            >
              Enviar Reporte
            </button>
          </div>
        }
      >
        <form id="qa-library-report-form" onSubmit={handleReportQuiz} className="space-y-4">
          <ModalFormField label="Motivo del reporte" required>
            <input
              type="text"
              required
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full px-3 py-2 rounded-xl ms-surface-inset text-xs text-[var(--ms-text)]"
            />
          </ModalFormField>
          <ModalFormField label="Detalles adicionales">
            <textarea
              rows={3}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Ej. Respuesta incorrecta en la pregunta 3..."
              className="w-full px-3 py-2 rounded-xl ms-surface-inset text-xs text-[var(--ms-text)]"
            />
          </ModalFormField>
        </form>
      </GlobalModal>
    </div>
  );
};
