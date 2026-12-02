import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Ban,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  KeyRound,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Scale,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
  User,
  UserCheck,
  UserX,
  Users,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import type { UserRole } from '../../types/mystudent.ts';

export interface UserDossierData {
  user: {
    id: string;
    email: string;
    emailVerified: boolean;
    username: string | null;
    firstName: string;
    lastName: string;
    displayName: string;
    educationLevel: string;
    course: string;
    schoolName: string;
    role: UserRole;
    status: 'ACTIVE' | 'SUSPENDED' | 'BLOCKED' | 'PENDING_VERIFICATION';
    statusReason?: string;
    suspendedUntil?: string | null;
    blockedAt?: string | null;
    onboardingCompleted: boolean;
    birthDate?: string | null;
    calculatedAge: number | null;
    ageTier: 'UNDER_14' | 'TEEN_14_17' | 'ADULT' | 'UNDECLARED';
    under14AccessLocked: boolean;
    privacySettings?: any;
    xp: number;
    level: number;
    streakDays: number;
    createdAt: string;
    lastActiveAt: string | null;
  };
  guardianAuth?: {
    id: string;
    guardianFullName: string;
    guardianEmail: string;
    relationship: string;
    verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'WITHDRAWN' | 'INFO_REQUIRED';
    guardianConfirmedAt?: string | null;
    verifiedAt?: string | null;
    notes?: string;
    adminReviewNotes?: string;
    documentUrl?: string | null;
    createdAt: string;
  } | null;
  legalAcceptances: Array<{
    id: string;
    documentSlug: string;
    policyVersionId?: string | null;
    acceptedAt: string;
    ipAddress?: string | null;
    consentType?: string | null;
  }>;
  deletionRequest?: {
    id: string;
    status: string;
    reason?: string;
    requestedAt: string;
  } | null;
  internalNotes: Array<{
    id: string;
    content: string;
    category: 'GENERAL' | 'COMPLIANCE' | 'MODERATION' | 'SUPPORT';
    visibility: string;
    createdAt: string;
    updatedAt: string;
    authorId: string;
    authorName: string;
    authorRole: string;
  }>;
  stats: {
    classesCount: number;
    groupsCount: number;
    tasksCount: number;
    notesCount: number;
    subjectsCount: number;
    postsCount: number;
    commentsCount: number;
    studySessionsCount: number;
    totalStudyMinutes: number;
  };
  recentActivity: {
    tasks: Array<{ id: string; title: string; status: string; createdAt: string }>;
    posts: Array<{ id: string; content: string; createdAt: string }>;
    studySessions: Array<{ id: string; durationMinutes: number; startedAt: string }>;
  };
  moderationHistory: Array<{
    id: string;
    actionType: string;
    reason: string;
    createdAt: string;
    moderatorName: string;
  }>;
  adminHistory: Array<{
    id: string;
    action: string;
    result: string;
    metadata?: any;
    createdAt: string;
    actorName: string;
  }>;
}

interface AdminUserDossierModalProps {
  userId: string | null;
  onClose: () => void;
  onUserUpdated?: () => void;
}

export function AdminUserDossierModal({
  userId,
  onClose,
  onUserUpdated,
}: AdminUserDossierModalProps) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const isSuperAdmin = profile?.role === 'SUPERADMIN';
  const isAdmin = profile?.role === 'ADMIN' || isSuperAdmin;

  const [loading, setLoading] = useState(true);
  const [dossier, setDossier] = useState<UserDossierData | null>(null);
  const [activeTab, setActiveTab] = useState<
    'profile' | 'legal' | 'activity' | 'notes' | 'actions' | 'audit'
  >('profile');

  // Edit profile form state
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editEducationLevel, setEditEducationLevel] = useState('');
  const [editCourse, setEditCourse] = useState('');
  const [editSchoolName, setEditSchoolName] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Status modification state
  const [statusAction, setStatusAction] = useState<'ACTIVE' | 'SUSPENDED' | 'BLOCKED'>('ACTIVE');
  const [statusReason, setStatusReason] = useState('');
  const [suspendedUntil, setSuspendedUntil] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Role modification state
  const [targetRole, setTargetRole] = useState<UserRole>('STUDENT');
  const [updatingRole, setUpdatingRole] = useState(false);

  // Session revocation state
  const [revokingSessions, setRevokingSessions] = useState(false);

  // Internal note creation state
  const [newNoteContent, setNewNoteContent] = useState('');
  const [newNoteCategory, setNewNoteCategory] = useState<
    'GENERAL' | 'COMPLIANCE' | 'MODERATION' | 'SUPPORT'
  >('GENERAL');
  const [savingNote, setSavingNote] = useState(false);

  const loadDossier = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const res = await apiFetch<UserDossierData>(`/api/admin/users/${userId}/dossier`);
      setDossier(res);
      setEditDisplayName(res.user.displayName || '');
      setEditUsername(res.user.username || '');
      setEditFirstName(res.user.firstName || '');
      setEditLastName(res.user.lastName || '');
      setEditEducationLevel(res.user.educationLevel || '');
      setEditCourse(res.user.course || '');
      setEditSchoolName(res.user.schoolName || '');
      setStatusAction(res.user.status === 'PENDING_VERIFICATION' ? 'ACTIVE' : res.user.status);
      setTargetRole(res.user.role);
    } catch (err) {
      showToast('Error al cargar la ficha integral del usuario.', 'error');
      onClose();
    } finally {
      setLoading(false);
    }
  }, [userId, showToast, onClose]);

  useEffect(() => {
    if (userId) {
      void loadDossier();
    }
  }, [userId, loadDossier]);

  if (!userId) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossier) return;
    setSavingProfile(true);
    try {
      await apiFetch(`/api/admin/users/${userId}/profile`, {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: editDisplayName.trim(),
          username: editUsername.trim(),
          firstName: editFirstName.trim(),
          lastName: editLastName.trim(),
          educationLevel: editEducationLevel.trim(),
          course: editCourse.trim(),
          schoolName: editSchoolName.trim(),
        }),
      });
      showToast('Perfil de usuario actualizado.', 'success');
      void loadDossier();
      onUserUpdated?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al actualizar perfil.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossier) return;
    if ((statusAction === 'SUSPENDED' || statusAction === 'BLOCKED') && !statusReason.trim()) {
      showToast('Debes indicar un motivo para suspender o bloquear la cuenta.', 'error');
      return;
    }
    setUpdatingStatus(true);
    try {
      await apiFetch(`/api/admin/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: statusAction,
          reason: statusReason.trim(),
          suspendedUntil: statusAction === 'SUSPENDED' && suspendedUntil ? suspendedUntil : null,
        }),
      });
      showToast(`Estado del usuario actualizado a ${statusAction}.`, 'success');
      setStatusReason('');
      void loadDossier();
      onUserUpdated?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al modificar estado.', 'error');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleUpdateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dossier) return;
    setUpdatingRole(true);
    try {
      await apiFetch(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: targetRole }),
      });
      showToast(`Rol del usuario cambiado a ${targetRole}.`, 'success');
      void loadDossier();
      onUserUpdated?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al cambiar rol.', 'error');
    } finally {
      setUpdatingRole(false);
    }
  };

  const handleRevokeSessions = async () => {
    if (!confirm('¿Seguro que deseas revocar todas las sesiones activas de este usuario? Tendrá que volver a iniciar sesión.')) {
      return;
    }
    setRevokingSessions(true);
    try {
      await apiFetch(`/api/admin/users/${userId}/revoke-sessions`, { method: 'POST' });
      showToast('Sesiones del usuario revocadas con éxito.', 'success');
      void loadDossier();
    } catch {
      showToast('No se pudieron revocar las sesiones.', 'error');
    } finally {
      setRevokingSessions(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteContent.trim()) return;
    setSavingNote(true);
    try {
      await apiFetch(`/api/admin/users/${userId}/notes`, {
        method: 'POST',
        body: JSON.stringify({
          content: newNoteContent.trim(),
          category: newNoteCategory,
        }),
      });
      showToast('Nota interna registrada.', 'success');
      setNewNoteContent('');
      void loadDossier();
    } catch {
      showToast('No se pudo guardar la nota interna.', 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!confirm('¿Deseas eliminar esta nota interna?')) return;
    try {
      await apiFetch(`/api/admin/users/${userId}/notes/${noteId}`, { method: 'DELETE' });
      showToast('Nota interna eliminada.', 'success');
      void loadDossier();
    } catch {
      showToast('No se pudo eliminar la nota interna.', 'error');
    }
  };

  return (
    <Modal
      open={Boolean(userId)}
      onClose={onClose}
      title={
        dossier
          ? `Ficha Integral de Usuario · ${dossier.user.displayName || dossier.user.email}`
          : 'Ficha Integral de Usuario'
      }
      subtitle={
        dossier
          ? `@${dossier.user.username || 'sin-usuario'} · ${dossier.user.role} · ${dossier.user.status}`
          : undefined
      }
      maxWidthClass="max-w-4xl"
    >
      {loading || !dossier ? (
        <LoadingState label="Cargando expediente integral..." />
      ) : (
        <div className="space-y-4">
          {/* Top Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2 dark:border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                activeTab === 'profile'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Perfil & Legal</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('legal')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                activeTab === 'legal'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Aceptaciones ({dossier.legalAcceptances.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('activity')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                activeTab === 'activity'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Actividad</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('notes')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                activeTab === 'notes'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Notas de Staff ({dossier.internalNotes.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('actions')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                activeTab === 'actions'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Acciones Admin</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                activeTab === 'audit'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Auditoría & Mod</span>
            </button>
          </div>

          {/* TAB 1: PROFILE & LEGAL STATUS */}
          {activeTab === 'profile' && (
            <div className="space-y-4 text-xs">
              {/* Header card with badges */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-purple-100 text-lg font-bold text-purple-700 dark:bg-purple-950/50 dark:text-purple-300">
                      {dossier.user.displayName?.charAt(0).toUpperCase() || 'U'}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {dossier.user.displayName || 'Sin nombre'}
                      </h3>
                      <p className="text-slate-500 dark:text-slate-400">
                        @{dossier.user.username || 'sin-usuario'} · {dossier.user.email}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        dossier.user.role === 'SUPERADMIN'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                          : dossier.user.role === 'ADMIN'
                          ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300'
                          : dossier.user.role === 'MODERATOR'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                          : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {dossier.user.role}
                    </span>

                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        dossier.user.status === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : dossier.user.status === 'SUSPENDED'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                      }`}
                    >
                      {dossier.user.status}
                    </span>

                    {/* Calculated Age badge */}
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        dossier.user.ageTier === 'UNDER_14'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                          : dossier.user.ageTier === 'TEEN_14_17'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                      }`}
                    >
                      {dossier.user.calculatedAge !== null
                        ? `${dossier.user.calculatedAge} años · ${
                            dossier.user.ageTier === 'UNDER_14'
                              ? 'Menor (<14)'
                              : dossier.user.ageTier === 'TEEN_14_17'
                              ? 'Adolescente (14-17)'
                              : 'Adulto (18+)'
                          }`
                        : `Tramo: ${dossier.user.ageTier}`}
                    </span>
                  </div>
                </div>

                {dossier.user.statusReason && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                    <span className="font-semibold">Motivo del estado actual:</span>{' '}
                    {dossier.user.statusReason}
                  </div>
                )}
              </div>

              {/* Grid with Details */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800 space-y-2">
                  <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-purple-600" />
                    <span>Datos Académicos</span>
                  </h4>
                  <div className="space-y-1 text-slate-600 dark:text-slate-300">
                    <div>
                      <span className="text-slate-400">Nivel Educativo:</span>{' '}
                      {dossier.user.educationLevel || 'No especificado'}
                    </div>
                    <div>
                      <span className="text-slate-400">Curso:</span>{' '}
                      {dossier.user.course || 'No especificado'}
                    </div>
                    <div>
                      <span className="text-slate-400">Centro Educativo:</span>{' '}
                      {dossier.user.schoolName || 'Privado / No visible'}
                    </div>
                    <div>
                      <span className="text-slate-400">Gamificación:</span> Nv. {dossier.user.level} ·{' '}
                      {dossier.user.xp} XP · Racha de {dossier.user.streakDays} días
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800 space-y-2">
                  <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-purple-600" />
                    <span>Fechas y Seguridad</span>
                  </h4>
                  <div className="space-y-1 text-slate-600 dark:text-slate-300">
                    <div>
                      <span className="text-slate-400">Fecha de Registro:</span>{' '}
                      {new Date(dossier.user.createdAt).toLocaleString()}
                    </div>
                    <div>
                      <span className="text-slate-400">Último Acceso:</span>{' '}
                      {dossier.user.lastActiveAt
                        ? new Date(dossier.user.lastActiveAt).toLocaleString()
                        : 'Desconocido'}
                    </div>
                    <div>
                      <span className="text-slate-400">Email Verificado:</span>{' '}
                      {dossier.user.emailVerified ? 'Sí' : 'No'}
                    </div>
                    <div>
                      <span className="text-slate-400">Onboarding completado:</span>{' '}
                      {dossier.user.onboardingCompleted ? 'Completado' : 'Pendiente'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Parental Consent Card */}
              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800 space-y-2">
                <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-purple-600" />
                  <span>Estado de Autorización Parental (&lt;14 años)</span>
                </h4>

                {dossier.guardianAuth ? (
                  <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/40 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-900 dark:text-white">
                        Tutor: {dossier.guardianAuth.guardianFullName} ({dossier.guardianAuth.relationship})
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          dossier.guardianAuth.verificationStatus === 'VERIFIED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : dossier.guardianAuth.verificationStatus === 'INFO_REQUIRED'
                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                        }`}
                      >
                        {dossier.guardianAuth.verificationStatus}
                      </span>
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      Email tutor: {dossier.guardianAuth.guardianEmail}
                    </div>
                    {dossier.guardianAuth.adminReviewNotes && (
                      <div className="text-slate-600 dark:text-slate-300">
                        <span className="font-medium">Notas de revisión:</span>{' '}
                        {dossier.guardianAuth.adminReviewNotes}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-slate-500 dark:text-slate-400 text-xs">
                    {dossier.user.ageTier === 'UNDER_14'
                      ? 'Sin solicitud de autorización parental registrada. Acceso preventivo bloqueado por minoría de edad.'
                      : 'No aplicable (usuario mayor de 14 años conforme a LOPDGDD art. 7).'}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: LEGAL ACCEPTANCES */}
          {activeTab === 'legal' && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-slate-900 dark:text-white">
                  Historial de Aceptaciones Normativas Registradas
                </h4>
                <span className="text-slate-400 text-[11px]">
                  Total: {dossier.legalAcceptances.length} consentimientos
                </span>
              </div>

              {dossier.legalAcceptances.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-slate-500 dark:border-slate-700">
                  No se registran aceptaciones legales para este usuario.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <tr>
                        <th className="p-2.5">Documento</th>
                        <th className="p-2.5">Tipo</th>
                        <th className="p-2.5">Fecha</th>
                        <th className="p-2.5">IP de Registro</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                      {dossier.legalAcceptances.map((acc) => (
                        <tr key={acc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="p-2.5 font-medium">{acc.documentSlug}</td>
                          <td className="p-2.5">{acc.consentType || 'EXPLICIT_ACCEPTANCE'}</td>
                          <td className="p-2.5">{new Date(acc.acceptedAt).toLocaleString()}</td>
                          <td className="p-2.5 font-mono text-[11px] text-slate-400">
                            {acc.ipAddress || 'No almacenada (anónima)'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: USER ACTIVITY */}
          {activeTab === 'activity' && (
            <div className="space-y-4 text-xs">
              {/* Stat counters grid */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-slate-400 text-[11px]">Asignaturas</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-white">
                    {dossier.stats.subjectsCount}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-slate-400 text-[11px]">Tareas Creadas</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-white">
                    {dossier.stats.tasksCount}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-slate-400 text-[11px]">Sesiones de Estudio</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-white">
                    {dossier.stats.studySessionsCount} ({dossier.stats.totalStudyMinutes} min)
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-slate-400 text-[11px]">Clases & Grupos</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-white">
                    {dossier.stats.classesCount} clases · {dossier.stats.groupsCount} grupos
                  </div>
                </div>
              </div>

              {/* Recent activity items */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800 space-y-2">
                  <h4 className="font-semibold text-slate-900 dark:text-white">
                    Últimas Tareas Registradas
                  </h4>
                  {dossier.recentActivity.tasks.length === 0 ? (
                    <p className="text-slate-400">Sin tareas recientes.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {dossier.recentActivity.tasks.map((t) => (
                        <div key={t.id} className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                          <span className="truncate max-w-[200px]">{t.title}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800">
                            {t.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800 space-y-2">
                  <h4 className="font-semibold text-slate-900 dark:text-white">
                    Publicaciones en Muro Escolar
                  </h4>
                  {dossier.recentActivity.posts.length === 0 ? (
                    <p className="text-slate-400">Sin publicaciones en el muro.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {dossier.recentActivity.posts.map((p) => (
                        <div key={p.id} className="truncate text-slate-600 dark:text-slate-300">
                          &ldquo;{p.content.slice(0, 70)}...&rdquo;
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: INTERNAL STAFF NOTES */}
          {activeTab === 'notes' && (
            <div className="space-y-4 text-xs">
              <div className="rounded-lg bg-purple-50 p-3 text-purple-900 dark:bg-purple-950/30 dark:text-purple-300">
                <p className="font-medium text-[11px]">
                  Confidencialidad: Las notas internas son visibles exclusivamente para el equipo de Staff (Moderadores y Administradores). El usuario nunca tiene acceso a estas anotaciones.
                </p>
              </div>

              {/* Add Note Form */}
              <form onSubmit={handleAddNote} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800 space-y-2.5 bg-slate-50 dark:bg-slate-800/40">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Añadir nota interna confidencial
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="text-[11px] text-slate-500">Categoría:</label>
                    <select
                      value={newNoteCategory}
                      onChange={(e) => setNewNoteCategory(e.target.value as any)}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      <option value="GENERAL">General</option>
                      <option value="COMPLIANCE">Cumplimiento Legal</option>
                      <option value="MODERATION">Moderación</option>
                      <option value="SUPPORT">Soporte Técnico</option>
                    </select>
                  </div>
                </div>

                <textarea
                  value={newNoteContent}
                  onChange={(e) => setNewNoteContent(e.target.value)}
                  rows={2}
                  placeholder="Escribe observaciones administrativas o de conducta sobre este usuario..."
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingNote || !newNoteContent.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-700 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{savingNote ? 'Guardando...' : 'Guardar nota interna'}</span>
                  </button>
                </div>
              </form>

              {/* Notes List */}
              <div className="space-y-2">
                {dossier.internalNotes.length === 0 ? (
                  <p className="text-center text-slate-400 py-4">
                    No hay notas internas registradas sobre este usuario.
                  </p>
                ) : (
                  dossier.internalNotes.map((note) => (
                    <div
                      key={note.id}
                      className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {note.authorName} ({note.authorRole})
                          </span>
                          <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-700 dark:bg-purple-950/40 dark:text-purple-300">
                            {note.category}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400">
                            {new Date(note.createdAt).toLocaleString()}
                          </span>
                          {(note.authorId === profile?.id || isSuperAdmin) && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteNote(note.id)}
                              className="text-slate-400 hover:text-rose-600"
                              title="Eliminar nota"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                        {note.content}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 5: ADMINISTRATIVE ACTIONS */}
          {activeTab === 'actions' && (
            <div className="space-y-4 text-xs">
              {/* Profile Modification Form */}
              <form onSubmit={handleSaveProfile} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800 space-y-3">
                <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-purple-600" />
                  <span>Modificación Administrativa de Perfil</span>
                </h4>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nombre para mostrar:
                    </label>
                    <input
                      type="text"
                      value={editDisplayName}
                      onChange={(e) => setEditDisplayName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nombre de usuario (@username):
                    </label>
                    <input
                      type="text"
                      value={editUsername}
                      onChange={(e) => setEditUsername(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nivel Educativo:
                    </label>
                    <input
                      type="text"
                      value={editEducationLevel}
                      onChange={(e) => setEditEducationLevel(e.target.value)}
                      placeholder="Ej: Bachillerato"
                      className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Curso:
                    </label>
                    <input
                      type="text"
                      value={editCourse}
                      onChange={(e) => setEditCourse(e.target.value)}
                      placeholder="Ej: 2º Bachillerato Científico"
                      className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-purple-600 dark:hover:bg-purple-700 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingProfile ? 'Guardando...' : 'Guardar cambios de perfil'}</span>
                  </button>
                </div>
              </form>

              {/* Status and Role Actions */}
              <div className="grid gap-3 sm:grid-cols-2">
                {/* Status change form */}
                <form onSubmit={handleUpdateStatus} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800 space-y-3">
                  <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Ban className="w-4 h-4 text-amber-600" />
                    <span>Suspender o Bloquear Cuenta</span>
                  </h4>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nuevo Estado:
                    </label>
                    <select
                      value={statusAction}
                      onChange={(e) => setStatusAction(e.target.value as any)}
                      className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      <option value="ACTIVE">Activa (Sin restricciones)</option>
                      <option value="SUSPENDED">Suspendida temporalmente</option>
                      <option value="BLOCKED">Bloqueada permanentemente</option>
                    </select>
                  </div>

                  {statusAction === 'SUSPENDED' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Suspender hasta (opcional):
                      </label>
                      <input
                        type="datetime-local"
                        value={suspendedUntil}
                        onChange={(e) => setSuspendedUntil(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Justificación / Motivo:
                    </label>
                    <input
                      type="text"
                      value={statusReason}
                      onChange={(e) => setStatusReason(e.target.value)}
                      placeholder="Motivo obligatorio para suspender o bloquear..."
                      className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={updatingStatus}
                    className="w-full rounded-lg bg-amber-600 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                  >
                    {updatingStatus ? 'Aplicando...' : 'Actualizar estado de la cuenta'}
                  </button>
                </form>

                {/* Role and Session Revocation */}
                <div className="space-y-3">
                  {isAdmin && (
                    <form onSubmit={handleUpdateRole} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800 space-y-3">
                      <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Shield className="w-4 h-4 text-purple-600" />
                        <span>Modificación de Rol</span>
                      </h4>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Rol asignado:
                        </label>
                        <select
                          value={targetRole}
                          onChange={(e) => setTargetRole(e.target.value as any)}
                          className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        >
                          <option value="STUDENT">Estudiante (STUDENT)</option>
                          <option value="MODERATOR">Moderador (MODERATOR)</option>
                          {isSuperAdmin && <option value="ADMIN">Administrador (ADMIN)</option>}
                          {isSuperAdmin && <option value="SUPERADMIN">Superadministrador (SUPERADMIN)</option>}
                        </select>
                      </div>

                      <button
                        type="submit"
                        disabled={updatingRole}
                        className="w-full rounded-lg bg-purple-600 py-2 text-xs font-semibold text-white hover:bg-purple-700 disabled:opacity-50"
                      >
                        {updatingRole ? 'Cambiando rol...' : 'Guardar nuevo rol'}
                      </button>
                    </form>
                  )}

                  {/* Revoke Sessions Card */}
                  <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800 space-y-2">
                    <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-slate-600" />
                      <span>Seguridad de Sesiones</span>
                    </h4>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Cierra inmediatamente todas las sesiones activas del usuario en todos los dispositivos.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleRevokeSessions()}
                      disabled={revokingSessions}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300 disabled:opacity-50"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      <span>{revokingSessions ? 'Revocando...' : 'Revocar todas las sesiones activas'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: AUDIT & MODERATION HISTORY */}
          {activeTab === 'audit' && (
            <div className="space-y-4 text-xs">
              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800 space-y-2">
                <h4 className="font-semibold text-slate-900 dark:text-white">
                  Historial de Sanciones de Moderación ({dossier.moderationHistory.length})
                </h4>
                {dossier.moderationHistory.length === 0 ? (
                  <p className="text-slate-400">Sin sanciones ni advertencias registradas.</p>
                ) : (
                  <div className="space-y-2">
                    {dossier.moderationHistory.map((m) => (
                      <div key={m.id} className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/40 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900 dark:text-white">{m.actionType}</span>
                          <span className="text-[10px] text-slate-400">
                            {new Date(m.createdAt).toLocaleString()} · por {m.moderatorName}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{m.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {dossier.adminHistory.length > 0 && (
                <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800 space-y-2">
                  <h4 className="font-semibold text-slate-900 dark:text-white">
                    Historial de Auditoría Administrativa ({dossier.adminHistory.length})
                  </h4>
                  <div className="space-y-2">
                    {dossier.adminHistory.map((a) => (
                      <div key={a.id} className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/40 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900 dark:text-white">{a.action}</span>
                          <span className="text-[10px] text-slate-400">
                            {new Date(a.createdAt).toLocaleString()} · por {a.actorName}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          Resultado: {a.result}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
