import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Gamepad2,
  GraduationCap,
  Headphones,
  Lock,
  Mail,
  Menu,
  Moon,
  Pause,
  Play,
  RotateCw,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Timer,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { PublicRuntimeConfig } from '../../lib/supabase.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useI18n } from '../../contexts/I18nContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import type { PublicInvitePreview } from '../../types/mystudent.ts';
import heroWorkspaceImg from '../../assets/images/hero_mystudent_workspace_1794903968299.jpg';
import studyRoomsImg from '../../assets/images/landing_study_rooms_1796685160904.jpg';
import aiLearningImg from '../../assets/images/landing_ai_learning_1796685161258.jpg';
import { LegalDocModal } from '../legal/LegalDocModal.tsx';
import { PWAInstallGuide } from '../../components/pwa/PWAInstallGuide.tsx';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher.tsx';
import {
  Button,
  Input,
  SegmentedControl,
  Select,
  Textarea,
} from '../../components/ui/FormControls.tsx';

interface LandingViewProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
  pendingInviteCode?: string | null;
  runtimeConfig?: PublicRuntimeConfig | null;
}

const SCHEDULE_BY_DAY: Record<
  string,
  Array<{ time: string; subject: string; room: string; teacher: string }>
> = {
  Lunes: [
    { time: '08:30 – 09:25', subject: 'Matemáticas Avanzadas', room: 'Aula 204', teacher: 'Prof. Herrera' },
    { time: '09:25 – 10:20', subject: 'Física y Química', room: 'Lab 1', teacher: 'Prof. Molina' },
    { time: '10:45 – 11:40', subject: 'Lengua y Literatura', room: 'Aula 204', teacher: 'Prof. Santos' },
    { time: '11:40 – 12:35', subject: 'Historia Contemporánea', room: 'Aula 108', teacher: 'Prof. Vega' },
  ],
  Martes: [
    { time: '08:30 – 09:25', subject: 'Inglés C1 / B2', room: 'Aula 302', teacher: 'Prof. Miller' },
    { time: '09:25 – 10:20', subject: 'Matemáticas Avanzadas', room: 'Aula 204', teacher: 'Prof. Herrera' },
    { time: '10:45 – 11:40', subject: 'Biología y Geología', room: 'Lab 2', teacher: 'Prof. Navarro' },
    { time: '11:40 – 12:35', subject: 'Tecnología y Código', room: 'Aula Informática', teacher: 'Prof. Díaz' },
  ],
  Miércoles: [
    { time: '08:30 – 09:25', subject: 'Filosofía y Debate', room: 'Aula 204', teacher: 'Prof. Castro' },
    { time: '09:25 – 10:20', subject: 'Física y Química', room: 'Lab 1', teacher: 'Prof. Molina' },
    { time: '10:45 – 11:40', subject: 'Historia Contemporánea', room: 'Aula 108', teacher: 'Prof. Vega' },
    { time: '11:40 – 12:35', subject: 'Tutoría Académica', room: 'Aula 204', teacher: 'Prof. Herrera' },
  ],
  Jueves: [
    { time: '08:30 – 09:25', subject: 'Matemáticas Avanzadas', room: 'Aula 204', teacher: 'Prof. Herrera' },
    { time: '09:25 – 10:20', subject: 'Lengua y Literatura', room: 'Aula 204', teacher: 'Prof. Santos' },
    { time: '10:45 – 11:40', subject: 'Inglés C1 / B2', room: 'Aula 302', teacher: 'Prof. Miller' },
    { time: '11:40 – 12:35', subject: 'Educación Física', room: 'Gimnasio', teacher: 'Prof. Ramos' },
  ],
  Viernes: [
    { time: '08:30 – 09:25', subject: 'Tecnología y Código', room: 'Aula Informática', teacher: 'Prof. Díaz' },
    { time: '09:25 – 10:20', subject: 'Biología y Geología', room: 'Lab 2', teacher: 'Prof. Navarro' },
    { time: '10:45 – 11:40', subject: 'Filosofía y Debate', room: 'Aula 204', teacher: 'Prof. Castro' },
    { time: '11:40 – 12:35', subject: 'Sesión de Estudio Guiado', room: 'Biblioteca', teacher: 'Equipo MyStudent' },
  ],
};

const FLASHCARDS = [
  {
    topic: 'Matemáticas',
    question: '¿Cuál es la fórmula del Teorema de Pitágoras?',
    answer: 'a² + b² = c²',
    explanation: 'En todo triángulo rectángulo, el cuadrado de la hipotenusa (c) es igual a la suma de los cuadrados de los catetos (a y b).',
  },
  {
    topic: 'Química',
    question: '¿Qué define a un enlace covalente polar?',
    answer: 'Compartición desigual de electrones entre átomos con diferente electronegatividad.',
    explanation: 'Se genera un dipolo eléctrico permanente debido a la asimetría de carga (ej. molécula de agua H₂O).',
  },
  {
    topic: 'Historia',
    question: '¿Qué acontecimiento marcó el inicio de la Revolución Industrial?',
    answer: 'La máquina de vapor perfeccionada por James Watt (1769) y la mecanización textil en Gran Bretaña.',
    explanation: 'Transformó radicalmente la producción artesanal en manufactura a gran escala y aceleró la urbanización.',
  },
  {
    topic: 'Inglés',
    question: '¿Qué significa el phrasal verb "bring up"?',
    answer: '1. Mencionar un tema en conversación · 2. Criar o educar a un menor.',
    explanation: 'Ejemplo: "She brought up an interesting question during the physics class".',
  },
];

const AI_PRESET_PROMPTS = [
  {
    id: 'derivadas',
    title: 'Analogía visual de derivadas',
    query: 'Explícame qué es una derivada con un ejemplo del día a día.',
    response:
      'Imagina que vas en bicicleta y miras el velocímetro: la derivada es exactamente lo que marca la aguja en ese instante exacto.\n\n• Posición: Dónde estás en la calle.\n• Derivada (velocidad): Qué tan rápido cambia tu posición en este segundo.\n• Segunda derivada (aceleración): Si estás apretando el pedal o frenando.\n\nEn matemáticas: la derivada mide la tasa de cambio instantánea de una función.',
  },
  {
    id: 'historia',
    title: 'Causas de la 1.ª Guerra Mundial',
    query: 'Resume las 3 causas principales de la Primera Guerra Mundial.',
    response:
      '1. Sistema de alianzas secretas: Europa quedó dividida en dos bloques armados (Triple Entente vs. Triple Alianza).\n2. Rivalidad imperialista y nacionalismo: Tensión colonial y disputas territoriales en los Balcanes ("el polvorín europeo").\n3. Crisis de Sarajevo: El asesinato del archiduque Francisco Fernando en 1914 activó las declaraciones de guerra en cadena.',
  },
  {
    id: 'flashcards',
    title: 'Generar flashcards de Biología',
    query: 'Créame 3 tarjetas de repaso sobre la célula.',
    response:
      '✓ Tarjeta 1: Mitocondria → Central energética celular donde se sintetiza ATP mediante respiración celular.\n✓ Tarjeta 2: Ribosomas → Complejos ribonucleoproteicos responsables de la síntesis de proteínas.\n✓ Tarjeta 3: Membrana plasmática → Bicapa lipídica semipermeable que regula la entrada y salida de sustancias.',
  },
];

const FAQ_ITEMS = [
  {
    q: '¿MyStudent es completamente gratis?',
    a: 'Sí. Organización académica, horario semanal, calendario, notas, diario de estudio, MyStudent Academy, salas de estudio con pizarra y voz, clases, grupos de trabajo, mensajería y acceso mensual a MyStudent AI no tienen ningún coste, ni suscripciones ocultas ni publicidad invasiva.',
  },
  {
    q: '¿Qué incluye MyStudent Academy para los alumnos?',
    a: 'Es nuestro centro de estudio activo dividido por asignaturas y niveles. Incluye lecciones explicadas paso a paso, diagramas y simuladores interactivos (ecuaciones, Pitágoras, tabla periódica, cronologías), tarjetas de memorización (flashcards), modo práctica guiada, tests rápidos y una cola automática de repaso de errores para fijar conocimientos antes de los exámenes.',
  },
  {
    q: '¿Cómo funcionan las Salas de Estudio (Study Rooms)?',
    a: 'Son espacios virtuales colaborativos donde puedes estudiar con tus compañeros de clase. Disponen de temporizador Pomodoro sincronizado para todos los asistentes, pizarra compartida interactiva en tiempo real, chat de grupo, compartición de materiales y llamada de voz WebRTC de baja latencia.',
  },
  {
    q: '¿Cómo ayuda MyStudent AI sin reemplazar mi esfuerzo?',
    a: 'MyStudent AI actúa como un tutor socrático: no hace los exámenes por ti, sino que te explica conceptos difíciles, te guía con preguntas orientativas en modo Deberes, resume tus archivos PDF y apuntes propios y genera tests de diagnóstico para que detectes qué temas necesitas reforzar.',
  },
  {
    q: '¿Cómo protege MyStudent la privacidad de los menores de 14 años?',
    a: 'Tu correo nunca se comparte públicamente. Las tareas, calificaciones y notas privadas están aisladas estrictamente mediante políticas de servidor (RLS). Para menores de 14 años existe un protocolo de verificación parental conforme al RGPD y LOPDGDD con pleno ejercicio de derechos ARCO+.',
  },
  {
    q: '¿Puedo usar MyStudent en el móvil, tableta y ordenador?',
    a: 'Sí. MyStudent es una aplicación web progresiva (PWA) adaptable y optimizada. Puedes instalarla directamente en la pantalla de inicio de tu teléfono o tableta con acceso instantáneo y soporte offline básico para tu horario y tareas.',
  },
];

export function LandingView({ onOpenAuth, pendingInviteCode, runtimeConfig }: LandingViewProps) {
  const { darkMode, toggleDarkMode } = useAuth();
  const { t } = useI18n();
  const { showToast } = useToast();

  const brandName = (runtimeConfig?.platformName || 'MyStudent').trim() || 'MyStudent';
  const brandInitial = brandName.charAt(0).toUpperCase() || 'M';
  const site = runtimeConfig?.siteConfig;
  const banner = runtimeConfig?.globalBanner;
  const allowRegistration = runtimeConfig?.allowRegistration !== false;

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [invitePreview, setInvitePreview] = useState<PublicInvitePreview | null>(null);

  const [activeScheduleDay, setActiveScheduleDay] = useState<string>('Lunes');
  const [sampleTasks, setSampleTasks] = useState([
    { id: 1, text: 'Problemas de cinemática (Física)', done: true, subject: 'Física', weight: '20%' },
    { id: 2, text: 'Ensayo sobre el Siglo de Oro', done: false, subject: 'Literatura', weight: '15%' },
    { id: 3, text: 'Ejercicios de matrices y determinantes', done: false, subject: 'Matemáticas', weight: '30%' },
  ]);

  const [currentFlashcardIdx, setCurrentFlashcardIdx] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [masteredCount, setMasteredCount] = useState(14);
  const [learningCount, setLearningCount] = useState(6);

  const [selectedAiPrompt, setSelectedAiPrompt] = useState(AI_PRESET_PROMPTS[0]);

  const [timerSeconds, setTimerSeconds] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerPhase, setTimerPhase] = useState<'FOCUS' | 'BREAK'>('FOCUS');

  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const [heroImgOk, setHeroImgOk] = useState(true);
  const [studyRoomsImgOk, setStudyRoomsImgOk] = useState(true);
  const [aiLearningImgOk, setAiLearningImgOk] = useState(true);

  const [activeLegalSlug, setActiveLegalSlug] = useState<string | null>(null);

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactTopic, setContactTopic] = useState('SOPORTE');
  const [contactMessage, setContactMessage] = useState('');
  const [sendingContact, setSendingContact] = useState(false);
  const [contactSent, setContactSent] = useState(false);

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

  useEffect(() => {
    if (!timerRunning) return;
    const interval = setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          const nextPhase = timerPhase === 'FOCUS' ? 'BREAK' : 'FOCUS';
          setTimerPhase(nextPhase);
          return nextPhase === 'FOCUS' ? 25 * 60 : 5 * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [timerRunning, timerPhase]);

  const toggleTask = (id: number) => {
    setSampleTasks((prev) => prev.map((tk) => (tk.id === id ? { ...tk, done: !tk.done } : tk)));
  };

  const handleNextCard = () => {
    setIsFlipped(false);
    setCurrentFlashcardIdx((prev) => (prev + 1) % FLASHCARDS.length);
  };

  const handleMasterCard = (mastered: boolean) => {
    if (mastered) setMasteredCount((c) => c + 1);
    else setLearningCount((c) => c + 1);
    handleNextCard();
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingContact(true);
    try {
      await apiFetch('/api/growth/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: contactName.trim(),
          email: contactEmail.trim(),
          topic: contactTopic,
          message: contactMessage.trim(),
        }),
      });
      setContactSent(true);
      setContactName('');
      setContactEmail('');
      setContactMessage('');
      showToast('Mensaje enviado al equipo de MyStudent.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo enviar tu mensaje.', 'error');
    } finally {
      setSendingContact(false);
    }
  };

  return (
    <div className="min-h-screen text-[var(--ms-text)] flex flex-col relative selection:bg-[var(--ms-electric)] selection:text-white">
      {/* Top Floating Spatial Strip */}
      <header className="fixed top-0 inset-x-0 z-50 h-16 glass-nav border-b ms-hairline select-none transform-gpu">
        <div className="mx-auto max-w-6xl h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <a
            href="#top"
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[var(--ms-text)] whitespace-nowrap shrink-0"
          >
            <span className="liquid-btn-primary w-8 h-8 rounded-xl text-white flex items-center justify-center text-sm font-bold shadow-xs">
              {brandInitial}
            </span>
            <span>{brandName}</span>
          </a>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[var(--ms-text-muted)]">
            <a href="#horario-agenda" className="hover:text-[var(--ms-text)] transition-colors whitespace-nowrap">
              {t.landing.scheduleAndPlanner}
            </a>
            <a href="#academy" className="hover:text-[var(--ms-text)] transition-colors whitespace-nowrap">
              {t.landing.academy}
            </a>
            <a href="#ai-tutor" className="hover:text-[var(--ms-text)] transition-colors whitespace-nowrap">
              {t.landing.aiTutor}
            </a>
            <a href="#study-rooms" className="hover:text-[var(--ms-text)] transition-colors whitespace-nowrap">
              {t.landing.studyRooms}
            </a>
            <a href="#comunidad" className="hover:text-[var(--ms-text)] transition-colors whitespace-nowrap">
              {t.landing.community}
            </a>
            <a href="#instalar-app" className="hover:text-[var(--ms-text)] transition-colors whitespace-nowrap">
              {t.landing.installApp}
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <LanguageSwitcher variant="compact" className="hidden sm:inline-flex" />

            <button
              type="button"
              onClick={toggleDarkMode}
              className="ms-surface-inset rounded-xl p-2 min-h-[40px] min-w-[40px] flex items-center justify-center text-[var(--ms-text-muted)] hover:text-[var(--ms-electric)] transition-colors shrink-0"
              aria-label={darkMode ? t.common.lightMode : t.common.darkMode}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="ms-surface-inset rounded-xl px-3 sm:px-4 py-2 min-h-[40px] text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.45)] whitespace-nowrap shrink-0 transition-colors"
            >
              {t.landing.signIn}
            </button>

            {allowRegistration && (
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="hidden sm:inline-flex liquid-btn-primary rounded-xl px-4 py-2 min-h-[40px] items-center text-xs font-semibold text-white whitespace-nowrap shrink-0"
              >
                {t.landing.createFreeAccount}
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? t.common.close : t.common.more}
              className="lg:hidden ms-surface-inset rounded-xl p-2 min-h-[40px] min-w-[40px] flex items-center justify-center text-[var(--ms-text)] shrink-0"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden ms-spotlight-glass border-b ms-hairline px-4 py-5 shadow-xl">
            <nav className="flex flex-col space-y-2 text-sm font-medium text-[var(--ms-text)]">
              <a href="#horario-agenda" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 rounded-xl hover:bg-[rgba(var(--ms-accent-rgb),0.08)]">
                Horario semanal y Agenda académica
              </a>
              <a href="#academy" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 rounded-xl hover:bg-[rgba(var(--ms-accent-rgb),0.08)]">
                MyStudent Academy (Flashcards y Tests)
              </a>
              <a href="#ai-tutor" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 rounded-xl hover:bg-[rgba(var(--ms-accent-rgb),0.08)]">
                MyStudent AI Tutor &amp; Resúmenes
              </a>
              <a href="#study-rooms" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 rounded-xl hover:bg-[rgba(var(--ms-accent-rgb),0.08)]">
                Study Rooms (Pizarra y Pomodoro en vivo)
              </a>
              <a href="#comunidad" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 rounded-xl hover:bg-[rgba(var(--ms-accent-rgb),0.08)]">
                Comunidad, Clases y Grupos
              </a>
              <a href="#instalar-app" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 rounded-xl hover:bg-[rgba(var(--ms-accent-rgb),0.08)]">
                Instalar en PC, Android e iOS
              </a>
              <a href="#privacidad" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 rounded-xl hover:bg-[rgba(var(--ms-accent-rgb),0.08)]">
                Seguridad, Privacidad y Menores
              </a>
              <a href="#faq" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 rounded-xl hover:bg-[rgba(var(--ms-accent-rgb),0.08)]">
                Preguntas frecuentes (FAQ)
              </a>
              <a href="#contacto" onClick={() => setMobileMenuOpen(false)} className="px-3 py-2 rounded-xl hover:bg-[rgba(var(--ms-accent-rgb),0.08)]">
                Contacto y Soporte
              </a>

              <div className="pt-2 pb-1 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ms-text-muted)]">
                  {t.common.language}
                </span>
                <LanguageSwitcher variant="segmented" />
              </div>

              <div className="pt-3 border-t ms-hairline flex flex-col gap-2">
                {allowRegistration && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenAuth('register');
                    }}
                    className="w-full text-center liquid-btn-primary rounded-xl px-4 py-2.5 text-xs font-semibold text-white"
                  >
                    Crear cuenta gratis ahora
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAuth('login');
                  }}
                  className="w-full text-center ms-surface-inset rounded-xl px-4 py-2.5 text-xs font-semibold text-[var(--ms-text)]"
                >
                  Ya tengo cuenta
                </button>
              </div>
            </nav>
          </div>
        )}
      </header>

      <main id="top" className="flex-1 pt-16">
        {banner?.enabled && (banner.title || banner.message) && (
          <section className="border-b ms-hairline bg-[rgba(var(--ms-accent-rgb),0.08)]">
            <div className="mx-auto max-w-6xl px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--ms-text)]">
              <div className="flex flex-wrap items-center gap-2">
                {banner.title && <span className="font-semibold text-[var(--ms-electric)]">{banner.title}:</span>}
                {banner.message && <span>{banner.message}</span>}
              </div>
              {banner.linkUrl && (
                <a href={banner.linkUrl} className="font-semibold text-[var(--ms-electric)] hover:underline">
                  {banner.linkLabel || 'Ver más'}
                </a>
              )}
            </div>
          </section>
        )}

        {invitePreview && (
          <section className="border-b ms-hairline bg-[rgba(var(--ms-accent-rgb),0.07)]">
            <div className="mx-auto max-w-6xl px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-[var(--ms-electric)]">
                  {invitePreview.valid ? 'Invitación verificada' : 'Invitación no disponible'}
                </p>
                <p className="text-sm text-[var(--ms-text)]">
                  {invitePreview.valid
                    ? invitePreview.inviteType === 'CLASS'
                      ? `Te han invitado a unirte a la clase "${invitePreview.targetName || 'Clase académica'}".`
                      : invitePreview.inviteType === 'GROUP'
                      ? `Te han invitado al grupo de estudio "${invitePreview.targetName || 'Grupo'}".`
                      : invitePreview.inviteType === 'FRIEND'
                      ? `${invitePreview.inviterFirstName || 'Un compañero'} quiere conectar contigo en MyStudent.`
                      : `${invitePreview.inviterFirstName || 'Un estudiante'} te ha invitado a probar MyStudent gratis.`
                    : invitePreview.reason || 'El enlace de invitación ya no está activo.'}
                </p>
              </div>
              {invitePreview.valid && (
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  <span>Aceptar y crear cuenta</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </section>
        )}

        {/* Asymmetric Editorial Hero */}
        <section className="border-b ms-hairline">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ms-electric)]">
                Plataforma 100% Gratuita · Sin anuncios · Primaria a Universidad
              </p>

              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[var(--ms-text)] leading-[1.06] [text-wrap:balance]">
                {site?.heroTitle ||
                  'Tu centro integral de estudio, agenda, salas colaborativas e IA educativa.'}
              </h1>

              <p className="text-base sm:text-lg text-[var(--ms-text-muted)] leading-relaxed max-w-xl">
                {site?.heroSubtitle ||
                  'Reúne tu horario semanal, deberes, exámenes y apuntes con MyStudent Academy, salas virtuales con pizarra y voz, y un tutor socrático personalizado sin suscripciones.'}
              </p>

              <div className="space-y-4 pt-1">
                <div className="flex flex-wrap items-center gap-3">
                  {allowRegistration ? (
                    <button
                      type="button"
                      onClick={() => onOpenAuth('register')}
                      className="liquid-btn-primary inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-semibold text-white shadow-sm"
                    >
                      <span>{site?.heroCtaLabel || 'Empezar gratis ahora'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <span className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                      Registros temporalmente cerrados
                    </span>
                  )}

                  <a
                    href="#horario-agenda"
                    className="ms-surface-inset inline-flex items-center gap-1.5 rounded-2xl px-5 py-3.5 text-sm font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.45)] transition-colors"
                  >
                    <span>Explorar herramientas</span>
                    <ChevronDown className="w-4 h-4 text-[var(--ms-text-muted)]" />
                  </a>
                </div>

                <div className="flex flex-wrap items-center gap-5 text-xs text-[var(--ms-text-muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span>Sin tarjeta bancaria</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span>Aislamiento seguro RGPD</span>
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="ms-surface relative min-h-[320px] sm:min-h-[400px] rounded-[var(--ms-radius-card)] overflow-hidden group">
                {heroImgOk ? (
                  <img
                    src={heroWorkspaceImg}
                    alt="Espacio de estudio MyStudent con portátil y materiales organizados"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgOk(false)}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="w-full h-full min-h-[320px] flex flex-col items-center justify-center p-8 text-center">
                    <GraduationCap className="w-12 h-12 text-[var(--ms-electric)] mb-3" />
                    <p className="font-display text-lg font-bold text-[var(--ms-text)]">
                      Espacio integral de estudio {brandName}
                    </p>
                  </div>
                )}

                <div className="absolute inset-x-3 bottom-3 ms-spotlight-glass rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ms-electric)]">
                      Espacio de trabajo sincronizado
                    </p>
                    <p className="font-display text-sm sm:text-base font-bold text-[var(--ms-text)] truncate">
                      Horario, apuntes, salas en vivo y tutoría en una sola pantalla.
                    </p>
                  </div>
                  <span className="font-mono text-xs font-bold text-[var(--ms-electric)] shrink-0 tabular-nums">
                    v3.0
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Playground 1: Schedule & Tasks */}
        <section id="horario-agenda" className="mx-auto max-w-6xl px-4 sm:px-6 py-16 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ms-electric)]">
              01 · Organización académica diaria
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ms-text)] [text-wrap:balance]">
              Tu horario semanal interactivo y control de entregas reales.
            </h2>
            <p className="text-sm text-[var(--ms-text-muted)] leading-relaxed">
              Configura tus franjas de clase, aulas y profesores. Gestiona deberes por asignatura y calcula automáticamente tu media ponderada antes de los exámenes.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 ms-surface rounded-[var(--ms-radius-card)] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b ms-hairline">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[var(--ms-electric)]" />
                  <span className="font-display text-sm font-bold text-[var(--ms-text)]">
                    Horario de clases en vivo
                  </span>
                </div>
                <SegmentedControl<string>
                  value={activeScheduleDay}
                  onChange={setActiveScheduleDay}
                  size="sm"
                  options={Object.keys(SCHEDULE_BY_DAY).map((day) => ({ value: day, label: day }))}
                />
              </div>

              <div className="divide-y divide-[var(--ms-border-hairline)]">
                {SCHEDULE_BY_DAY[activeScheduleDay].map((item, idx) => (
                  <div
                    key={idx}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <p className="font-display text-sm font-semibold text-[var(--ms-text)]">
                        {item.subject}
                      </p>
                      <p className="text-xs text-[var(--ms-text-muted)]">
                        {item.room} · {item.teacher}
                      </p>
                    </div>
                    <span className="ms-surface-inset font-mono text-xs text-[var(--ms-text)] tabular-nums font-medium px-2.5 py-1 rounded-lg shrink-0">
                      {item.time}
                    </span>
                  </div>
                ))}
              </div>

              <p className="text-xs text-[var(--ms-text-muted)]">
                Haz clic en los días para ver la rotación de asignaturas, aulas y docentes.
              </p>
            </div>

            <div className="lg:col-span-5 ms-surface rounded-[var(--ms-radius-card)] p-6 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b ms-hairline">
                <span className="font-display text-sm font-bold text-[var(--ms-text)]">
                  Entregas y Exámenes
                </span>
                <span className="text-xs font-mono text-[var(--ms-electric)] font-semibold tabular-nums">
                  Media actual: 8.7 / 10
                </span>
              </div>

              <div className="space-y-2.5">
                {sampleTasks.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => toggleTask(task.id)}
                    className="ms-surface-inset w-full rounded-2xl p-3.5 flex items-center justify-between gap-3 text-left hover:border-[rgba(var(--ms-accent-rgb),0.4)] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-5 h-5 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                          task.done
                            ? 'bg-[var(--ms-electric)] border-[var(--ms-electric)] text-white'
                            : 'border-[var(--ms-border)]'
                        }`}
                      >
                        {task.done && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </div>
                      <div className="min-w-0">
                        <p
                          className={`text-xs sm:text-sm font-medium truncate ${
                            task.done
                              ? 'line-through text-[var(--ms-text-muted)]'
                              : 'text-[var(--ms-text)]'
                          }`}
                        >
                          {task.text}
                        </p>
                        <span className="text-[11px] text-[var(--ms-text-muted)]">
                          {task.subject}
                        </span>
                      </div>
                    </div>
                    <span className="font-mono text-xs text-[var(--ms-text-muted)] tabular-nums shrink-0">
                      {task.weight}
                    </span>
                  </button>
                ))}
              </div>

              <div className="pt-2 border-t ms-hairline text-xs text-[var(--ms-text-muted)] flex items-center justify-between">
                <span>Pulsa cualquier tarea para probar</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {sampleTasks.filter((tk) => tk.done).length} de {sampleTasks.length} listas
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Playground 2: MyStudent Academy (Flashcards) */}
        <section id="academy" className="border-y ms-hairline py-16 bg-[rgba(var(--ms-accent-rgb),0.03)]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-12">
            <div className="max-w-2xl space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ms-electric)]">
                02 · MyStudent Academy
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ms-text)] [text-wrap:balance]">
                Aprende activamente: lecciones, flashcards 3D y simuladores.
              </h2>
              <p className="text-sm text-[var(--ms-text-muted)] leading-relaxed">
                Estructurado por asignaturas y niveles. Incluye esquemas, simuladores visuales (Pitágoras, tabla periódica, cronología), tarjetas de memoria interactivas y repaso automático de fallos.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 space-y-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--ms-text-muted)] uppercase tracking-wider">
                    Flashcard · {FLASHCARDS[currentFlashcardIdx].topic}
                  </span>
                  <span className="font-mono text-xs text-[var(--ms-electric)] font-semibold tabular-nums">
                    {currentFlashcardIdx + 1} / {FLASHCARDS.length}
                  </span>
                </div>

                <div
                  onClick={() => setIsFlipped((prev) => !prev)}
                  className="ms-spotlight-glass cursor-pointer min-h-[220px] sm:min-h-[240px] rounded-[var(--ms-radius-card)] p-6 flex flex-col justify-between hover:border-[rgba(var(--ms-accent-rgb),0.45)] transition-all select-none"
                >
                  {!isFlipped ? (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between text-xs text-[var(--ms-electric)] font-medium">
                        <span>Pregunta</span>
                        <span className="inline-flex items-center gap-1 text-[var(--ms-text-muted)]">
                          <RotateCw className="w-3.5 h-3.5" />
                          <span>Toca para girar</span>
                        </span>
                      </div>
                      <h3 className="font-display text-lg sm:text-xl font-bold text-[var(--ms-text)] pt-2">
                        {FLASHCARDS[currentFlashcardIdx].question}
                      </h3>
                      <p className="text-xs text-[var(--ms-text-muted)]">
                        Piensa la respuesta y gira para comprobar tu razonamiento.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                        <span>Respuesta verificada</span>
                        <span className="inline-flex items-center gap-1 text-[var(--ms-text-muted)]">
                          <RotateCw className="w-3.5 h-3.5" />
                          <span>Girar de nuevo</span>
                        </span>
                      </div>
                      <p className="font-display text-base sm:text-lg font-bold text-[var(--ms-text)]">
                        {FLASHCARDS[currentFlashcardIdx].answer}
                      </p>
                      <p className="ms-surface-inset text-xs text-[var(--ms-text-muted)] leading-relaxed p-3 rounded-xl">
                        {FLASHCARDS[currentFlashcardIdx].explanation}
                      </p>
                    </div>
                  )}

                  <div className="pt-4 border-t ms-hairline flex items-center justify-between text-xs">
                    <span className="text-[var(--ms-text-muted)]">Progreso privado</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsFlipped((prev) => !prev);
                      }}
                      className="font-semibold text-[var(--ms-electric)] hover:underline"
                    >
                      {isFlipped ? 'Volver a la pregunta' : 'Ver respuesta'}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleMasterCard(false)}
                    className="ms-surface-inset flex-1 rounded-xl py-2.5 text-xs font-semibold text-amber-600 dark:text-amber-300 hover:border-amber-500/40 transition-colors"
                  >
                    Necesito repasar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMasterCard(true)}
                    className="liquid-btn-primary flex-1 rounded-xl py-2.5 text-xs font-semibold text-white"
                  >
                    La sé (+15 XP)
                  </button>
                  <button
                    type="button"
                    onClick={handleNextCard}
                    className="ms-surface-inset rounded-xl px-4 py-2.5 text-xs font-semibold text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] transition-colors"
                  >
                    Siguiente
                  </button>
                </div>

                <div className="flex items-center justify-between text-xs text-[var(--ms-text-muted)] pt-1 tabular-nums">
                  <span>Dominadas: <strong className="text-emerald-600 dark:text-emerald-400">{masteredCount}</strong></span>
                  <span>En aprendizaje: <strong className="text-amber-600 dark:text-amber-400">{learningCount}</strong></span>
                  <span>Cola de errores: <strong className="text-[var(--ms-electric)]">Automatizada</strong></span>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="ms-surface rounded-[var(--ms-radius-card)] overflow-hidden aspect-[4/3]">
                  {aiLearningImgOk ? (
                    <img
                      src={aiLearningImg}
                      alt="Estudio interactivo en MyStudent Academy con flashcards y diagramas"
                      referrerPolicy="no-referrer"
                      onError={() => setAiLearningImgOk(false)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-6 text-[var(--ms-text-muted)]">
                      <BookOpen className="w-10 h-10" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Playground 3: MyStudent AI */}
        <section id="ai-tutor" className="mx-auto max-w-6xl px-4 sm:px-6 py-16 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ms-electric)]">
              03 · MyStudent AI integrada
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ms-text)] [text-wrap:balance]">
              Tutor pedagógico, pizarra interactiva y tests adaptativos.
            </h2>
            <p className="text-sm text-[var(--ms-text-muted)] leading-relaxed">
              Resuelve dudas con explicaciones guiadas, resume tus PDFs de clase sin compartir datos con terceros y genera tests de práctica con créditos mensuales gratuitos.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-3">
              <span className="text-xs font-semibold text-[var(--ms-text-muted)] uppercase tracking-wider">
                Elige una pregunta para probar el tutor:
              </span>
              <div className="space-y-2.5">
                {AI_PRESET_PROMPTS.map((prompt) => (
                  <button
                    key={prompt.id}
                    type="button"
                    onClick={() => setSelectedAiPrompt(prompt)}
                    className={`w-full rounded-2xl p-4 text-left transition-all ${
                      selectedAiPrompt.id === prompt.id
                        ? 'liquid-btn-primary text-white shadow-md'
                        : 'ms-surface-inset text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)]'
                    }`}
                  >
                    <p className="font-display text-sm font-bold truncate">{prompt.title}</p>
                    <p
                      className={`text-xs mt-1 truncate ${
                        selectedAiPrompt.id === prompt.id ? 'text-white/85' : 'text-[var(--ms-text-muted)]'
                      }`}
                    >
                      "{prompt.query}"
                    </p>
                  </button>
                ))}
              </div>

              <div className="ms-surface-inset rounded-2xl p-4 space-y-2 text-xs text-[var(--ms-text-muted)]">
                <div className="flex items-center gap-2 font-semibold text-[var(--ms-text)]">
                  <Bot className="w-4 h-4 text-[var(--ms-electric)]" />
                  <span>Modo Tutor vs. Modo Deberes</span>
                </div>
                <p>
                  El modo Tutor desglosa paso a paso el problema sin dar la respuesta directa para potenciar el razonamiento propio del alumno.
                </p>
              </div>
            </div>

            <div className="lg:col-span-7 ms-surface rounded-[var(--ms-radius-card)] p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b ms-hairline">
                <div className="flex items-center gap-2">
                  <div className="liquid-btn-primary w-7 h-7 rounded-xl text-white flex items-center justify-center font-bold text-xs">
                    IA
                  </div>
                  <span className="font-display text-sm font-bold text-[var(--ms-text)]">
                    Tutor MyStudent AI
                  </span>
                </div>
                <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                  Modo Tutor activo
                </span>
              </div>

              <div className="rounded-2xl border border-[rgba(var(--ms-accent-rgb),0.28)] bg-[rgba(var(--ms-accent-rgb),0.09)] p-3.5 text-xs sm:text-sm text-[var(--ms-text)]">
                <span className="font-semibold text-[var(--ms-electric)] block mb-1">Tú:</span>
                {selectedAiPrompt.query}
              </div>

              <div className="ms-surface-inset rounded-2xl p-4 text-xs sm:text-sm text-[var(--ms-text)] whitespace-pre-line leading-relaxed">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--ms-electric)] mb-2">
                  <Sparkles className="w-4 h-4" />
                  <span>Respuesta guiada del Tutor:</span>
                </div>
                {selectedAiPrompt.response}
              </div>

              <div className="pt-2 border-t ms-hairline flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--ms-text-muted)]">
                <span>Guardar directamente en tus Apuntes de la asignatura</span>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="font-semibold text-[var(--ms-electric)] hover:underline inline-flex items-center gap-1"
                >
                  <span>Probar con mis propios temas</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Playground 4: Study Rooms & Pomodoro */}
        <section id="study-rooms" className="border-y ms-hairline py-16 bg-[rgba(var(--ms-accent-rgb),0.03)]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-12">
            <div className="max-w-2xl space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ms-electric)]">
                04 · Study Rooms y Pomodoro sincronizado
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ms-text)] [text-wrap:balance]">
                Estudia en salas virtuales con pizarra compartida y voz en directo.
              </h2>
              <p className="text-sm text-[var(--ms-text-muted)] leading-relaxed">
                Únete a salas públicas o privadas con tus compañeros. Incluye temporizador Pomodoro compartido, pizarra infinita colaborativa, llamada de voz WebRTC de baja latencia y chat grupal.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6">
                <div className="ms-surface rounded-[var(--ms-radius-card)] overflow-hidden aspect-[16/10]">
                  {studyRoomsImgOk ? (
                    <img
                      src={studyRoomsImg}
                      alt="Salas de estudio colaborativas con pizarra compartida y portátiles"
                      referrerPolicy="no-referrer"
                      onError={() => setStudyRoomsImgOk(false)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-6 text-[var(--ms-text-muted)]">
                      <Users className="w-10 h-10" />
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-6 ms-spotlight-glass rounded-[var(--ms-radius-card)] p-6 sm:p-8 space-y-6">
                <div className="flex items-center justify-between pb-3 border-b ms-hairline">
                  <div className="flex items-center gap-2">
                    <Timer className="w-4 h-4 text-[var(--ms-electric)]" />
                    <span className="font-display text-sm font-bold text-[var(--ms-text)]">
                      Sala: "Repaso Selectividad · Química"
                    </span>
                  </div>
                  <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
                    4 estudiantes en vivo
                  </span>
                </div>

                <div className="text-center space-y-2 py-3">
                  <div className="inline-block px-3 py-1 rounded-lg text-[11px] font-semibold uppercase tracking-wider bg-[rgba(var(--ms-accent-rgb),0.12)] text-[var(--ms-electric)]">
                    {timerPhase === 'FOCUS' ? 'Fase de Concentración' : 'Fase de Descanso'}
                  </div>
                  <div className="font-mono text-5xl sm:text-6xl font-bold tracking-tight text-[var(--ms-text)] tabular-nums">
                    {formatTimer(timerSeconds)}
                  </div>
                  <p className="text-xs text-[var(--ms-text-muted)]">
                    Temporizador sincronizado en servidor para todos los miembros de la sala.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setTimerRunning((r) => !r)}
                    className="liquid-btn-primary inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs font-semibold text-white"
                  >
                    {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    <span>{timerRunning ? 'Pausar' : 'Iniciar sesión'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerSeconds(timerPhase === 'FOCUS' ? 25 * 60 : 5 * 60);
                    }}
                    className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.4)] transition-colors"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Reiniciar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = timerPhase === 'FOCUS' ? 'BREAK' : 'FOCUS';
                      setTimerPhase(next);
                      setTimerRunning(false);
                      setTimerSeconds(next === 'FOCUS' ? 25 * 60 : 5 * 60);
                    }}
                    className="ms-surface-inset rounded-xl px-3.5 py-2.5 text-xs font-medium text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] transition-colors"
                  >
                    Cambiar a {timerPhase === 'FOCUS' ? 'Descanso' : 'Estudio'}
                  </button>
                </div>

                <div className="pt-3 border-t ms-hairline flex items-center justify-center gap-4 text-xs text-[var(--ms-text-muted)]">
                  <span>Pizarra interactiva</span>
                  <span aria-hidden="true">·</span>
                  <span>Voz WebRTC</span>
                  <span aria-hidden="true">·</span>
                  <span>Chat y Archivos</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 5: Comunidad, Audio y Descanso */}
        <section id="comunidad" className="mx-auto max-w-6xl px-4 sm:px-6 py-16 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ms-electric)]">
              05 · Clases, comunidad y desconexión saludable
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ms-text)] [text-wrap:balance]">
              Comparte con tus compañeros, estudia en equipo y desconecta cuando lo necesites.
            </h2>
            <p className="text-sm text-[var(--ms-text-muted)] leading-relaxed">
              Crea o únete a clases con códigos de invitación, organiza grupos de estudio temáticos, comparte apuntes con permisos verificados y disfruta de música ambiental o descansos lúdicos.
            </p>
          </div>

          <div className="ms-surface rounded-[var(--ms-radius-card)] divide-y md:divide-y-0 md:divide-x divide-[var(--ms-border-hairline)] grid grid-cols-1 md:grid-cols-3 overflow-hidden">
            <div className="p-6 space-y-3">
              <div className="ms-surface-inset w-10 h-10 rounded-2xl text-[var(--ms-electric)] flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-[var(--ms-text)]">
                Clases y Grupos de trabajo
              </h3>
              <p className="text-xs sm:text-sm text-[var(--ms-text-muted)] leading-relaxed">
                Únete a tu clase mediante código seguro o enlace directo. Crea grupos independientes para trabajos en equipo con muro de avisos, chat y eventos compartidos.
              </p>
            </div>

            <div className="p-6 space-y-3">
              <div className="ms-surface-inset w-10 h-10 rounded-2xl text-emerald-500 flex items-center justify-center">
                <Headphones className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-[var(--ms-text)]">
                Música ambiental y Voz WebRTC
              </h3>
              <p className="text-xs sm:text-sm text-[var(--ms-text-muted)] leading-relaxed">
                Mezclador integrado con pistas lofi, lluvia suave y ruido blanco sin salir de la pestaña, además de canales de voz en vivo para resolver dudas en grupo.
              </p>
            </div>

            <div className="p-6 space-y-3">
              <div className="ms-surface-inset w-10 h-10 rounded-2xl text-amber-500 flex items-center justify-center">
                <Gamepad2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wide">
                  Descanso entre bloques
                </span>
                <h3 className="font-display text-lg font-bold text-[var(--ms-text)]">
                  Desconexión rápida con compañeros
                </h3>
              </div>
              <p className="text-xs sm:text-sm text-[var(--ms-text-muted)] leading-relaxed">
                Minijuegos sociales breves (MyStudent Party y Hide &amp; Seek 3D) para compartir 5 minutos de pausa con tu clase tras una sesión intensa de estudio.
              </p>
            </div>
          </div>
        </section>

        {/* Section 5B: PWA Install Guide */}
        <section id="instalar-app" className="border-t ms-hairline py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-8">
            <div className="max-w-2xl space-y-2.5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[var(--ms-electric)]">
                <Sparkles className="w-4 h-4" />
                <span>Instálala en tu pantalla de inicio en segundos</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ms-text)] [text-wrap:balance]">
                Úsala como una app nativa en PC, Android e iPhone
              </h2>
              <p className="text-sm text-[var(--ms-text-muted)] leading-relaxed">
                Sin pasar por tiendas de aplicaciones ni ocupar espacio. Elige tu dispositivo y sigue el ejemplo animado paso a paso.
              </p>
            </div>

            <div className="ms-surface rounded-[var(--ms-radius-card)] p-4 sm:p-8">
              <PWAInstallGuide />
            </div>
          </div>
        </section>

        {/* Section 6: Privacidad & RGPD */}
        <section id="privacidad" className="border-t ms-hairline py-16 bg-[rgba(var(--ms-accent-rgb),0.03)]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-5 space-y-3">
                <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Seguridad y Privacidad por diseño</span>
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ms-text)] [text-wrap:balance]">
                  Un entorno seguro para estudiantes, sin publicidad ni venta de datos.
                </h2>
                <p className="text-sm text-[var(--ms-text-muted)] leading-relaxed">
                  Diseñado respetando la normativa europea RGPD y española LOPDGDD. Protección especial para menores de 14 años con autorización parental verificada y aislamiento por usuario.
                </p>
              </div>

              <div className="lg:col-span-7 ms-surface rounded-[var(--ms-radius-card)] grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 divide-[var(--ms-border-hairline)] overflow-hidden">
                <div className="p-5 space-y-1.5 sm:border-b sm:border-r ms-hairline">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ms-text)]">
                    <Lock className="w-4 h-4 text-emerald-500" />
                    <span>Apuntes y tareas 100% privados</span>
                  </div>
                  <p className="text-xs text-[var(--ms-text-muted)] leading-relaxed">
                    Tus notas personales, calificaciones y tareas solo las ves tú. Los enlaces compartidos solo aplican a contenido explícitamente público.
                  </p>
                </div>

                <div className="p-5 space-y-1.5 sm:border-b ms-hairline">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ms-text)]">
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                    <span>Protección de menores (&lt;14 años)</span>
                  </div>
                  <p className="text-xs text-[var(--ms-text-muted)] leading-relaxed">
                    Flujo de consentimiento para tutores legales con panel transparente de autorizaciones y derechos ARCO+ disponibles desde ajustes.
                  </p>
                </div>

                <div className="p-5 space-y-1.5 sm:border-r ms-hairline">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ms-text)]">
                    <Sparkles className="w-4 h-4 text-emerald-500" />
                    <span>Sin publicidad ni venta de datos</span>
                  </div>
                  <p className="text-xs text-[var(--ms-text-muted)] leading-relaxed">
                    Cero publicidad de rastreo, cero monetización con tus datos y cookies analíticas desactivadas por defecto.
                  </p>
                </div>

                <div className="p-5 space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ms-text)]">
                    <Users className="w-4 h-4 text-emerald-500" />
                    <span>Moderación y convivencia</span>
                  </div>
                  <p className="text-xs text-[var(--ms-text-muted)] leading-relaxed">
                    Bloqueo inmediato de usuarios molestos, reporte confidencial de incidencias y equipo de moderación activo para un clima de respeto.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ Accordion */}
        <section id="faq" className="border-t ms-hairline py-16">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-8">
            <div className="space-y-2 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ms-electric)]">
                Preguntas frecuentes
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ms-text)]">
                Todo lo que necesitas saber antes de empezar
              </h2>
            </div>

            <div className="ms-surface divide-y divide-[var(--ms-border-hairline)] rounded-[var(--ms-radius-card)] overflow-hidden">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={item.q} className="px-6 py-4">
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="w-full flex items-center justify-between gap-4 text-left"
                    >
                      <span className="text-sm font-semibold text-[var(--ms-text)]">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[var(--ms-text-muted)] shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-3 text-xs sm:text-sm text-[var(--ms-text-muted)] leading-relaxed">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Contact & Support */}
        <section id="contacto" className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
          <div className="ms-spotlight-glass rounded-[var(--ms-radius-card)] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-5 space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[var(--ms-electric)]">
                <Mail className="w-4 h-4" />
                <span>Contacto y Soporte oficial</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-[var(--ms-text)]">
                ¿Tienes dudas o sugerencias para tu centro?
              </h2>
              <p className="text-sm text-[var(--ms-text-muted)] leading-relaxed">
                Escríbenos directamente y nuestro equipo responderá a tu correo. Atendemos a estudiantes, profesores, familias y delegados de clase.
              </p>
            </div>

            <div className="lg:col-span-7">
              {contactSent ? (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 space-y-3">
                  <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                    ¡Gracias por ponerte en contacto!
                  </p>
                  <p className="text-xs text-[var(--ms-text-muted)]">
                    Hemos recibido tu mensaje correctamente y nuestro equipo te responderá lo antes posible.
                  </p>
                  <button
                    type="button"
                    onClick={() => setContactSent(false)}
                    className="ms-surface-inset rounded-xl px-3.5 py-1.5 text-xs font-semibold text-[var(--ms-text)]"
                  >
                    Enviar otro mensaje
                  </button>
                </div>
              ) : (
                <form onSubmit={handleContactSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      label="Nombre"
                      type="text"
                      required
                      minLength={2}
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Tu nombre completo"
                    />
                    <Input
                      label="Correo de respuesta"
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="tu.correo@estudiante.es"
                    />
                  </div>

                  <Select
                    label="Motivo de la consulta"
                    value={contactTopic}
                    onChange={setContactTopic}
                    options={[
                      { value: 'SOPORTE', label: 'Soporte técnico o acceso a cuenta' },
                      { value: 'CENTROS', label: 'Uso en clase o centro educativo' },
                      { value: 'PRIVACIDAD', label: 'Privacidad, menores y RGPD' },
                      { value: 'SUGERENCIA', label: 'Sugerencia de nueva función' },
                    ]}
                  />

                  <Textarea
                    label="Mensaje"
                    rows={3}
                    required
                    minLength={8}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    placeholder="Cuéntanos con detalle en qué podemos ayudarte..."
                  />

                  <Button
                    type="submit"
                    loading={sendingContact}
                    leftIcon={<Send className="w-3.5 h-3.5" />}
                  >
                    {sendingContact ? 'Enviando...' : 'Enviar consulta'}
                  </Button>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t ms-hairline glass-nav">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-[var(--ms-text-muted)]">
          <p className="font-medium text-[var(--ms-text)] text-center md:text-left">
            {site?.footerText || `${brandName} — Plataforma educativa integral 100% gratuita`}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4">
            <button type="button" onClick={() => setActiveLegalSlug('terminos-de-servicio')} className="hover:text-[var(--ms-text)] transition-colors">
              Términos
            </button>
            <button type="button" onClick={() => setActiveLegalSlug('politica-de-privacidad')} className="hover:text-[var(--ms-text)] transition-colors">
              Privacidad
            </button>
            <button type="button" onClick={() => setActiveLegalSlug('proteccion-de-menores')} className="hover:text-[var(--ms-text)] transition-colors">
              Menores
            </button>
            <button type="button" onClick={() => setActiveLegalSlug('normas-de-convivencia')} className="hover:text-[var(--ms-text)] transition-colors">
              Convivencia
            </button>
            <button type="button" onClick={() => setActiveLegalSlug('politica-de-cookies')} className="hover:text-[var(--ms-text)] transition-colors">
              Cookies
            </button>
            <a href="#faq" className="hover:text-[var(--ms-text)] transition-colors">
              FAQ
            </a>
            <a href="#contacto" className="hover:text-[var(--ms-text)] transition-colors">
              Contacto
            </a>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="font-semibold text-[var(--ms-electric)] hover:underline"
            >
              Crear cuenta gratis
            </button>
          </div>
        </div>
      </footer>

      {activeLegalSlug && (
        <LegalDocModal slug={activeLegalSlug} onClose={() => setActiveLegalSlug(null)} />
      )}
    </div>
  );
}
