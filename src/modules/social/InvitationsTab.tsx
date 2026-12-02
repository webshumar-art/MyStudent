import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  Plus,
  Share2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import type { InvitationItem, InviteType, ReferralStats } from '../../types/mystudent.ts';

interface ManageableOption {
  id: string;
  name: string;
  role: string;
}

export function InvitationsTab() {
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [personalReferral, setPersonalReferral] = useState<InvitationItem | null>(null);
  const [invitations, setInvitations] = useState<InvitationItem[]>([]);
  const [manageableClasses, setManageableClasses] = useState<ManageableOption[]>([]);
  const [manageableGroups, setManageableGroups] = useState<ManageableOption[]>([]);
  const [stats, setStats] = useState<ReferralStats>({
    invitationsSent: 0,
    invitationsUsed: 0,
    attributedSignups: 0,
    onboardingCompletedCount: 0,
  });

  // Create form
  const [inviteType, setInviteType] = useState<InviteType>('FRIEND');
  const [targetId, setTargetId] = useState('');
  const [expiresInDays, setExpiresInDays] = useState('14');
  const [maxUses, setMaxUses] = useState('10');
  const [note, setNote] = useState('');
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [invRes, statsRes] = await Promise.all([
        apiFetch<{
          personalReferral: InvitationItem;
          invitations: InvitationItem[];
          manageableClasses: ManageableOption[];
          manageableGroups: ManageableOption[];
        }>('/api/growth/invitations'),
        apiFetch<{ stats: ReferralStats }>('/api/growth/referrals/stats'),
      ]);
      setPersonalReferral(invRes.personalReferral);
      setInvitations(invRes.invitations);
      setManageableClasses(invRes.manageableClasses || []);
      setManageableGroups(invRes.manageableGroups || []);
      setStats(statsRes.stats);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudieron cargar las invitaciones.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const personalUrl = personalReferral
    ? `${window.location.origin}/?ref=${encodeURIComponent(personalReferral.token)}`
    : '';

  const copyText = (text: string, id: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    showToast(`${label} copiado al portapapeles.`, 'success');
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
  };

  const sharePersonalLink = async () => {
    if (!personalUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'MyStudent — Organización académica y comunidad gratuita',
          text: 'Únete gratis a MyStudent para organizar horarios, deberes, exámenes y estudiar con tu clase.',
          url: personalUrl,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    copyText(personalUrl, 'personal-url', 'Enlace personal');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiFetch('/api/growth/invitations', {
        method: 'POST',
        body: JSON.stringify({
          inviteType,
          targetId: inviteType === 'CLASS' || inviteType === 'GROUP' ? targetId : null,
          expiresInDays: expiresInDays ? Number(expiresInDays) : null,
          maxUses: maxUses ? Number(maxUses) : null,
          note: note.trim(),
        }),
      });
      showToast('Invitación segura creada.', 'success');
      setNote('');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la invitación.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    try {
      await apiFetch(`/api/growth/invitations/${id}/revoke`, { method: 'PATCH' });
      showToast('Invitación revocada.', 'info');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo revocar.', 'error');
    }
  };

  if (loading) return <LoadingState rows={4} label="Cargando invitaciones y referidos" />;

  return (
    <div className="space-y-6">
      {/* Personal Referral Link & Privacy-Safe Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                Tu enlace personal de referido
              </p>
              <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                Invita a tus compañeros de clase a MyStudent
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Quien se registre desde tu enlace recibirá ayuda para configurar su cuenta. No premiamos envíos masivos ni mostramos datos personales de nadie.
              </p>
            </div>
          </div>

          {personalReferral && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={personalUrl}
                  className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs font-mono text-slate-700 dark:text-slate-200"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyText(personalUrl, 'personal-url', 'Enlace personal')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {copiedId === 'personal-url' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copiar enlace</span>
                  </button>
                  <button
                    type="button"
                    onClick={sharePersonalLink}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Compartir</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Código personal:{' '}
                  <strong className="font-mono text-slate-800 dark:text-slate-200">
                    {personalReferral.code}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Sin autorreferidos · Privacidad garantizada</span>
                </span>
              </div>
            </div>
          )}
        </section>

        {/* 4 Aggregate Referral Stats (zero PII) */}
        <section className="lg:col-span-5 grid grid-cols-2 gap-3">
          {[
            { label: 'Invitaciones creadas', value: stats.invitationsSent },
            { label: 'Usos totales', value: stats.invitationsUsed },
            { label: 'Registros atribuidos', value: stats.attributedSignups },
            { label: 'Onboardings completados', value: stats.onboardingCompletedCount },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between"
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">{item.label}</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {item.value}
              </p>
            </div>
          ))}
        </section>
      </div>

      {/* Create Specific Invitation + List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-blue-600" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Nueva invitación segura
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Genera códigos difíciles de adivinar y enlaces directos con caducidad y límite de usos opcionales.
          </p>

          <form onSubmit={handleCreate} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tipo de invitación
              </label>
              <select
                value={inviteType}
                onChange={(e) => {
                  const next = e.target.value as InviteType;
                  setInviteType(next);
                  if (next === 'CLASS') setTargetId(manageableClasses[0]?.id || '');
                  else if (next === 'GROUP') setTargetId(manageableGroups[0]?.id || '');
                  else setTargetId('');
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="FRIEND">Invitación de amistad</option>
                <option value="CLASS" disabled={manageableClasses.length === 0}>
                  Invitación a una clase ({manageableClasses.length})
                </option>
                <option value="GROUP" disabled={manageableGroups.length === 0}>
                  Invitación a un grupo ({manageableGroups.length})
                </option>
                <option value="REFERRAL">Enlace de recomendación</option>
              </select>
            </div>

            {inviteType === 'CLASS' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Clase
                </label>
                <select
                  required
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {manageableClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {inviteType === 'GROUP' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Grupo de estudio
                </label>
                <select
                  required
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {manageableGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Caduca en (días)
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(e.target.value)}
                  placeholder="Sin caducidad"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Usos máximos
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={maxUses}
                  onChange={(e) => setMaxUses(e.target.value)}
                  placeholder="Ilimitado"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nota identificativa interna (opcional)
              </label>
              <input
                type="text"
                maxLength={140}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej. Grupo laboratorio martes"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={creating || ((inviteType === 'CLASS' || inviteType === 'GROUP') && !targetId)}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>{creating ? 'Generando...' : 'Generar invitación segura'}</span>
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-500" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Invitaciones creadas ({invitations.length})
              </h3>
            </div>
          </div>

          {invitations.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Todavía no has creado invitaciones adicionales.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {invitations.map((inv) => {
                const inviteUrl = `${window.location.origin}/?invite=${encodeURIComponent(
                  inv.token
                )}`;
                const isActive = inv.status === 'ACTIVE';
                return (
                  <div key={inv.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {inv.inviteType === 'CLASS'
                            ? `Clase: ${inv.targetName || 'Clase'}`
                            : inv.inviteType === 'GROUP'
                            ? `Grupo: ${inv.targetName || 'Grupo'}`
                            : inv.inviteType === 'FRIEND'
                            ? 'Amistad'
                            : 'Referido personal'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-medium ${
                            inv.status === 'ACTIVE'
                              ? 'text-emerald-600'
                              : inv.status === 'REVOKED'
                              ? 'text-red-600'
                              : 'text-amber-600'
                          }`}
                        >
                          {inv.status === 'ACTIVE'
                            ? 'Activa'
                            : inv.status === 'REVOKED'
                            ? 'Revocada'
                            : inv.status === 'EXPIRED'
                            ? 'Caducada'
                            : 'Agotada'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {inv.code} · Usos: {inv.useCount}
                        {inv.maxUses ? ` / ${inv.maxUses}` : ''}
                        {inv.expiresAt
                          ? ` · Caduca ${new Date(inv.expiresAt).toLocaleDateString('es-ES')}`
                          : ''}
                      </p>
                      {inv.note && <p className="text-xs text-slate-400">{inv.note}</p>}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isActive && (
                        <>
                          <button
                            type="button"
                            onClick={() => copyText(inviteUrl, `link-${inv.id}`, 'Enlace directo')}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                            title="Copiar enlace directo"
                          >
                            {copiedId === `link-${inv.id}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Link2 className="w-3.5 h-3.5" />
                            )}
                            <span>Enlace</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => copyText(inv.code, `code-${inv.id}`, 'Código')}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                            title="Copiar código"
                          >
                            {copiedId === `code-${inv.id}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>Código</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevoke(inv.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                            title="Revocar invitación"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
