import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  BarChart3,
  Bell,
  CheckCircle2,
  Copy,
  Database,
  Eye,
  GraduationCap,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Lock,
  Mail,
  MoreVertical,
  Music2,
  Presentation,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { LineTrendChart } from '../../components/charts/AnalyticsCharts.tsx';
import { AnalyticsView } from '../analytics/AnalyticsView.tsx';
import {
  BackupsControlPanel,
  NotificationsControlPanel,
  SecurityAuditControlPanel,
  SettingsControlPanel,
  SystemHealthControlPanel,
  type BackupsData,
  type FullPlatformSettings,
  type NotificationCenterData,
  type SeasonRow,
  type SecurityAuditData,
  type SystemHealthData,
} from './AdminControlPanels.tsx';
import { AdminRecruitmentPanel } from './AdminRecruitmentPanel.tsx';
import { AdminAcademyPanel } from './AdminAcademyPanel.tsx';
import { AdminLegalCompliancePanel } from './AdminLegalCompliancePanel.tsx';
import { AdminAIPanel } from './AdminAIPanel.tsx';
import { AdminAudioPanel } from './AdminAudioPanel.tsx';
import { AdminUserDossierModal } from './AdminUserDossierModal.tsx';
import type { UserRole } from '../../types/mystudent.ts';

type ControlTab =
  | 'overview'
  | 'users'
  | 'roles'
  | 'moderation'
  | 'study_rooms'
  | 'tickets'
  | 'recruitment'
  | 'academy'
  | 'legal'
  | 'ai'
  | 'audio'
  | 'analytics'
  | 'notifications'
  | 'health'
  | 'security'
  | 'backups'
  | 'settings';

interface OverviewMetrics {
  totalUsers: number;
  activeUsers24h: number;
  activeUsers7d: number;
  activeUsers30d: number;
  newUsers7d: number;
  totalClasses: number;
  totalGroups: number;
  totalPosts: number;
  totalComments: number;
  totalStudyMinutes: number;
  openTickets: number;
  pendingReports: number;
  pushSubscriptionsActive: number;
  emailsSent30d: number;
  openIncidents: number;
}

interface TrendPoint {
  date: string;
  label: string;
  registrations: number;
  studyMinutes: number;
}

interface AdminUserRow {
  id: string;
  email: string;
  emailVerified: boolean;
  username: string | null;
  displayName: string;
  educationLevel: string;
  course: string;
  role: UserRole;
  status: 'ACTIVE' | 'SUSPENDED' | 'BLOCKED' | 'PENDING_VERIFICATION';
  statusReason?: string;
  suspendedUntil?: string | null;
  blockedAt?: string | null;
  onboardingCompleted: boolean;
  xp: number;
  level: number;
  streakDays: number;
  createdAt: string;
  lastActiveAt: string | null;
}

interface RolesMatrixData {
  counts: Record<string, number>;
  hasSuperAdmin: boolean;
  manualSuperAdminSql: string;
  roles: Array<{
    role: string;
    title: string;
    description: string;
    permissions: string[];
  }>;
}

interface ReportRow {
  id: string;
  reporterId: string;
  targetType: string;
  targetId: string;
  targetPreview?: string;
  reason: string;
  details: string;
  status: string;
  priority: string;
  resolutionNote: string | null;
  createdAt: string;
  reporterName: string;
}

interface ModActionRow {
  id: string;
  actionType: string;
  reason: string;
  targetUserId: string | null;
  createdAt: string;
  moderatorName: string;
}

interface StaffMember {
  id: string;
  displayName: string;
  username: string | null;
  role: UserRole;
}

interface StaffTicket {
  id: string;
  subject: string;
  category: string;
  status: string;
  priority: string;
  assignedTo: string | null;
  authorName: string;
  authorUsername: string | null;
  updatedAt: string;
}

interface StaffTicketMessage {
  id: string;
  senderName: string;
  senderRole: string;
  body: string;
  isInternalNote: boolean;
  createdAt: string;
}

interface TicketEventRow {
  id: string;
  eventType: string;
  fromValue: string | null;
  toValue: string | null;
  isInternal: boolean;
  createdAt: string;
  actorName: string;
  actorRole: string;
}

interface ContactMessageRow {
  id: string;
  name: string;
  email: string;
  topic: string;
  message: string;
  status: 'NEW' | 'IN_REVIEW' | 'RESOLVED';
  createdAt: string;
}

export function AdminView({ initialTab = 'overview' }: { initialTab?: ControlTab }) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const isSuperAdmin = profile?.role === 'SUPERADMIN';
  const isAdmin = profile?.role === 'ADMIN' || isSuperAdmin;
  const isStaff = isAdmin || profile?.role === 'MODERATOR';

  const [tab, setTab] = useState<ControlTab>(() =>
    initialTab === 'analytics' && !isAdmin ? 'overview' : initialTab
  );

  useEffect(() => {
    if (initialTab === 'analytics' && !isAdmin) {
      setTab('overview');
    } else if (initialTab) {
      setTab(initialTab);
    }
  }, [initialTab, isAdmin]);
  const [openUserMenuId, setOpenUserMenuId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState<OverviewMetrics | null>(null);
  const [trend14d, setTrend14d] = useState<TrendPoint[]>([]);

  // Section 2: Users & audit
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [userQuery, setUserQuery] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('ALL');
  const [userStatusFilter, setUserStatusFilter] = useState('ALL');
  const [userFromDate, setUserFromDate] = useState('');
  const [userToDate, setUserToDate] = useState('');
  const [dossierUserId, setDossierUserId] = useState<string | null>(null);
  const [statusModal, setStatusModal] = useState<{
    user: AdminUserRow;
    nextStatus: 'ACTIVE' | 'SUSPENDED' | 'BLOCKED';
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [suspendedUntilDate, setSuspendedUntilDate] = useState('');
  const [roleConfirmModal, setRoleConfirmModal] = useState<{
    user: AdminUserRow;
    nextRole: UserRole;
  } | null>(null);

  // Section 3: Roles
  const [rolesData, setRolesData] = useState<RolesMatrixData | null>(null);

  // Section 4: Moderation + communities oversight
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [reportStatusFilter, setReportStatusFilter] = useState('ALL');
  const [reportPriorityFilter, setReportPriorityFilter] = useState('ALL');
  const [modActions, setModActions] = useState<ModActionRow[]>([]);
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [commQuery, setCommQuery] = useState('');
  const [classesList, setClassesList] = useState<
    Array<{ id: string; name: string; course: string; educationLevel: string; ownerName: string; memberCount: number }>
  >([]);
  const [groupsList, setGroupsList] = useState<
    Array<{ id: string; name: string; description: string; ownerName: string; memberCount: number }>
  >([]);

  // Study Rooms oversight state
  const [adminStudyRooms, setAdminStudyRooms] = useState<
    Array<{
      id: string;
      slug: string;
      name: string;
      visibility: 'PUBLIC' | 'PRIVATE';
      status: 'ACTIVE' | 'PAUSED' | 'DISABLED';
      subjectLabel: string;
      topic: string;
      language: string;
      maxParticipants: number;
      lockNewJoins: boolean;
      allowVoice: boolean;
      allowChallenges: boolean;
      creatorName: string;
      creatorUsername: string | null;
      activeMembersCount: number;
      pendingReportsCount: number;
      lastActivityAt: string;
      createdAt: string;
    }>
  >([]);
  const [adminSrSummary, setAdminSrSummary] = useState<{
    total: number;
    active: number;
    publicCount: number;
    privateCount: number;
    paused: number;
    disabled: number;
    activeParticipants: number;
  } | null>(null);
  const [adminSrSchemaReady, setAdminSrSchemaReady] = useState(true);
  const [adminSrQuery, setAdminSrQuery] = useState('');
  const [adminSrVisFilter, setAdminSrVisFilter] = useState('ALL');
  const [adminSrStatusFilter, setAdminSrStatusFilter] = useState('ALL');
  const [srModNote, setSrModNote] = useState<Record<string, string>>({});

  // Section 5: Support & contact inquiries
  const [tickets, setTickets] = useState<StaffTicket[]>([]);
  const [ticketStatusFilter, setTicketStatusFilter] = useState('ALL');
  const [ticketPriorityFilter, setTicketPriorityFilter] = useState('ALL');
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [activeTicket, setActiveTicket] = useState<StaffTicket | null>(null);
  const [ticketMessages, setTicketMessages] = useState<StaffTicketMessage[]>([]);
  const [ticketEvents, setTicketEvents] = useState<TicketEventRow[]>([]);
  const [ticketReply, setTicketReply] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [contactMessages, setContactMessages] = useState<ContactMessageRow[]>([]);

  // Sections 7-11
  const [notifData, setNotifData] = useState<NotificationCenterData | null>(null);
  const [notifLoading, setNotifLoading] = useState(false);
  const [healthData, setHealthData] = useState<SystemHealthData | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [securityData, setSecurityData] = useState<SecurityAuditData | null>(null);
  const [securityLoading, setSecurityLoading] = useState(false);
  const [backupsData, setBackupsData] = useState<BackupsData | null>(null);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [settings, setSettings] = useState<FullPlatformSettings | null>(null);
  const [viewerIsSuperAdmin, setViewerIsSuperAdmin] = useState(false);
  const [seasonsList, setSeasonsList] = useState<SeasonRow[]>([]);
  const [recruitmentReviewAllowed, setRecruitmentReviewAllowed] = useState(false);
  const [canEditAcademy, setCanEditAcademy] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiFetch<{ metrics: OverviewMetrics; trend14d?: TrendPoint[] }>(
        '/api/admin/overview'
      );
      setMetrics(res.metrics);
      setTrend14d(Array.isArray(res.trend14d) ? res.trend14d : []);
    } catch {
      showToast('No se pudieron cargar las métricas globales.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadUsers = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (userQuery.trim()) qs.set('q', userQuery.trim());
      if (userRoleFilter !== 'ALL') qs.set('role', userRoleFilter);
      if (userStatusFilter !== 'ALL') qs.set('status', userStatusFilter);
      if (userFromDate) qs.set('from', userFromDate);
      if (userToDate) qs.set('to', userToDate);

      const res = await apiFetch<{ users?: AdminUserRow[] }>(`/api/admin/users?${qs.toString()}`);
      setUsers(Array.isArray(res.users) ? res.users : []);
    } catch {
      showToast('No se pudieron cargar los usuarios.', 'error');
    }
  }, [userQuery, userRoleFilter, userStatusFilter, userFromDate, userToDate, showToast]);

  const loadRoles = useCallback(async () => {
    try {
      const res = await apiFetch<RolesMatrixData>('/api/admin/roles-matrix');
      setRolesData(res);
    } catch {
      showToast('No se pudo cargar la matriz de roles.', 'error');
    }
  }, [showToast]);

  const loadReportsAndCommunities = useCallback(async () => {
    try {
      const rQs = new URLSearchParams();
      if (reportStatusFilter !== 'ALL') rQs.set('status', reportStatusFilter);
      if (reportPriorityFilter !== 'ALL') rQs.set('priority', reportPriorityFilter);

      const [repRes, commRes] = await Promise.all([
        apiFetch<{ reports?: ReportRow[]; actions?: ModActionRow[] }>(
          `/api/admin/reports?${rQs.toString()}`
        ),
        apiFetch<{ classes?: typeof classesList; groups?: typeof groupsList }>(
          `/api/admin/communities?q=${encodeURIComponent(commQuery)}`
        ),
      ]);
      setReports(Array.isArray(repRes.reports) ? repRes.reports : []);
      setModActions(Array.isArray(repRes.actions) ? repRes.actions : []);
      setClassesList(Array.isArray(commRes.classes) ? commRes.classes : []);
      setGroupsList(Array.isArray(commRes.groups) ? commRes.groups : []);
    } catch {
      showToast('No se pudo cargar moderación y comunidades.', 'error');
    }
  }, [reportStatusFilter, reportPriorityFilter, commQuery, showToast]);

  const loadAdminStudyRooms = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (adminSrQuery.trim()) qs.set('q', adminSrQuery.trim());
      if (adminSrVisFilter !== 'ALL') qs.set('visibility', adminSrVisFilter);
      if (adminSrStatusFilter !== 'ALL') qs.set('status', adminSrStatusFilter);
      const res = await apiFetch<{
        schemaReady: boolean;
        summary: typeof adminSrSummary;
        rooms: typeof adminStudyRooms;
      }>(`/api/admin/study-rooms?${qs.toString()}`);
      setAdminSrSchemaReady(res.schemaReady !== false);
      setAdminSrSummary(res.summary || null);
      setAdminStudyRooms(Array.isArray(res.rooms) ? res.rooms : []);
    } catch {
      showToast('No se pudieron cargar las salas de estudio.', 'error');
    }
  }, [adminSrQuery, adminSrVisFilter, adminSrStatusFilter, showToast]);

  const loadTickets = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ scope: 'all' });
      if (ticketStatusFilter !== 'ALL') qs.set('status', ticketStatusFilter);
      if (ticketPriorityFilter !== 'ALL') qs.set('priority', ticketPriorityFilter);

      const [ticketRes, staffRes, contactRes] = await Promise.all([
        apiFetch<{ tickets?: StaffTicket[] }>(`/api/support?${qs.toString()}`),
        apiFetch<{ staff?: StaffMember[] }>('/api/support/staff').catch(() => ({ staff: [] })),
        apiFetch<{ messages?: ContactMessageRow[] }>('/api/admin/contact-messages').catch(() => ({
          messages: [],
        })),
      ]);
      setTickets(Array.isArray(ticketRes.tickets) ? ticketRes.tickets : []);
      setStaffList(Array.isArray(staffRes.staff) ? staffRes.staff : []);
      setContactMessages(Array.isArray(contactRes.messages) ? contactRes.messages : []);
    } catch {
      showToast('No se pudieron cargar los tickets.', 'error');
    }
  }, [ticketStatusFilter, ticketPriorityFilter, showToast]);

  const loadNotificationsCenter = useCallback(async () => {
    if (!isAdmin) return;
    setNotifLoading(true);
    try {
      const res = await apiFetch<NotificationCenterData>('/api/admin/notifications/center');
      setNotifData(res);
    } catch {
      showToast('No se pudo cargar el centro de notificaciones.', 'error');
    } finally {
      setNotifLoading(false);
    }
  }, [isAdmin, showToast]);

  const loadSystemHealth = useCallback(async () => {
    if (!isAdmin) return;
    setHealthLoading(true);
    try {
      const res = await apiFetch<SystemHealthData>('/api/admin/system-health');
      setHealthData(res);
    } catch {
      showToast('No se pudo comprobar el estado del sistema.', 'error');
    } finally {
      setHealthLoading(false);
    }
  }, [isAdmin, showToast]);

  const loadSecurity = useCallback(async () => {
    if (!isAdmin) return;
    setSecurityLoading(true);
    try {
      const res = await apiFetch<SecurityAuditData>('/api/admin/security');
      setSecurityData(res);
    } catch {
      showToast('No se pudo cargar la auditoría de seguridad.', 'error');
    } finally {
      setSecurityLoading(false);
    }
  }, [isAdmin, showToast]);

  const loadBackups = useCallback(async () => {
    if (!isAdmin) return;
    setBackupsLoading(true);
    try {
      const res = await apiFetch<BackupsData>('/api/admin/backups');
      setBackupsData(res);
    } catch {
      showToast('No se pudo cargar la información de copias.', 'error');
    } finally {
      setBackupsLoading(false);
    }
  }, [isAdmin, showToast]);

  const loadSettingsAndSeasons = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [setRes, seaRes] = await Promise.all([
        apiFetch<{ settings?: FullPlatformSettings; viewerIsSuperAdmin?: boolean }>(
          '/api/admin/settings'
        ),
        apiFetch<{ seasons?: SeasonRow[] }>('/api/admin/seasons'),
      ]);
      setSettings(setRes.settings || null);
      setViewerIsSuperAdmin(Boolean(setRes.viewerIsSuperAdmin));
      setSeasonsList(Array.isArray(seaRes.seasons) ? seaRes.seasons : []);
    } catch {
      showToast('No se pudo cargar la configuración global.', 'error');
    }
  }, [isAdmin, showToast]);

  useEffect(() => {
    if (!isStaff) return;
    void loadOverview();
    if (isAdmin) {
      setRecruitmentReviewAllowed(true);
      setCanEditAcademy(true);
    } else {
      apiFetch<{ staffAccess?: { canAccessPanel?: boolean; canEditAcademy?: boolean } }>(
        '/api/recruitment/portal'
      )
        .then((res) => {
          setRecruitmentReviewAllowed(Boolean(res.staffAccess?.canAccessPanel));
          setCanEditAcademy(Boolean(res.staffAccess?.canEditAcademy));
        })
        .catch(() => {
          setRecruitmentReviewAllowed(false);
          setCanEditAcademy(false);
        });
    }
  }, [isStaff, isAdmin, loadOverview]);

  useEffect(() => {
    if (!isStaff) return;
    if (tab === 'overview') void loadOverview();
    if (tab === 'users') void loadUsers();
    if (tab === 'roles') void loadRoles();
    if (tab === 'moderation') void loadReportsAndCommunities();
    if (tab === 'study_rooms') void loadAdminStudyRooms();
    if (tab === 'tickets') void loadTickets();
    if (tab === 'notifications') void loadNotificationsCenter();
    if (tab === 'health') void loadSystemHealth();
    if (tab === 'security') void loadSecurity();
    if (tab === 'backups') void loadBackups();
    if (tab === 'settings') void loadSettingsAndSeasons();
  }, [
    tab,
    isStaff,
    loadOverview,
    loadUsers,
    loadRoles,
    loadReportsAndCommunities,
    loadAdminStudyRooms,
    loadTickets,
    loadNotificationsCenter,
    loadSystemHealth,
    loadSecurity,
    loadBackups,
    loadSettingsAndSeasons,
  ]);

  if (!isStaff) {
    return (
      <section className="rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-8 text-center">
        <p className="text-sm font-medium text-red-700 dark:text-red-300">
          Acceso restringido. Esta sección requiere permisos de moderación o administración.
        </p>
      </section>
    );
  }

  const confirmStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModal) return;
    try {
      await apiFetch(`/api/admin/users/${statusModal.user.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: statusModal.nextStatus,
          reason: statusReason.trim() || 'Reactivación administrativa',
          suspendedUntil:
            statusModal.nextStatus === 'SUSPENDED' && suspendedUntilDate
              ? new Date(`${suspendedUntilDate}T23:59:59`).toISOString()
              : null,
        }),
      });
      showToast('Estado del usuario actualizado.', 'success');
      setStatusModal(null);
      setStatusReason('');
      setSuspendedUntilDate('');
      void loadUsers();
      void loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Acción no permitida.', 'error');
    }
  };

  const confirmRoleChange = async () => {
    if (!roleConfirmModal) return;
    try {
      await apiFetch(`/api/admin/users/${roleConfirmModal.user.id}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: roleConfirmModal.nextRole }),
      });
      showToast(`Rol actualizado a ${roleConfirmModal.nextRole}.`, 'success');
      setRoleConfirmModal(null);
      void loadUsers();
      void loadRoles();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cambiar el rol.', 'error');
    }
  };

  const resolveReport = async (
    reportId: string,
    status: 'RESOLVED' | 'DISMISSED',
    moderationAction?:
      | 'DELETE_POST'
      | 'DELETE_COMMENT'
      | 'DISABLE_ROOM'
      | 'DELETE_ROOM_MESSAGE'
      | 'DELETE_ROOM_MATERIAL'
  ) => {
    try {
      await apiFetch(`/api/admin/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          moderationAction,
          resolutionNote: resolutionNotes[reportId] || '',
        }),
      });
      showToast('Reporte actualizado.', 'success');
      void loadReportsAndCommunities();
      void loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar el reporte.', 'error');
    }
  };

  const updateStudyRoomStatus = async (roomId: string, status: 'ACTIVE' | 'PAUSED' | 'DISABLED') => {
    try {
      await apiFetch(`/api/admin/study-rooms/${roomId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, note: srModNote[roomId] || '' }),
      });
      showToast(`Estado de sala actualizado a ${status}.`, 'success');
      void loadAdminStudyRooms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar la sala.', 'error');
    }
  };

  const deleteCommunity = async (type: 'class' | 'group', id: string) => {
    try {
      await apiFetch(`/api/admin/communities/${type}/${id}`, { method: 'DELETE' });
      showToast('Comunidad eliminada.', 'success');
      void loadReportsAndCommunities();
      void loadOverview();
    } catch {
      showToast('No se pudo eliminar la comunidad.', 'error');
    }
  };

  const openStaffTicket = async (t: StaffTicket) => {
    try {
      const res = await apiFetch<{
        ticket?: StaffTicket;
        messages?: StaffTicketMessage[];
        events?: TicketEventRow[];
      }>(`/api/support/${t.id}`);
      setActiveTicket(res.ticket || null);
      setTicketMessages(Array.isArray(res.messages) ? res.messages : []);
      setTicketEvents(Array.isArray(res.events) ? res.events : []);
    } catch {
      showToast('No se pudo cargar el ticket.', 'error');
    }
  };

  const patchActiveTicket = async (patch: {
    status?: string;
    priority?: string;
    assignedTo?: string | null;
  }) => {
    if (!activeTicket) return;
    try {
      const res = await apiFetch<{ ticket: StaffTicket }>(`/api/support/${activeTicket.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setActiveTicket({ ...activeTicket, ...res.ticket });
      void openStaffTicket(activeTicket);
      void loadTickets();
      void loadOverview();
      showToast('Ticket actualizado.', 'success');
    } catch {
      showToast('No se pudo actualizar el ticket.', 'error');
    }
  };

  const sendTicketReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !ticketReply.trim()) return;
    try {
      await apiFetch(`/api/support/${activeTicket.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body: ticketReply.trim(), isInternalNote }),
      });
      setTicketReply('');
      await openStaffTicket(activeTicket);
      void loadTickets();
    } catch {
      showToast('No se pudo enviar la respuesta.', 'error');
    }
  };

  const updateContactStatus = async (id: string, status: 'IN_REVIEW' | 'RESOLVED') => {
    try {
      await apiFetch(`/api/admin/contact-messages/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast('Consulta actualizada.', 'success');
      void loadTickets();
    } catch {
      showToast('No se pudo actualizar la consulta.', 'error');
    }
  };

  const navCategories: Array<{
    id: 'general' | 'community' | 'content' | 'management' | 'analytics';
    label: string;
    items: Array<{
      id: ControlTab;
      label: string;
      icon: React.ReactNode;
      adminOnly?: boolean;
      recruitmentOnly?: boolean;
      academyOnly?: boolean;
    }>;
  }> = [
    {
      id: 'general',
      label: 'General',
      items: [
        { id: 'overview', label: 'Resumen', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
        { id: 'health', label: 'Estado del sistema', icon: <Activity className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'settings', label: 'Configuración global', icon: <Settings className="w-3.5 h-3.5" />, adminOnly: true },
      ],
    },
    {
      id: 'community',
      label: 'Usuarios y comunidad',
      items: [
        { id: 'users', label: 'Usuarios', icon: <Users className="w-3.5 h-3.5" /> },
        { id: 'roles', label: 'Roles y permisos', icon: <KeyRound className="w-3.5 h-3.5" /> },
        { id: 'moderation', label: 'Moderación', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
        { id: 'study_rooms', label: 'Salas de Estudio', icon: <Presentation className="w-3.5 h-3.5" /> },
        { id: 'tickets', label: 'Soporte', icon: <LifeBuoy className="w-3.5 h-3.5" /> },
      ],
    },
    {
      id: 'content',
      label: 'Contenido',
      items: [
        { id: 'academy', label: 'MyStudent Academy', icon: <GraduationCap className="w-3.5 h-3.5" />, academyOnly: true },
        { id: 'ai', label: 'MyStudent AI', icon: <Sparkles className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'audio', label: 'Música y Audio', icon: <Music2 className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'legal', label: 'Legal y cumplimiento', icon: <Scale className="w-3.5 h-3.5" />, adminOnly: true },
      ],
    },
    {
      id: 'management',
      label: 'Gestión',
      items: [
        { id: 'recruitment', label: 'Selección de personal', icon: <UserCheck className="w-3.5 h-3.5" />, recruitmentOnly: true },
        { id: 'notifications', label: 'Notificaciones', icon: <Bell className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'security', label: 'Seguridad y auditoría', icon: <Lock className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'backups', label: 'Backups y recuperación', icon: <HardDrive className="w-3.5 h-3.5" />, adminOnly: true },
      ],
    },
    {
      id: 'analytics',
      label: 'Analíticas',
      items: [
        { id: 'analytics', label: 'Analíticas agregadas', icon: <BarChart3 className="w-3.5 h-3.5" />, adminOnly: true },
      ],
    },
  ];

  const visibleCategories = navCategories
    .map((cat) => ({
      ...cat,
      items: cat.items.filter(
        (s) =>
          (!s.adminOnly || isAdmin) &&
          (!s.recruitmentOnly || isAdmin || recruitmentReviewAllowed) &&
          (!s.academyOnly || isAdmin || canEditAcademy)
      ),
    }))
    .filter((cat) => cat.items.length > 0);

  const activeCategory =
    visibleCategories.find((c) => c.items.some((i) => i.id === tab)) || visibleCategories[0];

  return (
    <div className="space-y-6" onClick={() => openUserMenuId && setOpenUserMenuId(null)}>
      <div className="rounded-3xl glass-panel p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <ShieldCheck className="w-4 h-4" />
              <span>Centro de Control · {profile?.role}</span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
              Gobierno y operaciones de MyStudent
            </h1>
          </div>

          {/* Primary 5-Category Segmented Navigation */}
          <div className="flex flex-wrap items-center gap-1 rounded-2xl glass-control p-1">
            {visibleCategories.map((cat) => {
              const isActiveCat = activeCategory?.id === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setTab(cat.items[0].id)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    isActiveCat
                      ? 'bg-slate-900 text-white dark:bg-blue-600 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/60'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sub-items bar for selected category */}
        {activeCategory && activeCategory.items.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-200/70 dark:border-white/10">
            {activeCategory.items.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setTab(s.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === s.id
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'glass-control text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {s.icon}
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {loading && !metrics ? (
        <LoadingState rows={4} label="Cargando Centro de Control" />
      ) : (
        <>
          {/* 1. RESUMEN */}
          {tab === 'overview' && metrics && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="rounded-2xl glass-panel p-5">
                  <p className="text-xs text-slate-500">Usuarios registrados</p>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {metrics.totalUsers}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    +{metrics.newUsers7d} nuevos (7d) · {metrics.activeUsers7d} activos (7d)
                  </p>
                </div>

                <div className="rounded-2xl glass-panel p-5">
                  <p className="text-xs text-slate-500">Actividad DAU / MAU</p>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {metrics.activeUsers24h} / {metrics.activeUsers30d}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {metrics.totalStudyMinutes.toLocaleString('es-ES')} min estudiados totales
                  </p>
                </div>

                <div className="rounded-2xl glass-panel p-5">
                  <p className="text-xs text-slate-500">Comunidades y contenido</p>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {metrics.totalClasses + metrics.totalGroups}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {metrics.totalClasses} clases · {metrics.totalGroups} grupos · {metrics.totalPosts} posts
                  </p>
                </div>

                <div className="rounded-2xl glass-panel p-5">
                  <p className="text-xs text-slate-500">Operaciones pendientes</p>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-amber-600">
                    {metrics.pendingReports + metrics.openTickets + metrics.openIncidents}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {metrics.pendingReports} reportes · {metrics.openTickets} tickets · {metrics.openIncidents} incidencias
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-8 rounded-3xl glass-panel p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Tendencia diaria (últimos 14 días)
                    </h2>
                    <span className="text-xs text-slate-400">Datos agregados reales</span>
                  </div>
                  <LineTrendChart
                    data={trend14d.map((t) => ({
                      label: t.label,
                      value: t.registrations,
                      secondaryValue: t.studyMinutes,
                    }))}
                    primaryLabel="Nuevos registros"
                    secondaryLabel="Minutos de estudio"
                  />
                </section>

                <section className="lg:col-span-4 rounded-3xl glass-panel p-6 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Resumen rápido de canales
                  </h2>
                  <div className="divide-y divide-slate-200/60 dark:divide-white/10 text-xs">
                    <div className="py-2.5 flex items-center justify-between">
                      <span className="text-slate-500">Suscripciones Web Push activas</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {metrics.pushSubscriptionsActive}
                      </span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between">
                      <span className="text-slate-500">Correos entregados (30 días)</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {metrics.emailsSent30d}
                      </span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between">
                      <span className="text-slate-500">Comentarios en comunidad</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {metrics.totalComments}
                      </span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between">
                      <span className="text-slate-500">Incidencias técnicas abiertas</span>
                      <span className="font-mono font-semibold tabular-nums text-amber-600">
                        {metrics.openIncidents}
                      </span>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* 2. USUARIOS */}
          {tab === 'users' && (
            <section className="rounded-3xl glass-panel p-6 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Gestión avanzada de usuarios ({users.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Búsqueda, filtros por rol/estado/fecha, historial de auditoría y cambios de estado con justificación.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                    placeholder="Nombre, usuario o email..."
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs w-52"
                  />
                  <select
                    value={userRoleFilter}
                    onChange={(e) => setUserRoleFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                  >
                    <option value="ALL">Todos los roles</option>
                    <option value="STUDENT">STUDENT</option>
                    <option value="MODERATOR">MODERATOR</option>
                    <option value="ADMIN">ADMIN</option>
                    <option value="SUPERADMIN">SUPERADMIN</option>
                  </select>
                  <select
                    value={userStatusFilter}
                    onChange={(e) => setUserStatusFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                  >
                    <option value="ALL">Todos los estados</option>
                    <option value="ACTIVE">Activos</option>
                    <option value="SUSPENDED">Suspendidos</option>
                    <option value="BLOCKED">Bloqueados</option>
                  </select>
                  <input
                    type="date"
                    value={userFromDate}
                    onChange={(e) => setUserFromDate(e.target.value)}
                    title="Registro desde"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                  />
                  <input
                    type="date"
                    value={userToDate}
                    onChange={(e) => setUserToDate(e.target.value)}
                    title="Registro hasta"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={loadUsers}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Filtrar</span>
                  </button>
                </div>
              </div>

              {users.length === 0 ? (
                <EmptyState
                  icon={<Users className="w-5 h-5" />}
                  title="Sin coincidencias"
                  description="No hay usuarios que coincidan con los filtros actuales."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2.5 pr-4">Usuario</th>
                        <th className="py-2.5 pr-4">Rol</th>
                        <th className="py-2.5 pr-4">Estado</th>
                        <th className="py-2.5 pr-4">Registro / Última act.</th>
                        <th className="py-2.5 pr-4">Nivel / XP</th>
                        <th className="py-2.5 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {users.map((u) => {
                        const isSelf = u.id === profile?.id;
                        const canManageRole =
                          isAdmin &&
                          !isSelf &&
                          (isSuperAdmin || (u.role !== 'ADMIN' && u.role !== 'SUPERADMIN'));
                        const canChangeStatus =
                          !isSelf &&
                          (isSuperAdmin ||
                            (isAdmin && u.role !== 'ADMIN' && u.role !== 'SUPERADMIN') ||
                            u.role === 'STUDENT');

                        return (
                          <tr key={u.id}>
                            <td className="py-3 pr-4">
                              <p className="font-medium text-slate-900 dark:text-white">{u.displayName}</p>
                              <p className="text-slate-500">
                                @{u.username || 'sin-usuario'} · {u.email}
                              </p>
                            </td>
                            <td className="py-3 pr-4">
                              {canManageRole ? (
                                <select
                                  value={u.role}
                                  onChange={(e) =>
                                    setRoleConfirmModal({
                                      user: u,
                                      nextRole: e.target.value as UserRole,
                                    })
                                  }
                                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                                >
                                  <option value="STUDENT">STUDENT</option>
                                  <option value="MODERATOR">MODERATOR</option>
                                  {isSuperAdmin && <option value="ADMIN">ADMIN</option>}
                                  {isSuperAdmin && <option value="SUPERADMIN">SUPERADMIN</option>}
                                </select>
                              ) : (
                                <span className="font-mono font-medium">{u.role}</span>
                              )}
                            </td>
                            <td className="py-3 pr-4">
                              <span
                                className={
                                  u.status === 'BLOCKED'
                                    ? 'font-semibold text-red-700 dark:text-red-400'
                                    : u.status === 'SUSPENDED'
                                    ? 'font-semibold text-amber-600 dark:text-amber-400'
                                    : 'font-semibold text-emerald-600 dark:text-emerald-400'
                                }
                              >
                                {u.status === 'BLOCKED'
                                  ? 'Bloqueado'
                                  : u.status === 'SUSPENDED'
                                  ? 'Suspendido'
                                  : 'Activo'}
                              </span>
                            </td>
                            <td className="py-3 pr-4 font-mono tabular-nums text-slate-500">
                              <p>{new Date(u.createdAt).toLocaleDateString('es-ES')}</p>
                              <p className="text-[11px]">
                                {u.lastActiveAt
                                  ? `Act: ${new Date(u.lastActiveAt).toLocaleDateString('es-ES')}`
                                  : 'Sin actividad'}
                              </p>
                            </td>
                            <td className="py-3 pr-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              Nv. {u.level} · {u.xp} XP
                            </td>
                            <td className="py-3 text-right whitespace-nowrap">
                              <div className="relative inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setDossierUserId(u.id)}
                                  className="inline-flex items-center gap-1 rounded-xl glass-control px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white/90 dark:hover:bg-slate-800"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Ficha</span>
                                </button>

                                {canChangeStatus && (
                                  <div
                                    className="relative"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenUserMenuId((prev) => (prev === u.id ? null : u.id))
                                      }
                                      aria-label={`Más acciones para ${u.displayName}`}
                                      className="rounded-xl glass-control p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                                    >
                                      <MoreVertical className="w-3.5 h-3.5" />
                                    </button>

                                    {openUserMenuId === u.id && (
                                      <div className="absolute right-0 mt-1.5 w-44 rounded-2xl glass-floating p-1.5 z-30 text-left space-y-0.5">
                                        {u.status === 'ACTIVE' ? (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setOpenUserMenuId(null);
                                                setStatusReason('');
                                                setSuspendedUntilDate('');
                                                setStatusModal({ user: u, nextStatus: 'SUSPENDED' });
                                              }}
                                              className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
                                            >
                                              <Ban className="w-3.5 h-3.5" />
                                              <span>Suspender cuenta</span>
                                            </button>
                                            {isAdmin && (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setOpenUserMenuId(null);
                                                  setStatusReason('');
                                                  setSuspendedUntilDate('');
                                                  setStatusModal({ user: u, nextStatus: 'BLOCKED' });
                                                }}
                                                className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10"
                                              >
                                                <Lock className="w-3.5 h-3.5" />
                                                <span>Bloquear cuenta</span>
                                              </button>
                                            )}
                                          </>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOpenUserMenuId(null);
                                              setStatusReason('Reactivación tras revisión');
                                              setStatusModal({ user: u, nextStatus: 'ACTIVE' });
                                            }}
                                            className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
                                          >
                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                            <span>Reactivar cuenta</span>
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* 3. ROLES Y PERMISOS */}
          {tab === 'roles' && rolesData && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Asignación inicial de SUPERADMIN en Supabase
                    </h2>
                    <p className="text-xs text-slate-500">
                      Por seguridad, MyStudent nunca asciende automáticamente a ningún usuario a SUPERADMIN.{' '}
                      {rolesData.hasSuperAdmin
                        ? `Hay ${rolesData.counts.SUPERADMIN} cuenta(s) SUPERADMIN activa(s).`
                        : 'Actualmente no existe ningún SUPERADMIN asignado; ejecuta este SQL manualmente en Supabase SQL Editor:'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(rolesData.manualSuperAdminSql);
                      showToast('SQL copiado al portapapeles.', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar SQL</span>
                  </button>
                </div>
                <pre className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto">
                  {rolesData.manualSuperAdminSql}
                </pre>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {rolesData.roles.map((r) => (
                  <div
                    key={r.role}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-semibold text-blue-600">{r.role}</p>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                          {r.title}
                        </h3>
                      </div>
                      <span className="font-mono text-sm font-bold tabular-nums text-slate-700 dark:text-slate-200">
                        {rolesData.counts[r.role] || 0} usuarios
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{r.description}</p>
                    <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                      {r.permissions.map((perm) => (
                        <li key={perm} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{perm}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. MODERACIÓN (Y SUPERVISIÓN DE CLASES Y GRUPOS) */}
          {tab === 'moderation' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Cola de reportes ({reports.length})
                    </h2>
                    <div className="flex gap-2">
                      <select
                        value={reportStatusFilter}
                        onChange={(e) => setReportStatusFilter(e.target.value)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                      >
                        <option value="ALL">Todos los estados</option>
                        <option value="PENDING">Pendientes</option>
                        <option value="IN_REVIEW">En revisión</option>
                        <option value="RESOLVED">Resueltos</option>
                        <option value="DISMISSED">Descartados</option>
                      </select>
                      <select
                        value={reportPriorityFilter}
                        onChange={(e) => setReportPriorityFilter(e.target.value)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                      >
                        <option value="ALL">Todas las prioridades</option>
                        <option value="HIGH">Alta</option>
                        <option value="MEDIUM">Media</option>
                        <option value="LOW">Baja</option>
                      </select>
                    </div>
                  </div>

                  {reports.length === 0 ? (
                    <EmptyState
                      icon={<AlertTriangle className="w-5 h-5" />}
                      title="No hay reportes en esta vista"
                      description="Cuando un estudiante reporte un comportamiento o contenido público aparecerá aquí."
                    />
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {reports.map((r) => (
                        <div key={r.id} className="py-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-sm font-medium text-slate-900 dark:text-white">
                                {r.reason}
                              </p>
                              <p className="text-xs text-slate-500">
                                Por {r.reporterName} · Tipo: {r.targetType} · Prioridad: {r.priority} · Estado:{' '}
                                {r.status}
                              </p>
                            </div>
                            <span className="text-xs text-slate-400 tabular-nums shrink-0">
                              {new Date(r.createdAt).toLocaleDateString('es-ES')}
                            </span>
                          </div>
                          {r.targetPreview && (
                            <p className="rounded-lg bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                              Vista previa segura: {r.targetPreview}
                            </p>
                          )}
                          {r.details && (
                            <p className="text-xs text-slate-600 dark:text-slate-300">{r.details}</p>
                          )}
                          {(r.status === 'PENDING' || r.status === 'IN_REVIEW') && (
                            <div className="flex flex-col sm:flex-row gap-2 pt-1">
                              <input
                                type="text"
                                value={resolutionNotes[r.id] || ''}
                                onChange={(e) =>
                                  setResolutionNotes((prev) => ({ ...prev, [r.id]: e.target.value }))
                                }
                                placeholder="Nota de resolución..."
                                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                              />
                              <div className="flex flex-wrap gap-2">
                                {r.targetType === 'POST' && (
                                  <button
                                    type="button"
                                    onClick={() => resolveReport(r.id, 'RESOLVED', 'DELETE_POST')}
                                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                                  >
                                    Ocultar post
                                  </button>
                                )}
                                {r.targetType === 'COMMENT' && (
                                  <button
                                    type="button"
                                    onClick={() => resolveReport(r.id, 'RESOLVED', 'DELETE_COMMENT')}
                                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                                  >
                                    Borrar comentario
                                  </button>
                                )}
                                {r.targetType === 'STUDY_ROOM' && (
                                  <button
                                    type="button"
                                    onClick={() => resolveReport(r.id, 'RESOLVED', 'DISABLE_ROOM')}
                                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                                  >
                                    Deshabilitar sala
                                  </button>
                                )}
                                {r.targetType === 'STUDY_ROOM_MESSAGE' && (
                                  <button
                                    type="button"
                                    onClick={() => resolveReport(r.id, 'RESOLVED', 'DELETE_ROOM_MESSAGE')}
                                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                                  >
                                    Retirar mensaje
                                  </button>
                                )}
                                {r.targetType === 'STUDY_ROOM_MATERIAL' && (
                                  <button
                                    type="button"
                                    onClick={() => resolveReport(r.id, 'RESOLVED', 'DELETE_ROOM_MATERIAL')}
                                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                                  >
                                    Retirar material
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => resolveReport(r.id, 'RESOLVED')}
                                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                                >
                                  Resolver
                                </button>
                                <button
                                  type="button"
                                  onClick={() => resolveReport(r.id, 'DISMISSED')}
                                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
                                >
                                  Descartar
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Historial de moderación ({modActions.length})
                  </h2>
                  {modActions.length === 0 ? (
                    <p className="text-xs text-slate-500">Sin acciones registradas.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                      {modActions.map((a) => (
                        <div key={a.id} className="py-3 text-xs">
                          <p className="font-medium text-slate-800 dark:text-slate-200">
                            {a.actionType} · {a.moderatorName}
                          </p>
                          <p className="text-slate-500 mt-0.5">{a.reason}</p>
                          <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                            {new Date(a.createdAt).toLocaleString('es-ES')}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {/* Community oversight (Classes & Study Groups) */}
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Supervisión de clases y grupos
                  </h2>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={commQuery}
                      onChange={(e) => setCommQuery(e.target.value)}
                      placeholder="Filtrar por nombre..."
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={loadReportsAndCommunities}
                      className="rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-1.5 text-xs font-medium text-white"
                    >
                      Filtrar
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Clases ({classesList.length})
                    </h3>
                    {classesList.length === 0 ? (
                      <p className="text-xs text-slate-500">No hay clases creadas.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                        {classesList.map((c) => (
                          <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-medium text-slate-900 dark:text-white">{c.name}</p>
                              <p className="text-xs text-slate-500">
                                {c.educationLevel} · {c.course} · Creador: {c.ownerName} · {c.memberCount} miembros
                              </p>
                            </div>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => deleteCommunity('class', c.id)}
                                className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                                title="Eliminar clase"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Grupos de estudio ({groupsList.length})
                    </h3>
                    {groupsList.length === 0 ? (
                      <p className="text-xs text-slate-500">No hay grupos creados.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                        {groupsList.map((g) => (
                          <div key={g.id} className="py-2.5 flex items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-medium text-slate-900 dark:text-white">{g.name}</p>
                              <p className="text-xs text-slate-500">
                                Creador: {g.ownerName} · {g.memberCount} miembros
                              </p>
                            </div>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => deleteCommunity('group', g.id)}
                                className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                                title="Eliminar grupo"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* 4B. SALAS DE ESTUDIO (SUPERVISIÓN Y MODERACIÓN) */}
          {tab === 'study_rooms' && (
            <div className="space-y-6">
              {!adminSrSchemaReady ? (
                <div className="rounded-3xl glass-panel border border-amber-300 dark:border-amber-800 p-6 text-xs text-amber-800 dark:text-amber-200 space-y-2">
                  <p className="font-semibold text-sm">Migración SQL pendiente</p>
                  <p>
                    Aplica manualmente <code className="font-mono">supabase/manual_migrations/202601010019_study_rooms.sql</code> en Supabase para habilitar la supervisión de Salas de Estudio.
                  </p>
                </div>
              ) : (
                <>
                  {adminSrSummary && (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <div className="rounded-2xl glass-panel p-4">
                        <p className="text-xs text-slate-500">Salas totales</p>
                        <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{adminSrSummary.total}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {adminSrSummary.publicCount} públicas · {adminSrSummary.privateCount} privadas
                        </p>
                      </div>
                      <div className="rounded-2xl glass-panel p-4">
                        <p className="text-xs text-slate-500">Salas activas</p>
                        <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-600">
                          {adminSrSummary.active}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {adminSrSummary.activeParticipants} miembros activos
                        </p>
                      </div>
                      <div className="rounded-2xl glass-panel p-4">
                        <p className="text-xs text-slate-500">Pausadas</p>
                        <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-600">
                          {adminSrSummary.paused}
                        </p>
                      </div>
                      <div className="rounded-2xl glass-panel p-4">
                        <p className="text-xs text-slate-500">Deshabilitadas</p>
                        <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-600">
                          {adminSrSummary.disabled}
                        </p>
                      </div>
                    </div>
                  )}

                  <section className="rounded-3xl glass-panel p-6 space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                          Supervisión de Salas de Estudio ({adminStudyRooms.length})
                        </h2>
                        <p className="text-xs text-slate-500">
                          Las salas privadas protegen su contenido interno y solo muestran metadatos seguros de moderación.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={adminSrQuery}
                          onChange={(e) => setAdminSrQuery(e.target.value)}
                          placeholder="Buscar sala, tema o anfitrión..."
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                        />
                        <select
                          value={adminSrVisFilter}
                          onChange={(e) => setAdminSrVisFilter(e.target.value)}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                        >
                          <option value="ALL">Todas</option>
                          <option value="PUBLIC">Públicas</option>
                          <option value="PRIVATE">Privadas</option>
                        </select>
                        <select
                          value={adminSrStatusFilter}
                          onChange={(e) => setAdminSrStatusFilter(e.target.value)}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                        >
                          <option value="ALL">Todos los estados</option>
                          <option value="ACTIVE">Activas</option>
                          <option value="PAUSED">Pausadas</option>
                          <option value="DISABLED">Deshabilitadas</option>
                        </select>
                        <button
                          type="button"
                          onClick={loadAdminStudyRooms}
                          className="rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-1.5 text-xs font-medium text-white"
                        >
                          Filtrar
                        </button>
                      </div>
                    </div>

                    {adminStudyRooms.length === 0 ? (
                      <EmptyState
                        icon={<Presentation className="w-5 h-5" />}
                        title="No hay salas que coincidan"
                        description="Las salas creadas por estudiantes aparecerán aquí para supervisión y moderación."
                      />
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {adminStudyRooms.map((sr) => (
                          <div key={sr.id} className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
                            <div className="space-y-1 min-w-0">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                {sr.name}{' '}
                                <span className="text-xs font-normal text-slate-500">
                                  · {sr.visibility} · {sr.subjectLabel}
                                </span>
                              </p>
                              <p className="text-slate-500 tabular-nums">
                                Anfitrión: {sr.creatorName} (@{sr.creatorUsername || 'usuario'}) ·{' '}
                                {sr.activeMembersCount}/{sr.maxParticipants} miembros · Estado:{' '}
                                <strong
                                  className={
                                    sr.status === 'DISABLED'
                                      ? 'text-red-600'
                                      : sr.status === 'PAUSED'
                                      ? 'text-amber-600'
                                      : 'text-emerald-600'
                                  }
                                >
                                  {sr.status}
                                </strong>
                                {sr.pendingReportsCount > 0 ? ` · ${sr.pendingReportsCount} reportes pendientes` : ''}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <input
                                type="text"
                                value={srModNote[sr.id] || ''}
                                onChange={(e) =>
                                  setSrModNote((prev) => ({ ...prev, [sr.id]: e.target.value }))
                                }
                                placeholder="Nota de moderación..."
                                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs w-44"
                              />
                              {sr.status !== 'ACTIVE' && (
                                <button
                                  type="button"
                                  onClick={() => void updateStudyRoomStatus(sr.id, 'ACTIVE')}
                                  className="rounded-lg bg-emerald-600 text-white px-2.5 py-1.5 font-medium"
                                >
                                  Reactivar
                                </button>
                              )}
                              {sr.status === 'ACTIVE' && (
                                <button
                                  type="button"
                                  onClick={() => void updateStudyRoomStatus(sr.id, 'PAUSED')}
                                  className="rounded-lg bg-amber-600 text-white px-2.5 py-1.5 font-medium"
                                >
                                  Pausar
                                </button>
                              )}
                              {sr.status !== 'DISABLED' && (
                                <button
                                  type="button"
                                  onClick={() => void updateStudyRoomStatus(sr.id, 'DISABLED')}
                                  className="rounded-lg bg-red-600 text-white px-2.5 py-1.5 font-medium"
                                >
                                  Deshabilitar
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          )}

          {/* 5. SOPORTE */}
          {tab === 'tickets' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Tickets de soporte ({tickets.length})
                    </h2>
                    <div className="flex gap-2">
                      <select
                        value={ticketStatusFilter}
                        onChange={(e) => setTicketStatusFilter(e.target.value)}
                        className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                      >
                        <option value="ALL">Todos estados</option>
                        <option value="OPEN">OPEN</option>
                        <option value="IN_REVIEW">IN_REVIEW</option>
                        <option value="AWAITING_REPLY">AWAITING_REPLY</option>
                        <option value="RESOLVED">RESOLVED</option>
                        <option value="CLOSED">CLOSED</option>
                      </select>
                      <select
                        value={ticketPriorityFilter}
                        onChange={(e) => setTicketPriorityFilter(e.target.value)}
                        className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                      >
                        <option value="ALL">Todas prioridades</option>
                        <option value="URGENT">URGENT</option>
                        <option value="HIGH">HIGH</option>
                        <option value="MEDIUM">MEDIUM</option>
                        <option value="LOW">LOW</option>
                      </select>
                    </div>
                  </div>
                  {tickets.length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        icon={<LifeBuoy className="w-5 h-5" />}
                        title="Sin tickets"
                        description="No hay solicitudes de soporte que coincidan con el filtro."
                      />
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[520px] overflow-y-auto">
                      {tickets.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => openStaffTicket(t)}
                          className={`w-full text-left px-5 py-3.5 ${
                            activeTicket?.id === t.id
                              ? 'bg-blue-50/60 dark:bg-blue-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                            {t.subject}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                            {t.authorName} · {t.priority} · {t.status}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col min-h-[480px]">
                  {!activeTicket ? (
                    <div className="flex-1 flex items-center justify-center">
                      <p className="text-sm text-slate-500">Selecciona un ticket para gestionarlo.</p>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                            {activeTicket.subject}
                          </h3>
                          <p className="text-xs text-slate-500">
                            {activeTicket.authorName} (@{activeTicket.authorUsername || 'usuario'}) ·{' '}
                            {activeTicket.category}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={activeTicket.assignedTo || ''}
                            onChange={(e) =>
                              patchActiveTicket({ assignedTo: e.target.value || null })
                            }
                            aria-label="Asignar responsable"
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                          >
                            <option value="">Sin asignar</option>
                            {staffList.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.displayName} ({st.role})
                              </option>
                            ))}
                          </select>
                          <select
                            value={activeTicket.priority || 'MEDIUM'}
                            onChange={(e) => patchActiveTicket({ priority: e.target.value })}
                            aria-label="Prioridad"
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                          >
                            <option value="LOW">LOW</option>
                            <option value="MEDIUM">MEDIUM</option>
                            <option value="HIGH">HIGH</option>
                            <option value="URGENT">URGENT</option>
                          </select>
                          <select
                            value={activeTicket.status}
                            onChange={(e) => patchActiveTicket({ status: e.target.value })}
                            aria-label="Estado"
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium"
                          >
                            <option value="OPEN">OPEN</option>
                            <option value="IN_REVIEW">IN_REVIEW</option>
                            <option value="AWAITING_REPLY">AWAITING_REPLY</option>
                            <option value="RESOLVED">RESOLVED</option>
                            <option value="CLOSED">CLOSED</option>
                          </select>
                        </div>
                      </div>

                      <div className="flex-1 overflow-y-auto py-4 space-y-3 max-h-[300px]">
                        {ticketMessages.map((m) => (
                          <div
                            key={m.id}
                            className={`rounded-xl border p-3.5 text-sm ${
                              m.isInternalNote
                                ? 'border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50'
                            }`}
                          >
                            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                              {m.senderName} · {m.senderRole}
                              {m.isInternalNote ? ' · Nota interna' : ''}
                            </p>
                            <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-100">
                              {m.body}
                            </p>
                          </div>
                        ))}

                        {ticketEvents.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                            <p className="text-[11px] font-semibold text-slate-400">
                              Historial del ticket
                            </p>
                            {ticketEvents.map((ev) => (
                              <p
                                key={ev.id}
                                className="text-[11px] text-slate-500 tabular-nums"
                              >
                                {new Date(ev.createdAt).toLocaleString('es-ES')} · {ev.actorName}:{' '}
                                {ev.eventType}
                                {ev.toValue ? ` (${ev.toValue})` : ''}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>

                      <form
                        onSubmit={sendTicketReply}
                        className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2"
                      >
                        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={isInternalNote}
                            onChange={(e) => setIsInternalNote(e.target.checked)}
                          />
                          <span>Guardar como nota interna (invisible para el estudiante)</span>
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={ticketReply}
                            onChange={(e) => setTicketReply(e.target.value)}
                            placeholder="Responder al ticket (notifica por app, Push y email)..."
                            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                          />
                          <button
                            type="submit"
                            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                          >
                            Enviar
                          </button>
                        </div>
                      </form>
                    </>
                  )}
                </section>
              </div>

              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-600" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Consultas desde la Landing pública ({contactMessages.length})
                  </h2>
                </div>
                {contactMessages.length === 0 ? (
                  <p className="text-xs text-slate-500">No hay consultas públicas recibidas todavía.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {contactMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white">
                            {msg.name} · <span className="text-slate-500 font-normal">{msg.email}</span> ·{' '}
                            <span className="font-mono text-blue-600">{msg.topic}</span>
                          </p>
                          <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                            {msg.message}
                          </p>
                          <p className="text-[11px] text-slate-400 tabular-nums">
                            {new Date(msg.createdAt).toLocaleString('es-ES')} · Estado: {msg.status}
                          </p>
                        </div>
                        {msg.status !== 'RESOLVED' && (
                          <div className="flex items-center gap-2 shrink-0">
                            {msg.status === 'NEW' && (
                              <button
                                type="button"
                                onClick={() => updateContactStatus(msg.id, 'IN_REVIEW')}
                                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                En revisión
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => updateContactStatus(msg.id, 'RESOLVED')}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              Marcar resuelta
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 6. ANALÍTICAS */}
          {tab === 'analytics' && isAdmin && <AnalyticsView embedded />}

          {/* 7. NOTIFICACIONES Y EMAIL */}
          {tab === 'notifications' && isAdmin && (
            <NotificationsControlPanel
              data={notifData}
              loading={notifLoading}
              onRefresh={loadNotificationsCenter}
              onBroadcast={async (payload) => {
                const res = await apiFetch<{
                  recipientCount: number;
                  pushSent: number;
                  emailsSent: number;
                }>('/api/admin/notifications/broadcast', {
                  method: 'POST',
                  body: JSON.stringify(payload),
                });
                showToast(
                  `Difusión completada: ${res.recipientCount} avisos en app · ${res.pushSent} Push · ${res.emailsSent} emails.`,
                  'success'
                );
                void loadNotificationsCenter();
              }}
              onRetryEmail={async (id) => {
                const res = await apiFetch<{ ok: boolean; error?: string }>(
                  `/api/admin/notifications/email/${id}/retry`,
                  { method: 'POST' }
                );
                showToast(
                  res.ok ? 'Correo reenviado correctamente.' : res.error || 'No se pudo reenviar.',
                  res.ok ? 'success' : 'error'
                );
                void loadNotificationsCenter();
              }}
            />
          )}

          {/* 8. ESTADO DEL SISTEMA */}
          {tab === 'health' && isAdmin && (
            <SystemHealthControlPanel
              data={healthData}
              loading={healthLoading}
              onRefresh={loadSystemHealth}
              onUpdateIncident={async (id, status) => {
                await apiFetch(`/api/admin/incidents/${id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ status }),
                });
                showToast('Incidencia actualizada.', 'success');
                void loadSystemHealth();
                void loadOverview();
              }}
            />
          )}

          {/* 9. SEGURIDAD Y AUDITORÍA */}
          {tab === 'security' && isAdmin && (
            <SecurityAuditControlPanel
              data={securityData}
              loading={securityLoading}
              onRefresh={loadSecurity}
            />
          )}

          {/* 10. BACKUPS Y RECUPERACIÓN */}
          {tab === 'backups' && isAdmin && (
            <BackupsControlPanel
              data={backupsData}
              loading={backupsLoading}
              onRefresh={loadBackups}
            />
          )}

          {/* 11. CONFIGURACIÓN GLOBAL */}
          {tab === 'settings' && isAdmin && (
            <SettingsControlPanel
              settings={settings}
              viewerIsSuperAdmin={viewerIsSuperAdmin}
              seasonsList={seasonsList}
              onSaveSettings={async (next) => {
                try {
                  const res = await apiFetch<{ settings: FullPlatformSettings }>(
                    '/api/admin/settings',
                    {
                      method: 'PATCH',
                      body: JSON.stringify(next),
                    }
                  );
                  setSettings(res.settings);
                  showToast('Configuración global guardada.', 'success');
                } catch (err) {
                  showToast(
                    err instanceof Error ? err.message : 'No se pudo guardar la configuración.',
                    'error'
                  );
                }
              }}
              onCreateSeason={async (payload) => {
                try {
                  await apiFetch('/api/admin/seasons', {
                    method: 'POST',
                    body: JSON.stringify({
                      ...payload,
                      startsAt: new Date().toISOString(),
                    }),
                  });
                  showToast('Temporada creada.', 'success');
                  void loadSettingsAndSeasons();
                } catch (err) {
                  showToast(
                    err instanceof Error ? err.message : 'No se pudo crear la temporada.',
                    'error'
                  );
                }
              }}
              onActivateSeason={async (id) => {
                try {
                  await apiFetch(`/api/admin/seasons/${id}/activate`, { method: 'PATCH' });
                  showToast('Temporada activada.', 'success');
                  void loadSettingsAndSeasons();
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'No se pudo activar.', 'error');
                }
              }}
              onFinalizeSeason={async (id) => {
                try {
                  const res = await apiFetch<{ count: number }>(
                    `/api/admin/seasons/${id}/finalize`,
                    { method: 'POST' }
                  );
                  showToast(
                    `Temporada finalizada. Premios entregados a ${res.count} participantes.`,
                    'success'
                  );
                  void loadSettingsAndSeasons();
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'No se pudo finalizar.', 'error');
                }
              }}
            />
          )}
          {/* 12. SELECCIÓN DE PERSONAL */}
          {tab === 'recruitment' && (isAdmin || recruitmentReviewAllowed) && (
            <AdminRecruitmentPanel />
          )}

          {/* 13. ACADEMIA CMS */}
          {tab === 'academy' && (isAdmin || canEditAcademy) && (
            <AdminAcademyPanel />
          )}

          {/* 14. LEGAL Y CUMPLIMIENTO */}
          {tab === 'legal' && isAdmin && (
            <AdminLegalCompliancePanel />
          )}

          {/* 15. INTELIGENCIA ARTIFICIAL */}
          {tab === 'ai' && isAdmin && <AdminAIPanel />}

          {/* 16. MÚSICA Y AUDIO DE ESTUDIO */}
          {tab === 'audio' && isAdmin && <AdminAudioPanel />}
        </>
      )}

      {/* Integral User Dossier Modal */}
      <AdminUserDossierModal
        userId={dossierUserId}
        onClose={() => setDossierUserId(null)}
        onUserUpdated={() => void loadUsers()}
      />

      {/* Status Confirmation Modal */}
      <Modal
        open={Boolean(statusModal)}
        onClose={() => setStatusModal(null)}
        title={
          statusModal?.nextStatus === 'BLOCKED'
            ? 'Confirmar bloqueo definitivo'
            : statusModal?.nextStatus === 'SUSPENDED'
            ? 'Confirmar suspensión de cuenta'
            : 'Reactivar cuenta de estudiante'
        }
        subtitle={statusModal ? `${statusModal.user.displayName} (${statusModal.user.email})` : ''}
      >
        {statusModal && (
          <form onSubmit={confirmStatusChange} className="space-y-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Justificación obligatoria para el registro de auditoría
              </label>
              <textarea
                rows={3}
                required={statusModal.nextStatus !== 'ACTIVE'}
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder="Explica el motivo de la medida..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            {statusModal.nextStatus === 'SUSPENDED' && (
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Fecha límite de suspensión (opcional — si queda vacía es indefinida hasta revisión)
                </label>
                <input
                  type="date"
                  value={suspendedUntilDate}
                  onChange={(e) => setSuspendedUntilDate(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                />
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusModal(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className={`rounded-lg px-4 py-2 font-semibold text-white ${
                  statusModal.nextStatus === 'ACTIVE'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                Confirmar acción
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Role Change Confirmation Modal */}
      <Modal
        open={Boolean(roleConfirmModal)}
        onClose={() => setRoleConfirmModal(null)}
        title="Confirmar cambio de rol"
        subtitle={
          roleConfirmModal
            ? `${roleConfirmModal.user.displayName} · ${roleConfirmModal.user.role} → ${roleConfirmModal.nextRole}`
            : ''
        }
      >
        {roleConfirmModal && (
          <div className="space-y-4 text-xs text-slate-600 dark:text-slate-300">
            <p>
              Esta acción actualizará inmediatamente los permisos de{' '}
              <strong>{roleConfirmModal.user.email}</strong> a{' '}
              <strong className="font-mono">{roleConfirmModal.nextRole}</strong> y quedará registrada en la auditoría inmutable.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRoleConfirmModal(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmRoleChange}
                className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700"
              >
                Confirmar cambio de rol
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
