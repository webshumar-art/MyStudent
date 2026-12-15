import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileCheck2,
  History,
  KeyRound,
  Layers,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import type {
  FamilyAccessLogItem,
  FamilyInvitationItem,
  FamilyLinkItem,
  FamilyPermissionKey,
  FamilyPermissionsMap,
  FamilyPublicationGroupRecord,
  FamilyRelationshipType,
  Grade,
  GradePublicationRecord,
  GradePublicationStatus,
  GradePublicationType,
  Subject,
} from '../../types/mystudent.ts';

type StudentFamilyTab = 'links' | 'invites' | 'permissions' | 'publications' | 'audit';

interface PublicationGradeRow extends Grade {
  subject: Subject | null;
  publication: GradePublicationRecord | null;
}

interface PublicationsOverviewResponse {
  schemaReady: boolean;
  grades: PublicationGradeRow[];
  groups: FamilyPublicationGroupRecord[];
}

const PERMISSION_CATALOG: Array<{
  key: FamilyPermissionKey;
  label: string;
  description: string;
}> = [
  {
    key: 'grades',
    label: 'Notas publicadas',
    description: 'Calificaciones que publiques explícitamente o programes para tu familia.',
  },
  {
    key: 'exams',
    label: 'Exámenes',
    description: 'Fechas, asignaturas y estado de preparación de próximos exámenes.',
  },
  {
    key: 'subjects',
    label: 'Asignaturas',
    description: 'Listado de asignaturas, docente y aula configurados en tu curso.',
  },
  {
    key: 'topics',
    label: 'Temas estudiados y resúmenes',
    description: 'Temario añadido a cada asignatura y metadatos de apuntes estudiados.',
  },
  {
    key: 'progress',
    label: 'Progreso y evolución académica',
    description: 'Tiempo de estudio, sesiones y evolución general (notas solo si también activas Notas).',
  },
  {
    key: 'tasks',
    label: 'Tareas y entregas',
    description: 'Estado de tareas pendientes o completadas y su fecha de entrega.',
  },
  {
    key: 'calendar',
    label: 'Calendario académico',
    description: 'Eventos académicos y fechas previstas de publicación de calificaciones.',
  },
];

const DEFAULT_PENDING_PERMS: FamilyPermissionsMap = {
  grades: true,
  exams: true,
  subjects: true,
  topics: true,
  progress: true,
  tasks: false,
  calendar: true,
};

const RELATIONSHIP_LABELS: Record<FamilyRelationshipType | string, string> = {
  MOTHER: 'Madre',
  FATHER: 'Padre',
  LEGAL_GUARDIAN: 'Tutor/a legal',
  TUTOR: 'Tutor educativo',
  OTHER: 'Familiar autorizado',
};

const ACTION_LABELS: Record<string, string> = {
  LINK_REQUESTED: 'Solicitud de vinculación enviada',
  LINK_ACCEPTED: 'Vínculo aprobado por el estudiante',
  LINK_REJECTED: 'Solicitud rechazada por el estudiante',
  LINK_REVOKED_BY_STUDENT: 'Acceso revocado por el estudiante',
  LINK_REVOKED_BY_FAMILY: 'Desvinculado por el familiar',
  PERMISSIONS_UPDATED: 'Permisos granulares actualizados',
  VIEW_DASHBOARD: 'Consultó el resumen familiar',
  VIEW_GRADES: 'Consultó notas publicadas',
  VIEW_SUBJECTS_TOPICS: 'Consultó asignaturas y temas',
  VIEW_PROGRESS: 'Consultó progreso académico',
  VIEW_CALENDAR: 'Consultó calendario académico',
};

function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid';
  } catch {
    return 'Europe/Madrid';
  }
}

function toLocalDatetimeInputValue(iso?: string | null): string {
  const dt = iso ? new Date(iso) : new Date(Date.now() + 2 * 3600 * 1000);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function StudentFamilySettingsView() {
  const { showToast } = useToast();

  const [tab, setTab] = useState<StudentFamilyTab>('links');
  const [loading, setLoading] = useState(true);
  const [links, setLinks] = useState<FamilyLinkItem[]>([]);
  const [accessLogs, setAccessLogs] = useState<FamilyAccessLogItem[]>([]);
  const [invitations, setInvitations] = useState<FamilyInvitationItem[]>([]);
  const [pubOverview, setPubOverview] = useState<PublicationsOverviewResponse>({
    schemaReady: true,
    grades: [],
    groups: [],
  });

  // Pending request initial permissions draft per linkId
  const [pendingPermsDraft, setPendingPermsDraft] = useState<Record<string, FamilyPermissionsMap>>({});
  const [respondingLinkId, setRespondingLinkId] = useState<string | null>(null);
  const [confirmRevokeLinkId, setConfirmRevokeLinkId] = useState<string | null>(null);

  // Selected link in granular permissions tab
  const [selectedPermLinkId, setSelectedPermLinkId] = useState<string>('');
  const [savingPermKey, setSavingPermKey] = useState<string | null>(null);

  // Invite creation form
  const [inviteKind, setInviteKind] = useState<'CODE' | 'LINK'>('CODE');
  const [inviteExpiryHours, setInviteExpiryHours] = useState<number>(72);
  const [inviteHint, setInviteHint] = useState('Madre / Padre');
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [latestCreatedInvite, setLatestCreatedInvite] = useState<{
    code?: string | null;
    token?: string | null;
    invitePath?: string | null;
    inviteKind: 'CODE' | 'LINK';
    expiresAt: string;
  } | null>(null);

  // Publications filter & modal
  const [pubStatusFilter, setPubStatusFilter] = useState<'ALL' | GradePublicationStatus>('ALL');
  const [pubSubjectFilter, setPubSubjectFilter] = useState<string>('ALL');
  const [pubTermFilter, setPubTermFilter] = useState<'ALL' | '1' | '2' | '3'>('ALL');
  const [editingPubGrade, setEditingPubGrade] = useState<PublicationGradeRow | null>(null);
  const [pubTypeDraft, setPubTypeDraft] = useState<GradePublicationType>('MANUAL');
  const [pubScheduleLocal, setPubScheduleLocal] = useState('');
  const [pubTimezone, setPubTimezone] = useState(getBrowserTimezone);
  const [savingPub, setSavingPub] = useState(false);

  // Batch publication modal
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchTitle, setBatchTitle] = useState('');
  const [batchDescription, setBatchDescription] = useState('');
  const [batchScopeMode, setBatchScopeMode] = useState<'FILTER' | 'MANUAL'>('FILTER');
  const [batchTerm, setBatchTerm] = useState<1 | 2 | 3>(1);
  const [batchSubjectId, setBatchSubjectId] = useState<string>('');
  const [batchSelectedGradeIds, setBatchSelectedGradeIds] = useState<string[]>([]);
  const [batchPubType, setBatchPubType] = useState<GradePublicationType>('IMMEDIATE');
  const [batchScheduleLocal, setBatchScheduleLocal] = useState(() => toLocalDatetimeInputValue());
  const [creatingBatch, setCreatingBatch] = useState(false);

  // Reschedule existing group modal
  const [editingGroup, setEditingGroup] = useState<FamilyPublicationGroupRecord | null>(null);
  const [groupPubType, setGroupPubType] = useState<GradePublicationType>('SCHEDULED');
  const [groupScheduleLocal, setGroupScheduleLocal] = useState('');
  const [savingGroup, setSavingGroup] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [overviewRes, invRes, pubRes] = await Promise.all([
        apiFetch<{ links: FamilyLinkItem[]; accessLogs: FamilyAccessLogItem[] }>(
          '/api/family/student/overview'
        ),
        apiFetch<{ invitations: FamilyInvitationItem[] }>('/api/family/invitations'),
        apiFetch<PublicationsOverviewResponse>('/api/family/publications'),
      ]);

      setLinks(overviewRes.links || []);
      setAccessLogs(overviewRes.accessLogs || []);
      setInvitations(invRes.invitations || []);
      setPubOverview(pubRes);

      const accepted = (overviewRes.links || []).filter((l) => l.status === 'accepted');
      setSelectedPermLinkId((prev) =>
        prev && accepted.some((l) => l.id === prev) ? prev : accepted[0]?.id || ''
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo cargar tu configuración de familia.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const pendingLinks = useMemo(() => links.filter((l) => l.status === 'pending'), [links]);
  const acceptedLinks = useMemo(() => links.filter((l) => l.status === 'accepted'), [links]);
  const historicalLinks = useMemo(
    () => links.filter((l) => l.status !== 'pending' && l.status !== 'accepted'),
    [links]
  );

  const selectedPermLink = useMemo(
    () => acceptedLinks.find((l) => l.id === selectedPermLinkId) || acceptedLinks[0] || null,
    [acceptedLinks, selectedPermLinkId]
  );

  const availableSubjects = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const g of pubOverview.grades) {
      if (g.subject) map.set(g.subject.id, g.subject);
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [pubOverview.grades]);

  const filteredPubGrades = useMemo(() => {
    return pubOverview.grades.filter((g) => {
      const st = g.publication?.status || 'PRIVATE';
      if (pubStatusFilter !== 'ALL' && st !== pubStatusFilter) return false;
      if (pubSubjectFilter !== 'ALL' && g.subjectId !== pubSubjectFilter) return false;
      if (pubTermFilter !== 'ALL' && String(g.term || 1) !== pubTermFilter) return false;
      return true;
    });
  }, [pubOverview.grades, pubStatusFilter, pubSubjectFilter, pubTermFilter]);

  const pubCounts = useMemo(() => {
    const counts = { PRIVATE: 0, SCHEDULED: 0, PUBLISHED: 0, CANCELLED: 0 };
    for (const g of pubOverview.grades) {
      const st = (g.publication?.status || 'PRIVATE') as GradePublicationStatus;
      counts[st] = (counts[st] || 0) + 1;
    }
    return counts;
  }, [pubOverview.grades]);

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast(`${label} copiado al portapapeles.`, 'success');
    } catch {
      showToast('No se pudo copiar automáticamente. Cópialo manualmente.', 'info');
    }
  };

  const handleRespondRequest = async (linkId: string, decision: 'accept' | 'reject') => {
    setRespondingLinkId(linkId);
    try {
      const perms = pendingPermsDraft[linkId] || DEFAULT_PENDING_PERMS;
      await apiFetch(`/api/family/links/${linkId}/respond`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          ...(decision === 'accept' ? { permissions: perms } : {}),
        }),
      });
      showToast(
        decision === 'accept'
          ? 'Vinculación aprobada con los permisos seleccionados.'
          : 'Solicitud familiar rechazada.',
        decision === 'accept' ? 'success' : 'info'
      );
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo procesar la solicitud familiar.',
        'error'
      );
    } finally {
      setRespondingLinkId(null);
    }
  };

  const handleToggleAcceptedPermission = async (
    link: FamilyLinkItem,
    key: FamilyPermissionKey
  ) => {
    const nextValue = !link.permissions[key];
    setSavingPermKey(`${link.id}:${key}`);
    setLinks((prev) =>
      prev.map((l) =>
        l.id === link.id ? { ...l, permissions: { ...l.permissions, [key]: nextValue } } : l
      )
    );
    try {
      const res = await apiFetch<{ permissions: FamilyPermissionsMap }>(
        `/api/family/links/${link.id}/permissions`,
        {
          method: 'PATCH',
          body: JSON.stringify({ permissions: { [key]: nextValue } }),
        }
      );
      setLinks((prev) =>
        prev.map((l) => (l.id === link.id ? { ...l, permissions: res.permissions } : l))
      );
      showToast('Permiso actualizado al instante.', 'success');
    } catch (err) {
      setLinks((prev) =>
        prev.map((l) =>
          l.id === link.id ? { ...l, permissions: { ...l.permissions, [key]: !nextValue } } : l
        )
      );
      showToast(
        err instanceof Error ? err.message : 'No se pudo actualizar el permiso.',
        'error'
      );
    } finally {
      setSavingPermKey(null);
    }
  };

  const handleRevokeLink = async (linkId: string) => {
    try {
      await apiFetch(`/api/family/links/${linkId}`, { method: 'DELETE' });
      setConfirmRevokeLinkId(null);
      showToast('Acceso familiar revocado de inmediato.', 'info');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo revocar el acceso.', 'error');
    }
  };

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingInvite(true);
    try {
      const res = await apiFetch<{
        invitation: FamilyInvitationItem;
        code?: string | null;
        token?: string | null;
        invitePath?: string | null;
      }>('/api/family/invitations', {
        method: 'POST',
        body: JSON.stringify({
          inviteKind,
          expiresInHours: inviteExpiryHours,
          relationshipHint: inviteHint.trim(),
        }),
      });
      setLatestCreatedInvite({
        code: res.code,
        token: res.token,
        invitePath: res.invitePath,
        inviteKind: res.invitation.inviteKind,
        expiresAt: res.invitation.expiresAt,
      });
      showToast(
        inviteKind === 'CODE'
          ? 'Código de vinculación de un solo uso generado.'
          : 'Enlace de vinculación de un solo uso generado.',
        'success'
      );
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo crear la invitación familiar.',
        'error'
      );
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevokeInvitation = async (id: string) => {
    try {
      await apiFetch(`/api/family/invitations/${id}`, { method: 'DELETE' });
      showToast('Invitación revocada.', 'info');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo revocar la invitación.', 'error');
    }
  };

  const openGradePubModal = (row: PublicationGradeRow) => {
    setEditingPubGrade(row);
    const currentType = row.publication?.publicationType || 'MANUAL';
    setPubTypeDraft(currentType);
    setPubScheduleLocal(toLocalDatetimeInputValue(row.publication?.scheduledAt));
    setPubTimezone(row.publication?.timezone || getBrowserTimezone());
  };

  const handleSaveGradePublication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPubGrade) return;
    if (pubTypeDraft === 'SCHEDULED' && !pubScheduleLocal) {
      showToast('Selecciona la fecha y hora de publicación programada.', 'error');
      return;
    }
    setSavingPub(true);
    try {
      const scheduledIso =
        pubTypeDraft === 'SCHEDULED' ? new Date(pubScheduleLocal).toISOString() : null;
      await apiFetch(`/api/family/publications/grades/${editingPubGrade.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          publicationType: pubTypeDraft,
          scheduledAt: scheduledIso,
          timezone: pubTimezone,
        }),
      });
      showToast(
        pubTypeDraft === 'IMMEDIATE'
          ? 'Calificación publicada para tu familia.'
          : pubTypeDraft === 'SCHEDULED'
          ? 'Publicación programada guardada.'
          : 'Calificación guardada como privada.',
        'success'
      );
      setEditingPubGrade(null);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo actualizar la publicación.',
        'error'
      );
    } finally {
      setSavingPub(false);
    }
  };

  const handleQuickGradeAction = async (
    gradeId: string,
    mode: 'IMMEDIATE' | 'MANUAL' | 'CANCEL'
  ) => {
    try {
      if (mode === 'CANCEL') {
        await apiFetch(`/api/family/publications/grades/${gradeId}/cancel`, { method: 'POST' });
        showToast('Publicación cancelada. Vuelve a ser privada.', 'info');
      } else {
        await apiFetch(`/api/family/publications/grades/${gradeId}`, {
          method: 'PUT',
          body: JSON.stringify({ publicationType: mode, timezone: getBrowserTimezone() }),
        });
        showToast(
          mode === 'IMMEDIATE'
            ? 'Calificación publicada para tu familia.'
            : 'Calificación ocultada para tu familia.',
          'success'
        );
      }
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo completar la acción.', 'error');
    }
  };

  const handleCreateBatchPublication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchTitle.trim()) {
      showToast('Escribe un título para el lote (ej. Notas 1.er Trimestre).', 'error');
      return;
    }
    if (batchScopeMode === 'MANUAL' && batchSelectedGradeIds.length === 0) {
      showToast('Selecciona al menos una calificación.', 'error');
      return;
    }
    if (batchPubType === 'SCHEDULED' && !batchScheduleLocal) {
      showToast('Elige fecha y hora para programar el lote.', 'error');
      return;
    }

    setCreatingBatch(true);
    try {
      await apiFetch('/api/family/publications/groups', {
        method: 'POST',
        body: JSON.stringify({
          title: batchTitle.trim(),
          description: batchDescription.trim(),
          publicationType: batchPubType,
          scheduledAt:
            batchPubType === 'SCHEDULED' ? new Date(batchScheduleLocal).toISOString() : null,
          timezone: getBrowserTimezone(),
          ...(batchScopeMode === 'MANUAL'
            ? { gradeIds: batchSelectedGradeIds }
            : {
                term: batchTerm,
                subjectId: batchSubjectId || undefined,
              }),
        }),
      });
      showToast('Lote de publicación creado correctamente.', 'success');
      setBatchModalOpen(false);
      setBatchTitle('');
      setBatchDescription('');
      setBatchSelectedGradeIds([]);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo crear el lote de publicación.',
        'error'
      );
    } finally {
      setCreatingBatch(false);
    }
  };

  const handleGroupAction = async (
    group: FamilyPublicationGroupRecord,
    action: 'PUBLISH_NOW' | 'CANCEL' | 'MAKE_PRIVATE'
  ) => {
    try {
      await apiFetch(`/api/family/publications/groups/${group.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      showToast(
        action === 'PUBLISH_NOW'
          ? 'Lote publicado para tus familiares autorizados.'
          : 'Publicación del lote cancelada.',
        action === 'PUBLISH_NOW' ? 'success' : 'info'
      );
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar el lote.', 'error');
    }
  };

  const handleSaveGroupSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroup) return;
    if (groupPubType === 'SCHEDULED' && !groupScheduleLocal) {
      showToast('Selecciona una fecha y hora válida.', 'error');
      return;
    }
    setSavingGroup(true);
    try {
      await apiFetch(`/api/family/publications/groups/${editingGroup.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          publicationType: groupPubType,
          scheduledAt:
            groupPubType === 'SCHEDULED' ? new Date(groupScheduleLocal).toISOString() : null,
          timezone: getBrowserTimezone(),
        }),
      });
      showToast('Programación del lote actualizada.', 'success');
      setEditingGroup(null);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo reprogramar el lote.',
        'error'
      );
    } finally {
      setSavingGroup(false);
    }
  };

  if (loading) {
    return <LoadingState rows={4} variant="workspace" label="Cargando Familia y tutores..." />;
  }

  return (
    <div className="space-y-6">
      {/* Header Summary Card */}
      <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 text-xs font-semibold">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>MyStudent Family · Control del estudiante</span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
              Familia y tutores autorizados
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Tú decides quién se vincula, qué categorías académicas ve cada familiar y en qué momento exacto se publican tus notas.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setTab('invites')}
            className="liquid-btn-primary inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>Invitar familiar</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="ms-surface-inset rounded-2xl p-3.5">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Familiares activos</p>
            <p className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white tabular-nums">
              {acceptedLinks.length}
            </p>
          </div>
          <div className="ms-surface-inset rounded-2xl p-3.5">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Solicitudes pendientes</p>
            <p
              className={`mt-1 font-display text-xl font-bold tabular-nums ${
                pendingLinks.length > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {pendingLinks.length}
            </p>
          </div>
          <div className="ms-surface-inset rounded-2xl p-3.5">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Notas publicadas</p>
            <p className="mt-1 font-display text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {pubCounts.PUBLISHED}
            </p>
          </div>
          <div className="ms-surface-inset rounded-2xl p-3.5">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Notas programadas</p>
            <p className="mt-1 font-display text-xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
              {pubCounts.SCHEDULED}
            </p>
          </div>
        </div>
      </section>

      {/* Sub-tabs */}
      <nav
        aria-label="Opciones de Familia y tutores"
        className="flex items-center gap-1 overflow-x-auto border-b border-[var(--ms-border-subtle)]"
      >
        {(
          [
            {
              id: 'links',
              label: pendingLinks.length > 0 ? `Familiares (${pendingLinks.length})` : 'Familiares',
              icon: <Users className="w-3.5 h-3.5" />,
            },
            { id: 'invites', label: 'Invitaciones', icon: <KeyRound className="w-3.5 h-3.5" /> },
            { id: 'permissions', label: 'Permisos', icon: <Sliders className="w-3.5 h-3.5" /> },
            {
              id: 'publications',
              label: 'Publicar notas',
              icon: <Send className="w-3.5 h-3.5" />,
            },
            { id: 'audit', label: 'Historial y RGPD', icon: <History className="w-3.5 h-3.5" /> },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[40px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'text-[var(--ms-electric)]'
                  : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {active && (
                <span className="pointer-events-none absolute inset-x-2.5 bottom-0 h-[2px] rounded-full bg-[var(--ms-electric)]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* ==================== TAB 1: FAMILIARES Y SOLICITUDES ==================== */}
      {tab === 'links' && (
        <div className="space-y-5">
          {pendingLinks.length > 0 && (
            <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                    <span>Solicitudes pendientes de aprobación ({pendingLinks.length})</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Revisa quién solicita acceso y elige exactamente qué permisos tendrá si decides aprobarle.
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                {pendingLinks.map((link) => {
                  const perms = pendingPermsDraft[link.id] || DEFAULT_PENDING_PERMS;
                  const relLabel =
                    RELATIONSHIP_LABELS[link.relationshipType] || link.relationshipType;
                  return (
                    <div
                      key={link.id}
                      className="rounded-2xl border border-amber-200/80 dark:border-amber-900/60 bg-white/75 dark:bg-slate-900/70 p-4 sm:p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar
                            name={link.familyUser?.displayName || 'Familiar'}
                            src={link.familyUser?.avatarUrl}
                            size="md"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {link.familyUser?.displayName || 'Familiar'}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {relLabel} · Solicitado el{' '}
                              {new Date(link.createdAt).toLocaleDateString('es-ES')}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={respondingLinkId === link.id}
                            onClick={() => void handleRespondRequest(link.id, 'reject')}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900/60 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap shrink-0"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Rechazar</span>
                          </button>
                          <button
                            type="button"
                            disabled={respondingLinkId === link.id}
                            onClick={() => void handleRespondRequest(link.id, 'accept')}
                            className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[38px] text-xs font-semibold text-white whitespace-nowrap shrink-0"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {respondingLinkId === link.id ? 'Procesando...' : 'Aprobar vínculo'}
                            </span>
                          </button>
                        </div>
                      </div>

                      <div className="border-t border-slate-200/70 dark:border-slate-800 pt-3">
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                          Permisos iniciales para esta persona:
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {PERMISSION_CATALOG.map((p) => (
                            <label
                              key={p.key}
                              className="flex items-center gap-2 rounded-xl ms-surface-inset px-3 py-2 text-xs cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(perms[p.key])}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setPendingPermsDraft((prev) => ({
                                    ...prev,
                                    [link.id]: {
                                      ...(prev[link.id] || DEFAULT_PENDING_PERMS),
                                      [p.key]: checked,
                                    },
                                  }));
                                }}
                                className="rounded text-blue-600"
                              />
                              <span className="font-medium text-slate-700 dark:text-slate-200">
                                {p.label}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Familiares vinculados ({acceptedLinks.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Puedes vincular a varios familiares de forma independiente y revocar el acceso en cualquier instante.
                </p>
              </div>
            </div>

            {acceptedLinks.length === 0 ? (
              <EmptyState
                icon={<Users className="w-6 h-6" />}
                title="Aún no tienes familiares vinculados"
                description="Crea un código o enlace de un solo uso desde Invitaciones para conectar a tu padre, madre o tutor legal."
                actionLabel="Generar invitación familiar"
                onAction={() => setTab('invites')}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {acceptedLinks.map((link) => {
                  const enabledCount = Object.values(link.permissions).filter(Boolean).length;
                  const relLabel =
                    RELATIONSHIP_LABELS[link.relationshipType] || link.relationshipType;
                  return (
                    <div
                      key={link.id}
                      className="rounded-2xl ms-surface-inset p-4 flex flex-col justify-between gap-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar
                            name={link.familyUser?.displayName || 'Familiar'}
                            src={link.familyUser?.avatarUrl}
                            size="md"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {link.familyUser?.displayName || 'Familiar'}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {relLabel} · {enabledCount}/7 permisos activos
                            </p>
                            {link.acceptedAt && (
                              <p className="text-[11px] text-slate-400 tabular-nums">
                                Vinculado el {new Date(link.acceptedAt).toLocaleDateString('es-ES')}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/70">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPermLinkId(link.id);
                            setTab('permissions');
                          }}
                          className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap shrink-0"
                        >
                          <Sliders className="w-3.5 h-3.5" />
                          <span>Gestionar permisos</span>
                        </button>

                        {confirmRevokeLinkId === link.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleRevokeLink(link.id)}
                              className="rounded-xl bg-red-600 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap shrink-0"
                            >
                              Confirmar revocación
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeLinkId(null)}
                              className="rounded-xl px-2.5 py-1.5 text-xs text-slate-500"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeLinkId(link.id)}
                            className="inline-flex items-center gap-1 rounded-xl border border-red-200 dark:border-red-900/50 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Desvincular</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {historicalLinks.length > 0 && (
            <section className="ms-surface rounded-3xl p-5 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Vínculos anteriores ({historicalLinks.length})
              </h4>
              <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {historicalLinks.map((l) => (
                  <div
                    key={l.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {l.familyUser?.displayName || 'Familiar'} ·{' '}
                      {RELATIONSHIP_LABELS[l.relationshipType] || l.relationshipType}
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      {l.status === 'rejected'
                        ? 'Rechazado'
                        : l.status === 'revoked'
                        ? 'Revocado'
                        : 'Caducado'}{' '}
                      · {new Date(l.revokedAt || l.rejectedAt || l.createdAt).toLocaleDateString('es-ES')}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ==================== TAB 2: INVITACIONES ==================== */}
      {tab === 'invites' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleCreateInvitation}
            className="lg:col-span-5 ms-surface rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Crear invitación de un solo uso
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cada enlace o código caduca automáticamente, solo sirve para una vinculación y requiere tu aprobación final.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setInviteKind('CODE')}
                className={`rounded-2xl p-3 text-left border transition-colors ${
                  inviteKind === 'CODE'
                    ? 'border-blue-600 bg-blue-50/75 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <KeyRound className="w-4 h-4 mb-1" />
                <p className="text-xs font-bold">Código FAM</p>
                <p className="text-[11px] opacity-80">Fácil de dictar o enviar</p>
              </button>
              <button
                type="button"
                onClick={() => setInviteKind('LINK')}
                className={`rounded-2xl p-3 text-left border transition-colors ${
                  inviteKind === 'LINK'
                    ? 'border-blue-600 bg-blue-50/75 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <Link2 className="w-4 h-4 mb-1" />
                <p className="text-xs font-bold">Enlace privado</p>
                <p className="text-[11px] opacity-80">URL directa al portal</p>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Caducidad"
                value={String(inviteExpiryHours)}
                onChange={(v) => setInviteExpiryHours(Number(v))}
                options={[
                  { value: '24', label: '24 horas' },
                  { value: '72', label: '72 horas (3 días)' },
                  { value: '168', label: '7 días' },
                ]}
              />
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Destinatario (nota privada)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={inviteHint}
                  onChange={(e) => setInviteHint(e.target.value)}
                  placeholder="Ej. Mamá, Papá, Tutor"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingInvite}
              className="liquid-btn-primary w-full inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white"
            >
              <Plus className="w-4 h-4" />
              <span>{creatingInvite ? 'Generando...' : 'Generar invitación segura'}</span>
            </button>

            {latestCreatedInvite && (
              <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/75 dark:bg-emerald-950/35 p-4 space-y-2">
                <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
                  Invitación lista para compartir
                </p>
                {latestCreatedInvite.code ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 px-3 py-2 border border-emerald-200/80 dark:border-emerald-800/50">
                    <span className="font-mono text-sm font-bold tracking-wider text-slate-900 dark:text-white select-all">
                      {latestCreatedInvite.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText(latestCreatedInvite.code!, 'Código')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copiar</span>
                    </button>
                  </div>
                ) : (
                  latestCreatedInvite.invitePath && (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 px-3 py-2 border border-emerald-200/80 dark:border-emerald-800/50">
                      <span className="font-mono text-[11px] text-slate-700 dark:text-slate-200 truncate">
                        {`${window.location.origin}${latestCreatedInvite.invitePath}`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(
                            `${window.location.origin}${latestCreatedInvite.invitePath}`,
                            'Enlace'
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white shrink-0"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copiar</span>
                      </button>
                    </div>
                  )
                )}
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300 tabular-nums">
                  Válida hasta {new Date(latestCreatedInvite.expiresAt).toLocaleString('es-ES')}
                </p>
              </div>
            )}
          </form>

          <section className="lg:col-span-7 ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Invitaciones emitidas ({invitations.length})
              </h3>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="ms-surface-inset inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Actualizar</span>
              </button>
            </div>

            {invitations.length === 0 ? (
              <EmptyState
                icon={<KeyRound className="w-6 h-6" />}
                title="No has emitido invitaciones"
                description="Genera un código FAM o un enlace privado cuando quieras vincular a un familiar."
              />
            ) : (
              <div className="space-y-2.5">
                {invitations.map((inv) => {
                  const shareValue =
                    inv.activeCode && inv.inviteKind === 'LINK'
                      ? `${window.location.origin}/family-invite/${inv.activeCode}`
                      : inv.activeCode;
                  return (
                    <div
                      key={inv.id}
                      className="rounded-2xl ms-surface-inset p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                            {inv.activeCode && inv.inviteKind === 'CODE'
                              ? inv.activeCode
                              : inv.inviteKind === 'LINK'
                              ? `Enlace privado · ${inv.codeHint}`
                              : inv.codeHint}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={`text-xs font-semibold ${
                              inv.status === 'active'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : inv.status === 'used'
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {inv.status === 'active'
                              ? 'Activa'
                              : inv.status === 'used'
                              ? 'Usada'
                              : inv.status === 'revoked'
                              ? 'Revocada'
                              : 'Caducada'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {inv.relationshipHint || 'Sin etiqueta'} · Expira:{' '}
                          {new Date(inv.expiresAt).toLocaleString('es-ES')}
                        </p>
                      </div>

                      {inv.status === 'active' && (
                        <div className="flex items-center gap-2 shrink-0">
                          {shareValue && (
                            <button
                              type="button"
                              onClick={() =>
                                void copyText(
                                  shareValue,
                                  inv.inviteKind === 'LINK' ? 'Enlace' : 'Código'
                                )
                              }
                              className="ms-surface-inset inline-flex items-center gap-1 rounded-xl px-3 py-1.5 min-h-[34px] text-xs font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copiar</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleRevokeInvitation(inv.id)}
                            className="inline-flex items-center gap-1 rounded-xl border border-red-200 dark:border-red-900/50 px-3 py-1.5 min-h-[34px] text-xs font-semibold text-red-600 dark:text-red-400 whitespace-nowrap"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Revocar</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== TAB 3: PERMISOS GRANULARES ==================== */}
      {tab === 'permissions' && (
        <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-5">
          {acceptedLinks.length === 0 ? (
            <EmptyState
              icon={<Sliders className="w-6 h-6" />}
              title="Sin familiares activos para configurar"
              description="Aprueba primero la vinculación de un familiar para gestionar sus permisos por categoría."
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Permisos granulares por familiar
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Cada familiar tiene su propia configuración independiente. Los cambios surten efecto de inmediato.
                  </p>
                </div>

                <Select
                  value={selectedPermLink?.id || ''}
                  onChange={setSelectedPermLinkId}
                  className="min-w-[230px]"
                  options={acceptedLinks.map((l) => ({
                    value: l.id,
                    label: `${l.familyUser?.displayName || 'Familiar'} (${
                      RELATIONSHIP_LABELS[l.relationshipType] || l.relationshipType
                    })`,
                  }))}
                />
              </div>

              {selectedPermLink && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {PERMISSION_CATALOG.map((item) => {
                    const enabled = Boolean(selectedPermLink.permissions[item.key]);
                    const busy = savingPermKey === `${selectedPermLink.id}:${item.key}`;
                    return (
                      <div
                        key={item.key}
                        className="rounded-2xl ms-surface-inset p-4 flex items-center justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {item.label}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                            {item.description}
                          </p>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          disabled={busy}
                          onClick={() =>
                            void handleToggleAcceptedPermission(selectedPermLink, item.key)
                          }
                          className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                            enabled
                              ? 'bg-blue-600'
                              : 'bg-slate-300 dark:bg-slate-700'
                          } disabled:opacity-60`}
                        >
                          <span
                            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                              enabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* ==================== TAB 4: PUBLICACIÓN DE NOTAS (INDIVIDUAL Y LOTES) ==================== */}
      {tab === 'publications' && (
        <div className="space-y-5">
          {/* Batch Publications Card */}
          <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Publicación por lotes (Trimestre, asignatura o selección)</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Publica o programa múltiples notas juntas (por ejemplo, todo el 1.er Trimestre a la vez).
                </p>
              </div>
              <button
                type="button"
                disabled={pubOverview.grades.length === 0}
                onClick={() => setBatchModalOpen(true)}
                className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[38px] text-xs font-semibold text-white whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nuevo lote</span>
              </button>
            </div>

            {pubOverview.groups.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Todavía no has creado ningún lote de publicación. Puedes publicar o programar notas individuales abajo o agruparlas aquí.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pubOverview.groups.map((grp) => (
                  <div
                    key={grp.id}
                    className="rounded-2xl ms-surface-inset p-4 space-y-3 flex flex-col justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {grp.title}
                        </p>
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            grp.status === 'PUBLISHED'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : grp.status === 'SCHEDULED'
                              ? 'text-blue-600 dark:text-blue-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {grp.status === 'PUBLISHED'
                            ? 'Publicado'
                            : grp.status === 'SCHEDULED'
                            ? 'Programado'
                            : grp.status === 'CANCELLED'
                            ? 'Cancelado'
                            : 'Privado'}
                        </span>
                      </div>
                      {grp.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {grp.description}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {grp.gradeIds.length} calificación(es)
                        {grp.scheduledAt && grp.status === 'SCHEDULED'
                          ? ` · Se publica el ${new Date(grp.scheduledAt).toLocaleString('es-ES')}`
                          : grp.publishedAt && grp.status === 'PUBLISHED'
                          ? ` · Publicado el ${new Date(grp.publishedAt).toLocaleString('es-ES')}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/70">
                      {grp.status !== 'PUBLISHED' && (
                        <button
                          type="button"
                          onClick={() => void handleGroupAction(grp, 'PUBLISH_NOW')}
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
                        >
                          <Send className="w-3 h-3" />
                          <span>Publicar ahora</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGroup(grp);
                          setGroupPubType(
                            grp.publicationType === 'SCHEDULED' ? 'SCHEDULED' : 'IMMEDIATE'
                          );
                          setGroupScheduleLocal(toLocalDatetimeInputValue(grp.scheduledAt));
                        }}
                        className="ms-surface-inset inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                      >
                        <CalendarClock className="w-3 h-3" />
                        <span>Reprogramar</span>
                      </button>
                      {(grp.status === 'SCHEDULED' || grp.status === 'PUBLISHED') && (
                        <button
                          type="button"
                          onClick={() => void handleGroupAction(grp, 'CANCEL')}
                          className="inline-flex items-center gap-1 rounded-xl border border-red-200 dark:border-red-900/50 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 whitespace-nowrap"
                        >
                          <Lock className="w-3 h-3" />
                          <span>Ocultar</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Individual Grades Table */}
          <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Control individual por calificación ({filteredPubGrades.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Por defecto toda nota nueva es privada hasta que la publiques o la programes.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={pubStatusFilter}
                  onChange={(v) => setPubStatusFilter(v as 'ALL' | GradePublicationStatus)}
                  className="min-w-[165px]"
                  options={[
                    { value: 'ALL', label: 'Todos los estados' },
                    { value: 'PRIVATE', label: `Privadas (${pubCounts.PRIVATE})` },
                    { value: 'SCHEDULED', label: `Programadas (${pubCounts.SCHEDULED})` },
                    { value: 'PUBLISHED', label: `Publicadas (${pubCounts.PUBLISHED})` },
                    { value: 'CANCELLED', label: `Canceladas (${pubCounts.CANCELLED})` },
                  ]}
                />
                <Select
                  value={pubTermFilter}
                  onChange={(v) => setPubTermFilter(v as 'ALL' | '1' | '2' | '3')}
                  className="min-w-[165px]"
                  options={[
                    { value: 'ALL', label: 'Todos los trimestres' },
                    { value: '1', label: '1.er Trimestre' },
                    { value: '2', label: '2.º Trimestre' },
                    { value: '3', label: '3.er Trimestre' },
                  ]}
                />
                <Select
                  value={pubSubjectFilter}
                  onChange={setPubSubjectFilter}
                  className="min-w-[180px]"
                  options={[
                    { value: 'ALL', label: 'Todas las asignaturas' },
                    ...availableSubjects.map((s) => ({ value: s.id, label: s.name })),
                  ]}
                />
              </div>
            </div>

            {filteredPubGrades.length === 0 ? (
              <EmptyState
                icon={<FileCheck2 className="w-6 h-6" />}
                title="No hay calificaciones en este filtro"
                description="Registra calificaciones en Estudio → Notas y media para decidir cuáles compartir con tu familia."
              />
            ) : (
              <div className="space-y-2.5">
                {filteredPubGrades.map((g) => {
                  const st = g.publication?.status || 'PRIVATE';
                  const scoreDisplay =
                    g.gradeType && g.gradeType !== 'NUMERIC' && g.gradeLabel
                      ? g.gradeLabel
                      : `${g.score}/${g.maxScore}`;
                  return (
                    <div
                      key={g.id}
                      className="rounded-2xl ms-surface-inset p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: g.subject?.color || '#2563EB' }}
                          />
                          <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {g.assessmentName}
                          </p>
                          <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-300 tabular-nums">
                            {scoreDisplay}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {g.subject?.name || 'Asignatura'} · {g.term || 1}.º Trim. ·{' '}
                          {new Date(g.gradedAt).toLocaleDateString('es-ES')} ·{' '}
                          <span
                            className={`font-semibold ${
                              st === 'PUBLISHED'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : st === 'SCHEDULED'
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {st === 'PUBLISHED'
                              ? 'Publicada a la familia'
                              : st === 'SCHEDULED' && g.publication?.scheduledAt
                              ? `Programada (${new Date(g.publication.scheduledAt).toLocaleString('es-ES')})`
                              : st === 'CANCELLED'
                              ? 'Cancelada (privada)'
                              : 'Privada (solo tú)'}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {st !== 'PUBLISHED' && (
                          <button
                            type="button"
                            onClick={() => void handleQuickGradeAction(g.id, 'IMMEDIATE')}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 min-h-[34px] text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Publicar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openGradePubModal(g)}
                          className="ms-surface-inset inline-flex items-center gap-1 rounded-xl px-3 py-1.5 min-h-[34px] text-xs font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>Programar / Editar</span>
                        </button>
                        {(st === 'PUBLISHED' || st === 'SCHEDULED') && (
                          <button
                            type="button"
                            onClick={() => void handleQuickGradeAction(g.id, 'CANCEL')}
                            className="inline-flex items-center gap-1 rounded-xl border border-red-200 dark:border-red-900/50 px-3 py-1.5 min-h-[34px] text-xs font-semibold text-red-600 dark:text-red-400 whitespace-nowrap"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>Ocultar</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== TAB 5: HISTORIAL Y RGPD ==================== */}
      {tab === 'audit' && (
        <div className="space-y-5">
          <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Privacidad del estudiante y protección de menores (RGPD / LOPDGDD)
                </p>
                <p>
                  Tus familiares solo pueden ver lo que autorices expresamente mediante tu aprobación previa, tus permisos granulares y las calificaciones publicadas o cuya fecha programada ya se haya cumplido en el servidor.
                </p>
                <p>
                  Cada acceso queda registrado en este historial inmutable y puedes revocar o ajustar permisos en un clic.
                </p>
              </div>
            </div>
          </section>

          <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Registro de actividad y consultas ({accessLogs.length})
            </h3>

            {accessLogs.length === 0 ? (
              <EmptyState
                icon={<History className="w-6 h-6" />}
                title="Sin actividad registrada aún"
                description="Aquí verás cada vinculación, cambio de permiso y consulta realizada desde MyStudent Family."
              />
            ) : (
              <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {accessLogs.map((log) => (
                  <div
                    key={log.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">
                          {ACTION_LABELS[log.action] || log.action}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400">
                          {log.familyUser?.displayName || 'Familiar'} · Recurso: {log.resourceType}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {new Date(log.createdAt).toLocaleString('es-ES')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== MODAL: INDIVIDUAL GRADE PUBLICATION ==================== */}
      <Modal
        open={Boolean(editingPubGrade)}
        onClose={() => setEditingPubGrade(null)}
        title={`Publicación · ${editingPubGrade?.assessmentName || ''}`}
      >
        <form onSubmit={handleSaveGradePublication} className="space-y-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Elige si esta calificación permanece privada, se publica inmediatamente o se programa para una fecha futura (validada en hora oficial del servidor).
          </p>

          <div className="space-y-2">
            {(
              [
                {
                  id: 'MANUAL',
                  title: 'Privada (solo para mí)',
                  desc: 'Ningún familiar verá esta nota hasta que decidas publicarla.',
                },
                {
                  id: 'IMMEDIATE',
                  title: 'Publicar inmediatamente',
                  desc: 'Visible al instante para familiares con permiso de Notas.',
                },
                {
                  id: 'SCHEDULED',
                  title: 'Programar fecha y hora',
                  desc: 'Se mantendrá oculta por completo hasta la fecha indicada.',
                },
              ] as const
            ).map((opt) => (
              <label
                key={opt.id}
                className={`flex items-start gap-2.5 rounded-2xl border p-3 cursor-pointer transition-colors ${
                  pubTypeDraft === opt.id
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <input
                  type="radio"
                  name="gradePubType"
                  checked={pubTypeDraft === opt.id}
                  onChange={() => setPubTypeDraft(opt.id)}
                  className="mt-0.5 text-blue-600"
                />
                <div className="text-xs">
                  <p className="font-bold text-slate-900 dark:text-white">{opt.title}</p>
                  <p className="text-slate-500 dark:text-slate-400">{opt.desc}</p>
                </div>
              </label>
            ))}
          </div>

          {pubTypeDraft === 'SCHEDULED' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Fecha y hora de publicación</label>
                <input
                  type="datetime-local"
                  required
                  value={pubScheduleLocal}
                  onChange={(e) => setPubScheduleLocal(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Zona horaria</label>
                <input
                  type="text"
                  value={pubTimezone}
                  onChange={(e) => setPubTimezone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingPubGrade(null)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingPub}
              className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {savingPub ? 'Guardando...' : 'Guardar publicación'}
            </button>
          </div>
        </form>
      </Modal>

      {/* ==================== MODAL: BATCH PUBLICATION ==================== */}
      <Modal
        open={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        title="Crear lote de publicación familiar"
      >
        <form onSubmit={handleCreateBatchPublication} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Título del lote</label>
              <input
                type="text"
                required
                value={batchTitle}
                onChange={(e) => setBatchTitle(e.target.value)}
                placeholder="Ej. Boletín 1.er Trimestre"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <Select
              label="Modo de publicación"
              value={batchPubType}
              onChange={(v) => setBatchPubType(v as GradePublicationType)}
              options={[
                { value: 'IMMEDIATE', label: 'Publicar inmediatamente' },
                { value: 'SCHEDULED', label: 'Programar fecha y hora' },
                { value: 'MANUAL', label: 'Guardar en borrador privado' },
              ]}
            />
          </div>

          {batchPubType === 'SCHEDULED' && (
            <div>
              <label className="block text-xs font-medium mb-1">
                Fecha y hora de publicación del lote ({getBrowserTimezone()})
              </label>
              <input
                type="datetime-local"
                required
                value={batchScheduleLocal}
                onChange={(e) => setBatchScheduleLocal(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1">Descripción opcional</label>
            <input
              type="text"
              value={batchDescription}
              onChange={(e) => setBatchDescription(e.target.value)}
              placeholder="Ej. Notas finales de la evaluación"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBatchScopeMode('FILTER')}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                  batchScopeMode === 'FILTER'
                    ? 'bg-blue-600 text-white'
                    : 'ms-surface-inset text-slate-600 dark:text-slate-300'
                }`}
              >
                Por trimestre / asignatura
              </button>
              <button
                type="button"
                onClick={() => setBatchScopeMode('MANUAL')}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                  batchScopeMode === 'MANUAL'
                    ? 'bg-blue-600 text-white'
                    : 'ms-surface-inset text-slate-600 dark:text-slate-300'
                }`}
              >
                Selección manual ({batchSelectedGradeIds.length})
              </button>
            </div>

            {batchScopeMode === 'FILTER' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <Select
                  label="Trimestre"
                  value={String(batchTerm)}
                  onChange={(v) => setBatchTerm(Number(v) as 1 | 2 | 3)}
                  options={[
                    { value: '1', label: '1.er Trimestre' },
                    { value: '2', label: '2.º Trimestre' },
                    { value: '3', label: '3.er Trimestre' },
                  ]}
                />
                <Select
                  label="Asignatura (opcional)"
                  value={batchSubjectId}
                  onChange={setBatchSubjectId}
                  options={[
                    { value: '', label: 'Todas las asignaturas del trimestre' },
                    ...availableSubjects.map((s) => ({ value: s.id, label: s.name })),
                  ]}
                />
              </div>
            ) : (
              <div className="max-h-52 overflow-y-auto rounded-2xl border border-slate-200/80 dark:border-slate-800 p-2.5 space-y-1.5">
                {pubOverview.grades.map((g) => {
                  const checked = batchSelectedGradeIds.includes(g.id);
                  return (
                    <label
                      key={g.id}
                      className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-xs cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setBatchSelectedGradeIds((prev) =>
                              e.target.checked
                                ? [...prev, g.id]
                                : prev.filter((id) => id !== g.id)
                            );
                          }}
                          className="rounded text-blue-600"
                        />
                        <span className="truncate font-medium">
                          {g.subject?.name || 'Asignatura'} · {g.assessmentName}
                        </span>
                      </span>
                      <span className="font-mono font-bold tabular-nums shrink-0">
                        {g.gradeLabel || `${g.score}/${g.maxScore}`}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBatchModalOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creatingBatch}
              className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{creatingBatch ? 'Creando lote...' : 'Crear lote'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* ==================== MODAL: RESCHEDULE GROUP ==================== */}
      <Modal
        open={Boolean(editingGroup)}
        onClose={() => setEditingGroup(null)}
        title={`Reprogramar lote · ${editingGroup?.title || ''}`}
      >
        <form onSubmit={handleSaveGroupSchedule} className="space-y-4">
          <Select
            label="Estado del lote"
            value={groupPubType}
            onChange={(v) => setGroupPubType(v as GradePublicationType)}
            options={[
              { value: 'SCHEDULED', label: 'Programar fecha y hora' },
              { value: 'IMMEDIATE', label: 'Publicar inmediatamente' },
              { value: 'MANUAL', label: 'Pasar a privado (manual)' },
            ]}
          />

          {groupPubType === 'SCHEDULED' && (
            <div>
              <label className="block text-xs font-medium mb-1">
                Nueva fecha y hora ({getBrowserTimezone()})
              </label>
              <input
                type="datetime-local"
                required
                value={groupScheduleLocal}
                onChange={(e) => setGroupScheduleLocal(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
              />
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingGroup(null)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingGroup}
              className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {savingGroup ? 'Guardando...' : 'Actualizar lote'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
