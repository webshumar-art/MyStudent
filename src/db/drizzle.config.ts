import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const connectionString = process.env.SUPABASE_DB_URL || process.env.DATABASE_URL;

const dbCredentials = connectionString
  ? {
      url: connectionString,
      ssl: { rejectUnauthorized: false } as const,
    }
  : {
      host: process.env.SQL_HOST || 'localhost',
      user: process.env.SQL_ADMIN_USER || process.env.SQL_USER || 'postgres',
      password: process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD || '',
      database: process.env.SQL_DB_NAME || 'postgres',
      ssl: false as const,
    };

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials,
  verbose: true,
});
