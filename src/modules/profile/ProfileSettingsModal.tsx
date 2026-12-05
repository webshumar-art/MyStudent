import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  Cookie,
  Download,
  Lock,
  Scale,
  ShieldCheck,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { getSupabaseBrowserClient } from '../../lib/supabase.ts';
import { apiFetch, getAuthToken, uploadFileToServer } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { NotificationPreferencesPanel } from '../notifications/NotificationPreferencesPanel.tsx';

const EDUCATION_LEVELS = ['ESO', 'Bachillerato', 'Formación Profesional', 'Universidad', 'Otro'];

export function ProfileSettingsModal({
  open = true,
  onClose = () => {},
  initialTab = 'profile',
  embedded = false,
  hideTabs = false,
}: {
  open?: boolean;
  onClose?: () => void;
  initialTab?: 'profile' | 'notifications' | 'privacy';
  embedded?: boolean;
  hideTabs?: boolean;
}) {
  const { profile, refreshProfile, logout } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'profile' | 'notifications' | 'privacy'>(initialTab);
  const [firstName, setFirstName] = useState(profile?.firstName || '');
  const [lastName, setLastName] = useState(profile?.lastName || '');
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [educationLevel, setEducationLevel] = useState(profile?.educationLevel || 'ESO');
  const [course, setCourse] = useState(profile?.course || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile?.avatarUrl || null);
  const [preferredLocale, setPreferredLocale] = useState(profile?.preferredLocale || 'es');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exportingData, setExportingData] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Privacy & minor safeguards
  const [birthDate, setBirthDate] = useState(profile?.birthDate || '');
  const [schoolName, setSchoolName] = useState(profile?.schoolName || '');
  const [showBioPublicly, setShowBioPublicly] = useState(
    profile?.privacySettings?.showBioPublicly ?? true
  );
  const [showCoursePublicly, setShowCoursePublicly] = useState(
    profile?.privacySettings?.showCoursePublicly ?? true
  );
  const [allowFriendRequestsFrom, setAllowFriendRequestsFrom] = useState(
    profile?.privacySettings?.allowFriendRequestsFrom || 'EVERYONE'
  );
  const [allowDirectMessagesFrom, setAllowDirectMessagesFrom] = useState(
    profile?.privacySettings?.allowDirectMessagesFrom || 'EVERYONE'
  );
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [requestingGracePeriod, setRequestingGracePeriod] = useState(false);

  useEffect(() => {
    if (open || embedded) {
      setTab(initialTab);
      if (profile) {
        setFirstName(profile.firstName || '');
        setLastName(profile.lastName || '');
        setDisplayName(profile.displayName || '');
        setBio(profile.bio || '');
        setEducationLevel(profile.educationLevel || 'ESO');
        setCourse(profile.course || '');
        setAvatarUrl(profile.avatarUrl || null);
        setPreferredLocale(profile.preferredLocale || 'es');
        setBirthDate(profile.birthDate || '');
        setSchoolName(profile.schoolName || '');
        setShowBioPublicly(profile.privacySettings?.showBioPublicly ?? true);
        setShowCoursePublicly(profile.privacySettings?.showCoursePublicly ?? true);
        setAllowFriendRequestsFrom(profile.privacySettings?.allowFriendRequestsFrom || 'EVERYONE');
        setAllowDirectMessagesFrom(profile.privacySettings?.allowDirectMessagesFrom || 'EVERYONE');
      }
    }
  }, [open, embedded, initialTab, profile]);

  if (!profile) return null;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadFileToServer(file, 'avatars');
      setAvatarUrl(res.url);
      showToast('Avatar subido correctamente.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo subir la imagen.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          firstName,
          lastName,
          displayName,
          bio,
          educationLevel,
          course,
          avatarUrl,
          preferredLocale,
        }),
      });
      await refreshProfile();
      showToast('Perfil actualizado.', 'success');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al actualizar el perfil.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResendVerification = async () => {
    try {
      const supabase = await getSupabaseBrowserClient();
      if (!supabase) return;
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: profile.email,
      });
      if (error) {
        showToast('Espera unos minutos antes de reenviar el correo.', 'info');
      } else {
        showToast('Correo de verificación reenviado.', 'success');
      }
    } catch {
      showToast('Espera unos minutos antes de reenviar el correo.', 'info');
    }
  };

  const handleExportMyData = async () => {
    setExportingData(true);
    try {
      const token = await getAuthToken();
      const resp = await fetch('/api/auth/export-data', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error('No se pudieron exportar tus datos.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mystudent-mis-datos-${profile.username || 'cuenta'}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Copia personal de datos descargada en JSON.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al exportar tus datos.', 'error');
    } finally {
      setExportingData(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'ELIMINAR') {
      showToast('Escribe ELIMINAR para confirmar el borrado definitivo.', 'error');
      return;
    }
    setDeletingAccount(true);
    try {
      await apiFetch('/api/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ confirmation: 'ELIMINAR' }),
      });
      showToast('Tu cuenta y todos tus datos han sido eliminados.', 'info');
      onClose();
      await logout();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar tu cuenta.', 'error');
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleSavePrivacy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrivacy(true);
    try {
      if (birthDate) {
        await apiFetch('/api/legal/age-info', {
          method: 'PATCH',
          body: JSON.stringify({ birthDate, schoolName: schoolName.trim() || null }),
        });
      }
      await apiFetch('/api/legal/privacy-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          showBioPublicly,
          showCoursePublicly,
          allowFriendRequestsFrom,
          allowDirectMessagesFrom,
        }),
      });
      await refreshProfile();
      showToast('Ajustes de privacidad y datos de protección guardados.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudieron guardar los ajustes.', 'error');
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleScheduleGraceDeletion = async () => {
    if (!confirm('¿Deseas programar la supresión de tu cuenta con un período de gracia de 30 días?')) return;
    setRequestingGracePeriod(true);
    try {
      await apiFetch('/api/legal/account-deletion', {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Solicitud voluntaria desde configuración de privacidad',
          gracePeriodDays: 30,
        }),
      });
      showToast('Supresión programada para dentro de 30 días. Puedes cancelarla antes.', 'info');
      await refreshProfile();
    } catch {
      showToast('Error al programar la supresión.', 'error');
    } finally {
      setRequestingGracePeriod(false);
    }
  };

  const bodyContent = (
    <>
      {!hideTabs && (
        <div className="mb-4 flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1">
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'profile'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Perfil y datos</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('notifications')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'notifications'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Notificaciones</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('privacy')}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'privacy'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Privacidad</span>
          </button>
        </div>
      )}

      {tab === 'notifications' ? (
        <NotificationPreferencesPanel />
      ) : tab === 'privacy' ? (
        <div className="space-y-5 text-xs">
          {/* Age Tier & Minor Protection Notice */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 dark:border-blue-900 dark:bg-blue-950/30 p-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="font-semibold text-blue-900 dark:text-blue-200">
                Protección de Menores y Privacidad por Defecto (LOPDGDD art. 7)
              </span>
            </div>
            <p className="text-[11px] text-blue-800 dark:text-blue-300 leading-relaxed">
              Tramo actual de edad:{' '}
              <strong className="font-semibold">
                {profile.ageTier === 'UNDER_14'
                  ? 'Menor de 14 años (Acceso condicionado a tutor legal)'
                  : profile.ageTier === 'TEEN_14_17'
                  ? 'Estudiante de 14 a 17 años (Privacidad alta por defecto)'
                  : 'Mayor de 18 años'}
              </strong>
              . Tu centro educativo, correo, fecha de nacimiento, tareas y notas son estrictamente privados y nunca
              se muestran en perfiles públicos.
            </p>
          </div>

          <form onSubmit={handleSavePrivacy} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Fecha de nacimiento (confidencial)
                </label>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Centro educativo / Instituto / Universidad
                </label>
                <input
                  type="text"
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder="Privado: nunca visible públicamente"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
              <h4 className="font-semibold text-slate-900 dark:text-white">Visibilidad y contactos</h4>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBioPublicly}
                  onChange={(e) => setShowBioPublicly(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-slate-700 dark:text-slate-300">Mostrar mi biografía en mi perfil público</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showCoursePublicly}
                  onChange={(e) => setShowCoursePublicly(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-slate-700 dark:text-slate-300">Mostrar mi curso escolar en mi perfil público</span>
              </label>

              <div className="grid gap-3 sm:grid-cols-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Quién puede enviarme solicitudes de amistad
                  </label>
                  <select
                    value={allowFriendRequestsFrom}
                    onChange={(e: any) => setAllowFriendRequestsFrom(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="EVERYONE">Cualquier estudiante</option>
                    <option value="CLASS_ONLY">Solo compañeros de clase</option>
                    <option value="MUTUAL_FRIENDS">Amigos de amigos</option>
                    <option value="NOBODY">Nadie</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Quién puede enviarme mensajes directos
                  </label>
                  <select
                    value={allowDirectMessagesFrom}
                    onChange={(e: any) => setAllowDirectMessagesFrom(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="FRIENDS_ONLY">Solo mis amigos aceptados</option>
                    <option value="CLASS_ONLY">Solo compañeros de clase</option>
                    <option value="EVERYONE">Cualquier estudiante</option>
                    <option value="NOBODY">Nadie</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPrivacy}
                className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {savingPrivacy ? 'Guardando ajustes...' : 'Guardar privacidad'}
              </button>
            </div>
          </form>

          {/* ARCO Rights & Cookies */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <h4 className="font-semibold text-slate-900 dark:text-white">Derechos de Privacidad & Cookies</h4>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  window.dispatchEvent(new CustomEvent('mystudent:navigate', { detail: 'legal' }));
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Scale className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Centro Legal & Ejercicio ARCO+</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('mystudent:open-cookie-banner'));
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Cookie className="w-3.5 h-3.5 text-amber-600" />
                <span>Configurar cookies</span>
              </button>
            </div>

            {/* Scheduled Grace Period Deletion */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <h5 className="font-semibold text-slate-900 dark:text-white">Supresión programada de cuenta</h5>
                  <p className="text-[11px] text-slate-500">
                    Programa el borrado con 30 días de gracia por si cambias de opinión.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={requestingGracePeriod || Boolean(profile.accountDeletionScheduledFor)}
                  onClick={handleScheduleGraceDeletion}
                  className="rounded-lg border border-red-300 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/30 disabled:opacity-50"
                >
                  {profile.accountDeletionScheduledFor
                    ? 'Supresión ya programada'
                    : requestingGracePeriod
                    ? 'Programando...'
                    : 'Programar borrado (30 días)'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
      <form onSubmit={handleSave} className="space-y-4">
        <div className="flex items-center gap-4">
          <Avatar name={displayName || profile.displayName} src={avatarUrl} size="xl" />
          <div className="space-y-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? 'Subiendo...' : 'Cambiar avatar'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleAvatarUpload}
                disabled={uploading}
              />
            </label>
            <p className="text-[11px] text-slate-400">PNG, JPG o WebP · Máximo 2 MB</p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 px-4 py-3 text-xs flex items-center justify-between gap-3">
          <div>
            <p className="font-medium text-slate-700 dark:text-slate-200">{profile.email}</p>
            <p className="text-slate-500">
              {profile.emailVerified ? 'Correo verificado' : 'Correo pendiente de verificación'}
            </p>
          </div>
          {!profile.emailVerified && (
            <button
              type="button"
              onClick={handleResendVerification}
              className="font-medium text-blue-600 hover:underline whitespace-nowrap"
            >
              Verificar
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nombre
            </label>
            <input
              type="text"
              required
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Apellidos
            </label>
            <input
              type="text"
              required
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Nombre visible
          </label>
          <input
            type="text"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Biografía pública
          </label>
          <textarea
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Cuéntale a otros estudiantes qué estás preparando..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nivel
            </label>
            <select
              value={educationLevel}
              onChange={(e) => setEducationLevel(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              {EDUCATION_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Curso
            </label>
            <input
              type="text"
              required
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Idioma
            </label>
            <select
              value={preferredLocale}
              onChange={(e) => setPreferredLocale(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="es">Español</option>
              <option value="en">English</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          {!embedded && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {saving ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </form>

      <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={exportingData}
            onClick={handleExportMyData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingData ? 'Preparando copia...' : 'Exportar mis datos (JSON)'}</span>
          </button>

          <button
            type="button"
            onClick={() => setDeleteOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:underline"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Eliminar cuenta y todos mis datos</span>
          </button>
        </div>

        {deleteOpen && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 p-4 space-y-3">
            <div className="flex items-start gap-2 text-xs text-red-800 dark:text-red-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>
                Esta acción es irreversible y eliminará tu perfil, asignaturas, tareas, apuntes, sesiones de estudio, mensajes y cuenta de acceso. Escribe{' '}
                <strong className="font-mono">ELIMINAR</strong> para confirmar.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="ELIMINAR"
                className="flex-1 rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-mono uppercase"
              />
              <button
                type="button"
                disabled={deletingAccount || deleteConfirmText.trim().toUpperCase() !== 'ELIMINAR'}
                onClick={handleDeleteAccount}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingAccount ? 'Eliminando...' : 'Confirmar borrado'}
              </button>
            </div>
          </div>
        )}
      </div>
        </>
      )}
    </>
  );

  if (embedded) {
    return <div className="glass-panel rounded-2xl p-5 sm:p-6">{bodyContent}</div>;
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Configuración de cuenta"
      subtitle={`@${profile.username} · ${profile.role}`}
    >
      {bodyContent}
    </Modal>
  );
}
