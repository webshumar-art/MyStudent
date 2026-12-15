import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import {
  Award,
  Bell,
  ChevronDown,
  ChevronUp,
  Coins,
  Crown,
  Flame,
  Headphones,
  LifeBuoy,
  Link2,
  LogOut,
  Palette,
  Scale,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { BlurFade } from '../../components/ui/MotionEffects.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { CreatorBadge } from '../../components/creator/CreatorBadge.tsx';
import { PWAInstallButton } from '../../components/pwa/PWAInstallButton.tsx';
import { ProfileSettingsModal } from './ProfileSettingsModal.tsx';
import { AppearanceSettingsPanel } from './AppearanceSettingsPanel.tsx';
import { NotificationPreferencesPanel } from '../notifications/NotificationPreferencesPanel.tsx';
import { IntegrationsPanel } from '../connect/IntegrationsPanel.tsx';
import { StudentFamilySettingsView } from '../family/StudentFamilySettingsView.tsx';

const LegalCenterView = lazy(() =>
  import('../legal/LegalCenterView.tsx').then((m) => ({ default: m.LegalCenterView }))
);
const SupportView = lazy(() =>
  import('../support/SupportView.tsx').then((m) => ({ default: m.SupportView }))
);
const RecruitmentView = lazy(() =>
  import('../recruitment/RecruitmentView.tsx').then((m) => ({ default: m.RecruitmentView }))
);

export type ProfileSectionId =
  | 'account'
  | 'appearance'
  | 'family'
  | 'connections'
  | 'notifications'
  | 'help';

type HelpSubPanel = 'support' | 'legal' | 'recruitment';

function resolveProfileState(subTab?: string): {
  section: ProfileSectionId;
  accountPanel: 'profile' | 'privacy';
  helpPanel: HelpSubPanel;
} {
  if (subTab === 'appearance' || subTab === 'apariencia') {
    return { section: 'appearance', accountPanel: 'profile', helpPanel: 'support' };
  }
  if (subTab === 'family' || subTab === 'familia') {
    return { section: 'family', accountPanel: 'profile', helpPanel: 'support' };
  }
  if (subTab === 'connections' || subTab === 'conexiones') {
    return { section: 'connections', accountPanel: 'profile', helpPanel: 'support' };
  }
  if (subTab === 'notifications') {
    return { section: 'notifications', accountPanel: 'profile', helpPanel: 'support' };
  }
  if (subTab === 'privacy') {
    return { section: 'account', accountPanel: 'privacy', helpPanel: 'support' };
  }
  if (subTab === 'legal') {
    return { section: 'help', accountPanel: 'profile', helpPanel: 'legal' };
  }
  if (subTab === 'support') {
    return { section: 'help', accountPanel: 'profile', helpPanel: 'support' };
  }
  if (subTab === 'recruitment') {
    return { section: 'help', accountPanel: 'profile', helpPanel: 'recruitment' };
  }
  return { section: 'account', accountPanel: 'profile', helpPanel: 'support' };
}

interface ProfileHubViewProps {
  activeSubTab?: string;
  onSubTabChange?: (subTab: string) => void;
}

interface StudentSummaryState {
  loaded: boolean;
  xp: number;
  level: number;
  rankTitle: string;
  progressPercent: number;
  streakDays: number;
  bestStreakDays: number;
  studyCoins: number;
  achievementsUnlocked: number;
  achievementsTotal: number;
  creditsRemaining: number | null;
  monthlyAllowance: number | null;
  cycleRenewsAt: string | null;
  planName: string;
  subscriptionStatus: string;
  periodEnd: string | null;
}

export function ProfileHubView({ activeSubTab, onSubTabChange }: ProfileHubViewProps) {
  const { profile, logout } = useAuth();
  const [section, setSection] = useState<ProfileSectionId>(
    () => resolveProfileState(activeSubTab).section
  );
  const [openHelpPanels, setOpenHelpPanels] = useState<Record<HelpSubPanel, boolean>>(() => {
    const initial = resolveProfileState(activeSubTab).helpPanel;
    return {
      support: initial === 'support',
      legal: initial === 'legal',
      recruitment: initial === 'recruitment',
    };
  });
  const [summary, setSummary] = useState<StudentSummaryState | null>(null);

  useEffect(() => {
    const resolved = resolveProfileState(activeSubTab);
    setSection(resolved.section);
    if (resolved.section === 'help') {
      setOpenHelpPanels((prev) => ({
        ...prev,
        [resolved.helpPanel]: true,
      }));
    }
  }, [activeSubTab]);

  useEffect(() => {
    if (!profile) return;
    if (profile.role === 'PARENT' || profile.role === 'LEGAL_GUARDIAN') return;
    let active = true;
    Promise.all([
      apiFetch<{
        levelInfo?: { level: number; rankTitle: string; progressPercent: number };
        xp?: number;
        streakDays?: number;
        bestStreakDays?: number;
        studyCoins?: number;
        achievements?: Array<{ unlocked?: boolean }>;
      }>('/api/gamification/overview').catch(() => null),
      apiFetch<{
        credits?: {
          balance?: {
            creditsRemaining?: number;
            monthlyAllowance?: number;
            cycleRenewsAt?: string;
            planKey?: string;
          };
        };
        entitlements?: {
          effectivePlanKey?: string;
          limits?: { displayName?: string };
          subscription?: { status?: string; currentPeriodEnd?: string | null };
        };
      }>('/api/ai/overview').catch(() => null),
    ]).then(([gam, ai]) => {
      if (!active) return;
      const achList = Array.isArray(gam?.achievements) ? gam.achievements : [];
      const unlockedCount = achList.filter((a) => Boolean(a.unlocked)).length;
      const planKey =
        ai?.entitlements?.effectivePlanKey || ai?.credits?.balance?.planKey || 'FREE';
      const planLabel =
        ai?.entitlements?.limits?.displayName ||
        (planKey === 'PRO' ? 'Pro' : planKey === 'PLUS' ? 'Plus' : 'Free');

      setSummary({
        loaded: true,
        xp: gam?.xp ?? profile.xp,
        level: gam?.levelInfo?.level ?? profile.level,
        rankTitle: gam?.levelInfo?.rankTitle ?? profile.rankTitle,
        progressPercent: gam?.levelInfo?.progressPercent ?? profile.levelInfo?.progressPercent ?? 0,
        streakDays: gam?.streakDays ?? profile.streakDays,
        bestStreakDays: gam?.bestStreakDays ?? profile.bestStreakDays ?? profile.streakDays,
        studyCoins: gam?.studyCoins ?? profile.studyCoins ?? 0,
        achievementsUnlocked: unlockedCount,
        achievementsTotal: achList.length,
        creditsRemaining: ai?.credits?.balance?.creditsRemaining ?? null,
        monthlyAllowance: ai?.credits?.balance?.monthlyAllowance ?? null,
        cycleRenewsAt: ai?.credits?.balance?.cycleRenewsAt ?? null,
        planName: planLabel,
        subscriptionStatus: ai?.entitlements?.subscription?.status || 'FREE',
        periodEnd: ai?.entitlements?.subscription?.currentPeriodEnd ?? null,
      });
    });
    return () => {
      active = false;
    };
  }, [profile]);

  if (!profile) return null;

  const isFamily = profile.role === 'PARENT' || profile.role === 'LEGAL_GUARDIAN';

  const switchSection = (next: ProfileSectionId) => {
    setSection(next);
    if (next === 'account') onSubTabChange?.('account');
    else if (next === 'appearance') onSubTabChange?.('appearance');
    else if (next === 'family') onSubTabChange?.('family');
    else if (next === 'connections') onSubTabChange?.('connections');
    else if (next === 'notifications') onSubTabChange?.('notifications');
    else onSubTabChange?.('support');
  };

  const toggleHelpPanel = (id: HelpSubPanel) => {
    setOpenHelpPanels((prev) => {
      const nextOpen = !prev[id];
      if (nextOpen) onSubTabChange?.(id);
      return { ...prev, [id]: nextOpen };
    });
  };

  const tabs: Array<{ id: ProfileSectionId; label: string; icon: ReactNode }> = isFamily
    ? [
        { id: 'account', label: 'Cuenta y privacidad', icon: <ShieldCheck className="w-4 h-4" /> },
        { id: 'appearance', label: 'Apariencia', icon: <Palette className="w-4 h-4" /> },
        { id: 'help', label: 'Ayuda y legal', icon: <LifeBuoy className="w-4 h-4" /> },
      ]
    : [
        { id: 'account', label: 'Cuenta y privacidad', icon: <ShieldCheck className="w-4 h-4" /> },
        { id: 'appearance', label: 'Apariencia', icon: <Palette className="w-4 h-4" /> },
        { id: 'family', label: 'Familia y tutores', icon: <ShieldCheck className="w-4 h-4 text-[var(--ms-electric)]" /> },
        { id: 'connections', label: 'Conexiones', icon: <Link2 className="w-4 h-4" /> },
        { id: 'notifications', label: 'Notificaciones', icon: <Bell className="w-4 h-4" /> },
        { id: 'help', label: 'Ayuda y legal', icon: <LifeBuoy className="w-4 h-4" /> },
      ];

  const helpSections: Array<{
    id: HelpSubPanel;
    title: string;
    subtitle: string;
    icon: ReactNode;
    accent: string;
    content: ReactNode;
  }> = [
    {
      id: 'support',
      title: 'Soporte técnico y tickets',
      subtitle: 'Abre consultas directas con el equipo y consulta el estado de tus incidencias.',
      icon: <LifeBuoy className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
      accent: 'bg-blue-500/10',
      content: <SupportView />,
    },
    {
      id: 'legal',
      title: 'Centro Legal y Privacidad',
      subtitle: 'Políticas de convivencia, privacidad, cookies, exportación de datos y normativa.',
      icon: <Scale className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
      accent: 'bg-indigo-500/10',
      content: <LegalCenterView />,
    },
    {
      id: 'recruitment',
      title: 'Postulaciones y equipo',
      subtitle: 'Formación interna, solicitudes para moderación y pruebas de acceso al equipo.',
      icon: <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
      accent: 'bg-emerald-500/10',
      content: <RecruitmentView />,
    },
  ];

  return (
    <BlurFade className="space-y-6">
      <div className="ms-surface rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <Avatar name={profile.displayName} src={profile.avatarUrl} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--ms-text)] truncate notranslate" translate="no">
                {profile.displayName}
              </h1>
              <CreatorBadge rank={profile.creatorRank} size="md" />
            </div>
            <p className="text-xs text-[var(--ms-text-muted)] truncate tabular-nums">
              <span className="notranslate" translate="no">@{profile.username || (isFamily ? 'familia' : 'estudiante')}</span>
              {isFamily ? (
                <> · Cuenta Familiar · MyStudent Family</>
              ) : (
                <>
                  {' '}· {profile.educationLevel}
                  {profile.course ? ` · ${profile.course}` : ''} · Nv. {profile.level} ({profile.xp} XP)
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => switchSection('appearance')}
            className="ms-surface-inset inline-flex items-center gap-2 rounded-[var(--ms-radius-control)] px-3.5 py-2.5 min-h-[40px] text-xs font-semibold text-[var(--ms-electric)] hover:border-[rgba(var(--ms-accent-rgb),0.45)] transition-colors"
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Personalizar tema</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="ms-surface-inset inline-flex items-center gap-2 rounded-[var(--ms-radius-control)] px-4 py-2.5 min-h-[40px] text-xs font-semibold text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.45)] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>

      {/* Resumen del Estudiante */}
      {!isFamily && (
      <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Resumen del Estudiante
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Progreso académico, economía de estudio y estado de tu plan en tiempo real.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('mystudent:navigate', { detail: { route: 'creator' } })
                )
              }
              className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[38px] text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-white/60 dark:hover:bg-slate-800/60 transition-colors"
            >
              <Award className="w-3.5 h-3.5" />
              <span>{profile.creatorRank ? 'Creator Hub' : 'Creator Program'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('mystudent:open-audio-player'))}
              className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[38px] text-xs font-semibold text-[var(--ms-text)] hover:bg-white/60 dark:hover:bg-slate-800/60 transition-colors"
            >
              <Headphones className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Música y Efectos (SFX)</span>
            </button>
            <PWAInstallButton variant="card" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {/* Nivel y XP */}
          <div className="rounded-2xl ms-surface-inset p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium">Nivel y rango</span>
              <Award className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <p className="font-display text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              Nivel {summary?.level ?? profile.level} ·{' '}
              <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">
                {summary?.rankTitle ?? profile.rankTitle}
              </span>
            </p>
            <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.max(4, summary?.progressPercent ?? 0))}%`,
                  backgroundColor: 'var(--ms-electric)',
                }}
              />
            </div>
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {summary?.xp ?? profile.xp} XP totales · {summary?.achievementsUnlocked ?? 0}/
              {summary?.achievementsTotal ?? 0} logros
            </p>
          </div>

          {/* Racha y StudyCoins */}
          <div className="rounded-2xl ms-surface-inset p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium">Racha y StudyCoins</span>
              <Flame className="w-4 h-4 text-amber-500" />
            </div>
            <p className="font-display text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {summary?.streakDays ?? profile.streakDays} días
            </p>
            <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                <Coins className="w-3.5 h-3.5" />
                {summary?.studyCoins ?? profile.studyCoins ?? 0} StudyCoins
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                ·
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Récord {summary?.bestStreakDays ?? profile.bestStreakDays ?? profile.streakDays}d
              </span>
            </div>
          </div>

          {/* Créditos MyStudent AI */}
          <div className="rounded-2xl ms-surface-inset p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium">Créditos MyStudent AI</span>
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <p className="font-display text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {summary?.creditsRemaining !== null && summary?.creditsRemaining !== undefined
                ? `${summary.creditsRemaining} / ${summary.monthlyAllowance ?? summary.creditsRemaining}`
                : 'Cargando...'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {summary?.cycleRenewsAt
                ? `Renovación: ${new Date(summary.cycleRenewsAt).toLocaleDateString('es-ES', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}`
                : 'Consultando ciclo mensual'}
            </p>
          </div>

          {/* Plan activo */}
          <div className="rounded-2xl ms-surface-inset p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium">Plan y suscripción</span>
              <Crown className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <p className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Plan {summary?.planName ?? 'Free'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {summary?.subscriptionStatus === 'ACTIVE' && summary.periodEnd
                ? `Activo hasta ${new Date(summary.periodEnd).toLocaleDateString('es-ES', {
                    day: 'numeric',
                    month: 'short',
                  })}`
                : summary?.subscriptionStatus === 'TRIALING'
                ? 'Periodo de prueba activo'
                : 'Cuenta estudiante gratuita'}
            </p>
          </div>
        </div>
      </section>
      )}

      <nav
        aria-label="Secciones de Perfil"
        className="flex items-center gap-6 overflow-x-auto border-b border-[var(--ms-border-subtle)]"
      >
        {tabs.map((t) => {
          const active = section === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => switchSection(t.id)}
              className={`relative inline-flex items-center gap-2 py-3 min-h-[44px] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'text-[var(--ms-text)]'
                  : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
              {active && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--ms-electric)] rounded-full" />
              )}
            </button>
          );
        })}
      </nav>

      {section === 'account' && (
        <div className="space-y-6">
          <ProfileSettingsModal embedded hideTabs initialTab="profile" />
          <ProfileSettingsModal embedded hideTabs initialTab="privacy" />
        </div>
      )}

      {section === 'appearance' && <AppearanceSettingsPanel />}

      {section === 'family' && !isFamily && <StudentFamilySettingsView />}

      {section === 'connections' && !isFamily && <IntegrationsPanel />}

      {section === 'notifications' && !isFamily && (
        <div className="ms-surface rounded-[var(--ms-radius-card)] p-5 sm:p-6">
          <NotificationPreferencesPanel />
        </div>
      )}

      {section === 'help' && (
        <div className="space-y-4">
          {helpSections.map((item) => {
            const isOpen = openHelpPanels[item.id];
            return (
              <section key={item.id} className="ms-surface rounded-3xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleHelpPanel(item.id)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-white/40 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className={`w-10 h-10 rounded-2xl ${item.accent} flex items-center justify-center shrink-0`}>
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                        {item.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <span className="ms-surface-inset w-9 h-9 rounded-xl flex items-center justify-center text-[var(--ms-text-muted)] shrink-0">
                    {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </span>
                </button>
                {isOpen && (
                  <div className="px-5 pb-5 pt-2 border-t border-slate-200/60 dark:border-slate-800/70">
                    <Suspense
                      fallback={<LoadingState rows={3} variant="workspace" label={`Cargando ${item.title}...`} />}
                    >
                      {item.content}
                    </Suspense>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </BlurFade>
  );
}
