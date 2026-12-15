import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Crown,
  Info,
  KeyRound,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Undo2,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { CreatorBadge } from '../../components/creator/CreatorBadge.tsx';
import { CreatorHubView } from './CreatorHubView.tsx';
import type { CreatorRankDefinition } from '../../services/creator/ranks.ts';

interface CreatorApplicationRow {
  id: string;
  creatorName: string;
  applicantUsername: string;
  contactEmail: string;
  socialLinksJson: Array<{ platform: string; url: string; handle?: string }>;
  contentTopic: string;
  bio: string;
  approxAudience: string;
  collaborationProposal: string;
  status: 'PENDING' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'SUSPENDED';
  publicFeedback: string;
  submittedAt: string;
  reviewedAt: string | null;
}

interface PendingInviteRow {
  id: string;
  code: string;
  token: string;
  inviteTargetType: string;
  invitedName: string;
  note: string;
  expiresAt: string | null;
  createdAt: string;
}

interface CreatorMePayload {
  ranks: CreatorRankDefinition[];
  termsVersion: string;
  termsSummary: string;
  membership: {
    userId: string;
    rank: string;
    status: 'ACTIVE' | 'SUSPENDED' | 'ENDED';
    promoCode: string;
    shareToken: string;
    joinedAt: string;
    suspensionReason: string;
  } | null;
  applications: CreatorApplicationRow[];
  activeApplication: CreatorApplicationRow | null;
  pendingInvitations: PendingInviteRow[];
}

const APP_STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  PENDING: {
    label: 'Pendiente',
    cls: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  IN_REVIEW: {
    label: 'En revisión',
    cls: 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  },
  APPROVED: {
    label: 'Aprobada',
    cls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  REJECTED: {
    label: 'Rechazada',
    cls: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  },
  WITHDRAWN: {
    label: 'Retirada',
    cls: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  },
  SUSPENDED: {
    label: 'Suspendida',
    cls: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  },
};

export function CreatorProgramPage({
  pendingCreatorInvite,
  onConsumedInvite,
}: {
  pendingCreatorInvite?: string | null;
  onConsumedInvite?: () => void;
}) {
  const { profile, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [data, setData] = useState<CreatorMePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [showOverviewEvenWhenActive, setShowOverviewEvenWhenActive] = useState(false);

  // Application form
  const [creatorName, setCreatorName] = useState(profile?.displayName || '');
  const [contactEmail, setContactEmail] = useState(profile?.email || '');
  const [contentTopic, setContentTopic] = useState('');
  const [bio, setBio] = useState(profile?.bio || '');
  const [approxAudience, setApproxAudience] = useState('');
  const [collaborationProposal, setCollaborationProposal] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [socialLinks, setSocialLinks] = useState<
    Array<{ platform: string; url: string; handle: string }>
  >([{ platform: 'TikTok / YouTube / Instagram', url: '', handle: '' }]);
  const [submitting, setSubmitting] = useState(false);

  // Manual invite code redemption
  const [inviteInput, setInviteInput] = useState(pendingCreatorInvite || '');
  const [acceptingInvite, setAcceptingInvite] = useState(false);

  const loadState = useCallback(async () => {
    try {
      const res = await apiFetch<CreatorMePayload>('/api/creator/me');
      setData(res);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo cargar el Creator Program.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  useEffect(() => {
    if (pendingCreatorInvite) {
      setInviteInput(pendingCreatorInvite);
    }
  }, [pendingCreatorInvite]);

  const handleAddSocialRow = () => {
    if (socialLinks.length >= 6) return;
    setSocialLinks((prev) => [...prev, { platform: 'YouTube', url: '', handle: '' }]);
  };

  const handleRemoveSocialRow = (idx: number) => {
    setSocialLinks((prev) => prev.filter((_, i) => i !== idx));
  };

  const submitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch('/api/creator/applications', {
        method: 'POST',
        body: JSON.stringify({
          creatorName: creatorName.trim(),
          contactEmail: contactEmail.trim(),
          contentTopic: contentTopic.trim(),
          bio: bio.trim(),
          approxAudience: approxAudience.trim(),
          collaborationProposal: collaborationProposal.trim(),
          termsAccepted,
          socialLinks: socialLinks.filter((s) => s.url.trim() || s.handle.trim()),
        }),
      });
      showToast('Solicitud enviada correctamente al equipo de MyStudent.', 'success');
      await loadState();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo enviar la solicitud.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const withdrawApplication = async (appId: string) => {
    try {
      await apiFetch(`/api/creator/applications/${appId}`, { method: 'DELETE' });
      showToast('Solicitud retirada.', 'info');
      await loadState();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo retirar la solicitud.', 'error');
    }
  };

  const redeemInvite = async (codeOrToken: string) => {
    if (!codeOrToken.trim()) return;
    if (!termsAccepted) {
      showToast('Marca primero la aceptación de las condiciones del programa.', 'error');
      return;
    }
    setAcceptingInvite(true);
    try {
      const res = await apiFetch<{ message?: string }>('/api/creator/invitations/accept', {
        method: 'POST',
        body: JSON.stringify({
          codeOrToken: codeOrToken.trim(),
          creatorName: creatorName.trim() || profile?.displayName,
          contentTopic: contentTopic.trim() || 'Educación y estudio',
          bio: bio.trim() || profile?.bio || 'Creador invitado al programa oficial.',
          collaborationProposal:
            collaborationProposal.trim() || 'Colaboración iniciada mediante invitación administrativa.',
          termsAccepted: true,
        }),
      });
      showToast(res.message || 'Invitación verificada y enviada a aprobación final.', 'success');
      setInviteInput('');
      onConsumedInvite?.();
      await Promise.all([loadState(), refreshProfile()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo procesar la invitación.', 'error');
    } finally {
      setAcceptingInvite(false);
    }
  };

  if (loading) {
    return <LoadingState rows={4} variant="workspace" label="Cargando MyStudent Creator Program..." />;
  }

  if (data?.membership?.status === 'ACTIVE' && !showOverviewEvenWhenActive) {
    return <CreatorHubView onOpenProgramInfo={() => setShowOverviewEvenWhenActive(true)} />;
  }

  const isUnder14 = Boolean(profile?.under14AccessLocked);
  const isSuspended = data?.membership?.status === 'SUSPENDED';
  const isEnded = data?.membership?.status === 'ENDED';
  const activeApp = data?.activeApplication;

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="ms-surface rounded-3xl p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-xl bg-blue-50/90 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800/60 px-3 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Programa oficial de creadores y divulgadores</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
              MyStudent Creator Program
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Colabora creando recursos educativos, métodos de estudio, directos y eventos en comunidad. No exigimos un mínimo universal de seguidores: valoramos la calidad, constancia e impacto real en otros estudiantes.
            </p>
          </div>

          {data?.membership?.status === 'ACTIVE' && (
            <button
              type="button"
              onClick={() => setShowOverviewEvenWhenActive(false)}
              className="liquid-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Volver a mi Creator Hub</span>
            </button>
          )}
        </div>
      </section>

      {/* Suspended / Ended Status Notice */}
      {isSuspended && (
        <div className="rounded-3xl border border-rose-200 dark:border-rose-900 bg-rose-50/85 dark:bg-rose-950/35 p-5 flex items-start gap-3 text-xs text-rose-900 dark:text-rose-200">
          <ShieldAlert className="w-5 h-5 shrink-0 text-rose-600" />
          <div className="space-y-1">
            <p className="font-bold text-sm">Tu colaboración está suspendida temporalmente</p>
            <p>
              {data?.membership?.suspensionReason ||
                'Tu acceso al Creator Hub e insignia se encuentra desactivado mientras se revisa tu colaboración.'}
            </p>
          </div>
        </div>
      )}

      {isEnded && (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-5 flex items-start gap-3 text-xs text-slate-700 dark:text-slate-300">
          <Info className="w-5 h-5 shrink-0 text-slate-500" />
          <div className="space-y-1">
            <p className="font-bold text-sm">Colaboración anterior finalizada</p>
            <p>
              Tu etapa anterior en el Creator Program finalizó. Si deseas volver a colaborar, puedes enviar una nueva solicitud más abajo.
            </p>
          </div>
        </div>
      )}

      {/* 3 Centralized Ranks */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {(data?.ranks || []).map((rank) => {
          const Icon =
            rank.key === 'CREATOR_PARTNER'
              ? Crown
              : rank.key === 'CREATOR_PLUS'
              ? Sparkles
              : Award;
          return (
            <div key={rank.key} className="ms-surface rounded-3xl p-5 space-y-4 flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <CreatorBadge rank={rank.key} size="md" interactive={false} />
                <Icon className={`w-5 h-5 ${rank.visualTheme.iconTone}`} />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {rank.name}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">{rank.description}</p>
              </div>
              <ul className="space-y-1.5 flex-1">
                {rank.perks.map((perk) => (
                  <li key={perk} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <span>{perk}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>

      {/* Pending Invitations or Active Application */}
      {!data?.membership?.status || isEnded ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Application Form OR Active Application Status */}
          <div className="lg:col-span-2 ms-surface rounded-3xl p-5 sm:p-6 space-y-5">
            {isUnder14 ? (
              <div className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-5 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <div>
                  <p className="font-bold">Protección de menores activa</p>
                  <p className="mt-1">
                    Las cuentas menores de 14 años tienen restringida la participación en programas públicos de creadores o promoción.
                  </p>
                </div>
              </div>
            ) : activeApp ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      Estado de tu solicitud
                    </h2>
                    <p className="text-xs text-slate-500">
                      Enviada el {new Date(activeApp.submittedAt).toLocaleString('es-ES')}
                    </p>
                  </div>
                  <span
                    className={`rounded-xl border px-3 py-1 text-xs font-semibold ${
                      APP_STATUS_BADGES[activeApp.status]?.cls || ''
                    }`}
                  >
                    {APP_STATUS_BADGES[activeApp.status]?.label || activeApp.status}
                  </span>
                </div>

                <div className="rounded-2xl ms-surface-inset p-4 space-y-2 text-xs">
                  <p>
                    <strong>Nombre de creador:</strong>{' '}
                    <span className="notranslate" translate="no">{activeApp.creatorName}</span>
                  </p>
                  <p>
                    <strong>Temática:</strong>{' '}
                    <span className="notranslate" translate="no">{activeApp.contentTopic}</span>
                  </p>
                  <p>
                    <strong>Propuesta:</strong>{' '}
                    <span className="notranslate" translate="no">{activeApp.collaborationProposal}</span>
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 pt-2">
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-blue-600" />
                    <span>Recibirás una notificación en cuanto el equipo revise tu candidatura.</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => withdrawApplication(activeApp.id)}
                    className="rounded-xl border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    Retirar solicitud
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={submitApplication} className="space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Solicitar acceso al Creator Program
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Cuéntanos qué tipo de contenido compartes y cómo te gustaría colaborar en MyStudent.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nombre del creador *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={creatorName}
                      onChange={(e) => setCreatorName(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Usuario de MyStudent
                    </label>
                    <input
                      type="text"
                      disabled
                      value={profile?.username ? `@${profile.username}` : profile?.displayName || ''}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 px-3 py-2 text-slate-500 notranslate"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {profile?.ageTier !== 'TEEN_14_17' && (
                    <div>
                      <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Correo de contacto asociado
                      </label>
                      <input
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Temática del contenido *
                    </label>
                    <input
                      type="text"
                      required
                      value={contentTopic}
                      onChange={(e) => setContentTopic(e.target.value)}
                      placeholder="Ej. Técnicas de estudio, Bachillerato, Universidad..."
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                    />
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <label className="font-medium text-slate-700 dark:text-slate-300">
                      Redes sociales y enlaces públicos
                    </label>
                    {socialLinks.length < 6 && (
                      <button
                        type="button"
                        onClick={handleAddSocialRow}
                        className="text-blue-600 font-semibold inline-flex items-center gap-1 hover:underline"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Añadir enlace
                      </button>
                    )}
                  </div>
                  {socialLinks.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-7 gap-2 items-center">
                      <input
                        type="text"
                        placeholder="Plataforma"
                        value={row.platform}
                        onChange={(e) =>
                          setSocialLinks((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, platform: e.target.value } : item
                            )
                          )
                        }
                        className="sm:col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                      />
                      <input
                        type="url"
                        placeholder="https://..."
                        value={row.url}
                        onChange={(e) =>
                          setSocialLinks((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, url: e.target.value } : item
                            )
                          )
                        }
                        className="sm:col-span-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                      />
                      <div className="sm:col-span-2 flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="@usuario"
                          value={row.handle}
                          onChange={(e) =>
                            setSocialLinks((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, handle: e.target.value } : item
                              )
                            )
                          }
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                        />
                        {socialLinks.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSocialRow(idx)}
                            className="p-2 text-slate-400 hover:text-rose-600"
                            aria-label="Eliminar enlace"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="text-xs">
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Audiencia aproximada (opcional, sin mínimo requerido)
                  </label>
                  <input
                    type="text"
                    value={approxAudience}
                    onChange={(e) => setApproxAudience(e.target.value)}
                    placeholder="Ej. 500 seguidores, comunidad universitaria local, canal recién iniciado..."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>

                <div className="text-xs">
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Descripción como creador *
                  </label>
                  <textarea
                    required
                    minLength={15}
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Qué haces, a qué público ayudas y qué estilo tiene tu contenido..."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>

                <div className="text-xs">
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Propuesta de colaboración con MyStudent *
                  </label>
                  <textarea
                    required
                    minLength={15}
                    rows={3}
                    value={collaborationProposal}
                    onChange={(e) => setCollaborationProposal(e.target.value)}
                    placeholder="Ej. Guías semanales de organización, eventos Pomodoro en directo, retos de apuntes..."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>

                <label className="flex items-start gap-2.5 rounded-2xl ms-surface-inset p-3.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>
                    Acepto las condiciones del MyStudent Creator Program ({data?.termsVersion}):{' '}
                    <span className="text-slate-500 dark:text-slate-400">
                      {data?.termsSummary}
                    </span>
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="liquid-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'Enviando solicitud...' : 'Enviar solicitud al equipo'}</span>
                </button>
              </form>
            )}
          </div>

          {/* Right: Admin Invitations & Previous Application History */}
          <div className="space-y-4">
            <div className="ms-surface rounded-3xl p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-blue-600" />
                <span>¿Tienes una invitación oficial?</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Introduce tu código o token de invitación administrativa. Tras validar tu cuenta, pasará a aprobación final del equipo.
              </p>

              {(data?.pendingInvitations || []).map((inv) => (
                <div key={inv.id} className="rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50/75 dark:bg-blue-950/35 p-3 space-y-2 text-xs">
                  <p className="font-semibold text-blue-900 dark:text-blue-200">
                    Invitación directa ({inv.code})
                  </p>
                  {inv.note && <p className="text-slate-600 dark:text-slate-300">{inv.note}</p>}
                  <button
                    type="button"
                    disabled={acceptingInvite || isUnder14}
                    onClick={() => redeemInvite(inv.token)}
                    className="liquid-btn-primary w-full rounded-xl px-3 py-2 font-semibold text-xs disabled:opacity-50"
                  >
                    Aceptar y enviar a revisión final
                  </button>
                </div>
              ))}

              <div className="space-y-2">
                <input
                  type="text"
                  value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value)}
                  placeholder="Código CR-XXXX o token"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  disabled={!inviteInput.trim() || acceptingInvite || isUnder14}
                  onClick={() => redeemInvite(inviteInput)}
                  className="w-full rounded-xl border border-blue-300 dark:border-blue-700 bg-blue-50/80 dark:bg-blue-950/40 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 disabled:opacity-50"
                >
                  {acceptingInvite ? 'Validando...' : 'Validar invitación'}
                </button>
              </div>
            </div>

            {(data?.applications || []).length > 0 && (
              <div className="ms-surface rounded-3xl p-5 space-y-3">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Historial de solicitudes
                </h3>
                <div className="space-y-2.5">
                  {data!.applications.map((a) => (
                    <div key={a.id} className="rounded-2xl ms-surface-inset p-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-200 notranslate" translate="no">
                          {a.creatorName}
                        </span>
                        <span
                          className={`rounded-lg border px-2 py-0.5 text-[10px] font-semibold ${
                            APP_STATUS_BADGES[a.status]?.cls || ''
                          }`}
                        >
                          {APP_STATUS_BADGES[a.status]?.label || a.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {new Date(a.submittedAt).toLocaleDateString('es-ES')}
                      </p>
                      {a.publicFeedback && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-1">
                          {a.status === 'REJECTED' && (
                            <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                          )}
                          <span>{a.publicFeedback}</span>
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
