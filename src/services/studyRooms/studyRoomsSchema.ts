import { sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';

let cachedReady: boolean | null = null;
let lastCheckedAt = 0;

export function invalidateStudyRoomsSchemaCache() {
  cachedReady = null;
  lastCheckedAt = 0;
}

export async function isStudyRoomsSchemaReady(): Promise<boolean> {
  const now = Date.now();
  if (cachedReady === true) return true;
  if (cachedReady === false && now - lastCheckedAt < 10_000) return false;

  try {
    const res = await db.execute(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN (
          'study_rooms',
          'study_room_members',
          'study_room_invitations',
          'study_room_messages',
          'study_room_materials',
          'study_room_whiteboard_states',
          'study_room_whiteboard_snapshots',
          'study_room_challenges',
          'study_room_challenge_attempts',
          'study_room_tasks',
          'study_room_sessions',
          'study_room_events'
        )
    `);

    const count = (res.rows || []).length;
    cachedReady = count >= 12;
    lastCheckedAt = now;
    return cachedReady;
  } catch {
    cachedReady = false;
    lastCheckedAt = now;
    return false;
  }
}
