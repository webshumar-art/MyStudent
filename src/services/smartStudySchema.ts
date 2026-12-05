import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';

export interface SmartStudySchemaStatus {
  aiDocumentsExtended: boolean;
  notesExtended: boolean;
  aiMessagesExtended: boolean;
  academicV2: boolean;
  aiInfraV2: boolean;
  aiConvScoped: boolean;
  aiMultiProviderConfig: boolean;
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
    cachedStatus.aiMessagesExtended &&
    cachedStatus.academicV2 &&
    cachedStatus.aiInfraV2 &&
    cachedStatus.aiConvScoped &&
    cachedStatus.aiMultiProviderConfig
  ) {
    return cachedStatus;
  }
  if (cachedStatus && now - lastCheckedAt < 15_000) {
    return cachedStatus;
  }

  try {
    const [colRes, tblRes] = await Promise.all([
      db.execute(sql`
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND (
            (table_name = 'ai_documents' AND column_name IN ('storage_mode', 'expires_at', 'batch_id', 'storage_path'))
            OR
            (table_name = 'notes' AND column_name IN ('topic_tags', 'learned_date', 'attachments_json', 'summary', 'study_status'))
            OR
            (table_name = 'ai_messages' AND column_name IN ('intent', 'structured_payload'))
            OR
            (table_name = 'subjects' AND column_name IN ('topics_json'))
            OR
            (table_name = 'tasks' AND column_name IN ('subtasks_json'))
            OR
            (table_name = 'exams' AND column_name IN ('topics_json', 'linked_grade_id'))
            OR
            (table_name = 'ai_conversations' AND column_name IN ('scope', 'room_id'))
            OR
            (table_name = 'ai_credit_transactions' AND column_name IN ('idempotency_key', 'room_id', 'reservation_status'))
            OR
            (table_name = 'ai_usage_logs' AND column_name IN ('initiator_user_id', 'room_id', 'queue_job_id', 'attempts', 'fallback_used', 'finish_reason'))
            OR
            (table_name = 'ai_budget_config' AND column_name IN ('provider_budgets_json', 'operation_budgets_json', 'dynamic_credit_pricing_enabled', 'dynamic_pricing_calibrated', 'calibration_note'))
            OR
            (table_name = 'ai_provider_config' AND column_name IN ('config_json'))
          )
      `),
      db.execute(sql`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name IN ('ai_provider_health', 'ai_queue_jobs', 'ai_router_events')
      `),
    ]);

    const cols = new Set(
      (colRes.rows || []).map((r) => {
        const row = r as { table_name?: string; column_name?: string };
        return `${row.table_name}.${row.column_name}`;
      })
    );
    const tables = new Set(
      (tblRes.rows || []).map((r) => String((r as { table_name?: string }).table_name || ''))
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
      academicV2:
        cols.has('subjects.topics_json') &&
        cols.has('tasks.subtasks_json') &&
        cols.has('exams.topics_json') &&
        cols.has('exams.linked_grade_id') &&
        cols.has('notes.summary') &&
        cols.has('notes.study_status'),
      aiConvScoped:
        cols.has('ai_conversations.scope') &&
        cols.has('ai_conversations.room_id'),
      aiInfraV2:
        tables.has('ai_provider_health') &&
        tables.has('ai_queue_jobs') &&
        tables.has('ai_router_events') &&
        cols.has('ai_credit_transactions.idempotency_key') &&
        cols.has('ai_credit_transactions.reservation_status') &&
        cols.has('ai_usage_logs.queue_job_id') &&
        cols.has('ai_budget_config.provider_budgets_json'),
      aiMultiProviderConfig: cols.has('ai_provider_config.config_json'),
    };
    lastCheckedAt = now;
    return cachedStatus;
  } catch {
    cachedStatus = {
      aiDocumentsExtended: false,
      notesExtended: false,
      aiMessagesExtended: false,
      academicV2: false,
      aiInfraV2: false,
      aiConvScoped: false,
      aiMultiProviderConfig: false,
    };
    lastCheckedAt = now;
    return cachedStatus;
  }
}
