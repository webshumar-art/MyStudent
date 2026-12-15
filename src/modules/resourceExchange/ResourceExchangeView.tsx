import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  Download,
  FileCheck,
  FileText,
  Filter,
  Heart,
  Layers,
  MessageSquare,
  Plus,
  Search,
  Share2,
  ShieldAlert,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { apiFetch, uploadFileToServer } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';

interface ExchangeCategory {
  id: string;
  name: string;
  slug: string;
  iconName: string | null;
}

interface ResourceItem {
  id: string;
  title: string;
  description: string;
  resourceType: string;
  categoryId: string;
  categoryName?: string;
  subject: string;
  educationLevel: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string | null;
  downloadsCount: number;
  favoritesCount: number;
  ratingAverage: number;
  ratingCount: number;
  isFavorited?: boolean;
  myRating?: number;
  fileUrl?: string;
  fileName?: string;
  fileSizeBytes?: number;
  tags?: string[];
  createdAt: string;
}

interface CollectionItem {
  id: string;
  name: string;
  description: string | null;
  isPrivate: boolean;
  itemCount: number;
}

interface ExplorerResponse {
  categories: ExchangeCategory[];
  resources: ResourceItem[];
  recommended: ResourceItem[];
  collections: CollectionItem[];
}

export const ResourceExchangeView: React.FC = () => {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [activeTab, setActiveTab] = useState<'EXPLORER' | 'COLLECTIONS' | 'MY_UPLOADS'>('EXPLORER');
  const [data, setData] = useState<ExplorerResponse | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('recent');

  // Detail Modal
  const [detailResource, setDetailResource] = useState<ResourceItem | null>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  // Publish Modal
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [pubTitle, setPubTitle] = useState('');
  const [pubDesc, setPubDesc] = useState('');
  const [pubCategory, setPubCategory] = useState('');
  const [pubType, setPubType] = useState('NOTES');
  const [pubSubject, setPubSubject] = useState('');
  const [pubLevel, setPubLevel] = useState('SECUNDARIA');
  const [pubTags, setPubTags] = useState('');
  const [pubFile, setPubFile] = useState<File | null>(null);
  const [pubCopyright, setPubCopyright] = useState(false);
  const [publishing, setPublishing] = useState(false);

  // Fetch explorer
  const fetchExplorer = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.append('search', search.trim());
      if (selectedCategory !== 'all') params.append('categoryId', selectedCategory);
      if (selectedType !== 'all') params.append('resourceType', selectedType);
      if (sortBy) params.append('sort', sortBy);
      if (activeTab === 'MY_UPLOADS') params.append('scope', 'mine');

      const res = await apiFetch<ExplorerResponse>(`/api/resource-exchange/explorer?${params.toString()}`);
      if (res) {
        setData(res);
        if (!pubCategory && res.categories?.length > 0) {
          setPubCategory(res.categories[0].id);
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [search, selectedCategory, selectedType, sortBy, activeTab, pubCategory]);

  useEffect(() => {
    fetchExplorer();
  }, [fetchExplorer]);

  // Load resource details and comments
  const handleOpenDetail = async (res: ResourceItem) => {
    setDetailResource(res);
    try {
      const detail = await apiFetch<any>(`/api/resource-exchange/resources/${res.id}`);
      if (detail && detail.comments) {
        setComments(detail.comments);
      }
    } catch {
      // ignore
    }
  };

  // Toggle favorite
  const handleToggleFavorite = async (resourceId: string) => {
    try {
      const res = await apiFetch<{ success: boolean; data: { favorited: boolean } }>(
        `/api/resource-exchange/resources/${resourceId}/favorite`,
        { method: 'POST' }
      );
      if (res && res.success) {
        setData((prev) => {
          if (!prev) return prev;
          const updated = prev.resources.map((item) =>
            item.id === resourceId
              ? {
                  ...item,
                  isFavorited: res.data.favorited,
                  favoritesCount: item.favoritesCount + (res.data.favorited ? 1 : -1),
                }
              : item
          );
          return { ...prev, resources: updated };
        });
        if (detailResource?.id === resourceId) {
          setDetailResource((prev) =>
            prev
              ? {
                  ...prev,
                  isFavorited: res.data.favorited,
                  favoritesCount: prev.favoritesCount + (res.data.favorited ? 1 : -1),
                }
              : null
          );
        }
      }
    } catch {
      // ignore
    }
  };

  // Download resource
  const handleDownload = async (resource: ResourceItem) => {
    try {
      await apiFetch(`/api/resource-exchange/resources/${resource.id}/download`, { method: 'POST' });
      addToast('Descarga registrada', 'info');
      if (resource.fileUrl) {
        window.open(resource.fileUrl, '_blank');
      }
      fetchExplorer();
    } catch {
      if (resource.fileUrl) window.open(resource.fileUrl, '_blank');
    }
  };

  // Rate resource (1-5)
  const handleRate = async (score: number) => {
    if (!detailResource) return;
    try {
      await apiFetch(`/api/resource-exchange/resources/${detailResource.id}/rate`, {
        method: 'POST',
        body: JSON.stringify({ score }),
      });
      addToast(`Has valorado este recurso con ${score} estrellas`, 'success');
      fetchExplorer();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al valorar';
      addToast(msg, 'error');
    }
  };

  // Submit comment
  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailResource || !commentText.trim() || submittingComment) return;

    setSubmittingComment(true);
    try {
      const res = await apiFetch<{ comment: any }>(
        `/api/resource-exchange/resources/${detailResource.id}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ commentText: commentText.trim() }),
        }
      );
      if (res && res.comment) {
        setComments((prev) => [...prev, res.comment]);
        setCommentText('');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al comentar';
      addToast(msg, 'error');
    } finally {
      setSubmittingComment(false);
    }
  };

  // Publish Resource
  const handlePublishResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pubTitle.trim() || !pubCategory || !pubCopyright) {
      addToast('Completa todos los campos obligatorios y acepta la declaración de autoría', 'error');
      return;
    }

    setPublishing(true);
    try {
      let fileUrl: string | undefined = undefined;
      let fileName: string | undefined = undefined;
      let fileSizeBytes: number | undefined = undefined;

      if (pubFile) {
        const uploadRes = await uploadFileToServer(pubFile, 'resource_exchange');
        if (uploadRes && uploadRes.url) {
          fileUrl = uploadRes.url;
          fileName = pubFile.name;
          fileSizeBytes = pubFile.size;
        }
      }

      const tagsArray = pubTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      await apiFetch('/api/resource-exchange/resources', {
        method: 'POST',
        body: JSON.stringify({
          title: pubTitle.trim(),
          description: pubDesc.trim(),
          categoryId: pubCategory,
          resourceType: pubType,
          subject: pubSubject.trim() || 'General',
          educationLevel: pubLevel,
          fileUrl,
          fileName,
          fileSizeBytes,
          tags: tagsArray,
        }),
      });

      addToast('¡Recurso compartido con la comunidad exitosamente!', 'success');
      setPublishModalOpen(false);
      setPubTitle('');
      setPubDesc('');
      setPubSubject('');
      setPubTags('');
      setPubFile(null);
      setPubCopyright(false);
      fetchExplorer();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al publicar el recurso';
      addToast(msg, 'error');
    } finally {
      setPublishing(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="min-h-[400px] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const categories = data?.categories || [];
  const resources = data?.resources || [];
  const recommended = data?.recommended || [];

  return (
    <div className="w-full max-w-6xl mx-auto flex flex-col gap-6 px-4 py-6 sm:px-6">
      {/* Top Banner */}
      <div className="rounded-3xl p-6 sm:p-8 bg-gradient-to-br from-indigo-950 via-slate-900 to-sky-950 text-white shadow-xl relative overflow-hidden flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
        <div className="flex flex-col gap-2 max-w-xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/20 text-sky-300 border border-indigo-400/30 text-xs font-mono font-bold tracking-wider uppercase w-fit">
            <BookOpen className="w-3.5 h-3.5" />
            Intercambio de Recursos Educativos
          </div>
          <h1 className="text-2xl sm:text-4xl font-black tracking-tight">
            Biblioteca Comunitaria MyStudent
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Descubre y comparte apuntes, resúmenes, esquemas, cuestionarios y guías de estudio verificadas por compañeros y docentes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setPublishModalOpen(true)}
          className="px-5 py-3 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white font-bold text-xs shadow-lg shadow-sky-500/25 transition-all flex items-center gap-2 shrink-0 self-start sm:self-center"
        >
          <Upload className="w-4 h-4" />
          Publicar Recurso
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('EXPLORER')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
            activeTab === 'EXPLORER'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Explorador de Recursos
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('MY_UPLOADS')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
            activeTab === 'MY_UPLOADS'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Mis Recursos Publicados
        </button>
      </div>

      {/* Recommended Section (Non-AI, subject-preference based) */}
      {recommended.length > 0 && activeTab === 'EXPLORER' && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
            <Sparkles className="w-4 h-4 text-amber-500 fill-amber-500" />
            Recomendados según tus asignaturas y nivel
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {recommended.slice(0, 3).map((rec) => (
              <div
                key={rec.id}
                onClick={() => handleOpenDetail(rec)}
                className="p-4 rounded-2xl bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/60 hover:border-amber-400 cursor-pointer transition-all flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold uppercase text-amber-700 dark:text-amber-400">
                    {rec.subject}
                  </span>
                  <span className="text-[10px] text-slate-400">{rec.resourceType}</span>
                </div>
                <h4 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1">
                  {rec.title}
                </h4>
                <div className="flex items-center justify-between text-xs text-slate-500 pt-1 border-t border-amber-100 dark:border-amber-900/40">
                  <span>{rec.authorName}</span>
                  <span className="text-amber-500 font-mono flex items-center gap-0.5">
                    <Star className="w-3 h-3 fill-amber-500" />
                    {rec.ratingAverage > 0 ? rec.ratingAverage.toFixed(1) : '5.0'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por título, contenido o palabras clave..."
            className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
          />
        </div>

        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          <option value="all">Todas las materias</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          <option value="all">Todos los formatos</option>
          <option value="NOTES">Apuntes</option>
          <option value="SUMMARIES">Resúmenes</option>
          <option value="OUTLINES">Esquemas</option>
          <option value="MIND_MAPS">Mapas Mentales</option>
          <option value="EXERCISES">Ejercicios Resueltos</option>
          <option value="FLASHCARDS">Fichas de Estudio</option>
          <option value="PRESENTATIONS">Presentaciones</option>
          <option value="QUIZZES">Cuestionarios</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          <option value="recent">Más recientes</option>
          <option value="rating">Mejor valorados</option>
          <option value="downloads">Más descargados</option>
        </select>
      </div>

      {/* Resources Grid */}
      {resources.length === 0 ? (
        <div className="rounded-3xl p-10 bg-white/60 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-center flex flex-col items-center gap-2">
          <BookOpen className="w-10 h-10 text-slate-400 mb-1" />
          <h3 className="font-bold text-slate-800 dark:text-slate-200 text-base">
            No se encontraron recursos educativos
          </h3>
          <p className="text-xs text-slate-400 max-w-xs">
            Prueba a cambiar tus filtros de búsqueda o sé el primero en subir un resumen.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {resources.map((item) => (
            <div
              key={item.id}
              className="rounded-3xl p-5 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 hover:border-indigo-400 shadow-sm transition-all flex flex-col justify-between gap-4 group"
            >
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-bold text-[11px] uppercase tracking-wider font-mono">
                    {item.subject}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleFavorite(item.id);
                    }}
                    className={`p-1.5 rounded-xl transition-colors ${
                      item.isFavorited ? 'text-rose-500 fill-rose-500' : 'text-slate-400 hover:text-rose-500'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${item.isFavorited ? 'fill-rose-500' : ''}`} />
                  </button>
                </div>

                <h3
                  onClick={() => handleOpenDetail(item)}
                  className="font-bold text-base text-slate-900 dark:text-white line-clamp-1 cursor-pointer group-hover:text-indigo-600 transition-colors"
                >
                  {item.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                  {item.description || 'Recurso educativo compartido con la comunidad de MyStudent.'}
                </p>

                <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono mt-1">
                  <span>{item.resourceType}</span>
                  <span>·</span>
                  <span>{item.educationLevel}</span>
                </div>
              </div>

              <div className="flex flex-col gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
                  <span className="flex items-center gap-1 text-amber-500">
                    <Star className="w-3 h-3 fill-amber-500" />
                    {item.ratingAverage > 0 ? item.ratingAverage.toFixed(1) : '5.0'}
                  </span>
                  <span className="flex items-center gap-1">
                    <Download className="w-3 h-3 text-slate-400" />
                    {item.downloadsCount}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenDetail(item)}
                    className="flex-1 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
                  >
                    Detalles
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(item)}
                    className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Descargar
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Resource Detail Modal */}
      {detailResource && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <span className="px-3 py-1 rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-bold text-xs uppercase font-mono">
                {detailResource.subject} · {detailResource.resourceType}
              </span>
              <button
                type="button"
                onClick={() => setDetailResource(null)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                {detailResource.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                {detailResource.description}
              </p>
            </div>

            {/* Author info & stats */}
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800 text-xs">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white font-bold flex items-center justify-center text-xs">
                  {detailResource.authorName.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {detailResource.authorName}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Publicado el {new Date(detailResource.createdAt).toLocaleDateString()}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 font-mono">
                <span>{detailResource.downloadsCount} descargas</span>
                <span className="text-amber-500 flex items-center gap-1 font-bold">
                  <Star className="w-3.5 h-3.5 fill-amber-500" />
                  {detailResource.ratingAverage > 0 ? detailResource.ratingAverage.toFixed(1) : '5.0'}
                </span>
              </div>
            </div>

            {/* Rate Widget */}
            <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 text-xs">
              <span className="text-slate-600 dark:text-slate-400 font-medium">
                ¿Qué te pareció este material?
              </span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => handleRate(star)}
                    className="p-1 text-slate-300 hover:text-amber-500 transition-colors"
                  >
                    <Star className="w-4 h-4 hover:fill-amber-500" />
                  </button>
                ))}
              </div>
            </div>

            {/* Comments Thread */}
            <div className="flex flex-col gap-3">
              <h4 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-indigo-600" />
                Comentarios ({comments.length})
              </h4>

              <div className="max-h-36 overflow-y-auto flex flex-col gap-2 text-xs">
                {comments.length === 0 ? (
                  <p className="text-slate-400 text-center py-2">
                    Sé el primero en dejar un comentario o agradecimiento.
                  </p>
                ) : (
                  comments.map((c) => (
                    <div
                      key={c.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-200">
                        <span>{c.authorName || 'Estudiante'}</span>
                        <span className="text-[10px] text-slate-400 font-normal font-mono">
                          {new Date(c.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 mt-1">{c.commentText}</p>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleAddComment} className="flex gap-2 mt-1">
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Escribe un comentario..."
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
                <button
                  type="submit"
                  disabled={!commentText.trim() || submittingComment}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-bold text-xs"
                >
                  Enviar
                </button>
              </form>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDetailResource(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => handleDownload(detailResource)}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                Descargar Documento
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Publish Resource Modal */}
      {publishModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handlePublishResource}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col gap-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <Upload className="w-5 h-5 text-indigo-600" />
                Publicar Recurso Educativo
              </h3>
              <button
                type="button"
                onClick={() => setPublishModalOpen(false)}
                className="p-1 rounded-xl text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Título del recurso *
              </label>
              <input
                type="text"
                value={pubTitle}
                onChange={(e) => setPubTitle(e.target.value)}
                placeholder="Ej: Esquema completo de la Revolución Francesa"
                required
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Materia / Categoría *
                </label>
                <select
                  value={pubCategory}
                  onChange={(e) => setPubCategory(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Tipo de formato
                </label>
                <select
                  value={pubType}
                  onChange={(e) => setPubType(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  <option value="NOTES">Apuntes</option>
                  <option value="SUMMARIES">Resúmenes</option>
                  <option value="OUTLINES">Esquemas</option>
                  <option value="MIND_MAPS">Mapas Mentales</option>
                  <option value="EXERCISES">Ejercicios</option>
                  <option value="FLASHCARDS">Fichas de Estudio</option>
                  <option value="PRESENTATIONS">Presentaciones</option>
                  <option value="QUIZZES">Cuestionarios</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Descripción
              </label>
              <textarea
                value={pubDesc}
                onChange={(e) => setPubDesc(e.target.value)}
                placeholder="Explica brevemente qué temas abarca y cómo utilizarlo..."
                rows={2}
                className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Adjuntar Archivo (PDF, DOCX, PNG, ZIP, máx 25MB)
              </label>
              <input
                type="file"
                onChange={(e) => setPubFile(e.target.files?.[0] || null)}
                className="text-xs text-slate-500 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
              />
            </div>

            {/* Copyright declaration */}
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700 text-xs">
              <input
                type="checkbox"
                id="copyrightCheck"
                checked={pubCopyright}
                onChange={(e) => setPubCopyright(e.target.checked)}
                className="mt-0.5"
              />
              <label htmlFor="copyrightCheck" className="text-slate-600 dark:text-slate-300 cursor-pointer">
                Certifico que soy el autor o poseo los derechos y autorizaciones para compartir este material con fines educativos sin infringir propiedad intelectual.
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 mt-2">
              <button
                type="button"
                onClick={() => setPublishModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={publishing || !pubCopyright}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs shadow-md"
              >
                {publishing ? 'Subiendo...' : 'Publicar Recurso'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
