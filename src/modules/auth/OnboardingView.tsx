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
  { num: 6, title: 'Descubre MyStudent', optional: false },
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

  // Step 1: Profile
  const [firstName, setFirstName] = useState(profile?.firstName || '');
  const [lastName, setLastName] = useState(profile?.lastName || '');
  const [username, setUsername] = useState(profile?.username || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile?.avatarUrl || null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const [usernameMessage, setUsernameMessage] = useState<string | null>(null);

  // Step 2: Education level & course
  const [educationLevel, setEducationLevel] = useState(profile?.educationLevel || 'ESO');
  const [course, setCourse] = useState(profile?.course || '4º ESO');

  // Step 3: Subjects
  const [savedSubjects, setSavedSubjects] = useState<Array<{ id: string; name: string; color: string }>>([]);
  const [draftSubjects, setDraftSubjects] = useState<DraftSubject[]>([]);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectColor, setNewSubjectColor] = useState('#2563EB');

  // Step 4: Schedule
  const [savedSchedule, setSavedSchedule] = useState<OnboardingStateResponse['scheduleEntries']>([]);
  const [draftSchedule, setDraftSchedule] = useState<DraftScheduleSlot[]>([]);
  const [slotSubject, setSlotSubject] = useState('');
  const [slotDay, setSlotDay] = useState(1);
  const [slotStart, setSlotStart] = useState('09:00');
  const [slotEnd, setSlotEnd] = useState('10:00');
  const [slotClassroom, setSlotClassroom] = useState('');

  // Step 5: Join Class or Group
  const [inviteCode, setInviteCode] = useState(() => {
    try {
      return sessionStorage.getItem('mystudent_pending_invite') || '';
    } catch {
      return '';
    }
  });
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
          }),
        });
        await refreshProfile();
        setStep(2);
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
        const res = await apiFetch<{
          joined?: { ok?: boolean; targetName?: string | null; inviteType?: string } | null;
        }>('/api/auth/onboarding/step', {
          method: 'POST',
          body: JSON.stringify({
            step: 5,
            action: action === 'skip' || !inviteCode.trim() ? 'skip' : 'save',
            code: inviteCode.trim(),
          }),
        });
        if (res.joined?.ok) {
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
        showToast('¡Configuración completada! Bienvenido a MyStudent.', 'success');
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
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto max-w-4xl px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center text-xs font-bold">
              M
            </span>
            <span className="font-display text-base font-bold">Bienvenida a MyStudent</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
              Paso {step} de 6
            </span>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-4xl px-6 py-8 space-y-6">
        {/* Progress Stepper */}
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
                className={`rounded-xl border px-3 py-2 text-left transition-colors disabled:opacity-50 ${
                  current
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                    : done
                    ? 'border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-900'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className={current ? 'text-blue-600 font-bold' : 'text-slate-400'}>
                    0{item.num}
                  </span>
                  {done && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                </div>
                <p className="mt-0.5 text-xs font-semibold truncate">{item.title}</p>
              </button>
            );
          })}
        </div>

        {/* Wizard Card */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm space-y-6">
          {loadingState ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Cargando tu progreso guardado...
            </div>
          ) : (
            <>
              {/* STEP 1: PROFILE */}
              {step === 1 && (
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      Paso 1: Completa tu perfil de estudiante
                    </h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Elige cómo te verán tus compañeros de clase. Tu correo electrónico permanece siempre privado.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <Avatar
                      src={avatarUrl}
                      name={`${firstName} ${lastName}`.trim() || 'Estudiante'}
                      size="lg"
                    />
                    <div>
                      <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingAvatar ? 'Subiendo...' : 'Subir foto (opcional)'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleAvatarUpload}
                          disabled={uploadingAvatar}
                          className="hidden"
                        />
                      </label>
                      <p className="mt-1 text-xs text-slate-400">PNG, JPG o WebP · máx. 2 MB</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Nombre
                      </label>
                      <input
                        type="text"
                        required
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="Lucía"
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
                        placeholder="García López"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Nombre de usuario único
                    </label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="ej. lucia_eso4"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                    {usernameMessage && (
                      <p
                        className={`mt-1 text-xs ${
                          usernameAvailable
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {usernameMessage}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Presentación breve (opcional)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={400}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Objetivos del curso, intereses académicos o asignaturas favoritas..."
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              {/* STEP 2: EDUCATION LEVEL & COURSE */}
              {step === 2 && (
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      Paso 2: Nivel educativo y curso
                    </h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Usaremos esta información para adaptar sugerencias de asignaturas y ayudarte a conectar con tu curso.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {EDUCATION_LEVELS.map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setEducationLevel(lvl)}
                        className={`rounded-xl border p-3.5 text-left transition-colors ${
                          educationLevel === lvl
                            ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <GraduationCap className="w-4 h-4 mb-1.5" />
                        <p className="text-sm font-semibold">{lvl}</p>
                      </button>
                    ))}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Curso actual o titulación
                    </label>
                    <input
                      type="text"
                      required
                      value={course}
                      onChange={(e) => setCourse(e.target.value)}
                      placeholder="Ej. 4º ESO, 2º Bachillerato Ciencias, 1º Ingeniería..."
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              {/* STEP 3: SUBJECTS (OPTIONAL) */}
              {step === 3 && (
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      Paso 3: Añade tus asignaturas (opcional)
                    </h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Elige entre sugerencias para {educationLevel} o añade las tuyas. Podrás editarlas más adelante.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-500">Sugerencias rápidas</p>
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
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45"
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: p.color }}
                            />
                            <span>{p.name}</span>
                            {already ? <Check className="w-3 h-3 text-emerald-600" /> : <Plus className="w-3 h-3" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-end gap-2">
                    <div className="flex-1 min-w-[200px]">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Otra asignatura
                      </label>
                      <input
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
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Color
                      </label>
                      <input
                        type="color"
                        value={newSubjectColor}
                        onChange={(e) => setNewSubjectColor(e.target.value)}
                        className="h-9 w-12 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-1 cursor-pointer"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => addDraftSubject(newSubjectName, newSubjectColor)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Añadir</span>
                    </button>
                  </div>

                  {(savedSubjects.length > 0 || draftSubjects.length > 0) && (
                    <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <p className="text-xs font-semibold text-slate-500">
                        Tus asignaturas ({savedSubjects.length + draftSubjects.length})
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {savedSubjects.map((s) => (
                          <div
                            key={s.id}
                            className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: s.color }}
                              />
                              <span className="font-medium">{s.name}</span>
                            </div>
                            <span className="text-emerald-600 font-mono">Guardada</span>
                          </div>
                        ))}
                        {draftSubjects.map((s, idx) => (
                          <div
                            key={s.name}
                            className="flex items-center justify-between rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: s.color }}
                              />
                              <span className="font-medium">{s.name}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setDraftSubjects((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-slate-400 hover:text-red-600"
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

              {/* STEP 4: SCHEDULE (OPTIONAL) */}
              {step === 4 && (
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      Paso 4: Configura tus primeras clases en el horario (opcional)
                    </h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Añade algunas franjas horarias semanales ahora o salta este paso para completarlo desde el módulo Horario.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Asignatura
                      </label>
                      {savedSubjects.length > 0 ? (
                        <select
                          value={slotSubject}
                          onChange={(e) => setSlotSubject(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                        >
                          <option value="">Selecciona asignatura...</option>
                          {savedSubjects.map((s) => (
                            <option key={s.id} value={s.name}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={slotSubject}
                          onChange={(e) => setSlotSubject(e.target.value)}
                          placeholder="Ej. Matemáticas"
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                        />
                      )}
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Día
                      </label>
                      <select
                        value={slotDay}
                        onChange={(e) => setSlotDay(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                      >
                        {DAYS.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Inicio
                      </label>
                      <input
                        type="time"
                        value={slotStart}
                        onChange={(e) => setSlotStart(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Fin
                      </label>
                      <input
                        type="time"
                        value={slotEnd}
                        onChange={(e) => setSlotEnd(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-1">
                      <button
                        type="button"
                        onClick={addDraftSlot}
                        className="w-full h-9 rounded-lg bg-slate-900 dark:bg-blue-600 text-white flex items-center justify-center hover:opacity-90"
                        title="Añadir franja"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Aula (opcional)
                    </label>
                    <input
                      type="text"
                      value={slotClassroom}
                      onChange={(e) => setSlotClassroom(e.target.value)}
                      placeholder="Ej. Aula 204"
                      className="w-full sm:w-64 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>

                  {(savedSchedule.length > 0 || draftSchedule.length > 0) && (
                    <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <p className="text-xs font-semibold text-slate-500">
                        Franjas configuradas ({savedSchedule.length + draftSchedule.length})
                      </p>
                      <div className="space-y-2">
                        {savedSchedule.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="font-semibold">{entry.subjectName}</span>
                              <span className="text-slate-500">
                                {' '}
                                · {DAYS.find((d) => d.id === entry.dayOfWeek)?.label} ·{' '}
                                <span className="font-mono tabular-nums">
                                  {entry.startTime}–{entry.endTime}
                                </span>
                                {entry.classroom ? ` · ${entry.classroom}` : ''}
                              </span>
                            </div>
                            <span className="text-emerald-600 font-mono">Guardada</span>
                          </div>
                        ))}
                        {draftSchedule.map((entry, idx) => (
                          <div
                            key={`${entry.subjectName}-${entry.dayOfWeek}-${entry.startTime}-${idx}`}
                            className="flex items-center justify-between rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="font-semibold">{entry.subjectName}</span>
                              <span className="text-slate-500">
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
                              className="text-slate-400 hover:text-red-600"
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

              {/* STEP 5: JOIN CLASS OR GROUP (OPTIONAL) */}
              {step === 5 && (
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      Paso 5: Únete a una clase o grupo (opcional)
                    </h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Si un compañero o profesor te compartió un código o enlace de invitación, introdúcelo aquí para unirte ahora.
                    </p>
                  </div>

                  {(classesCount > 0 || groupsCount > 0) && (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200">
                      Ya formas parte de {classesCount} clase(s) y {groupsCount} grupo(s).
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Código o token de invitación
                    </label>
                    <input
                      type="text"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      placeholder="Ej. CLS-XXXX o código de grupo / amistad"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                    />
                  </div>

                  {invitePreview && (
                    <div
                      className={`rounded-xl border px-4 py-3 text-xs ${
                        invitePreview.valid
                          ? 'border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 text-blue-900 dark:text-blue-200'
                          : 'border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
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
              )}

              {/* STEP 6: DISCOVER FEATURES */}
              {step === 6 && (
                <div className="space-y-5">
                  <div>
                    <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      Paso 6: Todo listo para empezar en MyStudent
                    </h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                      Estas son las principales áreas que ya tienes disponibles en tu espacio gratuito:
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[
                      {
                        icon: <BookOpen className="w-4 h-4 text-blue-600" />,
                        title: 'Académico y Apuntes',
                        desc: 'Deberes, exámenes, calificaciones con media automática y apuntes privados o compartidos.',
                      },
                      {
                        icon: <Calendar className="w-4 h-4 text-blue-600" />,
                        title: 'Horario y Recordatorios',
                        desc: 'Cuadrícula semanal de clases y alertas inteligentes antes de tus entregas y exámenes.',
                      },
                      {
                        icon: <Clock className="w-4 h-4 text-blue-600" />,
                        title: 'Temporizador de estudio',
                        desc: 'Sesiones con pausa y reanudación persistentes en servidor más estadísticas por asignatura.',
                      },
                      {
                        icon: <Users className="w-4 h-4 text-blue-600" />,
                        title: 'Comunidad, Clases e Invitaciones',
                        desc: 'Grupos de estudio, chat en tiempo real, eventos y tu enlace personal para invitar compañeros.',
                      },
                    ].map((card) => (
                      <div
                        key={card.title}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-1.5"
                      >
                        <div className="flex items-center gap-2 text-sm font-semibold">
                          {card.icon}
                          <span>{card.title}</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {card.desc}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Footer Actions */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  {step > 1 && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setStep((s) => Math.max(1, s - 1))}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Anterior</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  {(step === 3 || step === 4 || step === 5) && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveStep('skip')}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Saltar paso
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={saving || (step === 1 && usernameAvailable === false)}
                    onClick={() => handleSaveStep('save')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors disabled:opacity-50"
                  >
                    {step === 6 ? <Sparkles className="w-4 h-4" /> : null}
                    <span>
                      {saving
                        ? 'Guardando...'
                        : step === 6
                        ? 'Finalizar y entrar'
                        : step === 5 && !inviteCode.trim()
                        ? 'Continuar sin código'
                        : 'Guardar y continuar'}
                    </span>
                    {step < 6 && <ArrowRight className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
