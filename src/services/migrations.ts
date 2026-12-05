import fs from 'fs';
import path from 'path';
import type { PoolClient } from 'pg';
import {
  createPool,
  getDatabaseProvider,
  getDbConnectionErrorMessage,
  getSafeDbDiagnostics,
  hasInvalidSupabaseDbVar,
  isDatabaseConfigured,
} from '../db/index.ts';

export interface MigrationRunStatus {
  provider: 'supabase' | 'cloudsql';
  applied: string[];
  skipped: string[];
  error?: string;
}

export async function runSupabaseMigrations(): Promise<MigrationRunStatus> {
  const provider = getDatabaseProvider();
  if (!isDatabaseConfigured()) {
    return { provider, applied: [], skipped: [] };
  }
  if (provider === 'supabase') {
    if (hasInvalidSupabaseDbVar()) {
      return {
        provider,
        applied: [],
        skipped: [],
        error: getDbConnectionErrorMessage(),
      };
    }
    const diag = getSafeDbDiagnostics();
    if (
      ('ipv6OnlyDirectHost' in diag && diag.ipv6OnlyDirectHost) ||
      ('hasPlaceholderPassword' in diag && diag.hasPlaceholderPassword) ||
      ('hasBracketWrappedPassword' in diag && diag.hasBracketWrappedPassword)
    ) {
      return {
        provider,
        applied: [],
        skipped: [],
        error: getDbConnectionErrorMessage(),
      };
    }
  }

  const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
  if (!fs.existsSync(migrationsDir)) {
    return { provider, applied: [], skipped: [], error: 'Missing supabase/migrations directory' };
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const pool = createPool();
  const appliedNow: string[] = [];
  const skippedNow: string[] = [];
  let client: PoolClient | null = null;

  try {
    client = await pool.connect();
    await client.query(`
      CREATE TABLE IF NOT EXISTS public._mystudent_migrations (
        filename text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const appliedRes = await client.query<{ filename: string }>(
      'SELECT filename FROM public._mystudent_migrations'
    );
    const alreadyApplied = new Set(appliedRes.rows.map((r) => r.filename));

    for (const file of files) {
      if (alreadyApplied.has(file)) {
        skippedNow.push(file);
        continue;
      }

      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO public._mystudent_migrations (filename) VALUES ($1) ON CONFLICT DO NOTHING',
          [file]
        );
        await client.query('COMMIT');
        appliedNow.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    return { provider, applied: appliedNow, skipped: skippedNow };
  } catch (err) {
    const detailed = getDbConnectionErrorMessage(err);
    const rawMsg = err instanceof Error ? err.message : String(err);
    const message =
      detailed !== 'No se pudo conectar con la base de datos de Supabase para sincronizar tu perfil.'
        ? detailed
        : rawMsg;
    console.error('Supabase migration error:', rawMsg);
    return { provider, applied: appliedNow, skipped: skippedNow, error: message };
  } finally {
    if (client) client.release();
  }
}
