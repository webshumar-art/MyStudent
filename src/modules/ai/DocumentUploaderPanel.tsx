import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  FolderOpen,
  HardDrive,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import type { AIDocumentItem, AISubjectOption, AIStorageMode } from './types.ts';

interface DocumentUploaderPanelProps {
  documents: AIDocumentItem[];
  subjects: AISubjectOption[];
  maxFileBytes: number;
  retentionDays: number;
  onDocumentsChanged: () => void | Promise<void>;
  onDeleteDocument: (id: string) => void | Promise<void>;
  onDocumentsUploaded?: (docs: AIDocumentItem[]) => void;
}

interface UploadQueueItem {
  localId: string;
  file: File;
  storageMode: AIStorageMode;
  progress: number;
  status: 'QUEUED' | 'UPLOADING' | 'DONE' | 'ERROR' | 'CANCELED';
  errorMessage?: string;
}

const ACCEPTED_EXT = '.pdf,.docx,.txt,.md,.csv,image/png,image/jpeg,image/webp';

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function DocumentUploaderPanel({
  documents,
  subjects,
  maxFileBytes,
  retentionDays,
  onDocumentsChanged,
  onDeleteDocument,
  onDocumentsUploaded,
}: DocumentUploaderPanelProps) {
  const { showToast } = useToast();
  const [storageMode, setStorageMode] = useState<AIStorageMode>('TEMPORARY');
  const [subjectId, setSubjectId] = useState<string>('');
  const [expiresInMinutes, setExpiresInMinutes] = useState<number>(240);
  const [dragActive, setDragActive] = useState(false);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [cleaningTemp, setCleaningTemp] = useState(false);

  const xhrMapRef = useRef<Map<string, XMLHttpRequest>>(new Map());
  const batchIdRef = useRef<string>(`batch-${Date.now()}`);

  const updateQueueItem = (localId: string, patch: Partial<UploadQueueItem>) => {
    setQueue((prev) => prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item)));
  };

  const uploadSingleQueueItem = async (item: UploadQueueItem, targetSubjectId: string) => {
    updateQueueItem(item.localId, { status: 'UPLOADING', progress: 5, errorMessage: undefined });

    if (item.file.size > maxFileBytes) {
      updateQueueItem(item.localId, {
        status: 'ERROR',
        progress: 0,
        errorMessage: `Supera el máximo de ${formatBytes(maxFileBytes)} para tu plan.`,
      });
      return null;
    }

    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
        reader.readAsDataURL(item.file);
      });

      const headers = await getAuthHeaders();
      const uploadedDoc = await new Promise<AIDocumentItem>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhrMapRef.current.set(item.localId, xhr);

        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            const pct = Math.min(92, Math.max(10, Math.round((ev.loaded / ev.total) * 90)));
            updateQueueItem(item.localId, { progress: pct });
          }
        };

        xhr.onload = () => {
          xhrMapRef.current.delete(item.localId);
          try {
            const parsed = JSON.parse(xhr.responseText || '{}') as {
              document?: AIDocumentItem;
              error?: string;
            };
            if (xhr.status >= 200 && xhr.status < 300 && parsed.document) {
              resolve(parsed.document);
            } else {
              reject(new Error(parsed.error || `Error HTTP ${xhr.status}`));
            }
          } catch {
            reject(new Error('Respuesta inválida del servidor al subir el archivo.'));
          }
        };

        xhr.onerror = () => {
          xhrMapRef.current.delete(item.localId);
          reject(new Error('Error de red durante la subida.'));
        };

        xhr.onabort = () => {
          xhrMapRef.current.delete(item.localId);
          reject(new Error('__ABORTED__'));
        };

        xhr.open('POST', '/api/ai/documents');
        Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
        xhr.send(
          JSON.stringify({
            fileName: item.file.name,
            mimeType: item.file.type,
            dataBase64,
            subjectId: targetSubjectId || null,
            storageMode: item.storageMode,
            expiresInMinutes: item.storageMode === 'TEMPORARY' ? expiresInMinutes : undefined,
            batchId: item.storageMode === 'TEMPORARY' ? batchIdRef.current : undefined,
          })
        );
      });

      updateQueueItem(item.localId, { status: 'DONE', progress: 100 });
      return uploadedDoc;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al subir el archivo.';
      if (msg === '__ABORTED__') {
        updateQueueItem(item.localId, { status: 'CANCELED', progress: 0, errorMessage: 'Cancelado' });
      } else {
        updateQueueItem(item.localId, { status: 'ERROR', progress: 0, errorMessage: msg });
      }
      return null;
    }
  };

  const enqueueAndUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const newItems: UploadQueueItem[] = files.map((file, idx) => ({
      localId: `up-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      storageMode,
      progress: 0,
      status: 'QUEUED',
    }));

    setQueue((prev) => [...newItems, ...prev].slice(0, 25));

    const uploaded: AIDocumentItem[] = [];
    // Upload concurrently in small chunks of 3 so batch uploads stay smooth and fast
    for (let i = 0; i < newItems.length; i += 3) {
      const slice = newItems.slice(i, i + 3);
      const results = await Promise.all(slice.map((it) => uploadSingleQueueItem(it, subjectId)));
      for (const doc of results) {
        if (doc) uploaded.push(doc);
      }
    }

    if (uploaded.length > 0) {
      showToast(
        uploaded.length === 1
          ? `Archivo "${uploaded[0].fileName}" listo.`
          : `${uploaded.length} archivos procesados correctamente.`,
        'success'
      );
      await onDocumentsChanged();
      onDocumentsUploaded?.(uploaded);
    }
  };

  const cancelUpload = (localId: string) => {
    const xhr = xhrMapRef.current.get(localId);
    if (xhr) {
      xhr.abort();
    } else {
      updateQueueItem(localId, { status: 'CANCELED', progress: 0 });
    }
  };

  const handleCleanupTemporary = async () => {
    setCleaningTemp(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/ai/documents/cleanup', {
        method: 'POST',
        headers,
        body: JSON.stringify({ allTemporary: true }),
      });
      const data = (await res.json()) as { removedCount?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'No se pudieron limpiar los temporales.');
      showToast(
        data.removedCount
          ? `${data.removedCount} archivos temporales eliminados.`
          : 'No había archivos temporales pendientes.',
        'info'
      );
      await onDocumentsChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al limpiar temporales.', 'error');
    } finally {
      setCleaningTemp(false);
    }
  };

  const permanentDocs = documents.filter((d) => d.storageMode !== 'TEMPORARY');
  const temporaryDocs = documents.filter((d) => d.storageMode === 'TEMPORARY');

  return (
    <div className="space-y-5">
      {/* Storage mode & destination selector */}
      <div className="rounded-2xl glass-panel p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Modo de almacenamiento antes de subir
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Elige si deseas guardar el material en tu biblioteca o usarlo solo temporalmente para esta sesión.
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-800/80 p-1 self-start">
            <button
              type="button"
              onClick={() => setStorageMode('TEMPORARY')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 min-h-[40px] text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                storageMode === 'TEMPORARY'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Solo para esta actividad</span>
            </button>
            <button
              type="button"
              onClick={() => setStorageMode('PERMANENT')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 min-h-[40px] text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                storageMode === 'PERMANENT'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>Guardar en biblioteca</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span className="font-medium text-slate-600 dark:text-slate-300">Asignatura (opcional)</span>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 px-3 py-2.5 min-h-[44px] text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="">General / Sin asignatura</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>

          {storageMode === 'TEMPORARY' ? (
            <label className="space-y-1">
              <span className="font-medium text-slate-600 dark:text-slate-300">Auto-eliminación automática</span>
              <select
                value={expiresInMinutes}
                onChange={(e) => setExpiresInMinutes(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 px-3 py-2.5 min-h-[44px] text-xs text-slate-900 dark:text-slate-100"
              >
                <option value={60}>En 1 hora</option>
                <option value={240}>En 4 horas (recomendado)</option>
                <option value={720}>En 12 horas</option>
                <option value={1440}>En 24 horas</option>
              </select>
            </label>
          ) : (
            <div className="flex items-end pb-1 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Los documentos permanentes quedan disponibles en tu biblioteca (retención {retentionDays} días).
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Drag & Drop Multi-file Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files?.length) {
            void enqueueAndUploadFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-3xl border-2 border-dashed p-6 text-center transition-colors ${
          dragActive
            ? 'border-blue-500 bg-blue-50/80 dark:bg-blue-950/35'
            : 'border-blue-200/80 dark:border-blue-500/25 bg-white/60 dark:bg-slate-900/45'
        }`}
      >
        <div className="mx-auto flex max-w-md flex-col items-center gap-2.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-100/90 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300">
            <Upload className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Arrastra varios archivos aquí o selecciónalos
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              PDF, DOCX, TXT, Markdown, CSV, PNG, JPG, WEBP · Máximo {formatBytes(maxFileBytes)} por archivo
            </p>
          </div>
          <label className="mt-1 liquid-btn-primary inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 min-h-[44px] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0">
            <Upload className="w-3.5 h-3.5" />
            <span>Seleccionar múltiples archivos</span>
            <input
              type="file"
              multiple
              accept={ACCEPTED_EXT}
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void enqueueAndUploadFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {/* Active & Recent Queue */}
      {queue.length > 0 && (
        <div className="rounded-2xl glass-panel p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Cola de subida ({queue.length})
            </h4>
            <button
              type="button"
              onClick={() => setQueue((prev) => prev.filter((q) => q.status === 'UPLOADING' || q.status === 'QUEUED'))}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Limpiar completados
            </button>
          </div>
          <div className="space-y-2">
            {queue.map((item) => (
              <div
                key={item.localId}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 px-3 py-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {item.status === 'UPLOADING' || item.status === 'QUEUED' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 shrink-0" />
                    ) : item.status === 'DONE' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                    )}
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.file.name}
                    </span>
                    <span className="text-slate-400 tabular-nums shrink-0">
                      {formatBytes(item.file.size)} · {item.storageMode === 'TEMPORARY' ? 'Temporal' : 'Permanente'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {(item.status === 'ERROR' || item.status === 'CANCELED') && (
                      <button
                        type="button"
                        onClick={() => void uploadSingleQueueItem(item, subjectId)}
                        className="rounded-lg p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                        aria-label="Reintentar subida"
                        title="Reintentar"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {(item.status === 'UPLOADING' || item.status === 'QUEUED') ? (
                      <button
                        type="button"
                        onClick={() => cancelUpload(item.localId)}
                        className="rounded-lg p-1.5 text-slate-500 hover:text-red-600"
                        aria-label="Cancelar subida"
                        title="Cancelar"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setQueue((prev) => prev.filter((q) => q.localId !== item.localId))}
                        className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        aria-label="Quitar de la cola"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {item.status === 'UPLOADING' && (
                  <div className="h-1.5 w-full rounded-full bg-blue-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all"
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                )}

                {item.errorMessage && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">{item.errorMessage}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Temporary Files Section */}
      {temporaryDocs.length > 0 && (
        <div className="rounded-2xl glass-panel p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Archivos temporales de actividad ({temporaryDocs.length})
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Se eliminan automáticamente al caducar o puedes borrarlos ahora mismo.
              </p>
            </div>
            <button
              type="button"
              disabled={cleaningTemp}
              onClick={() => void handleCleanupTemporary()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {cleaningTemp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              <span>Limpiar temporales</span>
            </button>
          </div>
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {temporaryDocs.map((doc) => (
              <div key={doc.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{doc.fileName}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatBytes(doc.sizeBytes)}
                      {doc.expiresAt ? ` · Caduca ${new Date(doc.expiresAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onDeleteDocument(doc.id)}
                  className="rounded-lg p-2 text-slate-400 hover:text-red-600"
                  aria-label="Eliminar archivo temporal"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Permanent Library Section */}
      <div className="rounded-2xl glass-panel p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            Biblioteca permanente ({permanentDocs.length})
          </h4>
        </div>
        {permanentDocs.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
            <FolderOpen className="w-5 h-5 text-slate-400" />
            <span>No hay documentos permanentes guardados todavía.</span>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {permanentDocs.map((doc) => {
              const subjName = doc.subjectId ? subjects.find((s) => s.id === doc.subjectId)?.name : null;
              return (
                <div key={doc.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {doc.fileName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatBytes(doc.sizeBytes)}
                        {subjName ? ` · ${subjName}` : ''}
                        {' · '}
                        {new Date(doc.createdAt).toLocaleDateString('es-ES')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeleteDocument(doc.id)}
                    className="rounded-lg p-2 text-slate-400 hover:text-red-600"
                    aria-label="Eliminar documento permanente"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
