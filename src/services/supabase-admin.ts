import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedKeySignature = '';

export function getPublicSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  return {
    enabled: Boolean(url && anonKey),
    url: url || null,
    anonKey: anonKey || null,
  };
}

export function getSupabaseServerClient(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!url || !key) return null;

  const sig = `${url}:${key.slice(0, 12)}`;
  if (cachedClient && cachedKeySignature === sig) {
    return cachedClient;
  }

  cachedClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  cachedKeySignature = sig;
  return cachedClient;
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceRoleKey) return null;
  return getSupabaseServerClient();
}

export async function verifySupabaseToken(jwt: string): Promise<User | null> {
  const supabase = getSupabaseServerClient();
  if (!supabase || !jwt) return null;

  const { data, error } = await supabase.auth.getUser(jwt);
  if (error || !data.user) {
    return null;
  }
  return data.user;
}

export async function publishSupabaseBroadcast(
  channelName: string,
  eventName: string,
  payload: unknown
): Promise<void> {
  const supabase = getSupabaseServerClient();
  if (!supabase) return;

  const channel = supabase.channel(channelName);
  try {
    const res = await channel.httpSend(eventName, payload);
    if (!res.success) {
      console.warn(`Supabase broadcast warning (${channelName}):`, res.error);
    }
  } catch (err) {
    console.warn(`Supabase broadcast error (${channelName}):`, err);
  } finally {
    await supabase.removeChannel(channel);
  }
}

export async function deleteSupabaseUser(uid: string): Promise<boolean> {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceRoleKey || !uid) {
    return false;
  }

  try {
    const adminClient = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await adminClient.auth.admin.deleteUser(uid);
    if (error) {
      console.warn('Supabase auth.admin.deleteUser warning:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Supabase auth.admin.deleteUser error:', err);
    return false;
  }
}

