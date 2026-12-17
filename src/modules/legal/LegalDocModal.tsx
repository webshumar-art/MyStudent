import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  FileText,
  History,
  List,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { GlobalModal } from '../../components/ui/GlobalModalSystem.tsx';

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
    if (!slug) return;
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
    <GlobalModal
      open={Boolean(slug)}
      onClose={onClose}
      maxWidthClass="max-w-4xl"
      icon={<FileText className="w-5 h-5" />}
      eyebrow={`${data?.document.category || 'LEGAL'} · v${currentVersion?.versionLabel || '0.1'} (${currentVersion?.status || 'CARGANDO'})`}
      title={data?.document.title || 'Documento Legal'}
      subtitle={
        currentVersion?.publishedAt
          ? `Publicado: ${new Date(currentVersion.publishedAt).toLocaleDateString('es-ES')}`
          : undefined
      }
      headerActions={
        <button
          type="button"
          onClick={() => setShowVersionsList(!showVersionsList)}
          className="rounded-xl ms-surface-inset px-3 py-1.5 text-xs font-medium text-[var(--ms-text)] hover:border-[var(--ms-electric)] inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <History className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Versiones ({data?.versions.length || 1})</span>
        </button>
      }
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--ms-text-muted)]">
          <span>MyStudent Legal & Compliance · Versión inmutable verificada</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl liquid-btn-primary px-4 py-2 font-semibold text-white"
          >
            Entendido
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {showVersionsList && (
          <div className="rounded-2xl ms-surface-inset p-4 text-xs space-y-2">
            <p className="font-semibold text-[var(--ms-text)]">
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
                      ? 'border-[var(--ms-electric)] bg-[rgba(var(--ms-accent-rgb),0.10)] text-[var(--ms-text)]'
                      : 'ms-surface text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono font-semibold tabular-nums">
                    <span>v{v.versionLabel}</span>
                    <span className="text-[10px] uppercase opacity-75">{v.status}</span>
                  </div>
                  <p className="text-[11px] text-[var(--ms-text-muted)] mt-1 line-clamp-1">{v.changeSummary}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <div className="py-16 text-center text-[var(--ms-text-muted)] text-sm">
            Cargando documento legal y versión verificada...
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-600 dark:text-rose-300">
            {error}
          </div>
        ) : (
          <>
            {(isDraft || hasPendingFields) && (
              <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-[11px]">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
                  <span>BORRADOR PENDIENTE DE REVISIÓN LEGAL</span>
                </div>
                <p className="leading-relaxed">
                  Este documento es una versión técnica preliminar estructurada. No constituye
                  declaración jurídica definitiva de MyStudent hasta que se completen los datos
                  identificativos pendientes del titular y reciba validación legal formal por administración.
                </p>
                {currentVersion?.pendingLegalFields &&
                  currentVersion.pendingLegalFields.length > 0 && (
                    <div className="pt-2 border-t border-amber-500/20 text-[11px]">
                      <span className="font-semibold">Campos específicos pendientes:</span>{' '}
                      {currentVersion.pendingLegalFields.join(' · ')}
                    </div>
                  )}
              </div>
            )}

            <div className="rounded-2xl ms-surface-inset p-4 space-y-3 text-xs">
              <div>
                <span className="font-semibold text-[var(--ms-text)]">
                  Resumen operativo:
                </span>
                <p className="text-[var(--ms-text-muted)] mt-0.5 leading-relaxed">
                  {data?.document.summary}
                </p>
              </div>

              {data?.document.normativeRefs && data.document.normativeRefs.length > 0 && (
                <div>
                  <span className="font-semibold text-[var(--ms-text)]">
                    Referencias normativas:
                  </span>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {data.document.normativeRefs.map((ref) => (
                      <span
                        key={ref}
                        className="rounded-md border ms-hairline bg-[var(--ms-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--ms-text-muted)]"
                      >
                        {ref}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {currentVersion?.sectionsIndex && currentVersion.sectionsIndex.length > 0 && (
              <div className="rounded-2xl ms-surface p-4 text-xs space-y-2">
                <div className="flex items-center gap-2 font-semibold text-[var(--ms-text)]">
                  <List className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
                  <span>Índice de secciones</span>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {currentVersion.sectionsIndex.map((sec) => (
                    <a
                      key={sec.id}
                      href={`#${sec.id}`}
                      className="rounded-lg ms-surface-inset px-2.5 py-1 text-[var(--ms-text-muted)] hover:text-[var(--ms-electric)] transition-colors"
                    >
                      {sec.title}
                    </a>
                  ))}
                </div>
              </div>
            )}

            <div className="prose prose-sm dark:prose-invert max-w-none text-[var(--ms-text)] text-sm leading-relaxed whitespace-pre-wrap">
              {currentVersion?.contentMarkdown}
            </div>
          </>
        )}
      </div>
    </GlobalModal>
  );
}
