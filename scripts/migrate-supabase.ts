import dotenv from 'dotenv';
import { runSupabaseMigrations } from '../src/services/migrations.ts';

dotenv.config();

async function main() {
  const result = await runSupabaseMigrations();
  if (result.provider !== 'supabase') {
    console.error(
      'Falta SUPABASE_DB_URL o DATABASE_URL en las variables de entorno. Añádela para ejecutar las migraciones en Supabase.'
    );
    process.exit(1);
  }
  if (result.error) {
    console.error('Error aplicando migraciones:', result.error);
    process.exit(1);
  }
  for (const f of result.skipped) console.log(`[skip] ${f}`);
  for (const f of result.applied) console.log(`[ok] ${f}`);
  console.log('Todas las migraciones de Supabase están actualizadas.');
  process.exit(0);
}

main();
