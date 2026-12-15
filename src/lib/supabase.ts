import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface PublicSiteConfig {
  tagline: string;
  heroTitle: string;
  heroSubtitle: string;
  heroCtaLabel: string;
  supportEmail: string;
  footerText: string;
  accentColor: string;
}

export interface PublicGlobalBanner {
  enabled: boolean;
  title: string;
  message: string;
  tone: 'info' | 'warning' | 'success' | 'danger';
  linkLabel: string;
  linkUrl: string;
}

export interface PublicGamificationConfig {
  xpMultiplier: number;
  dailyLoginCoins: number;
  studyMinuteXp: number;
  partyRewardsEnabled: boolean;
}

export interface PublicRuntimeConfig {
  supabaseEnabled: boolean;
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  databaseProvider: 'supabase' | 'cloudsql';
  realtimeMode: 'supabase' | 'websocket';
  platformName?: string;
  allowRegistration?: boolean;
  maintenanceMode?: boolean;
  maintenanceMessage?: string;
  defaultLocale?: string;
  maxUploadSizeMb?: number;
  modulesEnabled?: Record<string, boolean>;
  siteConfig?: PublicSiteConfig;
  globalBanner?: PublicGlobalBanner;
  gamificationConfig?: PublicGamificationConfig;
}

let cachedClient: SupabaseClient | null = null;
let cachedConfig: PublicRuntimeConfig | null = null;

export async function getPublicRuntimeConfig(forceRefresh = false): Promise<PublicRuntimeConfig> {
  if (cachedConfig && !forceRefresh) return cachedConfig;

  const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  const envAnon = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

  try {
    const res = await fetch('/api/config', { cache: forceRefresh ? 'no-store' : 'default' });
    if (res.ok) {
      const serverConfig = (await res.json()) as PublicRuntimeConfig;
      const url = serverConfig.supabaseUrl || envUrl || null;
      const anonKey = serverConfig.supabaseAnonKey || envAnon || null;
      cachedConfig = {
        ...serverConfig,
        supabaseUrl: url,
        supabaseAnonKey: anonKey,
        supabaseEnabled: Boolean(url && anonKey),
        realtimeMode: url && anonKey ? 'supabase' : 'websocket',
      };
      return cachedConfig;
    }
  } catch {
    // fallback below
  }

  cachedConfig = {
    supabaseEnabled: Boolean(envUrl && envAnon),
    supabaseUrl: envUrl || null,
    supabaseAnonKey: envAnon || null,
    databaseProvider: 'supabase',
    realtimeMode: envUrl && envAnon ? 'supabase' : 'websocket',
    platformName: 'MyStudent',
    allowRegistration: true,
    maintenanceMode: false,
    maintenanceMessage: '',
    modulesEnabled: {
      academic: true,
      schedule: true,
      study: true,
      reminders: true,
      classes: true,
      social: true,
      messages: true,
      gamification: true,
      sanctuary3d: true,
      studyRooms: true,
      party: true,
      hideAndSeek: true,
      ai: true,
      academy: true,
      audio: true,
      support: true,
    },
  };
  return cachedConfig;
}

export async function refreshPublicRuntimeConfig(): Promise<PublicRuntimeConfig> {
  cachedConfig = null;
  const cfg = await getPublicRuntimeConfig(true);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('mystudent:config-updated', { detail: cfg }));
  }
  return cfg;
}

export async function getSupabaseBrowserClient(): Promise<SupabaseClient | null> {
  if (cachedClient) return cachedClient;

  const config = await getPublicRuntimeConfig();
  if (!config.supabaseEnabled || !config.supabaseUrl || !config.supabaseAnonKey) {
    return null;
  }

  cachedClient = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    realtime: {
      params: { eventsPerSecond: 10 },
    },
  });
  return cachedClient;
}
