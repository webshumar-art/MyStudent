import dotenv from 'dotenv';
import { runSupabaseMigrations } from '../src/services/migrations.ts';
import { isDatabaseConfigured } from '../src/db/index.ts';

dotenv.config();

async function main() {
  if (!isDatabaseConfigured()) {
    console.log(
      '[info] No se detectó una base de datos activa configurada (SUPABASE_DB_URL / DATABASE_URL / Cloud SQL).'
    );
    console.log(
      '[info] Cuando agregues tus credenciales o base de datos, las migraciones se aplicarán automáticamente.'
    );
    process.exit(0);
  }

  const result = await runSupabaseMigrations();
  if (result.error) {
    console.error('Error aplicando migraciones:', result.error);
    process.exit(1);
  }

  const providerLabel = result.provider === 'supabase' ? 'Supabase' : 'Cloud SQL (PostgreSQL)';
  console.log(`[db] Proveedor activo: ${providerLabel}`);
  for (const f of result.skipped) console.log(`[skip] ${f}`);
  for (const f of result.applied) console.log(`[ok] ${f}`);
  console.log(`Todas las migraciones de ${providerLabel} están actualizadas.`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Fallo inesperado al ejecutar migraciones:', err);
  process.exit(1);
});
