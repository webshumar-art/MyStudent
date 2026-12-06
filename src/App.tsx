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
import { ToastProvider, useToast } from './contexts/ToastContext.tsx';
import { VoiceCallProvider } from './contexts/VoiceCallContext.tsx';
import { GlobalAudioProvider } from './contexts/GlobalAudioContext.tsx';
import { LoadingState } from './components/ui/LoadingState.tsx';
import { AppShell } from './components/layout/AppShell.tsx';
import { LandingView } from './modules/landing/LandingView.tsx';
import { AuthView } from './modules/auth/AuthView.tsx';
import { OnboardingView } from './modules/auth/OnboardingView.tsx';
import { DashboardView } from './modules/dashboard/DashboardView.tsx';
import { CookieConsentBanner } from './components/legal/CookieConsentBanner.tsx';
import { FloatingVoiceWidget } from './components/voice/FloatingVoiceWidget.tsx';
import { GlobalAudioPlayer } from './components/audio/GlobalAudioPlayer.tsx';
import { OfflineIndicator } from './components/pwa/OfflineIndicator.tsx';
import { apiFetch } from './lib/api.ts';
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

const PENDING_INVITE_KEY = 'mystudent_pending_invite';
const PENDING_SHARE_KEY = 'mystudent_pending_share';
const PENDING_ROOM_CODE_KEY = 'mystudent_pending_room_code';
const PENDING_ROOM_ID_KEY = 'mystudent_pending_room_id';

interface ResolvedSharedPayload {
  resourceType: 'NOTE' | 'CLASS' | 'GROUP' | 'EVENT' | 'INVITATION';
  permission: 'READ_ONLY' | 'DOWNLOAD';
  resource: Record<string, unknown>;
}

function captureDeepLinkParams(): {
  invite: string | null;
  share: string | null;
  roomCode: string | null;
  roomId: string | null;
  authMode: 'login' | 'register' | null;
  initialRoute: AppRoute;
  initialSubTab?: string;
} {
  try {
    const url = new URL(window.location.href);
    let invite =
      url.searchParams.get('invite') ||
      url.searchParams.get('ref') ||
      sessionStorage.getItem(PENDING_INVITE_KEY);
    let share = url.searchParams.get('share') || sessionStorage.getItem(PENDING_SHARE_KEY);
    let roomCode =
      url.searchParams.get('roomCode') ||
      url.searchParams.get('code') ||
      sessionStorage.getItem(PENDING_ROOM_CODE_KEY);
    let roomId = url.searchParams.get('room') || sessionStorage.getItem(PENDING_ROOM_ID_KEY);
    const authParam = url.searchParams.get('auth');
    const authMode =
      authParam === 'login' || authParam === 'register' ? authParam : null;

    if (url.pathname.startsWith('/invite/')) {
      const seg = url.pathname.replace('/invite/', '').split('/')[0];
      if (seg) invite = decodeURIComponent(seg);
    } else if (url.pathname.startsWith('/share/')) {
      const seg = url.pathname.replace('/share/', '').split('/')[0];
      if (seg) share = decodeURIComponent(seg);
    } else if (url.pathname.startsWith('/study-rooms/')) {
      const seg = url.pathname.replace('/study-rooms/', '').split('/')[0];
      if (seg) roomId = decodeURIComponent(seg);
    }

    if (invite) sessionStorage.setItem(PENDING_INVITE_KEY, invite);
    if (share) sessionStorage.setItem(PENDING_SHARE_KEY, share);
    if (roomCode) sessionStorage.setItem(PENDING_ROOM_CODE_KEY, roomCode);
    if (roomId) sessionStorage.setItem(PENDING_ROOM_ID_KEY, roomId);

    const hasTokenDeepLink =
      url.searchParams.has('invite') ||
      url.searchParams.has('ref') ||
      url.searchParams.has('share') ||
      url.searchParams.has('roomCode') ||
      url.searchParams.has('code') ||
      url.searchParams.has('room') ||
      url.searchParams.has('auth') ||
      url.pathname.startsWith('/invite/') ||
      url.pathname.startsWith('/share/') ||
      url.pathname.startsWith('/study-rooms/');

    if (hasTokenDeepLink) {
      window.history.replaceState(
        {},
        document.title,
        roomCode || roomId ? '/estudio/study-rooms' : '/'
      );
    }

    if (roomCode || roomId) {
      return {
        invite,
        share,
        roomCode,
        roomId,
        authMode,
        initialRoute: 'study',
        initialSubTab: 'study_rooms',
      };
    }

    const parsed = parsePathnameToTarget(url.pathname, 'ADMIN');
    return {
      invite,
      share,
      roomCode,
      roomId,
      authMode,
      initialRoute: parsed.route,
      initialSubTab: parsed.subTab,
    };
  } catch {
    return {
      invite: null,
      share: null,
      roomCode: null,
      roomId: null,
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

  const [initialDeepLink] = useState(() => captureDeepLinkParams());
  const [pendingInvite, setPendingInvite] = useState<string | null>(initialDeepLink.invite);
  const [pendingShare, setPendingShare] = useState<string | null>(initialDeepLink.share);
  const [pendingRoomCode, setPendingRoomCode] = useState<string | null>(initialDeepLink.roomCode);
  const [pendingRoomId, setPendingRoomId] = useState<string | null>(initialDeepLink.roomId);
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
    fetch('/api/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        const maintenanceActive = Boolean(
          cfg?.maintenanceMode ?? cfg?.platformSettings?.maintenanceMode
        );
        if (maintenanceActive) {
          setMaintenanceInfo({
            active: true,
            message:
              cfg?.maintenanceMessage ||
              cfg?.platformSettings?.maintenanceMessage ||
              'La plataforma se encuentra en mantenimiento programado.',
          });
        }
      })
      .catch(() => {
        // ignore config check errors
      });
  }, []);

  // Process pending invitation once authenticated & onboarded
  useEffect(() => {
    if (!supabaseUser || !profile?.onboardingCompleted || !pendingInvite) return;
    let active = true;
    const code = pendingInvite;
    setPendingInvite(null);
    try {
      sessionStorage.removeItem(PENDING_INVITE_KEY);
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
        <div className="max-w-md w-full glass-floating rounded-3xl border border-red-200/80 dark:border-red-900 p-8 text-center space-y-4">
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
          onBackToLanding={() => setShowAuthScreen(false)}
        />
      );
    }
    return (
      <LandingView
        pendingInviteCode={pendingInvite}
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
        <div className="max-w-md w-full glass-floating rounded-3xl p-6 text-center space-y-4">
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

  const canViewAnalytics = profile.role === 'ADMIN' || profile.role === 'SUPERADMIN';
  const canViewAdmin = canViewAnalytics || profile.role === 'MODERATOR';

  return (
    <>
      <AppShell
        currentRoute={route}
        activeSubTab={activeSubTab}
        onNavigate={navigateTo}
      >
        {maintenanceInfo.active && (
          <div className="mb-6 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex items-center gap-3 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>{maintenanceInfo.message}</span>
          </div>
        )}
        {route === 'dashboard' && <DashboardView onNavigate={navigateTo} />}
        <Suspense fallback={<LoadingState rows={4} variant="workspace" label="Cargando módulo..." />}>
          {route === 'games' && <HideAndSeekView />}

          {route === 'study' && (
            <StudyHubView
              activeSubTab={activeSubTab}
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
              onSubTabChange={(sub) => navigateTo('calendar', sub)}
            />
          )}

          {route === 'profile' && (
            <ProfileHubView
              activeSubTab={activeSubTab}
              onSubTabChange={(sub) => navigateTo('profile', sub)}
            />
          )}

          {route === 'admin' && canViewAdmin && (
            <AdminView
              initialTab={
                activeSubTab === 'analytics' && canViewAnalytics ? 'analytics' : 'overview'
              }
            />
          )}
        </Suspense>
      </AppShell>

      {sharedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg glass-floating rounded-3xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2">
                {sharedModal.resourceType === 'NOTE' ? (
                  <BookOpen className="w-5 h-5 text-blue-600" />
                ) : sharedModal.resourceType === 'EVENT' ? (
                  <Calendar className="w-5 h-5 text-blue-600" />
                ) : (
                  <Users className="w-5 h-5 text-blue-600" />
                )}
                <div>
                  <p className="text-xs font-mono uppercase text-slate-500">
                    Contenido compartido · {sharedModal.resourceType}
                  </p>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {String(
                      sharedModal.resource.title ||
                        sharedModal.resource.name ||
                        sharedModal.resource.targetName ||
                        'Recurso compartido'
                    )}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSharedModal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Cerrar vista previa"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sharedModal.resourceType === 'NOTE' && (
              <div className="space-y-3">
                {Boolean(sharedModal.resource.subjectName) && (
                  <p className="text-xs text-slate-500">
                    Asignatura: <strong>{String(sharedModal.resource.subjectName)}</strong>
                  </p>
                )}
                <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                  {String(sharedModal.resource.content || 'Sin contenido de texto.')}
                </div>
                {sharedModal.permission === 'DOWNLOAD' && sharedModal.resource.attachmentUrl ? (
                  <a
                    href={String(sharedModal.resource.attachmentUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      Descargar {String(sharedModal.resource.attachmentName || 'archivo adjunto')}
                    </span>
                  </a>
                ) : (
                  <p className="text-xs text-slate-500">
                    Permiso configurado por el autor: solo lectura.
                  </p>
                )}
              </div>
            )}

            {sharedModal.resourceType === 'EVENT' && (
              <div className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
                <p>{String(sharedModal.resource.description || '')}</p>
                {Boolean(sharedModal.resource.startsAt) && (
                  <p className="text-xs font-mono text-slate-500 tabular-nums">
                    Inicio: {new Date(String(sharedModal.resource.startsAt)).toLocaleString('es-ES')}
                  </p>
                )}
                {Boolean(sharedModal.resource.location) && (
                  <p className="text-xs text-slate-500">
                    Ubicación: {String(sharedModal.resource.location)}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSharedModal(null);
                    navigateTo('community', 'social');
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Ver en Comunidad</span>
                </button>
              </div>
            )}

            {(sharedModal.resourceType === 'CLASS' || sharedModal.resourceType === 'GROUP') && (
              <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
                {Boolean(sharedModal.resource.description) && (
                  <p>{String(sharedModal.resource.description)}</p>
                )}
                <p className="text-xs text-slate-500 tabular-nums">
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
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Ir a {sharedModal.resourceType === 'CLASS' ? 'Clases' : 'Grupos'}</span>
                </button>
              </div>
            )}

            {sharedModal.resourceType === 'INVITATION' && (
              <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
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
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {acceptingSharedInvite ? 'Procesando...' : 'Aceptar invitación'}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <FloatingVoiceWidget />
      <GlobalAudioPlayer />
    </>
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
      </AuthProvider>
    </ToastProvider>
  );
}
