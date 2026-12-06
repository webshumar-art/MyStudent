import React, { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  Gamepad2,
  Headphones,
  Home,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useGlobalAudio } from '../../contexts/GlobalAudioContext.tsx';
import { useT } from '../../i18n/translations.ts';
import { Avatar } from '../ui/Avatar.tsx';
import { NotificationsDrawer } from '../../modules/notifications/NotificationsDrawer.tsx';
import { CommandPaletteModal } from './CommandPaletteModal.tsx';
import { PWAInstallButton } from '../pwa/PWAInstallButton.tsx';
import type { AnyAppRoute, AppRoute } from '../../types/mystudent.ts';

interface AppShellProps {
  currentRoute: AppRoute;
  activeSubTab?: string;
  onNavigate: (route: AnyAppRoute, subTab?: string) => void;
  children: React.ReactNode;
}

interface NavEntry {
  id: AppRoute;
  label: string;
  icon: React.ReactNode;
  accent?: boolean;
  show?: boolean;
}

const STUDY_SUBTAB_LABELS: Record<string, string> = {
  academic: 'Académico',
  agenda: 'Académico',
  tasks: 'Académico',
  exams: 'Académico',
  notes: 'Académico',
  grades: 'Académico',
  subjects: 'Académico',
  overview: 'Académico',
  focus: 'Sesión y Diario',
  study_rooms: 'Study Rooms',
  academy: 'Academy',
  gamification: 'Progreso y 3D',
  sanctuary3d: 'Progreso y 3D',
};

const CALENDAR_SUBTAB_LABELS: Record<string, string> = {
  calendar: 'Calendario',
  schedule: 'Horario semanal',
  reminders: 'Recordatorios',
};

const COMMUNITY_SUBTAB_LABELS: Record<string, string> = {
  social: 'Actividad',
  network: 'Amigos y Grupos',
  classes: 'Clases',
  messages: 'Mensajes',
};

const PROFILE_SUBTAB_LABELS: Record<string, string> = {
  account: 'Cuenta y privacidad',
  notifications: 'Notificaciones',
  privacy: 'Cuenta y privacidad',
  legal: 'Ayuda y legal',
  support: 'Ayuda y legal',
  recruitment: 'Ayuda y legal',
};

export function AppShell({
  currentRoute,
  activeSubTab,
  onNavigate,
  children,
}: AppShellProps) {
  const { profile, darkMode, toggleDarkMode, logout } = useAuth();
  const { isPlaying: audioPlaying, setDrawerOpen: setAudioDrawerOpen } = useGlobalAudio();
  const t = useT(profile?.preferredLocale || 'es');

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mystudent_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [notifOpen, setNotifOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const handler = (evt: Event) => {
      const customEvt = evt as CustomEvent<{ tab?: 'profile' | 'notifications' | 'privacy' }>;
      const targetTab =
        customEvt.detail?.tab === 'notifications'
          ? 'notifications'
          : customEvt.detail?.tab === 'privacy'
          ? 'privacy'
          : 'account';
      onNavigate('profile', targetTab);
    };
    window.addEventListener('mystudent:open-settings', handler as EventListener);
    return () => window.removeEventListener('mystudent:open-settings', handler as EventListener);
  }, [onNavigate]);

  if (!profile) return null;

  const isAdminOrSuper = profile.role === 'ADMIN' || profile.role === 'SUPERADMIN';
  const isStaff = isAdminOrSuper || profile.role === 'MODERATOR';

  const toggleSidebarCollapse = () => {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    try {
      localStorage.setItem('mystudent_sidebar_collapsed', String(next));
    } catch {
      // ignore storage errors
    }
  };

  const primaryStudentNav: NavEntry[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: <Home className="w-4 h-4" /> },
    { id: 'study', label: 'Estudio', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'games', label: 'MyStudent Games', icon: <Gamepad2 className="w-4 h-4" /> },
    {
      id: 'ai',
      label: 'MyStudent AI',
      icon: <Sparkles className="w-4 h-4" />,
      accent: true,
    },
    { id: 'community', label: 'Comunidad', icon: <Users className="w-4 h-4" /> },
    { id: 'calendar', label: 'Calendario', icon: <Calendar className="w-4 h-4" /> },
  ];

  const adminNav: NavEntry[] = [
    {
      id: 'admin',
      label: profile.role === 'MODERATOR' ? 'Moderación' : 'Administración',
      icon: <ShieldCheck className="w-4 h-4" />,
      show: isStaff,
    },
  ];

  const resolveHeaderTitle = (): string => {
    if (currentRoute === 'dashboard') return 'Inicio';
    if (currentRoute === 'ai') return 'MyStudent AI';
    if (currentRoute === 'games') return 'MyStudent Games · Hide & Seek';
    if (currentRoute === 'calendar') {
      const sub = activeSubTab && CALENDAR_SUBTAB_LABELS[activeSubTab];
      return sub && sub !== 'Calendario' ? `Calendario · ${sub}` : 'Calendario';
    }
    if (currentRoute === 'study') {
      const sub = activeSubTab && STUDY_SUBTAB_LABELS[activeSubTab];
      return sub ? `Estudio · ${sub}` : 'Estudio';
    }
    if (currentRoute === 'community') {
      const sub = activeSubTab && COMMUNITY_SUBTAB_LABELS[activeSubTab];
      return sub ? `Comunidad · ${sub}` : 'Comunidad';
    }
    if (currentRoute === 'profile') {
      const sub = activeSubTab && PROFILE_SUBTAB_LABELS[activeSubTab];
      return sub ? `Perfil · ${sub}` : 'Perfil';
    }
    if (currentRoute === 'admin') {
      return activeSubTab === 'analytics'
        ? 'Administración · Analíticas'
        : profile.role === 'MODERATOR'
        ? 'Moderación'
        : 'Administración';
    }
    return 'MyStudent';
  };

  const activePageTitle = resolveHeaderTitle();

  const handleNavClick = (route: AnyAppRoute, subTab?: string) => {
    onNavigate(route, subTab);
  };

  const renderDesktopButton = (entry: NavEntry) => {
    if (entry.show === false) return null;
    const active = currentRoute === entry.id;
    return (
      <button
        key={entry.id}
        type="button"
        title={sidebarCollapsed ? entry.label : undefined}
        onClick={() => handleNavClick(entry.id)}
        className={`w-full flex items-center ${
          sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3'
        } py-2.5 min-h-[42px] rounded-2xl text-[13px] font-medium liquid-elastic whitespace-nowrap shrink-0 ${
          active
            ? entry.accent
              ? 'liquid-btn-primary text-white shadow-sm'
              : 'bg-blue-50/95 dark:bg-blue-950/55 border border-blue-200/80 dark:border-blue-500/25 text-blue-700 dark:text-blue-300 shadow-xs'
            : entry.accent
            ? 'bg-blue-50/55 dark:bg-blue-950/25 border border-blue-100/80 dark:border-blue-500/15 text-blue-700 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-950/45'
            : 'text-slate-600 dark:text-slate-300 hover:bg-blue-50/60 dark:hover:bg-slate-800/60'
        }`}
      >
        <span
          className={
            active
              ? entry.accent
                ? 'text-white'
                : 'text-blue-600 dark:text-blue-400'
              : entry.accent
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-400'
          }
        >
          {entry.icon}
        </span>
        {!sidebarCollapsed && <span className="truncate">{entry.label}</span>}
      </button>
    );
  };

  return (
    <div className="min-h-screen text-slate-900 dark:text-slate-100 overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col fixed inset-y-0 left-0 z-30 glass-nav border-r transition-all duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-60'
        }`}
      >
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200/60 dark:border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
              M
            </div>
            {!sidebarCollapsed && (
              <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white truncate">
                MyStudent
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleSidebarCollapse}
            title={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'}
            aria-label={sidebarCollapsed ? 'Expandir barra lateral' : 'Contraer barra lateral'}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Minimal 5-Section Navigation + Separated Staff Access */}
        <nav aria-label="Navegación principal" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <div className="space-y-1">
            {!sidebarCollapsed && (
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Navegación
              </p>
            )}
            {primaryStudentNav.map(renderDesktopButton)}
          </div>

          {isStaff && (
            <div className="space-y-1 pt-3 border-t border-slate-200/70 dark:border-white/10">
              {!sidebarCollapsed && (
                <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Gestión
                </p>
              )}
              {adminNav.map(renderDesktopButton)}
            </div>
          )}
        </nav>

        {/* Footer Profile */}
        <div className="p-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2 shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick('profile', 'account')}
            className={`w-full flex items-center ${
              sidebarCollapsed ? 'justify-center p-1.5' : 'gap-2.5 p-2'
            } rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left transition-colors`}
          >
            <Avatar name={profile.displayName} src={profile.avatarUrl} size="sm" />
            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {profile.displayName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                  Nv. {profile.level} · {profile.xp} XP
                </p>
              </div>
            )}
          </button>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={logout}
              className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t.common.logout}</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={`flex flex-col min-h-screen transition-all duration-200 ${
          sidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-60'
        }`}
      >
        {/* Minimalist Sticky Top Header */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 glass-nav border-b px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => handleNavClick('dashboard')}
              className="lg:hidden w-9 h-9 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-display font-bold text-sm shrink-0 shadow-sm"
              aria-label="Ir a inicio"
            >
              M
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                {activePageTitle}
              </span>
              <span
                className="hidden sm:inline text-xs text-slate-400 whitespace-nowrap"
                aria-hidden="true"
              >
                ·
              </span>
              <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 truncate">
                {profile.educationLevel}
                {profile.course ? ` · ${profile.course}` : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              title="Buscar y acciones rápidas (Ctrl+K)"
              aria-label="Buscar y acciones rápidas"
              className="inline-flex items-center gap-2 rounded-2xl glass-control px-2.5 sm:px-3 py-2 min-h-[40px] min-w-[40px] justify-center text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white/90 dark:hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span className="hidden md:inline">Buscar</span>
              <span className="hidden lg:inline font-mono text-[10px] text-slate-400">⌘K</span>
            </button>

            {isStaff && (
              <button
                type="button"
                onClick={() => handleNavClick('admin')}
                className={`lg:hidden inline-flex items-center gap-1.5 rounded-2xl px-3 py-2 min-h-[40px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  currentRoute === 'admin'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'glass-control text-slate-700 dark:text-slate-200'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{profile.role === 'MODERATOR' ? 'Mod' : 'Admin'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleNavClick('ai')}
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-semibold liquid-elastic whitespace-nowrap shrink-0 ${
                currentRoute === 'ai'
                  ? 'liquid-btn-primary text-white shadow-sm'
                  : 'glass-control text-blue-700 dark:text-blue-300 hover:bg-blue-50/90 dark:hover:bg-blue-950/50'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>MyStudent AI</span>
            </button>

            <PWAInstallButton variant="compact" />

            <button
              type="button"
              onClick={() => setAudioDrawerOpen(true)}
              title="Música y sonido de estudio"
              aria-label="Abrir música y efectos de estudio"
              className={`rounded-2xl px-2.5 py-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                audioPlaying
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'glass-control text-slate-600 dark:text-slate-300 hover:bg-white/90 dark:hover:bg-slate-800/80'
              }`}
            >
              <Headphones className="w-4 h-4" />
              <span className="hidden xl:inline">{audioPlaying ? 'Sonando' : 'Música'}</span>
            </button>

            <button
              type="button"
              onClick={toggleDarkMode}
              title={darkMode ? 'Modo claro' : 'Modo oscuro'}
              aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="rounded-2xl glass-control p-2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white/90 dark:hover:bg-slate-800/80 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label="Abrir notificaciones"
              className="relative rounded-2xl glass-control p-2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white/90 dark:hover:bg-slate-800/80 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-600 text-[10px] font-mono font-bold text-white flex items-center justify-center tabular-nums">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavClick('profile', 'account')}
              aria-label="Abrir perfil y ajustes"
              className="hidden sm:flex items-center gap-2 rounded-2xl glass-control pl-1.5 pr-2.5 py-1 min-h-[40px] hover:bg-white/90 dark:hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0"
            >
              <Avatar name={profile.displayName} src={profile.avatarUrl} size="sm" />
              <span className="hidden md:inline text-xs font-medium text-slate-700 dark:text-slate-200">
                {profile.firstName || profile.displayName}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 pt-4 pb-24 sm:px-6 sm:pt-6 lg:px-8 lg:py-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (5 main sections, >=44px touch targets) */}
      <nav
        aria-label="Navegación principal móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t glass-nav pb-safe"
      >
        <div className="grid grid-cols-5 h-16">
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors ${
              currentRoute === 'dashboard'
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Home className="w-5 h-5" />
            <span>Inicio</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavClick('study')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors ${
              currentRoute === 'study'
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <BookOpen className="w-5 h-5" />
            <span>Estudio</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavClick('ai')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors ${
              currentRoute === 'ai'
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Sparkles className="w-5 h-5" />
            <span>IA</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavClick('community')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors ${
              currentRoute === 'community'
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Users className="w-5 h-5" />
            <span>Comunidad</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavClick('calendar')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors ${
              currentRoute === 'calendar'
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Calendar className="w-5 h-5" />
            <span>Calendario</span>
          </button>
        </div>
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
