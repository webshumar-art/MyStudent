import { useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  GraduationCap,
  Loader2,
  Music2,
  Palette,
  Sparkles,
  Trash2,
  Upload,
  Video,
  X,
  Youtube,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import type {
  ImportedMediaItem,
  ImportedPlaylistItem,
  MediaAnalysisResultItem,
  TransformationType,
} from './types.ts';

interface ExternalAttachmentCardProps {
  media: ImportedMediaItem;
  results?: MediaAnalysisResultItem[];
  attachedToChat?: boolean;
  onToggleAttach?: () => void;
  onMediaUpdated: (media: ImportedMediaItem) => void;
  onResultCreated: (result: MediaAnalysisResultItem) => void;
  onDeleted: (mediaId: string) => void;
  onAskAiWithMedia?: (media: ImportedMediaItem, customPrompt?: string) => void;
}

const TRANSFORM_ACTIONS: Array<{ id: TransformationType; label: string }> = [
  { id: 'summary', label: 'Resumen' },
  { id: 'notes', label: 'Apuntes' },
  { id: 'outline', label: 'Esquema' },
  { id: 'flashcards', label: 'Flashcards' },
  { id: 'exercises', label: 'Ejercicios' },
  { id: 'exam', label: 'Examen' },
  { id: 'quiz', label: 'Tipo test' },
  { id: 'glossary', label: 'Glosario' },
  { id: 'explanation', label: 'Explicar' },
  { id: 'study_plan', label: 'Plan de estudio' },
];

function getSourceMeta(sourceType: ImportedMediaItem['sourceType']) {
  switch (sourceType) {
    case 'youtube':
      return { label: 'YouTube', Icon: Youtube, accent: 'text-rose-600 bg-rose-500/10' };
    case 'video_upload':
      return { label: 'Vídeo subido', Icon: Video, accent: 'text-violet-600 bg-violet-500/10' };
    case 'canva':
      return { label: 'Canva', Icon: Palette, accent: 'text-indigo-600 bg-indigo-500/10' };
    case 'google_drive':
      return { label: 'Google Drive', Icon: FolderOpen, accent: 'text-blue-600 bg-blue-500/10' };
    case 'google_docs':
      return { label: 'Google Docs', Icon: FileText, accent: 'text-sky-600 bg-sky-500/10' };
    case 'google_classroom':
      return { label: 'Google Classroom', Icon: GraduationCap, accent: 'text-emerald-600 bg-emerald-500/10' };
    default:
      return { label: 'Enlace web', Icon: Globe, accent: 'text-cyan-600 bg-cyan-500/10' };
  }
}

export function ExternalAttachmentCard({
  media,
  results = [],
  attachedToChat = false,
  onToggleAttach,
  onMediaUpdated,
  onResultCreated,
  onDeleted,
  onAskAiWithMedia,
}: ExternalAttachmentCardProps) {
  const { showToast } = useToast();
  const [transforming, setTransforming] = useState<TransformationType | null>(null);
  const [previewResult, setPreviewResult] = useState<MediaAnalysisResultItem | null>(null);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [transcriptInput, setTranscriptInput] = useState('');
  const [savingTranscript, setSavingTranscript] = useState(false);
  const [uploadingCanva, setUploadingCanva] = useState(false);
  const [savingTo, setSavingTo] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedResult, setCopiedResult] = useState(false);

  const meta = getSourceMeta(media.sourceType);
  const Icon = meta.Icon;

  const isMetadataOnly = media.status === 'METADATA_ONLY' || media.metadataOnly;
  const isProcessing = media.status === 'PROCESSING' || media.status === 'PENDING';
  const isFailed = media.status === 'FAILED';
  const canTransform = media.status === 'READY' && !isMetadataOnly;

  const handleTransform = async (type: TransformationType) => {
    if (!canTransform) {
      showToast('Este recurso todavía no tiene contenido completo para transformar.', 'info');
      return;
    }
    setTransforming(type);
    try {
      const res = await apiFetch<{ result: MediaAnalysisResultItem }>(
        `/api/connect/media/${media.id}/transform`,
        {
          method: 'POST',
          body: JSON.stringify({ transformationType: type }),
        }
      );
      onResultCreated(res.result);
      setPreviewResult(res.result);
      showToast('Recurso educativo generado.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error generando recurso.', 'error');
    } finally {
      setTransforming(null);
    }
  };

  const handleAttachTranscript = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transcriptInput.trim()) return;
    setSavingTranscript(true);
    try {
      const res = await apiFetch<{ media: ImportedMediaItem }>(
        `/api/connect/media/${media.id}/transcript`,
        {
          method: 'POST',
          body: JSON.stringify({ transcript: transcriptInput.trim() }),
        }
      );
      onMediaUpdated(res.media);
      setTranscriptInput('');
      setTranscriptOpen(false);
      showToast('Transcripción incorporada. Ya puedes generar apuntes, resumen o test.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo adjuntar la transcripción.', 'error');
    } finally {
      setSavingTranscript(false);
    }
  };

  const handleTranscriptFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    setTranscriptInput(text.slice(0, 120000));
  };

  const handleCanvaExportUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingCanva(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('No se pudo leer el archivo exportado.'));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch<{ media: ImportedMediaItem }>('/api/connect/media/canva-export', {
        method: 'POST',
        body: JSON.stringify({
          mediaId: media.id,
          subjectId: media.subjectId,
          fileName: file.name,
          mimeType: file.type,
          dataBase64,
        }),
      });
      onMediaUpdated(res.media);
      showToast('Presentación de Canva importada para análisis completo.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo importar el archivo.', 'error');
    } finally {
      setUploadingCanva(false);
    }
  };

  const handleSaveResult = async (resultId: string, destination: 'notes' | 'materials') => {
    setSavingTo(destination);
    try {
      await apiFetch(`/api/connect/results/${resultId}/save`, {
        method: 'POST',
        body: JSON.stringify({
          destination,
          subjectId: media.subjectId,
        }),
      });
      showToast(
        destination === 'notes' ? 'Guardado en tus Apuntes.' : 'Guardado en tu Biblioteca IA.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error guardando resultado.', 'error');
    } finally {
      setSavingTo(null);
    }
  };

  const handleDelete = async () => {
    try {
      await apiFetch(`/api/connect/media/${media.id}`, { method: 'DELETE' });
      setConfirmDelete(false);
      onDeleted(media.id);
      showToast('Recurso importado eliminado.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al eliminar.', 'error');
    }
  };

  return (
    <div
      className={`rounded-2xl border p-3.5 space-y-3 transition-all ${
        attachedToChat
          ? 'border-blue-400/90 dark:border-blue-600/80 bg-blue-50/55 dark:bg-blue-950/25'
          : 'border-slate-200/80 dark:border-slate-800 bg-white/85 dark:bg-slate-900/80'
      }`}
    >
      {/* Top Info */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          {media.thumbnailUrl ? (
            <img
              src={media.thumbnailUrl}
              alt=""
              className="w-14 h-10 rounded-xl object-cover border border-slate-200/70 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${meta.accent}`}>
              <Icon className="w-4 h-4" />
            </div>
          )}

          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                {meta.label}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  canTransform
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : isMetadataOnly
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : isFailed
                    ? 'bg-red-500/12 text-red-700 dark:text-red-300'
                    : 'bg-blue-500/12 text-blue-700 dark:text-blue-300'
                }`}
              >
                {canTransform
                  ? 'Listo para analizar'
                  : isMetadataOnly
                  ? 'Solo metadatos'
                  : isFailed
                  ? 'Error'
                  : 'Procesando...'}
              </span>
            </div>

            <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate notranslate" translate="no">
              {media.title}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {media.authorName ? (
                <span className="notranslate" translate="no">
                  {media.authorName} ·{' '}
                </span>
              ) : null}
              {media.transcriptLength > 0
                ? `${media.transcriptLength.toLocaleString('es-ES')} caracteres extraídos`
                : media.mimeType || 'Recurso externo'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {media.sourceUrl && !media.sourceUrl.startsWith('upload://') && (
            <a
              href={media.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Abrir origen externo"
              className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {onToggleAttach && (
            <button
              type="button"
              onClick={onToggleAttach}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                attachedToChat
                  ? 'bg-blue-600 text-white'
                  : 'ms-surface-inset text-slate-700 dark:text-slate-200'
              }`}
            >
              {attachedToChat ? 'Adjunto' : 'Adjuntar'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            aria-label="Eliminar recurso"
            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Honest Metadata-Only Fallback Guidance */}
      {isMetadataOnly && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/80 dark:bg-amber-950/30 p-2.5 space-y-2 text-[11px] text-amber-900 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
            <span>
              {media.sourceType === 'youtube'
                ? 'Solo se han recuperado metadatos de YouTube (no hay subtítulos accesibles). La IA no inventará el contenido del vídeo hasta que pegues o subas una transcripción.'
                : media.sourceType === 'canva'
                ? 'Canva solo expuso metadatos públicos de este diseño. Conecta Canva o sube un PDF/PPTX exportado para analizar todas las diapositivas.'
                : 'Este recurso aún no tiene texto extraído suficiente para análisis completo.'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {media.sourceType === 'youtube' && (
              <button
                type="button"
                onClick={() => setTranscriptOpen((v) => !v)}
                className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
              >
                {transcriptOpen ? 'Ocultar cuadro' : 'Pegar o subir transcripción'}
              </button>
            )}
            {media.sourceType === 'canva' && (
              <label className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 cursor-pointer">
                {uploadingCanva ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                <span>Subir PDF / PPTX de Canva</span>
                <input
                  type="file"
                  accept=".pdf,.pptx,.docx,.txt"
                  className="hidden"
                  onChange={handleCanvaExportUpload}
                />
              </label>
            )}
          </div>

          {transcriptOpen && (
            <form onSubmit={handleAttachTranscript} className="space-y-2 pt-1">
              <textarea
                rows={4}
                value={transcriptInput}
                onChange={(e) => setTranscriptInput(e.target.value)}
                placeholder="Pega aquí la transcripción, subtítulos (.srt/.vtt) o guion autorizado del vídeo..."
                className="w-full rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 p-2 text-xs text-slate-900 dark:text-white"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:underline cursor-pointer">
                  Cargar archivo .txt / .srt / .vtt
                  <input type="file" accept=".txt,.srt,.vtt" className="hidden" onChange={handleTranscriptFile} />
                </label>
                <button
                  type="submit"
                  disabled={savingTranscript || transcriptInput.trim().length < 20}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingTranscript ? 'Procesando...' : 'Guardar transcripción'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {isProcessing && (
        <div className="flex items-center gap-2 text-xs text-blue-600 dark:text-blue-400">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>Analizando vídeo en segundo plano. Puedes seguir usando la app mientras termina...</span>
        </div>
      )}

      {isFailed && media.errorMessage && (
        <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50/80 dark:bg-red-950/30 px-3 py-2 text-[11px] text-red-700 dark:text-red-300">
          {media.errorMessage}
        </div>
      )}

      {/* Educational Transformation Actions */}
      {canTransform && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {TRANSFORM_ACTIONS.slice(0, 6).map((act) => (
              <button
                key={act.id}
                type="button"
                disabled={Boolean(transforming)}
                onClick={() => void handleTransform(act.id)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:text-blue-600 inline-flex items-center gap-1 disabled:opacity-50"
              >
                {transforming === act.id && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>{act.label}</span>
              </button>
            ))}
            {onAskAiWithMedia && (
              <button
                type="button"
                onClick={() => onAskAiWithMedia(media)}
                className="rounded-xl bg-blue-600/10 text-blue-700 dark:text-blue-300 px-2.5 py-1 text-[11px] font-semibold hover:bg-blue-600/20 inline-flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                <span>Preguntar en chat</span>
              </button>
            )}
          </div>

          {results.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Generados:
              </span>
              {results.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setPreviewResult(r)}
                  className="rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[11px] font-medium hover:bg-emerald-500/20"
                >
                  {r.title}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Preview Transformation Modal */}
      <Modal
        open={Boolean(previewResult)}
        onClose={() => setPreviewResult(null)}
        title={previewResult?.title || 'Resultado educativo'}
        subtitle={media.title}
        maxWidthClass="max-w-3xl"
      >
        {previewResult && (
          <div className="space-y-4">
            <div className="max-h-[55vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
              {previewResult.resultMarkdown}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                {TRANSFORM_ACTIONS.slice(6).map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    disabled={Boolean(transforming)}
                    onClick={() => void handleTransform(act.id)}
                    className="rounded-xl ms-surface-inset px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                  >
                    + {act.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(previewResult.resultMarkdown);
                    setCopiedResult(true);
                    setTimeout(() => setCopiedResult(false), 1500);
                  }}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1"
                >
                  {copiedResult ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedResult ? 'Copiado' : 'Copiar'}</span>
                </button>
                <button
                  type="button"
                  disabled={savingTo === 'notes'}
                  onClick={() => void handleSaveResult(previewResult.id, 'notes')}
                  className="liquid-btn-primary rounded-xl px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Guardar en Apuntes</span>
                </button>
                <button
                  type="button"
                  disabled={savingTo === 'materials'}
                  onClick={() => void handleSaveResult(previewResult.id, 'materials')}
                  className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 inline-flex items-center gap-1.5"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Guardar en Biblioteca IA</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="¿Eliminar recurso importado?"
        subtitle={media.title}
      >
        <div className="space-y-4 text-xs text-slate-600 dark:text-slate-300">
          <p>
            Se eliminará este recurso y sus transformaciones pendientes de tu panel de importaciones. Los apuntes que ya guardaste en tu cuaderno se conservarán.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700"
            >
              Eliminar recurso
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function SpotifyPlaylistAttachmentChip({
  playlist,
  onRemove,
}: {
  playlist: ImportedPlaylistItem;
  onRemove: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 text-xs text-emerald-800 dark:text-emerald-200">
      <Music2 className="w-3 h-3 shrink-0" />
      <span className="truncate max-w-[160px] notranslate" translate="no">
        {playlist.title}
      </span>
      <button type="button" onClick={onRemove} aria-label="Quitar lista" className="hover:text-red-600">
        <X className="w-3 h-3" />
      </button>
    </span>
  );
}
