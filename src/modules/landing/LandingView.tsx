import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bot,
  Calendar,
  ChevronDown,
  Clock,
  GraduationCap,
  Layers,
  Lock,
  Mail,
  MessageSquare,
  Moon,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Trophy,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import type { PublicInvitePreview } from '../../types/mystudent.ts';
import heroWorkspaceImg from '../../assets/images/hero_mystudent_workspace_1794903968299.jpg';
import featurePlanningImg from '../../assets/images/feature_academic_planning_1794903967816.jpg';
import featureCommunityImg from '../../assets/images/feature_community_study_1794903969120.jpg';
import { LegalDocModal } from '../legal/LegalDocModal.tsx';

interface LandingViewProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
  pendingInviteCode?: string | null;
}

const FAQ_ITEMS = [
  {
    q: '¿MyStudent es completamente gratis?',
    a: 'Sí. Organización académica, horario semanal, temporizador de estudio, apuntes, MyStudent Academy, clases, grupos, mensajería y acceso mensual gratuito a MyStudent AI no tienen coste, suscripciones ni publicidad.',
  },
  {
    q: '¿Qué incluye MyStudent Academy para estudiantes?',
    a: 'Es nuestro centro de estudio organizado por asignaturas, categorías y temas. Incluye lecciones claras, esquemas y laboratorios interactivos (ecuaciones, Pitágoras, tabla periódica, historia, modelo de caja CSS), flashcards de memorización, modo práctica paso a paso, tests rápidos y repaso de errores.',
  },
  {
    q: '¿Cómo funciona MyStudent AI y qué pasa con mis apuntes?',
    a: 'MyStudent AI ofrece modo Tutor, ayuda guiada de deberes, resúmenes cortos o completos, creación de flashcards, tests de práctica y diagnósticos de conocimiento a partir de tus temas o archivos PDF/texto, usando créditos gratuitos mensuales. Tus documentos y conversaciones son estrictamente privados.',
  },
  {
    q: '¿Cómo protege MyStudent la privacidad y a los menores de edad?',
    a: 'Tu correo nunca es visible para otros usuarios. Tus tareas, notas, apuntes privados y progreso en Academy están protegidos por aislamiento por usuario en Supabase. Para menores de 14 años existe flujo específico de autorización parental y cumplimiento RGPD/LOPDGDD (incluyendo derechos ARCO+).',
  },
  {
    q: '¿Puede volverse público un apunte privado si alguien comparte un enlace?',
    a: 'No. Los apuntes privados bloquean la creación de enlaces compartidos. Solo puedes generar enlaces para contenido explícitamente marcado como compartido y con permisos de lectura o descarga verificados en el servidor tras iniciar sesión.',
  },
  {
    q: '¿Cómo me uno a la clase o grupo de estudio de mis compañeros?',
    a: 'Puedes unirte durante la bienvenida inicial o desde Clases y Comunidad introduciendo el código seguro de invitación o abriendo directamente el enlace que te envíen.',
  },
];

export function LandingView({ onOpenAuth, pendingInviteCode }: LandingViewProps) {
  const { darkMode, toggleDarkMode } = useAuth();
  const { showToast } = useToast();

  const [invitePreview, setInvitePreview] = useState<PublicInvitePreview | null>(null);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [heroImgOk, setHeroImgOk] = useState(true);
  const [planImgOk, setPlanImgOk] = useState(true);
  const [commImgOk, setCommImgOk] = useState(true);
  const [activeLegalSlug, setActiveLegalSlug] = useState<string | null>(null);

  // Contact form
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
    <div className="min-h-screen text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b glass-nav">
        <div className="mx-auto max-w-6xl px-6 py-3.5 flex items-center justify-between gap-6">
          <a
            href="#top"
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center text-xs font-bold shadow-sm">
              M
            </span>
            <span>MyStudent</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#funcionalidades"
              className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 transition-colors"
            >
              Funcionalidades
            </a>
            <a
              href="#academy-ai"
              className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 transition-colors"
            >
              Academy e IA
            </a>
            <a
              href="#para-quien"
              className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 transition-colors"
            >
              Etapas
            </a>
            <a
              href="#privacidad"
              className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 transition-colors"
            >
              Privacidad
            </a>
            <a
              href="#contacto"
              className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 transition-colors"
            >
              Contacto
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleDarkMode}
              className="rounded-xl glass-control p-2 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors shrink-0"
              aria-label={darkMode ? 'Activar modo claro' : 'Activar modo oscuro'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="rounded-xl glass-control px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors"
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0 transition-colors shadow-sm"
            >
              Crear cuenta gratis
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Pending Invitation Banner if arriving via ?invite= or ?ref= */}
        {invitePreview && (
          <section className="border-b border-blue-200/80 dark:border-blue-900/60 bg-blue-50/80 dark:bg-blue-950/30">
            <div className="mx-auto max-w-6xl px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                  {invitePreview.valid ? 'Invitación verificada' : 'Invitación no disponible'}
                </p>
                <p className="text-sm text-slate-800 dark:text-slate-100">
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
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
                >
                  <span>Aceptar y crear cuenta</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </section>
        )}

        {/* Hero Section */}
        <section className="border-b border-slate-200/70 dark:border-white/10">
          <div className="mx-auto max-w-6xl px-6 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <p className="text-xs font-semibold tracking-wide text-blue-600 dark:text-blue-400">
                  Plataforma educativa y social · 100% gratuita
                </p>
                <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-[1.08] [text-wrap:balance]">
                  Tu agenda académica, estudio guiado e IA educativa en un solo lugar.
                </h1>
                <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                  MyStudent reúne tu horario semanal, deberes, exámenes y apuntes junto a MyStudent Academy (lecciones interactivas, flashcards y tests), MyStudent AI y una comunidad segura para tu clase, sin anuncios ni suscripciones.
                </p>
              </div>

              <div className="space-y-4 pt-2">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenAuth('register')}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 transition-colors shadow-sm"
                  >
                    <span>Empezar gratis ahora</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="rounded-xl glass-control px-5 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors"
                  >
                    Ya tengo cuenta
                  </button>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Primaria, ESO, Bachillerato, FP y Universidad · Sin publicidad · Sin pagos
                </p>
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-col">
              <div className="relative flex-1 min-h-[280px] sm:min-h-[360px] rounded-3xl glass-panel overflow-hidden">
                {heroImgOk ? (
                  <img
                    src={heroWorkspaceImg}
                    alt="Espacio de estudio organizado con portátil y cuadernos"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgOk(false)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center">
                    <GraduationCap className="w-10 h-10 text-blue-600 dark:text-blue-400 mb-3" />
                    <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      Organización académica, estudio guiado y comunidad en un solo lugar
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Value & Problems Solved / Who it is for */}
        <section id="para-quien" className="mx-auto max-w-6xl px-6 py-16 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold tracking-wide text-blue-600 dark:text-blue-400">
              Para cada etapa educativa
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
              Menos apps dispersas, más claridad antes de cada examen.
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Adapta tus asignaturas, horario, metas de estudio y materiales de repaso a tu curso real sin cambiar de herramienta.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                stage: 'Primaria y ESO',
                title: 'Hábito y orden diario',
                desc: 'Controla tus deberes por asignatura, consulta tu horario cada mañana y repasa conceptos con flashcards y ejercicios visuales.',
              },
              {
                stage: 'Bachillerato',
                title: 'Preparación de exámenes',
                desc: 'Planifica el temario de cada prueba, mide tus horas de estudio reales, practica tests y repasa tus errores pendientes.',
              },
              {
                stage: 'Formación Profesional',
                title: 'Proyectos en equipo',
                desc: 'Coordina grupos de estudio independientes de tus clases con chat en tiempo real, encuestas y eventos compartidos.',
              },
              {
                stage: 'Universidad',
                title: 'Apuntes e IA sobre tus PDFs',
                desc: 'Genera resúmenes, cuestionarios y diagnósticos desde tus apuntes o documentos y compártelos con permisos controlados.',
              },
            ].map((card) => (
              <div key={card.stage} className="rounded-3xl glass-panel p-5 space-y-2">
                <p className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {card.stage}
                </p>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {card.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {card.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Core Capabilities & Real Module Previews */}
        <section
          id="funcionalidades"
          className="border-y border-slate-200/70 dark:border-white/10 py-16"
        >
          <div className="mx-auto max-w-6xl px-6 space-y-16">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold tracking-wide text-blue-600 dark:text-blue-400">
                Funcionalidades incluidas desde el primer día
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                Organización diaria, aprendizaje activo y colaboración segura.
              </h2>
            </div>

            {/* 01: Organización académica */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 space-y-6">
                <div className="space-y-2">
                  <p className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                    01. Organización académica y horario
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                    Asignaturas, horario semanal, deberes, exámenes y apuntes.
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Visualiza tu semana en una cuadrícula clara de lunes a viernes (ampliable al fin de semana), gestiona entregas, registra calificaciones con media ponderada automática y recibe recordatorios reales.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-200/70 dark:border-white/10">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                      <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>Horario independiente</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Franjas horarias, aula y profesor separados de tus entregas y exámenes.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                      <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>Seguimiento del estudio</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Temporizador persistente en servidor para medir tiempo real por asignatura.
                    </p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="rounded-3xl glass-panel overflow-hidden aspect-[4/3]">
                  {planImgOk ? (
                    <img
                      src={featurePlanningImg}
                      alt="Planificación semanal de estudios y apuntes organizados"
                      referrerPolicy="no-referrer"
                      onError={() => setPlanImgOk(false)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-6 text-slate-500">
                      <BookOpen className="w-10 h-10" />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 02 & 03: MyStudent Academy + MyStudent AI */}
            <div id="academy-ai" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-7 rounded-3xl glass-panel p-6 sm:p-8 flex flex-col justify-between space-y-5">
                <div className="space-y-2.5">
                  <p className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                    02. MyStudent Academy para estudiantes
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                    Aprende, memoriza y practica por asignaturas, categorías y temas.
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Un centro de estudio estructurado con lecciones claras, diagramas y simuladores interactivos, tarjetas de memorización (flashcards) giratorias, modo práctica paso a paso, tests rápidos, favoritos y una cola automática de repaso de errores.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200/70 dark:border-white/10 text-xs">
                  <div className="rounded-2xl glass-control p-3.5 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                      <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Flashcards 3D</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">
                      Marca tarjetas en aprendizaje o dominadas con seguimiento privado.
                    </p>
                  </div>
                  <div className="rounded-2xl glass-control p-3.5 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                      <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Simuladores</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">
                      Ecuaciones, Pitágoras, tabla periódica, cronología y CSS Box Model.
                    </p>
                  </div>
                  <div className="rounded-2xl glass-control p-3.5 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                      <GraduationCap className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Repaso de errores</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">
                      Reúne tus fallos para practicarlos hasta dominarlos y ganar XP.
                    </p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-3xl glass-panel p-6 sm:p-8 flex flex-col justify-between space-y-5">
                <div className="space-y-2.5">
                  <p className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                    03. MyStudent AI integrada
                  </p>
                  <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    Tutor de estudio, resúmenes y tests sobre tus propios apuntes.
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Explica conceptos difíciles paso a paso en modo Tutor o Deberes, resume PDFs y documentos, genera mazos de flashcards y realiza diagnósticos de nivel con créditos gratuitos cada mes.
                  </p>
                </div>

                <div className="space-y-2 pt-3 border-t border-slate-200/70 dark:border-white/10 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-center gap-2">
                    <Bot className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>Conversaciones vinculadas a tu curso y asignaturas</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>Resúmenes guardables directamente en tus Apuntes</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 04: Comunidad, clases, grupos y postulaciones */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 order-2 lg:order-1">
                <div className="rounded-3xl glass-panel overflow-hidden aspect-[4/3]">
                  {commImgOk ? (
                    <img
                      src={featureCommunityImg}
                      alt="Estudiantes colaborando en equipo en una biblioteca luminosa"
                      referrerPolicy="no-referrer"
                      onError={() => setCommImgOk(false)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-6 text-slate-500">
                      <Users className="w-10 h-10" />
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-6 order-1 lg:order-2 space-y-6">
                <div className="space-y-2">
                  <p className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                    04. Clases, comunidad y gamificación sana
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                    Conecta con tu clase, comparte apuntes y participa en comunidad.
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Crea o únete a clases mediante códigos seguros, organiza grupos de estudio con chat en tiempo real, encuestas y eventos, gana XP y Study Coins cosméticos al estudiar, y accede a Postulaciones si deseas colaborar como moderador.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-200/70 dark:border-white/10">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                      <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>Muro, encuestas y chat</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Conversaciones directas, grupos de trabajo, eventos y compartición controlada de apuntes.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                      <Trophy className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>Progreso y santuario 3D</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Misiones diarias, rachas verificadas, retos entre amigos y recompensas gratuitas.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive UI Structure Preview Cards (Faithful to current workspace modules) */}
            <div className="pt-6 border-t border-slate-200/70 dark:border-white/10 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Vista previa del espacio de trabajo
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Módulos reales incluidos en tu cuenta gratuita de MyStudent.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>Probar en mi cuenta</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="rounded-3xl glass-panel p-5 space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Horario semanal
                    </span>
                    <span className="font-mono">Lunes – Viernes</span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="rounded-xl glass-control px-3 py-2 flex items-center justify-between">
                      <span className="font-medium text-slate-800 dark:text-slate-100">Matemáticas</span>
                      <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">08:30 – 09:25</span>
                    </div>
                    <div className="rounded-xl glass-control px-3 py-2 flex items-center justify-between">
                      <span className="font-medium text-slate-800 dark:text-slate-100">Física y Química</span>
                      <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">09:25 – 10:20</span>
                    </div>
                    <div className="rounded-xl glass-control px-3 py-2 flex items-center justify-between">
                      <span className="font-medium text-slate-800 dark:text-slate-100">Historia</span>
                      <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">10:45 – 11:40</span>
                    </div>
                  </div>
                </div>

                <div className="rounded-3xl glass-panel p-5 space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      MyStudent Academy
                    </span>
                    <span className="font-mono">Estudio activo</span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="rounded-xl glass-control px-3 py-2 flex items-center justify-between">
                      <span className="font-medium text-slate-800 dark:text-slate-100">Ecuaciones de 1.º y 2.º grado</span>
                      <span className="text-blue-600 dark:text-blue-400 font-semibold">Práctica</span>
                    </div>
                    <div className="rounded-xl glass-control px-3 py-2 flex items-center justify-between">
                      <span className="font-medium text-slate-800 dark:text-slate-100">Tabla periódica y enlace</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Flashcards</span>
                    </div>
                    <div className="rounded-xl glass-control px-3 py-2 flex items-center justify-between">
                      <span className="font-medium text-slate-800 dark:text-slate-100">Irregular Verbs &amp; Grammar</span>
                      <span className="text-indigo-600 dark:text-indigo-400 font-semibold">Test</span>
                    </div>
                  </div>
                </div>

                <div className="rounded-3xl glass-panel p-5 space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      MyStudent AI y Privacidad
                    </span>
                    <span className="font-mono">RGPD · RLS</span>
                  </div>
                  <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                    <div className="rounded-xl glass-control px-3 py-2">
                      Tutor IA y resúmenes de apuntes con créditos gratuitos
                    </div>
                    <div className="rounded-xl glass-control px-3 py-2">
                      Autorización parental y protección para menores de 14 años
                    </div>
                    <div className="rounded-xl glass-control px-3 py-2">
                      Invitaciones revocables y apuntes con permisos verificados
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Privacy & Minor-Safety Section */}
        <section id="privacidad" className="mx-auto max-w-6xl px-6 py-16 space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Privacidad, RGPD y seguridad por diseño</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                Un entorno seguro para estudiar, sin anuncios ni exposición de datos.
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                MyStudent está construido pensando en estudiantes de todas las edades, con protección específica para menores de 14 años, derechos ARCO+ y moderación transparente.
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  icon: <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
                  title: 'Contenido privado protegido',
                  desc: 'Tus tareas, notas, documentos IA y apuntes privados solo son visibles para ti. Ningún enlace compartido expone archivos privados.',
                },
                {
                  icon: <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
                  title: 'Protección de menores (<14 años)',
                  desc: 'Flujo de autorización verificada de padre, madre o tutor legal y centro de cumplimiento conforme a RGPD y LOPDGDD.',
                },
                {
                  icon: <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
                  title: 'Sin anuncios ni venta de datos',
                  desc: 'Cero suscripciones obligatorias, cero publicidad comportamental y cookies opcionales desactivadas por defecto.',
                },
                {
                  icon: <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
                  title: 'Bloqueos, moderación y derechos ARCO+',
                  desc: 'Bloquea usuarios, reporta incidencias o ejerce tus derechos de acceso, rectificación y supresión definitiva desde tu cuenta.',
                },
              ].map((item) => (
                <div key={item.title} className="rounded-3xl glass-panel p-5 space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    {item.icon}
                    <span>{item.title}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ Accordion */}
        <section
          id="faq"
          className="border-t border-slate-200/70 dark:border-white/10 py-16"
        >
          <div className="mx-auto max-w-4xl px-6 space-y-8">
            <div className="space-y-2 text-center">
              <p className="text-xs font-semibold tracking-wide text-blue-600 dark:text-blue-400">
                Preguntas frecuentes
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                Dudas habituales sobre MyStudent
              </h2>
            </div>

            <div className="divide-y divide-slate-200/70 dark:divide-white/10 rounded-3xl glass-panel">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={item.q} className="px-6 py-4">
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="w-full flex items-center justify-between gap-4 text-left"
                    >
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Contact & Support Form */}
        <section id="contacto" className="mx-auto max-w-6xl px-6 py-16">
          <div className="rounded-3xl glass-panel p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-5 space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-blue-600 dark:text-blue-400">
                <Mail className="w-4 h-4" />
                <span>Contacto y soporte</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                ¿Necesitas ayuda o tienes sugerencias?
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Escríbenos directamente antes o después de registrarte. Tu mensaje llegará al equipo de soporte y administración de MyStudent.
              </p>
            </div>

            <div className="lg:col-span-7">
              {contactSent ? (
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/90 dark:bg-emerald-950/30 p-6 space-y-3">
                  <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
                    ¡Gracias por escribirnos!
                  </p>
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">
                    Hemos recibido tu consulta correctamente y nuestro equipo la revisará pronto.
                  </p>
                  <button
                    type="button"
                    onClick={() => setContactSent(false)}
                    className="rounded-xl border border-emerald-300 dark:border-emerald-800 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-200"
                  >
                    Enviar otro mensaje
                  </button>
                </div>
              ) : (
                <form onSubmit={handleContactSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Nombre
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Tu nombre"
                        className="w-full rounded-xl glass-control px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Correo de respuesta
                      </label>
                      <input
                        type="email"
                        required
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="estudiante@centro.es"
                        className="w-full rounded-xl glass-control px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Motivo
                    </label>
                    <select
                      value={contactTopic}
                      onChange={(e) => setContactTopic(e.target.value)}
                      className="w-full rounded-xl glass-control px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="SOPORTE">Soporte técnico o acceso</option>
                      <option value="CENTROS">Uso en clase o centro educativo</option>
                      <option value="PRIVACIDAD">Privacidad, menores y RGPD</option>
                      <option value="SUGERENCIA">Sugerencia de mejora</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Mensaje
                    </label>
                    <textarea
                      rows={3}
                      required
                      minLength={8}
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                      placeholder="Cuéntanos en qué podemos ayudarte..."
                      className="w-full rounded-xl glass-control px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={sendingContact}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 shadow-sm"
                  >
                    <Send className="w-4 h-4" />
                    <span>{sendingContact ? 'Enviando...' : 'Enviar consulta'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t glass-nav">
        <div className="mx-auto max-w-6xl px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <p className="font-medium text-slate-700 dark:text-slate-300">
            MyStudent — Plataforma educativa y social 100% gratuita
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => setActiveLegalSlug('terminos-de-servicio')}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Términos
            </button>
            <button
              type="button"
              onClick={() => setActiveLegalSlug('politica-de-privacidad')}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Privacidad
            </button>
            <button
              type="button"
              onClick={() => setActiveLegalSlug('proteccion-de-menores')}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Menores
            </button>
            <button
              type="button"
              onClick={() => setActiveLegalSlug('normas-de-convivencia')}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Convivencia
            </button>
            <button
              type="button"
              onClick={() => setActiveLegalSlug('politica-de-cookies')}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Cookies
            </button>
            <a href="#faq" className="hover:text-slate-900 dark:hover:text-white">
              FAQ
            </a>
            <a href="#contacto" className="hover:text-slate-900 dark:hover:text-white">
              Contacto
            </a>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              Crear cuenta
            </button>
          </div>
        </div>
      </footer>

      {activeLegalSlug && (
        <LegalDocModal
          slug={activeLegalSlug}
          onClose={() => setActiveLegalSlug(null)}
        />
      )}
    </div>
  );
}
