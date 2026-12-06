import http from 'http';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';
import { eq } from 'drizzle-orm';
import authRoutes from './src/routes/auth.ts';
import dashboardRoutes from './src/routes/dashboard.ts';
import academicRoutes from './src/routes/academic.ts';
import classesRoutes from './src/routes/classes.ts';
import socialRoutes from './src/routes/social.ts';
import gamificationRoutes from './src/routes/gamification.ts';
import notificationsRoutes from './src/routes/notifications.ts';
import supportRoutes from './src/routes/support.ts';
import adminRoutes from './src/routes/admin.ts';
import storageRoutes from './src/routes/storage.ts';
import scheduleRoutes from './src/routes/schedule.ts';
import studyRoutes from './src/routes/study.ts';
import remindersRoutes from './src/routes/reminders.ts';
import communityRoutes from './src/routes/community.ts';
import growthRoutes from './src/routes/growth.ts';
import recruitmentRoutes from './src/routes/recruitment.ts';
import academyRoutes from './src/routes/academy.ts';
import legalRoutes from './src/routes/legal.ts';
import aiRoutes from './src/routes/ai.ts';
import billingRoutes, { stripeWebhookExpressHandler } from './src/routes/billing.ts';
import studyRoomsRoutes from './src/routes/studyRooms.ts';
import audioRoutes from './src/routes/audio.ts';
import { ensureAudioCatalogSeeded } from './src/services/audio/catalogSeed.ts';
import { attachWebSocketServer } from './src/services/realtime.ts';
import { attachHideAndSeekWebSocketServer } from './src/services/games/hideAndSeek/websocket.ts';
import { ensureAcademyAndLegalCatalogs } from './src/services/academy-legal-seed.ts';
import {
  db,
  getDatabaseProvider,
  getSafeDbDiagnostics,
  isDatabaseConfigured,
  isDatabaseOfflineError,
  markDatabaseOffline,
} from './src/db/index.ts';
import { platformSettings } from './src/db/schema.ts';
import { getPublicSupabaseConfig } from './src/services/supabase-admin.ts';
import { runSupabaseMigrations, type MigrationRunStatus } from './src/services/migrations.ts';
import { getPushServiceStatus } from './src/services/push.ts';
import { getEmailServiceStatus } from './src/services/email.ts';
import { recordSystemIncident } from './src/services/audit.ts';
import { cleanupExpiredTempDocuments } from './src/services/ai/AIFileProcessor.ts';
import { recoverStaleJobs } from './src/services/ai/AIQueueService.ts';

dotenv.config();

export const app = express();
const configuredPort = Number.parseInt(process.env.PORT || '3000', 10);
const PORT = Number.isSafeInteger(configuredPort) && configuredPort > 0 && configuredPort <= 65_535
  ? configuredPort
  : 3000;
let lastMigrationStatus: MigrationRunStatus | null = null;

// Stripe webhook signature verification requires exact unparsed raw Buffer BEFORE express.json()
app.post(
  '/api/billing/webhook/stripe',
  express.raw({ type: 'application/json' }),
  stripeWebhookExpressHandler
);

app.use(express.json({ limit: '6mb' }));

app.get('/api/health', (_req, res) => {
  const sb = getPublicSupabaseConfig();
  const push = getPushServiceStatus();
  const email = getEmailServiceStatus();
  res.json({
    ok: true,
    service: 'MyStudent API',
    databaseProvider: getDatabaseProvider(),
    dbDiagnostics: getSafeDbDiagnostics(),
    realtimeProvider: sb.enabled ? 'supabase' : 'websocket',
    pushConfigured: push.configured,
    emailConfigured: email.configured,
    migrations: lastMigrationStatus,
  });
});

app.get('/api/config', async (_req, res) => {
  const sb = getPublicSupabaseConfig();
  const push = getPushServiceStatus();
  const email = getEmailServiceStatus();

  let generalSettings: Record<string, unknown> = {};
  try {
    const [row] = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.key, 'general'))
      .limit(1);
    generalSettings = (row?.value || {}) as Record<string, unknown>;
  } catch {
    // Non-blocking fallback when DB is unavailable on boot
  }

  res.json({
    supabaseEnabled: sb.enabled,
    supabaseUrl: sb.url,
    supabaseAnonKey: sb.anonKey,
    databaseProvider: getDatabaseProvider(),
    realtimeMode: sb.enabled ? 'supabase' : 'websocket',
    platformName: String(generalSettings.platformName || 'MyStudent'),
    allowRegistration: generalSettings.allowRegistration !== false,
    maintenanceMode: Boolean(generalSettings.maintenanceMode),
    maintenanceMessage: String(generalSettings.maintenanceMessage || ''),
    modulesEnabled: (generalSettings.modulesEnabled as Record<string, boolean>) || {
      academic: true,
      schedule: true,
      study: true,
      reminders: true,
      classes: true,
      social: true,
      messages: true,
      gamification: true,
      sanctuary3d: true,
      study_rooms: true,
      support: true,
    },
    pushConfigured: push.configured,
    vapidPublicKey: push.publicKey,
    emailConfigured: email.configured,
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/academic', academicRoutes);
app.use('/api/classes', classesRoutes);
app.use('/api/social', socialRoutes);
app.use('/api/gamification', gamificationRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/files', storageRoutes);
app.use('/api/schedule', scheduleRoutes);
app.use('/api/study', studyRoutes);
app.use('/api/reminders', remindersRoutes);
app.use('/api/community', communityRoutes);
app.use('/api/growth', growthRoutes);
app.use('/api/recruitment', recruitmentRoutes);
app.use('/api/academy', academyRoutes);
app.use('/api/legal', legalRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/study-rooms', studyRoomsRoutes);
app.use('/api/audio', audioRoutes);

app.get('/_vercel/speed-insights/script.js', (_req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send('// Vercel Speed Insights\nwindow.si = window.si || function(){(window.siq = window.siq || []).push(arguments)};\nwindow.va = window.va || function(){(window.vaq = window.vaq || []).push(arguments)};');
});
app.get('/_vercel/insights/script.js', (_req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send('// Vercel Analytics\nwindow.va = window.va || function(){(window.vaq = window.vaq || []).push(arguments)};');
});
app.all('/_vercel/*', (_req, res) => {
  res.status(204).end();
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint de API no encontrado.' });
});

// Express unhandled API error catcher -> persisted sanitized incident
app.use((err: Error & { code?: string }, req: Request, res: Response, _next: NextFunction) => {
  if (isDatabaseOfflineError(err)) {
    markDatabaseOffline(err);
    console.warn('[AI Studio] Database offline — returning fallback response');
    if (!res.headersSent) {
      if (req.method === 'GET') {
        return res.json(req.path.endsWith('s') || req.path.endsWith('s/') ? [] : {});
      }
      return res.status(503).json({ error: 'Service temporarily unavailable (database offline)' });
    }
    return;
  }
  console.error('Unhandled Express error:', err);
  if (isDatabaseConfigured()) {
    void recordSystemIncident({
      source: 'API',
      severity: 'ERROR',
      title: `Error no controlado en ${req.method} ${req.path}`,
      details: err?.stack || err?.message || 'Unknown error',
    });
  }
  if (!res.headersSent) {
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
});

const httpServer = http.createServer(app);
attachWebSocketServer(httpServer);
attachHideAndSeekWebSocketServer(httpServer);

async function setupFrontend() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
}

async function bootstrap() {
  await setupFrontend();
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`MyStudent server listening on http://0.0.0.0:${PORT}`);
  });

  if (isDatabaseConfigured()) {
    void runSupabaseMigrations().then((res) => {
      lastMigrationStatus = res;
      if (res.error) {
        console.error('[Database] Migration error:', res.error);
      } else {
        console.log(
          `[Database] Migrations ready (applied: ${res.applied.length}, skipped: ${res.skipped.length})`
        );
        void ensureAcademyAndLegalCatalogs();
        void ensureAudioCatalogSeeded();
        void cleanupExpiredTempDocuments();
        void recoverStaleJobs(120);
      }
    });

    // Periodic sweep for expired temporary AI documents (every 15 minutes)
    setInterval(() => {
      void cleanupExpiredTempDocuments();
    }, 15 * 60_000).unref();

    // Periodic recovery for stale AI queue jobs & orphan credit reservations (every 60s)
    setInterval(() => {
      void recoverStaleJobs(120);
    }, 60_000).unref();
  }
}

bootstrap();
