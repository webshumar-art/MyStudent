import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  Heart,
  HelpCircle,
  Layers,
  Lightbulb,
  Plus,
  Play,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import type { QuizArenaMode, QuizDifficulty, QuizQuestionType } from '../../types/quizArena.ts';

interface QuizSummary {
  id: string;
  title: string;
  description: string;
  categorySlug: string;
  categoryName: string;
  subject: string;
  difficulty: QuizDifficulty;
  questionCount: number;
  timePerQuestionSec: number;
  playCount: number;
  favoriteCount: number;
  ratingAverage: number;
  ratingCount: number;
  isOfficial: boolean;
  authorId: string;
  authorName: string;
  isFavorited?: boolean;
}

interface QuestionDraft {
  id: string;
  position: number;
  questionType: QuizQuestionType;
  prompt: string;
  imageUrl?: string;
  options: Array<{ id: string; text: string }>;
  correctAnswer: Record<string, unknown>;
  explanation?: string;
  pointsBase: number;
  timeLimitSec: number;
}

interface QuizLibraryAndEditorViewProps {
  onPlayQuiz: (quizId: string, mode: QuizArenaMode) => void;
}

const CATEGORIES = [
  { slug: 'all', name: 'Todas las materias' },
  { slug: 'ciencias', name: 'Ciencias' },
  { slug: 'matematicas', name: 'Matemáticas' },
  { slug: 'historia', name: 'Historia' },
  { slug: 'lengua', name: 'Lengua y Literatura' },
  { slug: 'idiomas', name: 'Idiomas' },
  { slug: 'arte', name: 'Arte y Música' },
  { slug: 'tecnologia', name: 'Tecnología e Info' },
  { slug: 'geografia', name: 'Geografía' },
  { slug: 'logica', name: 'Lógica y Retos' },
  { slug: 'cultura-general', name: 'Cultura General' },
];

export const QuizLibraryAndEditorView: React.FC<QuizLibraryAndEditorViewProps> = ({
  onPlayQuiz,
}) => {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [activeTab, setActiveTab] = useState<'OFFICIAL' | 'COMMUNITY' | 'EDITOR'>('OFFICIAL');
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('all');

  // Selected Quiz Modal
  const [detailQuiz, setDetailQuiz] = useState<QuizSummary | null>(null);
  const [selectedMode, setSelectedMode] = useState<QuizArenaMode>('QUIZ_CLASSIC');

  // Quiz Editor State
  const [editorTitle, setEditorTitle] = useState('');
  const [editorDesc, setEditorDesc] = useState('');
  const [editorCategory, setEditorCategory] = useState('ciencias');
  const [editorSubject, setEditorSubject] = useState('General');
  const [editorDifficulty, setEditorDifficulty] = useState<QuizDifficulty>('MEDIUM');
  const [editorTime, setEditorTime] = useState(20);
  const [editorQuestions, setEditorQuestions] = useState<QuestionDraft[]>([]);
  const [savingQuiz, setSavingQuiz] = useState(false);

  // Fetch quizzes
  const fetchQuizzes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ success: boolean; data: QuizSummary[] }>('/api/quiz-arena/quizzes');
      if (res && res.success && Array.isArray(res.data)) {
        setQuizzes(res.data);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchQuizzes();
  }, [fetchQuizzes]);

  // Filtered quizzes
  const filteredQuizzes = useMemo(() => {
    return quizzes.filter((q) => {
      if (activeTab === 'OFFICIAL' && !q.isOfficial) return false;
      if (activeTab === 'COMMUNITY' && q.isOfficial) return false;
      if (selectedCategory !== 'all' && q.categorySlug !== selectedCategory) return false;
      if (selectedDifficulty !== 'all' && q.difficulty !== selectedDifficulty) return false;
      if (search.trim()) {
        const query = search.toLowerCase();
        return (
          q.title.toLowerCase().includes(query) ||
          q.description.toLowerCase().includes(query) ||
          q.subject.toLowerCase().includes(query)
        );
      }
      return true;
    });
  }, [quizzes, activeTab, selectedCategory, selectedDifficulty, search]);

  // Toggle favorite
  const handleToggleFavorite = async (quizId: string) => {
    try {
      const res = await apiFetch<{ success: boolean; data: { favorited: boolean } }>(
        `/api/quiz-arena/quizzes/${quizId}/favorite`,
        { method: 'POST' }
      );
      if (res && res.success) {
        setQuizzes((prev) =>
          prev.map((q) =>
            q.id === quizId
              ? {
                  ...q,
                  isFavorited: res.data.favorited,
                  favoriteCount: q.favoriteCount + (res.data.favorited ? 1 : -1),
                }
              : q
          )
        );
      }
    } catch {
      // ignore
    }
  };

  // Add question in editor
  const handleAddQuestion = (type: QuizQuestionType = 'MULTIPLE_CHOICE') => {
    const newId = `q_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    let defaultOptions = [
      { id: `${newId}_1`, text: 'Opción 1' },
      { id: `${newId}_2`, text: 'Opción 2' },
      { id: `${newId}_3`, text: 'Opción 3' },
      { id: `${newId}_4`, text: 'Opción 4' },
    ];
    let defaultCorrect: Record<string, unknown> = { optionId: `${newId}_1` };

    if (type === 'TRUE_FALSE') {
      defaultOptions = [
        { id: `${newId}_t`, text: 'Verdadero' },
        { id: `${newId}_f`, text: 'Falso' },
      ];
      defaultCorrect = { optionId: `${newId}_t` };
    } else if (type === 'SEQUENCE') {
      defaultOptions = [
        { id: `${newId}_s1`, text: 'Paso 1: Primer evento' },
        { id: `${newId}_s2`, text: 'Paso 2: Segundo evento' },
        { id: `${newId}_s3`, text: 'Paso 3: Tercer evento' },
      ];
      defaultCorrect = { order: [`${newId}_s1`, `${newId}_s2`, `${newId}_s3`] };
    } else if (type === 'SHORT_ANSWER') {
      defaultOptions = [];
      defaultCorrect = { text: 'Respuesta' };
    }

    const newQuestion: QuestionDraft = {
      id: newId,
      position: editorQuestions.length + 1,
      questionType: type,
      prompt: 'Enunciado de la pregunta...',
      options: defaultOptions,
      correctAnswer: defaultCorrect,
      pointsBase: 800,
      timeLimitSec: editorTime,
    };

    setEditorQuestions([...editorQuestions, newQuestion]);
  };

  // Save new Quiz
  const handleSaveQuiz = async (publish: boolean) => {
    if (!editorTitle.trim()) {
      addToast('Ingresa un título para el quiz', 'error');
      return;
    }
    if (editorQuestions.length < 1) {
      addToast('Agrega al menos una pregunta al quiz', 'error');
      return;
    }

    setSavingQuiz(true);
    try {
      const payload = {
        title: editorTitle.trim(),
        description: editorDesc.trim(),
        categorySlug: editorCategory,
        subject: editorSubject.trim(),
        difficulty: editorDifficulty,
        timePerQuestionSec: editorTime,
        status: publish ? 'PUBLISHED' : 'DRAFT',
        questions: editorQuestions,
      };

      const res = await apiFetch<{ success: boolean; data: { quizId: string } }>(
        '/api/quiz-arena/quizzes',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );

      if (res && res.success) {
        addToast(publish ? '¡Quiz publicado con éxito!' : 'Borrador guardado', 'success');
        fetchQuizzes();
        setActiveTab('COMMUNITY');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al guardar el quiz';
      addToast(msg, 'error');
    } finally {
      setSavingQuiz(false);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-6 px-3 py-4 sm:px-6">
      {/* Top Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('OFFICIAL')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
              activeTab === 'OFFICIAL'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            Quizzes Oficiales
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('COMMUNITY')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
              activeTab === 'COMMUNITY'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            Comunidad de Estudiantes
          </button>
          <button
            type="button"
            onClick={() => {
              if (editorQuestions.length === 0) handleAddQuestion();
              setActiveTab('EDITOR');
            }}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center gap-1.5 ${
              activeTab === 'EDITOR'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50'
            }`}
          >
            <Plus className="w-4 h-4" />
            Crear Quiz
          </button>
        </div>

        {activeTab !== 'EDITOR' && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-mono">
              {filteredQuizzes.length} disponibles
            </span>
          </div>
        )}
      </div>

      {/* Editor View */}
      {activeTab === 'EDITOR' ? (
        <div className="flex flex-col gap-6">
          <div className="rounded-3xl p-6 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Edit3 className="w-5 h-5 text-indigo-600" />
              Creador de Quizzes Interactivos
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Título del Quiz *
                </label>
                <input
                  type="text"
                  value={editorTitle}
                  onChange={(e) => setEditorTitle(e.target.value)}
                  placeholder="Ej: Desafío de Geografía Europea"
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Categoría
                </label>
                <select
                  value={editorCategory}
                  onChange={(e) => setEditorCategory(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {CATEGORIES.filter((c) => c.slug !== 'all').map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5 md:col-span-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Descripción
                </label>
                <textarea
                  value={editorDesc}
                  onChange={(e) => setEditorDesc(e.target.value)}
                  placeholder="Describe qué aprenderán los jugadores con este quiz..."
                  rows={2}
                  className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Dificultad
                </label>
                <select
                  value={editorDifficulty}
                  onChange={(e) => setEditorDifficulty(e.target.value as QuizDifficulty)}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                >
                  <option value="EASY">Fácil</option>
                  <option value="MEDIUM">Medio</option>
                  <option value="HARD">Difícil</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Tiempo por Pregunta (segundos)
                </label>
                <input
                  type="number"
                  min={10}
                  max={60}
                  value={editorTime}
                  onChange={(e) => setEditorTime(Number(e.target.value))}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Question List in Editor */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                Preguntas ({editorQuestions.length})
              </h3>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAddQuestion('MULTIPLE_CHOICE')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold"
                >
                  + Opción Múltiple
                </button>
                <button
                  type="button"
                  onClick={() => handleAddQuestion('TRUE_FALSE')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold"
                >
                  + V/F
                </button>
                <button
                  type="button"
                  onClick={() => handleAddQuestion('SEQUENCE')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold"
                >
                  + Secuencia
                </button>
                <button
                  type="button"
                  onClick={() => handleAddQuestion('SHORT_ANSWER')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold"
                >
                  + Respuesta Corta
                </button>
              </div>
            </div>

            {editorQuestions.map((q, idx) => (
              <div
                key={q.id}
                className="rounded-2xl p-5 bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    Pregunta #{idx + 1} · {q.questionType}
                  </span>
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

                <input
                  type="text"
                  value={q.prompt}
                  onChange={(e) => {
                    const updated = [...editorQuestions];
                    updated[idx].prompt = e.target.value;
                    setEditorQuestions(updated);
                  }}
                  placeholder="Escribe el enunciado de la pregunta..."
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-medium"
                />

                {/* Options edit */}
                {['MULTIPLE_CHOICE', 'TRUE_FALSE', 'IMAGE_QUIZ'].includes(q.questionType) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                    {q.options.map((opt, optIdx) => (
                      <div
                        key={opt.id}
                        className={`flex items-center gap-2 p-2 rounded-xl border ${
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
              </div>
            ))}

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 mt-4">
              <button
                type="button"
                onClick={() => handleSaveQuiz(false)}
                disabled={savingQuiz}
                className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs"
              >
                Guardar Borrador
              </button>
              <button
                type="button"
                onClick={() => handleSaveQuiz(true)}
                disabled={savingQuiz}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md"
              >
                {savingQuiz ? 'Publicando...' : 'Publicar Quiz en la Comunidad'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Quizzes Library Explorer */
        <div className="flex flex-col gap-6">
          {/* Search & Filter Toolbar */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[240px]">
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
              className="px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {CATEGORIES.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={selectedDifficulty}
              onChange={(e) => setSelectedDifficulty(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <option value="all">Todas las dificultades</option>
              <option value="EASY">Fácil</option>
              <option value="MEDIUM">Medio</option>
              <option value="HARD">Difícil</option>
            </select>
          </div>

          {/* Quizzes Grid */}
          {loading ? (
            <div className="min-h-[300px] flex items-center justify-center">
              <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : filteredQuizzes.length === 0 ? (
            <div className="min-h-[250px] rounded-3xl bg-white/40 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center p-6 gap-2">
              <BookOpen className="w-10 h-10 text-slate-400 mb-1" />
              <p className="font-bold text-slate-700 dark:text-slate-200">No se encontraron quizzes</p>
              <p className="text-xs text-slate-400 max-w-xs">
                Prueba con otros filtros o crea el primer quiz de esta categoría.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredQuizzes.map((quiz) => (
                <div
                  key={quiz.id}
                  className="rounded-3xl p-5 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600 shadow-sm transition-all flex flex-col justify-between gap-4 group"
                >
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between">
                      <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold text-[11px] uppercase tracking-wider">
                        {quiz.categoryName || quiz.subject}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(quiz.id)}
                        className={`p-1.5 rounded-xl transition-colors ${
                          quiz.isFavorited
                            ? 'text-rose-500 fill-rose-500'
                            : 'text-slate-400 hover:text-rose-500'
                        }`}
                      >
                        <Heart
                          className={`w-4 h-4 ${quiz.isFavorited ? 'fill-rose-500' : ''}`}
                        />
                      </button>
                    </div>

                    <h3 className="font-bold text-base text-slate-900 dark:text-white line-clamp-1 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                      {quiz.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {quiz.description || 'Pon a prueba tus conocimientos con este quiz interactivo.'}
                    </p>
                  </div>

                  <div className="flex flex-col gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono">
                      <span>{quiz.questionCount} preguntas</span>
                      <span>·</span>
                      <span>{quiz.difficulty}</span>
                      <span>·</span>
                      <span className="flex items-center gap-1 text-amber-500">
                        <Star className="w-3 h-3 fill-amber-500" />
                        {quiz.ratingAverage > 0 ? quiz.ratingAverage.toFixed(1) : '5.0'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailQuiz(quiz)}
                        className="flex-1 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
                      >
                        Detalles
                      </button>
                      <button
                        type="button"
                        onClick={() => onPlayQuiz(quiz.id, 'QUIZ_CLASSIC')}
                        className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-md shadow-indigo-500/20 flex items-center justify-center gap-1.5"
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

      {/* Quiz Detail & Game Launch Modal */}
      {detailQuiz && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <span className="px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold text-xs uppercase">
                {detailQuiz.categoryName}
              </span>
              <button
                type="button"
                onClick={() => setDetailQuiz(null)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                {detailQuiz.title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {detailQuiz.description}
              </p>
            </div>

            {/* Mode selection for launching match */}
            <div className="flex flex-col gap-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                Selecciona Modo de Juego:
              </label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { mode: 'QUIZ_CLASSIC', label: 'Clásico Arcade', desc: 'Rondas con puntos y velocidad' },
                  { mode: 'QUIZ_RACE', label: 'Carrera 2D', desc: 'Pista animada hacia la meta' },
                  { mode: 'TEAM_BATTLE', label: 'Batalla de Equipos', desc: 'Azul vs Naranja en directo' },
                  { mode: 'SURVIVAL_QUIZ', label: 'Supervivencia', desc: '3 vidas, el último en pie gana' },
                ].map((m) => (
                  <button
                    key={m.mode}
                    type="button"
                    onClick={() => setSelectedMode(m.mode as QuizArenaMode)}
                    className={`p-3 rounded-2xl border text-left transition-all ${
                      selectedMode === m.mode
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-500 text-indigo-950 dark:text-white ring-2 ring-indigo-500/30'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="font-bold">{m.label}</div>
                    <div className="text-[10px] text-slate-500">{m.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDetailQuiz(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  const qId = detailQuiz.id;
                  setDetailQuiz(null);
                  onPlayQuiz(qId, selectedMode);
                }}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-lg shadow-indigo-500/25 flex items-center gap-2"
              >
                <Play className="w-4 h-4 fill-white" />
                Crear Sala con este Quiz
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
