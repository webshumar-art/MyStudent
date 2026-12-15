import type { ReactNode } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  Bell,
  BellRing,
  BookOpen,
  Box,
  Calendar,
  CalendarClock,
  Gamepad2,
  Globe2,
  GraduationCap,
  Headphones,
  HeartHandshake,
  LifeBuoy,
  Link2,
  Mic,
  Palette,
  Presentation,
  Scale,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  User,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useGlobalAudio } from '../../contexts/GlobalAudioContext.tsx';
import { useVoiceMode } from '../../voice/VoiceProvider.tsx';
import { BlurFade } from '../../components/ui/MotionEffects.tsx';
import { PWAInstallButton } from '../../components/pwa/PWAInstallButton.tsx';
import type { AnyAppRoute } from '../../types/mystudent.ts';

interface MoreHubViewProps {
  onNavigate: (route: AnyAppRoute, subTab?: string) => void;
  modulesEnabled?: Record<string, boolean>;
}

interface HubItem {
  id: string;
  title: string;
  description: string;
  icon: ReactNode;
  onClick: () => void;
  visible?: boolean;
}

export function MoreHubView({ onNavigate, modulesEnabled }: MoreHubViewProps) {
  const { profile } = useAuth();
  const { isPlaying: audioPlaying, setDrawerOpen: setAudioDrawerOpen } = useGlobalAudio();
  const { isSessionActive: voiceActive, openVoiceModal } = useVoiceMode();

  if (!profile) return null;

  const mod = modulesEnabled || {};
  const isAdminOrSuper = profile.role === 'ADMIN' || profile.role === 'SUPERADMIN';
  const isStaff = isAdminOrSuper || profile.role === 'MODERATOR';

  const groups: Array<{ title: string; subtitle: string; items: HubItem[] }> = [
    {
      title: 'Sistemas Avanzados y Competición',
      subtitle: 'Quiz Arena, Temporadas, Misiones dinámicas, Portfolio y Biblioteca',
      items: [
        {
          id: 'quiz_arena',
          title: 'Quiz Arena Arcade',
          description: 'Duelos multijugador, carreras 2D y supervivencia en tiempo real.',
          icon: <Gamepad2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
          onClick: () => onNavigate('quiz_arena'),
          visible: mod.quizArena !== false,
        },
        {
          id: 'seasons',
          title: 'Temporadas y Pases',
          description: 'Pase estacional con recompensas cosméticas exclusivas.',
          icon: <Trophy className="w-4 h-4 text-amber-500" />,
          onClick: () => onNavigate('seasons'),
          visible: mod.seasons !== false,
        },
        {
          id: 'missions',
          title: 'Misiones Dinámicas',
          description: 'Desafíos diarios y académicos con recompensas de XP y monedas.',
          icon: <Target className="w-4 h-4 text-teal-600 dark:text-teal-400" />,
          onClick: () => onNavigate('missions'),
          visible: mod.missions !== false,
        },
        {
          id: 'portfolio',
          title: 'Mi Portfolio Académico',
          description: 'Proyectos destacados, trabajos y habilidades verificadas.',
          icon: <GraduationCap className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
          onClick: () => onNavigate('portfolio'),
          visible: mod.portfolio !== false,
        },
        {
          id: 'resource_exchange',
          title: 'Biblioteca de Recursos',
          description: 'Intercambio comunitario de apuntes, resúmenes y esquemas.',
          icon: <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400" />,
          onClick: () => onNavigate('resource_exchange'),
          visible: mod.resourceExchange !== false,
        },
      ],
    },
    {
      title: 'Agenda y organización',
      subtitle: 'Calendario, horario semanal y avisos académicos',
      items: [
        {
          id: 'calendar',
          title: 'Calendario académico',
          description: 'Exámenes, entregas y eventos en vista mensual.',
          icon: <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
          onClick: () => onNavigate('calendar', 'calendar'),
          visible: mod.academic !== false,
        },
        {
          id: 'schedule',
          title: 'Horario semanal',
          description: 'Tu cuadrícula de clases y turnos semanales.',
          icon: <CalendarClock className="w-4 h-4 text-sky-600 dark:text-sky-400" />,
          onClick: () => onNavigate('calendar', 'schedule'),
          visible: mod.schedule !== false,
        },
        {
          id: 'reminders',
          title: 'Recordatorios',
          description: 'Alertas programadas antes de cada evaluación.',
          icon: <BellRing className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
          onClick: () => onNavigate('calendar', 'reminders'),
          visible: mod.reminders !== false,
        },
      ],
    },
    {
      title: 'Progreso, Estudio 3D y Herramientas',
      subtitle: 'Diccionario, Study Rooms, Academy, logros y modos inmersivos',
      items: [
        {
          id: 'gamification',
          title: 'Logros, rankings y misiones',
          description: 'XP, racha diaria, StudyCoins y clasificación global.',
          icon: <Trophy className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
          onClick: () => onNavigate('study', 'gamification'),
          visible: mod.gamification !== false,
        },
        {
          id: 'sanctuary3d',
          title: 'Estudio 3D (Santuario)',
          description: 'Espacio 3D inmersivo de concentración y recompensas.',
          icon: <Box className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
          onClick: () => onNavigate('study', 'sanctuary3d'),
          visible: mod.sanctuary3d !== false,
        },
        {
          id: 'dictionary',
          title: 'Diccionario y vocabulario',
          description: 'Definiciones, traducciones y colecciones de estudio.',
          icon: <Globe2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
          onClick: () => onNavigate('study', 'dictionary'),
        },
        {
          id: 'academy',
          title: 'MyStudent Academy',
          description: 'Lecciones guiadas, práctica y seguimiento de dominio.',
          icon: <GraduationCap className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
          onClick: () => onNavigate('study', 'academy'),
          visible: mod.academy !== false,
        },
        {
          id: 'study_rooms',
          title: 'Study Rooms colaborativas',
          description: 'Salas compartidas con pizarra e IA grupal en directo.',
          icon: <Presentation className="w-4 h-4 text-sky-600 dark:text-sky-400" />,
          onClick: () => onNavigate('study', 'study_rooms'),
          visible: mod.studyRooms !== false,
        },
        {
          id: 'voice_mode',
          title: voiceActive ? 'Voz IA activa' : 'MyStudent Voice',
          description: 'Conversación académica guiada por voz en tiempo real.',
          icon: <Mic className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
          onClick: () => openVoiceModal(),
          visible: mod.ai !== false,
        },
        {
          id: 'audio',
          title: audioPlaying ? 'Música de estudio (sonando)' : 'Música y ambiente de estudio',
          description: 'Mezclador lo-fi, lluvia y efectos de enfoque.',
          icon: <Headphones className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
          onClick: () => setAudioDrawerOpen(true),
          visible: mod.audio !== false,
        },
      ],
    },
    {
      title: 'Juegos y descansos activos',
      subtitle: 'Desconecta con compañeros y gana recompensas',
      items: [
        {
          id: 'party',
          title: 'MyStudent Party',
          description: '6 minijuegos 2D multijugador en salas rápidas.',
          icon: <Sparkles className="w-4 h-4 text-amber-500" />,
          onClick: () => onNavigate('party'),
          visible: mod.party !== false,
        },
        {
          id: 'games',
          title: 'Hide & Seek 3D / Prop Hunt',
          description: 'Partidas 3D con mapas temáticos y recompensas XP.',
          icon: <Gamepad2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
          onClick: () => onNavigate('games', 'hide-and-seek'),
          visible: mod.hideAndSeek !== false,
        },
      ],
    },
    {
      title: 'Cuenta, familia y conexiones',
      subtitle: 'Privacidad, tutores vinculados, integraciones y soporte',
      items: [
        {
          id: 'appearance',
          title: 'Apariencia, temas y temporadas',
          description: '6 temas visuales, color de acento, cristal y eventos de Madrid.',
          icon: <Palette className="w-4 h-4 text-[var(--ms-electric)]" />,
          onClick: () => onNavigate('profile', 'appearance'),
        },
        {
          id: 'profile',
          title: 'Perfil y privacidad',
          description: 'Datos personales, avatar, bio y controles de visibilidad.',
          icon: <User className="w-4 h-4 text-[var(--ms-text-muted)]" />,
          onClick: () => onNavigate('profile', 'account'),
        },
        {
          id: 'family',
          title: 'Familia y tutores (MyStudent Family)',
          description: 'Invitaciones, permisos granulares y publicación de notas.',
          icon: <HeartHandshake className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
          onClick: () => onNavigate('profile', 'family'),
        },
        {
          id: 'connections',
          title: 'Conexiones externas',
          description: 'Google Drive, Docs, Classroom, Spotify y Canva.',
          icon: <Link2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />,
          onClick: () => onNavigate('profile', 'connections'),
        },
        {
          id: 'notifications',
          title: 'Preferencias de notificaciones',
          description: 'Avisos push, correo y recordatorios académicos.',
          icon: <Bell className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
          onClick: () => onNavigate('profile', 'notifications'),
        },
        {
          id: 'creator',
          title: profile.creatorRank ? 'Creator Hub' : 'Programa de Creadores',
          description: 'Insignia oficial, enlaces de campaña y eventos.',
          icon: <Award className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
          onClick: () => onNavigate('creator'),
        },
        {
          id: 'support',
          title: 'Soporte y tickets',
          description: 'Consultas técnicas directas con el equipo.',
          icon: <LifeBuoy className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
          onClick: () => onNavigate('profile', 'support'),
        },
        {
          id: 'legal',
          title: 'Centro Legal y privacidad',
          description: 'Términos, RGPD, exportación de datos y normativa.',
          icon: <Scale className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
          onClick: () => onNavigate('profile', 'legal'),
        },
        {
          id: 'recruitment',
          title: 'Postulaciones y equipo',
          description: 'Solicitudes y formación interna para moderación.',
          icon: <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
          onClick: () => onNavigate('profile', 'recruitment'),
        },
      ],
    },
  ];

  return (
    <BlurFade className="space-y-8">
      <section className="ms-surface rounded-3xl p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ms-electric)]">
            <BookOpen className="w-3.5 h-3.5" />
            <span>Directorio de espacios</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ms-text)]">
            Todo lo demás, ordenado
          </h1>
          <p className="text-xs sm:text-sm text-[var(--ms-text-muted)]">
            Accede en un clic a juegos, calendario, estudio 3D, conexiones externas, MyStudent Family y ajustes.
          </p>
        </div>
        <PWAInstallButton variant="card" />
      </section>

      <div className="space-y-8">
        {groups.map((group) => {
          const visibleItems = group.items.filter((i) => i.visible !== false);
          if (visibleItems.length === 0) return null;
          return (
            <section
              key={group.title}
              className="border-t border-[var(--ms-border-subtle)] pt-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
            >
              <div className="lg:col-span-4 space-y-1">
                <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-[var(--ms-text)]">
                  {group.title}
                </h2>
                <p className="text-xs text-[var(--ms-text-muted)] leading-relaxed">
                  {group.subtitle}
                </p>
              </div>

              <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {visibleItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onClick}
                    className="ms-surface liquid-card-interactive rounded-2xl p-4 text-left flex items-start justify-between gap-3 hover:border-[rgba(var(--ms-accent-rgb),0.5)] transition-colors group"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-xl ms-surface-inset flex items-center justify-center shrink-0 mt-0.5">
                        {item.icon}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--ms-text)] truncate">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--ms-text-muted)] line-clamp-2">
                          {item.description}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[var(--ms-text-muted)] group-hover:text-[var(--ms-electric)] transition-colors shrink-0 mt-1" />
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {isStaff && (
        <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4 border border-[rgba(var(--ms-accent-rgb),0.28)]">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-[var(--ms-text)]">
              Gestión y administración del sistema
            </h2>
            <p className="text-xs text-[var(--ms-text-muted)]">
              Herramientas internas separadas de la experiencia estándar del alumnado.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="ms-surface-inset rounded-2xl p-4 text-left flex items-center justify-between gap-3 hover:border-[rgba(var(--ms-accent-rgb),0.45)] transition-colors"
            >
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-[var(--ms-text)]">
                    {profile.role === 'MODERATOR' ? 'Panel de Moderación' : 'Centro de Administración'}
                  </p>
                  <p className="text-xs text-[var(--ms-text-muted)]">
                    Usuarios, reportes, módulos e integraciones.
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--ms-text-muted)] shrink-0" />
            </button>

            {isAdminOrSuper && (
              <button
                type="button"
                onClick={() => onNavigate('admin', 'analytics')}
                className="ms-surface-inset rounded-2xl p-4 text-left flex items-center justify-between gap-3 hover:border-[rgba(var(--ms-accent-rgb),0.45)] transition-colors"
              >
                <div className="flex items-center gap-3">
                  <BarChart3 className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-[var(--ms-text)]">
                      Analíticas de plataforma
                    </p>
                    <p className="text-xs text-[var(--ms-text-muted)]">
                      Métricas de uso, retención y actividad académica.
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[var(--ms-text-muted)] shrink-0" />
              </button>
            )}
          </div>
        </section>
      )}
    </BlurFade>
  );
}
