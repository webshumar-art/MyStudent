import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  GraduationCap,
  MessageSquare,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { getSupabaseBrowserClient } from '../../lib/supabase.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { LegalDocModal } from '../legal/LegalDocModal.tsx';
import type { PublicInvitePreview } from '../../types/mystudent.ts';

type AuthMode = 'login' | 'register' | 'reset';

const EDUCATION_LEVELS = ['ESO', 'Bachillerato', 'Formación Profesional', 'Universidad', 'Otro'];

interface AuthViewProps {
  forceRecoveryMode?: boolean;
  initialMode?: 'login' | 'register';
  onBackToLanding?: () => void;
  pendingInviteCode?: string | null;
}

export function AuthView({
  forceRecoveryMode = false,
  initialMode = 'login',
  onBackToLanding,
  pendingInviteCode,
}: AuthViewProps) {
  const { supabaseConfigured, refreshProfile, clearPasswordRecovery, darkMode, toggleDarkMode } =
    useAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [invitePreview, setInvitePreview] = useState<PublicInvitePreview | null>(null);

  // Legal and age consent checkboxes
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [confirmAge, setConfirmAge] = useState(false);
  const [activeLegalSlug, setActiveLegalSlug] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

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

  // Form fields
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

      // Register mode
      if (!acceptTerms || !confirmAge) {
        setErrorMsg('Debes aceptar los Términos de Servicio, la Política de Privacidad y confirmar que tienes 14 años o más.');
        setBusy(false);
        return;
      }

      if (!firstName.trim() || !lastName.trim() || !username.trim() || !course.trim()) {
        setErrorMsg('Completa todos los campos de tu perfil académico.');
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
            education_level: educationLevel,
            course: course.trim(),
          },
        },
      });

      if (error) {
        setErrorMsg(mapSupabaseError(error.message));
        return;
      }

      if (data.session) {
        // Sync profile and let the 6-step OnboardingView guide the student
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
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto max-w-6xl px-6 py-4 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3">
            {onBackToLanding && (
              <button
                type="button"
                onClick={onBackToLanding}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Portada</span>
              </button>
            )}
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
              MyStudent
            </span>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={toggleDarkMode}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {darkMode ? 'Modo claro' : 'Modo oscuro'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-6 py-10 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        {/* Left editorial overview */}
        <section className="lg:col-span-6 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Plataforma educativa y social para ESO, Bachillerato y Universidad
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              Organiza tus estudios, colabora con tu clase y mide tu progreso real.
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
              MyStudent reúne asignaturas, deberes, exámenes, apuntes, calendario, calificaciones y comunidad estudiantil en un espacio limpio, rápido y sin distracciones.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            {[
              {
                icon: <Calendar className="w-4 h-4 text-blue-600" />,
                title: 'Planificación académica',
                desc: 'Deberes, exámenes y calendario unificado por asignaturas.',
              },
              {
                icon: <BookOpen className="w-4 h-4 text-blue-600" />,
                title: 'Apuntes y notas',
                desc: 'Guarda tus resúmenes y calcula tus medias reales automáticamente.',
              },
              {
                icon: <Users className="w-4 h-4 text-blue-600" />,
                title: 'Clases y grupos',
                desc: 'Únete mediante código de invitación o crea grupos de estudio.',
              },
              {
                icon: <MessageSquare className="w-4 h-4 text-blue-600" />,
                title: 'Mensajería en tiempo real',
                desc: 'Conversaciones privadas y chat de grupo con Supabase Realtime.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {item.icon}
                  <span>{item.title}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Autenticación y datos con Supabase · Perfiles controlados · Sin datos ficticios
            </span>
          </div>
        </section>

        {/* Right auth card */}
        <section className="lg:col-span-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
            {invitePreview && invitePreview.valid && (
              <div className="mb-5 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-3 text-xs text-blue-800 dark:text-blue-200">
                <p className="font-semibold">Invitación lista para aceptar</p>
                <p className="mt-0.5">
                  {invitePreview.targetName
                    ? `Al entrar te unirás a "${invitePreview.targetName}".`
                    : `${invitePreview.inviterFirstName || 'Un compañero'} te invitó a MyStudent.`}
                </p>
              </div>
            )}

            {!supabaseConfigured && (
              <div className="mb-5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                <p className="font-semibold">Falta conectar tu proyecto de Supabase</p>
                <p>
                  Añade <code className="font-mono">SUPABASE_URL</code>,{' '}
                  <code className="font-mono">SUPABASE_ANON_KEY</code> y{' '}
                  <code className="font-mono">SUPABASE_DB_URL</code> en los <strong>Secrets</strong> de AI Studio y reinicia el servidor.
                </p>
              </div>
            )}

            {forceRecoveryMode ? (
              <form onSubmit={handlePasswordRecoveryUpdate} className="space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Nueva contraseña
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Introduce una nueva contraseña para completar la recuperación de tu cuenta.
                  </p>
                </div>
                {errorMsg && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                    {errorMsg}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nueva contraseña
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {busy ? 'Guardando...' : 'Actualizar contraseña'}
                </button>
              </form>
            ) : (
              <>
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg mb-6">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'login'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Iniciar sesión
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'register'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Crear cuenta
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'reset'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Recuperar
                  </button>
                </div>

                {mode !== 'reset' && (
                  <>
                    <button
                      type="button"
                      disabled={busy || !supabaseConfigured}
                      onClick={handleGoogleSignIn}
                      className="w-full flex items-center justify-center gap-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700/70 transition-colors disabled:opacity-60"
                    >
                      <GraduationCap className="w-4 h-4 text-blue-600" />
                      <span>Continuar con Google</span>
                    </button>

                    <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                      <span>o con tu correo</span>
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                    </div>
                  </>
                )}

                {errorMsg && (
                  <div className="mb-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-700 dark:text-red-300">
                    {errorMsg}
                  </div>
                )}

                {infoMsg && (
                  <div className="mb-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300">
                    {infoMsg}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-3.5">
                  {mode === 'register' && (
                    <>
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
                            placeholder="Lucía"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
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
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Usuario único
                          </label>
                          <input
                            type="text"
                            required
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            placeholder="luciagarcia"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Nivel educativo
                          </label>
                          <select
                            value={educationLevel}
                            onChange={(e) => setEducationLevel(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                          >
                            {EDUCATION_LEVELS.map((lvl) => (
                              <option key={lvl} value={lvl}>
                                {lvl}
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
                            placeholder="4º ESO"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Correo electrónico
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="estudiante@centro.es"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  {mode !== 'reset' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Contraseña
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>
                  )}

                  {mode === 'register' && (
                    <div className="space-y-2 pt-1 text-xs text-slate-600 dark:text-slate-300">
                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          required
                          checked={acceptTerms}
                          onChange={(e) => setAcceptTerms(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span>
                          Acepto los{' '}
                          <button
                            type="button"
                            onClick={() => setActiveLegalSlug('terminos-de-servicio')}
                            className="font-semibold text-blue-600 dark:text-blue-400 underline"
                          >
                            Términos de Servicio
                          </button>{' '}
                          y la{' '}
                          <button
                            type="button"
                            onClick={() => setActiveLegalSlug('politica-de-privacidad')}
                            className="font-semibold text-blue-600 dark:text-blue-400 underline"
                          >
                            Política de Privacidad
                          </button>
                          .
                        </span>
                      </label>

                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          required
                          checked={confirmAge}
                          onChange={(e) => setConfirmAge(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span>
                          Declaro tener 14 años o más (conforme a la LOPDGDD art. 7) o contar con autorización parental.
                        </span>
                      </label>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy || !supabaseConfigured}
                    className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors disabled:opacity-60"
                  >
                    {busy
                      ? 'Procesando...'
                      : mode === 'login'
                      ? 'Entrar a MyStudent'
                      : mode === 'register'
                      ? 'Crear cuenta de estudiante'
                      : 'Enviar enlace de recuperación'}
                  </button>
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
