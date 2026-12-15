import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  Clock,
  GraduationCap,
  LogOut,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { apiFetch, uploadFileToServer } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { TimePicker } from '../../components/ui/TimePicker.tsx';
import {
  Button,
  Checkbox,
  Input,
  Select,
  Textarea,
} from '../../components/ui/FormControls.tsx';
import type { PublicInvitePreview } from '../../types/mystudent.ts';

const EDUCATION_LEVELS = ['ESO', 'Bachillerato', 'Formación Profesional', 'Universidad', 'Otro'];

const SUBJECT_PRESETS: Record<string, Array<{ name: string; color: string }>> = {
  ESO: [
    { name: 'Matemáticas', color: '#2563EB' },
    { name: 'Lengua Castellana', color: '#DC2626' },
    { name: 'Inglés', color: '#0D9488' },
    { name: 'Física y Química', color: '#7C3AED' },
    { name: 'Geografía e Historia', color: '#D97706' },
    { name: 'Biología y Geología', color: '#16A34A' },
  ],
  Bachillerato: [
    { name: 'Matemáticas', color: '#2563EB' },
    { name: 'Historia de España', color: '#D97706' },
    { name: 'Lengua y Literatura', color: '#DC2626' },
    { name: 'Inglés', color: '#0D9488' },
    { name: 'Física', color: '#7C3AED' },
    { name: 'Química', color: '#0284C7' },
  ],
  'Formación Profesional': [
    { name: 'Sistemas y Redes', color: '#2563EB' },
    { name: 'Programación', color: '#0D9488' },
    { name: 'Bases de Datos', color: '#7C3AED' },
    { name: 'Entornos de Desarrollo', color: '#D97706' },
    { name: 'Inglés Técnico', color: '#16A34A' },
  ],
  Universidad: [
    { name: 'Cálculo', color: '#2563EB' },
    { name: 'Álgebra', color: '#7C3AED' },
    { name: 'Estadística', color: '#0D9488' },
    { name: 'Expresión y Redacción', color: '#DC2626' },
    { name: 'Proyecto', color: '#D97706' },
  ],
  Otro: [
    { name: 'Matemáticas', color: '#2563EB' },
    { name: 'Idiomas', color: '#0D9488' },
    { name: 'Ciencias', color: '#16A34A' },
  ],
};

const DAYS = [
  { id: 1, label: 'Lunes' },
  { id: 2, label: 'Martes' },
  { id: 3, label: 'Miércoles' },
  { id: 4, label: 'Jueves' },
  { id: 5, label: 'Viernes' },
  { id: 6, label: 'Sábado' },
  { id: 7, label: 'Domingo' },
];

const STEP_META = [
  { num: 1, title: 'Tu perfil', optional: false },
  { num: 2, title: 'Nivel y curso', optional: false },
  { num: 3, title: 'Asignaturas', optional: true },
  { num: 4, title: 'Horario', optional: true },
  { num: 5, title: 'Clase o grupo', optional: true },
  { num: 6, title: 'Listo', optional: false },
];

interface DraftSubject {
  name: string;
  color: string;
}

interface DraftScheduleSlot {
  subjectName: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  classroom: string;
  color: string;
}

interface OnboardingStateResponse {
  onboardingStep: number;
  onboardingCompleted: boolean;
  subjects: Array<{ id: string; name: string; color: string }>;
  scheduleEntries: Array<{
    id: string;
    subjectName: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    classroom: string;
    color: string;
  }>;
  classesCount: number;
  groupsCount: number;
}

export function OnboardingView() {
  const { profile, refreshProfile, logout } = useAuth();
  const { showToast } = useToast();

  const [step, setStep] = useState<number>(Math.min(6, Math.max(1, profile?.onboardingStep || 1)));
  const [loadingState, setLoadingState] = useState(true);
  const [saving, setSaving] = useState(false);

  const [firstName, setFirstName] = useState(profile?.firstName || '');
  const [lastName, setLastName] = useState(profile?.lastName || '');
  const [username, setUsername] = useState(profile?.username || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile?.avatarUrl || null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const [usernameMessage, setUsernameMessage] = useState<string | null>(null);

  const [educationLevel, setEducationLevel] = useState(profile?.educationLevel || 'ESO');
  const [course, setCourse] = useState(profile?.course || '4º ESO');

  const [savedSubjects, setSavedSubjects] = useState<Array<{ id: string; name: string; color: string }>>([]);
  const [draftSubjects, setDraftSubjects] = useState<DraftSubject[]>([]);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectColor, setNewSubjectColor] = useState('#2563EB');

  const [savedSchedule, setSavedSchedule] = useState<OnboardingStateResponse['scheduleEntries']>([]);
  const [draftSchedule, setDraftSchedule] = useState<DraftScheduleSlot[]>([]);
  const [slotSubject, setSlotSubject] = useState('');
  const [slotDay, setSlotDay] = useState(1);
  const [slotStart, setSlotStart] = useState('09:00');
  const [slotEnd, setSlotEnd] = useState('10:00');
  const [slotClassroom, setSlotClassroom] = useState('');

  const [accountType, setAccountType] = useState<'STUDENT' | 'PARENT' | 'LEGAL_GUARDIAN'>(() => {
    if (profile?.role === 'PARENT' || profile?.role === 'LEGAL_GUARDIAN') return profile.role;
    try {
      return sessionStorage.getItem('mystudent_pending_family_invite') ? 'PARENT' : 'STUDENT';
    } catch {
      return 'STUDENT';
    }
  });

  const [inviteCode, setInviteCode] = useState(() => {
    try {
      return sessionStorage.getItem('mystudent_pending_invite') || '';
    } catch {
      return '';
    }
  });
  const [familyInviteCode, setFamilyInviteCode] = useState(() => {
    try {
      return sessionStorage.getItem('mystudent_pending_family_invite') || '';
    } catch {
      return '';
    }
  });
  const [familyRelationship, setFamilyRelationship] = useState<
    'PARENT' | 'MOTHER' | 'FATHER' | 'LEGAL_GUARDIAN' | 'TUTOR' | 'OTHER'
  >('PARENT');
  const [minorConsentAcknowledged, setMinorConsentAcknowledged] = useState(false);
  const [familyPreview, setFamilyPreview] = useState<{
    valid: boolean;
    reason?: string;
    inviteKind?: string;
    relationshipHint?: string;
    expiresAt?: string;
  } | null>(null);
  const [invitePreview, setInvitePreview] = useState<PublicInvitePreview | null>(null);
  const [classesCount, setClassesCount] = useState(0);
  const [groupsCount, setGroupsCount] = useState(0);

  const loadOnboardingState = async () => {
    try {
      const data = await apiFetch<OnboardingStateResponse>('/api/auth/onboarding/state');
      setSavedSubjects(data.subjects || []);
      setSavedSchedule(data.scheduleEntries || []);
      setClassesCount(data.classesCount || 0);
      setGroupsCount(data.groupsCount || 0);
      if (data.onboardingStep >= 1 && data.onboardingStep <= 6) {
        setStep(data.onboardingStep);
      }
      if (!slotSubject && data.subjects.length > 0) {
        setSlotSubject(data.subjects[0].name);
      }
    } catch {
      // keep local defaults
    } finally {
      setLoadingState(false);
    }
  };

  useEffect(() => {
    loadOnboardingState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const clean = username.trim().toLowerCase();
    if (!clean) {
      setUsernameAvailable(null);
      setUsernameMessage(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{ available: boolean; reason?: string }>(
          `/api/auth/check-username?username=${encodeURIComponent(clean)}`
        );
        setUsernameAvailable(res.available);
        setUsernameMessage(
          res.available
            ? 'Nombre de usuario disponible'
            : res.reason || 'Este nombre de usuario ya está en uso.'
        );
      } catch {
        setUsernameAvailable(null);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [username]);

  useEffect(() => {
    const clean = inviteCode.trim();
    if (clean.length < 4) {
      setInvitePreview(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/growth/public-preview?code=${encodeURIComponent(clean)}`);
        if (res.ok) {
          const data = (await res.json()) as PublicInvitePreview;
          setInvitePreview(data);
        }
      } catch {
        setInvitePreview(null);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [inviteCode]);

  useEffect(() => {
    const clean = familyInviteCode.trim();
    if (clean.length < 4) {
      setFamilyPreview(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/family/invitations/preview?code=${encodeURIComponent(clean)}`);
        if (res.ok) {
          const data = (await res.json()) as {
            valid: boolean;
            reason?: string;
            inviteKind?: string;
            relationshipHint?: string;
            expiresAt?: string;
          };
          setFamilyPreview(data);
        }
      } catch {
        setFamilyPreview(null);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [familyInviteCode]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const uploaded = await uploadFileToServer(file, 'avatars');
      setAvatarUrl(uploaded.url);
      showToast('Foto de perfil subida.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo subir la foto.', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const addDraftSubject = (name: string, color: string) => {
    const clean = name.trim();
    if (!clean) return;
    const existsSaved = savedSubjects.some((s) => s.name.toLowerCase() === clean.toLowerCase());
    const existsDraft = draftSubjects.some((s) => s.name.toLowerCase() === clean.toLowerCase());
    if (existsSaved || existsDraft) {
      showToast('Esa asignatura ya está en tu lista.', 'info');
      return;
    }
    setDraftSubjects((prev) => [...prev, { name: clean, color }]);
    if (!slotSubject) setSlotSubject(clean);
    setNewSubjectName('');
  };

  const addDraftSlot = () => {
    const subjName = slotSubject.trim();
    if (!subjName) {
      showToast('Indica el nombre de la asignatura para esta clase.', 'error');
      return;
    }
    if (slotEnd <= slotStart) {
      showToast('La hora de finalización debe ser posterior a la de inicio.', 'error');
      return;
    }
    const matched =
      savedSubjects.find((s) => s.name.toLowerCase() === subjName.toLowerCase()) ||
      draftSubjects.find((s) => s.name.toLowerCase() === subjName.toLowerCase());

    setDraftSchedule((prev) => [
      ...prev,
      {
        subjectName: subjName,
        dayOfWeek: slotDay,
        startTime: slotStart,
        endTime: slotEnd,
        classroom: slotClassroom.trim(),
        color: matched?.color || '#2563EB',
      },
    ]);
    setSlotClassroom('');
  };

  const handleSaveStep = async (action: 'save' | 'skip' = 'save') => {
    setSaving(true);
    try {
      if (step === 1) {
        await apiFetch('/api/auth/onboarding/step', {
          method: 'POST',
          body: JSON.stringify({
            step: 1,
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            username: username.trim().toLowerCase(),
            bio: bio.trim(),
            avatarUrl,
            accountType,
          }),
        });
        await refreshProfile();
        setStep(accountType === 'STUDENT' ? 2 : 5);
      } else if (step === 2) {
        await apiFetch('/api/auth/onboarding/step', {
          method: 'POST',
          body: JSON.stringify({
            step: 2,
            educationLevel,
            course: course.trim(),
          }),
        });
        await refreshProfile();
        setStep(3);
      } else if (step === 3) {
        await apiFetch('/api/auth/onboarding/step', {
          method: 'POST',
          body: JSON.stringify({
            step: 3,
            action,
            subjects: action === 'save' ? draftSubjects : [],
          }),
        });
        setDraftSubjects([]);
        await loadOnboardingState();
        setStep(4);
      } else if (step === 4) {
        await apiFetch('/api/auth/onboarding/step', {
          method: 'POST',
          body: JSON.stringify({
            step: 4,
            action,
            entries: action === 'save' ? draftSchedule : [],
          }),
        });
        setDraftSchedule([]);
        await loadOnboardingState();
        setStep(5);
      } else if (step === 5) {
        const isFamily = accountType === 'PARENT' || accountType === 'LEGAL_GUARDIAN';
        const res = await apiFetch<{
          joined?: { ok?: boolean; targetName?: string | null; inviteType?: string } | null;
          familyLinkedMessage?: string | null;
        }>('/api/auth/onboarding/step', {
          method: 'POST',
          body: JSON.stringify(
            isFamily
              ? {
                  step: 5,
                  action: action === 'skip' || !familyInviteCode.trim() ? 'skip' : 'save',
                  familyInviteCode: familyInviteCode.trim(),
                  relationshipType: familyRelationship,
                  minorConsentAcknowledged,
                }
              : {
                  step: 5,
                  action: action === 'skip' || !inviteCode.trim() ? 'skip' : 'save',
                  code: inviteCode.trim(),
                }
          ),
        });
        if (res.familyLinkedMessage) {
          try {
            sessionStorage.removeItem('mystudent_pending_family_invite');
          } catch {
            // ignore
          }
          showToast(res.familyLinkedMessage, 'success');
          setFamilyInviteCode('');
        } else if (res.joined?.ok) {
          try {
            sessionStorage.removeItem('mystudent_pending_invite');
          } catch {
            // ignore
          }
          showToast(
            res.joined.targetName
              ? `Te has unido a "${res.joined.targetName}".`
              : 'Invitación procesada correctamente.',
            'success'
          );
          setInviteCode('');
        }
        await loadOnboardingState();
        setStep(6);
      } else if (step === 6) {
        await apiFetch('/api/auth/onboarding/step', {
          method: 'POST',
          body: JSON.stringify({ step: 6, action: 'save' }),
        });
        await refreshProfile();
        showToast(
          accountType === 'STUDENT'
            ? '¡Configuración completada! Bienvenido a MyStudent.'
            : '¡Cuenta familiar lista! Accediendo a MyStudent Family.',
          'success'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar este paso.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const allAvailableSubjects = [
    ...savedSubjects.map((s) => s.name),
    ...draftSubjects.map((s) => s.name),
  ];

  const presets = SUBJECT_PRESETS[educationLevel] || SUBJECT_PRESETS.Otro;

  return (
    <div className="min-h-screen text-[var(--ms-text)] flex flex-col">
      <header className="sticky top-0 z-30 h-16 glass-nav border-b ms-hairline">
        <div className="mx-auto max-w-4xl h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="liquid-btn-primary w-7 h-7 rounded-lg text-white flex items-center justify-center text-xs font-bold">
              M
            </span>
            <span className="font-display text-base font-bold text-[var(--ms-text)]">
              Configuración inicial
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="font-mono text-xs text-[var(--ms-text-muted)] tabular-nums whitespace-nowrap">
              {step} / 6
            </span>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<LogOut className="w-3.5 h-3.5" />}
              onClick={logout}
            >
              Salir
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 sm:px-6 py-8 space-y-6">
        {/* Stepper */}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
          {STEP_META.map((item) => {
            const done = step > item.num;
            const current = step === item.num;
            return (
              <button
                key={item.num}
                type="button"
                disabled={item.num > (profile?.onboardingStep || 1) && item.num > step}
                onClick={() => {
                  if (item.num <= Math.max(step, profile?.onboardingStep || 1)) {
                    setStep(item.num);
                  }
                }}
                className={`rounded-2xl px-3 py-2.5 text-left transition-all disabled:opacity-45 ${
                  current
                    ? 'border border-[var(--ms-electric)] bg-[rgba(var(--ms-accent-rgb),0.12)]'
                    : done
                    ? 'ms-surface border-emerald-500/35'
                    : 'ms-surface-inset'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                  <span className={current ? 'text-[var(--ms-electric)] font-bold' : 'text-[var(--ms-text-muted)]'}>
                    0{item.num}
                  </span>
                  {done && <Check className="w-3.5 h-3.5 text-emerald-500" />}
                </div>
                <p className="mt-0.5 text-xs font-semibold text-[var(--ms-text)] truncate">{item.title}</p>
              </button>
            );
          })}
        </div>

        {/* Main Wizard Card */}
        <section className="ms-spotlight-glass rounded-[var(--ms-radius-card)] p-6 sm:p-8 space-y-6">
          {loadingState ? (
            <div className="py-12 text-center text-sm text-[var(--ms-text-muted)]">
              Cargando tu progreso guardado...
            </div>
          ) : (
            <>
              {step === 1 && (
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--ms-text)]">
                      {accountType === 'STUDENT'
                        ? 'Completa tu perfil de estudiante'
                        : 'Completa tu perfil familiar'}
                    </h1>
                    <p className="mt-1 text-sm text-[var(--ms-text-muted)]">
                      Elige el tipo de cuenta y cómo quieres aparecer en la plataforma. Tu correo permanece privado.
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'STUDENT' as const, label: 'Estudiante' },
                      { id: 'PARENT' as const, label: 'Padre / Madre' },
                      { id: 'LEGAL_GUARDIAN' as const, label: 'Tutor legal' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAccountType(opt.id)}
                        className={`rounded-xl px-3 py-2.5 text-xs font-semibold transition-all ${
                          accountType === opt.id
                            ? 'liquid-btn-primary text-white'
                            : 'ms-surface-inset text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <Avatar
                      src={avatarUrl}
                      name={`${firstName} ${lastName}`.trim() || 'Estudiante'}
                      size="lg"
                    />
                    <div>
                      <label className="ms-surface-inset inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-[var(--ms-text)] cursor-pointer hover:border-[rgba(var(--ms-accent-rgb),0.4)] transition-colors">
                        <Upload className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
                        <span>{uploadingAvatar ? 'Subiendo...' : 'Subir foto (opcional)'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleAvatarUpload}
                          disabled={uploadingAvatar}
                          className="hidden"
                        />
                      </label>
                      <p className="mt-1 text-xs text-[var(--ms-text-muted)]">PNG, JPG o WebP · máx. 2 MB</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Nombre"
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Lucía"
                    />
                    <Input
                      label="Apellidos"
                      type="text"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="García López"
                    />
                  </div>

                  <Input
                    label="Nombre de usuario único"
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="ej. lucia_eso4"
                    success={usernameMessage && usernameAvailable ? usernameMessage : undefined}
                    error={usernameMessage && !usernameAvailable ? usernameMessage : undefined}
                  />

                  <Textarea
                    label="Presentación breve (opcional)"
                    rows={2}
                    maxLength={400}
                    showCounter
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Objetivos del curso, intereses académicos o asignaturas favoritas..."
                  />
                </div>
              )}

              {step === 2 && (
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--ms-text)]">
                      Nivel educativo y curso
                    </h1>
                    <p className="mt-1 text-sm text-[var(--ms-text-muted)]">
                      Usaremos esta información para adaptar sugerencias de asignaturas y ayudarte a conectar con tu curso.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {EDUCATION_LEVELS.map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setEducationLevel(lvl)}
                        className={`rounded-2xl p-3.5 text-left transition-all ${
                          educationLevel === lvl
                            ? 'border border-[var(--ms-electric)] bg-[rgba(var(--ms-accent-rgb),0.12)] text-[var(--ms-electric)]'
                            : 'ms-surface-inset text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)]'
                        }`}
                      >
                        <GraduationCap className="w-4 h-4 mb-1.5" />
                        <p className="text-sm font-semibold">{lvl}</p>
                      </button>
                    ))}
                  </div>

                  <Input
                    label="Curso actual o titulación"
                    type="text"
                    required
                    value={course}
                    onChange={(e) => setCourse(e.target.value)}
                    placeholder="Ej. 4º ESO, 2º Bachillerato Ciencias, 1º Ingeniería..."
                  />
                </div>
              )}

              {step === 3 && (
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--ms-text)]">
                      Añade tus asignaturas (opcional)
                    </h1>
                    <p className="mt-1 text-sm text-[var(--ms-text-muted)]">
                      Elige entre sugerencias para {educationLevel} o añade las tuyas. Podrás editarlas más adelante.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[var(--ms-text-muted)]">Sugerencias rápidas</p>
                    <div className="flex flex-wrap gap-2">
                      {presets.map((p) => {
                        const already = allAvailableSubjects.some(
                          (s) => s.toLowerCase() === p.name.toLowerCase()
                        );
                        return (
                          <button
                            key={p.name}
                            type="button"
                            disabled={already}
                            onClick={() => addDraftSubject(p.name, p.color)}
                            className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] disabled:opacity-45 transition-colors"
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: p.color }}
                            />
                            <span>{p.name}</span>
                            {already ? <Check className="w-3 h-3 text-emerald-500" /> : <Plus className="w-3 h-3" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-end gap-2">
                    <div className="flex-1 min-w-[200px]">
                      <Input
                        label="Otra asignatura"
                        type="text"
                        value={newSubjectName}
                        onChange={(e) => setNewSubjectName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addDraftSubject(newSubjectName, newSubjectColor);
                          }
                        }}
                        placeholder="Nombre de la asignatura"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--ms-text-muted)] mb-1">
                        Color
                      </label>
                      <input
                        type="color"
                        value={newSubjectColor}
                        onChange={(e) => setNewSubjectColor(e.target.value)}
                        className="ms-surface-inset h-10 w-12 rounded-xl p-1 cursor-pointer"
                      />
                    </div>
                    <Button
                      type="button"
                      leftIcon={<Plus className="w-3.5 h-3.5" />}
                      onClick={() => addDraftSubject(newSubjectName, newSubjectColor)}
                    >
                      Añadir
                    </Button>
                  </div>

                  {(savedSubjects.length > 0 || draftSubjects.length > 0) && (
                    <div className="space-y-2 pt-3 border-t ms-hairline">
                      <p className="text-xs font-semibold text-[var(--ms-text-muted)] tabular-nums">
                        Tus asignaturas ({savedSubjects.length + draftSubjects.length})
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {savedSubjects.map((s) => (
                          <div
                            key={s.id}
                            className="ms-surface-inset flex items-center justify-between rounded-xl px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: s.color }}
                              />
                              <span className="font-medium text-[var(--ms-text)]">{s.name}</span>
                            </div>
                            <span className="text-emerald-600 dark:text-emerald-400 font-mono">Guardada</span>
                          </div>
                        ))}
                        {draftSubjects.map((s, idx) => (
                          <div
                            key={s.name}
                            className="flex items-center justify-between rounded-xl border border-[rgba(var(--ms-accent-rgb),0.3)] bg-[rgba(var(--ms-accent-rgb),0.09)] px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: s.color }}
                              />
                              <span className="font-medium text-[var(--ms-text)]">{s.name}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setDraftSubjects((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-[var(--ms-text-muted)] hover:text-rose-500"
                              aria-label="Quitar asignatura"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {step === 4 && (
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--ms-text)]">
                      Configura tus primeras clases (opcional)
                    </h1>
                    <p className="mt-1 text-sm text-[var(--ms-text-muted)]">
                      Añade algunas franjas horarias semanales ahora o salta este paso para completarlo desde el módulo Horario.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-4">
                      {savedSubjects.length > 0 ? (
                        <Select
                          label="Asignatura"
                          value={slotSubject}
                          onChange={setSlotSubject}
                          placeholder="Selecciona asignatura..."
                          options={savedSubjects.map((s) => ({ value: s.name, label: s.name }))}
                        />
                      ) : (
                        <Input
                          label="Asignatura"
                          type="text"
                          value={slotSubject}
                          onChange={(e) => setSlotSubject(e.target.value)}
                          placeholder="Ej. Matemáticas"
                        />
                      )}
                    </div>
                    <div className="sm:col-span-3">
                      <Select
                        label="Día"
                        value={String(slotDay)}
                        onChange={(val) => setSlotDay(Number(val))}
                        options={DAYS.map((d) => ({ value: String(d.id), label: d.label }))}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <TimePicker label="Inicio" value={slotStart} onChange={setSlotStart} />
                    </div>
                    <div className="sm:col-span-2">
                      <TimePicker label="Fin" value={slotEnd} onChange={setSlotEnd} />
                    </div>
                    <div className="sm:col-span-1">
                      <Button
                        type="button"
                        onClick={addDraftSlot}
                        className="w-full"
                        title="Añadir franja"
                        aria-label="Añadir franja"
                      >
                        <Plus className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="sm:w-64">
                    <Input
                      label="Aula (opcional)"
                      type="text"
                      value={slotClassroom}
                      onChange={(e) => setSlotClassroom(e.target.value)}
                      placeholder="Ej. Aula 204"
                    />
                  </div>

                  {(savedSchedule.length > 0 || draftSchedule.length > 0) && (
                    <div className="space-y-2 pt-3 border-t ms-hairline">
                      <p className="text-xs font-semibold text-[var(--ms-text-muted)] tabular-nums">
                        Franjas configuradas ({savedSchedule.length + draftSchedule.length})
                      </p>
                      <div className="space-y-2">
                        {savedSchedule.map((entry) => (
                          <div
                            key={entry.id}
                            className="ms-surface-inset flex items-center justify-between rounded-xl px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="font-semibold text-[var(--ms-text)]">{entry.subjectName}</span>
                              <span className="text-[var(--ms-text-muted)]">
                                {' '}
                                · {DAYS.find((d) => d.id === entry.dayOfWeek)?.label} ·{' '}
                                <span className="font-mono tabular-nums">
                                  {entry.startTime}–{entry.endTime}
                                </span>
                                {entry.classroom ? ` · ${entry.classroom}` : ''}
                              </span>
                            </div>
                            <span className="text-emerald-600 dark:text-emerald-400 font-mono">Guardada</span>
                          </div>
                        ))}
                        {draftSchedule.map((entry, idx) => (
                          <div
                            key={`${entry.subjectName}-${entry.dayOfWeek}-${entry.startTime}-${idx}`}
                            className="flex items-center justify-between rounded-xl border border-[rgba(var(--ms-accent-rgb),0.3)] bg-[rgba(var(--ms-accent-rgb),0.09)] px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="font-semibold text-[var(--ms-text)]">{entry.subjectName}</span>
                              <span className="text-[var(--ms-text-muted)]">
                                {' '}
                                · {DAYS.find((d) => d.id === entry.dayOfWeek)?.label} ·{' '}
                                <span className="font-mono tabular-nums">
                                  {entry.startTime}–{entry.endTime}
                                </span>
                                {entry.classroom ? ` · ${entry.classroom}` : ''}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setDraftSchedule((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-[var(--ms-text-muted)] hover:text-rose-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {step === 5 && (
                accountType !== 'STUDENT' ? (
                  <div className="space-y-5">
                    <div>
                      <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--ms-text)]">
                        Vincula tu cuenta con el estudiante (opcional)
                      </h1>
                      <p className="mt-1 text-sm text-[var(--ms-text-muted)]">
                        Introduce el código o token generado por el estudiante desde Perfil → Familia y tutores. También puedes vincularlo más tarde desde MyStudent Family.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        label="Código de invitación familiar"
                        type="text"
                        value={familyInviteCode}
                        onChange={(e) => setFamilyInviteCode(e.target.value)}
                        placeholder="Ej. FAM-XXXX"
                        className="font-mono"
                      />
                      <Select
                        label="Relación con el estudiante"
                        value={familyRelationship}
                        onChange={(val) =>
                          setFamilyRelationship(
                            val as
                              | 'PARENT'
                              | 'MOTHER'
                              | 'FATHER'
                              | 'LEGAL_GUARDIAN'
                              | 'TUTOR'
                              | 'OTHER'
                          )
                        }
                        options={[
                          { value: 'PARENT', label: 'Padre / Madre' },
                          { value: 'MOTHER', label: 'Madre' },
                          { value: 'FATHER', label: 'Padre' },
                          { value: 'LEGAL_GUARDIAN', label: 'Tutor legal' },
                          { value: 'TUTOR', label: 'Tutor educativo' },
                          { value: 'OTHER', label: 'Otro familiar autorizado' },
                        ]}
                      />
                    </div>

                    {familyPreview && (
                      <div
                        className={`rounded-2xl border px-4 py-3 text-xs ${
                          familyPreview.valid
                            ? 'border-[rgba(var(--ms-accent-rgb),0.3)] bg-[rgba(var(--ms-accent-rgb),0.09)] text-[var(--ms-text)]'
                            : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {familyPreview.valid
                          ? 'Invitación familiar válida y lista para enviar solicitud de acceso.'
                          : familyPreview.reason || 'Código no válido o caducado.'}
                      </div>
                    )}

                    <Checkbox
                      checked={minorConsentAcknowledged}
                      onChange={setMinorConsentAcknowledged}
                      label="Confirmo que soy padre, madre o tutor autorizado y acepto el acceso de solo lectura conforme a los permisos otorgados por el estudiante y la normativa de protección de datos."
                    />
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div>
                      <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--ms-text)]">
                        Únete a una clase o grupo (opcional)
                      </h1>
                      <p className="mt-1 text-sm text-[var(--ms-text-muted)]">
                        Si un compañero o profesor te compartió un código o enlace de invitación, introdúcelo aquí para unirte ahora.
                      </p>
                    </div>

                    {(classesCount > 0 || groupsCount > 0) && (
                      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300 tabular-nums">
                        Ya formas parte de {classesCount} clase(s) y {groupsCount} grupo(s).
                      </div>
                    )}

                    <Input
                      label="Código o token de invitación"
                      type="text"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      placeholder="Ej. CLS-XXXX o código de grupo / amistad"
                      className="font-mono"
                    />

                    {invitePreview && (
                      <div
                        className={`rounded-2xl border px-4 py-3 text-xs ${
                          invitePreview.valid
                            ? 'border-[rgba(var(--ms-accent-rgb),0.3)] bg-[rgba(var(--ms-accent-rgb),0.09)] text-[var(--ms-text)]'
                            : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {invitePreview.valid ? (
                          <p>
                            Invitación válida:{' '}
                            <strong>
                              {invitePreview.targetName ||
                                (invitePreview.inviteType === 'FRIEND'
                                  ? `Amistad con ${invitePreview.inviterFirstName || 'un compañero'}`
                                  : 'Invitación a MyStudent')}
                            </strong>
                          </p>
                        ) : (
                          <p>{invitePreview.reason || 'Código no válido o caducado.'}</p>
                        )}
                      </div>
                    )}
                  </div>
                )
              )}

              {step === 6 && (
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--ms-text)]">
                      {accountType === 'STUDENT'
                        ? 'Todo listo para empezar en MyStudent'
                        : 'Todo listo para entrar en MyStudent Family'}
                    </h1>
                    <p className="mt-1 text-sm text-[var(--ms-text-muted)]">
                      {accountType === 'STUDENT'
                        ? 'Estas son las principales áreas que ya tienes disponibles en tu espacio gratuito:'
                        : 'Tu portal familiar en modo solo lectura respeta en todo momento los permisos configurados por el estudiante:'}
                    </p>
                  </div>

                  <div className="ms-surface rounded-2xl divide-y divide-[var(--ms-border-hairline)] overflow-hidden">
                    {(accountType === 'STUDENT'
                      ? [
                          {
                            icon: <BookOpen className="w-4 h-4 text-[var(--ms-electric)]" />,
                            title: 'Académico, Apuntes y Academy',
                            desc: 'Deberes, exámenes, calificaciones con media automática y lecciones interactivas.',
                          },
                          {
                            icon: <Calendar className="w-4 h-4 text-[var(--ms-electric)]" />,
                            title: 'Horario y Recordatorios',
                            desc: 'Cuadrícula semanal de clases y alertas inteligentes antes de tus entregas y exámenes.',
                          },
                          {
                            icon: <Clock className="w-4 h-4 text-[var(--ms-electric)]" />,
                            title: 'Enfoque, Estudio e IA',
                            desc: 'Temporizador sincronizado, tutor socrático con pizarra interactiva y modo voz.',
                          },
                          {
                            icon: <Users className="w-4 h-4 text-[var(--ms-electric)]" />,
                            title: 'Comunidad, Study Rooms y Clases',
                            desc: 'Salas colaborativas en tiempo real, chat, eventos e invitaciones.',
                          },
                        ]
                      : [
                          {
                            icon: <GraduationCap className="w-4 h-4 text-[var(--ms-electric)]" />,
                            title: 'Seguimiento de calificaciones',
                            desc: 'Consulta medias y evaluaciones publicadas según la programación elegida por el estudiante.',
                          },
                          {
                            icon: <BookOpen className="w-4 h-4 text-[var(--ms-electric)]" />,
                            title: 'Asignaturas y temario',
                            desc: 'Visualiza materias, profesorado y estado general de la planificación académica.',
                          },
                          {
                            icon: <Calendar className="w-4 h-4 text-[var(--ms-electric)]" />,
                            title: 'Exámenes y entregas próximas',
                            desc: 'Consulta el calendario de exámenes y tareas dentro del alcance permitido.',
                          },
                          {
                            icon: <Users className="w-4 h-4 text-[var(--ms-electric)]" />,
                            title: 'Control de privacidad transparente',
                            desc: 'El estudiante conserva en todo momento el control sobre qué información compartir.',
                          },
                        ]
                    ).map((card) => (
                      <div key={card.title} className="px-4 py-3.5 flex items-start gap-3">
                        <div className="ms-surface-inset w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5">
                          {card.icon}
                        </div>
                        <div className="min-w-0">
                          <h2 className="text-sm font-semibold text-[var(--ms-text)]">{card.title}</h2>
                          <p className="mt-0.5 text-xs text-[var(--ms-text-muted)] leading-relaxed">
                            {card.desc}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-4 border-t ms-hairline flex flex-wrap items-center justify-between gap-3">
                <div>
                  {step > 1 && (
                    <Button
                      variant="secondary"
                      disabled={saving}
                      leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}
                      onClick={() =>
                        setStep((s) =>
                          accountType !== 'STUDENT' && s === 5 ? 1 : Math.max(1, s - 1)
                        )
                      }
                    >
                      Anterior
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  {(step === 3 || step === 4 || step === 5) && (
                    <Button
                      variant="ghost"
                      disabled={saving}
                      onClick={() => handleSaveStep('skip')}
                    >
                      Saltar paso
                    </Button>
                  )}

                  <Button
                    loading={saving}
                    disabled={step === 1 && usernameAvailable === false}
                    leftIcon={step === 6 ? <Sparkles className="w-4 h-4" /> : undefined}
                    rightIcon={step < 6 ? <ArrowRight className="w-4 h-4" /> : undefined}
                    onClick={() => handleSaveStep('save')}
                  >
                    {saving
                      ? 'Guardando...'
                      : step === 6
                      ? 'Finalizar y entrar'
                      : step === 5 &&
                        !(accountType === 'STUDENT' ? inviteCode.trim() : familyInviteCode.trim())
                      ? 'Continuar sin código'
                      : 'Guardar y continuar'}
                  </Button>
                </div>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
