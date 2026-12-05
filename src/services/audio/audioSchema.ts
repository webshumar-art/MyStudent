import { sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';

let cachedAudioReady: boolean | null = null;
let lastAudioCheckedAt = 0;

export function invalidateAudioSchemaCache() {
  cachedAudioReady = null;
  lastAudioCheckedAt = 0;
}

export async function isAudioSchemaReady(): Promise<boolean> {
  const now = Date.now();
  if (cachedAudioReady === true) return true;
  if (cachedAudioReady === false && now - lastAudioCheckedAt < 15_000) return false;

  try {
    const res = await db.execute(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN (
          'audio_tracks',
          'audio_playlists',
          'audio_playlist_tracks',
          'user_audio_preferences'
        )
    `);
    const count = (res.rows || []).length;
    cachedAudioReady = count >= 4;
    lastAudioCheckedAt = now;
    return cachedAudioReady;
  } catch {
    cachedAudioReady = false;
    lastAudioCheckedAt = now;
    return false;
  }
}

export async function hasExtendedNotificationSchema(): Promise<boolean> {
  try {
    const res = await db.execute(sql`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'notification_preferences'
        AND column_name IN ('quiet_hours_start', 'quiet_hours_end', 'timezone', 'room_activity')
    `);
    return (res.rows || []).length >= 4;
  } catch {
    return false;
  }
}
