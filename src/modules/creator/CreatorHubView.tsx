import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Info,
  Link2,
  Megaphone,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { CreatorBadge } from '../../components/creator/CreatorBadge.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import type { CreatorRankDefinition, CreatorRankKey } from '../../services/creator/ranks.ts';

type HubTab = 'summary' | 'promotion' | 'events' | 'featured' | 'communications' | 'collaboration';

interface HubEventItem {
  id: string;
  title: string;
  description: string;
  eventType: string;
  category: string;
  location: string;
  startsAt: string;
  endsAt: string | null;
  maxParticipants: number | null;
  status: string;
  reviewNote: string;
  goingCount: number;
  maybeCount: number;
  participantsPreview: string[];
}

interface HubFeaturedItem {
  id: string;
  postId: string;
  pitchNote: string;
  status: string;
  featuredUntil: string | null;
  reviewNote: string;
  createdAt: string;
  postContent: string;
  postImageUrl: string | null;
}

interface HubData {
  membership: {
    userId: string;
    rank: CreatorRankKey;
    status: string;
    promoCode: string;
    shareToken: string;
    termsAcceptedAt: string;
    termsVersion: string;
    acceptedTermsSummary: string;
    joinedAt: string;
  };
  rankDefinition: CreatorRankDefinition;
  promoStats: {
    uniqueVisitsTotal: number;
    totalVisitHits: number;
    attributedSignupsTotal: number;
    completedOnboardingTotal: number;
    conversionRate: number;
    series: Array<{ date: string; label: string; visits: number; signups: number }>;
  };
  rankHistory: Array<{
    id: string;
    previousRank: string | null;
    newRank: string;
    previousStatus: string | null;
    newStatus: string;
    reason: string;
    createdAt: string;
  }>;
  events: HubEventItem[];
  featuredPosts: HubFeaturedItem[];
  eligiblePosts: Array<{
    id: string;
    content: string;
    imageUrl: string | null;
    createdAt: string;
  }>;
  communications: Array<{
    id: string;
    targetAudience: string;
    subject: string;
    body: string;
    commType: string;
    linkPath: string;
    createdAt: string;
  }>;
  suggestions: Array<{
    id: string;
    subject: string;
    message: string;
    status: string;
    adminReply: string;
    repliedAt: string | null;
    createdAt: string;
  }>;
  programTermsSummary: string;
  programTermsVersion: string;
  allRanks: CreatorRankDefinition[];
}

const EVENT_STATUS_LABELS: Record<string, string> = {
  PENDING_APPROVAL: 'Pendiente de aprobación',
  APPROVED: 'Aprobado y publicado',
  REJECTED: 'Rechazado',
  CANCELLED: 'Cancelado',
};

const FEATURED_STATUS_LABELS: Record<string, string> = {
  PENDING: 'En revisión',
  APPROVED: 'Destacado activo',
  REJECTED: 'No seleccionado',
  WITHDRAWN: 'Retirado',
  REMOVED: 'Retirado por equipo',
};

export function CreatorHubView({ onOpenProgramInfo }: { onOpenProgramInfo?: () => void }) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<HubTab>('summary');
  const [hub, setHub] = useState<HubData | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Event modal state
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<HubEventItem | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evDescription, setEvDescription] = useState('');
  const [evType, setEvType] = useState('STUDY_LIVE');
  const [evLocation, setEvLocation] = useState('Online en MyStudent');
  const [evStartsAt, setEvStartsAt] = useState('');
  const [evEndsAt, setEvEndsAt] = useState('');
  const [evMaxParticipants, setEvMaxParticipants] = useState('');
  const [savingEvent, setSavingEvent] = useState(false);

  // Featured post modal state
  const [selectedPostId, setSelectedPostId] = useState('');
  const [pitchNote, setPitchNote] = useState('');
  const [submittingFeatured, setSubmittingFeatured] = useState(false);

  // Team contact / suggestion form
  const [suggSubject, setSuggSubject] = useState('');
  const [suggMessage, setSuggMessage] = useState('');
  const [sendingSugg, setSendingSugg] = useState(false);

  const loadHub = useCallback(async () => {
    try {
      const res = await apiFetch<HubData>('/api/creator/hub');
      setHub(res);
      if (res.eligiblePosts.length > 0 && !selectedPostId) {
        setSelectedPostId(res.eligiblePosts[0].id);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cargar el Creator Hub.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast, selectedPostId]);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://mystudent.app';
  const promoLink = hub ? `${origin}/c/${encodeURIComponent(hub.membership.promoCode)}` : '';

  const copyValue = async (key: string, value: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      showToast(msg, 'success');
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      showToast('No se pudo copiar al portapapeles.', 'error');
    }
  };

  const openCreateEvent = (ev: HubEventItem | null = null) => {
    setEditingEvent(ev);
    setEvTitle(ev?.title || '');
    setEvDescription(ev?.description || '');
    setEvType(ev?.eventType || 'STUDY_LIVE');
    setEvLocation(ev?.location || 'Online en MyStudent');
    setEvStartsAt(ev ? new Date(ev.startsAt).toISOString().slice(0, 16) : '');
    setEvEndsAt(ev?.endsAt ? new Date(ev.endsAt).toISOString().slice(0, 16) : '');
    setEvMaxParticipants(ev?.maxParticipants ? String(ev.maxParticipants) : '');
    setEventModalOpen(true);
  };

  const saveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEvent(true);
    try {
      const payload = {
        title: evTitle.trim(),
        description: evDescription.trim(),
        eventType: evType,
        location: evLocation.trim(),
        startsAt: new Date(evStartsAt).toISOString(),
        endsAt: evEndsAt ? new Date(evEndsAt).toISOString() : null,
        maxParticipants: evMaxParticipants ? Number(evMaxParticipants) : null,
      };
      if (editingEvent) {
        await apiFetch(`/api/creator/hub/events/${editingEvent.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast('Evento actualizado.', 'success');
      } else {
        await apiFetch('/api/creator/hub/events', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Propuesta de evento enviada para aprobación.', 'success');
      }
      setEventModalOpen(false);
      await loadHub();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar el evento.', 'error');
    } finally {
      setSavingEvent(false);
    }
  };

  const cancelEvent = async (eventId: string) => {
    try {
      await apiFetch(`/api/creator/hub/events/${eventId}/cancel`, { method: 'POST' });
      showToast('Evento cancelado.', 'info');
      await loadHub();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cancelar el evento.', 'error');
    }
  };

  const requestFeaturedPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPostId) return;
    setSubmittingFeatured(true);
    try {
      await apiFetch('/api/creator/hub/featured-posts', {
        method: 'POST',
        body: JSON.stringify({ postId: selectedPostId, pitchNote: pitchNote.trim() }),
      });
      setPitchNote('');
      showToast('Solicitud de destacado enviada al equipo.', 'success');
      await loadHub();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo solicitar destacado.', 'error');
    } finally {
      setSubmittingFeatured(false);
    }
  };

  const withdrawFeatured = async (id: string) => {
    try {
      await apiFetch(`/api/creator/hub/featured-posts/${id}`, { method: 'DELETE' });
      showToast('Solicitud retirada.', 'info');
      await loadHub();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo retirar.', 'error');
    }
  };

  const sendSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingSugg(true);
    try {
      await apiFetch('/api/creator/hub/suggestions', {
        method: 'POST',
        body: JSON.stringify({ subject: suggSubject.trim(), message: suggMessage.trim() }),
      });
      setSuggSubject('');
      setSuggMessage('');
      showToast('Mensaje enviado al equipo de MyStudent.', 'success');
      await loadHub();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo enviar el mensaje.', 'error');
    } finally {
      setSendingSugg(false);
    }
  };

  const maxChartVal = useMemo(() => {
    if (!hub) return 1;
    const vals = hub.promoStats.series.flatMap((s) => [s.visits, s.signups]);
    return Math.max(1, ...vals);
  }, [hub]);

  if (loading) {
    return <LoadingState rows={4} variant="workspace" label="Cargando Creator Hub..." />;
  }

  if (!hub) {
    return (
      <EmptyState
        icon={<Award className="w-6 h-6" />}
        title="Creator Hub no disponible"
        description="No hemos encontrado una colaboración activa asociada a tu cuenta."
      />
    );
  }

  const tabs: Array<{ id: HubTab; label: string; icon: React.ReactNode }> = [
    { id: 'summary', label: 'Resumen', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'promotion', label: 'Mi promoción', icon: <Link2 className="w-4 h-4" /> },
    { id: 'events', label: 'Eventos', icon: <Calendar className="w-4 h-4" /> },
    { id: 'featured', label: 'Contenido destacado', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'communications', label: 'Comunicaciones', icon: <Megaphone className="w-4 h-4" /> },
    { id: 'collaboration', label: 'Mi colaboración', icon: <ShieldCheck className="w-4 h-4" /> },
  ];

  const nowMs = Date.now();
  const upcomingEvents = hub.events.filter((e) => new Date(e.startsAt).getTime() >= nowMs && e.status !== 'CANCELLED');
  const pastEvents = hub.events.filter((e) => new Date(e.startsAt).getTime() < nowMs || e.status === 'CANCELLED');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="ms-surface rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
              MyStudent Creator Hub
            </h1>
            <CreatorBadge rank={hub.membership.rank} size="md" />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Estado: <span className="font-semibold text-emerald-600 dark:text-emerald-400">Activo</span> ·
            Miembro desde{' '}
            {new Date(hub.membership.joinedAt).toLocaleDateString('es-ES', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}{' '}
            · Código <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 notranslate" translate="no">{hub.membership.promoCode}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => copyValue('header-link', promoLink, 'Enlace oficial copiado')}
            className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 min-h-[40px] text-xs font-semibold"
          >
            {copiedKey === 'header-link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>Copiar enlace oficial</span>
          </button>
          {onOpenProgramInfo && (
            <button
              type="button"
              onClick={onOpenProgramInfo}
              className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <Info className="w-3.5 h-3.5" />
              <span>Rangos del programa</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation */}
      <nav
        aria-label="Secciones de Creator Hub"
        className="flex items-center gap-1 overflow-x-auto border-b border-[var(--ms-border-subtle)]"
      >
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`relative inline-flex items-center gap-2 px-4 py-3 min-h-[42px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'text-[var(--ms-electric)]'
                  : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
              {active && (
                <span className="pointer-events-none absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-[var(--ms-electric)]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* A. RESUMEN */}
      {tab === 'summary' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="ms-surface rounded-2xl p-4 space-y-1.5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Rango actual</p>
              <div className="pt-0.5">
                <CreatorBadge rank={hub.membership.rank} size="md" />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {hub.rankDefinition.tagline}
              </p>
            </div>
            <div className="ms-surface rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Visitas únicas a tu enlace</p>
              <p className="font-display text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                {hub.promoStats.uniqueVisitsTotal}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {hub.promoStats.totalVisitHits} accesos totales registrados
              </p>
            </div>
            <div className="ms-surface rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Registros atribuidos</p>
              <p className="font-display text-2xl font-bold text-blue-600 dark:text-blue-400 font-mono tabular-nums">
                {hub.promoStats.attributedSignupsTotal}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {hub.promoStats.completedOnboardingTotal} completaron onboarding ({hub.promoStats.conversionRate}%)
              </p>
            </div>
            <div className="ms-surface rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Eventos y destacados</p>
              <p className="font-display text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                {hub.events.filter((e) => e.status === 'APPROVED').length} /{' '}
                {hub.featuredPosts.filter((f) => f.status === 'APPROVED').length}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Eventos aprobados · Destacados activos
              </p>
            </div>
          </div>

          {/* 30d Trend */}
          <div className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-blue-600" />
                  <span>Evolución temporal (últimos 30 días)</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Comparativa real entre visitas deduplicadas a tu enlace y registros verificados.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-sm bg-sky-400" />
                  Visitas únicas
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-sm bg-blue-600" />
                  Registros atribuidos
                </span>
              </div>
            </div>

            <div className="h-36 flex items-end gap-1 pt-2 overflow-x-auto">
              {hub.promoStats.series.map((pt) => {
                const vPct = Math.round((pt.visits / maxChartVal) * 100);
                const sPct = Math.round((pt.signups / maxChartVal) * 100);
                return (
                  <div
                    key={pt.date}
                    title={`${pt.label}: ${pt.visits} visitas, ${pt.signups} registros`}
                    className="flex-1 min-w-[10px] h-full flex items-end justify-center gap-0.5 group"
                  >
                    <div
                      className="w-1.5 rounded-t bg-sky-400/80 dark:bg-sky-500/70 transition-all"
                      style={{ height: `${Math.max(pt.visits > 0 ? 10 : 3, vPct)}%` }}
                    />
                    <div
                      className="w-1.5 rounded-t bg-blue-600 transition-all"
                      style={{ height: `${Math.max(pt.signups > 0 ? 12 : 3, sPct)}%` }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Notices & News */}
          <div className="ms-surface rounded-3xl p-5 sm:p-6 space-y-3">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Avisos del equipo y novedades
            </h2>
            {hub.communications.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No hay comunicados recientes por el momento.
              </p>
            ) : (
              <div className="space-y-2.5">
                {hub.communications.slice(0, 4).map((c) => (
                  <div
                    key={c.id}
                    className="rounded-2xl ms-surface-inset p-3.5 flex flex-wrap items-start justify-between gap-2"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {c.subject}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {c.body}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
                      {new Date(c.createdAt).toLocaleDateString('es-ES')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* B. MI PROMOCIÓN */}
      {tab === 'promotion' && (
        <div className="space-y-6">
          <div className="ms-surface rounded-3xl p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Tu código y enlace de invitación oficial
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Comparte tu enlace oficial o código. Cada visita diaria única se mide de forma anónima sin exponer datos personales ni direcciones IP.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl ms-surface-inset p-4 space-y-2">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                  Código Creator único
                </p>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-lg font-bold text-blue-600 dark:text-blue-400 notranslate" translate="no">
                    {hub.membership.promoCode}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyValue('promo-code', hub.membership.promoCode, 'Código copiado')
                    }
                    className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-white dark:hover:bg-slate-800"
                  >
                    {copiedKey === 'promo-code' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copiar código</span>
                  </button>
                </div>
              </div>

              <div className="rounded-2xl ms-surface-inset p-4 space-y-2">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                  Enlace personalizado de invitación
                </p>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-slate-700 dark:text-slate-300 truncate notranslate" translate="no">
                    {promoLink}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyValue('promo-link', promoLink, 'Enlace copiado')}
                    className="liquid-btn-primary rounded-xl px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                  >
                    {copiedKey === 'promo-link' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copiar</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-blue-200/70 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 p-4 text-xs text-slate-700 dark:text-slate-300 space-y-1">
              <p className="font-semibold text-blue-800 dark:text-blue-200">
                Atribución real y protección de privacidad
              </p>
              <p>
                Las visitas repetidas no inflan tus registros: los registros atribuidos solo cuentan cuentas nuevas únicas tras su alta en MyStudent. Nunca se muestran nombres ni datos privados de otros estudiantes.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* C. EVENTOS */}
      {tab === 'events' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Eventos como creador
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Propón sesiones de estudio, talleres o retos comunitarios. Al aprobarse por administración se publican en Comunidad.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreateEvent(null)}
              className="liquid-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>Proponer evento</span>
            </button>
          </div>

          {hub.events.length === 0 ? (
            <EmptyState
              icon={<Calendar className="w-6 h-6" />}
              title="Aún no has propuesto eventos"
              description="Crea tu primera propuesta de directo de estudio o taller educativo para la comunidad."
            />
          ) : (
            <div className="space-y-6">
              {upcomingEvents.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Próximos y en revisión ({upcomingEvents.length})
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {upcomingEvents.map((ev) => (
                      <div key={ev.id} className="ms-surface rounded-2xl p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-display text-sm font-bold text-slate-900 dark:text-white notranslate" translate="no">
                              {ev.title}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {new Date(ev.startsAt).toLocaleString('es-ES', {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                              })}{' '}
                              · <span className="notranslate" translate="no">{ev.location}</span>
                            </p>
                          </div>
                          <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                            {EVENT_STATUS_LABELS[ev.status] || ev.status}
                          </span>
                        </div>

                        {ev.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 notranslate" translate="no">
                            {ev.description}
                          </p>
                        )}

                        {ev.reviewNote && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 rounded-lg px-2.5 py-1.5">
                            Nota del equipo: {ev.reviewNote}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs">
                          <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 tabular-nums">
                            <Users className="w-3.5 h-3.5 text-blue-600" />
                            {ev.goingCount} confirmados · {ev.maybeCount} interesados
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openCreateEvent(ev)}
                              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              <Edit3 className="w-3 h-3" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => cancelEvent(ev.id)}
                              className="rounded-lg border border-red-200 dark:border-red-900 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>

                        {ev.participantsPreview.length > 0 && (
                          <div className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            Asistentes confirmados (Plus/Partner):{' '}
                            <span className="notranslate" translate="no">
                              {ev.participantsPreview.join(', ')}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {pastEvents.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Historial de eventos ({pastEvents.length})
                  </h3>
                  <div className="space-y-2">
                    {pastEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-2xl ms-surface-inset px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-slate-800 dark:text-slate-200 notranslate" translate="no">
                            {ev.title}
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {new Date(ev.startsAt).toLocaleDateString('es-ES')} · {ev.goingCount} participantes
                          </p>
                        </div>
                        <span className="text-[11px] font-medium text-slate-500">
                          {EVENT_STATUS_LABELS[ev.status] || ev.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* D. CONTENIDO DESTACADO */}
      {tab === 'featured' && (
        <div className="space-y-6">
          <div className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Solicitar publicación destacada
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Elige una publicación tuya con visibilidad Global. Administración decide cuáles se muestran y por cuánto tiempo.
                </p>
              </div>
              <span className="text-xs font-mono text-blue-600 dark:text-blue-400 tabular-nums">
                Cupo mensual: {hub.rankDefinition.capabilities.maxFeaturedPerMonth} solicitudes
              </span>
            </div>

            {hub.eligiblePosts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aún no tienes publicaciones Globales en el muro de Comunidad. Publica primero una nota o consejo educativo con alcance Global para poder solicitar destacarla.
              </p>
            ) : (
              <form onSubmit={requestFeaturedPost} className="space-y-3">
                <Select
                  label="Publicación tuya (alcance Global)"
                  value={selectedPostId}
                  onChange={setSelectedPostId}
                  options={hub.eligiblePosts.map((p) => ({
                    value: p.id,
                    label: `${new Date(p.createdAt).toLocaleDateString('es-ES')} — ${
                      p.content ? p.content.slice(0, 80) : 'Publicación con adjunto'
                    }`,
                  }))}
                />
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    ¿Por qué aporta valor esta publicación? (opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={pitchNote}
                    onChange={(e) => setPitchNote(e.target.value)}
                    placeholder="Ej. Guía paso a paso con técnicas de repaso activo para selectividad..."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingFeatured}
                  className="liquid-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{submittingFeatured ? 'Enviando...' : 'Solicitar destacar publicación'}</span>
                </button>
              </form>
            )}
          </div>

          <div className="ms-surface rounded-3xl p-5 sm:p-6 space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Estado de tus solicitudes ({hub.featuredPosts.length})
            </h3>
            {hub.featuredPosts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Todavía no has enviado solicitudes de contenido destacado.
              </p>
            ) : (
              <div className="space-y-3">
                {hub.featuredPosts.map((fp) => (
                  <div key={fp.id} className="rounded-2xl ms-surface-inset p-4 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="text-xs text-slate-800 dark:text-slate-200 line-clamp-2 notranslate" translate="no">
                        {fp.postContent || 'Publicación multimedia'}
                      </p>
                      <span className="rounded-lg bg-blue-50 dark:bg-blue-950/40 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300 shrink-0">
                        {FEATURED_STATUS_LABELS[fp.status] || fp.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>
                        Solicitada el {new Date(fp.createdAt).toLocaleDateString('es-ES')}
                        {fp.featuredUntil
                          ? ` · Destacada hasta ${new Date(fp.featuredUntil).toLocaleDateString('es-ES')}`
                          : ''}
                      </span>
                      {(fp.status === 'PENDING' || fp.status === 'APPROVED') && (
                        <button
                          type="button"
                          onClick={() => withdrawFeatured(fp.id)}
                          className="text-red-600 hover:underline inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          Retirar solicitud
                        </button>
                      )}
                    </div>
                    {fp.reviewNote && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Nota de revisión: {fp.reviewNote}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* E. COMUNICACIONES */}
      {tab === 'communications' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-3 ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Anuncios oficiales y mensajes del equipo
            </h2>
            {hub.communications.length === 0 ? (
              <EmptyState
                icon={<Megaphone className="w-5 h-5" />}
                title="Sin comunicados nuevos"
                description="Aquí recibirás anuncios oficiales, novedades del programa y avisos del equipo."
              />
            ) : (
              <div className="space-y-3">
                {hub.communications.map((c) => (
                  <div key={c.id} className="rounded-2xl ms-surface-inset p-4 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {c.subject}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                        {new Date(c.createdAt).toLocaleDateString('es-ES')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                      {c.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-2 space-y-4">
            <div className="ms-surface rounded-3xl p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-600" />
                <span>Contacto directo con el equipo</span>
              </h3>
              <form onSubmit={sendSuggestion} className="space-y-3">
                <input
                  type="text"
                  required
                  value={suggSubject}
                  onChange={(e) => setSuggSubject(e.target.value)}
                  placeholder="Asunto (propuesta, duda, colaboración...)"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <textarea
                  required
                  rows={3}
                  value={suggMessage}
                  onChange={(e) => setSuggMessage(e.target.value)}
                  placeholder="Cuéntanos tu sugerencia o solicitud de colaboración..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={sendingSugg}
                  className="liquid-btn-primary w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sendingSugg ? 'Enviando...' : 'Enviar al equipo'}</span>
                </button>
              </form>
            </div>

            {hub.suggestions.length > 0 && (
              <div className="ms-surface rounded-3xl p-5 space-y-3">
                <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-500">
                  Tus consultas y respuestas
                </h3>
                <div className="space-y-2.5">
                  {hub.suggestions.map((s) => (
                    <div key={s.id} className="rounded-xl ms-surface-inset p-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white notranslate" translate="no">
                          {s.subject}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">
                          {s.status === 'REPLIED' ? 'Respondido' : 'Enviado'}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 notranslate" translate="no">
                        {s.message}
                      </p>
                      {s.adminReply && (
                        <div className="rounded-lg bg-blue-50 dark:bg-blue-950/40 p-2 text-blue-900 dark:text-blue-200">
                          <strong>Equipo MyStudent:</strong>{' '}
                          <span className="notranslate" translate="no">{s.adminReply}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* F. MI COLABORACIÓN */}
      {tab === 'collaboration' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Detalles de tu colaboración
              </h2>
              <CreatorBadge rank={hub.membership.rank} size="md" />
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-2xl ms-surface-inset p-3">
                <dt className="text-slate-500">Fecha de ingreso</dt>
                <dd className="font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {new Date(hub.membership.joinedAt).toLocaleDateString('es-ES')}
                </dd>
              </div>
              <div className="rounded-2xl ms-surface-inset p-3">
                <dt className="text-slate-500">Condiciones aceptadas</dt>
                <dd className="font-semibold text-slate-900 dark:text-white mt-0.5 font-mono">
                  {hub.membership.termsVersion}
                </dd>
              </div>
            </dl>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Ventajas desbloqueadas con tu rango ({hub.rankDefinition.name})
              </h3>
              <ul className="space-y-1.5">
                {hub.rankDefinition.perks.map((perk) => (
                  <li key={perk} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{perk}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <p className="font-semibold text-slate-800 dark:text-slate-100">
                Resumen de términos del programa
              </p>
              <p>{hub.membership.acceptedTermsSummary}</p>
            </div>
          </div>

          <div className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Historial de rangos y estado
            </h2>
            {hub.rankHistory.length === 0 ? (
              <p className="text-xs text-slate-500">Sin cambios registrados.</p>
            ) : (
              <div className="space-y-2.5">
                {hub.rankHistory.map((h) => (
                  <div key={h.id} className="rounded-2xl ms-surface-inset p-3.5 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {h.previousRank ? `${h.previousRank} → ` : ''}
                        {h.newRank} ({h.newStatus})
                      </span>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                        {new Date(h.createdAt).toLocaleDateString('es-ES')}
                      </span>
                    </div>
                    {h.reason && (
                      <p className="text-slate-600 dark:text-slate-300">{h.reason}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Event Proposal / Edit Modal */}
      <Modal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title={editingEvent ? 'Editar propuesta de evento' : 'Proponer nuevo evento Creator'}
      >
        <form onSubmit={saveEvent} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Título del evento</label>
            <input
              type="text"
              required
              minLength={4}
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              placeholder="Ej. Sesión Pomodoro grupal de Repaso Final"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Tipo"
              value={evType}
              onChange={setEvType}
              options={[
                { value: 'STUDY_LIVE', label: 'Directo de estudio' },
                { value: 'WORKSHOP', label: 'Taller educativo' },
                { value: 'CHALLENGE', label: 'Reto comunitario' },
                { value: 'MEETUP', label: 'Encuentro / Charla' },
                { value: 'SPECIAL', label: 'Evento especial' },
              ]}
            />
            <div>
              <label className="block font-medium mb-1">Ubicación / Sala</label>
              <input
                type="text"
                required
                value={evLocation}
                onChange={(e) => setEvLocation(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Inicio</label>
              <input
                type="datetime-local"
                required
                value={evStartsAt}
                onChange={(e) => setEvStartsAt(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Fin (opcional)</label>
              <input
                type="datetime-local"
                value={evEndsAt}
                onChange={(e) => setEvEndsAt(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Aforo máximo opcional</label>
            <input
              type="number"
              min={5}
              max={5000}
              value={evMaxParticipants}
              onChange={(e) => setEvMaxParticipants(e.target.value)}
              placeholder="Sin límite"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Descripción</label>
            <textarea
              rows={3}
              value={evDescription}
              onChange={(e) => setEvDescription(e.target.value)}
              placeholder="Temática, dinámicas y qué aprenderán los asistentes..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEventModalOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingEvent}
              className="liquid-btn-primary rounded-xl px-4 py-2 font-semibold disabled:opacity-50"
            >
              {savingEvent ? 'Guardando...' : editingEvent ? 'Guardar cambios' : 'Enviar propuesta'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
