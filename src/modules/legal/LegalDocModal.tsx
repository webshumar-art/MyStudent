import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  History,
  List,
  ShieldAlert,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';

interface DocVersionItem {
  id: string;
  versionLabel: string;
  status: string;
  changeSummary: string;
  pendingLegalFields: string[];
  isCompleteForFinal: boolean;
  publishedAt: string | null;
  createdAt: string;
}

interface DocDetailPayload {
  document: {
    id: string;
    slug: string;
    title: string;
    category: string;
    audience: string;
    summary: string;
    normativeRefs: string[];
    translationLocales: { es: boolean; en: boolean };
  };
  selectedVersion: {
    id: string;
    versionLabel: string;
    status: string;
    contentMarkdown: string;
    sectionsIndex: Array<{ id: string; title: string }>;
    changeSummary: string;
    pendingLegalFields: string[];
    isCompleteForFinal: boolean;
    publishedAt: string | null;
    createdAt: string;
  } | null;
  versions: DocVersionItem[];
  placeholderChecklist: {
    totalCount: number;
    completedCount: number;
    missingFields: Array<{ key: string; label: string }>;
    allLegalFieldsFilled: boolean;
    under14Ready: boolean;
  };
}

export function LegalDocModal({
  slug,
  onClose,
  initialVersionId,
}: {
  slug: string;
  onClose: () => void;
  initialVersionId?: string;
}) {
  const [data, setData] = useState<DocDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string | undefined>(initialVersionId);
  const [showVersionsList, setShowVersionsList] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const query = selectedVersionId ? `?versionId=${selectedVersionId}` : '';
    apiFetch<DocDetailPayload>(`/api/legal/documents/${encodeURIComponent(slug)}${query}`)
      .then((res) => {
        if (!active) return;
        setData(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar el documento legal.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, selectedVersionId]);

  if (!slug) return null;

  const currentVersion = data?.selectedVersion;
  const isDraft = currentVersion?.status === 'DRAFT' || currentVersion?.status === 'PENDING_REVIEW';
  const hasPendingFields =
    (currentVersion?.pendingLegalFields && currentVersion.pendingLegalFields.length > 0) ||
    !data?.placeholderChecklist?.allLegalFieldsFilled;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-6 backdrop-blur-sm">
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50/50 dark:bg-slate-950/40">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-blue-50 dark:bg-blue-950/50 px-2 py-0.5 text-[11px] font-mono text-blue-700 dark:text-blue-300">
                {data?.document.category || 'LEGAL'}
              </span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-xs font-mono text-slate-500">
                v{currentVersion?.versionLabel || '0.1'} ({currentVersion?.status || 'CARGANDO'})
              </span>
              {currentVersion?.publishedAt && (
                <span className="text-xs font-mono text-slate-500">
                  · {new Date(currentVersion.publishedAt).toLocaleDateString('es-ES')}
                </span>
              )}
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate">
              {data?.document.title || 'Documento Legal'}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowVersionsList(!showVersionsList)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              <History className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Versiones ({data?.versions.length || 1})</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="Cerrar documento"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Versions Drawer Dropdown */}
        {showVersionsList && (
          <div className="border-b border-slate-200 dark:border-slate-800 p-4 bg-slate-50 dark:bg-slate-950 text-xs space-y-2">
            <p className="font-semibold text-slate-800 dark:text-slate-200">
              Historial inmutable de versiones de este documento:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {data?.versions.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setSelectedVersionId(v.id);
                    setShowVersionsList(false);
                  }}
                  className={`text-left rounded-xl border p-2.5 transition-colors ${
                    v.id === currentVersion?.id
                      ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-white dark:hover:bg-slate-900 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono font-semibold">
                    <span>v{v.versionLabel}</span>
                    <span className="text-[10px] uppercase opacity-75">{v.status}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 line-clamp-1">{v.changeSummary}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {loading ? (
            <div className="py-16 text-center text-slate-500 text-sm">
              Cargando documento legal y versión verificada...
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/40 p-4 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          ) : (
            <>
              {/* Draft / Incomplete Banner */}
              {(isDraft || hasPendingFields) && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                  <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-[11px] text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>BORRADOR PENDIENTE DE REVISIÓN LEGAL</span>
                  </div>
                  <p className="leading-relaxed">
                    Este documento es una versión técnica preliminar estructurada. No constituye
                    declaración jurídica definitiva de MyStudent hasta que se completen los datos
                    identificativos pendientes del titular (NIF, domicilio, DPO, lista de encargados
                    reales y plazos exactos) y reciba validación legal formal por administración.
                  </p>
                  {currentVersion?.pendingLegalFields &&
                    currentVersion.pendingLegalFields.length > 0 && (
                      <div className="pt-2 border-t border-amber-200 dark:border-amber-900/60 text-[11px]">
                        <span className="font-semibold">Campos específicos pendientes:</span>{' '}
                        {currentVersion.pendingLegalFields.join(' · ')}
                      </div>
                    )}
                </div>
              )}

              {/* Summary and Normative references */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/60 dark:bg-slate-950/60 space-y-3 text-xs">
                <div>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Resumen operativo:
                  </span>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {data?.document.summary}
                  </p>
                </div>

                {data?.document.normativeRefs && data.document.normativeRefs.length > 0 && (
                  <div>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Referencias normativas:
                    </span>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {data.document.normativeRefs.map((ref) => (
                        <span
                          key={ref}
                          className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:text-slate-300"
                        >
                          {ref}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Table of Contents Index */}
              {currentVersion?.sectionsIndex && currentVersion.sectionsIndex.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-slate-950 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                    <List className="w-3.5 h-3.5 text-blue-600" />
                    <span>Índice de secciones</span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {currentVersion.sectionsIndex.map((sec) => (
                      <a
                        key={sec.id}
                        href={`#${sec.id}`}
                        className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-slate-700 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:text-blue-600 transition-colors"
                      >
                        {sec.title}
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Document Markdown Body */}
              <div className="prose prose-sm dark:prose-invert max-w-none text-slate-800 dark:text-slate-200 text-sm leading-relaxed whitespace-pre-wrap">
                {currentVersion?.contentMarkdown}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 bg-slate-50 dark:bg-slate-950">
          <span>MyStudent Legal & Compliance · Versión inmutable verificada</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 dark:bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-slate-800 dark:hover:bg-blue-500"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
