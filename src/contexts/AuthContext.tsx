import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel, User } from '@supabase/supabase-js';
import { apiFetch, ApiError } from '../lib/api.ts';
import { getPublicRuntimeConfig, getSupabaseBrowserClient } from '../lib/supabase.ts';
import { clearGoogleWorkspaceSession } from '../lib/googleWorkspaceAuth.ts';
import type { UserProfile } from '../types/mystudent.ts';

interface RealtimeEvent {
  type: string;
  payload: unknown;
}

type RealtimeListener = (event: RealtimeEvent) => void;
type LogoutHook = () => Promise<void> | void;

const logoutHooks = new Set<LogoutHook>();

export function registerLogoutHook(fn: LogoutHook): () => void {
  logoutHooks.add(fn);
  return () => {
    logoutHooks.delete(fn);
  };
}

interface AuthContextValue {
  supabaseUser: User | null;
  supabaseConfigured: boolean;
  passwordRecoveryMode: boolean;
  clearPasswordRecovery: () => void;
  profile: UserProfile | null;
  user: UserProfile | null;
  loading: boolean;
  authError: string | null;
  suspendedError: boolean;
  darkMode: boolean;
  realtimeMode: 'supabase' | 'websocket';
  toggleDarkMode: () => void;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
  subscribeRealtime: (fn: RealtimeListener) => () => void;
}

const AuthContext = createContext<AuthContextValue>({
  supabaseUser: null,
  supabaseConfigured: true,
  passwordRecoveryMode: false,
  clearPasswordRecovery: () => {},
  profile: null,
  user: null,
  loading: true,
  authError: null,
  suspendedError: false,
  darkMode: false,
  realtimeMode: 'supabase',
  toggleDarkMode: () => {},
  refreshProfile: async () => {},
  logout: async () => {},
  subscribeRealtime: () => () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [supabaseUser, setSupabaseUser] = useState<User | null>(null);
  const [supabaseConfigured, setSupabaseConfigured] = useState(true);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [suspendedError, setSuspendedError] = useState(false);
  const [realtimeMode, setRealtimeMode] = useState<'supabase' | 'websocket'>('supabase');

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const appRaw = localStorage.getItem('mystudent_appearance_v1');
      if (appRaw) {
        const parsed = JSON.parse(appRaw);
        return parsed?.themeId === 'midnight' || parsed?.themeId === 'neon-future';
      }
      return localStorage.getItem('mystudent_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const listenersRef = useRef<Set<RealtimeListener>>(new Set());
  const supabaseChannelRef = useRef<RealtimeChannel | null>(null);
  const communityChannelRef = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    const onDarkStateChanged = (evt: Event) => {
      const custom = evt as CustomEvent<{ isDark?: boolean }>;
      if (typeof custom.detail?.isDark === 'boolean') {
        setDarkMode(custom.detail.isDark);
      }
    };
    window.addEventListener('mystudent:dark-state-changed', onDarkStateChanged as EventListener);
    return () =>
      window.removeEventListener('mystudent:dark-state-changed', onDarkStateChanged as EventListener);
  }, []);

  const toggleDarkMode = useCallback(() => {
    window.dispatchEvent(new CustomEvent('mystudent:toggle-dark-mode'));
  }, []);

  const clearPasswordRecovery = useCallback(() => {
    setPasswordRecoveryMode(false);
  }, []);

  const fetchBackendProfile = useCallback(async () => {
    try {
      setAuthError(null);
      setSuspendedError(false);
      const data = await apiFetch<{ profile: UserProfile }>('/api/auth/me');
      setProfile(data.profile);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === 'ACCOUNT_SUSPENDED' || err.code === 'ACCOUNT_BLOCKED')
      ) {
        setSuspendedError(true);
        setAuthError(err.message);
        setProfile(null);
      } else {
        setAuthError(err instanceof Error ? err.message : 'Error al cargar el perfil.');
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | null = null;

    const init = async () => {
      const config = await getPublicRuntimeConfig();
      if (!active) return;

      if (!config.supabaseEnabled) {
        setSupabaseConfigured(false);
        setLoading(false);
        return;
      }

      setSupabaseConfigured(true);
      const supabase = await getSupabaseBrowserClient();
      if (!supabase || !active) {
        setSupabaseConfigured(false);
        setLoading(false);
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      if (!active) return;

      const currentUser = sessionData.session?.user ?? null;
      setSupabaseUser(currentUser);
      if (currentUser) {
        await fetchBackendProfile();
      }
      if (active) setLoading(false);

      const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
        if (!active) return;
        if (event === 'PASSWORD_RECOVERY') {
          setPasswordRecoveryMode(true);
        }
        const nextUser = session?.user ?? null;
        setSupabaseUser(nextUser);

        if (nextUser) {
          void fetchBackendProfile();
        } else {
          setProfile(null);
          setAuthError(null);
          setSuspendedError(false);
          void clearGoogleWorkspaceSession();
        }
      });

      subscription = authListener.subscription;
    };

    void init();

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [fetchBackendProfile]);

  // Connect Supabase Realtime Broadcast channel for user notifications, DMs & gamification
  useEffect(() => {
    if (!supabaseUser || !profile?.onboardingCompleted || !profile?.id) {
      return;
    }

    let cancelled = false;

    const dispatchEvent = (parsed: RealtimeEvent) => {
      listenersRef.current.forEach((fn) => fn(parsed));
      if (parsed.type === 'gamification:updated') {
        void fetchBackendProfile();
      }
    };

    const connect = async () => {
      const supabase = await getSupabaseBrowserClient();
      if (!supabase || cancelled) return;

      setRealtimeMode('supabase');
      const channel = supabase
        .channel(`mystudent-user:${profile.id}`)
        .on('broadcast', { event: 'mystudent_event' }, ({ payload }) => {
          if (payload && typeof payload === 'object' && 'type' in payload) {
            dispatchEvent(payload as RealtimeEvent);
          }
        })
        .subscribe();

      const communityChannel = supabase
        .channel('mystudent-community')
        .on('broadcast', { event: 'mystudent_event' }, ({ payload }) => {
          if (payload && typeof payload === 'object' && 'type' in payload) {
            dispatchEvent(payload as RealtimeEvent);
          }
        })
        .subscribe();

      supabaseChannelRef.current = channel;
      communityChannelRef.current = communityChannel;
    };

    void connect();

    return () => {
      cancelled = true;
      const ch = supabaseChannelRef.current;
      const commCh = communityChannelRef.current;
      supabaseChannelRef.current = null;
      communityChannelRef.current = null;
      if (ch || commCh) {
        void getSupabaseBrowserClient().then((sb) => {
          if (!sb) return;
          if (ch) void sb.removeChannel(ch);
          if (commCh) void sb.removeChannel(commCh);
        });
      }
    };
  }, [supabaseUser, profile?.id, profile?.onboardingCompleted, fetchBackendProfile]);

  const subscribeRealtime = useCallback((fn: RealtimeListener) => {
    listenersRef.current.add(fn);
    return () => {
      listenersRef.current.delete(fn);
    };
  }, []);

  const logout = useCallback(async () => {
    await Promise.allSettled(Array.from(logoutHooks).map((fn) => Promise.resolve(fn())));
    await clearGoogleWorkspaceSession();
    const supabase = await getSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSupabaseUser(null);
    setProfile(null);
    setPasswordRecoveryMode(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        supabaseUser,
        supabaseConfigured,
        passwordRecoveryMode,
        clearPasswordRecovery,
        profile,
        user: profile,
        loading,
        authError,
        suspendedError,
        darkMode,
        realtimeMode,
        toggleDarkMode,
        refreshProfile: fetchBackendProfile,
        logout,
        subscribeRealtime,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
