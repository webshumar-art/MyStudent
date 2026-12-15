import { sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';

let cachedReady: boolean | null = null;
let lastCheckedAt = 0;

export function invalidatePartySchemaCache() {
  cachedReady = null;
  lastCheckedAt = 0;
}

export async function isPartySchemaReady(): Promise<boolean> {
  const now = Date.now();
  if (cachedReady === true) return true;
  if (cachedReady === false && now - lastCheckedAt < 10_000) return false;

  try {
    const res = await db.execute(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN (
          'party_rooms',
          'party_room_players',
          'party_rounds',
          'party_round_secrets',
          'party_round_submissions',
          'party_chat_messages',
          'party_reports',
          'party_player_profiles',
          'party_cosmetics_catalog'
        )
    `);
    const count = (res.rows || []).length;
    cachedReady = count >= 9;
    lastCheckedAt = now;
    return cachedReady;
  } catch {
    cachedReady = false;
    lastCheckedAt = now;
    return false;
  }
}

let cachedAdminReady: boolean | null = null;
let lastAdminCheckedAt = 0;

export function invalidatePartyAdminSchemaCache() {
  cachedAdminReady = null;
  lastAdminCheckedAt = 0;
}

export async function isPartyAdminSchemaReady(): Promise<boolean> {
  const now = Date.now();
  if (cachedAdminReady === true) return true;
  if (cachedAdminReady === false && now - lastAdminCheckedAt < 10_000) return false;

  try {
    const res = await db.execute(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN (
          'party_global_config',
          'party_game_configs',
          'party_player_sanctions',
          'party_rewards_rules',
          'party_system_events'
        )
    `);
    const count = (res.rows || []).length;
    cachedAdminReady = count >= 5;
    lastAdminCheckedAt = now;
    return cachedAdminReady;
  } catch {
    cachedAdminReady = false;
    lastAdminCheckedAt = now;
    return false;
  }
}
