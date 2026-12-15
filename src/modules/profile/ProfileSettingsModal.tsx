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
import { useI18n } from '../../contexts/I18nContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { normalizeLocale } from '../../i18n/translations.ts';
import { Modal } from '../../components/ui/Modal.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { CalendarDatePicker } from '../../components/ui/CalendarDatePicker.tsx';
import {
  Button,
  Checkbox,
  Input,
  SegmentedControl,
  Select,
  Textarea,
} from '../../components/ui/FormControls.tsx';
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
  const { setLocale } = useI18n();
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
      setLocale(normalizeLocale(preferredLocale));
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
        <div className="mb-4">
          <SegmentedControl<'profile' | 'notifications' | 'privacy'>
            value={tab}
            onChange={setTab}
            className="w-full"
            options={[
              { value: 'profile', label: 'Perfil y datos', icon: <User className="w-3.5 h-3.5" /> },
              {
                value: 'notifications',
                label: 'Notificaciones',
                icon: <Bell className="w-3.5 h-3.5" />,
              },
              {
                value: 'privacy',
                label: 'Privacidad',
                icon: <ShieldCheck className="w-3.5 h-3.5" />,
              },
            ]}
          />
        </div>
      )}

      {tab === 'notifications' ? (
        <NotificationPreferencesPanel />
      ) : tab === 'privacy' ? (
        <div className="space-y-5 text-xs">
          {/* Age Tier & Minor Protection Notice */}
          <div className="rounded-2xl border border-[rgba(var(--ms-accent-rgb),0.26)] bg-[rgba(var(--ms-accent-rgb),0.08)] p-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--ms-electric)] shrink-0" />
              <span className="font-semibold text-[var(--ms-text)]">
                Protección de Menores y Privacidad por Defecto (LOPDGDD art. 7)
              </span>
            </div>
            <p className="text-[11px] text-[var(--ms-text-muted)] leading-relaxed">
              Tramo actual de edad:{' '}
              <strong className="font-semibold text-[var(--ms-text)]">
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
              <CalendarDatePicker
                label="Fecha de nacimiento (confidencial)"
                value={birthDate}
                onChange={setBirthDate}
                allowClear
              />

              <Input
                label="Centro educativo / Instituto / Universidad"
                type="text"
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="Privado: nunca visible públicamente"
              />
            </div>

            <div className="space-y-3 rounded-2xl border border-[var(--ms-border-subtle)] p-4">
              <h4 className="font-semibold text-[var(--ms-text)]">Visibilidad y contactos</h4>

              <Checkbox
                checked={showBioPublicly}
                onChange={setShowBioPublicly}
                label="Mostrar mi biografía en mi perfil público"
              />

              <Checkbox
                checked={showCoursePublicly}
                onChange={setShowCoursePublicly}
                label="Mostrar mi curso escolar en mi perfil público"
              />

              <div className="grid gap-3 sm:grid-cols-2 pt-2 border-t border-[var(--ms-border-subtle)]">
                <Select
                  label="Quién puede enviarme solicitudes de amistad"
                  value={allowFriendRequestsFrom}
                  onChange={(val) =>
                    setAllowFriendRequestsFrom(
                      val as typeof allowFriendRequestsFrom
                    )
                  }
                  options={[
                    { value: 'EVERYONE', label: 'Cualquier estudiante' },
                    { value: 'CLASS_ONLY', label: 'Solo compañeros de clase' },
                    { value: 'MUTUAL_FRIENDS', label: 'Amigos de amigos' },
                    { value: 'NOBODY', label: 'Nadie' },
                  ]}
                />

                <Select
                  label="Quién puede enviarme mensajes directos"
                  value={allowDirectMessagesFrom}
                  onChange={(val) =>
                    setAllowDirectMessagesFrom(
                      val as typeof allowDirectMessagesFrom
                    )
                  }
                  options={[
                    { value: 'FRIENDS_ONLY', label: 'Solo mis amigos aceptados' },
                    { value: 'CLASS_ONLY', label: 'Solo compañeros de clase' },
                    { value: 'EVERYONE', label: 'Cualquier estudiante' },
                    { value: 'NOBODY', label: 'Nadie' },
                  ]}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" loading={savingPrivacy}>
                {savingPrivacy ? 'Guardando ajustes...' : 'Guardar privacidad'}
              </Button>
            </div>
          </form>

          {/* ARCO Rights & Cookies */}
          <div className="pt-3 border-t border-[var(--ms-border-subtle)] space-y-3">
            <h4 className="font-semibold text-[var(--ms-text)]">Derechos de Privacidad & Cookies</h4>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Scale className="w-3.5 h-3.5 text-[var(--ms-electric)]" />}
                onClick={() => {
                  onClose();
                  window.dispatchEvent(new CustomEvent('mystudent:navigate', { detail: 'legal' }));
                }}
              >
                Centro Legal & Ejercicio ARCO+
              </Button>

              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Cookie className="w-3.5 h-3.5 text-amber-500" />}
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('mystudent:open-cookie-banner'));
                }}
              >
                Configurar cookies
              </Button>
            </div>

            {/* Scheduled Grace Period Deletion */}
            <div className="rounded-2xl border border-[var(--ms-border-subtle)] p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h5 className="font-semibold text-[var(--ms-text)]">Supresión programada de cuenta</h5>
                  <p className="text-[11px] text-[var(--ms-text-muted)]">
                    Programa el borrado con 30 días de gracia por si cambias de opinión.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={requestingGracePeriod || Boolean(profile.accountDeletionScheduledFor)}
                  onClick={handleScheduleGraceDeletion}
                  className="rounded-xl border border-rose-300 px-3 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-400 dark:hover:bg-rose-950/30 disabled:opacity-50"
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

        <div className="rounded-2xl ms-surface-inset px-4 py-3 text-xs flex items-center justify-between gap-3">
          <div>
            <p className="font-medium text-[var(--ms-text)]">{profile.email}</p>
            <p className="text-[var(--ms-text-muted)]">
              {profile.emailVerified ? 'Correo verificado' : 'Correo pendiente de verificación'}
            </p>
          </div>
          {!profile.emailVerified && (
            <button
              type="button"
              onClick={handleResendVerification}
              className="font-semibold text-[var(--ms-electric)] hover:underline whitespace-nowrap"
            >
              Verificar
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Nombre"
            type="text"
            required
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
          />
          <Input
            label="Apellidos"
            type="text"
            required
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
          />
        </div>

        <Input
          label="Nombre visible"
          type="text"
          required
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />

        <Textarea
          label="Biografía pública"
          rows={2}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="Cuéntale a otros estudiantes qué estás preparando..."
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Select
            label="Nivel"
            value={educationLevel}
            onChange={setEducationLevel}
            options={EDUCATION_LEVELS.map((l) => ({ value: l, label: l }))}
          />
          <Input
            label="Curso"
            type="text"
            required
            value={course}
            onChange={(e) => setCourse(e.target.value)}
          />
          <Select
            label="Idioma"
            value={preferredLocale}
            onChange={(next) => {
              setPreferredLocale(next);
              setLocale(normalizeLocale(next));
            }}
            options={[
              { value: 'es', label: 'Español' },
              { value: 'ca', label: 'Català' },
              { value: 'en', label: 'English' },
            ]}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          {!embedded && (
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
          )}
          <Button type="submit" loading={saving}>
            {saving ? 'Guardando...' : 'Guardar cambios'}
          </Button>
        </div>
      </form>

      <div className="mt-6 pt-4 border-t border-[var(--ms-border-subtle)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="secondary"
            size="sm"
            loading={exportingData}
            leftIcon={<Download className="w-3.5 h-3.5" />}
            onClick={handleExportMyData}
          >
            {exportingData ? 'Preparando copia...' : 'Exportar mis datos (JSON)'}
          </Button>

          <button
            type="button"
            onClick={() => setDeleteOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Eliminar cuenta y todos mis datos</span>
          </button>
        </div>

        {deleteOpen && (
          <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-4 space-y-3">
            <div className="flex items-start gap-2 text-xs text-rose-800 dark:text-rose-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>
                Esta acción es irreversible y eliminará tu perfil, asignaturas, tareas, apuntes, sesiones de estudio, mensajes y cuenta de acceso. Escribe{' '}
                <strong className="font-mono">ELIMINAR</strong> para confirmar.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="ELIMINAR"
                containerClassName="flex-1"
                className="font-mono uppercase"
              />
              <Button
                variant="destructive"
                size="sm"
                loading={deletingAccount}
                disabled={deleteConfirmText.trim().toUpperCase() !== 'ELIMINAR'}
                onClick={handleDeleteAccount}
              >
                {deletingAccount ? 'Eliminando...' : 'Confirmar borrado'}
              </Button>
            </div>
          </div>
        )}
      </div>
        </>
      )}
    </>
  );

  if (embedded) {
    return <div className="ms-surface rounded-2xl p-5 sm:p-6">{bodyContent}</div>;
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
