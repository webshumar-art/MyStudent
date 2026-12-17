/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy, useCallback, useEffect, useState } from 'react';

const Analytics = () => null;
const SpeedInsights = () => null;
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Download,
  ExternalLink,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { I18nProvider } from './contexts/I18nContext.tsx';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { ToastProvider, useToast } from './contexts/ToastContext.tsx';
import { VoiceCallProvider } from './contexts/VoiceCallContext.tsx';
import { GlobalAudioProvider } from './contexts/GlobalAudioContext.tsx';
import { GlobalRealtimeProvider, useGlobalRealtime } from './contexts/GlobalRealtimeContext.tsx';
import { SeasonalAmbientOverlay } from './components/theme/SeasonalAmbientOverlay.tsx';
import { LoadingState } from './components/ui/LoadingState.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { GlobalAlertModal } from './components/modals/GlobalAlertModal.tsx';
import { ScreenShareRequestOverlay } from './components/modals/ScreenShareRequestOverlay.tsx';
import { GlobalModal } from './components/ui/GlobalModalSystem.tsx';
import { LandingView } from './modules/landing/LandingView.tsx';
import { AuthView } from './modules/auth/AuthView.tsx';
import { OnboardingView } from './modules/auth/OnboardingView.tsx';
import { DashboardView } from './modules/dashboard/DashboardView.tsx';
import { CookieConsentBanner } from './components/legal/CookieConsentBanner.tsx';
import { FloatingVoiceWidget } from './components/voice/FloatingVoiceWidget.tsx';
import { VoiceProvider } from './voice/VoiceProvider.tsx';
import { VoiceOverlay } from './voice/VoiceOverlay.tsx';
import { GlobalAudioPlayer } from './components/audio/GlobalAudioPlayer.tsx';
import { OfflineIndicator } from './components/pwa/OfflineIndicator.tsx';
import { ExamFollowUpPrompt } from './modules/academic/ExamFollowUpPrompt.tsx';
import { GlobalActivityProvider } from './services/activityPersistence/GlobalActivityManager.tsx';
import { apiFetch } from './lib/api.ts';
import { getPublicRuntimeConfig, type PublicRuntimeConfig } from './lib/supabase.ts';
import {
  buildPathForTarget,
  normalizeRouteTarget,
  parsePathnameToTarget,
} from './lib/routing.ts';
import type { AnyAppRoute, AppRoute } from './types/mystudent.ts';
import type { AIToolTab } from './modules/ai/types.ts';

const StudyHubView = lazy(() =>
  import('./modules/study/StudyHubView.tsx').then((m) => ({ default: m.StudyHubView }))
);
const CommunityHubView = lazy(() =>
  import('./modules/community/CommunityHubView.tsx').then((m) => ({
    default: m.CommunityHubView,
  }))
);
const ProfileHubView = lazy(() =>
  import('./modules/profile/ProfileHubView.tsx').then((m) => ({ default: m.ProfileHubView }))
);
const AIWorkspaceView = lazy(() =>
  import('./modules/ai/AIWorkspaceView.tsx').then((m) => ({ default: m.AIWorkspaceView }))
);
const AdminView = lazy(() =>
  import('./modules/admin/AdminView.tsx').then((m) => ({ default: m.AdminView }))
);
const CalendarHubView = lazy(() =>
  import('./modules/calendar/CalendarHubView.tsx').then((m) => ({ default: m.CalendarHubView }))
);
const HideAndSeekView = lazy(() =>
  import('./modules/games/hideAndSeek/HideAndSeekView.tsx').then((m) => ({
    default: m.HideAndSeekView,
  }))
);
const PartyHubView = lazy(() =>
  import('./modules/party/PartyHubView.tsx').then((m) => ({
    default: m.PartyHubView,
  }))
);
const CreatorProgramPage = lazy(() =>
  import('./modules/creator/CreatorProgramPage.tsx').then((m) => ({
    default: m.CreatorProgramPage,
  }))
);
const FamilyPortalView = lazy(() =>
  import('./modules/family/FamilyPortalView.tsx').then((m) => ({
    default: m.FamilyPortalView,
  }))
);
const MoreHubView = lazy(() =>
  import('./modules/more/MoreHubView.tsx').then((m) => ({
    default: m.MoreHubView,
  }))
);
const QuizArenaHubView = lazy(() =>
  import('./modules/quiz-arena/QuizArenaHubView.tsx').then((m) => ({
    default: m.QuizArenaHubView,
  }))
);
const SeasonsView = lazy(() =>
  import('./modules/seasons/SeasonsView.tsx').then((m) => ({
    default: m.SeasonsView,
  }))
);
const MissionsView = lazy(() =>
  import('./modules/missions/MissionsView.tsx').then((m) => ({
    default: m.MissionsView,
  }))
);
const PortfolioView = lazy(() =>
  import('./modules/portfolio/PortfolioView.tsx').then((m) => ({
    default: m.PortfolioView,
  }))
);
const ResourceExchangeView = lazy(() =>
  import('./modules/resourceExchange/ResourceExchangeView.tsx').then((m) => ({
    default: m.ResourceExchangeView,
  }))
);


const PENDING_INVITE_KEY = 'mystudent_pending_invite';
const PENDING_FAMILY_INVITE_KEY = 'mystudent_pending_family_invite';
const PENDING_SHARE_KEY = 'mystudent_pending_share';
const PENDING_ROOM_CODE_KEY = 'mystudent_pending_room_code';
const PENDING_ROOM_ID_KEY = 'mystudent_pending_room_id';
const PENDING_CREATOR_INVITE_KEY = 'mystudent_pending_creator_invite';
const PENDING_CREATOR_PROMO_KEY = 'mystudent_pending_creator_promo';

interface ResolvedSharedPayload {
  resourceType: 'NOTE' | 'CLASS' | 'GROUP' | 'EVENT' | 'INVITATION';
  permission: 'READ_ONLY' | 'DOWNLOAD';
  resource: Record<string, unknown>;
}

function captureDeepLinkParams(): {
  invite: string | null;
  familyInvite: string | null;
  creatorPromo: string | null;
  creatorPromoSourcePath: string;
  creatorInvite: string | null;
  share: string | null;
  roomCode: string | null;
  roomId: string | null;
  quizJoinCode: string | null;
  portfolioUser: string | null;
  portfolioToken: string | null;
  authMode: 'login' | 'register' | null;
  initialRoute: AppRoute;
  initialSubTab?: string;
} {
  try {
    const url = new URL(window.location.href);
    const initialPath = url.pathname;
    const routeParam = url.searchParams.get('route');
    let invite =
      url.searchParams.get('invite') ||
      url.searchParams.get('ref') ||
      sessionStorage.getItem(PENDING_INVITE_KEY);
    let familyInvite =
      url.searchParams.get('family_invite') ||
      sessionStorage.getItem(PENDING_FAMILY_INVITE_KEY);
    let creatorPromo =
      url.searchParams.get('creator') ||
      sessionStorage.getItem(PENDING_CREATOR_PROMO_KEY);
    let creatorInvite =
      url.searchParams.get('creator_invite') ||
      sessionStorage.getItem(PENDING_CREATOR_INVITE_KEY);
    let share = url.searchParams.get('share') || sessionStorage.getItem(PENDING_SHARE_KEY);
    const isQuizRoute =
      routeParam === 'quiz_arena' ||
      routeParam === 'quiz-arena' ||
      url.pathname.startsWith('/quiz-arena') ||
      url.searchParams.has('join');
    const isPortfolioRoute =
      routeParam === 'portfolio' ||
      url.pathname.startsWith('/portfolio');
    const quizJoinCode = isQuizRoute
      ? (url.searchParams.get('join') || url.searchParams.get('code') || null)
      : null;
    const portfolioUser = isPortfolioRoute ? url.searchParams.get('user') : null;
    const portfolioToken = isPortfolioRoute ? url.searchParams.get('token') : null;
    let roomCode = !isQuizRoute
      ? url.searchParams.get('roomCode') ||
        url.searchParams.get('code') ||
        sessionStorage.getItem(PENDING_ROOM_CODE_KEY)
      : sessionStorage.getItem(PENDING_ROOM_CODE_KEY);
    let roomId = url.searchParams.get('room') || sessionStorage.getItem(PENDING_ROOM_ID_KEY);
    const authParam = url.searchParams.get('auth');
    const authMode =
      authParam === 'login' || authParam === 'register' ? authParam : null;

    if (url.pathname.startsWith('/family-invite/')) {
      const seg = url.pathname.replace('/family-invite/', '').split('/')[0];
      if (seg) familyInvite = decodeURIComponent(seg);
    } else if (url.pathname.startsWith('/invite/')) {
      const seg = url.pathname.replace('/invite/', '').split('/')[0];
      if (seg) invite = decodeURIComponent(seg);
    } else if (url.pathname.startsWith('/c/')) {
      const seg = url.pathname.replace('/c/', '').split('/')[0];
      if (seg) creatorPromo = decodeURIComponent(seg);
    } else if (url.pathname.startsWith('/creator-invite/')) {
      const seg = url.pathname.replace('/creator-invite/', '').split('/')[0];
      if (seg) creatorInvite = decodeURIComponent(seg);
    } else if (url.pathname.startsWith('/share/')) {
      const seg = url.pathname.replace('/share/', '').split('/')[0];
      if (seg) share = decodeURIComponent(seg);
    } else if (url.pathname.startsWith('/study-rooms/')) {
      const seg = url.pathname.replace('/study-rooms/', '').split('/')[0];
      if (seg) roomId = decodeURIComponent(seg);
    }

    if (creatorPromo) {
      sessionStorage.setItem(PENDING_CREATOR_PROMO_KEY, creatorPromo);
      if (!invite) invite = creatorPromo;
    }
    if (creatorInvite) sessionStorage.setItem(PENDING_CREATOR_INVITE_KEY, creatorInvite);
    if (invite) sessionStorage.setItem(PENDING_INVITE_KEY, invite);
    if (familyInvite) sessionStorage.setItem(PENDING_FAMILY_INVITE_KEY, familyInvite);
    if (share) sessionStorage.setItem(PENDING_SHARE_KEY, share);
    if (roomCode) sessionStorage.setItem(PENDING_ROOM_CODE_KEY, roomCode);
    if (roomId) sessionStorage.setItem(PENDING_ROOM_ID_KEY, roomId);

    const hasCreatorInviteLink =
      url.searchParams.has('creator_invite') || url.pathname.startsWith('/creator-invite/');
    const hasFamilyInviteLink =
      url.searchParams.has('family_invite') || url.pathname.startsWith('/family-invite/');

    const hasTokenDeepLink =
      url.searchParams.has('invite') ||
      url.searchParams.has('family_invite') ||
      url.searchParams.has('ref') ||
      url.searchParams.has('creator') ||
      url.searchParams.has('creator_invite') ||
      url.searchParams.has('share') ||
      url.searchParams.has('roomCode') ||
      url.searchParams.has('code') ||
      url.searchParams.has('join') ||
      url.searchParams.has('route') ||
      url.searchParams.has('room') ||
      url.searchParams.has('auth') ||
      url.pathname.startsWith('/invite/') ||
      url.pathname.startsWith('/family-invite/') ||
      url.pathname.startsWith('/c/') ||
      url.pathname.startsWith('/creator-invite/') ||
      url.pathname.startsWith('/share/') ||
      url.pathname.startsWith('/study-rooms/');

    if (hasTokenDeepLink) {
      window.history.replaceState(
        {},
        document.title,
        isQuizRoute
          ? '/quiz-arena'
          : isPortfolioRoute
          ? '/portfolio'
          : roomCode || roomId
          ? '/estudio/study-rooms'
          : hasCreatorInviteLink
          ? '/creator'
          : hasFamilyInviteLink
          ? '/family'
          : '/'
      );
    }

    if (hasFamilyInviteLink) {
      return {
        invite,
        familyInvite,
        creatorPromo: creatorPromo || url.searchParams.get('ref'),
        creatorPromoSourcePath: initialPath,
        creatorInvite,
        share,
        roomCode,
        roomId,
        quizJoinCode: null,
        portfolioUser: null,
        portfolioToken: null,
        authMode: authMode || 'register',
        initialRoute: 'family',
        initialSubTab: 'overview',
      };
    }

    if (isQuizRoute) {
      return {
        invite,
        familyInvite,
        creatorPromo: creatorPromo || url.searchParams.get('ref'),
        creatorPromoSourcePath: initialPath,
        creatorInvite,
        share,
        roomCode,
        roomId,
        quizJoinCode,
        portfolioUser: null,
        portfolioToken: null,
        authMode,
        initialRoute: 'quiz_arena',
      };
    }

    if (isPortfolioRoute) {
      return {
        invite,
        familyInvite,
        creatorPromo: creatorPromo || url.searchParams.get('ref'),
        creatorPromoSourcePath: initialPath,
        creatorInvite,
        share,
        roomCode,
        roomId,
        quizJoinCode: null,
        portfolioUser,
        portfolioToken,
        authMode,
        initialRoute: 'portfolio',
      };
    }

    if (roomCode || roomId) {
      return {
        invite,
        familyInvite,
        creatorPromo: creatorPromo || url.searchParams.get('ref'),
        creatorPromoSourcePath: initialPath,
        creatorInvite,
        share,
        roomCode,
        roomId,
        quizJoinCode: null,
        portfolioUser: null,
        portfolioToken: null,
        authMode,
        initialRoute: 'study',
        initialSubTab: 'study_rooms',
      };
    }

    if (hasCreatorInviteLink) {
      return {
        invite,
        familyInvite,
        creatorPromo: creatorPromo || url.searchParams.get('ref'),
        creatorPromoSourcePath: initialPath,
        creatorInvite,
        share,
        roomCode,
        roomId,
        quizJoinCode: null,
        portfolioUser: null,
        portfolioToken: null,
        authMode,
        initialRoute: 'creator',
      };
    }

    const parsed = routeParam
      ? normalizeRouteTarget(routeParam, undefined, 'ADMIN')
      : parsePathnameToTarget(url.pathname, 'ADMIN');
    return {
      invite,
      familyInvite,
      creatorPromo: creatorPromo || url.searchParams.get('ref'),
      creatorPromoSourcePath: initialPath,
      creatorInvite,
      share,
      roomCode,
      roomId,
      quizJoinCode: null,
      portfolioUser: null,
      portfolioToken: null,
      authMode,
      initialRoute: parsed.route,
      initialSubTab: parsed.subTab,
    };
  } catch {
    return {
      invite: null,
      familyInvite: null,
      creatorPromo: null,
      creatorPromoSourcePath: '/',
      creatorInvite: null,
      share: null,
      roomCode: null,
      roomId: null,
      quizJoinCode: null,
      portfolioUser: null,
      portfolioToken: null,
      authMode: null,
      initialRoute: 'dashboard',
    };
  }
}

function AppContent() {
  const {
    supabaseUser,
    passwordRecoveryMode,
    profile,
    loading,
    suspendedError,
    authError,
    refreshProfile,
    logout,
  } = useAuth();
  const { showToast } = useToast();
  const { reportNavigationState } = useGlobalRealtime();

  const [initialDeepLink] = useState(() => captureDeepLinkParams());
  const [pendingInvite, setPendingInvite] = useState<string | null>(initialDeepLink.invite);
  const [pendingFamilyInvite, setPendingFamilyInvite] = useState<string | null>(
    initialDeepLink.familyInvite
  );
  const [pendingCreatorInvite, setPendingCreatorInvite] = useState<string | null>(
    initialDeepLink.creatorInvite
  );
  const [pendingShare, setPendingShare] = useState<string | null>(initialDeepLink.share);
  const [pendingRoomCode, setPendingRoomCode] = useState<string | null>(initialDeepLink.roomCode);
  const [pendingRoomId, setPendingRoomId] = useState<string | null>(initialDeepLink.roomId);
  const [pendingQuizJoinCode, setPendingQuizJoinCode] = useState<string | null>(
    initialDeepLink.quizJoinCode
  );
  const [pendingPortfolioUser, setPendingPortfolioUser] = useState<string | null>(
    initialDeepLink.portfolioUser
  );
  const [pendingPortfolioToken, setPendingPortfolioToken] = useState<string | null>(
    initialDeepLink.portfolioToken
  );
  const [showAuthScreen, setShowAuthScreen] = useState<boolean>(
    Boolean(initialDeepLink.authMode)
  );
  const [authScreenMode, setAuthScreenMode] = useState<'login' | 'register'>(
    initialDeepLink.authMode || 'login'
  );

  const [sharedModal, setSharedModal] = useState<ResolvedSharedPayload | null>(null);
  const [acceptingSharedInvite, setAcceptingSharedInvite] = useState(false);

  const [route, setRoute] = useState<AppRoute>(initialDeepLink.initialRoute);
  const [activeSubTab, setActiveSubTab] = useState<string | undefined>(
    initialDeepLink.initialSubTab
  );
  const [aiLaunchState, setAiLaunchState] = useState<{
    tool?: AIToolTab;
    prompt?: string;
    subjectId?: string | null;
    noteId?: string | null;
    key: number;
  } | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [runtimeConfig, setRuntimeConfig] = useState<PublicRuntimeConfig | null>(null);
  const [maintenanceInfo, setMaintenanceInfo] = useState<{
    active: boolean;
    message: string;
  }>({ active: false, message: '' });

  const navigateTo = useCallback(
    (rawRoute: AnyAppRoute | string, rawSubTab?: string, opts?: { replace?: boolean }) => {
      const target = normalizeRouteTarget(rawRoute, rawSubTab, profile?.role);
      setRoute(target.route);
      setActiveSubTab(target.subTab);

      try {
        const nextPath = buildPathForTarget(target.route, target.subTab);
        if (window.location.pathname !== nextPath) {
          if (opts?.replace) {
            window.history.replaceState(target, document.title, nextPath);
          } else {
            window.history.pushState(target, document.title, nextPath);
          }
        }
      } catch {
        // ignore history API issues in restricted contexts
      }
    },
    [profile?.role]
  );

  // Enforce RBAC and canonical URL on profile load / change
  useEffect(() => {
    if (!profile) return;
    const verified = normalizeRouteTarget(route, activeSubTab, profile.role);
    if (verified.route === 'admin' && verified.subTab === 'analytics') {
      const isAdminOrSuper = profile.role === 'ADMIN' || profile.role === 'SUPERADMIN';
      if (!isAdminOrSuper) {
        navigateTo('admin', undefined, { replace: true });
        return;
      }
    }
    if (verified.route !== route || verified.subTab !== activeSubTab) {
      navigateTo(verified.route, verified.subTab, { replace: true });
    }
  }, [profile, route, activeSubTab, navigateTo]);

  // Report current route & subTab to global live presence radar
  useEffect(() => {
    if (!profile?.onboardingCompleted) return;
    reportNavigationState(route, activeSubTab);
  }, [profile?.onboardingCompleted, route, activeSubTab, reportNavigationState]);

  // Browser Back / Forward navigation support
  useEffect(() => {
    const onPopState = () => {
      const parsed = parsePathnameToTarget(window.location.pathname, profile?.role);
      setRoute(parsed.route);
      setActiveSubTab(parsed.subTab);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [profile?.role]);

  useEffect(() => {
    const applyConfig = (cfg: PublicRuntimeConfig | null) => {
      if (!cfg) return;
      setRuntimeConfig(cfg);
      if (cfg.platformName) {
        document.title = cfg.platformName;
      }
      setMaintenanceInfo({
        active: Boolean(cfg.maintenanceMode),
        message:
          cfg.maintenanceMessage ||
          'La plataforma se encuentra en mantenimiento programado.',
      });
    };

    void getPublicRuntimeConfig().then(applyConfig).catch(() => {});

    const onConfigUpdated = (evt: Event) => {
      const custom = evt as CustomEvent<PublicRuntimeConfig>;
      if (custom.detail) applyConfig(custom.detail);
    };
    window.addEventListener('mystudent:config-updated', onConfigUpdated as EventListener);
    return () =>
      window.removeEventListener('mystudent:config-updated', onConfigUpdated as EventListener);
  }, []);

  // Record anonymized Creator promo visit once on mount if deep-linked via /c/:code or ?creator=
  useEffect(() => {
    const code = initialDeepLink.creatorPromo;
    if (!code) return;
    fetch('/api/creator/promo/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        sourcePath: initialDeepLink.creatorPromoSourcePath || '/',
      }),
    }).catch(() => {});
  }, [initialDeepLink.creatorPromo, initialDeepLink.creatorPromoSourcePath]);

  // Process pending invitation once authenticated & onboarded
  useEffect(() => {
    if (!supabaseUser || !profile?.onboardingCompleted || !pendingInvite) return;
    let active = true;
    const code = pendingInvite;
    setPendingInvite(null);
    try {
      sessionStorage.removeItem(PENDING_INVITE_KEY);
      sessionStorage.removeItem(PENDING_CREATOR_PROMO_KEY);
    } catch {
      // ignore
    }

    apiFetch<{
      ok: boolean;
      inviteType?: string;
      targetName?: string | null;
      alreadyMember?: boolean;
      routeHint?: AnyAppRoute;
      message?: string;
    }>('/api/growth/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({ code }),
    })
      .then((res) => {
        if (!active) return;
        showToast(
          res.message ||
            (res.targetName
              ? `Invitación aceptada: ${res.targetName}`
              : 'Invitación procesada correctamente.'),
          'success'
        );
        if (res.routeHint) {
          navigateTo(res.routeHint);
        }
      })
      .catch((err) => {
        if (!active) return;
        showToast(
          err instanceof Error ? err.message : 'No se pudo procesar la invitación.',
          'error'
        );
      });

    return () => {
      active = false;
    };
  }, [supabaseUser, profile?.onboardingCompleted, pendingInvite, showToast, navigateTo]);

  // Process pending shared content link once authenticated & onboarded
  useEffect(() => {
    if (!supabaseUser || !profile?.onboardingCompleted || !pendingShare) return;
    let active = true;
    const token = pendingShare;
    setPendingShare(null);
    try {
      sessionStorage.removeItem(PENDING_SHARE_KEY);
    } catch {
      // ignore
    }

    apiFetch<ResolvedSharedPayload>(`/api/growth/share/${encodeURIComponent(token)}`)
      .then((data) => {
        if (!active) return;
        setSharedModal(data);
      })
      .catch((err) => {
        if (!active) return;
        showToast(
          err instanceof Error ? err.message : 'No se pudo abrir el enlace compartido.',
          'error'
        );
      });

    return () => {
      active = false;
    };
  }, [supabaseUser, profile?.onboardingCompleted, pendingShare, showToast]);

  useEffect(() => {
    const handleNavigate = (evt: Event) => {
      const custom = evt as CustomEvent<
        | AnyAppRoute
        | {
            route: AnyAppRoute;
            subTab?: string;
            roomId?: string;
            aiTool?: AIToolTab;
            aiPrompt?: string;
            subjectId?: string | null;
            aiNoteId?: string | null;
          }
      >;
      if (!custom.detail) return;
      if (typeof custom.detail === 'string') {
        navigateTo(custom.detail);
        return;
      }
      if (custom.detail.roomId) {
        setPendingRoomId(custom.detail.roomId);
      }
      if (custom.detail.route === 'ai') {
        setAiLaunchState({
          tool: custom.detail.aiTool,
          prompt: custom.detail.aiPrompt,
          subjectId: custom.detail.subjectId ?? null,
          noteId: custom.detail.aiNoteId ?? null,
          key: Date.now(),
        });
      }
      navigateTo(custom.detail.route, custom.detail.subTab);
    };
    window.addEventListener('mystudent:navigate', handleNavigate as EventListener);
    return () => window.removeEventListener('mystudent:navigate', handleNavigate as EventListener);
  }, [navigateTo]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <LoadingState rows={3} label="Iniciando MyStudent" />
        </div>
      </div>
    );
  }

  if (passwordRecoveryMode) {
    return <AuthView forceRecoveryMode />;
  }

  if (suspendedError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full ms-spotlight-glass rounded-3xl border border-red-200/80 dark:border-red-900 p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Cuenta restringida
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {authError ||
              'Tu cuenta ha sido suspendida o bloqueada temporalmente por moderación o administración.'}
          </p>
          <button
            type="button"
            onClick={logout}
            className="liquid-btn-primary rounded-xl px-4 py-2.5 text-xs font-semibold"
          >
            Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  if (!supabaseUser) {
    if (showAuthScreen) {
      return (
        <AuthView
          initialMode={authScreenMode}
          pendingInviteCode={pendingInvite}
          runtimeConfig={runtimeConfig}
          onBackToLanding={() => setShowAuthScreen(false)}
        />
      );
    }
    return (
      <LandingView
        pendingInviteCode={pendingInvite}
        runtimeConfig={runtimeConfig}
        onOpenAuth={(mode) => {
          setAuthScreenMode(mode);
          setShowAuthScreen(true);
        }}
      />
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full ms-spotlight-glass rounded-3xl p-6 text-center space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {authError || 'No se pudo sincronizar tu perfil con el servidor.'}
          </p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={refreshProfile}
              className="liquid-btn-primary rounded-xl px-4 py-2.5 text-xs font-semibold"
            >
              Reintentar
            </button>
            <button
              type="button"
              onClick={logout}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Salir
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!profile.onboardingCompleted) {
    return <OnboardingView />;
  }

  const handleAcceptInviteFromShared = async (token: string) => {
    setAcceptingSharedInvite(true);
    try {
      const res = await apiFetch<{ message?: string; routeHint?: AnyAppRoute }>(
        '/api/growth/invitations/accept',
        {
          method: 'POST',
          body: JSON.stringify({ code: token }),
        }
      );
      showToast(res.message || 'Invitación aceptada.', 'success');
      setSharedModal(null);
      if (res.routeHint) navigateTo(res.routeHint);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo aceptar la invitación.', 'error');
    } finally {
      setAcceptingSharedInvite(false);
    }
  };

  const isFamilyAccount = profile.role === 'PARENT' || profile.role === 'LEGAL_GUARDIAN';
  const canViewAnalytics = profile.role === 'ADMIN' || profile.role === 'SUPERADMIN';
  const canViewAdmin = canViewAnalytics || profile.role === 'MODERATOR';

  const modulesEnabled = runtimeConfig?.modulesEnabled || {};
  const banner = runtimeConfig?.globalBanner;

  const isRouteDisabled =
    (route === 'party' && modulesEnabled.party === false) ||
    (route === 'games' && modulesEnabled.hideAndSeek === false) ||
    (route === 'ai' && modulesEnabled.ai === false) ||
    (route === 'study' &&
      modulesEnabled.academic === false &&
      modulesEnabled.study === false &&
      modulesEnabled.studyRooms === false &&
      modulesEnabled.academy === false &&
      modulesEnabled.gamification === false &&
      modulesEnabled.sanctuary3d === false) ||
    (route === 'community' &&
      modulesEnabled.social === false &&
      modulesEnabled.classes === false &&
      modulesEnabled.messages === false) ||
    (route === 'calendar' &&
      modulesEnabled.schedule === false &&
      modulesEnabled.reminders === false &&
      modulesEnabled.academic === false);

  const bannerToneClass =
    banner?.tone === 'danger'
      ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-100'
      : banner?.tone === 'warning'
      ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 text-amber-900 dark:text-amber-100'
      : banner?.tone === 'success'
      ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-100'
      : 'border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/35 text-blue-900 dark:text-blue-100';

  return (
    <VoiceProvider currentRoute={route} currentSubTab={activeSubTab}>
      <GlobalActivityProvider
        currentRoute={route}
        onNavigate={(nextRoute, nextSubTab, opts) => {
          if (opts?.roomId) {
            setPendingRoomId(opts.roomId);
          }
          navigateTo(nextRoute, nextSubTab);
        }}
      >
      <div id="mystudent-app-root">
        <AppShell
        currentRoute={route}
        activeSubTab={activeSubTab}
        onNavigate={navigateTo}
        platformName={runtimeConfig?.platformName}
        modulesEnabled={modulesEnabled}
      >
        {maintenanceInfo.active && (
          <div className="mb-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex items-center gap-3 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>{maintenanceInfo.message}</span>
          </div>
        )}
        {banner?.enabled && (banner.title || banner.message) && (
          <div className={`mb-6 rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${bannerToneClass}`}>
            <div className="space-y-0.5">
              {banner.title && <p className="font-semibold">{banner.title}</p>}
              {banner.message && <p className="opacity-90">{banner.message}</p>}
            </div>
            {banner.linkUrl && (
              banner.linkUrl.startsWith('/') ? (
                <button
                  type="button"
                  onClick={() => {
                    const parsed = parsePathnameToTarget(banner.linkUrl, profile.role);
                    navigateTo(parsed.route, parsed.subTab);
                  }}
                  className="rounded-lg bg-slate-900/90 dark:bg-white/15 px-3 py-1.5 font-semibold text-white shrink-0"
                >
                  {banner.linkLabel || 'Ver más'}
                </button>
              ) : (
                <a
                  href={banner.linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg bg-slate-900/90 dark:bg-white/15 px-3 py-1.5 font-semibold text-white shrink-0 inline-flex items-center gap-1"
                >
                  <span>{banner.linkLabel || 'Abrir enlace'}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )
            )}
          </div>
        )}
        {isRouteDisabled ? (
          <div className="rounded-[var(--ms-radius-card)] ms-surface p-8 text-center space-y-3">
            <AlertTriangle className="w-7 h-7 text-amber-500 mx-auto" />
            <h2 className="font-display text-lg font-bold text-[var(--ms-text)]">
              Módulo desactivado temporalmente
            </h2>
            <p className="text-xs text-[var(--ms-text-muted)]">
              La administración ha deshabilitado esta sección temporalmente.
            </p>
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold text-white"
            >
              Volver al inicio
            </button>
          </div>
        ) : (
          <>
            {route === 'dashboard' && <DashboardView onNavigate={navigateTo} />}
            <Suspense fallback={<LoadingState rows={4} variant="workspace" label="Cargando módulo..." />}>
              {route === 'party' && <PartyHubView initialRoomId={pendingRoomId || undefined} />}
              {route === 'games' && <HideAndSeekView />}

              {route === 'study' && (
                <StudyHubView
                  activeSubTab={activeSubTab}
                  modulesEnabled={modulesEnabled}
                  onSubTabChange={(sub) => navigateTo('study', sub)}
                  initialRoomId={pendingRoomId}
                  initialJoinCode={pendingRoomCode}
                  onConsumedDeepLink={() => {
                    setPendingRoomId(null);
                    setPendingRoomCode(null);
                    try {
                      sessionStorage.removeItem(PENDING_ROOM_CODE_KEY);
                      sessionStorage.removeItem(PENDING_ROOM_ID_KEY);
                    } catch {
                      // ignore
                    }
                  }}
                />
              )}

              {route === 'ai' && (
                <AIWorkspaceView
                  key={aiLaunchState?.key || 'ai-default'}
                  initialTool={aiLaunchState?.tool}
                  initialPrompt={aiLaunchState?.prompt}
                  initialSubjectId={aiLaunchState?.subjectId}
                  initialNoteId={aiLaunchState?.noteId}
                />
              )}

              {route === 'community' && (
                <CommunityHubView
                  activeSubTab={activeSubTab}
                  modulesEnabled={modulesEnabled}
                  initialConversationId={activeConversationId}
                  onSubTabChange={(sub) => navigateTo('community', sub)}
                  onOpenConversation={(convId) => {
                    setActiveConversationId(convId);
                    navigateTo('community', 'messages');
                  }}
                />
              )}

              {route === 'calendar' && (
                <CalendarHubView
                  activeSubTab={activeSubTab}
                  modulesEnabled={modulesEnabled}
                  onSubTabChange={(sub) => navigateTo('calendar', sub)}
                />
              )}

              {route === 'profile' && (
                <ProfileHubView
                  activeSubTab={activeSubTab}
                  onSubTabChange={(sub) => navigateTo('profile', sub)}
                />
              )}

              {route === 'creator' && (
                <CreatorProgramPage
                  pendingCreatorInvite={pendingCreatorInvite}
                  onConsumedInvite={() => {
                    setPendingCreatorInvite(null);
                    try {
                      sessionStorage.removeItem(PENDING_CREATOR_INVITE_KEY);
                    } catch {
                      // ignore
                    }
                  }}
                />
              )}

              {route === 'family' && (
                <FamilyPortalView
                  activeSubTab={activeSubTab}
                  onSubTabChange={(sub) => navigateTo('family', sub)}
                  onNavigate={navigateTo}
                  pendingFamilyInvite={pendingFamilyInvite}
                  onConsumedFamilyInvite={() => {
                    setPendingFamilyInvite(null);
                    try {
                      sessionStorage.removeItem(PENDING_FAMILY_INVITE_KEY);
                    } catch {
                      // ignore
                    }
                  }}
                />
              )}

              {route === 'more' && (
                <MoreHubView onNavigate={navigateTo} modulesEnabled={modulesEnabled} />
              )}

              {route === 'quiz_arena' && (
                <QuizArenaHubView
                  initialRoomId={pendingRoomId}
                  initialJoinCode={pendingQuizJoinCode}
                  onConsumedDeepLink={() => {
                    setPendingRoomId(null);
                    setPendingQuizJoinCode(null);
                  }}
                />
              )}

              {route === 'seasons' && (
                <SeasonsView />
              )}

              {route === 'missions' && (
                <MissionsView />
              )}

              {route === 'portfolio' && (
                <PortfolioView
                  initialUserId={pendingPortfolioUser}
                  initialToken={pendingPortfolioToken}
                  onConsumedDeepLink={() => {
                    setPendingPortfolioUser(null);
                    setPendingPortfolioToken(null);
                  }}
                />
              )}

              {route === 'resource_exchange' && (
                <ResourceExchangeView />
              )}

              {route === 'admin' && canViewAdmin && (
                <AdminView
                  initialTab={
                    activeSubTab === 'analytics' && canViewAnalytics ? 'analytics' : 'overview'
                  }
                />
              )}
            </Suspense>
          </>
        )}
      </AppShell>

      <GlobalModal
        open={Boolean(sharedModal)}
        onClose={() => setSharedModal(null)}
        maxWidthClass="max-w-lg"
        eyebrow={sharedModal ? `Contenido compartido · ${sharedModal.resourceType}` : undefined}
        title={
          sharedModal
            ? String(
                sharedModal.resource.title ||
                  sharedModal.resource.name ||
                  sharedModal.resource.targetName ||
                  'Recurso compartido'
              )
            : ''
        }
        icon={
          sharedModal?.resourceType === 'NOTE' ? (
            <BookOpen className="w-5 h-5" />
          ) : sharedModal?.resourceType === 'EVENT' ? (
            <Calendar className="w-5 h-5" />
          ) : (
            <Users className="w-5 h-5" />
          )
        }
      >
        {sharedModal && (
          <div className="space-y-4">
            {sharedModal.resourceType === 'NOTE' && (
              <div className="space-y-3">
                {Boolean(sharedModal.resource.subjectName) && (
                  <p className="text-xs text-[var(--ms-text-muted)]">
                    Asignatura: <strong>{String(sharedModal.resource.subjectName)}</strong>
                  </p>
                )}
                <div className="max-h-60 overflow-y-auto rounded-2xl ms-surface-inset p-4 text-sm text-[var(--ms-text)] whitespace-pre-wrap">
                  {String(sharedModal.resource.content || 'Sin contenido de texto.')}
                </div>
                {sharedModal.permission === 'DOWNLOAD' && sharedModal.resource.attachmentUrl ? (
                  <a
                    href={String(sharedModal.resource.attachmentUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="liquid-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      Descargar {String(sharedModal.resource.attachmentName || 'archivo adjunto')}
                    </span>
                  </a>
                ) : (
                  <p className="text-xs text-[var(--ms-text-muted)]">
                    Permiso configurado por el autor: solo lectura.
                  </p>
                )}
              </div>
            )}

            {sharedModal.resourceType === 'EVENT' && (
              <div className="space-y-2 text-sm text-[var(--ms-text-muted)]">
                <p>{String(sharedModal.resource.description || '')}</p>
                {Boolean(sharedModal.resource.startsAt) && (
                  <p className="text-xs font-mono text-[var(--ms-text-muted)] tabular-nums">
                    Inicio: {new Date(String(sharedModal.resource.startsAt)).toLocaleString('es-ES')}
                  </p>
                )}
                {Boolean(sharedModal.resource.location) && (
                  <p className="text-xs text-[var(--ms-text-muted)]">
                    Ubicación: {String(sharedModal.resource.location)}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSharedModal(null);
                    navigateTo('community', 'social');
                  }}
                  className="liquid-btn-primary mt-2 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Ver en Comunidad</span>
                </button>
              </div>
            )}

            {(sharedModal.resourceType === 'CLASS' || sharedModal.resourceType === 'GROUP') && (
              <div className="space-y-3 text-sm text-[var(--ms-text-muted)]">
                {Boolean(sharedModal.resource.description) && (
                  <p>{String(sharedModal.resource.description)}</p>
                )}
                <p className="text-xs text-[var(--ms-text-muted)] tabular-nums">
                  Miembros actuales: {Number(sharedModal.resource.memberCount || 0)} ·{' '}
                  {sharedModal.resource.isMember
                    ? 'Ya eres miembro'
                    : 'Requiere código de invitación para unirse'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const nextSub = sharedModal.resourceType === 'CLASS' ? 'classes' : 'social';
                    setSharedModal(null);
                    navigateTo('community', nextSub);
                  }}
                  className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Ir a {sharedModal.resourceType === 'CLASS' ? 'Clases' : 'Grupos'}</span>
                </button>
              </div>
            )}

            {sharedModal.resourceType === 'INVITATION' && (
              <div className="space-y-3 text-sm text-[var(--ms-text-muted)]">
                <p>
                  {sharedModal.resource.valid
                    ? 'Esta invitación es válida y puedes aceptarla directamente.'
                    : String(sharedModal.resource.reason || 'Esta invitación ya no está activa.')}
                </p>
                {Boolean(sharedModal.resource.valid && sharedModal.resource.acceptToken) && (
                  <button
                    type="button"
                    disabled={acceptingSharedInvite}
                    onClick={() =>
                      handleAcceptInviteFromShared(String(sharedModal.resource.acceptToken))
                    }
                    className="liquid-btn-primary rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {acceptingSharedInvite ? 'Procesando...' : 'Aceptar invitación'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </GlobalModal>

      {!isFamilyAccount && (
        <>
          <FloatingVoiceWidget />
          <VoiceOverlay />
          <GlobalAudioPlayer />
          <ExamFollowUpPrompt />
        </>
      )}
      <GlobalAlertModal userRole={profile.role} onNavigate={navigateTo} />
      <ScreenShareRequestOverlay />
      </div>
      </GlobalActivityProvider>
    </VoiceProvider>
  );
}

export default function App() {
  const [hasAnalyticsConsent, setHasAnalyticsConsent] = useState(() => {
    try {
      const raw = localStorage.getItem('mystudent_cookie_consent');
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return Boolean(parsed.analytics);
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const handler = (evt: Event) => {
      const custom = evt as CustomEvent<{ analytics?: boolean }>;
      if (custom.detail && typeof custom.detail.analytics === 'boolean') {
        setHasAnalyticsConsent(custom.detail.analytics);
      }
    };
    window.addEventListener('mystudent:cookie-consent-updated', handler as EventListener);
    return () =>
      window.removeEventListener('mystudent:cookie-consent-updated', handler as EventListener);
  }, []);

  return (
    <ToastProvider>
      <AuthProvider>
        <I18nProvider>
          <ThemeProvider>
            <SeasonalAmbientOverlay />
            <GlobalRealtimeProvider>
              <VoiceCallProvider>
                <GlobalAudioProvider>
                  <AppContent />
                  <OfflineIndicator />
                  <CookieConsentBanner />
                  {hasAnalyticsConsent && (
                    <>
                      <Analytics />
                      <SpeedInsights />
                    </>
                  )}
                </GlobalAudioProvider>
              </VoiceCallProvider>
            </GlobalRealtimeProvider>
          </ThemeProvider>
        </I18nProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
