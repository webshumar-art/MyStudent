import { sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';

let cachedSchemaReady: boolean | null = null;
let lastCheckedAt = 0;

const REQUIRED_BILLING_TABLES = [
  'billing_settings',
  'billing_plans',
  'billing_subscriptions',
  'billing_payments',
  'billing_webhook_events',
  'billing_minor_purchase_requests',
];

export function invalidateBillingSchemaCache() {
  cachedSchemaReady = null;
  lastCheckedAt = 0;
}

export async function isBillingSchemaReady(): Promise<boolean> {
  const now = Date.now();
  if (cachedSchemaReady === true) return true;
  if (cachedSchemaReady === false && now - lastCheckedAt < 15_000) {
    return false;
  }

  try {
    const res = await db.execute(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN (
          'billing_settings',
          'billing_plans',
          'billing_subscriptions',
          'billing_payments',
          'billing_webhook_events',
          'billing_minor_purchase_requests'
        )
    `);
    const found = new Set(
      (res.rows || []).map((r) => String((r as { table_name?: string }).table_name || ''))
    );
    cachedSchemaReady = REQUIRED_BILLING_TABLES.every((t) => found.has(t));
    lastCheckedAt = now;
    return cachedSchemaReady;
  } catch {
    cachedSchemaReady = false;
    lastCheckedAt = now;
    return false;
  }
}
