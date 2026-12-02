import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Link2, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from './Modal.tsx';
import type { SharedLinkItem, SharedPermission, SharedResourceType } from '../../types/mystudent.ts';

interface ShareResourceModalProps {
  open: boolean;
  onClose: () => void;
  resourceType: SharedResourceType;
  resourceId: string;
  resourceTitle: string;
  noteVisibility?: 'PRIVATE' | 'SHARED';
}

export function ShareResourceModal({
  open,
  onClose,
  resourceType,
  resourceId,
  resourceTitle,
  noteVisibility,
}: ShareResourceModalProps) {
  const { showToast } = useToast();
  const [links, setLinks] = useState<SharedLinkItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [permission, setPermission] = useState<SharedPermission>('READ_ONLY');
  const [expiresInDays, setExpiresInDays] = useState('30');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const isPrivateNote = resourceType === 'NOTE' && noteVisibility !== 'SHARED';

  const loadLinks = useCallback(async () => {
    if (!open || !resourceId) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ shareLinks: SharedLinkItem[] }>('/api/growth/share-links');
      setLinks(
        res.shareLinks.filter(
          (l) => l.resourceType === resourceType && l.resourceId === resourceId && !l.isRevoked
        )
      );
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [open, resourceId, resourceType]);

  useEffect(() => {
    void loadLinks();
  }, [loadLinks]);

  const createLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPrivateNote) return;
    setCreating(true);
    try {
      const res = await apiFetch<{ shareLink: SharedLinkItem }>('/api/growth/share-links', {
        method: 'POST',
        body: JSON.stringify({
          resourceType,
          resourceId,
          permission: resourceType === 'NOTE' ? permission : 'READ_ONLY',
          accessMode: 'AUTHORIZED_ONLY',
          expiresInDays: Number(expiresInDays) || 30,
        }),
      });
      const url = `${window.location.origin}/?share=${encodeURIComponent(res.shareLink.token)}`;
      await navigator.clipboard.writeText(url).catch(() => {});
      showToast('Enlace seguro creado y copiado al portapapeles.', 'success');
      await loadLinks();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo generar el enlace.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const revokeLink = async (id: string) => {
    try {
      await apiFetch(`/api/growth/share-links/${id}/revoke`, { method: 'PATCH' });
      showToast('Enlace revocado. Ya no dará acceso.', 'info');
      await loadLinks();
    } catch {
      showToast('No se pudo revocar el enlace.', 'error');
    }
  };

  const copyShareUrl = (link: SharedLinkItem) => {
    const url = `${window.location.origin}/?share=${encodeURIComponent(link.token)}`;
    navigator.clipboard.writeText(url);
    setCopiedId(link.id);
    showToast('Enlace copiado.', 'success');
    window.setTimeout(() => setCopiedId((curr) => (curr === link.id ? null : curr)), 2000);
  };

  return (
    <Modal open={open} onClose={onClose} title={`Compartir enlace seguro`} subtitle={resourceTitle}>
      <div className="space-y-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 px-4 py-3 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <p>
            Solo los estudiantes autenticados y autorizados podrán abrir este enlace. El contenido privado nunca se vuelve público por URL.
          </p>
        </div>

        {isPrivateNote ? (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Apunte privado</p>
              <p className="mt-0.5">
                Para proteger tu privacidad, primero concede acceso a un amigo, grupo o clase arriba para marcar este apunte como compartido antes de generar una URL.
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={createLink} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {resourceType === 'NOTE' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Permiso del enlace
                  </label>
                  <select
                    value={permission}
                    onChange={(e) => setPermission(e.target.value as SharedPermission)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    <option value="READ_ONLY">Solo lectura (sin adjuntos)</option>
                    <option value="DOWNLOAD">Lectura y descarga de adjunto</option>
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Caducidad
                </label>
                <select
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="7">7 días</option>
                  <option value="30">30 días</option>
                  <option value="90">90 días</option>
                  <option value="365">1 año</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={creating}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>{creating ? 'Generando enlace...' : 'Generar enlace seguro'}</span>
            </button>
          </form>
        )}

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Enlaces activos ({links.length})
          </p>
          {loading ? (
            <p className="text-xs text-slate-400">Cargando enlaces...</p>
          ) : links.length === 0 ? (
            <p className="text-xs text-slate-400">No hay enlaces activos para este recurso.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {links.map((l) => (
                <div key={l.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-mono text-slate-800 dark:text-slate-200 truncate">
                      /?share={l.token.slice(0, 14)}…
                    </p>
                    <p className="text-slate-400">
                      {l.permission === 'DOWNLOAD' ? 'Lectura y descarga' : 'Solo lectura'}
                      {l.expiresAt
                        ? ` · Caduca el ${new Date(l.expiresAt).toLocaleDateString('es-ES')}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyShareUrl(l)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {copiedId === l.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>Copiar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => revokeLink(l.id)}
                      className="p-1 text-slate-400 hover:text-red-600"
                      title="Revocar enlace"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
