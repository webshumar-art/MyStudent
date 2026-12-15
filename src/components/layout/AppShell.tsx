import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckSquare,
  ChevronDown,
  FilePlus2,
  FolderOpen,
  GraduationCap,
  Headphones,
  HeartHandshake,
  Home,
  LayoutGrid,
  LogOut,
  MessageSquare,
  Mic,
  Moon,
  Palette,
  Plus,
  Presentation,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useTheme } from '../../contexts/ThemeContext.tsx';
import { useGlobalAudio } from '../../contexts/GlobalAudioContext.tsx';
import { useVoiceMode } from '../../voice/VoiceProvider.tsx';
import { useI18n } from '../../contexts/I18nContext.tsx';
import { Avatar } from '../ui/Avatar.tsx';
import { CreatorBadge } from '../creator/CreatorBadge.tsx';
import { LanguageSwitcher } from '../ui/LanguageSwitcher.tsx';
import { NotificationsDrawer } from '../../modules/notifications/NotificationsDrawer.tsx';
import { CommandPaletteModal } from './CommandPaletteModal.tsx';
import { ActiveActivitiesPanel } from '../activities/ActiveActivitiesPanel.tsx';
import type { AnyAppRoute, AppRoute } from '../../types/mystudent.ts';

interface AppShellProps {
  currentRoute: AppRoute;
  activeSubTab?: string;
  onNavigate: (route: AnyAppRoute, subTab?: string) => void;
  platformName?: string;
  modulesEnabled?: Record<string, boolean>;
  children: React.ReactNode;
}

interface NavEntry {
  id: AppRoute;
  subTab?: string;
  label: string;
  icon: React.ReactNode;
  accent?: boolean;
  show?: boolean;
  isActiveOverride?: boolean;
}

const SECONDARY_ROUTES_UNDER_MORE = new Set<AppRoute>([
  'more',
  'calendar',
  'party',
  'games',
  'creator',
  'profile',
  'admin',
  'quiz_arena',
  'seasons',
  'missions',
  'portfolio',
  'resource_exchange',
]);

export function AppShell({
  currentRoute,
  activeSubTab,
  onNavigate,
  platformName,
  modulesEnabled,
  children,
}: AppShellProps) {
  const { profile, darkMode, toggleDarkMode, logout } = useAuth();
  const { activeSeason, activeTheme, effectiveReduceMotion } = useTheme();
  const { isPlaying: audioPlaying, setDrawerOpen: setAudioDrawerOpen } = useGlobalAudio();
  const { isSessionActive: voiceActive, openVoiceModal } = useVoiceMode();
  const { t } = useI18n();
  const prefersReducedMotion = useReducedMotion();
  const skipMotion = prefersReducedMotion || effectiveReduceMotion;

  const [notifOpen, setNotifOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const quickMenuRef = useRef<HTMLDivElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setQuickOpen(false);
        setAccountOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!quickOpen && !accountOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (quickOpen && quickMenuRef.current && !quickMenuRef.current.contains(target)) {
        setQuickOpen(false);
      }
      if (accountOpen && accountMenuRef.current && !accountMenuRef.current.contains(target)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [quickOpen, accountOpen]);

  useEffect(() => {
    const handler = (evt: Event) => {
      const customEvt = evt as CustomEvent<{
        tab?: 'profile' | 'notifications' | 'privacy' | 'appearance';
      }>;
      const targetTab =
        customEvt.detail?.tab === 'notifications'
          ? 'notifications'
          : customEvt.detail?.tab === 'privacy'
          ? 'privacy'
          : customEvt.detail?.tab === 'appearance'
          ? 'appearance'
          : 'account';
      onNavigate('profile', targetTab);
    };
    window.addEventListener('mystudent:open-settings', handler as EventListener);
    return () => window.removeEventListener('mystudent:open-settings', handler as EventListener);
  }, [onNavigate]);

  if (!profile) return null;

  const isFamily = profile.role === 'PARENT' || profile.role === 'LEGAL_GUARDIAN';
  const isAdminOrSuper = profile.role === 'ADMIN' || profile.role === 'SUPERADMIN';
  const isStaff = isAdminOrSuper || profile.role === 'MODERATOR';

  const brandTitle = (platformName || 'MyStudent').trim() || 'MyStudent';
  const brandInitial = brandTitle.charAt(0).toUpperCase() || 'M';
  const mod = modulesEnabled || {};

  const showStudyNav =
    mod.academic !== false ||
    mod.study !== false ||
    mod.studyRooms !== false ||
    mod.academy !== false ||
    mod.gamification !== false ||
    mod.sanctuary3d !== false;
  const showCommunityNav =
    mod.social !== false || mod.classes !== false || mod.messages !== false;

  const familyNav: NavEntry[] = [
    {
      id: 'family',
      subTab: 'overview',
      label: t.subtabs.family.overview,
      icon: <Home className="w-4 h-4" />,
      isActiveOverride: currentRoute === 'family' && (!activeSubTab || activeSubTab === 'overview'),
    },
    {
      id: 'family',
      subTab: 'children',
      label: t.subtabs.family.children,
      icon: <Users className="w-4 h-4" />,
      isActiveOverride: currentRoute === 'family' && activeSubTab === 'children',
    },
    {
      id: 'family',
      subTab: 'grades',
      label: t.subtabs.family.grades,
      icon: <GraduationCap className="w-4 h-4" />,
      isActiveOverride: currentRoute === 'family' && activeSubTab === 'grades',
    },
    {
      id: 'family',
      subTab: 'subjects',
      label: t.subtabs.family.subjects,
      icon: <BookOpen className="w-4 h-4" />,
      isActiveOverride: currentRoute === 'family' && activeSubTab === 'subjects',
    },
    {
      id: 'family',
      subTab: 'progress',
      label: t.subtabs.family.progress,
      icon: <TrendingUp className="w-4 h-4" />,
      isActiveOverride: currentRoute === 'family' && activeSubTab === 'progress',
    },
    {
      id: 'family',
      subTab: 'calendar',
      label: t.subtabs.family.calendar,
      icon: <Calendar className="w-4 h-4" />,
      isActiveOverride: currentRoute === 'family' && activeSubTab === 'calendar',
    },
    {
      id: 'family',
      subTab: 'settings',
      label: t.subtabs.family.settings,
      icon: <Settings className="w-4 h-4" />,
      isActiveOverride:
        currentRoute === 'family' &&
        (activeSubTab === 'settings' || activeSubTab === 'notifications'),
    },
  ];

  const primaryStudentNav: NavEntry[] = [
    { id: 'dashboard', label: 'Inicio', icon: <Home className="w-4 h-4" /> },
    {
      id: 'study',
      label: 'Estudiar',
      icon: <BookOpen className="w-4 h-4" />,
      show: showStudyNav,
    },
    {
      id: 'ai',
      label: 'IA',
      icon: <Sparkles className="w-4 h-4" />,
      accent: true,
      show: mod.ai !== false,
    },
    {
      id: 'community',
      label: 'Social',
      icon: <Users className="w-4 h-4" />,
      show: showCommunityNav,
    },
    {
      id: 'more',
      label: 'Más',
      icon: <LayoutGrid className="w-4 h-4" />,
      isActiveOverride: SECONDARY_ROUTES_UNDER_MORE.has(currentRoute),
    },
  ];

  const resolveHeaderTitle = (): string => {
    if (currentRoute === 'family') {
      const subMap = t.subtabs.family as Record<string, string>;
      const sub = activeSubTab && subMap[activeSubTab];
      return sub && sub !== subMap.overview ? `Family · ${sub}` : 'MyStudent Family';
    }
    if (currentRoute === 'dashboard') return 'Inicio';
    if (currentRoute === 'more') return 'Espacios y herramientas';
    if (currentRoute === 'party') return `${brandTitle} Party`;
    if (currentRoute === 'ai') return `${brandTitle} AI`;
    if (currentRoute === 'games') return 'Hide & Seek 3D';
    if (currentRoute === 'calendar') {
      const subMap = t.subtabs.calendar as Record<string, string>;
      const sub = activeSubTab && subMap[activeSubTab];
      return sub && sub !== t.nav.calendar ? `${t.nav.calendar} · ${sub}` : t.nav.calendar;
    }
    if (currentRoute === 'study') {
      const subMap: Record<string, string> = {
        academic: 'Académico',
        agenda: 'Tareas y exámenes',
        tasks: 'Tareas',
        exams: 'Exámenes',
        notes: 'Apuntes',
        grades: 'Calificaciones',
        subjects: 'Asignaturas',
        overview: 'Académico',
        calendar: 'Calendario',
        schedule: 'Horario semanal',
        reminders: 'Recordatorios',
        focus: 'Estudio y Pomodoro',
        dictionary: 'Diccionario',
        study_rooms: 'Salas de estudio',
        academy: 'Academy',
        gamification: 'Progreso',
        sanctuary3d: 'Estudio 3D',
      };
      const sub = activeSubTab && subMap[activeSubTab];
      return sub ? `Estudiar · ${sub}` : 'Estudiar';
    }
    if (currentRoute === 'community') {
      const subMap: Record<string, string> = {
        social: 'Actividad',
        network: 'Amigos y grupos',
        classes: 'Clases',
        messages: 'Mensajes',
      };
      const sub = activeSubTab && subMap[activeSubTab];
      return sub ? `Social · ${sub}` : 'Social';
    }
    if (currentRoute === 'profile') {
      const subMap = t.subtabs.profile as Record<string, string>;
      const sub = activeSubTab && subMap[activeSubTab];
      return sub ? `${t.nav.profile} · ${sub}` : t.nav.profile;
    }
    if (currentRoute === 'creator') {
      return profile.creatorRank ? 'Creator Hub' : 'Programa de Creadores';
    }
    if (currentRoute === 'admin') {
      return activeSubTab === 'analytics'
        ? `${t.nav.administration} · ${t.nav.analytics}`
        : profile.role === 'MODERATOR'
        ? t.nav.moderation
        : t.nav.administration;
    }
    return brandTitle;
  };

  const activePageTitle = resolveHeaderTitle();

  const handleNavClick = (route: AnyAppRoute, subTab?: string) => {
    setQuickOpen(false);
    setAccountOpen(false);
    onNavigate(route, subTab);
  };

  const emitQuickAcademic = (subTab: string, action?: 'create') => {
    setQuickOpen(false);
    try {
      sessionStorage.setItem(
        'mystudent_academic_launch',
        JSON.stringify({ subTab, action, ts: Date.now() })
      );
    } catch {
      // ignore storage failure
    }
    window.dispatchEvent(
      new CustomEvent('mystudent:academic-launch', {
        detail: { subTab, action },
      })
    );
    onNavigate('study', subTab);
  };

  const emitQuickAI = (tool: 'chat' | 'summarize' | 'flashcards' | 'study_plan' = 'chat') => {
    setQuickOpen(false);
    window.dispatchEvent(
      new CustomEvent('mystudent:navigate', {
        detail: { route: 'ai', aiTool: tool },
      })
    );
  };

  const desktopDockItems = (isFamily ? familyNav : primaryStudentNav).filter(
    (item) => item.show !== false
  );

  return (
    <div className="min-h-screen text-[var(--ms-text)] relative">
      {/* Top Spatial Command Strip */}
      <header
        className="fixed top-0 inset-x-0 z-40 h-13 lg:h-16 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-3 glass-nav border-b select-none transform-gpu"
        style={{
          willChange: 'transform',
          transform: 'translate3d(0, 0, 0)',
          WebkitTransform: 'translate3d(0, 0, 0)',
        }}
      >
        {/* Left: Brand Identity + Context */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => handleNavClick(isFamily ? 'family' : 'dashboard')}
            className="flex items-center gap-2.5 text-left min-w-0 group"
          >
            <span className="liquid-btn-primary w-8 h-8 rounded-[10px] text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
              {brandInitial}
            </span>
            <span className="font-display text-sm sm:text-base font-bold tracking-tight text-[var(--ms-text)] truncate">
              {isFamily ? `${brandTitle} Family` : brandTitle}
            </span>
          </button>

          <span className="hidden sm:inline text-[var(--ms-text-muted)]/45" aria-hidden="true">
            /
          </span>

          <div className="hidden sm:flex items-center gap-2 min-w-0">
            <span className="text-xs sm:text-sm font-medium text-[var(--ms-text-muted)] truncate max-w-[180px] xl:max-w-xs">
              {activePageTitle}
            </span>
            {activeSeason.active && activeSeason.definition && (
              <span className="hidden 2xl:inline text-[11px] font-medium text-[var(--ms-electric)] truncate">
                · {activeSeason.definition.shortLabel}
              </span>
            )}
          </div>
        </div>

        {/* Center: Floating Spatial Navigation Dock (Desktop) */}
        <nav
          aria-label="Navegación principal"
          className="hidden lg:flex items-center gap-1 p-1 rounded-2xl ms-dock-glass"
        >
          {desktopDockItems.map((entry) => {
            const active =
              entry.isActiveOverride !== undefined
                ? entry.isActiveOverride
                : currentRoute === entry.id;
            const key = entry.subTab ? `${entry.id}:${entry.subTab}` : entry.id;

            return (
              <button
                key={key}
                type="button"
                onClick={() => handleNavClick(entry.id, entry.subTab)}
                className={`relative inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? entry.accent
                      ? 'text-white'
                      : 'text-[var(--ms-text)]'
                    : entry.accent
                    ? 'text-[var(--ms-electric)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)]'
                    : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={skipMotion ? undefined : 'ms-spatial-nav-pill'}
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className={`absolute inset-0 rounded-xl ${
                      entry.accent
                        ? 'liquid-btn-primary'
                        : 'bg-[var(--ms-surface-inset)] border border-[var(--ms-border)]'
                    }`}
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <span
                    className={
                      active
                        ? entry.accent
                          ? 'text-white'
                          : 'text-[var(--ms-electric)]'
                        : entry.accent
                        ? 'text-[var(--ms-electric)]'
                        : 'text-[var(--ms-text-muted)]'
                    }
                  >
                    {entry.icon}
                  </span>
                  <span>{entry.label}</span>
                </span>
              </button>
            );
          })}
        </nav>

        {/* Right: Clean Architectural Utility Cluster */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Spotlight Launcher Trigger */}
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            title="Buscar en MyStudent (Ctrl+K)"
            aria-label="Buscador global"
            className="inline-flex items-center gap-2 rounded-xl ms-surface-inset px-2.5 sm:px-3 py-1.5 min-h-[36px] sm:min-h-[38px] text-xs font-medium text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.35)] transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
            <span className="hidden xl:inline">Buscar</span>
            <span className="hidden md:inline font-mono text-[10px] opacity-70">⌘K</span>
          </button>

          {/* Quick Create Menu */}
          {!isFamily && (
            <div className="relative" ref={quickMenuRef}>
              <button
                type="button"
                onClick={() => setQuickOpen((v) => !v)}
                title="Acciones rápidas"
                aria-label="Crear o iniciar"
                aria-expanded={quickOpen}
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-1.5 min-h-[36px] sm:min-h-[38px] text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                  quickOpen
                    ? 'liquid-btn-primary text-white'
                    : 'ms-surface-inset text-[var(--ms-electric)] hover:border-[rgba(var(--ms-accent-rgb),0.35)]'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Crear</span>
              </button>

              {quickOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-2xl ms-spotlight-glass p-1.5 z-50 space-y-0.5">
                  <p className="px-3 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--ms-text-muted)]">
                    Acciones rápidas
                  </p>
                  <button
                    type="button"
                    onClick={() => emitQuickAcademic('notes', 'create')}
                    className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)] text-left"
                  >
                    <FilePlus2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>Nuevo apunte</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => emitQuickAcademic('tasks', 'create')}
                    className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)] text-left"
                  >
                    <CheckSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Nueva tarea</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => emitQuickAcademic('exams', 'create')}
                    className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)] text-left"
                  >
                    <GraduationCap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Nuevo examen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => emitQuickAcademic('subjects', 'create')}
                    className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)] text-left"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>Nueva asignatura</span>
                  </button>
                  <div className="my-1 border-t ms-hairline" />
                  {mod.ai !== false && (
                    <>
                      <button
                        type="button"
                        onClick={() => emitQuickAI('chat')}
                        className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)] text-left"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[var(--ms-electric)] shrink-0" />
                        <span>Abrir {brandTitle} AI</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => emitQuickAI('summarize')}
                        className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)] text-left"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                        <span>Subir o resumir documento</span>
                      </button>
                    </>
                  )}
                  {mod.studyRooms !== false && (
                    <button
                      type="button"
                      onClick={() => handleNavClick('study', 'study_rooms')}
                      className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)] text-left"
                    >
                      <Presentation className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                      <span>Iniciar sala de estudio</span>
                    </button>
                  )}
                  {mod.messages !== false && (
                    <button
                      type="button"
                      onClick={() => handleNavClick('community', 'messages')}
                      className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)] text-left"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Abrir mensajes</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Global Persistent Active Activities Mini Panel */}
          {!isFamily && <ActiveActivitiesPanel />}

          {/* Live active indicator shortcuts for Voice or Music when running */}
          {!isFamily && voiceActive && mod.ai !== false && (
            <button
              type="button"
              onClick={() => openVoiceModal()}
              aria-label="Abrir MyStudent Voice activa"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 py-1.5 min-h-[36px] text-xs font-semibold text-white"
            >
              <Mic className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Voz activa</span>
            </button>
          )}
          {!isFamily && audioPlaying && mod.audio !== false && (
            <button
              type="button"
              onClick={() => setAudioDrawerOpen(true)}
              aria-label={t.common.studyMusic}
              className="hidden sm:inline-flex items-center justify-center rounded-xl liquid-btn-primary w-9 h-9 text-white"
            >
              <Headphones className="w-4 h-4" />
            </button>
          )}

          {/* Notifications Bell */}
          <button
            type="button"
            onClick={() => setNotifOpen(true)}
            aria-label="Abrir notificaciones"
            className="relative rounded-xl ms-surface-inset w-9 h-9 flex items-center justify-center text-[var(--ms-text-muted)] hover:text-[var(--ms-electric)] transition-colors shrink-0"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span
                className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full text-[10px] font-mono font-bold text-white flex items-center justify-center tabular-nums"
                style={{ backgroundColor: 'var(--ms-electric)' }}
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {/* Unified Workspace & Profile Capsule */}
          <div className="relative" ref={accountMenuRef}>
            <button
              type="button"
              onClick={() => setAccountOpen((v) => !v)}
              aria-label="Abrir menú de cuenta y preferencias"
              aria-expanded={accountOpen}
              className="flex items-center gap-2 rounded-xl ms-surface-inset p-1 sm:pr-2.5 min-h-[36px] sm:min-h-[38px] hover:border-[rgba(var(--ms-accent-rgb),0.38)] transition-colors shrink-0"
            >
              <Avatar name={profile.displayName} src={profile.avatarUrl} size="sm" />
              <span className="hidden md:inline text-xs font-semibold text-[var(--ms-text)] max-w-[110px] truncate">
                {profile.firstName || profile.displayName}
              </span>
              <ChevronDown className="hidden md:inline w-3.5 h-3.5 text-[var(--ms-text-muted)]" />
            </button>

            {accountOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-2xl ms-spotlight-glass p-2 z-50 space-y-1.5">
                {/* Identity Summary */}
                <button
                  type="button"
                  onClick={() => handleNavClick('profile', 'account')}
                  className="w-full flex items-center gap-3 rounded-xl p-2.5 hover:bg-[rgba(var(--ms-accent-rgb),0.08)] text-left transition-colors"
                >
                  <Avatar name={profile.displayName} src={profile.avatarUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-bold text-[var(--ms-text)] truncate">
                        {profile.displayName}
                      </p>
                      {!isFamily && (
                        <CreatorBadge
                          rank={profile.creatorRank}
                          size="xs"
                          showLabel={false}
                          interactive={false}
                        />
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--ms-text-muted)] tabular-nums truncate">
                      {isFamily
                        ? 'Portal Familiar · Solo lectura'
                        : `Nivel ${profile.level} · ${profile.xp} XP · ${profile.educationLevel}`}
                    </p>
                  </div>
                </button>

                <div className="border-t ms-hairline" />

                {/* Workspace Tools (Voice, Audio, Theme, Language) */}
                <div className="space-y-0.5">
                  {!isFamily && mod.ai !== false && (
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        openVoiceModal();
                      }}
                      className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)]"
                    >
                      <span className="flex items-center gap-2.5">
                        <Mic className="w-4 h-4 text-[var(--ms-electric)]" />
                        <span>MyStudent Voice</span>
                      </span>
                      <span className="text-[11px] text-[var(--ms-text-muted)]">
                        {voiceActive ? 'Activa' : 'Abrir'}
                      </span>
                    </button>
                  )}

                  {!isFamily && mod.audio !== false && (
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        setAudioDrawerOpen(true);
                      }}
                      className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)]"
                    >
                      <span className="flex items-center gap-2.5">
                        <Headphones className="w-4 h-4 text-[var(--ms-electric)]" />
                        <span>{t.common.studyMusic}</span>
                      </span>
                      <span className="text-[11px] text-[var(--ms-text-muted)]">
                        {audioPlaying ? 'Sonando' : 'Mezclador'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleNavClick('profile', 'appearance')}
                    className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Palette className="w-4 h-4 text-[var(--ms-electric)]" />
                      <span>Apariencia y temporadas</span>
                    </span>
                    <span className="text-[11px] text-[var(--ms-text-muted)] truncate max-w-[90px]">
                      {activeTheme.name}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleDarkMode}
                    className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)]"
                  >
                    <span className="flex items-center gap-2.5">
                      {darkMode ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-[var(--ms-electric)]" />}
                      <span>{darkMode ? t.common.lightMode : t.common.darkMode}</span>
                    </span>
                    <span className="text-[11px] text-[var(--ms-text-muted)]">
                      {darkMode ? 'Claro' : 'Oscuro'}
                    </span>
                  </button>

                  <div className="flex items-center justify-between gap-2 px-3 py-1.5">
                    <span className="text-xs font-medium text-[var(--ms-text-muted)]">
                      {t.common.language}
                    </span>
                    <LanguageSwitcher variant="compact" />
                  </div>
                </div>

                {/* Role & Hub Links */}
                {(!isFamily || isStaff) && (
                  <>
                    <div className="border-t ms-hairline" />
                    <div className="space-y-0.5">
                      {!isFamily && (
                        <button
                          type="button"
                          onClick={() => handleNavClick('profile', 'family')}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)] text-left"
                        >
                          <HeartHandshake className="w-4 h-4 text-[var(--ms-electric)]" />
                          <span>Familia y tutores</span>
                        </button>
                      )}
                      {!isFamily && Boolean(profile.creatorRank) && (
                        <button
                          type="button"
                          onClick={() => handleNavClick('creator')}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)] text-left"
                        >
                          <Award className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                          <span>Creator Hub</span>
                        </button>
                      )}
                      {isStaff && (
                        <button
                          type="button"
                          onClick={() => handleNavClick('admin')}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)] text-left"
                        >
                          <ShieldCheck className="w-4 h-4 text-[var(--ms-electric)]" />
                          <span>
                            {profile.role === 'MODERATOR' ? t.nav.moderation : t.nav.administration}
                          </span>
                        </button>
                      )}
                      {isAdminOrSuper && (
                        <button
                          type="button"
                          onClick={() => handleNavClick('admin', 'analytics')}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.08)] text-left"
                        >
                          <BarChart3 className="w-4 h-4 text-[var(--ms-electric)]" />
                          <span>{t.nav.analytics}</span>
                        </button>
                      )}
                    </div>
                  </>
                )}

                <div className="border-t ms-hairline" />

                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleNavClick('profile', 'account')}
                    className="flex items-center justify-center gap-1.5 rounded-xl ms-surface-inset px-2.5 py-2 text-xs font-medium text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.35)]"
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>Perfil</span>
                  </button>
                  <button
                    type="button"
                    onClick={logout}
                    className="flex items-center justify-center gap-1.5 rounded-xl ms-surface-inset px-2.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:border-rose-500/40"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Salir</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Workspace Canvas */}
      <main className="flex-1 px-3.5 pt-[68px] pb-20 sm:px-6 sm:pt-[76px] lg:px-10 lg:pt-24 lg:pb-12 max-w-[1400px] w-full mx-auto">
        {children}
      </main>

      {/* Mobile & Tablet Compact Bottom Navigation Dock (<= 15% total fixed height) */}
      <nav
        aria-label="Navegación principal móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t glass-nav pb-safe transform-gpu overscroll-none select-none"
        style={{
          willChange: 'transform',
          transform: 'translate3d(0, 0, 0)',
          WebkitTransform: 'translate3d(0, 0, 0)',
        }}
      >
        {isFamily ? (
          <div className="grid grid-cols-5 h-14 max-w-lg mx-auto px-1 sm:px-4">
            {[
              { subTab: 'overview', label: 'Inicio', icon: <Home className="w-4.5 h-4.5" /> },
              { subTab: 'children', label: 'Hijos', icon: <Users className="w-4.5 h-4.5" /> },
              { subTab: 'grades', label: 'Notas', icon: <GraduationCap className="w-4.5 h-4.5" /> },
              { subTab: 'subjects', label: 'Materias', icon: <BookOpen className="w-4.5 h-4.5" /> },
              { subTab: 'settings', label: 'Ajustes', icon: <Settings className="w-4.5 h-4.5" /> },
            ].map((item) => {
              const active =
                currentRoute === 'family' &&
                (activeSubTab === item.subTab || (!activeSubTab && item.subTab === 'overview'));
              return (
                <button
                  key={item.subTab}
                  type="button"
                  onClick={() => handleNavClick('family', item.subTab)}
                  className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-medium transition-colors ${
                    active ? 'text-[var(--ms-electric)] font-semibold' : 'text-[var(--ms-text-muted)]'
                  }`}
                >
                  {active && (
                    <span
                      className="absolute top-0 w-6 h-0.5 rounded-full"
                      style={{ backgroundColor: 'var(--ms-electric)' }}
                    />
                  )}
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-5 h-14 max-w-lg mx-auto px-1 sm:px-4">
            {[
              { id: 'dashboard' as AppRoute, label: 'Inicio', icon: <Home className="w-4.5 h-4.5" /> },
              { id: 'study' as AppRoute, label: 'Estudiar', icon: <BookOpen className="w-4.5 h-4.5" /> },
              { id: 'ai' as AppRoute, label: 'IA', icon: <Sparkles className="w-4.5 h-4.5" /> },
              { id: 'community' as AppRoute, label: 'Social', icon: <Users className="w-4.5 h-4.5" /> },
              {
                id: 'more' as AppRoute,
                label: 'Más',
                icon: <LayoutGrid className="w-4.5 h-4.5" />,
                activeOverride: SECONDARY_ROUTES_UNDER_MORE.has(currentRoute),
              },
            ].map((item) => {
              const active =
                item.activeOverride !== undefined
                  ? item.activeOverride
                  : currentRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-medium transition-colors ${
                    active ? 'text-[var(--ms-electric)] font-semibold' : 'text-[var(--ms-text-muted)]'
                  }`}
                >
                  {active && (
                    <span
                      className="absolute top-0 w-6 h-0.5 rounded-full"
                      style={{ backgroundColor: 'var(--ms-electric)' }}
                    />
                  )}
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </nav>

      <NotificationsDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        onUnreadCountChange={setUnreadCount}
        onNavigate={(dest, subTab) => handleNavClick(dest, subTab)}
      />

      <CommandPaletteModal
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onNavigate={handleNavClick}
      />
    </div>
  );
}
