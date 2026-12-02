import React, { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  BellRing,
  BookOpen,
  Box,
  Calendar,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FileText,
  GraduationCap,
  Home,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Presentation,
  Scale,
  School,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Timer,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useT } from '../../i18n/translations.ts';
import { Avatar } from '../ui/Avatar.tsx';
import { NotificationsDrawer } from '../../modules/notifications/NotificationsDrawer.tsx';
import { ProfileSettingsModal } from '../../modules/profile/ProfileSettingsModal.tsx';
import type { AppRoute } from '../../types/mystudent.ts';

interface AppShellProps {
  currentRoute: AppRoute;
  activeAcademicSubTab?: string;
  onNavigate: (route: AppRoute, subTab?: string) => void;
  children: React.ReactNode;
}

interface NavEntry {
  id: string;
  route: AppRoute;
  subTab?: string;
  label: string;
  icon: React.ReactNode;
  accent?: boolean;
  show?: boolean;
}

export function AppShell({
  currentRoute,
  activeAcademicSubTab,
  onNavigate,
  children,
}: AppShellProps) {
  const { profile, darkMode, toggleDarkMode, logout } = useAuth();
  const t = useT(profile?.preferredLocale || 'es');

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mystudent_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [moreStudyOpen, setMoreStudyOpen] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileInitialTab, setProfileInitialTab] = useState<'profile' | 'notifications'>('profile');
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const handler = (evt: Event) => {
      const customEvt = evt as CustomEvent<{ tab?: 'profile' | 'notifications' }>;
      setProfileInitialTab(customEvt.detail?.tab === 'notifications' ? 'notifications' : 'profile');
      setProfileOpen(true);
      setMobileMenuOpen(false);
    };
    window.addEventListener('mystudent:open-settings', handler as EventListener);
    return () => window.removeEventListener('mystudent:open-settings', handler as EventListener);
  }, []);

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

  const isEntryActive = (entry: NavEntry) => {
    if (entry.route === 'academic') {
      if (currentRoute !== 'academic') return false;
      const currentSub = activeAcademicSubTab || 'tasks';
      if (entry.subTab === 'tasks') {
        return currentSub === 'tasks' || currentSub === 'exams' || currentSub === 'overview';
      }
      return currentSub === entry.subTab;
    }
    return currentRoute === entry.route;
  };

  const primaryGroup: NavEntry[] = [
    { id: 'dashboard', route: 'dashboard', label: t.nav.dashboard, icon: <Home className="w-4 h-4" /> },
    {
      id: 'calendar',
      route: 'academic',
      subTab: 'calendar',
      label: 'Calendario',
      icon: <Calendar className="w-4 h-4" />,
    },
    {
      id: 'subjects',
      route: 'academic',
      subTab: 'subjects',
      label: 'Asignaturas',
      icon: <BookOpen className="w-4 h-4" />,
    },
    {
      id: 'tasks',
      route: 'academic',
      subTab: 'tasks',
      label: 'Tareas y exámenes',
      icon: <ClipboardList className="w-4 h-4" />,
    },
  ];

  const studyGroup: NavEntry[] = [
    {
      id: 'ai',
      route: 'ai',
      label: 'MyStudent AI',
      icon: <Sparkles className="w-4 h-4" />,
      accent: true,
    },
    { id: 'study', route: 'study', label: 'Espacio de estudio', icon: <Timer className="w-4 h-4" /> },
    {
      id: 'notes',
      route: 'academic',
      subTab: 'notes',
      label: 'Mis apuntes',
      icon: <FileText className="w-4 h-4" />,
    },
    { id: 'academy', route: 'academy', label: t.nav.academy, icon: <GraduationCap className="w-4 h-4" /> },
  ];

  const moreStudyGroup: NavEntry[] = [
    { id: 'schedule', route: 'schedule', label: t.nav.schedule, icon: <CalendarClock className="w-4 h-4" /> },
    { id: 'reminders', route: 'reminders', label: t.nav.reminders, icon: <BellRing className="w-4 h-4" /> },
    {
      id: 'grades',
      route: 'academic',
      subTab: 'grades',
      label: 'Calificaciones',
      icon: <Award className="w-4 h-4" />,
    },
    { id: 'gamification', route: 'gamification', label: t.nav.gamification, icon: <Trophy className="w-4 h-4" /> },
    { id: 'sanctuary3d', route: 'sanctuary3d', label: t.nav.sanctuary3d, icon: <Box className="w-4 h-4" /> },
  ];

  const communityGroup: NavEntry[] = [
    { id: 'study_rooms', route: 'study_rooms', label: 'Salas de Estudio', icon: <Presentation className="w-4 h-4" /> },
    { id: 'classes', route: 'classes', label: t.nav.classes, icon: <School className="w-4 h-4" /> },
    { id: 'social', route: 'social', label: t.nav.social, icon: <Users className="w-4 h-4" /> },
    { id: 'messages', route: 'messages', label: t.nav.messages, icon: <MessageSquare className="w-4 h-4" /> },
  ];

  const systemGroup: NavEntry[] = [
    { id: 'support', route: 'support', label: t.nav.support, icon: <LifeBuoy className="w-4 h-4" /> },
    { id: 'legal', route: 'legal', label: t.nav.legal, icon: <Scale className="w-4 h-4" /> },
    { id: 'recruitment', route: 'recruitment', label: t.nav.recruitment, icon: <UserCheck className="w-4 h-4" /> },
    {
      id: 'analytics',
      route: 'analytics',
      label: t.nav.analytics,
      icon: <BarChart3 className="w-4 h-4" />,
      show: isAdminOrSuper,
    },
    {
      id: 'admin',
      route: 'admin',
      label: t.nav.admin,
      icon: <ShieldCheck className="w-4 h-4" />,
      show: isStaff,
    },
  ];

  const allEntries = [
    ...primaryGroup,
    ...studyGroup,
    ...moreStudyGroup,
    ...communityGroup,
    ...systemGroup,
  ];
  const activePageTitle =
    allEntries.find((entry) => isEntryActive(entry))?.label || 'MyStudent';

  const handleNavClick = (route: AppRoute, subTab?: string) => {
    onNavigate(route, subTab);
    setMobileMenuOpen(false);
  };

  const renderDesktopButton = (entry: NavEntry) => {
    if (entry.show === false) return null;
    const active = isEntryActive(entry);
    return (
      <button
        key={entry.id}
        type="button"
        title={sidebarCollapsed ? entry.label : undefined}
        onClick={() => handleNavClick(entry.route, entry.subTab)}
        className={`w-full flex items-center ${
          sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3'
        } py-2.5 min-h-[40px] rounded-2xl text-[13px] font-medium liquid-elastic whitespace-nowrap shrink-0 ${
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

  const hasActiveMoreStudy = moreStudyGroup.some((e) => isEntryActive(e));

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

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          <div className="space-y-0.5">
            {!sidebarCollapsed && (
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Principal
              </p>
            )}
            {primaryGroup.map(renderDesktopButton)}
          </div>

          <div className="space-y-0.5">
            {!sidebarCollapsed && (
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Estudio
              </p>
            )}
            {studyGroup.map(renderDesktopButton)}

            {!sidebarCollapsed ? (
              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={() => setMoreStudyOpen((prev) => !prev)}
                  className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  <span>Más herramientas</span>
                  {moreStudyOpen || hasActiveMoreStudy ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </button>
                {(moreStudyOpen || hasActiveMoreStudy) && (
                  <div className="mt-0.5 space-y-0.5 pl-1">
                    {moreStudyGroup.map(renderDesktopButton)}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-0.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                {moreStudyGroup.slice(0, 3).map(renderDesktopButton)}
              </div>
            )}
          </div>

          <div className="space-y-0.5">
            {!sidebarCollapsed && (
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Comunidad
              </p>
            )}
            {communityGroup.map(renderDesktopButton)}
          </div>

          <div className="space-y-0.5">
            {!sidebarCollapsed && (
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Cuenta y gestión
              </p>
            )}
            {systemGroup.map(renderDesktopButton)}
          </div>
        </nav>

        {/* Footer Profile */}
        <div className="p-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setProfileInitialTab('profile');
              setProfileOpen(true);
            }}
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
              onClick={() => {
                setProfileInitialTab('profile');
                setProfileOpen(true);
              }}
              aria-label="Abrir perfil y ajustes"
              className="flex items-center gap-2 rounded-2xl glass-control pl-1.5 pr-2.5 py-1 min-h-[40px] hover:bg-white/90 dark:hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0"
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

      {/* Mobile Fixed Bottom Navigation Bar (5 thumb-friendly items >=44px) */}
      <nav
        aria-label="Navegación principal móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t glass-nav pb-safe"
      >
        <div className="grid grid-cols-5 h-16">
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors ${
              currentRoute === 'dashboard' && !mobileMenuOpen
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Home className="w-5 h-5" />
            <span>Inicio</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavClick('academic', 'calendar')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors ${
              currentRoute === 'academic' && activeAcademicSubTab === 'calendar' && !mobileMenuOpen
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Calendar className="w-5 h-5" />
            <span>Calendario</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavClick('study')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors ${
              currentRoute === 'study' && !mobileMenuOpen
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Timer className="w-5 h-5" />
            <span>Estudio</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavClick('ai')}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors ${
              currentRoute === 'ai' && !mobileMenuOpen
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Sparkles className="w-5 h-5" />
            <span>IA</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors ${
              mobileMenuOpen
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <LayoutGrid className="w-5 h-5" />}
            <span>Menú</span>
          </button>
        </div>
      </nav>

      {/* Mobile Full Directory Sheet */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 bottom-16 z-40 glass-floating border-0 rounded-none overflow-y-auto px-4 py-5 pb-safe space-y-6"
          role="dialog"
          aria-modal="true"
          aria-label="Menú completo de MyStudent"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar name={profile.displayName} src={profile.avatarUrl} size="md" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {profile.displayName}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {profile.educationLevel} · Nv. {profile.level}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 text-slate-500 min-h-[44px] min-w-[44px] flex items-center justify-center"
              aria-label="Cerrar menú"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {[
            { title: 'Académico', items: primaryGroup },
            { title: 'Estudio y herramientas', items: [...studyGroup, ...moreStudyGroup] },
            { title: 'Comunidad', items: communityGroup },
            { title: 'Cuenta, soporte y gobierno', items: systemGroup },
          ].map((section) => {
            const visibleItems = section.items.filter((i) => i.show !== false);
            if (visibleItems.length === 0) return null;
            return (
              <div key={section.title} className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 px-1">
                  {section.title}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {visibleItems.map((entry) => {
                    const active = isEntryActive(entry);
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => handleNavClick(entry.route, entry.subTab)}
                        className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-3 min-h-[48px] text-left text-xs font-medium transition-colors ${
                          active
                            ? 'border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <span
                          className={
                            entry.accent
                              ? 'text-blue-600 dark:text-blue-400'
                              : active
                              ? 'text-blue-600 dark:text-blue-400'
                              : 'text-slate-400'
                          }
                        >
                          {entry.icon}
                        </span>
                        <span className="truncate">{entry.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setProfileInitialTab('profile');
                setProfileOpen(true);
                setMobileMenuOpen(false);
              }}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-3 min-h-[44px] text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <Settings className="w-4 h-4" />
              <span>Ajustes</span>
            </button>
            <button
              type="button"
              onClick={logout}
              className="flex items-center justify-center gap-2 rounded-xl border border-red-200 dark:border-red-900/50 bg-white dark:bg-slate-900 py-3 min-h-[44px] text-xs font-medium text-red-600 dark:text-red-400"
            >
              <LogOut className="w-4 h-4" />
              <span>{t.common.logout}</span>
            </button>
          </div>
        </div>
      )}

      <NotificationsDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        onUnreadCountChange={setUnreadCount}
        onNavigate={(dest) => onNavigate(dest)}
      />

      <ProfileSettingsModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        initialTab={profileInitialTab}
      />
    </div>
  );
}
