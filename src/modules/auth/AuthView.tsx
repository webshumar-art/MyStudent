import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  GraduationCap,
  MessageSquare,
  Moon,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import { getSupabaseBrowserClient, type PublicRuntimeConfig } from '../../lib/supabase.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LegalDocModal } from '../legal/LegalDocModal.tsx';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher.tsx';
import {
  Button,
  Checkbox,
  Input,
  PasswordInput,
  SegmentedControl,
  Select,
} from '../../components/ui/FormControls.tsx';
import type { PublicInvitePreview } from '../../types/mystudent.ts';

type AuthMode = 'login' | 'register' | 'reset';

const EDUCATION_LEVELS = ['ESO', 'Bachillerato', 'Formación Profesional', 'Universidad', 'Otro'];

interface AuthViewProps {
  forceRecoveryMode?: boolean;
  initialMode?: 'login' | 'register';
  onBackToLanding?: () => void;
  pendingInviteCode?: string | null;
  runtimeConfig?: PublicRuntimeConfig | null;
}

export function AuthView({
  forceRecoveryMode = false,
  initialMode = 'login',
  onBackToLanding,
  pendingInviteCode,
  runtimeConfig,
}: AuthViewProps) {
  const { supabaseConfigured, refreshProfile, clearPasswordRecovery, darkMode, toggleDarkMode } =
    useAuth();
  const { showToast } = useToast();
  const registrationOpen = runtimeConfig?.allowRegistration !== false;
  const brandName = (runtimeConfig?.platformName || 'MyStudent').trim() || 'MyStudent';
  const brandInitial = brandName.charAt(0).toUpperCase() || 'M';

  const [mode, setMode] = useState<AuthMode>(
    initialMode === 'register' && !registrationOpen ? 'login' : initialMode
  );
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [invitePreview, setInvitePreview] = useState<PublicInvitePreview | null>(null);

  const [acceptTerms, setAcceptTerms] = useState(false);
  const [confirmAge, setConfirmAge] = useState(false);
  const [activeLegalSlug, setActiveLegalSlug] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode === 'register' && !registrationOpen ? 'login' : initialMode);
  }, [initialMode, registrationOpen]);

  useEffect(() => {
    if (!pendingInviteCode) {
      setInvitePreview(null);
      return;
    }
    let active = true;
    fetch(`/api/growth/public-preview?code=${encodeURIComponent(pendingInviteCode)}`)
      .then((r) => r.json())
      .then((data: PublicInvitePreview) => {
        if (active) setInvitePreview(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pendingInviteCode]);

  const [accountType, setAccountType] = useState<'STUDENT' | 'PARENT' | 'LEGAL_GUARDIAN'>(() => {
    try {
      return sessionStorage.getItem('mystudent_pending_family_invite') ? 'PARENT' : 'STUDENT';
    } catch {
      return 'STUDENT';
    }
  });
  const [hasPendingFamilyInvite] = useState<boolean>(() => {
    try {
      return Boolean(sessionStorage.getItem('mystudent_pending_family_invite'));
    } catch {
      return false;
    }
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState('');
  const [educationLevel, setEducationLevel] = useState('ESO');
  const [course, setCourse] = useState('4º ESO');

  const mapSupabaseError = (msg: string) => {
    const lower = msg.toLowerCase();
    if (lower.includes('invalid login credentials')) {
      return 'Correo o contraseña incorrectos.';
    }
    if (lower.includes('email not confirmed')) {
      return 'Debes confirmar tu correo electrónico antes de iniciar sesión. Revisa tu bandeja de entrada.';
    }
    if (lower.includes('user already registered')) {
      return 'Ya existe una cuenta registrada con ese correo electrónico.';
    }
    if (lower.includes('password should be at least')) {
      return 'La contraseña debe tener al menos 6 caracteres.';
    }
    if (lower.includes('rate limit')) {
      return 'Demasiados intentos en poco tiempo. Espera unos minutos e inténtalo de nuevo.';
    }
    return msg || 'No se pudo completar la autenticación.';
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const supabase = await getSupabaseBrowserClient();
      if (!supabase) {
        setErrorMsg('Faltan las credenciales de Supabase (SUPABASE_URL y SUPABASE_ANON_KEY).');
        return;
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (error) {
        setErrorMsg(mapSupabaseError(error.message));
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo iniciar sesión con Google.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordRecoveryUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const supabase = await getSupabaseBrowserClient();
      if (!supabase) return;
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setErrorMsg(mapSupabaseError(error.message));
        return;
      }
      clearPasswordRecovery();
      await refreshProfile();
      showToast('Contraseña actualizada correctamente.', 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo actualizar la contraseña.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const supabase = await getSupabaseBrowserClient();
      if (!supabase) {
        setErrorMsg('Configura primero SUPABASE_URL y SUPABASE_ANON_KEY en los Secrets del proyecto.');
        setBusy(false);
        return;
      }

      if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin,
        });
        if (error) {
          setErrorMsg(mapSupabaseError(error.message));
        } else {
          setInfoMsg('Si el correo existe, recibirás instrucciones para restablecer tu contraseña.');
        }
        setBusy(false);
        return;
      }

      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMsg(mapSupabaseError(error.message));
          return;
        }
        await refreshProfile();
        return;
      }

      if (!registrationOpen) {
        setErrorMsg('El registro público de nuevas cuentas está cerrado temporalmente por administración.');
        setBusy(false);
        return;
      }
      if (!acceptTerms || !confirmAge) {
        setErrorMsg('Debes aceptar los Términos de Servicio, la Política de Privacidad y confirmar que tienes 14 años o más.');
        setBusy(false);
        return;
      }

      const isFamilySignup = accountType === 'PARENT' || accountType === 'LEGAL_GUARDIAN';
      if (!firstName.trim() || !lastName.trim() || !username.trim() || (!isFamilySignup && !course.trim())) {
        setErrorMsg(
          isFamilySignup
            ? 'Completa tu nombre, apellidos y nombre de usuario.'
            : 'Completa todos los campos de tu perfil académico.'
        );
        setBusy(false);
        return;
      }

      const cleanUsername = username.trim().toLowerCase();
      if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
        setErrorMsg('El nombre de usuario debe tener entre 3 y 24 caracteres (letras, números o _).');
        setBusy(false);
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: window.location.origin,
          data: {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            full_name: `${firstName.trim()} ${lastName.trim()}`.trim(),
            username: cleanUsername,
            account_type: accountType,
            education_level: isFamilySignup ? 'Familia' : educationLevel,
            course: isFamilySignup ? '' : course.trim(),
          },
        },
      });

      if (error) {
        setErrorMsg(mapSupabaseError(error.message));
        return;
      }

      if (data.session) {
        await refreshProfile();
        showToast('Cuenta creada. Completa ahora los pasos de bienvenida.', 'success');
      } else {
        setInfoMsg(
          'Cuenta creada. Revisa tu correo electrónico para confirmar tu dirección antes de iniciar sesión.'
        );
        setMode('login');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Error de autenticación.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen text-[var(--ms-text)] flex flex-col">
      <header className="sticky top-0 z-30 h-16 glass-nav border-b ms-hairline">
        <div className="mx-auto max-w-6xl h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {onBackToLanding && (
              <button
                type="button"
                onClick={onBackToLanding}
                className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Portada</span>
              </button>
            )}
            <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <span className="liquid-btn-primary w-7 h-7 rounded-lg text-white flex items-center justify-center text-xs font-bold">
                {brandInitial}
              </span>
              <span className="font-display text-base font-bold tracking-tight text-[var(--ms-text)]">
                {brandName}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher variant="compact" />
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? 'Modo claro' : 'Modo oscuro'}
              className="ms-surface-inset rounded-xl p-2 text-[var(--ms-text-muted)] hover:text-[var(--ms-electric)] transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-10 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Left editorial architecture */}
        <section className="lg:col-span-6 space-y-8">
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ms-electric)]">
              Espacio académico unificado · ESO, Bachillerato y Universidad
            </p>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.6rem] font-bold tracking-tight leading-[1.1] text-[var(--ms-text)] [text-wrap:balance]">
              Organiza tus estudios, colabora con tu clase y mide tu progreso real.
            </h1>
            <p className="text-sm sm:text-base text-[var(--ms-text-muted)] leading-relaxed max-w-xl">
              {brandName} reúne horario semanal, deberes, exámenes, apuntes, IA socrática y comunidad estudiantil en una interfaz limpia y diseñada para concentrarte.
            </p>
          </div>

          <div className="ms-surface rounded-[var(--ms-radius-card)] divide-y divide-[var(--ms-border-hairline)] overflow-hidden">
            {[
              {
                icon: <Calendar className="w-4 h-4 text-[var(--ms-electric)]" />,
                title: 'Planificación académica',
                desc: 'Deberes, exámenes y calendario unificado por asignaturas.',
              },
              {
                icon: <BookOpen className="w-4 h-4 text-[var(--ms-electric)]" />,
                title: 'Apuntes, Academy y medias',
                desc: 'Resúmenes organizados, flashcards 3D y cálculo ponderado automático.',
              },
              {
                icon: <Users className="w-4 h-4 text-[var(--ms-electric)]" />,
                title: 'Clases, grupos y Family Portal',
                desc: 'Entorno colaborativo con acceso familiar transparente de solo lectura.',
              },
              {
                icon: <MessageSquare className="w-4 h-4 text-[var(--ms-electric)]" />,
                title: 'Salas en vivo y mensajería',
                desc: 'Study Rooms con pizarra compartida, voz WebRTC y chat en tiempo real.',
              },
            ].map((item) => (
              <div key={item.title} className="px-5 py-3.5 flex items-start gap-3.5">
                <div className="ms-surface-inset w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5">
                  {item.icon}
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-[var(--ms-text)]">{item.title}</h2>
                  <p className="mt-0.5 text-xs text-[var(--ms-text-muted)] leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs text-[var(--ms-text-muted)]">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>
              Autenticación y datos con Supabase · Perfiles controlados · Cumplimiento RGPD
            </span>
          </div>
        </section>

        {/* Right elevated spotlight auth card */}
        <section className="lg:col-span-6">
          <div className="ms-spotlight-glass rounded-[var(--ms-radius-card)] p-6 sm:p-8 space-y-5">
            {hasPendingFamilyInvite && (
              <div className="rounded-2xl border border-[rgba(var(--ms-accent-rgb),0.28)] bg-[rgba(var(--ms-accent-rgb),0.09)] px-4 py-3 text-xs text-[var(--ms-text)]">
                <p className="font-semibold text-[var(--ms-electric)]">
                  Invitación familiar detectada · MyStudent Family
                </p>
                <p className="mt-0.5 text-[var(--ms-text-muted)]">
                  Inicia sesión o crea una cuenta familiar para vincularte al estudiante de forma segura y en modo solo lectura.
                </p>
              </div>
            )}

            {invitePreview && invitePreview.valid && (
              <div className="rounded-2xl border border-[rgba(var(--ms-accent-rgb),0.28)] bg-[rgba(var(--ms-accent-rgb),0.09)] px-4 py-3 text-xs text-[var(--ms-text)]">
                <p className="font-semibold text-[var(--ms-electric)]">Invitación lista para aceptar</p>
                <p className="mt-0.5 text-[var(--ms-text-muted)]">
                  {invitePreview.targetName
                    ? `Al entrar te unirás a "${invitePreview.targetName}".`
                    : `${invitePreview.inviterFirstName || 'Un compañero'} te invitó a MyStudent.`}
                </p>
              </div>
            )}

            {!supabaseConfigured && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-700 dark:text-amber-300 space-y-1">
                <p className="font-semibold">Falta conectar tu proyecto de Supabase</p>
                <p>
                  Añade <code className="font-mono">SUPABASE_URL</code>,{' '}
                  <code className="font-mono">SUPABASE_ANON_KEY</code> y{' '}
                  <code className="font-mono">SUPABASE_DB_URL</code> en los <strong>Secrets</strong> y reinicia el servidor.
                </p>
              </div>
            )}

            {forceRecoveryMode ? (
              <form onSubmit={handlePasswordRecoveryUpdate} className="space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--ms-text)]">
                    Nueva contraseña
                  </h2>
                  <p className="mt-1 text-xs text-[var(--ms-text-muted)]">
                    Introduce una nueva contraseña para completar la recuperación de tu cuenta.
                  </p>
                </div>
                {errorMsg && (
                  <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
                    {errorMsg}
                  </div>
                )}
                <PasswordInput
                  label="Nueva contraseña"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                />
                <Button type="submit" loading={busy} className="w-full" size="lg">
                  {busy ? 'Guardando...' : 'Actualizar contraseña'}
                </Button>
              </form>
            ) : (
              <>
                <SegmentedControl<AuthMode>
                  value={mode}
                  className="w-full"
                  onChange={(next) => {
                    if (next === 'register' && !registrationOpen) return;
                    setMode(next);
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  options={[
                    { value: 'login', label: 'Iniciar sesión' },
                    {
                      value: 'register',
                      label: registrationOpen ? 'Crear cuenta' : 'Registro cerrado',
                    },
                    { value: 'reset', label: 'Recuperar' },
                  ]}
                />

                {mode !== 'reset' && (
                  <>
                    <Button
                      variant="secondary"
                      size="lg"
                      disabled={busy || !supabaseConfigured}
                      onClick={handleGoogleSignIn}
                      leftIcon={<GraduationCap className="w-4 h-4 text-[var(--ms-electric)]" />}
                      className="w-full"
                    >
                      Continuar con Google
                    </Button>

                    <div className="flex items-center gap-3 text-xs text-[var(--ms-text-muted)]">
                      <div className="h-px flex-1 bg-[var(--ms-border-hairline)]" />
                      <span>o con tu correo</span>
                      <div className="h-px flex-1 bg-[var(--ms-border-hairline)]" />
                    </div>
                  </>
                )}

                {errorMsg && (
                  <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
                    {errorMsg}
                  </div>
                )}

                {infoMsg && (
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
                    {infoMsg}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-3.5">
                  {mode === 'register' && (
                    <>
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-[var(--ms-text)]">
                          Tipo de cuenta
                        </label>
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
                              className={`rounded-xl px-2.5 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                                accountType === opt.id
                                  ? 'liquid-btn-primary text-white'
                                  : 'ms-surface-inset text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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

                      <div className={`grid grid-cols-1 ${accountType === 'STUDENT' ? 'sm:grid-cols-3' : ''} gap-3`}>
                        <Input
                          label="Usuario único"
                          type="text"
                          required
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="luciagarcia"
                        />
                        {accountType === 'STUDENT' && (
                          <>
                            <Select
                              label="Nivel educativo"
                              value={educationLevel}
                              onChange={setEducationLevel}
                              options={EDUCATION_LEVELS.map((lvl) => ({ value: lvl, label: lvl }))}
                            />
                            <Input
                              label="Curso"
                              type="text"
                              required
                              value={course}
                              onChange={(e) => setCourse(e.target.value)}
                              placeholder="4º ESO"
                            />
                          </>
                        )}
                      </div>
                    </>
                  )}

                  <Input
                    label="Correo electrónico"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="estudiante@centro.es"
                  />

                  {mode !== 'reset' && (
                    <PasswordInput
                      label="Contraseña"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                  )}

                  {mode === 'register' && (
                    <div className="space-y-2.5 pt-1 text-xs text-[var(--ms-text-muted)]">
                      <Checkbox
                        checked={acceptTerms}
                        onChange={setAcceptTerms}
                        label={
                          <span>
                            Acepto los{' '}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveLegalSlug('terminos-de-servicio');
                              }}
                              className="font-semibold text-[var(--ms-electric)] underline"
                            >
                              Términos de Servicio
                            </button>{' '}
                            y la{' '}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveLegalSlug('politica-de-privacidad');
                              }}
                              className="font-semibold text-[var(--ms-electric)] underline"
                            >
                              Política de Privacidad
                            </button>
                            .
                          </span>
                        }
                      />

                      <Checkbox
                        checked={confirmAge}
                        onChange={setConfirmAge}
                        label="Declaro tener 14 años o más (conforme a la LOPDGDD art. 7) o contar con autorización parental."
                      />
                    </div>
                  )}

                  <Button
                    type="submit"
                    loading={busy}
                    disabled={!supabaseConfigured}
                    size="lg"
                    className="w-full"
                  >
                    {busy
                      ? 'Procesando...'
                      : mode === 'login'
                      ? 'Entrar a MyStudent'
                      : mode === 'register'
                      ? accountType === 'STUDENT'
                        ? 'Crear cuenta de estudiante'
                        : 'Crear cuenta familiar'
                      : 'Enviar enlace de recuperación'}
                  </Button>
                </form>
              </>
            )}
          </div>
        </section>
      </main>

      {activeLegalSlug && (
        <LegalDocModal
          slug={activeLegalSlug}
          onClose={() => setActiveLegalSlug(null)}
        />
      )}
    </div>
  );
}
