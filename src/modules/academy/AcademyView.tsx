import React, { useCallback, useEffect, useState } from 'react';
import {
  Atom,
  BookOpen,
  Calculator,
  Clock,
  Cpu,
  Globe2,
  GraduationCap,
  Heart,
  Landmark,
  Languages,
  Layers,
  RotateCw,
  Search,
  Sparkles,
  Target,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { TopicWorkspace } from './TopicWorkspace.tsx';

interface SubjectCatalogItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  iconName: string;
  accentColor: string;
  topicsCount: number;
  lessonsCount: number;
  completedLessonsCount: number;
  progressPercent: number;
  categories: Array<{
    id: string;
    slug: string;
    title: string;
    description: string;
  }>;
}

interface TopicSummaryItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  subjectId: string | null;
  subjectSlug: string;
  subjectTitle: string;
  categoryId: string | null;
  categorySlug: string;
  categoryTitle: string;
  difficulty: 'BASIC' | 'INTERMEDIATE' | 'ADVANCED';
  diagramType: string;
  estimatedMinutes: number;
  popularityCount: number;
  totalLessons: number;
  completedLessons: number;
  flashcardsCount: number;
  masteredFlashcards: number;
  questionsCount: number;
  bestTestPercent: number | null;
  isFavorite: boolean;
  pendingWrongAnswers: number;
  progressPercent: number;
}

interface AcademyCatalogPayload {
  migration0015Applied: boolean;
  subjects: SubjectCatalogItem[];
  categories: Array<{ id: string; subjectId: string; slug: string; title: string }>;
  topics: TopicSummaryItem[];
  summary: {
    totalSubjects: number;
    totalTopics: number;
    totalLessons: number;
    completedLessons: number;
    overallPercent: number;
    favoritesCount: number;
    pendingWrongAnswersCount: number;
    totalFlashcards: number;
    masteredFlashcards: number;
  };
}

const DIFFICULTY_LABEL: Record<string, string> = {
  BASIC: 'Básico',
  INTERMEDIATE: 'Intermedio',
  ADVANCED: 'Avanzado',
};

function renderSubjectIcon(iconName: string) {
  switch (iconName) {
    case 'Calculator':
      return <Calculator className="w-5 h-5" />;
    case 'Globe2':
      return <Globe2 className="w-5 h-5" />;
    case 'Landmark':
      return <Landmark className="w-5 h-5" />;
    case 'Atom':
      return <Atom className="w-5 h-5" />;
    case 'Languages':
      return <Languages className="w-5 h-5" />;
    case 'Cpu':
      return <Cpu className="w-5 h-5" />;
    default:
      return <BookOpen className="w-5 h-5" />;
  }
}

export function AcademyView() {
  const { showToast } = useToast();
  const [catalog, setCatalog] = useState<AcademyCatalogPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [subjectSlug, setSubjectSlug] = useState('');
  const [categorySlug, setCategorySlug] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState('ALL');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sortMode, setSortMode] = useState<'order' | 'popular'>('order');

  const [selectedTopicSlug, setSelectedTopicSlug] = useState<string | null>(null);
  const [selectedTopicMode, setSelectedTopicMode] = useState<
    'study' | 'flashcards' | 'practice' | 'test' | 'mistakes'
  >('study');

  const loadCatalog = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (subjectSlug) params.set('subjectSlug', subjectSlug);
      if (categorySlug) params.set('categorySlug', categorySlug);
      if (difficultyFilter !== 'ALL') params.set('difficulty', difficultyFilter);
      if (favoritesOnly) params.set('favoritesOnly', 'true');
      params.set('sort', sortMode);

      const data = await apiFetch<AcademyCatalogPayload>(`/api/academy/catalog?${params.toString()}`);
      setCatalog(data);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo cargar MyStudent Academy.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [categorySlug, difficultyFilter, favoritesOnly, searchQuery, showToast, sortMode, subjectSlug]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const handleToggleFavoriteCard = async (e: React.MouseEvent, topicId: string, currentFav: boolean) => {
    e.stopPropagation();
    try {
      const res = await apiFetch<{ isFavorite: boolean }>(`/api/academy/favorites/${topicId}`, {
        method: 'POST',
        body: JSON.stringify({ favorite: !currentFav }),
      });
      setCatalog((prev) =>
        prev
          ? {
              ...prev,
              topics: prev.topics.map((t) =>
                t.id === topicId ? { ...t, isFavorite: res.isFavorite } : t
              ),
              summary: {
                ...prev.summary,
                favoritesCount: Math.max(
                  0,
                  prev.summary.favoritesCount + (res.isFavorite ? 1 : -1)
                ),
              },
            }
          : prev
      );
    } catch {
      showToast('No se pudo actualizar favoritos.', 'error');
    }
  };

  if (selectedTopicSlug) {
    return (
      <TopicWorkspace
        topicSlug={selectedTopicSlug}
        initialMode={selectedTopicMode}
        onBack={() => {
          setSelectedTopicSlug(null);
          void loadCatalog();
        }}
      />
    );
  }

  if (loading && !catalog) {
    return <LoadingState rows={4} label="Cargando MyStudent Academy" />;
  }

  if (!catalog) {
    return (
      <EmptyState
        icon={<GraduationCap className="w-6 h-6" />}
        title="No se pudo cargar Academy"
        description="Intenta recargar la vista para explorar las asignaturas y temas."
        actionLabel="Reintentar"
        onAction={() => void loadCatalog()}
      />
    );
  }

  const activeSubject = catalog.subjects.find((s) => s.slug === subjectSlug) || null;
  const visibleCategories = activeSubject ? activeSubject.categories : [];
  const topicsWithMistakes = catalog.topics.filter((t) => t.pendingWrongAnswers > 0);

  return (
    <div className="space-y-6">
      {/* Hero / Student Learning Hub Header */}
      <section className="rounded-3xl glass-panel p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <GraduationCap className="w-4 h-4" />
              <span>MyStudent Academy · Centro de estudio interactivo</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              Aprende, practica y domina cada asignatura
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
              Explicaciones claras paso a paso, esquemas visuales interactivos, flashcards para memorizar, tests corregidos al instante y repaso inteligente de tus errores.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
            <div className="rounded-2xl glass-control px-4 py-3 text-xs">
              <p className="text-slate-500 dark:text-slate-400">Progreso global</p>
              <p className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {catalog.summary.overallPercent}%
              </p>
            </div>
            <div className="rounded-2xl glass-control px-4 py-3 text-xs">
              <p className="text-slate-500 dark:text-slate-400">Lecciones</p>
              <p className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {catalog.summary.completedLessons}/{catalog.summary.totalLessons}
              </p>
            </div>
            <div className="rounded-2xl glass-control px-4 py-3 text-xs">
              <p className="text-slate-500 dark:text-slate-400">Flashcards</p>
              <p className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {catalog.summary.masteredFlashcards}/{catalog.summary.totalFlashcards}
              </p>
            </div>
            <div className="rounded-2xl glass-control px-4 py-3 text-xs">
              <p className="text-slate-500 dark:text-slate-400">Por repasar</p>
              <p className="mt-1 font-display text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                {catalog.summary.pendingWrongAnswersCount}
              </p>
            </div>
          </div>
        </div>

        {/* Search + Filter Controls */}
        <div className="flex flex-col md:flex-row md:items-center gap-3 pt-2 border-t border-slate-200/70 dark:border-white/10">
          <label className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar tema, ecuación, capital, tabla periódica, inglés, HTML..."
              className="w-full rounded-2xl glass-control pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 min-h-[44px]"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value)}
              aria-label="Filtrar por dificultad"
              className="rounded-2xl glass-control px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[44px]"
            >
              <option value="ALL">Todas las dificultades</option>
              <option value="BASIC">Nivel Básico</option>
              <option value="INTERMEDIATE">Nivel Intermedio</option>
              <option value="ADVANCED">Nivel Avanzado</option>
            </select>

            <button
              type="button"
              onClick={() => setFavoritesOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[44px] ${
                favoritesOnly
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'glass-control text-slate-700 dark:text-slate-200'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-current' : ''}`} />
              <span>Favoritos ({catalog.summary.favoritesCount})</span>
            </button>

            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as 'order' | 'popular')}
              aria-label="Ordenar temas"
              className="rounded-2xl glass-control px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[44px]"
            >
              <option value="order">Orden curricular</option>
              <option value="popular">Más populares</option>
            </select>
          </div>
        </div>
      </section>

      {/* Wrong Answers Quick Resume Strip */}
      {topicsWithMistakes.length > 0 && (
        <section className="rounded-2xl border border-amber-300/70 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs">
            <RotateCw className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="text-amber-900 dark:text-amber-100 font-medium">
              Tienes{' '}
              <strong className="tabular-nums">{catalog.summary.pendingWrongAnswersCount}</strong>{' '}
              preguntas falladas anteriormente esperando repaso en {topicsWithMistakes.length} tema(s).
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedTopicMode('mistakes');
              setSelectedTopicSlug(topicsWithMistakes[0].slug);
            }}
            className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap"
          >
            Repasar errores ahora
          </button>
        </section>
      )}

      {/* Subjects Explorer */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Asignaturas ({catalog.subjects.length})
          </h2>
          {subjectSlug && (
            <button
              type="button"
              onClick={() => {
                setSubjectSlug('');
                setCategorySlug('');
              }}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              Ver todas las asignaturas
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {catalog.subjects.map((subj) => {
            const active = subjectSlug === subj.slug;
            return (
              <button
                key={subj.id}
                type="button"
                onClick={() => {
                  if (active) {
                    setSubjectSlug('');
                    setCategorySlug('');
                  } else {
                    setSubjectSlug(subj.slug);
                    setCategorySlug('');
                  }
                }}
                className={`text-left rounded-3xl p-5 transition-all space-y-3 ${
                  active
                    ? 'glass-floating ring-2 ring-blue-500/80'
                    : 'glass-panel hover:translate-y-[-1px]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className="w-10 h-10 rounded-2xl flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: subj.accentColor || '#2563EB' }}
                  >
                    {renderSubjectIcon(subj.iconName)}
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                    {subj.topicsCount} temas
                  </span>
                </div>

                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {subj.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                    {subj.description}
                  </p>
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>
                      {subj.completedLessonsCount}/{subj.lessonsCount} lecciones
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {subj.progressPercent}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${subj.progressPercent}%`,
                        backgroundColor: subj.accentColor || '#2563EB',
                      }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Category Chips when a Subject is selected */}
      {visibleCategories.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCategorySlug('')}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
              !categorySlug
                ? 'bg-slate-900 dark:bg-blue-600 text-white'
                : 'glass-control text-slate-700 dark:text-slate-200'
            }`}
          >
            Todas las categorías ({activeSubject?.title})
          </button>
          {visibleCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategorySlug(cat.slug)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                categorySlug === cat.slug
                  ? 'bg-blue-600 text-white'
                  : 'glass-control text-slate-700 dark:text-slate-200'
              }`}
            >
              {cat.title}
            </button>
          ))}
        </div>
      )}

      {/* Topics Catalog Grid */}
      <section className="space-y-3">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
          Temas de estudio ({catalog.topics.length})
        </h2>

        {catalog.topics.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="w-6 h-6" />}
            title="No hay temas con esos filtros"
            description="Prueba a limpiar la búsqueda o seleccionar otra asignatura o nivel."
            actionLabel="Restablecer filtros"
            onAction={() => {
              setSearchQuery('');
              setSubjectSlug('');
              setCategorySlug('');
              setDifficultyFilter('ALL');
              setFavoritesOnly(false);
            }}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {catalog.topics.map((topic) => (
              <article
                key={topic.id}
                onClick={() => {
                  setSelectedTopicMode('study');
                  setSelectedTopicSlug(topic.slug);
                }}
                className="cursor-pointer rounded-3xl glass-panel p-5 flex flex-col justify-between gap-4 hover:translate-y-[-1px] transition-all"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      <span className="font-semibold text-blue-600 dark:text-blue-400">
                        {topic.subjectTitle}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{topic.categoryTitle}</span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => void handleToggleFavoriteCard(e, topic.id, topic.isFavorite)}
                      aria-label={topic.isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}
                      className={`rounded-xl p-1.5 transition-colors shrink-0 ${
                        topic.isFavorite
                          ? 'text-rose-600 bg-rose-500/10'
                          : 'text-slate-400 hover:text-rose-600'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${topic.isFavorite ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white leading-snug">
                    {topic.title}
                  </h3>

                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                    {topic.description}
                  </p>
                </div>

                <div className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/10">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{DIFFICULTY_LABEL[topic.difficulty] || topic.difficulty}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {topic.estimatedMinutes} min
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Layers className="w-3 h-3" />
                      {topic.flashcardsCount} tarjetas
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Target className="w-3 h-3" />
                      {topic.questionsCount} preguntas
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                      {topic.bestTestPercent !== null
                        ? `Mejor test: ${topic.bestTestPercent}%`
                        : `${topic.progressPercent}% completado`}
                    </span>
                    <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                      Estudiar →
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
