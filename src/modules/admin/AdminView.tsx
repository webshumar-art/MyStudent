import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Award,
  Ban,
  BarChart3,
  Bell,
  BellRing,
  BookOpen,
  CheckCircle2,
  Copy,
  Database,
  Eye,
  EyeOff,
  Gamepad2,
  GraduationCap,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  Lock,
  Mail,
  MoreVertical,
  Music2,
  Pencil,
  Pin,
  Presentation,
  Radio,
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
import { refreshPublicRuntimeConfig } from '../../lib/supabase.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { useGlobalRealtime } from '../../contexts/GlobalRealtimeContext.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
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
import { AdminPartyPanel } from './AdminPartyPanel.tsx';
import { AdminIntegrationsPanel } from './AdminIntegrationsPanel.tsx';
import { AdminCreatorPanel } from './AdminCreatorPanel.tsx';
import {
  AdminLivePresencePanel,
  LiveScreenInspectModal,
  formatRelativeOfflineTime,
  formatRouteLabel,
  type PresenceDirectoryUser,
} from './AdminLivePresencePanel.tsx';
import { AdminTargetedAlertsPanel } from './AdminTargetedAlertsPanel.tsx';
import {
  AdminAcademicOversightPanel,
  AdminGamificationFullPanel,
  AdminHideSeekPanel,
} from './AdminFullAppPanels.tsx';
import { AdminAdvancedSystemsPanel } from './AdminAdvancedSystemsPanel.tsx';
import { AdminUserDossierModal } from './AdminUserDossierModal.tsx';
import { AdminStudyRoomManageModal } from './AdminStudyRoomManageModal.tsx';
import type { UserRole } from '../../types/mystudent.ts';

type ControlTab =
  | 'overview'
  | 'presence'
  | 'alerts'
  | 'users'
  | 'roles'
  | 'moderation'
  | 'study_rooms'
  | 'party'
  | 'hideseek'
  | 'gamification'
  | 'advanced_systems'
  | 'academic'
  | 'tickets'
  | 'recruitment'
  | 'academy'
  | 'legal'
  | 'ai'
  | 'integrations'
  | 'creator'
  | 'audio'
  | 'analytics'
  | 'notifications'
  | 'health'
  | 'security'
  | 'backups'
  | 'settings';

interface OverviewMetrics {
  totalUsers: number;
  onlineUsersNow?: number;
  hideSeekRoomsCount?: number;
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
  studyCoins?: number;
  createdAt: string;
  lastActiveAt: string | null;
  lastSeenAt?: string | null;
  isOnline?: boolean;
  liveRoute?: string | null;
  liveSubTab?: string | null;
  liveActivity?: string | null;
  roomContext?: string | null;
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
  const { onlineUsersById, subscribeAdminPresence } = useGlobalRealtime();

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
  const [inspectTargetUser, setInspectTargetUser] = useState<PresenceDirectoryUser | null>(null);
  const [preselectedAlertUserId, setPreselectedAlertUserId] = useState<string | null>(null);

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
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);
  const [newUserForm, setNewUserForm] = useState({
    displayName: '',
    email: '',
    password: '',
    username: '',
    role: 'STUDENT' as UserRole,
    educationLevel: 'ESO',
    course: '',
    xp: 0,
    studyCoins: 0,
    emailVerified: true,
    onboardingCompleted: true,
  });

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
    Array<{
      id: string;
      name: string;
      description?: string;
      course: string;
      educationLevel: string;
      ownerName: string;
      memberCount: number;
    }>
  >([]);
  const [groupsList, setGroupsList] = useState<
    Array<{ id: string; name: string; description: string; ownerName: string; memberCount: number }>
  >([]);
  const [editingCommunity, setEditingCommunity] = useState<{
    type: 'class' | 'group';
    id: string;
    name: string;
    description: string;
    course: string;
    educationLevel: string;
  } | null>(null);
  const [savingCommunity, setSavingCommunity] = useState(false);
  const [adminPosts, setAdminPosts] = useState<
    Array<{
      id: string;
      content: string;
      scopeType: string;
      isPinned: boolean;
      isDeleted: boolean;
      createdAt: string;
      authorName: string;
      authorUsername: string | null;
    }>
  >([]);
  const [postQuery, setPostQuery] = useState('');
  const [postVisFilter, setPostVisFilter] = useState<'ALL' | 'VISIBLE' | 'HIDDEN'>('ALL');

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
  const [managingStudyRoomId, setManagingStudyRoomId] = useState<string | null>(null);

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

      const pQs = new URLSearchParams();
      if (postQuery.trim()) pQs.set('q', postQuery.trim());
      if (postVisFilter !== 'ALL') pQs.set('visibility', postVisFilter);

      const [repRes, commRes, postsRes] = await Promise.all([
        apiFetch<{ reports?: ReportRow[]; actions?: ModActionRow[] }>(
          `/api/admin/reports?${rQs.toString()}`
        ),
        apiFetch<{ classes?: typeof classesList; groups?: typeof groupsList }>(
          `/api/admin/communities?q=${encodeURIComponent(commQuery)}`
        ),
        apiFetch<{ posts?: typeof adminPosts }>(`/api/admin/posts?${pQs.toString()}`),
      ]);
      setReports(Array.isArray(repRes.reports) ? repRes.reports : []);
      setModActions(Array.isArray(repRes.actions) ? repRes.actions : []);
      setClassesList(Array.isArray(commRes.classes) ? commRes.classes : []);
      setGroupsList(Array.isArray(commRes.groups) ? commRes.groups : []);
      setAdminPosts(Array.isArray(postsRes.posts) ? postsRes.posts : []);
    } catch {
      showToast('No se pudo cargar moderación y comunidades.', 'error');
    }
  }, [reportStatusFilter, reportPriorityFilter, commQuery, postQuery, postVisFilter, showToast]);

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

  useEffect(() => {
    if (!isStaff) return;
    if (tab === 'overview' || tab === 'users') {
      subscribeAdminPresence(true);
      return () => {
        subscribeAdminPresence(false);
      };
    }
    return undefined;
  }, [isStaff, tab, subscribeAdminPresence]);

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

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingUser(true);
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(newUserForm),
      });
      showToast('Usuario creado correctamente.', 'success');
      setCreateUserOpen(false);
      setNewUserForm({
        displayName: '',
        email: '',
        password: '',
        username: '',
        role: 'STUDENT',
        educationLevel: 'ESO',
        course: '',
        xp: 0,
        studyCoins: 0,
        emailVerified: true,
        onboardingCompleted: true,
      });
      void loadUsers();
      void loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear el usuario.', 'error');
    } finally {
      setCreatingUser(false);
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

  const saveCommunityEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCommunity) return;
    setSavingCommunity(true);
    try {
      await apiFetch(`/api/admin/communities/${editingCommunity.type}/${editingCommunity.id}`, {
        method: 'PATCH',
        body: JSON.stringify(
          editingCommunity.type === 'class'
            ? {
                name: editingCommunity.name,
                description: editingCommunity.description,
                course: editingCommunity.course,
                educationLevel: editingCommunity.educationLevel,
              }
            : {
                name: editingCommunity.name,
                description: editingCommunity.description,
              }
        ),
      });
      showToast('Comunidad actualizada correctamente.', 'success');
      setEditingCommunity(null);
      void loadReportsAndCommunities();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar.', 'error');
    } finally {
      setSavingCommunity(false);
    }
  };

  const togglePostAction = async (postId: string, patch: { isDeleted?: boolean; isPinned?: boolean }) => {
    try {
      await apiFetch(`/api/admin/posts/${postId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      showToast('Publicación actualizada.', 'success');
      void loadReportsAndCommunities();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar el post.', 'error');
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
        { id: 'overview', label: 'Mosaico Global', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
        { id: 'presence', label: 'Presencia en vivo', icon: <Radio className="w-3.5 h-3.5" /> },
        { id: 'health', label: 'Estado del sistema', icon: <Activity className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'settings', label: 'Configuración global', icon: <Settings className="w-3.5 h-3.5" />, adminOnly: true },
      ],
    },
    {
      id: 'community',
      label: 'Usuarios y salas',
      items: [
        { id: 'users', label: 'Usuarios', icon: <Users className="w-3.5 h-3.5" /> },
        { id: 'roles', label: 'Roles y permisos', icon: <KeyRound className="w-3.5 h-3.5" /> },
        { id: 'moderation', label: 'Moderación', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
        { id: 'study_rooms', label: 'Salas de Estudio', icon: <Presentation className="w-3.5 h-3.5" /> },
        { id: 'party', label: 'MyStudent Party', icon: <Gamepad2 className="w-3.5 h-3.5" /> },
        { id: 'hideseek', label: 'Hide & Seek 3D', icon: <Eye className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'tickets', label: 'Soporte', icon: <LifeBuoy className="w-3.5 h-3.5" /> },
      ],
    },
    {
      id: 'content',
      label: 'Contenido y app',
      items: [
        { id: 'academic', label: 'Académico global', icon: <BookOpen className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'gamification', label: 'Tienda y Gamificación', icon: <Award className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'advanced_systems', label: 'Quiz Arena y Sistemas', icon: <Sparkles className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'academy', label: 'MyStudent Academy', icon: <GraduationCap className="w-3.5 h-3.5" />, academyOnly: true },
        { id: 'ai', label: 'MyStudent AI', icon: <Sparkles className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'integrations', label: 'AI Connect', icon: <Link2 className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'creator', label: 'Creator Program', icon: <Award className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'audio', label: 'Música y Audio', icon: <Music2 className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'legal', label: 'Legal y cumplimiento', icon: <Scale className="w-3.5 h-3.5" />, adminOnly: true },
      ],
    },
    {
      id: 'management',
      label: 'Gestión y alertas',
      items: [
        { id: 'alerts', label: 'Alertas emergentes', icon: <BellRing className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'notifications', label: 'Notificaciones y Email', icon: <Bell className="w-3.5 h-3.5" />, adminOnly: true },
        { id: 'recruitment', label: 'Selección de personal', icon: <UserCheck className="w-3.5 h-3.5" />, recruitmentOnly: true },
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

  const liveOnlineCount = Math.max(
    Object.keys(onlineUsersById).length,
    metrics?.onlineUsersNow || 0
  );

  const allMosaicCards: Array<{
    tabId: ControlTab;
    title: string;
    description: string;
    badge?: string;
    tone: string;
    icon: React.ReactNode;
    visible: boolean;
  }> = [
    {
      tabId: 'presence',
      title: 'Radar de Presencia y Visor en Vivo',
      description: 'Quién está conectado, última conexión, ruta actual y pantalla en tiempo real silenciosa.',
      badge: `${liveOnlineCount} en línea`,
      tone: 'border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300',
      icon: <Radio className="w-5 h-5" />,
      visible: true,
    },
    {
      tabId: 'alerts',
      title: 'Alertas Emergentes en Tiempo Real',
      description: 'Envía avisos modales globales, solo al staff o a usuarios concretos con confirmación.',
      badge: 'Modal directo',
      tone: 'border-rose-200/80 dark:border-rose-900/60 bg-rose-500/8 text-rose-700 dark:text-rose-300',
      icon: <BellRing className="w-5 h-5" />,
      visible: isAdmin,
    },
    {
      tabId: 'users',
      title: 'Usuarios y Expedientes',
      description: 'Gestiona cuentas, roles, monedas, XP, contraseñas, expulsiones y auditoría individual.',
      badge: metrics ? `${metrics.totalUsers} cuentas` : undefined,
      tone: 'border-blue-200/80 dark:border-blue-900/60 bg-blue-500/8 text-blue-700 dark:text-blue-300',
      icon: <Users className="w-5 h-5" />,
      visible: true,
    },
    {
      tabId: 'study_rooms',
      title: 'Salas de Estudio',
      description: 'Supervisa salas activas, expulsa o readmite usuarios expulsados y modera el chat.',
      tone: 'border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-500/8 text-indigo-700 dark:text-indigo-300',
      icon: <Presentation className="w-5 h-5" />,
      visible: true,
    },
    {
      tabId: 'party',
      title: 'MyStudent Party',
      description: 'Configura minijuegos 2D, salas, sanciones, telemetría, mantenimiento y Quick Switch.',
      tone: 'border-violet-200/80 dark:border-violet-900/60 bg-violet-500/8 text-violet-700 dark:text-violet-300',
      icon: <Gamepad2 className="w-5 h-5" />,
      visible: true,
    },
    {
      tabId: 'hideseek',
      title: 'Hide & Seek 3D',
      description: 'Controla partidas 3D en vivo, expulsa jugadores conflictivos o cierra salas al instante.',
      badge: metrics && (metrics.hideSeekRoomsCount || 0) > 0 ? `${metrics.hideSeekRoomsCount} salas` : undefined,
      tone: 'border-purple-200/80 dark:border-purple-900/60 bg-purple-500/8 text-purple-700 dark:text-purple-300',
      icon: <Eye className="w-5 h-5" />,
      visible: isAdmin,
    },
    {
      tabId: 'gamification',
      title: 'Tienda, Misiones, Logros y Retos',
      description: 'Crea y edita artículos de Study Coins, misiones diarias/semanales, logros y retos.',
      tone: 'border-amber-200/80 dark:border-amber-900/60 bg-amber-500/8 text-amber-700 dark:text-amber-300',
      icon: <Award className="w-5 h-5" />,
      visible: isAdmin,
    },
    {
      tabId: 'academic',
      title: 'Supervisión Académica Global',
      description: 'Inspecciona y modera asignaturas, tareas, exámenes y apuntes de toda la comunidad.',
      tone: 'border-sky-200/80 dark:border-sky-900/60 bg-sky-500/8 text-sky-700 dark:text-sky-300',
      icon: <BookOpen className="w-5 h-5" />,
      visible: isAdmin,
    },
    {
      tabId: 'moderation',
      title: 'Moderación y Comunidades',
      description: 'Resuelve reportes, edita clases o grupos y oculta o fija publicaciones.',
      badge: metrics && metrics.pendingReports > 0 ? `${metrics.pendingReports} pendientes` : undefined,
      tone: 'border-orange-200/80 dark:border-orange-900/60 bg-orange-500/8 text-orange-700 dark:text-orange-300',
      icon: <AlertTriangle className="w-5 h-5" />,
      visible: true,
    },
    {
      tabId: 'tickets',
      title: 'Soporte y Consultas Públicas',
      description: 'Atiende tickets internos, responde mensajes de contacto y asigna responsables.',
      badge: metrics && metrics.openTickets > 0 ? `${metrics.openTickets} abiertos` : undefined,
      tone: 'border-cyan-200/80 dark:border-cyan-900/60 bg-cyan-500/8 text-cyan-700 dark:text-cyan-300',
      icon: <LifeBuoy className="w-5 h-5" />,
      visible: true,
    },
    {
      tabId: 'academy',
      title: 'MyStudent Academy CMS',
      description: 'Gestiona cursos, lecciones, recursos didácticos y visibilidad de la academia.',
      tone: 'border-teal-200/80 dark:border-teal-900/60 bg-teal-500/8 text-teal-700 dark:text-teal-300',
      icon: <GraduationCap className="w-5 h-5" />,
      visible: isAdmin || canEditAcademy,
    },
    {
      tabId: 'ai',
      title: 'MyStudent AI',
      description: 'Controla prompts, modelos, cuotas de uso y políticas del asistente académico.',
      tone: 'border-fuchsia-200/80 dark:border-fuchsia-900/60 bg-fuchsia-500/8 text-fuchsia-700 dark:text-fuchsia-300',
      icon: <Sparkles className="w-5 h-5" />,
      visible: isAdmin,
    },
    {
      tabId: 'integrations',
      title: 'MyStudent AI Connect',
      description: 'Supervisa APIs de Drive, Docs, Classroom, Spotify, Canva y YouTube sin tokens.',
      tone: 'border-blue-200/80 dark:border-blue-900/60 bg-blue-500/8 text-blue-700 dark:text-blue-300',
      icon: <Link2 className="w-5 h-5" />,
      visible: isAdmin,
    },
    {
      tabId: 'creator',
      title: 'MyStudent Creator Program',
      description: 'Gestiona rangos, solicitudes, invitaciones, atribución, eventos, destacados y auditoría.',
      badge: 'Creator Hub',
      tone: 'border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-500/8 text-indigo-700 dark:text-indigo-300',
      icon: <Award className="w-5 h-5" />,
      visible: isAdmin,
    },
    {
      tabId: 'audio',
      title: 'Música y Audio de Estudio',
      description: 'Administra pistas lo-fi, emisoras ambientales y disponibilidad del reproductor global.',
      tone: 'border-pink-200/80 dark:border-pink-900/60 bg-pink-500/8 text-pink-700 dark:text-pink-300',
      icon: <Music2 className="w-5 h-5" />,
      visible: isAdmin,
    },
    {
      tabId: 'notifications',
      title: 'Notificaciones, Push y Email',
      description: 'Difusiones multicanal, reintentos de correo SMTP/Resend y suscripciones Web Push.',
      tone: 'border-yellow-200/80 dark:border-yellow-900/60 bg-yellow-500/8 text-yellow-700 dark:text-yellow-300',
      icon: <Bell className="w-5 h-5" />,
      visible: isAdmin,
    },
    {
      tabId: 'settings',
      title: 'Configuración Global de la Web',
      description: 'Activa o desactiva módulos, banner global, modo mantenimiento, marca y temporadas.',
      tone: 'border-slate-300/80 dark:border-slate-700 bg-slate-500/8 text-slate-700 dark:text-slate-200',
      icon: <Settings className="w-5 h-5" />,
      visible: isAdmin,
    },
    {
      tabId: 'roles',
      title: 'Roles y Matriz de Permisos',
      description: 'Revisa permisos RBAC por rol y configuración de privilegios SUPERADMIN.',
      tone: 'border-slate-300/80 dark:border-slate-700 bg-slate-500/8 text-slate-700 dark:text-slate-200',
      icon: <KeyRound className="w-5 h-5" />,
      visible: true,
    },
    {
      tabId: 'recruitment',
      title: 'Selección de Personal',
      description: 'Evalúa candidaturas a moderador o staff y asigna permisos específicos.',
      tone: 'border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300',
      icon: <UserCheck className="w-5 h-5" />,
      visible: isAdmin || recruitmentReviewAllowed,
    },
    {
      tabId: 'security',
      title: 'Seguridad y Auditoría Inmutable',
      description: 'Registro histórico de acciones críticas, inspecciones en vivo y sesiones.',
      tone: 'border-red-200/80 dark:border-red-900/60 bg-red-500/8 text-red-700 dark:text-red-300',
      icon: <Lock className="w-5 h-5" />,
      visible: isAdmin,
    },
    {
      tabId: 'analytics',
      title: 'Analíticas Agregadas',
      description: 'Métricas profundas de estudio, retención, cursos y uso de módulos.',
      tone: 'border-blue-200/80 dark:border-blue-900/60 bg-blue-500/8 text-blue-700 dark:text-blue-300',
      icon: <BarChart3 className="w-5 h-5" />,
      visible: isAdmin,
    },
    {
      tabId: 'health',
      title: 'Estado del Sistema e Incidencias',
      description: 'Salud del servidor, base de datos, WebSockets y gestión de incidencias técnicas.',
      badge: metrics && metrics.openIncidents > 0 ? `${metrics.openIncidents} incidencias` : undefined,
      tone: 'border-lime-200/80 dark:border-lime-900/60 bg-lime-500/8 text-lime-700 dark:text-lime-300',
      icon: <Activity className="w-5 h-5" />,
      visible: isAdmin,
    },
    {
      tabId: 'backups',
      title: 'Backups y Recuperación',
      description: 'Instantáneas de datos, verificación de integridad y exportación de respaldo.',
      tone: 'border-zinc-300/80 dark:border-zinc-700 bg-zinc-500/8 text-zinc-700 dark:text-zinc-300',
      icon: <HardDrive className="w-5 h-5" />,
      visible: isAdmin,
    },
    {
      tabId: 'legal',
      title: 'Legal y Cumplimiento RGPD',
      description: 'Textos legales, políticas de privacidad, consentimientos y exportaciones.',
      tone: 'border-stone-300/80 dark:border-stone-700 bg-stone-500/8 text-stone-700 dark:text-stone-300',
      icon: <Scale className="w-5 h-5" />,
      visible: isAdmin,
    },
  ];
  const mosaicCards = allMosaicCards.filter((c) => c.visible);

  return (
    <div className="space-y-6" onClick={() => openUserMenuId && setOpenUserMenuId(null)}>
      <div className="rounded-3xl ms-surface p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <ShieldCheck className="w-4 h-4" />
              <span>Centro de Control Integral · {profile?.role}</span>
            </div>
            <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Gobierno y operaciones de MyStudent
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tab !== 'overview' && (
              <button
                type="button"
                onClick={() => setTab('overview')}
                className="inline-flex items-center gap-1.5 rounded-2xl ms-surface-inset px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Mosaico</span>
              </button>
            )}

            {/* Primary 5-Category Segmented Navigation */}
            <div className="flex items-center gap-1 rounded-2xl ms-surface-inset p-1 overflow-x-auto max-w-full">
              {visibleCategories.map((cat) => {
                const isActiveCat = activeCategory?.id === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setTab(cat.items[0].id)}
                    className={`rounded-xl px-3 sm:px-3.5 py-2 min-h-[36px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isActiveCat
                        ? 'liquid-btn-primary text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Sub-items bar for selected category */}
        {activeCategory && activeCategory.items.length > 1 && (
          <div
            className="flex items-center gap-5 pt-3 border-t border-[var(--ms-border-subtle)] border-b border-b-[var(--ms-border-subtle)] overflow-x-auto"
            role="tablist"
          >
            {activeCategory.items.map((s) => {
              const active = tab === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(s.id)}
                  className={`relative inline-flex items-center gap-1.5 pb-2.5 pt-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[var(--ms-electric)]'
                      : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                  }`}
                >
                  {s.icon}
                  <span>{s.label}</span>
                  {active && (
                    <span className="pointer-events-none absolute left-0 right-0 -bottom-px h-[2px] rounded-full bg-[var(--ms-electric)]" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {loading && !metrics ? (
        <LoadingState rows={4} label="Cargando Centro de Control" />
      ) : (
        <>
          {/* 1. MOSAICO DE TARJETAS CON ACCESOS DIRECTOS */}
          {tab === 'overview' && metrics && (
            <div className="space-y-6">
              {/* Top Pulse Bar */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <button
                  type="button"
                  onClick={() => setTab('presence')}
                  className="text-left rounded-2xl ms-surface p-5 hover:border-emerald-400/70 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-slate-500">Conectados ahora</p>
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {liveOnlineCount}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    de {metrics.totalUsers} cuentas totales · Abrir radar →
                  </p>
                </button>

                <div className="rounded-2xl ms-surface p-5">
                  <p className="text-xs text-slate-500">Actividad DAU / MAU</p>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {metrics.activeUsers24h} / {metrics.activeUsers30d}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {metrics.totalStudyMinutes.toLocaleString('es-ES')} min estudiados totales
                  </p>
                </div>

                <div className="rounded-2xl ms-surface p-5">
                  <p className="text-xs text-slate-500">Comunidades y contenido</p>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {metrics.totalClasses + metrics.totalGroups}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {metrics.totalClasses} clases · {metrics.totalGroups} grupos · {metrics.totalPosts} posts
                  </p>
                </div>

                <div className="rounded-2xl ms-surface p-5">
                  <p className="text-xs text-slate-500">Operaciones pendientes</p>
                  <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-amber-600">
                    {metrics.pendingReports + metrics.openTickets + metrics.openIncidents}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {metrics.pendingReports} reportes · {metrics.openTickets} tickets · {metrics.openIncidents} incidencias
                  </p>
                </div>
              </div>

              {/* Mosaic Shortcuts Grid */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Mosaico de control integral (100% de la plataforma)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Acceso directo a cada módulo, juego, tienda, presencia en vivo y alertas de MyStudent.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {mosaicCards.map((card) => (
                    <button
                      key={card.tabId}
                      type="button"
                      onClick={() => setTab(card.tabId)}
                      className="group text-left rounded-3xl ms-surface p-5 flex flex-col justify-between gap-4 hover:shadow-md hover:-translate-y-0.5 transition-all"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${card.tone}`}>
                            {card.icon}
                          </div>
                          {card.badge && (
                            <span className="rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                              {card.badge}
                            </span>
                          )}
                        </div>
                        <div className="space-y-1">
                          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                            {card.title}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">
                            {card.description}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                        Abrir módulo →
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-8 rounded-3xl ms-surface p-6 space-y-4">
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

                <section className="lg:col-span-4 rounded-3xl ms-surface p-6 space-y-3">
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
            <section className="rounded-3xl ms-surface p-4 sm:p-6 space-y-4">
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
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 min-h-[38px] text-xs w-full sm:w-52"
                  />
                  <Select
                    value={userRoleFilter}
                    onChange={setUserRoleFilter}
                    className="min-w-[148px] flex-1 sm:flex-none"
                    options={[
                      { value: 'ALL', label: 'Todos los roles' },
                      { value: 'STUDENT', label: 'STUDENT' },
                      { value: 'MODERATOR', label: 'MODERATOR' },
                      { value: 'ADMIN', label: 'ADMIN' },
                      { value: 'SUPERADMIN', label: 'SUPERADMIN' },
                    ]}
                  />
                  <Select
                    value={userStatusFilter}
                    onChange={setUserStatusFilter}
                    className="min-w-[152px] flex-1 sm:flex-none"
                    options={[
                      { value: 'ALL', label: 'Todos los estados' },
                      { value: 'ACTIVE', label: 'Activos' },
                      { value: 'SUSPENDED', label: 'Suspendidos' },
                      { value: 'BLOCKED', label: 'Bloqueados' },
                    ]}
                  />
                  <input
                    type="date"
                    value={userFromDate}
                    onChange={(e) => setUserFromDate(e.target.value)}
                    title="Registro desde"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 min-h-[38px] text-xs flex-1 sm:flex-none"
                  />
                  <input
                    type="date"
                    value={userToDate}
                    onChange={(e) => setUserToDate(e.target.value)}
                    title="Registro hasta"
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 min-h-[38px] text-xs flex-1 sm:flex-none"
                  />
                  <button
                    type="button"
                    onClick={loadUsers}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 dark:bg-blue-600 px-3.5 py-2 min-h-[38px] text-xs font-medium text-white whitespace-nowrap"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Filtrar</span>
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setCreateUserOpen(true)}
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white whitespace-nowrap"
                    >
                      <span>+ Crear usuario</span>
                    </button>
                  )}
                </div>
              </div>

              {users.length === 0 ? (
                <EmptyState
                  icon={<Users className="w-5 h-5" />}
                  title="Sin coincidencias"
                  description="No hay usuarios que coincidan con los filtros actuales."
                />
              ) : (
                <>
                  {/* Mobile cards for Admin Users */}
                  <div className="grid grid-cols-1 gap-3 md:hidden">
                    {users.map((u) => {
                      const isSelf = u.id === profile?.id;
                      const liveInfo = onlineUsersById[u.id];
                      const userIsOnline = Boolean(liveInfo || u.isOnline);
                      const liveRoute = liveInfo?.route || u.liveRoute || '';
                      const liveSubTab = liveInfo?.subTab || u.liveSubTab || '';
                      const liveActivity = liveInfo?.activity || u.liveActivity || '';
                      const lastSeenRef = u.lastSeenAt || u.lastActiveAt;

                      return (
                        <div key={u.id} className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/70 dark:bg-slate-900/60 p-3.5 space-y-2.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 dark:text-white truncate">{u.displayName}</p>
                              <p className="text-[11px] text-slate-500 truncate">
                                @{u.username || 'sin-usuario'} · {u.email}
                              </p>
                            </div>
                            <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-semibold">
                              {u.role}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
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
                            <span className="font-mono text-slate-500 tabular-nums">
                              Nv. {u.level} · {u.xp} XP · {u.studyCoins || 0} Coins
                            </span>
                          </div>

                          <div className="rounded-xl bg-slate-50/90 dark:bg-slate-950/60 px-3 py-2 text-[11px]">
                            {userIsOnline ? (
                              <p className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                ● En línea · {formatRouteLabel(liveRoute, liveSubTab)}
                                {liveActivity ? ` (${liveActivity})` : ''}
                              </p>
                            ) : (
                              <p className="text-slate-500">{formatRelativeOfflineTime(lastSeenRef)}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 pt-1">
                            {isAdmin && (
                              <button
                                type="button"
                                disabled={!userIsOnline}
                                onClick={() =>
                                  setInspectTargetUser({
                                    id: u.id,
                                    displayName: u.displayName,
                                    username: u.username,
                                    email: u.email,
                                    role: u.role,
                                    status: u.status,
                                    avatarUrl: null,
                                    isOnline: userIsOnline,
                                    lastSeenAt: lastSeenRef,
                                    route: liveRoute,
                                    subTab: liveSubTab,
                                    activity: liveActivity,
                                    roomContext: liveInfo?.roomContext || u.roomContext || '',
                                    viewportWidth: liveInfo?.viewportWidth || 1280,
                                    viewportHeight: liveInfo?.viewportHeight || 720,
                                    connectedAt: liveInfo?.connectedAt || null,
                                    lastPingAt: liveInfo?.lastPingAt || null,
                                    activeTabCount: liveInfo?.activeTabCount || 1,
                                  })
                                }
                                className={`flex-1 rounded-xl px-2.5 py-2 min-h-[40px] font-semibold inline-flex items-center justify-center gap-1 ${
                                  userIsOnline
                                    ? 'bg-blue-600 text-white'
                                    : 'ms-surface-inset text-slate-400 opacity-60 cursor-not-allowed'
                                }`}
                              >
                                <Radio className="w-3.5 h-3.5" />
                                <span>En vivo</span>
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPreselectedAlertUserId(u.id);
                                  setTab('alerts');
                                }}
                                aria-label="Enviar alerta modal directa"
                                className="rounded-xl ms-surface-inset px-3 py-2 min-h-[40px] text-amber-600 dark:text-amber-400"
                              >
                                <BellRing className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDossierUserId(u.id)}
                              className="rounded-xl ms-surface-inset px-3 py-2 min-h-[40px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Ficha</span>
                            </button>
                            {!isSelf && isAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setStatusReason('');
                                  setSuspendedUntilDate('');
                                  setStatusModal({
                                    user: u,
                                    nextStatus: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                                  });
                                }}
                                aria-label="Cambiar estado de usuario"
                                className="rounded-xl ms-surface-inset px-2.5 py-2 min-h-[40px] text-slate-600 dark:text-slate-300"
                              >
                                {u.status === 'ACTIVE' ? <Ban className="w-3.5 h-3.5 text-amber-600" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2.5 pr-4">Usuario</th>
                        <th className="py-2.5 pr-4">Rol</th>
                        <th className="py-2.5 pr-4">Estado</th>
                        <th className="py-2.5 pr-4">Presencia / Dónde está</th>
                        <th className="py-2.5 pr-4">Nivel / XP</th>
                        <th className="py-2.5 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {users.map((u) => {
                        const isSelf = u.id === profile?.id;
                        const liveInfo = onlineUsersById[u.id];
                        const userIsOnline = Boolean(liveInfo || u.isOnline);
                        const liveRoute = liveInfo?.route || u.liveRoute || '';
                        const liveSubTab = liveInfo?.subTab || u.liveSubTab || '';
                        const liveActivity = liveInfo?.activity || u.liveActivity || '';
                        const liveRoom = liveInfo?.roomContext || u.roomContext || '';
                        const lastSeenRef = u.lastSeenAt || u.lastActiveAt;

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
                                <Select
                                  value={u.role}
                                  onChange={(val) =>
                                    setRoleConfirmModal({
                                      user: u,
                                      nextRole: val as UserRole,
                                    })
                                  }
                                  className="min-w-[136px]"
                                  options={[
                                    { value: 'STUDENT', label: 'STUDENT' },
                                    { value: 'MODERATOR', label: 'MODERATOR' },
                                    ...(isSuperAdmin
                                      ? [
                                          { value: 'ADMIN', label: 'ADMIN' },
                                          { value: 'SUPERADMIN', label: 'SUPERADMIN' },
                                        ]
                                      : []),
                                  ]}
                                />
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
                            <td className="py-3 pr-4 max-w-[240px]">
                              {userIsOnline ? (
                                <div className="space-y-0.5">
                                  <p className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                    <span>En línea · {formatRouteLabel(liveRoute, liveSubTab)}</span>
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                    {liveActivity || 'Activo en MyStudent'}
                                    {liveRoom ? ` · ${liveRoom}` : ''}
                                  </p>
                                </div>
                              ) : (
                                <div className="space-y-0.5 text-slate-500">
                                  <p className="font-medium tabular-nums">
                                    {formatRelativeOfflineTime(lastSeenRef)}
                                  </p>
                                  {liveRoute && (
                                    <p className="text-[11px] truncate">
                                      Última ruta: {formatRouteLabel(liveRoute, liveSubTab)}
                                    </p>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="py-3 pr-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              Nv. {u.level} · {u.xp} XP · {u.studyCoins || 0} Coins
                            </td>
                            <td className="py-3 text-right whitespace-nowrap">
                              <div className="relative inline-flex items-center justify-end gap-1.5">
                                {isAdmin && (
                                  <button
                                    type="button"
                                    disabled={!userIsOnline}
                                    onClick={() =>
                                      setInspectTargetUser({
                                        id: u.id,
                                        displayName: u.displayName,
                                        username: u.username,
                                        email: u.email,
                                        role: u.role,
                                        status: u.status,
                                        avatarUrl: null,
                                        isOnline: userIsOnline,
                                        lastSeenAt: lastSeenRef,
                                        route: liveRoute,
                                        subTab: liveSubTab,
                                        activity: liveActivity,
                                        roomContext: liveRoom,
                                        viewportWidth: liveInfo?.viewportWidth || 1280,
                                        viewportHeight: liveInfo?.viewportHeight || 720,
                                        connectedAt: liveInfo?.connectedAt || null,
                                        lastPingAt: liveInfo?.lastPingAt || null,
                                        activeTabCount: liveInfo?.activeTabCount || 1,
                                      })
                                    }
                                    title={
                                      userIsOnline
                                        ? 'Ver pantalla en vivo (silencioso)'
                                        : 'Solo disponible cuando está en línea'
                                    }
                                    className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold ${
                                      userIsOnline
                                        ? 'bg-blue-600 text-white hover:bg-blue-700'
                                        : 'ms-surface-inset text-slate-400 cursor-not-allowed opacity-60'
                                    }`}
                                  >
                                    <Radio className="w-3.5 h-3.5" />
                                    <span>En vivo</span>
                                  </button>
                                )}

                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPreselectedAlertUserId(u.id);
                                      setTab('alerts');
                                    }}
                                    title="Enviar alerta modal directa"
                                    className="inline-flex items-center gap-1 rounded-xl ms-surface-inset px-2 py-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                                  >
                                    <BellRing className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => setDossierUserId(u.id)}
                                  className="inline-flex items-center gap-1 rounded-xl ms-surface-inset px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white/90 dark:hover:bg-slate-800"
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
                                      className="rounded-xl ms-surface-inset p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                                    >
                                      <MoreVertical className="w-3.5 h-3.5" />
                                    </button>

                                    {openUserMenuId === u.id && (
                                      <div className="absolute right-0 mt-1.5 w-44 rounded-2xl ms-spotlight-glass p-1.5 z-30 text-left space-y-0.5">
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
                </>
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
                    <div className="flex flex-wrap gap-2">
                      <Select
                        value={reportStatusFilter}
                        onChange={setReportStatusFilter}
                        className="min-w-[155px]"
                        options={[
                          { value: 'ALL', label: 'Todos los estados' },
                          { value: 'PENDING', label: 'Pendientes' },
                          { value: 'IN_REVIEW', label: 'En revisión' },
                          { value: 'RESOLVED', label: 'Resueltos' },
                          { value: 'DISMISSED', label: 'Descartados' },
                        ]}
                      />
                      <Select
                        value={reportPriorityFilter}
                        onChange={setReportPriorityFilter}
                        className="min-w-[165px]"
                        options={[
                          { value: 'ALL', label: 'Todas las prioridades' },
                          { value: 'HIGH', label: 'Alta' },
                          { value: 'MEDIUM', label: 'Media' },
                          { value: 'LOW', label: 'Baja' },
                        ]}
                      />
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
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingCommunity({
                                      type: 'class',
                                      id: c.id,
                                      name: c.name,
                                      description: c.description || '',
                                      course: c.course,
                                      educationLevel: c.educationLevel,
                                    })
                                  }
                                  className="rounded-lg p-1.5 text-slate-400 hover:text-blue-600"
                                  title="Editar clase"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteCommunity('class', c.id)}
                                  className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                                  title="Eliminar clase"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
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
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingCommunity({
                                      type: 'group',
                                      id: g.id,
                                      name: g.name,
                                      description: g.description || '',
                                      course: '',
                                      educationLevel: 'ESO',
                                    })
                                  }
                                  className="rounded-lg p-1.5 text-slate-400 hover:text-blue-600"
                                  title="Editar grupo"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteCommunity('group', g.id)}
                                  className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                                  title="Eliminar grupo"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Direct Posts Moderation */}
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Publicaciones de comunidad ({adminPosts.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Oculta, restaura o fija publicaciones directamente sin esperar un reporte.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={postQuery}
                      onChange={(e) => setPostQuery(e.target.value)}
                      placeholder="Buscar por contenido..."
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                    />
                    <Select
                      value={postVisFilter}
                      onChange={(val) =>
                        setPostVisFilter(val as 'ALL' | 'VISIBLE' | 'HIDDEN')
                      }
                      className="min-w-[125px]"
                      options={[
                        { value: 'ALL', label: 'Todas' },
                        { value: 'VISIBLE', label: 'Visibles' },
                        { value: 'HIDDEN', label: 'Ocultas' },
                      ]}
                    />
                    <button
                      type="button"
                      onClick={loadReportsAndCommunities}
                      className="rounded-lg bg-slate-900 dark:bg-blue-600 px-3 py-1.5 text-xs font-medium text-white"
                    >
                      Buscar
                    </button>
                  </div>
                </div>

                {adminPosts.length === 0 ? (
                  <p className="text-xs text-slate-500">No hay publicaciones con este filtro.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                    {adminPosts.map((p) => (
                      <div key={p.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {p.authorName}
                            </span>
                            {p.authorUsername && (
                              <span className="text-slate-400 font-mono">@{p.authorUsername}</span>
                            )}
                            <span className="text-slate-400">· {p.scopeType}</span>
                            {p.isPinned && (
                              <span className="text-blue-600 font-semibold">Fijada</span>
                            )}
                            {p.isDeleted && (
                              <span className="text-red-600 font-semibold">Oculta</span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                            {p.content}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => togglePostAction(p.id, { isPinned: !p.isPinned })}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 ${
                              p.isPinned
                                ? 'border-blue-300 text-blue-700 dark:border-blue-800 dark:text-blue-300'
                                : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <Pin className="w-3.5 h-3.5" />
                            {p.isPinned ? 'Desfijar' : 'Fijar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePostAction(p.id, { isDeleted: !p.isDeleted })}
                            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 ${
                              p.isDeleted
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-red-600 text-white hover:bg-red-700'
                            }`}
                          >
                            {p.isDeleted ? (
                              <>
                                <Eye className="w-3.5 h-3.5" />
                                Restaurar
                              </>
                            ) : (
                              <>
                                <EyeOff className="w-3.5 h-3.5" />
                                Ocultar
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* 4B. SALAS DE ESTUDIO (SUPERVISIÓN Y MODERACIÓN) */}
          {tab === 'study_rooms' && (
            <div className="space-y-6">
              {!adminSrSchemaReady ? (
                <div className="rounded-3xl ms-surface border border-amber-300 dark:border-amber-800 p-6 text-xs text-amber-800 dark:text-amber-200 space-y-2">
                  <p className="font-semibold text-sm">Migración SQL pendiente</p>
                  <p>
                    Aplica manualmente <code className="font-mono">supabase/manual_migrations/202601010019_study_rooms.sql</code> en Supabase para habilitar la supervisión de Salas de Estudio.
                  </p>
                </div>
              ) : (
                <>
                  {adminSrSummary && (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <div className="rounded-2xl ms-surface p-4">
                        <p className="text-xs text-slate-500">Salas totales</p>
                        <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{adminSrSummary.total}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {adminSrSummary.publicCount} públicas · {adminSrSummary.privateCount} privadas
                        </p>
                      </div>
                      <div className="rounded-2xl ms-surface p-4">
                        <p className="text-xs text-slate-500">Salas activas</p>
                        <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-600">
                          {adminSrSummary.active}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {adminSrSummary.activeParticipants} miembros activos
                        </p>
                      </div>
                      <div className="rounded-2xl ms-surface p-4">
                        <p className="text-xs text-slate-500">Pausadas</p>
                        <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-600">
                          {adminSrSummary.paused}
                        </p>
                      </div>
                      <div className="rounded-2xl ms-surface p-4">
                        <p className="text-xs text-slate-500">Deshabilitadas</p>
                        <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-600">
                          {adminSrSummary.disabled}
                        </p>
                      </div>
                    </div>
                  )}

                  <section className="rounded-3xl ms-surface p-6 space-y-4">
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
                        <Select
                          value={adminSrVisFilter}
                          onChange={setAdminSrVisFilter}
                          className="min-w-[125px]"
                          options={[
                            { value: 'ALL', label: 'Todas' },
                            { value: 'PUBLIC', label: 'Públicas' },
                            { value: 'PRIVATE', label: 'Privadas' },
                          ]}
                        />
                        <Select
                          value={adminSrStatusFilter}
                          onChange={setAdminSrStatusFilter}
                          className="min-w-[155px]"
                          options={[
                            { value: 'ALL', label: 'Todos los estados' },
                            { value: 'ACTIVE', label: 'Activas' },
                            { value: 'PAUSED', label: 'Pausadas' },
                            { value: 'DISABLED', label: 'Deshabilitadas' },
                          ]}
                        />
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
                              <button
                                type="button"
                                onClick={() => setManagingStudyRoomId(sr.id)}
                                className="rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 px-2.5 py-1.5 font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/40"
                              >
                                Gestionar
                              </button>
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
                      <Select
                        value={ticketStatusFilter}
                        onChange={setTicketStatusFilter}
                        className="flex-1"
                        options={[
                          { value: 'ALL', label: 'Todos estados' },
                          { value: 'OPEN', label: 'OPEN' },
                          { value: 'IN_REVIEW', label: 'IN_REVIEW' },
                          { value: 'AWAITING_REPLY', label: 'AWAITING_REPLY' },
                          { value: 'RESOLVED', label: 'RESOLVED' },
                          { value: 'CLOSED', label: 'CLOSED' },
                        ]}
                      />
                      <Select
                        value={ticketPriorityFilter}
                        onChange={setTicketPriorityFilter}
                        className="flex-1"
                        options={[
                          { value: 'ALL', label: 'Todas prioridades' },
                          { value: 'URGENT', label: 'URGENT' },
                          { value: 'HIGH', label: 'HIGH' },
                          { value: 'MEDIUM', label: 'MEDIUM' },
                          { value: 'LOW', label: 'LOW' },
                        ]}
                      />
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
                          <Select
                            value={activeTicket.assignedTo || ''}
                            onChange={(val) =>
                              patchActiveTicket({ assignedTo: val || null })
                            }
                            className="min-w-[160px]"
                            options={[
                              { value: '', label: 'Sin asignar' },
                              ...staffList.map((st) => ({
                                value: st.id,
                                label: `${st.displayName} (${st.role})`,
                              })),
                            ]}
                          />
                          <Select
                            value={activeTicket.priority || 'MEDIUM'}
                            onChange={(val) => patchActiveTicket({ priority: val })}
                            className="min-w-[115px]"
                            options={[
                              { value: 'LOW', label: 'LOW' },
                              { value: 'MEDIUM', label: 'MEDIUM' },
                              { value: 'HIGH', label: 'HIGH' },
                              { value: 'URGENT', label: 'URGENT' },
                            ]}
                          />
                          <Select
                            value={activeTicket.status}
                            onChange={(val) => patchActiveTicket({ status: val })}
                            className="min-w-[140px]"
                            options={[
                              { value: 'OPEN', label: 'OPEN' },
                              { value: 'IN_REVIEW', label: 'IN_REVIEW' },
                              { value: 'AWAITING_REPLY', label: 'AWAITING_REPLY' },
                              { value: 'RESOLVED', label: 'RESOLVED' },
                              { value: 'CLOSED', label: 'CLOSED' },
                            ]}
                          />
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
                  await refreshPublicRuntimeConfig();
                  showToast('Configuración global guardada y aplicada en toda la web.', 'success');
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

          {/* 15B. MYSTUDENT AI CONNECT INTEGRATIONS */}
          {tab === 'integrations' && isAdmin && <AdminIntegrationsPanel />}

          {/* 15C. MYSTUDENT CREATOR PROGRAM */}
          {tab === 'creator' && isAdmin && <AdminCreatorPanel />}

          {/* 16. MÚSICA Y AUDIO DE ESTUDIO */}
          {tab === 'audio' && isAdmin && <AdminAudioPanel />}

          {/* 17. ADMINISTRACIÓN DE MYSTUDENT PARTY */}
          {tab === 'party' && <AdminPartyPanel isAdmin={isAdmin} />}

          {/* 18. RADAR DE PRESENCIA EN VIVO Y VISOR */}
          {tab === 'presence' && (
            <AdminLivePresencePanel
              onOpenDossier={(uid) => setDossierUserId(uid)}
              onSendDirectAlert={(uid) => {
                setPreselectedAlertUserId(uid);
                setTab('alerts');
              }}
            />
          )}

          {/* 19. ALERTAS EMERGENTES DIRIGIDAS */}
          {tab === 'alerts' && isAdmin && (
            <AdminTargetedAlertsPanel
              preselectedUserId={preselectedAlertUserId}
              onConsumedPreselect={() => setPreselectedAlertUserId(null)}
            />
          )}

          {/* 20. HIDE & SEEK 3D */}
          {tab === 'hideseek' && isAdmin && <AdminHideSeekPanel />}

          {/* 21. TIENDA, MISIONES, LOGROS Y RETOS */}
          {tab === 'gamification' && isAdmin && <AdminGamificationFullPanel />}

          {/* 21b. ADVANCED SYSTEMS & QUIZ ARENA */}
          {tab === 'advanced_systems' && isAdmin && <AdminAdvancedSystemsPanel />}

          {/* 22. SUPERVISIÓN ACADÉMICA GLOBAL */}
          {tab === 'academic' && isAdmin && <AdminAcademicOversightPanel />}
        </>
      )}

      {/* Integral User Dossier Modal */}
      <AdminUserDossierModal
        userId={dossierUserId}
        onClose={() => setDossierUserId(null)}
        onUserUpdated={() => void loadUsers()}
      />

      {/* Live Silent Screen Mirror Modal (from Users Tab) */}
      <LiveScreenInspectModal
        targetUser={inspectTargetUser}
        onClose={() => setInspectTargetUser(null)}
        onSendDirectAlert={(uid) => {
          setInspectTargetUser(null);
          setPreselectedAlertUserId(uid);
          setTab('alerts');
        }}
        onOpenDossier={(uid) => {
          setInspectTargetUser(null);
          setDossierUserId(uid);
        }}
      />

      {/* Study Room Management & Readmission Modal */}
      <AdminStudyRoomManageModal
        roomId={managingStudyRoomId}
        isAdmin={isAdmin}
        onClose={() => setManagingStudyRoomId(null)}
        onChanged={() => void loadAdminStudyRooms()}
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

      {/* Create User Modal */}
      <Modal
        open={createUserOpen}
        onClose={() => setCreateUserOpen(false)}
        title="Crear nueva cuenta de usuario"
        subtitle="Crea directamente una cuenta activa sin esperar registro."
      >
        <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Nombre visible</label>
              <input
                type="text"
                required
                value={newUserForm.displayName}
                onChange={(e) => setNewUserForm((p) => ({ ...p, displayName: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">@usuario (opcional)</label>
              <input
                type="text"
                value={newUserForm.username}
                onChange={(e) => setNewUserForm((p) => ({ ...p, username: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Email</label>
              <input
                type="email"
                required
                value={newUserForm.email}
                onChange={(e) => setNewUserForm((p) => ({ ...p, email: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Contraseña inicial (mín. 8)</label>
              <input
                type="password"
                required
                minLength={8}
                value={newUserForm.password}
                onChange={(e) => setNewUserForm((p) => ({ ...p, password: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Rol</label>
              <Select
                value={newUserForm.role}
                onChange={(val) => setNewUserForm((p) => ({ ...p, role: val as UserRole }))}
                options={[
                  { value: 'STUDENT', label: 'STUDENT' },
                  { value: 'MODERATOR', label: 'MODERATOR' },
                  ...(isSuperAdmin
                    ? [
                        { value: 'ADMIN', label: 'ADMIN' },
                        { value: 'SUPERADMIN', label: 'SUPERADMIN' },
                      ]
                    : []),
                ]}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Nivel educativo</label>
              <input
                type="text"
                value={newUserForm.educationLevel}
                onChange={(e) => setNewUserForm((p) => ({ ...p, educationLevel: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">XP inicial</label>
              <input
                type="number"
                min={0}
                value={newUserForm.xp}
                onChange={(e) => setNewUserForm((p) => ({ ...p, xp: Number(e.target.value || 0) }))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Study Coins iniciales</label>
              <input
                type="number"
                min={0}
                value={newUserForm.studyCoins}
                onChange={(e) =>
                  setNewUserForm((p) => ({ ...p, studyCoins: Number(e.target.value || 0) }))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={newUserForm.emailVerified}
                onChange={(e) => setNewUserForm((p) => ({ ...p, emailVerified: e.target.checked }))}
              />
              <span>Email verificado automáticamente</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={newUserForm.onboardingCompleted}
                onChange={(e) =>
                  setNewUserForm((p) => ({ ...p, onboardingCompleted: e.target.checked }))
                }
              />
              <span>Marcar onboarding como completado</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateUserOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creatingUser}
              className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {creatingUser ? 'Creando...' : 'Crear usuario'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editingCommunity)}
        onClose={() => setEditingCommunity(null)}
        title={editingCommunity?.type === 'class' ? 'Editar clase' : 'Editar grupo de estudio'}
      >
        {editingCommunity && (
          <form onSubmit={saveCommunityEdit} className="space-y-4 text-xs">
            <div>
              <label className="block font-medium mb-1">Nombre</label>
              <input
                type="text"
                required
                minLength={2}
                value={editingCommunity.name}
                onChange={(e) =>
                  setEditingCommunity((prev) => (prev ? { ...prev, name: e.target.value } : null))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            {editingCommunity.type === 'class' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Nivel educativo</label>
                  <Select
                    value={editingCommunity.educationLevel}
                    onChange={(val) =>
                      setEditingCommunity((prev) =>
                        prev ? { ...prev, educationLevel: val } : null
                      )
                    }
                    options={[
                      { value: 'Primaria', label: 'Primaria' },
                      { value: 'ESO', label: 'ESO' },
                      { value: 'Bachillerato', label: 'Bachillerato' },
                      { value: 'Formación Profesional', label: 'FP' },
                      { value: 'Universidad', label: 'Universidad' },
                      { value: 'Otro', label: 'Otro' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Curso</label>
                  <input
                    type="text"
                    value={editingCommunity.course}
                    onChange={(e) =>
                      setEditingCommunity((prev) =>
                        prev ? { ...prev, course: e.target.value } : null
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
              </div>
            )}
            <div>
              <label className="block font-medium mb-1">Descripción</label>
              <textarea
                rows={3}
                value={editingCommunity.description}
                onChange={(e) =>
                  setEditingCommunity((prev) =>
                    prev ? { ...prev, description: e.target.value } : null
                  )
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingCommunity(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingCommunity}
                className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {savingCommunity ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
