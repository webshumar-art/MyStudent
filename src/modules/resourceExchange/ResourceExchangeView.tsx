import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Check,
  Download,
  ExternalLink,
  FileText,
  Filter,
  Flag,
  FolderPlus,
  Heart,
  Layers,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, uploadFileToServer } from '../../lib/api.ts';
import { sanitizeSafeHttpOrAppUrl } from '../../lib/urlSafety.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { GlobalModal, ModalFormField } from '../../components/ui/GlobalModalSystem.tsx';

interface ExchangeCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  color: string;
}

interface ExchangeResourceItem {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  categoryId: string | null;
  category?: ExchangeCategory | null;
  resourceType: string;
  title: string;
  description: string;
  subjectName: string;
  educationLevel: string;
  course: string;
  tagsJson: string[];
  fileUrl: string | null;
  fileName: string | null;
  fileMime: string | null;
  fileSizeBytes: number;
  externalUrl: string | null;
  quizId: string | null;
  previewText: string;
  downloadsCount: number;
  favoritesCount: number;
  avgRating: number;
  ratingsCount: number;
  isFeatured: boolean;
  isOfficial: boolean;
  isFavorited: boolean;
  status: string;
  createdAt: string;
}

interface ExchangeCollection {
  id: string;
  name: string;
  description: string;
  color: string;
  isDefault: boolean;
  resourceIds: string[];
}

interface ResourceComment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  body: string;
  createdAt: string;
}

interface ResourceDetailPayload {
  resource: ExchangeResourceItem & { authorLevel?: number; myRating?: number };
  comments: ResourceComment[];
}

interface ExplorerPayload {
  categories: ExchangeCategory[];
  resources: ExchangeResourceItem[];
  recommended: ExchangeResourceItem[];
  quizLibrary: Array<{
    id: string;
    title: string;
    description: string;
    subject: string;
    playCount: number;
    creatorName: string;
  }>;
  collections: ExchangeCollection[];
}

const RESOURCE_TYPE_LABELS: Record<string, string> = {
  NOTES: 'Apuntes',
  SUMMARIES: 'Resúmenes',
  OUTLINES: 'Esquemas',
  MIND_MAPS: 'Mapas mentales',
  EXERCISES: 'Ejercicios',
  FLASHCARDS: 'Flashcards',
  PRESENTATIONS: 'Presentaciones',
  DOCUMENTS: 'Documentos',
  QUIZZES: 'Quizzes',
  TEMPLATES: 'Plantillas',
  SUPPLEMENTARY: 'Material extra',
};

const MAX_FILE_BYTES = 2 * 1024 * 1024;

export const ResourceExchangeView: React.FC = () => {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [data, setData] = useState<ExplorerPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'EXPLORER' | 'COLLECTIONS'>('EXPLORER');

  // Filters
  const [scope, setScope] = useState<'all' | 'featured' | 'mine' | 'favorites'>('all');
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [resourceType, setResourceType] = useState('');
  const [sort, setSort] = useState<'recent' | 'popular' | 'rating' | 'favorites'>('recent');
  const [activeCollectionId, setActiveCollectionId] = useState<string>('');

  // Detail modal
  const [detail, setDetail] = useState<ResourceDetailPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [commentBody, setCommentBody] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  // Publish / Edit modal
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pubTitle, setPubTitle] = useState('');
  const [pubDescription, setPubDescription] = useState('');
  const [pubCategoryId, setPubCategoryId] = useState('');
  const [pubType, setPubType] = useState('NOTES');
  const [pubSubject, setPubSubject] = useState('');
  const [pubLevel, setPubLevel] = useState('ALL');
  const [pubCourse, setPubCourse] = useState('');
  const [pubTagsRaw, setPubTagsRaw] = useState('');
  const [pubExternalUrl, setPubExternalUrl] = useState('');
  const [pubQuizId, setPubQuizId] = useState('');
  const [pubPreviewText, setPubPreviewText] = useState('');
  const [pubFile, setPubFile] = useState<File | null>(null);
  const [pubCopyright, setPubCopyright] = useState(false);
  const [publishing, setPublishing] = useState(false);

  // Collection creation
  const [showNewCollectionModal, setShowNewCollectionModal] = useState(false);
  const [colName, setColName] = useState('');
  const [colDesc, setColDesc] = useState('');
  const [colColor, setColColor] = useState('#2563EB');

  // Report modal
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('Material inadecuado o con errores graves');
  const [reportDetails, setReportDetails] = useState('');

  const fetchExplorer = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        scope,
        sort,
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(categoryId ? { categoryId } : {}),
        ...(resourceType ? { resourceType } : {}),
      });
      const res = await apiFetch<ExplorerPayload>(`/api/resource-exchange/explorer?${qs.toString()}`);
      setData(res);
    } catch {
      showToast('No se pudo cargar la Biblioteca Compartida', 'error');
    } finally {
      setLoading(false);
    }
  }, [scope, sort, search, categoryId, resourceType, showToast]);

  useEffect(() => {
    void fetchExplorer();
  }, [fetchExplorer]);

  const displayedResources = useMemo(() => {
    if (!data) return [];
    if (!activeCollectionId) return data.resources;
    const col = data.collections.find((c) => c.id === activeCollectionId);
    if (!col) return data.resources;
    const setIds = new Set(col.resourceIds);
    return data.resources.filter((r) => setIds.has(r.id));
  }, [data, activeCollectionId]);

  const openDetail = async (resourceId: string) => {
    setLoadingDetail(true);
    try {
      const res = await apiFetch<ResourceDetailPayload>(`/api/resource-exchange/resources/${resourceId}`);
      setDetail(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo abrir el recurso', 'error');
    } finally {
      setLoadingDetail(false);
    }
  };

  const resetPublishForm = () => {
    setEditingId(null);
    setPubTitle('');
    setPubDescription('');
    setPubCategoryId(data?.categories?.[0]?.id || '');
    setPubType('NOTES');
    setPubSubject('');
    setPubLevel('ALL');
    setPubCourse('');
    setPubTagsRaw('');
    setPubExternalUrl('');
    setPubQuizId('');
    setPubPreviewText('');
    setPubFile(null);
    setPubCopyright(false);
  };

  const openEditResource = (res: ExchangeResourceItem) => {
    setEditingId(res.id);
    setPubTitle(res.title);
    setPubDescription(res.description || '');
    setPubCategoryId(res.categoryId || '');
    setPubType(res.resourceType || 'NOTES');
    setPubSubject(res.subjectName || '');
    setPubLevel(res.educationLevel || 'ALL');
    setPubCourse(res.course || '');
    setPubTagsRaw((res.tagsJson || []).join(', '));
    setPubExternalUrl(res.externalUrl || '');
    setPubQuizId(res.quizId || '');
    setPubPreviewText(res.previewText || '');
    setPubFile(null);
    setPubCopyright(true);
    setDetail(null);
    setShowPublishModal(true);
  };

  const handlePublishSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pubTitle.trim()) return showToast('El título es obligatorio', 'error');
    if (!editingId && !pubCopyright) {
      return showToast('Confirma que el recurso es propio o libre para compartir', 'error');
    }
    if (pubFile && pubFile.size > MAX_FILE_BYTES) {
      return showToast('El archivo supera el límite permitido de 2 MB', 'error');
    }

    setPublishing(true);
    try {
      let uploadedFile: { url: string; fileName: string } | null = null;
      if (pubFile) {
        uploadedFile = await uploadFileToServer(pubFile, 'resource_exchange');
      }

      const tags = pubTagsRaw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      if (editingId) {
        await apiFetch(`/api/resource-exchange/resources/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({
            title: pubTitle.trim(),
            description: pubDescription.trim(),
            categoryId: pubCategoryId || null,
            resourceType: pubType,
            subjectName: pubSubject.trim() || 'General',
            educationLevel: pubLevel,
            course: pubCourse.trim(),
            tags,
            externalUrl: pubExternalUrl.trim() || null,
            previewText: pubPreviewText.trim(),
          }),
        });
        showToast('Recurso actualizado correctamente', 'success');
      } else {
        await apiFetch('/api/resource-exchange/resources', {
          method: 'POST',
          body: JSON.stringify({
            title: pubTitle.trim(),
            description: pubDescription.trim(),
            categoryId: pubCategoryId || null,
            resourceType: pubType,
            subjectName: pubSubject.trim() || 'General',
            educationLevel: pubLevel,
            course: pubCourse.trim(),
            tags,
            fileUrl: uploadedFile?.url || null,
            fileName: uploadedFile?.fileName || null,
            fileMime: pubFile?.type || null,
            fileSizeBytes: pubFile?.size || 0,
            externalUrl: pubExternalUrl.trim() || null,
            quizId: pubQuizId || null,
            previewText: pubPreviewText.trim(),
            copyrightConfirmed: true,
          }),
        });
        showToast('¡Recurso publicado en la comunidad (+45 XP)!', 'success');
      }
      setShowPublishModal(false);
      resetPublishForm();
      await fetchExplorer();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al guardar el recurso', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteResource = async (resourceId: string) => {
    try {
      await apiFetch(`/api/resource-exchange/resources/${resourceId}`, { method: 'DELETE' });
      showToast('Recurso eliminado', 'info');
      setDetail(null);
      await fetchExplorer();
    } catch {
      showToast('No se pudo eliminar el recurso', 'error');
    }
  };

  const handleDownload = async (res: ExchangeResourceItem) => {
    try {
      await apiFetch(`/api/resource-exchange/resources/${res.id}/download`, { method: 'POST' });
    } catch {
      // non-fatal
    }
    const target = sanitizeSafeHttpOrAppUrl(res.fileUrl) || sanitizeSafeHttpOrAppUrl(res.externalUrl);
    if (target) {
      window.open(target, '_blank', 'noopener,noreferrer');
    }
    await fetchExplorer();
    if (detail?.resource.id === res.id) {
      await openDetail(res.id);
    }
  };

  const handleToggleFavorite = async (resourceId: string) => {
    try {
      const res = await apiFetch<{ favorited: boolean }>(`/api/resource-exchange/resources/${resourceId}/favorite`, {
        method: 'POST',
      });
      showToast(res.favorited ? 'Guardado en favoritos' : 'Eliminado de favoritos', 'info');
      await fetchExplorer();
      if (detail?.resource.id === resourceId) {
        await openDetail(resourceId);
      }
    } catch {
      showToast('Error al actualizar favoritos', 'error');
    }
  };

  const handleRate = async (resourceId: string, rating: number) => {
    try {
      await apiFetch(`/api/resource-exchange/resources/${resourceId}/rate`, {
        method: 'POST',
        body: JSON.stringify({ rating }),
      });
      showToast('¡Valoración guardada!', 'success');
      await fetchExplorer();
      if (detail?.resource.id === resourceId) {
        await openDetail(resourceId);
      }
    } catch {
      showToast('Error al enviar valoración', 'error');
    }
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !commentBody.trim()) return;
    setSubmittingComment(true);
    try {
      await apiFetch(`/api/resource-exchange/resources/${detail.resource.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: commentBody.trim() }),
      });
      setCommentBody('');
      showToast('Comentario publicado', 'success');
      await openDetail(detail.resource.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo comentar', 'error');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleToggleCollection = async (collectionId: string, resourceId: string) => {
    try {
      const res = await apiFetch<{ saved: boolean }>(`/api/resource-exchange/collections/${collectionId}/toggle`, {
        method: 'POST',
        body: JSON.stringify({ resourceId }),
      });
      showToast(res.saved ? 'Añadido a la colección' : 'Quitado de la colección', 'info');
      await fetchExplorer();
    } catch {
      showToast('Error al actualizar colección', 'error');
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colName.trim()) return;
    try {
      await apiFetch('/api/resource-exchange/collections', {
        method: 'POST',
        body: JSON.stringify({ name: colName.trim(), description: colDesc.trim(), color: colColor }),
      });
      showToast('Colección creada', 'success');
      setShowNewCollectionModal(false);
      setColName('');
      setColDesc('');
      await fetchExplorer();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la colección', 'error');
    }
  };

  const handleDeleteCollection = async (collectionId: string) => {
    try {
      await apiFetch(`/api/resource-exchange/collections/${collectionId}`, { method: 'DELETE' });
      if (activeCollectionId === collectionId) setActiveCollectionId('');
      showToast('Colección eliminada', 'info');
      await fetchExplorer();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar', 'error');
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTargetId) return;
    try {
      await apiFetch('/api/resource-exchange/reports', {
        method: 'POST',
        body: JSON.stringify({
          resourceId: reportTargetId,
          reason: reportReason,
          details: reportDetails.trim(),
        }),
      });
      showToast('Reporte enviado al equipo de moderación', 'success');
      setReportTargetId(null);
      setReportDetails('');
    } catch {
      showToast('No se pudo enviar el reporte', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-6xl mx-auto pb-10">
      {/* Header Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-sky-600 via-blue-600 to-indigo-700 p-6 sm:p-8 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-[11px] font-bold uppercase tracking-wider mb-2">
            <BookOpen className="w-3.5 h-3.5" /> Resource Exchange
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Biblioteca Compartida de Estudio</h1>
          <p className="text-sm text-white/85 mt-1 max-w-2xl">
            Descubre apuntes verificados, resúmenes, ejercicios y quizzes compartidos por estudiantes, organiza tus colecciones y aporta tu propio material.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              resetPublishForm();
              setShowPublishModal(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-white text-indigo-700 hover:bg-slate-100 text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" /> Compartir Recurso
          </button>
        </div>
      </div>

      {/* Main Mode Switch & Scopes */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {[
            { id: 'all', label: 'Explorar todo' },
            { id: 'featured', label: 'Destacados y Oficiales' },
            { id: 'favorites', label: 'Mis Favoritos' },
            { id: 'mine', label: 'Mis Aportes' },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setViewMode('EXPLORER');
                setActiveCollectionId('');
                setScope(s.id as typeof scope);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                viewMode === 'EXPLORER' && !activeCollectionId && scope === s.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {s.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setViewMode('COLLECTIONS')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              viewMode === 'COLLECTIONS' || Boolean(activeCollectionId)
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Layers className="w-3.5 h-3.5" /> Colecciones ({data?.collections?.length || 0})
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowNewCollectionModal(true)}
          className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5"
        >
          <FolderPlus className="w-3.5 h-3.5" /> Nueva Colección
        </button>
      </div>

      {/* COLLECTIONS MANAGER VIEW */}
      {viewMode === 'COLLECTIONS' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {data?.collections?.map((col) => (
            <div key={col.id} className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: col.color || '#2563EB' }} />
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">{col.name}</h3>
                </div>
                {!col.isDefault && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCollection(col.id)}
                    className="p-1 rounded-lg hover:bg-rose-50 text-rose-500"
                    title="Eliminar colección"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500 flex-1">{col.description || 'Colección personalizada de estudio.'}</p>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-500">{col.resourceIds.length} recursos guardados</span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCollectionId(col.id);
                    setViewMode('EXPLORER');
                  }}
                  className="px-3 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 text-xs font-semibold"
                >
                  Abrir
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* EXPLORER VIEW */}
      {viewMode === 'EXPLORER' && (
        <>
          {activeCollectionId && (
            <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 px-4 py-2.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-indigo-900 dark:text-indigo-200">
                Filtrando por colección: {data?.collections.find((c) => c.id === activeCollectionId)?.name}
              </span>
              <button
                type="button"
                onClick={() => setActiveCollectionId('')}
                className="text-indigo-600 font-bold hover:underline"
              >
                Ver todos los recursos
              </button>
            </div>
          )}

          {/* Search & Filters */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar apuntes, asignatura, tag..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>

            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="">Todas las categorías</option>
              {data?.categories?.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              value={resourceType}
              onChange={(e) => setResourceType(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="">Todos los formatos</option>
              {Object.entries(RESOURCE_TYPE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-slate-400 shrink-0" />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as typeof sort)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              >
                <option value="recent">Más recientes</option>
                <option value="popular">Más descargados</option>
                <option value="rating">Mejor valorados</option>
                <option value="favorites">Más guardados</option>
              </select>
            </div>
          </div>

          {/* Recommended row when exploring */}
          {scope === 'all' && !activeCollectionId && !search && (data?.recommended?.length || 0) > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" />
                Recomendados para tu nivel y asignaturas
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {data!.recommended.slice(0, 3).map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => openDetail(res.id)}
                    className="text-left rounded-2xl bg-gradient-to-br from-indigo-50 to-sky-50 dark:from-indigo-950/30 dark:to-sky-950/30 border border-indigo-200/70 dark:border-indigo-800/60 p-4 hover:shadow-md transition-all"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[10px] font-bold uppercase text-indigo-600">{res.subjectName}</span>
                      <span className="text-[11px] font-semibold text-amber-600 flex items-center gap-0.5">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" /> {res.avgRating.toFixed(1)}
                      </span>
                    </div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1">{res.title}</h3>
                    <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">{res.authorName}</p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Resources Grid */}
          {loading && !data ? (
            <div className="py-12 flex justify-center">
              <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : displayedResources.length === 0 ? (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center">
              <BookOpen className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-500">No hay recursos con los filtros actuales.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {displayedResources.map((res) => (
                <div key={res.id} className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col gap-3 hover:border-indigo-300 dark:hover:border-indigo-700 transition-all">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
                        {RESOURCE_TYPE_LABELS[res.resourceType] || res.resourceType}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold">
                        {res.subjectName}
                      </span>
                      {res.isOfficial && (
                        <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 text-[10px] font-bold">
                          OFICIAL
                        </span>
                      )}
                      {res.isFeatured && (
                        <span className="px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                          DESTACADO
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleFavorite(res.id)}
                      className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      title="Guardar en favoritos"
                    >
                      <Heart className={`w-4 h-4 ${res.isFavorited ? 'fill-rose-500 text-rose-500' : 'text-slate-400'}`} />
                    </button>
                  </div>

                  <button type="button" onClick={() => openDetail(res.id)} className="text-left">
                    <h3 className="font-bold text-base text-slate-900 dark:text-white line-clamp-2 hover:text-indigo-600">
                      {res.title}
                    </h3>
                    <p className="text-xs text-slate-500 line-clamp-2 mt-1">{res.description || res.previewText}</p>
                  </button>

                  {res.tagsJson?.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {res.tagsJson.slice(0, 4).map((t) => (
                        <span key={t} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-500">
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                    <span>Por {res.authorName}</span>
                    <div className="flex items-center gap-3">
                      <span className="flex items-center gap-1">
                        <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                        {res.avgRating.toFixed(1)}
                      </span>
                      <span className="flex items-center gap-1">
                        <Download className="w-3.5 h-3.5" />
                        {res.downloadsCount}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* DETAIL MODAL */}
      <GlobalModal
        open={Boolean(detail || loadingDetail)}
        onClose={() => setDetail(null)}
        maxWidthClass="max-w-2xl"
        icon={<BookOpen className="w-5 h-5" />}
        eyebrow={
          detail
            ? `${RESOURCE_TYPE_LABELS[detail.resource.resourceType] || detail.resource.resourceType} · ${detail.resource.subjectName || 'General'}`
            : 'Intercambio de Recursos'
        }
        title={detail ? detail.resource.title : 'Cargando recurso...'}
        subtitle={
          detail
            ? `Compartido por ${detail.resource.authorName} · ${detail.resource.downloadsCount} descargas`
            : undefined
        }
        status={loadingDetail && !detail ? 'loading' : 'idle'}
        statusTitle="Cargando recurso..."
        statusMessage="Recuperando archivo, valoraciones y comentarios."
      >
        {detail && (
          <div className="flex flex-col gap-4">
            {detail.resource.description && (
              <p className="text-sm text-[var(--ms-text)] whitespace-pre-line">{detail.resource.description}</p>
            )}

            {detail.resource.previewText && (
              <div className="rounded-2xl ms-surface-inset p-4 text-xs text-[var(--ms-text)] whitespace-pre-line max-h-56 overflow-y-auto">
                {detail.resource.previewText}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {(detail.resource.fileUrl || detail.resource.externalUrl) && (
                <button
                  type="button"
                  onClick={() => handleDownload(detail.resource)}
                  className="px-4 py-2 rounded-xl liquid-btn-primary text-white text-xs font-bold flex items-center gap-1.5"
                >
                  {detail.resource.fileUrl ? <Download className="w-4 h-4" /> : <ExternalLink className="w-4 h-4" />}
                  {detail.resource.fileUrl ? `Descargar (${detail.resource.fileName || 'archivo'})` : 'Abrir enlace externo'}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleToggleFavorite(detail.resource.id)}
                className="px-3.5 py-2 rounded-xl ms-surface text-xs font-semibold text-[var(--ms-text)] flex items-center gap-1.5"
              >
                <Heart className={`w-4 h-4 ${detail.resource.isFavorited ? 'fill-rose-500 text-rose-500' : ''}`} />
                {detail.resource.isFavorited ? 'En favoritos' : 'Favorito'}
              </button>

              {detail.resource.authorId === profile?.id ? (
                <>
                  <button
                    type="button"
                    onClick={() => openEditResource(detail.resource)}
                    className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteResource(detail.resource.id)}
                    className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Eliminar
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setReportTargetId(detail.resource.id);
                    setDetail(null);
                  }}
                  className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-1"
                >
                  <Flag className="w-3.5 h-3.5" /> Reportar
                </button>
              )}
            </div>

            {data?.collections && data.collections.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t ms-hairline">
                <span className="text-xs font-semibold text-[var(--ms-text-muted)] flex items-center gap-1 mr-1">
                  <Bookmark className="w-3.5 h-3.5" /> Guardar en colección:
                </span>
                {data.collections.map((col) => {
                  const saved = col.resourceIds.includes(detail.resource.id);
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => handleToggleCollection(col.id, detail.resource.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-all ${
                        saved
                          ? 'bg-emerald-600 text-white'
                          : 'ms-surface-inset text-[var(--ms-text-muted)]'
                      }`}
                    >
                      {saved && <Check className="w-3 h-3" />}
                      {col.name}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t ms-hairline">
              <span className="text-xs font-semibold text-[var(--ms-text)] tabular-nums">
                Valoración ({detail.resource.avgRating.toFixed(1)} · {detail.resource.ratingsCount} votos):
              </span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => handleRate(detail.resource.id, star)}
                    className="p-1"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        star <= (detail.resource.myRating || 0)
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-[var(--ms-text-muted)]/40 hover:text-amber-400'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-3 pt-2 border-t ms-hairline">
              <h4 className="font-bold text-xs text-[var(--ms-text)] flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
                Comentarios ({detail.comments.length})
              </h4>
              <form onSubmit={handleCommentSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Escribe una duda o agradecimiento..."
                  className="flex-1 px-3 py-2 rounded-xl ms-surface-inset text-xs text-[var(--ms-text)]"
                />
                <button
                  type="submit"
                  disabled={submittingComment || !commentBody.trim()}
                  className="px-4 py-2 rounded-xl liquid-btn-primary disabled:opacity-50 text-white text-xs font-semibold"
                >
                  Enviar
                </button>
              </form>
              <div className="flex flex-col gap-2 max-h-48 overflow-y-auto">
                {detail.comments.map((c) => (
                  <div key={c.id} className="rounded-xl ms-surface-inset p-3 text-xs">
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="font-bold text-[var(--ms-text)]">{c.authorName}</span>
                      <span className="text-[10px] text-[var(--ms-text-muted)] tabular-nums">{new Date(c.createdAt).toLocaleDateString()}</span>
                    </div>
                    <p className="text-[var(--ms-text-muted)]">{c.body}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </GlobalModal>

      {/* PUBLISH / EDIT MODAL */}
      <GlobalModal
        open={showPublishModal}
        onClose={() => setShowPublishModal(false)}
        maxWidthClass="max-w-lg"
        icon={<Upload className="w-5 h-5" />}
        eyebrow="Intercambio de recursos"
        title={editingId ? 'Editar Recurso' : 'Compartir Recurso de Estudio'}
        subtitle="Comparte apuntes, resúmenes, guías o enlaces verificados con la comunidad."
        isDirty={Boolean(pubTitle.trim() || pubPreviewText.trim())}
      >
        <form onSubmit={handlePublishSubmit} className="flex flex-col gap-3">
          <ModalFormField label="Título del recurso" required>
            <input
              type="text"
              value={pubTitle}
              onChange={(e) => setPubTitle(e.target.value)}
              placeholder="Ej: Resumen completo de Genética Molecular"
              className="w-full px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              required
            />
          </ModalFormField>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={pubCategoryId}
              onChange={(e) => setPubCategoryId(e.target.value)}
              className="px-3 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            >
              <option value="">Categoría...</option>
              {data?.categories?.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
            <select
              value={pubType}
              onChange={(e) => setPubType(e.target.value)}
              className="px-3 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            >
              {Object.entries(RESOURCE_TYPE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={pubSubject}
              onChange={(e) => setPubSubject(e.target.value)}
              placeholder="Asignatura (ej. Física)"
              className="px-3 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            />
            <input
              type="text"
              value={pubCourse}
              onChange={(e) => setPubCourse(e.target.value)}
              placeholder="Curso (ej. 2º Bachillerato)"
              className="px-3 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            />
          </div>

          <textarea
            rows={2}
            value={pubDescription}
            onChange={(e) => setPubDescription(e.target.value)}
            placeholder="Descripción breve de qué incluye..."
            className="px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
          />

          <textarea
            rows={3}
            value={pubPreviewText}
            onChange={(e) => setPubPreviewText(e.target.value)}
            placeholder="Texto o resumen directo (opcional, útil si no adjuntas archivo)..."
            className="px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
          />

          <input
            type="url"
            value={pubExternalUrl}
            onChange={(e) => setPubExternalUrl(e.target.value)}
            placeholder="Enlace externo HTTP/HTTPS (opcional)"
            className="px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
          />

          {!editingId && (
            <>
              {data?.quizLibrary && data.quizLibrary.length > 0 && (
                <select
                  value={pubQuizId}
                  onChange={(e) => setPubQuizId(e.target.value)}
                  className="px-3 py-2 rounded-xl ms-surface-inset text-xs text-[var(--ms-text)]"
                >
                  <option value="">Vincular quiz público de Quiz Arena (opcional)</option>
                  {data.quizLibrary.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title} ({q.subject})
                    </option>
                  ))}
                </select>
              )}

              <div className="flex items-center justify-between gap-2 rounded-2xl border border-dashed ms-hairline p-3 text-xs">
                <span className="text-[var(--ms-text-muted)] truncate">
                  {pubFile ? `${pubFile.name} (${(pubFile.size / 1024).toFixed(0)} KB)` : 'Adjuntar archivo (PDF, imagen o texto, máx 2 MB)'}
                </span>
                <label className="px-3 py-1.5 rounded-xl ms-surface font-semibold text-[var(--ms-text)] cursor-pointer flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" /> Seleccionar
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      if (f && f.size > MAX_FILE_BYTES) {
                        showToast('El archivo supera el máximo permitido de 2 MB', 'error');
                        return;
                      }
                      setPubFile(f);
                    }}
                  />
                </label>
              </div>
            </>
          )}

          <input
            type="text"
            value={pubTagsRaw}
            onChange={(e) => setPubTagsRaw(e.target.value)}
            placeholder="Etiquetas (separadas por coma)"
            className="px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
          />

          {!editingId && (
            <label className="flex items-start gap-2 text-xs text-[var(--ms-text-muted)] pt-1">
              <input
                type="checkbox"
                checked={pubCopyright}
                onChange={(e) => setPubCopyright(e.target.checked)}
                required
                className="mt-0.5"
              />
              <span>Confirmo que este material es de elaboración propia o cuenta con licencia libre para compartirlo con estudiantes.</span>
            </label>
          )}

          <button
            type="submit"
            disabled={publishing}
            className="mt-1 py-2.5 rounded-xl liquid-btn-primary disabled:opacity-50 text-white text-sm font-semibold"
          >
            {publishing ? 'Guardando...' : editingId ? 'Guardar Cambios' : 'Publicar Recurso'}
          </button>
        </form>
      </GlobalModal>

      {/* NEW COLLECTION MODAL */}
      <GlobalModal
        open={showNewCollectionModal}
        onClose={() => setShowNewCollectionModal(false)}
        maxWidthClass="max-w-sm"
        icon={<FolderPlus className="w-5 h-5" />}
        eyebrow="Biblioteca personal"
        title="Nueva Colección"
      >
        <form onSubmit={handleCreateCollection} className="flex flex-col gap-3">
          <ModalFormField label="Nombre de la colección" required>
            <input
              type="text"
              value={colName}
              onChange={(e) => setColName(e.target.value)}
              placeholder="Ej. Selectividad 2026"
              className="w-full px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              required
            />
          </ModalFormField>
          <ModalFormField label="Descripción opcional">
            <input
              type="text"
              value={colDesc}
              onChange={(e) => setColDesc(e.target.value)}
              placeholder="Descripción opcional"
              className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            />
          </ModalFormField>
          <label className="text-xs font-semibold text-[var(--ms-text)] flex items-center justify-between">
            Color identificador
            <input type="color" value={colColor} onChange={(e) => setColColor(e.target.value)} className="w-10 h-8 rounded cursor-pointer" />
          </label>
          <button type="submit" className="mt-1 py-2.5 rounded-xl liquid-btn-primary text-white text-sm font-semibold">
            Crear Colección
          </button>
        </form>
      </GlobalModal>

      {/* REPORT RESOURCE MODAL */}
      <GlobalModal
        open={Boolean(reportTargetId)}
        onClose={() => setReportTargetId(null)}
        maxWidthClass="max-w-md"
        icon={<Flag className="w-5 h-5 text-rose-500" />}
        eyebrow="Moderación de recursos"
        title="Reportar Recurso"
      >
        <form onSubmit={handleSubmitReport} className="flex flex-col gap-3">
          <ModalFormField label="Motivo del reporte">
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            >
              <option value="Material inadecuado o con errores graves">Material inadecuado o con errores graves</option>
              <option value="Infracción de derechos de autor">Infracción de derechos de autor</option>
              <option value="Enlace roto o inseguro">Enlace roto o inseguro</option>
              <option value="Spam o publicidad">Spam o publicidad</option>
            </select>
          </ModalFormField>
          <ModalFormField label="Describe el problema">
            <textarea
              rows={3}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Describe el problema..."
              className="w-full px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            />
          </ModalFormField>
          <button type="submit" className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold">
            Enviar Reporte
          </button>
        </form>
      </GlobalModal>
    </div>
  );
};
