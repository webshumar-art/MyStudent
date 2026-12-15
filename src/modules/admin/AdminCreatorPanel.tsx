import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Eye,
  FileText,
  Megaphone,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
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

type AdminCreatorSubTab =
  | 'overview'
  | 'applications'
  | 'creators'
  | 'events'
  | 'featured'
  | 'communications'
  | 'audit';

interface AdminOverviewData {
  metrics: {
    totalCollaborators: number;
    activeCollaborators: number;
    suspendedCollaborators: number;
    endedCollaborators: number;
    byRank: { CREATOR: number; CREATOR_PLUS: number; CREATOR_PARTNER: number };
    pendingApplications: number;
    totalApplications: number;
    sentInvitations: number;
    pendingInvitations: number;
    totalUniqueVisits: number;
    attributedSignups: number;
    eventsTotal: number;
    pendingEvents: number;
    approvedEvents: number;
    featuredPostsApproved: number;
    pendingFeaturedPosts: number;
  };
  timeSeries: Array<{
    date: string;
    label: string;
    visits: number;
    signups: number;
    applications: number;
  }>;
  ranks: CreatorRankDefinition[];
}

interface AdminApplicationItem {
  id: string;
  userId: string;
  creatorName: string;
  applicantUsername: string;
  contactEmail: string;
  socialLinksJson: Array<{ platform: string; url: string; handle?: string }>;
  contentTopic: string;
  bio: string;
  approxAudience: string;
  collaborationProposal: string;
  status: string;
  internalNotes: string;
  publicFeedback: string;
  submittedAt: string;
  user: {
    id: string;
    displayName: string;
    username: string | null;
    educationLevel: string;
    ageTier: string;
  };
}

interface AdminInvitationItem {
  id: string;
  code: string;
  token: string;
  inviteTargetType: string;
  invitedEmail: string;
  invitedName: string;
  initialRank: string;
  status: string;
  note: string;
  expiresAt: string | null;
  createdAt: string;
  invitedUser: { id: string | null; username: string | null; displayName: string | null } | null;
}

interface AdminCreatorRow {
  userId: string;
  rank: CreatorRankKey;
  status: 'ACTIVE' | 'SUSPENDED' | 'ENDED';
  promoCode: string;
  shareToken: string;
  joinedAt: string;
  internalNotes: string;
  suspensionReason: string;
  user: {
    id: string;
    displayName: string;
    username: string | null;
    email: string;
    educationLevel: string;
  };
  socialLinks: Array<{ platform: string; url: string; handle?: string }>;
  contentTopic: string;
  uniqueVisits: number;
  attributedSignups: number;
}

interface AdminCreatorEventRow {
  id: string;
  creatorUserId: string;
  title: string;
  description: string;
  eventType: string;
  location: string;
  startsAt: string;
  endsAt: string | null;
  status: string;
  reviewNote: string;
  creator: { id: string; displayName: string; username: string | null; creatorRank: string };
}

interface AdminFeaturedRow {
  id: string;
  creatorUserId: string;
  postId: string;
  pitchNote: string;
  status: string;
  priorityBoost: number;
  featuredUntil: string | null;
  reviewNote: string;
  createdAt: string;
  postContent: string;
  postImageUrl: string | null;
  creator: { id: string; displayName: string; username: string | null; creatorRank: string };
}

interface AdminCommRow {
  id: string;
  targetAudience: string;
  subject: string;
  body: string;
  commType: string;
  createdAt: string;
}

interface AdminSuggestionRow {
  id: string;
  subject: string;
  message: string;
  status: string;
  adminReply: string;
  createdAt: string;
  creator: { id: string; displayName: string; username: string | null };
}

interface AdminAuditRow {
  id: string;
  actorName: string;
  actorUsername: string | null;
  actorRole: string;
  actionType: string;
  entityType: string;
  summary: string;
  changesJson: Record<string, unknown>;
  createdAt: string;
  targetCreator: { id: string; displayName: string; username: string | null } | null;
}

export function AdminCreatorPanel() {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<AdminCreatorSubTab>('overview');
  const [daysWindow, setDaysWindow] = useState<number>(30);
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  // Applications & Invitations
  const [apps, setApps] = useState<AdminApplicationItem[]>([]);
  const [appStatusFilter, setAppStatusFilter] = useState('ALL');
  const [appSearch, setAppSearch] = useState('');
  const [invites, setInvites] = useState<AdminInvitationItem[]>([]);
  const [selectedApp, setSelectedApp] = useState<AdminApplicationItem | null>(null);
  const [appRankChoice, setAppRankChoice] = useState<CreatorRankKey>('CREATOR');
  const [appPublicFeedback, setAppPublicFeedback] = useState('');
  const [appInternalNotes, setAppInternalNotes] = useState('');

  // Invite modal
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [invTargetType, setInvTargetType] = useState<'EXISTING_USER' | 'EXTERNAL'>('EXISTING_USER');
  const [invUser, setInvUser] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invName, setInvName] = useState('');
  const [invRank, setInvRank] = useState<CreatorRankKey>('CREATOR');
  const [invNote, setInvNote] = useState('');
  const [invExpiresDays, setInvExpiresDays] = useState(14);

  // Creators directory & dossier
  const [creators, setCreators] = useState<AdminCreatorRow[]>([]);
  const [creatorRankFilter, setCreatorRankFilter] = useState('ALL');
  const [creatorStatusFilter, setCreatorStatusFilter] = useState('ALL');
  const [creatorSearch, setCreatorSearch] = useState('');
  const [dossier, setDossier] = useState<{
    membership: AdminCreatorRow;
    profile: {
      displayName: string;
      username: string | null;
      email: string;
      educationLevel: string;
      course: string;
    } | null;
    promoStats: {
      uniqueVisitsTotal: number;
      totalVisitHits: number;
      attributedSignupsTotal: number;
      completedOnboardingTotal: number;
    };
    rankHistory: Array<{
      id: string;
      previousRank: string | null;
      newRank: string;
      newStatus: string;
      reason: string;
      createdAt: string;
    }>;
  } | null>(null);
  const [editCodeInput, setEditCodeInput] = useState('');
  const [dossierNotesInput, setDossierNotesInput] = useState('');
  const [confirmCreatorAction, setConfirmCreatorAction] = useState<{
    userId: string;
    displayName: string;
    type: 'RANK' | 'STATUS' | 'ROTATE_LINK';
    nextRank?: CreatorRankKey;
    nextStatus?: 'ACTIVE' | 'SUSPENDED' | 'ENDED';
    reason: string;
  } | null>(null);

  // Events & Featured
  const [creatorEventsList, setCreatorEventsList] = useState<AdminCreatorEventRow[]>([]);
  const [featuredList, setFeaturedList] = useState<AdminFeaturedRow[]>([]);
  const [featuredDurationDays, setFeaturedDurationDays] = useState<Record<string, number>>({});

  // Communications & Audit
  const [commsList, setCommsList] = useState<AdminCommRow[]>([]);
  const [suggestionsList, setSuggestionsList] = useState<AdminSuggestionRow[]>([]);
  const [commAudience, setCommAudience] = useState<string>('ALL');
  const [commSelectedIds, setCommSelectedIds] = useState<string[]>([]);
  const [commSubject, setCommSubject] = useState('');
  const [commBody, setCommBody] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [auditLogs, setAuditLogs] = useState<AdminAuditRow[]>([]);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiFetch<AdminOverviewData>(`/api/admin/creator/overview?days=${daysWindow}`);
      setOverview(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error cargando analítica Creator.', 'error');
    } finally {
      setLoading(false);
    }
  }, [daysWindow, showToast]);

  const loadApplicationsAndInvites = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (appStatusFilter !== 'ALL') qs.set('status', appStatusFilter);
      if (appSearch.trim()) qs.set('q', appSearch.trim());
      const [appRes, invRes] = await Promise.all([
        apiFetch<{ applications: AdminApplicationItem[] }>(
          `/api/admin/creator/applications?${qs.toString()}`
        ),
        apiFetch<{ invitations: AdminInvitationItem[] }>('/api/admin/creator/invitations'),
      ]);
      setApps(appRes.applications);
      setInvites(invRes.invitations);
    } catch {
      showToast('No se pudieron cargar las solicitudes e invitaciones.', 'error');
    }
  }, [appStatusFilter, appSearch, showToast]);

  const loadCreators = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (creatorRankFilter !== 'ALL') qs.set('rank', creatorRankFilter);
      if (creatorStatusFilter !== 'ALL') qs.set('status', creatorStatusFilter);
      if (creatorSearch.trim()) qs.set('q', creatorSearch.trim());
      const res = await apiFetch<{ creators: AdminCreatorRow[] }>(
        `/api/admin/creator/creators?${qs.toString()}`
      );
      setCreators(res.creators);
    } catch {
      showToast('No se pudo cargar el directorio de creadores.', 'error');
    }
  }, [creatorRankFilter, creatorStatusFilter, creatorSearch, showToast]);

  const loadEvents = useCallback(async () => {
    try {
      const res = await apiFetch<{ events: AdminCreatorEventRow[] }>('/api/admin/creator/events');
      setCreatorEventsList(res.events);
    } catch {
      showToast('No se pudieron cargar los eventos de creadores.', 'error');
    }
  }, [showToast]);

  const loadFeatured = useCallback(async () => {
    try {
      const res = await apiFetch<{ featuredPosts: AdminFeaturedRow[] }>(
        '/api/admin/creator/featured-posts'
      );
      setFeaturedList(res.featuredPosts);
    } catch {
      showToast('No se pudieron cargar las publicaciones destacadas.', 'error');
    }
  }, [showToast]);

  const loadCommunications = useCallback(async () => {
    try {
      const res = await apiFetch<{
        communications: AdminCommRow[];
        suggestions: AdminSuggestionRow[];
      }>('/api/admin/creator/communications');
      setCommsList(res.communications);
      setSuggestionsList(res.suggestions);
      if (creators.length === 0) void loadCreators();
    } catch {
      showToast('No se pudieron cargar las comunicaciones.', 'error');
    }
  }, [creators.length, loadCreators, showToast]);

  const loadAudit = useCallback(async () => {
    try {
      const res = await apiFetch<{ logs: AdminAuditRow[] }>('/api/admin/creator/audit');
      setAuditLogs(res.logs);
    } catch {
      showToast('No se pudo cargar la auditoría Creator.', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (subTab === 'applications') void loadApplicationsAndInvites();
    if (subTab === 'creators') void loadCreators();
    if (subTab === 'events') void loadEvents();
    if (subTab === 'featured') void loadFeatured();
    if (subTab === 'communications') void loadCommunications();
    if (subTab === 'audit') void loadAudit();
  }, [
    subTab,
    loadApplicationsAndInvites,
    loadCreators,
    loadEvents,
    loadFeatured,
    loadCommunications,
    loadAudit,
  ]);

  const openAppDetail = (app: AdminApplicationItem) => {
    setSelectedApp(app);
    setAppRankChoice('CREATOR');
    setAppPublicFeedback(app.publicFeedback || '');
    setAppInternalNotes(app.internalNotes || '');
  };

  const approveApplication = async () => {
    if (!selectedApp) return;
    try {
      await apiFetch(`/api/admin/creator/applications/${selectedApp.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          rank: appRankChoice,
          publicFeedback: appPublicFeedback.trim(),
          internalNotes: appInternalNotes.trim(),
        }),
      });
      showToast(`Solicitud de ${selectedApp.creatorName} aprobada.`, 'success');
      setSelectedApp(null);
      void loadApplicationsAndInvites();
      void loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo aprobar.', 'error');
    }
  };

  const rejectApplication = async () => {
    if (!selectedApp) return;
    try {
      await apiFetch(`/api/admin/creator/applications/${selectedApp.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({
          publicFeedback:
            appPublicFeedback.trim() || 'Tu solicitud no ha sido aprobada en esta ocasión.',
          internalNotes: appInternalNotes.trim(),
        }),
      });
      showToast('Solicitud rechazada.', 'info');
      setSelectedApp(null);
      void loadApplicationsAndInvites();
      void loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo rechazar.', 'error');
    }
  };

  const saveAppReviewNotes = async () => {
    if (!selectedApp) return;
    try {
      await apiFetch(`/api/admin/creator/applications/${selectedApp.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: selectedApp.status === 'PENDING' ? 'IN_REVIEW' : selectedApp.status,
          internalNotes: appInternalNotes.trim(),
          publicFeedback: appPublicFeedback.trim(),
        }),
      });
      showToast('Notas de revisión guardadas.', 'success');
      void loadApplicationsAndInvites();
    } catch {
      showToast('No se pudieron guardar las notas.', 'error');
    }
  };

  const createInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/creator/invitations', {
        method: 'POST',
        body: JSON.stringify({
          inviteTargetType: invTargetType,
          invitedUser: invTargetType === 'EXISTING_USER' ? invUser.trim() : undefined,
          invitedEmail: invTargetType === 'EXTERNAL' ? invEmail.trim() : undefined,
          invitedName: invName.trim(),
          initialRank: invRank,
          note: invNote.trim(),
          expiresInDays: invExpiresDays,
        }),
      });
      showToast('Invitación generada correctamente.', 'success');
      setInviteModalOpen(false);
      setInvUser('');
      setInvEmail('');
      setInvName('');
      setInvNote('');
      void loadApplicationsAndInvites();
      void loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la invitación.', 'error');
    }
  };

  const revokeInvitation = async (id: string) => {
    try {
      await apiFetch(`/api/admin/creator/invitations/${id}/revoke`, { method: 'PATCH' });
      showToast('Invitación revocada.', 'info');
      void loadApplicationsAndInvites();
    } catch {
      showToast('No se pudo revocar la invitación.', 'error');
    }
  };

  const openDossier = async (userId: string) => {
    try {
      const res = await apiFetch<NonNullable<typeof dossier>>(
        `/api/admin/creator/creators/${userId}`
      );
      setDossier(res);
      setEditCodeInput(res.membership.promoCode);
      setDossierNotesInput(res.membership.internalNotes || '');
    } catch {
      showToast('No se pudo cargar la ficha del creador.', 'error');
    }
  };

  const executeConfirmedCreatorAction = async () => {
    if (!confirmCreatorAction) return;
    try {
      if (confirmCreatorAction.type === 'RANK' && confirmCreatorAction.nextRank) {
        await apiFetch(`/api/admin/creator/creators/${confirmCreatorAction.userId}/rank`, {
          method: 'PATCH',
          body: JSON.stringify({
            rank: confirmCreatorAction.nextRank,
            reason: confirmCreatorAction.reason.trim(),
          }),
        });
        showToast('Rango actualizado.', 'success');
      } else if (confirmCreatorAction.type === 'STATUS' && confirmCreatorAction.nextStatus) {
        await apiFetch(`/api/admin/creator/creators/${confirmCreatorAction.userId}/status`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: confirmCreatorAction.nextStatus,
            reason: confirmCreatorAction.reason.trim(),
          }),
        });
        showToast('Estado actualizado.', 'success');
      } else if (confirmCreatorAction.type === 'ROTATE_LINK') {
        await apiFetch(`/api/admin/creator/creators/${confirmCreatorAction.userId}/code`, {
          method: 'PATCH',
          body: JSON.stringify({ rotateToken: true }),
        });
        showToast('Enlace anterior revocado y token regenerado.', 'success');
      }
      const uid = confirmCreatorAction.userId;
      setConfirmCreatorAction(null);
      void loadCreators();
      void loadOverview();
      if (dossier?.membership.userId === uid) void openDossier(uid);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Acción fallida.', 'error');
    }
  };

  const saveDossierCodeAndNotes = async () => {
    if (!dossier) return;
    try {
      await Promise.all([
        apiFetch(`/api/admin/creator/creators/${dossier.membership.userId}/code`, {
          method: 'PATCH',
          body: JSON.stringify({ promoCode: editCodeInput.trim() }),
        }),
        apiFetch(`/api/admin/creator/creators/${dossier.membership.userId}/notes`, {
          method: 'PATCH',
          body: JSON.stringify({ internalNotes: dossierNotesInput }),
        }),
      ]);
      showToast('Código y notas internas actualizadas.', 'success');
      void openDossier(dossier.membership.userId);
      void loadCreators();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar.', 'error');
    }
  };

  const moderateEvent = async (
    eventId: string,
    action: 'approve' | 'reject' | 'cancel',
    reviewNote = ''
  ) => {
    try {
      await apiFetch(`/api/admin/creator/events/${eventId}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ reviewNote }),
      });
      showToast('Evento actualizado.', 'success');
      void loadEvents();
      void loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error moderando evento.', 'error');
    }
  };

  const moderateFeatured = async (
    id: string,
    action: 'approve' | 'reject' | 'remove',
    durationDays = 7
  ) => {
    try {
      await apiFetch(`/api/admin/creator/featured-posts/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ durationDays }),
      });
      showToast('Contenido destacado actualizado.', 'success');
      void loadFeatured();
      void loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error moderando destacado.', 'error');
    }
  };

  const sendTargetedCommunication = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ recipientsCount: number }>('/api/admin/creator/communications', {
        method: 'POST',
        body: JSON.stringify({
          targetAudience: commAudience,
          targetUserIds: commAudience === 'SELECTED' ? commSelectedIds : [],
          subject: commSubject.trim(),
          body: commBody.trim(),
        }),
      });
      showToast(`Comunicado enviado a ${res.recipientsCount} creadores.`, 'success');
      setCommSubject('');
      setCommBody('');
      void loadCommunications();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo enviar el comunicado.', 'error');
    }
  };

  const replySuggestion = async (id: string) => {
    const reply = (replyDrafts[id] || '').trim();
    if (!reply) return;
    try {
      await apiFetch(`/api/admin/creator/suggestions/${id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ adminReply: reply }),
      });
      setReplyDrafts((prev) => ({ ...prev, [id]: '' }));
      showToast('Respuesta enviada al creador.', 'success');
      void loadCommunications();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo responder.', 'error');
    }
  };

  const maxSeriesVal = useMemo(() => {
    if (!overview) return 1;
    return Math.max(1, ...overview.timeSeries.flatMap((t) => [t.visits, t.signups, t.applications]));
  }, [overview]);

  const subTabs: Array<{ id: AdminCreatorSubTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Dashboard', icon: <TrendingUp className="w-3.5 h-3.5" /> },
    { id: 'applications', label: 'Solicitudes e invitaciones', icon: <ClipboardList className="w-3.5 h-3.5" /> },
    { id: 'creators', label: 'Creadores', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'events', label: 'Eventos', icon: <Calendar className="w-3.5 h-3.5" /> },
    { id: 'featured', label: 'Destacados', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'communications', label: 'Comunicaciones', icon: <Megaphone className="w-3.5 h-3.5" /> },
    { id: 'audit', label: 'Auditoría', icon: <Activity className="w-3.5 h-3.5" /> },
  ];

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  if (loading) {
    return <LoadingState rows={4} variant="workspace" label="Cargando gestión de Creator Program..." />;
  }

  return (
    <div className="space-y-6">
      <div className="ms-surface rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Award className="w-5 h-5 text-blue-600" />
            <span>Creator Management · MyStudent Creator Program</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Supervisión integral de rangos, solicitudes, invitaciones, atribución real, eventos, destacados y auditoría.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setInviteModalOpen(true)}
          className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>Emitir invitación Creator</span>
        </button>
      </div>

      <nav
        className="flex items-center gap-5 overflow-x-auto border-b border-[var(--ms-border-subtle)]"
        role="tablist"
      >
        {subTabs.map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(t.id)}
              className={`relative inline-flex items-center gap-1.5 pb-2.5 pt-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'text-[var(--ms-electric)]'
                  : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
              {active && (
                <span className="pointer-events-none absolute left-0 right-0 -bottom-px h-[2px] rounded-full bg-[var(--ms-electric)]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* A. DASHBOARD */}
      {subTab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="ms-surface rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500">Colaboradores activos</p>
              <p className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {overview.metrics.activeCollaborators}
              </p>
              <p className="text-[11px] text-slate-500">
                {overview.metrics.totalCollaborators} totales · {overview.metrics.suspendedCollaborators} suspendidos
              </p>
            </div>
            <div className="ms-surface rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500">Solicitudes / Invitaciones</p>
              <p className="font-display text-2xl font-bold font-mono tabular-nums text-amber-600">
                {overview.metrics.pendingApplications} / {overview.metrics.pendingInvitations}
              </p>
              <p className="text-[11px] text-slate-500">
                Pendientes de revisar · {overview.metrics.sentInvitations} enviadas
              </p>
            </div>
            <div className="ms-surface rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500">Visitas / Registros atribuidos</p>
              <p className="font-display text-2xl font-bold font-mono tabular-nums text-blue-600">
                {overview.metrics.totalUniqueVisits} / {overview.metrics.attributedSignups}
              </p>
              <p className="text-[11px] text-slate-500">Atribución única verificada</p>
            </div>
            <div className="ms-surface rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500">Eventos / Destacados</p>
              <p className="font-display text-2xl font-bold font-mono tabular-nums text-indigo-600">
                {overview.metrics.approvedEvents} / {overview.metrics.featuredPostsApproved}
              </p>
              <p className="text-[11px] text-slate-500">
                {overview.metrics.pendingEvents} eventos y {overview.metrics.pendingFeaturedPosts} posts por revisar
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 ms-surface rounded-3xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Evolución temporal ({daysWindow} días)
                </h3>
                <div className="flex items-center gap-1">
                  {[7, 14, 30, 90].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDaysWindow(d)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold ${
                        daysWindow === d
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
              </div>
              <div className="h-36 flex items-end gap-1 pt-2 overflow-x-auto">
                {overview.timeSeries.map((pt) => (
                  <div
                    key={pt.date}
                    title={`${pt.label}: ${pt.visits} visitas, ${pt.signups} registros, ${pt.applications} solicitudes`}
                    className="flex-1 min-w-[8px] h-full flex items-end justify-center gap-0.5"
                  >
                    <div
                      className="w-1.5 rounded-t bg-sky-400"
                      style={{ height: `${Math.max(pt.visits > 0 ? 10 : 3, Math.round((pt.visits / maxSeriesVal) * 100))}%` }}
                    />
                    <div
                      className="w-1.5 rounded-t bg-blue-600"
                      style={{ height: `${Math.max(pt.signups > 0 ? 12 : 3, Math.round((pt.signups / maxSeriesVal) * 100))}%` }}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="ms-surface rounded-3xl p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Distribución por rango activo
              </h3>
              <div className="space-y-3 pt-1">
                {(['CREATOR', 'CREATOR_PLUS', 'CREATOR_PARTNER'] as CreatorRankKey[]).map((rk) => (
                  <div key={rk} className="flex items-center justify-between rounded-2xl ms-surface-inset px-3.5 py-2.5">
                    <CreatorBadge rank={rk} size="sm" interactive={false} />
                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                      {overview.metrics.byRank[rk]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* B. SOLICITUDES E INVITACIONES */}
      {subTab === 'applications' && (
        <div className="space-y-6">
          <div className="ms-surface rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Solicitudes al programa ({apps.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={appSearch}
                    onChange={(e) => setAppSearch(e.target.value)}
                    placeholder="Buscar creador o temática..."
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <Select
                  value={appStatusFilter}
                  onChange={setAppStatusFilter}
                  className="min-w-[165px]"
                  options={[
                    { value: 'ALL', label: 'Todos los estados' },
                    { value: 'PENDING', label: 'Pendiente' },
                    { value: 'IN_REVIEW', label: 'En revisión' },
                    { value: 'APPROVED', label: 'Aprobada' },
                    { value: 'REJECTED', label: 'Rechazada' },
                    { value: 'WITHDRAWN', label: 'Retirada' },
                  ]}
                />
              </div>
            </div>

            {apps.length === 0 ? (
              <EmptyState
                icon={<ClipboardList className="w-5 h-5" />}
                title="Sin solicitudes con este filtro"
                description="Cuando los estudiantes envíen solicitudes aparecerán aquí para su revisión."
              />
            ) : (
              <div className="space-y-2.5">
                {apps.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-2xl ms-surface-inset p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white notranslate" translate="no">
                          {a.creatorName}
                        </span>
                        <span className="text-xs text-slate-500 notranslate" translate="no">
                          @{a.user.username || a.user.displayName}
                        </span>
                        <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold">
                          {a.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 truncate notranslate" translate="no">
                        {a.contentTopic} · {a.approxAudience || 'Audiencia no indicada'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openAppDetail(a)}
                      className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 inline-flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Revisar</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Invitations */}
          <div className="ms-surface rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Invitaciones emitidas ({invites.length})
              </h3>
              <button
                type="button"
                onClick={() => setInviteModalOpen(true)}
                className="text-xs font-semibold text-blue-600 hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Nueva invitación
              </button>
            </div>

            {invites.length === 0 ? (
              <p className="text-xs text-slate-500">Todavía no has emitido invitaciones Creator.</p>
            ) : (
              <div className="space-y-2.5">
                {invites.map((inv) => {
                  const link = `${origin}/?creator_invite=${encodeURIComponent(inv.token)}`;
                  return (
                    <div
                      key={inv.id}
                      className="rounded-2xl ms-surface-inset p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900 dark:text-white notranslate" translate="no">
                            {inv.code}
                          </span>
                          <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold">
                            {inv.inviteTargetType} · {inv.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 notranslate" translate="no">
                          {inv.invitedUser?.username
                            ? `@${inv.invitedUser.username}`
                            : inv.invitedName || inv.invitedEmail || 'Destinatario externo'}{' '}
                          · Rango sugerido: {inv.initialRank}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(link);
                            showToast('Enlace de invitación copiado.', 'success');
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 inline-flex items-center gap-1 hover:bg-white dark:hover:bg-slate-800"
                        >
                          <Copy className="w-3 h-3" />
                          Copiar enlace
                        </button>
                        {inv.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => revokeInvitation(inv.id)}
                            className="rounded-lg border border-rose-200 dark:border-rose-800 px-2.5 py-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                          >
                            Revocar
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* C. CREADORES */}
      {subTab === 'creators' && (
        <div className="ms-surface rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Directorio de Creadores ({creators.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={creatorSearch}
                  onChange={(e) => setCreatorSearch(e.target.value)}
                  placeholder="Nombre, @usuario o código..."
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs"
                />
              </div>
              <Select
                value={creatorRankFilter}
                onChange={setCreatorRankFilter}
                className="min-w-[165px]"
                options={[
                  { value: 'ALL', label: 'Todos los rangos' },
                  { value: 'CREATOR', label: 'Creator' },
                  { value: 'CREATOR_PLUS', label: 'Creator Plus' },
                  { value: 'CREATOR_PARTNER', label: 'Creator Partner' },
                ]}
              />
              <Select
                value={creatorStatusFilter}
                onChange={setCreatorStatusFilter}
                className="min-w-[165px]"
                options={[
                  { value: 'ALL', label: 'Todos los estados' },
                  { value: 'ACTIVE', label: 'Activos' },
                  { value: 'SUSPENDED', label: 'Suspendidos' },
                  { value: 'ENDED', label: 'Finalizados' },
                ]}
              />
            </div>
          </div>

          {creators.length === 0 ? (
            <EmptyState
              icon={<Users className="w-5 h-5" />}
              title="No hay creadores con estos filtros"
              description="Aprueba una solicitud o ajusta los filtros de búsqueda."
            />
          ) : (
            <div className="space-y-2.5">
              {creators.map((c) => (
                <div
                  key={c.userId}
                  className="rounded-2xl ms-surface-inset p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900 dark:text-white notranslate" translate="no">
                        {c.user.displayName}
                      </span>
                      <CreatorBadge rank={c.rank} size="xs" interactive={false} />
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                          c.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 tabular-nums">
                      <span className="notranslate" translate="no">@{c.user.username || 'usuario'}</span> · Código{' '}
                      <span className="font-mono font-semibold notranslate" translate="no">{c.promoCode}</span> ·{' '}
                      {c.uniqueVisits} visitas · {c.attributedSignups} registros
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => openDossier(c.userId)}
                    className="liquid-btn-primary rounded-xl px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Abrir ficha</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* D. EVENTOS */}
      {subTab === 'events' && (
        <div className="ms-surface rounded-3xl p-5 space-y-4">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Gestión de eventos Creator ({creatorEventsList.length})
          </h3>
          {creatorEventsList.length === 0 ? (
            <EmptyState
              icon={<Calendar className="w-5 h-5" />}
              title="Sin propuestas de eventos"
              description="Los eventos propuestos desde Creator Hub aparecerán aquí para aprobarse o rechazarse."
            />
          ) : (
            <div className="space-y-3">
              {creatorEventsList.map((ev) => (
                <div key={ev.id} className="rounded-2xl ms-surface-inset p-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-white notranslate" translate="no">
                          {ev.title}
                        </span>
                        <CreatorBadge rank={ev.creator.creatorRank} size="xs" interactive={false} />
                      </div>
                      <p className="text-slate-500">
                        Por @{ev.creator.username || ev.creator.displayName} ·{' '}
                        {new Date(ev.startsAt).toLocaleString('es-ES')} · {ev.location}
                      </p>
                    </div>
                    <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 font-semibold">
                      {ev.status}
                    </span>
                  </div>
                  {ev.description && (
                    <p className="text-slate-600 dark:text-slate-300 notranslate" translate="no">
                      {ev.description}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {ev.status !== 'APPROVED' && ev.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        onClick={() => moderateEvent(ev.id, 'approve')}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Aprobar y publicar
                      </button>
                    )}
                    {ev.status === 'PENDING_APPROVAL' && (
                      <button
                        type="button"
                        onClick={() => moderateEvent(ev.id, 'reject')}
                        className="rounded-lg border border-rose-200 dark:border-rose-800 px-3 py-1.5 font-semibold text-rose-600"
                      >
                        Rechazar
                      </button>
                    )}
                    {ev.status === 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => moderateEvent(ev.id, 'cancel')}
                        className="rounded-lg border border-rose-200 dark:border-rose-800 px-3 py-1.5 font-semibold text-rose-600"
                      >
                        Cancelar evento
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* E. CONTENIDO DESTACADO */}
      {subTab === 'featured' && (
        <div className="ms-surface rounded-3xl p-5 space-y-4">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Moderación de publicaciones destacadas ({featuredList.length})
          </h3>
          {featuredList.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="w-5 h-5" />}
              title="Sin solicitudes de destacados"
              description="Aquí podrás revisar publicaciones globales propuestas por los creadores."
            />
          ) : (
            <div className="space-y-3">
              {featuredList.map((fp) => (
                <div key={fp.id} className="rounded-2xl ms-surface-inset p-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white notranslate" translate="no">
                        {fp.creator.displayName}
                      </span>
                      <CreatorBadge rank={fp.creator.creatorRank} size="xs" interactive={false} />
                    </div>
                    <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 font-semibold">
                      {fp.status} · Boost x{fp.priorityBoost}
                    </span>
                  </div>
                  <p className="rounded-xl bg-white/80 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 text-slate-700 dark:text-slate-200 notranslate" translate="no">
                    {fp.postContent || 'Publicación multimedia'}
                  </p>
                  {fp.pitchNote && (
                    <p className="text-slate-500">
                      <strong>Motivo del creador:</strong>{' '}
                      <span className="notranslate" translate="no">{fp.pitchNote}</span>
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    {fp.status !== 'APPROVED' && (
                      <>
                        <Select
                          value={String(featuredDurationDays[fp.id] || 7)}
                          onChange={(val) =>
                            setFeaturedDurationDays((prev) => ({
                              ...prev,
                              [fp.id]: Number(val),
                            }))
                          }
                          className="min-w-[115px]"
                          options={[
                            { value: '3', label: '3 días' },
                            { value: '7', label: '7 días' },
                            { value: '14', label: '14 días' },
                            { value: '30', label: '30 días' },
                          ]}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            moderateFeatured(fp.id, 'approve', featuredDurationDays[fp.id] || 7)
                          }
                          className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Aprobar destacado
                        </button>
                      </>
                    )}
                    {fp.status === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => moderateFeatured(fp.id, 'reject')}
                        className="rounded-lg border border-rose-200 dark:border-rose-800 px-3 py-1.5 font-semibold text-rose-600"
                      >
                        Rechazar
                      </button>
                    )}
                    {fp.status === 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => moderateFeatured(fp.id, 'remove')}
                        className="rounded-lg border border-rose-200 dark:border-rose-800 px-3 py-1.5 font-semibold text-rose-600"
                      >
                        Retirar de destacados
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* F. COMUNICACIONES Y SUGERENCIAS */}
      {subTab === 'communications' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="ms-surface rounded-3xl p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Enviar comunicado segmentado
            </h3>
            <form onSubmit={sendTargetedCommunication} className="space-y-3 text-xs">
              <Select
                label="Destinatarios"
                value={commAudience}
                onChange={setCommAudience}
                options={[
                  { value: 'ALL', label: 'Todos los creadores activos' },
                  { value: 'CREATOR', label: 'Solo rango Creator' },
                  { value: 'CREATOR_PLUS', label: 'Solo rango Creator Plus' },
                  { value: 'CREATOR_PARTNER', label: 'Solo rango Creator Partner' },
                  { value: 'SELECTED', label: 'Creadores concretos' },
                ]}
              />
              {commAudience === 'SELECTED' && (
                <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5">
                  {creators
                    .filter((c) => c.status === 'ACTIVE')
                    .map((c) => (
                      <label key={c.userId} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={commSelectedIds.includes(c.userId)}
                          onChange={(e) =>
                            setCommSelectedIds((prev) =>
                              e.target.checked
                                ? [...prev, c.userId]
                                : prev.filter((id) => id !== c.userId)
                            )
                          }
                        />
                        <span className="notranslate" translate="no">
                          {c.user.displayName} (@{c.user.username || 'usuario'})
                        </span>
                      </label>
                    ))}
                </div>
              )}
              <input
                type="text"
                required
                value={commSubject}
                onChange={(e) => setCommSubject(e.target.value)}
                placeholder="Asunto del comunicado"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <textarea
                required
                rows={4}
                value={commBody}
                onChange={(e) => setCommBody(e.target.value)}
                placeholder="Mensaje oficial, campaña o aviso importante..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <button
                type="submit"
                className="liquid-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 font-semibold"
              >
                <Send className="w-3.5 h-3.5" />
                Enviar comunicado y notificar
              </button>
            </form>

            {commsList.length > 0 && (
              <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                <p className="text-xs font-semibold text-slate-500">Últimos enviados</p>
                {commsList.slice(0, 5).map((c) => (
                  <div key={c.id} className="rounded-xl ms-surface-inset p-2.5 text-xs">
                    <div className="flex justify-between gap-2 font-semibold">
                      <span>{c.subject}</span>
                      <span className="font-mono text-[10px] text-slate-400">{c.targetAudience}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="ms-surface rounded-3xl p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-blue-600" />
              <span>Sugerencias y mensajes de creadores ({suggestionsList.length})</span>
            </h3>
            {suggestionsList.length === 0 ? (
              <p className="text-xs text-slate-500">Sin mensajes nuevos de creadores.</p>
            ) : (
              <div className="space-y-3">
                {suggestionsList.map((s) => (
                  <div key={s.id} className="rounded-2xl ms-surface-inset p-3.5 space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white notranslate" translate="no">
                        {s.subject}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">{s.status}</span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      De @{s.creator.username || s.creator.displayName}
                    </p>
                    <p className="text-slate-700 dark:text-slate-200 notranslate" translate="no">
                      {s.message}
                    </p>
                    {s.adminReply ? (
                      <p className="rounded-lg bg-blue-50 dark:bg-blue-950/40 p-2 text-blue-900 dark:text-blue-200">
                        Respuesta: {s.adminReply}
                      </p>
                    ) : (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={replyDrafts[s.id] || ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [s.id]: e.target.value }))
                          }
                          placeholder="Responder al creador..."
                          className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                        />
                        <button
                          type="button"
                          onClick={() => replySuggestion(s.id)}
                          className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white"
                        >
                          Responder
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* G. AUDITORÍA */}
      {subTab === 'audit' && (
        <div className="ms-surface rounded-3xl p-5 space-y-4">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            Auditoría del Creator Program ({auditLogs.length})
          </h3>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500">Aún no hay movimientos registrados.</p>
          ) : (
            <div className="space-y-2">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-2xl ms-surface-inset px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {log.actionType} · <span className="font-normal">{log.summary}</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Actor: {log.actorName} ({log.actorRole})
                      {log.targetCreator
                        ? ` · Creador: @${log.targetCreator.username || log.targetCreator.displayName}`
                        : ''}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {new Date(log.createdAt).toLocaleString('es-ES')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Application Review Modal */}
      <Modal
        open={Boolean(selectedApp)}
        onClose={() => setSelectedApp(null)}
        title={`Revisar solicitud · ${selectedApp?.creatorName || ''}`}
      >
        {selectedApp && (
          <div className="space-y-4 text-xs">
            <div className="rounded-2xl ms-surface-inset p-3.5 space-y-1.5">
              <p>
                <strong>Estudiante:</strong> {selectedApp.user.displayName} (@
                {selectedApp.user.username || 'sin usuario'}) · {selectedApp.user.educationLevel}
              </p>
              <p>
                <strong>Temática:</strong>{' '}
                <span className="notranslate" translate="no">{selectedApp.contentTopic}</span>
              </p>
              <p>
                <strong>Descripción:</strong>{' '}
                <span className="notranslate" translate="no">{selectedApp.bio}</span>
              </p>
              <p>
                <strong>Propuesta:</strong>{' '}
                <span className="notranslate" translate="no">{selectedApp.collaborationProposal}</span>
              </p>
              {selectedApp.socialLinksJson.length > 0 && (
                <div className="pt-1">
                  <strong>Redes:</strong>
                  <ul className="list-disc pl-4 space-y-0.5 mt-0.5">
                    {selectedApp.socialLinksJson.map((s, idx) => (
                      <li key={idx} className="notranslate" translate="no">
                        {s.platform}: {s.url || s.handle}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <Select
              label="Rango al aprobar"
              value={appRankChoice}
              onChange={(val) => setAppRankChoice(val as CreatorRankKey)}
              options={[
                { value: 'CREATOR', label: 'Creator (Rango inicial)' },
                { value: 'CREATOR_PLUS', label: 'Creator Plus' },
                { value: 'CREATOR_PARTNER', label: 'Creator Partner' },
              ]}
            />

            <div>
              <label className="block font-medium mb-1">Mensaje público para el solicitante</label>
              <textarea
                rows={2}
                value={appPublicFeedback}
                onChange={(e) => setAppPublicFeedback(e.target.value)}
                placeholder="Visible para el usuario si se aprueba o rechaza..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-medium mb-1">
                Notas internas del equipo (nunca visibles para el creador)
              </label>
              <textarea
                rows={2}
                value={appInternalNotes}
                onChange={(e) => setAppInternalNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={saveAppReviewNotes}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 font-medium"
              >
                Guardar notas / En revisión
              </button>
              <button
                type="button"
                onClick={rejectApplication}
                className="rounded-xl bg-rose-600 px-3.5 py-2 font-semibold text-white"
              >
                Rechazar
              </button>
              <button
                type="button"
                onClick={approveApplication}
                className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white"
              >
                Aprobar creador
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Invite Creation Modal */}
      <Modal
        open={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        title="Emitir invitación al Creator Program"
      >
        <form onSubmit={createInvitation} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setInvTargetType('EXISTING_USER')}
              className={`rounded-xl py-2 font-semibold border ${
                invTargetType === 'EXISTING_USER'
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              Usuario existente
            </button>
            <button
              type="button"
              onClick={() => setInvTargetType('EXTERNAL')}
              className={`rounded-xl py-2 font-semibold border ${
                invTargetType === 'EXTERNAL'
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              Creador externo
            </button>
          </div>

          {invTargetType === 'EXISTING_USER' ? (
            <div>
              <label className="block font-medium mb-1">Nombre de usuario (@username) *</label>
              <input
                type="text"
                required
                value={invUser}
                onChange={(e) => setInvUser(e.target.value)}
                placeholder="@usuario_mystudent"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Nombre del creador *</label>
                <input
                  type="text"
                  required
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Correo electrónico (opcional)</label>
                <input
                  type="email"
                  value={invEmail}
                  onChange={(e) => setInvEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Rango sugerido"
              value={invRank}
              onChange={(val) => setInvRank(val as CreatorRankKey)}
              options={[
                { value: 'CREATOR', label: 'Creator' },
                { value: 'CREATOR_PLUS', label: 'Creator Plus' },
                { value: 'CREATOR_PARTNER', label: 'Creator Partner' },
              ]}
            />
            <div>
              <label className="block font-medium mb-1">Caducidad (días)</label>
              <input
                type="number"
                min={1}
                max={180}
                value={invExpiresDays}
                onChange={(e) => setInvExpiresDays(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
          </div>

          <textarea
            rows={2}
            value={invNote}
            onChange={(e) => setInvNote(e.target.value)}
            placeholder="Nota de bienvenida..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          />

          <p className="text-[11px] text-slate-500">
            Seguridad: ninguna invitación externa concede privilegios antes de completar autenticación y aprobación final en administración.
          </p>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setInviteModalOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Cancelar
            </button>
            <button type="submit" className="liquid-btn-primary rounded-xl px-4 py-2 font-semibold">
              Generar invitación
            </button>
          </div>
        </form>
      </Modal>

      {/* Creator Dossier Modal */}
      <Modal
        open={Boolean(dossier)}
        onClose={() => setDossier(null)}
        title={`Ficha de creador · ${dossier?.profile?.displayName || ''}`}
      >
        {dossier && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl ms-surface-inset p-3.5">
              <div>
                <p className="font-bold text-sm text-slate-900 dark:text-white">
                  {dossier.profile?.displayName} (@{dossier.profile?.username || 'usuario'})
                </p>
                <p className="text-[11px] text-slate-500">
                  {dossier.profile?.email} · {dossier.profile?.educationLevel} · Estado:{' '}
                  <strong>{dossier.membership.status}</strong>
                </p>
              </div>
              <CreatorBadge rank={dossier.membership.rank} size="md" />
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl ms-surface-inset p-2.5">
                <p className="text-[11px] text-slate-500">Visitas únicas</p>
                <p className="font-mono font-bold text-base">{dossier.promoStats.uniqueVisitsTotal}</p>
              </div>
              <div className="rounded-xl ms-surface-inset p-2.5">
                <p className="text-[11px] text-slate-500">Registros</p>
                <p className="font-mono font-bold text-base text-blue-600">
                  {dossier.promoStats.attributedSignupsTotal}
                </p>
              </div>
              <div className="rounded-xl ms-surface-inset p-2.5">
                <p className="text-[11px] text-slate-500">Onboarding</p>
                <p className="font-mono font-bold text-base">
                  {dossier.promoStats.completedOnboardingTotal}
                </p>
              </div>
            </div>

            {/* Rank & Status quick actions */}
            <div className="space-y-2">
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                Cambiar rango o estado (requiere confirmación)
              </p>
              <div className="flex flex-wrap gap-2">
                {(['CREATOR', 'CREATOR_PLUS', 'CREATOR_PARTNER'] as CreatorRankKey[]).map((rk) => (
                  <button
                    key={rk}
                    type="button"
                    disabled={dossier.membership.rank === rk}
                    onClick={() =>
                      setConfirmCreatorAction({
                        userId: dossier.membership.userId,
                        displayName: dossier.profile?.displayName || 'Creador',
                        type: 'RANK',
                        nextRank: rk,
                        reason: '',
                      })
                    }
                    className="rounded-xl border border-blue-200 dark:border-blue-800 px-3 py-1.5 font-semibold disabled:opacity-40"
                  >
                    Asignar {rk.replace('_', ' ')}
                  </button>
                ))}
                {dossier.membership.status !== 'SUSPENDED' && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmCreatorAction({
                        userId: dossier.membership.userId,
                        displayName: dossier.profile?.displayName || 'Creador',
                        type: 'STATUS',
                        nextStatus: 'SUSPENDED',
                        reason: '',
                      })
                    }
                    className="rounded-xl border border-amber-300 dark:border-amber-700 px-3 py-1.5 font-semibold text-amber-700 dark:text-amber-300"
                  >
                    Suspender
                  </button>
                )}
                {dossier.membership.status !== 'ACTIVE' && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmCreatorAction({
                        userId: dossier.membership.userId,
                        displayName: dossier.profile?.displayName || 'Creador',
                        type: 'STATUS',
                        nextStatus: 'ACTIVE',
                        reason: 'Reactivación administrativa',
                      })
                    }
                    className="rounded-xl border border-emerald-300 px-3 py-1.5 font-semibold text-emerald-700"
                  >
                    Reactivar
                  </button>
                )}
                {dossier.membership.status !== 'ENDED' && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmCreatorAction({
                        userId: dossier.membership.userId,
                        displayName: dossier.profile?.displayName || 'Creador',
                        type: 'STATUS',
                        nextStatus: 'ENDED',
                        reason: '',
                      })
                    }
                    className="rounded-xl border border-rose-300 px-3 py-1.5 font-semibold text-rose-600"
                  >
                    Finalizar colaboración
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setConfirmCreatorAction({
                      userId: dossier.membership.userId,
                      displayName: dossier.profile?.displayName || 'Creador',
                      type: 'ROTATE_LINK',
                      reason: 'Revocación del enlace anterior',
                    })
                  }
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  Revocar enlace y rotar token
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block font-medium">Código promocional personalizado</label>
              <input
                type="text"
                value={editCodeInput}
                onChange={(e) => setEditCodeInput(e.target.value.toUpperCase())}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
              />
              <label className="block font-medium">Notas internas (solo administración)</label>
              <textarea
                rows={2}
                value={dossierNotesInput}
                onChange={(e) => setDossierNotesInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <button
                type="button"
                onClick={saveDossierCodeAndNotes}
                className="liquid-btn-primary rounded-xl px-4 py-2 font-semibold"
              >
                Guardar código y notas internas
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirmation Modal for sensitive Creator changes */}
      <Modal
        open={Boolean(confirmCreatorAction)}
        onClose={() => setConfirmCreatorAction(null)}
        title="Confirmar acción sobre creador"
      >
        {confirmCreatorAction && (
          <div className="space-y-4 text-xs">
            <p className="text-slate-700 dark:text-slate-200">
              Vas a modificar a <strong>{confirmCreatorAction.displayName}</strong>:{' '}
              {confirmCreatorAction.type === 'RANK'
                ? `cambiar rango a ${confirmCreatorAction.nextRank}`
                : confirmCreatorAction.type === 'STATUS'
                ? `cambiar estado a ${confirmCreatorAction.nextStatus}`
                : 'revocar su enlace de invitación actual y generar uno nuevo'}
              .
            </p>
            <textarea
              rows={2}
              value={confirmCreatorAction.reason}
              onChange={(e) =>
                setConfirmCreatorAction((prev) =>
                  prev ? { ...prev, reason: e.target.value } : null
                )
              }
              placeholder="Motivo o comentario (quedará registrado en historial/auditoría)..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmCreatorAction(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={executeConfirmedCreatorAction}
                className="liquid-btn-primary rounded-xl px-4 py-2 font-semibold"
              >
                Confirmar acción
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
