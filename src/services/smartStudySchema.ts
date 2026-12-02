import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';

export interface SmartStudySchemaStatus {
  aiDocumentsExtended: boolean;
  notesExtended: boolean;
  aiMessagesExtended: boolean;
}

let cachedStatus: SmartStudySchemaStatus | null = null;
let lastCheckedAt = 0;

export function invalidateSmartStudySchemaCache() {
  cachedStatus = null;
  lastCheckedAt = 0;
}

export async function getSmartStudySchemaStatus(): Promise<SmartStudySchemaStatus> {
  const now = Date.now();
  if (
    cachedStatus &&
    cachedStatus.aiDocumentsExtended &&
    cachedStatus.notesExtended &&
    cachedStatus.aiMessagesExtended
  ) {
    return cachedStatus;
  }
  if (cachedStatus && now - lastCheckedAt < 15_000) {
    return cachedStatus;
  }

  try {
    const res = await db.execute(sql`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (
          (table_name = 'ai_documents' AND column_name IN ('storage_mode', 'expires_at', 'batch_id', 'storage_path'))
          OR
          (table_name = 'notes' AND column_name IN ('topic_tags', 'learned_date', 'attachments_json'))
          OR
          (table_name = 'ai_messages' AND column_name IN ('intent', 'structured_payload'))
        )
    `);

    const cols = new Set(
      (res.rows || []).map((r) => {
        const row = r as { table_name?: string; column_name?: string };
        return `${row.table_name}.${row.column_name}`;
      })
    );

    cachedStatus = {
      aiDocumentsExtended:
        cols.has('ai_documents.storage_mode') &&
        cols.has('ai_documents.expires_at') &&
        cols.has('ai_documents.batch_id') &&
        cols.has('ai_documents.storage_path'),
      notesExtended:
        cols.has('notes.topic_tags') &&
        cols.has('notes.learned_date') &&
        cols.has('notes.attachments_json'),
      aiMessagesExtended:
        cols.has('ai_messages.intent') &&
        cols.has('ai_messages.structured_payload'),
    };
    lastCheckedAt = now;
    return cachedStatus;
  } catch {
    cachedStatus = {
      aiDocumentsExtended: false,
      notesExtended: false,
      aiMessagesExtended: false,
    };
    lastCheckedAt = now;
    return cachedStatus;
  }
}
