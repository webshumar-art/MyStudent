import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface PublicRuntimeConfig {
  supabaseEnabled: boolean;
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  databaseProvider: 'supabase' | 'cloudsql';
  realtimeMode: 'supabase' | 'websocket';
}

let cachedClient: SupabaseClient | null = null;
let cachedConfig: PublicRuntimeConfig | null = null;

export async function getPublicRuntimeConfig(): Promise<PublicRuntimeConfig> {
  if (cachedConfig) return cachedConfig;

  const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  const envAnon = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

  try {
    const res = await fetch('/api/config');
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
  };
  return cachedConfig;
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
