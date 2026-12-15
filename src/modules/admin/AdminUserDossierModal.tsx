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
import { Select } from '../../components/ui/FormControls.tsx';
import { UserActivityHistoryView } from './UserActivityHistoryView.tsx';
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
    bio?: string;
    avatarUrl?: string | null;
    preferredLocale?: string;
    scheduleShowWeekends?: boolean;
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
    rankTitle?: string;
    streakDays: number;
    bestStreakDays?: number;
    studyCoins?: number;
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
  const [editEmail, setEditEmail] = useState('');
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editAvatarUrl, setEditAvatarUrl] = useState('');
  const [editPreferredLocale, setEditPreferredLocale] = useState('es');
  const [editEducationLevel, setEditEducationLevel] = useState('');
  const [editCourse, setEditCourse] = useState('');
  const [editSchoolName, setEditSchoolName] = useState('');
  const [editBirthDate, setEditBirthDate] = useState('');
  const [editAgeTier, setEditAgeTier] = useState<'UNDER_14' | 'TEEN_14_17' | 'ADULT' | 'UNDECLARED'>('UNDECLARED');
  const [editEmailVerified, setEditEmailVerified] = useState(false);
  const [editOnboardingCompleted, setEditOnboardingCompleted] = useState(false);
  const [editScheduleShowWeekends, setEditScheduleShowWeekends] = useState(false);
  const [editUnder14AccessLocked, setEditUnder14AccessLocked] = useState(false);
  const [editXp, setEditXp] = useState(0);
  const [editLevel, setEditLevel] = useState(1);
  const [editRankTitle, setEditRankTitle] = useState('Aprendiz');
  const [editStreakDays, setEditStreakDays] = useState(0);
  const [editBestStreakDays, setEditBestStreakDays] = useState(0);
  const [editStudyCoins, setEditStudyCoins] = useState(0);
  const [savingProfile, setSavingProfile] = useState(false);

  // Password reset, guardian & deletion states
  const [generatingReset, setGeneratingReset] = useState(false);
  const [recoveryLink, setRecoveryLink] = useState<string | null>(null);
  const [guardianNotes, setGuardianNotes] = useState('');
  const [updatingGuardian, setUpdatingGuardian] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingUser, setDeletingUser] = useState(false);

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
      setEditEmail(res.user.email || '');
      setEditFirstName(res.user.firstName || '');
      setEditLastName(res.user.lastName || '');
      setEditBio(res.user.bio || '');
      setEditAvatarUrl(res.user.avatarUrl || '');
      setEditPreferredLocale(res.user.preferredLocale || 'es');
      setEditEducationLevel(res.user.educationLevel || '');
      setEditCourse(res.user.course || '');
      setEditSchoolName(res.user.schoolName || '');
      setEditBirthDate(res.user.birthDate || '');
      setEditAgeTier(res.user.ageTier || 'UNDECLARED');
      setEditEmailVerified(Boolean(res.user.emailVerified));
      setEditOnboardingCompleted(Boolean(res.user.onboardingCompleted));
      setEditScheduleShowWeekends(Boolean(res.user.scheduleShowWeekends));
      setEditUnder14AccessLocked(Boolean(res.user.under14AccessLocked));
      setEditXp(res.user.xp || 0);
      setEditLevel(res.user.level || 1);
      setEditRankTitle(res.user.rankTitle || 'Aprendiz');
      setEditStreakDays(res.user.streakDays || 0);
      setEditBestStreakDays(res.user.bestStreakDays || 0);
      setEditStudyCoins(res.user.studyCoins || 0);
      setStatusAction(res.user.status === 'PENDING_VERIFICATION' ? 'ACTIVE' : res.user.status);
      setTargetRole(res.user.role);
      setRecoveryLink(null);
      setConfirmDeleteOpen(false);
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
          email: editEmail.trim(),
          firstName: editFirstName.trim(),
          lastName: editLastName.trim(),
          bio: editBio.trim(),
          avatarUrl: editAvatarUrl.trim() || null,
          preferredLocale: editPreferredLocale,
          educationLevel: editEducationLevel.trim(),
          course: editCourse.trim(),
          schoolName: editSchoolName.trim(),
          birthDate: editBirthDate.trim() || null,
          ageTier: editAgeTier,
          emailVerified: editEmailVerified,
          onboardingCompleted: editOnboardingCompleted,
          scheduleShowWeekends: editScheduleShowWeekends,
          under14AccessLocked: editUnder14AccessLocked,
          xp: Number(editXp || 0),
          level: Number(editLevel || 1),
          rankTitle: editRankTitle.trim(),
          streakDays: Number(editStreakDays || 0),
          bestStreakDays: Number(editBestStreakDays || 0),
          studyCoins: Number(editStudyCoins || 0),
        }),
      });
      showToast('Todos los datos del usuario han sido guardados.', 'success');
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

  const handlePasswordReset = async () => {
    setGeneratingReset(true);
    try {
      const res = await apiFetch<{ recoveryLink: string | null; emailSent: boolean }>(
        `/api/admin/users/${userId}/password-reset`,
        { method: 'POST', body: JSON.stringify({ sendEmail: true }) }
      );
      setRecoveryLink(res.recoveryLink);
      showToast(
        res.emailSent
          ? 'Enlace generado y enviado por email al usuario.'
          : 'Enlace de recuperación generado.',
        'success'
      );
      void loadDossier();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo generar el enlace.', 'error');
    } finally {
      setGeneratingReset(false);
    }
  };

  const handleGuardianOverride = async (status: 'VERIFIED' | 'REJECTED' | 'INFO_REQUIRED') => {
    setUpdatingGuardian(true);
    try {
      await apiFetch(`/api/admin/users/${userId}/guardian`, {
        method: 'PATCH',
        body: JSON.stringify({ status, notes: guardianNotes.trim() }),
      });
      showToast('Autorización parental actualizada.', 'success');
      setGuardianNotes('');
      void loadDossier();
      onUserUpdated?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar la tutoría.', 'error');
    } finally {
      setUpdatingGuardian(false);
    }
  };

  const handleDeleteUser = async () => {
    setDeletingUser(true);
    try {
      await apiFetch(`/api/admin/users/${userId}`, { method: 'DELETE' });
      showToast('Cuenta eliminada definitivamente.', 'success');
      onUserUpdated?.();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar el usuario.', 'error');
    } finally {
      setDeletingUser(false);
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
          <div
            className="flex flex-wrap items-center gap-5 border-b border-[var(--ms-border-subtle)] text-xs"
            role="tablist"
          >
            {(
              [
                ['profile', 'Perfil & Legal', User],
                ['legal', `Aceptaciones (${dossier.legalAcceptances.length})`, Scale],
                ['activity', 'Actividad', Activity],
                ['notes', `Notas de Staff (${dossier.internalNotes.length})`, MessageSquare],
                ['actions', 'Acciones Admin', ShieldAlert],
                ['audit', 'Auditoría & Mod', Shield],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(id)}
                  className={`relative inline-flex items-center gap-1.5 pb-2.5 pt-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[var(--ms-electric)]'
                      : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                  {active && (
                    <span className="pointer-events-none absolute left-0 right-0 -bottom-px h-[2px] rounded-full bg-[var(--ms-electric)]" />
                  )}
                </button>
              );
            })}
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

              {/* 7-day to 30-day Detailed Route & Activity History */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <h4 className="font-semibold text-slate-900 dark:text-white">
                  Historial completo de actividad y secciones visitadas (última semana / máx. 30 días)
                </h4>
                <UserActivityHistoryView userId={userId} compact />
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
                    <span className="text-[11px] text-slate-500">Categoría:</span>
                    <Select
                      value={newNoteCategory}
                      onChange={(val) =>
                        setNewNoteCategory(val as 'GENERAL' | 'COMPLIANCE' | 'MODERATION' | 'SUPPORT')
                      }
                      className="min-w-[170px]"
                      options={[
                        { value: 'GENERAL', label: 'General' },
                        { value: 'COMPLIANCE', label: 'Cumplimiento Legal' },
                        { value: 'MODERATION', label: 'Moderación' },
                        { value: 'SUPPORT', label: 'Soporte Técnico' },
                      ]}
                    />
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
              {/* Full Profile, Academic & Economy Modification Form */}
              {isAdmin && (
                <form
                  onSubmit={handleSaveProfile}
                  className="rounded-xl border border-slate-200 p-4 dark:border-slate-800 space-y-4"
                >
                  <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-purple-600" />
                    <span>Edición Total de Usuario (Cuenta, Académico, Edad y Economía)</span>
                  </h4>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Nombre para mostrar
                      </label>
                      <input
                        type="text"
                        required
                        value={editDisplayName}
                        onChange={(e) => setEditDisplayName(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Nombre de usuario (@)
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
                        Email
                      </label>
                      <input
                        type="email"
                        required
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Nombre
                      </label>
                      <input
                        type="text"
                        value={editFirstName}
                        onChange={(e) => setEditFirstName(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Apellidos
                      </label>
                      <input
                        type="text"
                        value={editLastName}
                        onChange={(e) => setEditLastName(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <Select
                      label="Idioma preferido"
                      value={editPreferredLocale}
                      onChange={setEditPreferredLocale}
                      options={[
                        { value: 'es', label: 'Español (es)' },
                        { value: 'en', label: 'Inglés (en)' },
                        { value: 'ca', label: 'Catalán (ca)' },
                        { value: 'fr', label: 'Francés (fr)' },
                        { value: 'pt', label: 'Portugués (pt)' },
                      ]}
                    />
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Nivel Educativo
                      </label>
                      <input
                        type="text"
                        value={editEducationLevel}
                        onChange={(e) => setEditEducationLevel(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Curso
                      </label>
                      <input
                        type="text"
                        value={editCourse}
                        onChange={(e) => setEditCourse(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Centro Educativo
                      </label>
                      <input
                        type="text"
                        value={editSchoolName}
                        onChange={(e) => setEditSchoolName(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Fecha de nacimiento
                      </label>
                      <input
                        type="date"
                        value={editBirthDate}
                        onChange={(e) => setEditBirthDate(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <Select
                      label="Franja de edad"
                      value={editAgeTier}
                      onChange={(val) =>
                        setEditAgeTier(val as 'UNDER_14' | 'TEEN_14_17' | 'ADULT' | 'UNDECLARED')
                      }
                      options={[
                        { value: 'UNDECLARED', label: 'Sin declarar' },
                        { value: 'UNDER_14', label: 'Menor de 14' },
                        { value: 'TEEN_14_17', label: '14 a 17 años' },
                        { value: 'ADULT', label: 'Mayor de 18' },
                      ]}
                    />
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        URL Avatar
                      </label>
                      <input
                        type="text"
                        value={editAvatarUrl}
                        onChange={(e) => setEditAvatarUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Biografía
                    </label>
                    <textarea
                      rows={2}
                      value={editBio}
                      onChange={(e) => setEditBio(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  {/* Economy & Gamification */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      Economía y Gamificación
                    </p>
                    <div className="grid gap-3 grid-cols-2 sm:grid-cols-6">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">XP</label>
                        <input
                          type="number"
                          min={0}
                          value={editXp}
                          onChange={(e) => setEditXp(Number(e.target.value || 0))}
                          className="w-full rounded-lg border border-slate-300 p-2 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Nivel</label>
                        <input
                          type="number"
                          min={1}
                          value={editLevel}
                          onChange={(e) => setEditLevel(Number(e.target.value || 1))}
                          className="w-full rounded-lg border border-slate-300 p-2 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Rango</label>
                        <input
                          type="text"
                          value={editRankTitle}
                          onChange={(e) => setEditRankTitle(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 p-2 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Study Coins</label>
                        <input
                          type="number"
                          min={0}
                          value={editStudyCoins}
                          onChange={(e) => setEditStudyCoins(Number(e.target.value || 0))}
                          className="w-full rounded-lg border border-slate-300 p-2 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Racha días</label>
                        <input
                          type="number"
                          min={0}
                          value={editStreakDays}
                          onChange={(e) => setEditStreakDays(Number(e.target.value || 0))}
                          className="w-full rounded-lg border border-slate-300 p-2 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Mejor racha</label>
                        <input
                          type="number"
                          min={0}
                          value={editBestStreakDays}
                          onChange={(e) => setEditBestStreakDays(Number(e.target.value || 0))}
                          className="w-full rounded-lg border border-slate-300 p-2 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Account Flags */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editEmailVerified}
                        onChange={(e) => setEditEmailVerified(e.target.checked)}
                      />
                      <span>Email verificado</span>
                    </label>
                    <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editOnboardingCompleted}
                        onChange={(e) => setEditOnboardingCompleted(e.target.checked)}
                      />
                      <span>Onboarding listo</span>
                    </label>
                    <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editScheduleShowWeekends}
                        onChange={(e) => setEditScheduleShowWeekends(e.target.checked)}
                      />
                      <span>Fines en horario</span>
                    </label>
                    <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editUnder14AccessLocked}
                        onChange={(e) => setEditUnder14AccessLocked(e.target.checked)}
                      />
                      <span>Bloqueo menor &lt;14</span>
                    </label>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-purple-600 dark:hover:bg-purple-700 disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingProfile ? 'Guardando...' : 'Guardar todos los datos'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Guardian Verification Control (for ADMIN) */}
              {isAdmin && (
                <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800 space-y-2.5">
                  <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Control de Autorización Parental y Desbloqueo de Menor</span>
                  </h4>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={guardianNotes}
                      onChange={(e) => setGuardianNotes(e.target.value)}
                      placeholder="Nota administrativa opcional..."
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={updatingGuardian}
                        onClick={() => void handleGuardianOverride('VERIFIED')}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        Aprobar y desbloquear
                      </button>
                      <button
                        type="button"
                        disabled={updatingGuardian}
                        onClick={() => void handleGuardianOverride('INFO_REQUIRED')}
                        className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        Pedir datos
                      </button>
                      <button
                        type="button"
                        disabled={updatingGuardian}
                        onClick={() => void handleGuardianOverride('REJECTED')}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        Rechazar
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Status and Role Actions */}
              <div className="grid gap-3 sm:grid-cols-2">
                {/* Status change form */}
                <form onSubmit={handleUpdateStatus} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800 space-y-3">
                  <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Ban className="w-4 h-4 text-amber-600" />
                    <span>Suspender o Bloquear Cuenta</span>
                  </h4>

                  <Select
                    label="Nuevo Estado:"
                    value={statusAction}
                    onChange={(val) => setStatusAction(val as 'ACTIVE' | 'SUSPENDED' | 'BLOCKED')}
                    options={[
                      { value: 'ACTIVE', label: 'Activa (Sin restricciones)' },
                      { value: 'SUSPENDED', label: 'Suspendida temporalmente' },
                      { value: 'BLOCKED', label: 'Bloqueada permanentemente' },
                    ]}
                  />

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

                {/* Role, Password Reset, Session Revocation & Deletion */}
                <div className="space-y-3">
                  {isAdmin && (
                    <form onSubmit={handleUpdateRole} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800 space-y-3">
                      <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Shield className="w-4 h-4 text-purple-600" />
                        <span>Modificación de Rol</span>
                      </h4>

                      <Select
                        label="Rol asignado:"
                        value={targetRole}
                        onChange={(val) => setTargetRole(val as UserRole)}
                        options={[
                          { value: 'STUDENT', label: 'Estudiante (STUDENT)' },
                          { value: 'MODERATOR', label: 'Moderador (MODERATOR)' },
                          ...(isSuperAdmin
                            ? [
                                { value: 'ADMIN', label: 'Administrador (ADMIN)' },
                                { value: 'SUPERADMIN', label: 'Superadministrador (SUPERADMIN)' },
                              ]
                            : []),
                        ]}
                      />

                      <button
                        type="submit"
                        disabled={updatingRole}
                        className="w-full rounded-lg bg-purple-600 py-2 text-xs font-semibold text-white hover:bg-purple-700 disabled:opacity-50"
                      >
                        {updatingRole ? 'Cambiando rol...' : 'Guardar nuevo rol'}
                      </button>
                    </form>
                  )}

                  {/* Password Recovery & Sessions Card */}
                  {isAdmin && (
                    <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800 space-y-2.5">
                      <h4 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <KeyRound className="w-4 h-4 text-slate-600" />
                        <span>Seguridad, Contraseña y Sesiones</span>
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handlePasswordReset()}
                          disabled={generatingReset}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-300 disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{generatingReset ? 'Generando...' : 'Restablecer contraseña'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRevokeSessions()}
                          disabled={revokingSessions}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300 disabled:opacity-50"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          <span>{revokingSessions ? 'Revocando...' : 'Cerrar sesiones'}</span>
                        </button>
                      </div>
                      {recoveryLink && (
                        <div className="rounded-lg bg-slate-100 dark:bg-slate-800 p-2 space-y-1">
                          <p className="text-[10px] font-semibold text-slate-500">Enlace de recuperación generado:</p>
                          <input
                            type="text"
                            readOnly
                            value={recoveryLink}
                            onClick={(e) => (e.target as HTMLInputElement).select()}
                            className="w-full rounded bg-white dark:bg-slate-950 px-2 py-1 font-mono text-[10px] border border-slate-300 dark:border-slate-700"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Delete Account Card */}
                  {isAdmin && dossier.user.id !== profile?.id && (
                    <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/15 p-4 space-y-2">
                      <h4 className="font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                        <Trash2 className="w-4 h-4" />
                        <span>Zona de peligro: Eliminar cuenta</span>
                      </h4>
                      {!confirmDeleteOpen ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteOpen(true)}
                          className="rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50"
                        >
                          Eliminar cuenta definitivamente
                        </button>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={deletingUser}
                            onClick={() => void handleDeleteUser()}
                            className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            {deletingUser ? 'Eliminando...' : 'Sí, borrar cuenta y datos'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteOpen(false)}
                            className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs"
                          >
                            Cancelar
                          </button>
                        </div>
                      )}
                    </div>
                  )}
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
