import http from 'http';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import authRoutes from './src/routes/auth.ts';
import dashboardRoutes from './src/routes/dashboard.ts';
import academicRoutes from './src/routes/academic.ts';
import classesRoutes from './src/routes/classes.ts';
import socialRoutes from './src/routes/social.ts';
import gamificationRoutes from './src/routes/gamification.ts';
import notificationsRoutes from './src/routes/notifications.ts';
import supportRoutes from './src/routes/support.ts';
import adminRoutes from './src/routes/admin.ts';
import adminExtendedRoutes from './src/routes/adminExtended.ts';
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
import partyRoutes from './src/routes/party.ts';
import adminPartyRoutes from './src/routes/adminParty.ts';
import connectRoutes, {
  handleCanvaOAuthCallback,
  handleSpotifyOAuthCallback,
} from './src/routes/connect.ts';
import creatorRoutes from './src/routes/creator.ts';
import adminCreatorRoutes from './src/routes/adminCreator.ts';
import dictionaryRoutes from './src/routes/dictionary.ts';
import gamesRoutes from './src/routes/games.ts';
import voiceRoutes from './src/routes/voice.ts';
import familyRoutes from './src/routes/family.ts';
import activitiesRoutes from './src/routes/activities.ts';
import quizArenaRoutes from './src/routes/quizArena.ts';
import missionsRoutes from './src/routes/missions.ts';
import seasonsRoutes from './src/routes/seasons.ts';
import portfolioRoutes from './src/routes/portfolio.ts';
import resourceExchangeRoutes from './src/routes/resourceExchange.ts';
import adminAdvancedRoutes from './src/routes/adminAdvanced.ts';
import { startPartyClockTicker } from './src/services/party/PartyService.ts';
import { startQuizArenaClockTicker } from './src/services/quizArena/QuizArenaService.ts';
import { startGradePublicationTicker } from './src/services/family/GradePublicationService.ts';
import { ensureAudioCatalogSeeded } from './src/services/audio/catalogSeed.ts';
import { ensureAdvancedCatalogsSeeded } from './src/services/advancedSeed.ts';
import { syncSeasonLifecycles } from './src/services/seasons/SeasonsService.ts';
import { attachWebSocketServer } from './src/services/realtime.ts';
import { attachHideAndSeekWebSocketServer } from './src/services/games/hideAndSeek/websocket.ts';
import { attachVoiceWebSocketServer } from './src/services/voice/VoiceGateway.ts';
import { ensureAcademyAndLegalCatalogs } from './src/services/academy-legal-seed.ts';
import {
  getDatabaseProvider,
  getSafeDbDiagnostics,
  isDatabaseConfigured,
  isDatabaseOfflineError,
  markDatabaseOffline,
} from './src/db/index.ts';
import { getPublicSupabaseConfig } from './src/services/supabase-admin.ts';
import { getMergedPlatformSettings } from './src/services/platformSettings.ts';
import { runSupabaseMigrations, type MigrationRunStatus } from './src/services/migrations.ts';
import { getPushServiceStatus } from './src/services/push.ts';
import { getEmailServiceStatus } from './src/services/email.ts';
import { recordSystemIncident } from './src/services/audit.ts';
import { cleanupExpiredTempDocuments } from './src/services/ai/AIFileProcessor.ts';
import { recoverStaleJobs } from './src/services/ai/AIQueueService.ts';
import {
  classifyApiActivity,
  pruneExpiredActivityLogs,
  recordUserActivity,
} from './src/services/activityHistory.ts';
import type { AuthRequest } from './src/middleware/auth.ts';

dotenv.config();

export const app = express();
app.set('trust proxy', 1);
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

app.use(cookieParser());
// Dedicated higher limit for base64 video / Canva PDF uploads (up to ~35MB raw)
app.use('/api/connect/media/upload-video', express.json({ limit: '45mb' }));
app.use('/api/connect/media/canva-export', express.json({ limit: '25mb' }));
app.use(express.json({ limit: '6mb' }));

// 3P OAuth popup callbacks MUST be mounted before Vite/SPA catch-all
app.get(['/auth/callback/spotify', '/auth/callback/spotify/'], handleSpotifyOAuthCallback);
app.get(['/auth/callback/canva', '/auth/callback/canva/'], handleCanvaOAuthCallback);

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
    connectConfigured: {
      appUrl: Boolean((process.env['APP_URL'] || '').trim()),
      googleWorkspaceEnv: Boolean(
        (process.env['GOOGLE_WORKSPACE_CLIENT_ID'] || '').trim() &&
          (process.env['GOOGLE_WORKSPACE_API_KEY'] || '').trim() &&
          (process.env['GOOGLE_WORKSPACE_PROJECT_ID'] || '').trim()
      ),
      googleWorkspaceProjectNumber: Boolean(
        (process.env['GOOGLE_WORKSPACE_PROJECT_NUMBER'] || '').trim()
      ),
      spotify: Boolean(
        (process.env['SPOTIFY_CLIENT_ID'] || '').trim() &&
          (process.env['SPOTIFY_CLIENT_SECRET'] || '').trim()
      ),
      canva: Boolean(
        (process.env['CANVA_CLIENT_ID'] || '').trim() &&
          (process.env['CANVA_CLIENT_SECRET'] || '').trim()
      ),
      youtubeApiKey: Boolean((process.env['YOUTUBE_API_KEY'] || '').trim()),
      tokenEncryptionKey: Boolean(
        (process.env['CONNECT_TOKEN_ENCRYPTION_KEY'] || '').trim() ||
          (process.env['TOKEN_ENCRYPTION_KEY'] || '').trim()
      ),
      dedicatedConnectEncryptionKey: Boolean(
        (process.env['CONNECT_TOKEN_ENCRYPTION_KEY'] || '').trim()
      ),
    },
    voiceConfigured: {
      geminiLive: Boolean((process.env['GEMINI_API_KEY'] || '').trim()),
      openaiRealtime: Boolean((process.env['OPENAI_API_KEY'] || '').trim()),
      groqStt: Boolean((process.env['GROQ_API_KEY'] || '').trim()),
    },
    migrations: lastMigrationStatus,
  });
});

app.get('/api/config', async (_req, res) => {
  const sb = getPublicSupabaseConfig();
  const push = getPushServiceStatus();
  const email = getEmailServiceStatus();
  const settings = await getMergedPlatformSettings();

  res.json({
    supabaseEnabled: sb.enabled,
    supabaseUrl: sb.url,
    supabaseAnonKey: sb.anonKey,
    databaseProvider: getDatabaseProvider(),
    realtimeMode: sb.enabled ? 'supabase' : 'websocket',
    platformName: settings.platformName,
    allowRegistration: settings.allowRegistration,
    maintenanceMode: settings.maintenanceMode,
    maintenanceMessage: settings.maintenanceMessage,
    defaultLocale: settings.defaultLocale,
    maxUploadSizeMb: settings.maxUploadSizeMb,
    modulesEnabled: settings.modulesEnabled,
    siteConfig: settings.siteConfig,
    globalBanner: settings.globalBanner,
    gamificationConfig: settings.gamificationConfig,
    pushConfigured: push.configured,
    vapidPublicKey: push.publicKey,
    emailConfigured: email.configured,
  });
});

// Record significant authenticated user actions into the 30-day activity history log
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  res.on('finish', () => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const authedReq = req as AuthRequest;
      const userId = authedReq.profile?.id;
      if (!userId) return;
      const classified = classifyApiActivity(req.method, req.originalUrl || req.path);
      if (classified) {
        void recordUserActivity({
          userId,
          eventType: classified.eventType,
          route: classified.route,
          subTab: classified.subTab,
          activity: classified.activity,
          roomContext: classified.roomContext || '',
          metadata: { method: req.method, path: req.path },
        });
      }
    }
  });
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/academic', academicRoutes);
app.use('/api/classes', classesRoutes);
app.use('/api/social', socialRoutes);
app.use('/api/gamification', gamificationRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/admin/party', adminPartyRoutes);
app.use('/api/admin/creator', adminCreatorRoutes);
app.use('/api/admin', adminExtendedRoutes);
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
app.use('/api/party', partyRoutes);
app.use('/api/connect', connectRoutes);
app.use('/api/creator', creatorRoutes);
app.use('/api/dictionary', dictionaryRoutes);
app.use('/api/games', gamesRoutes);
app.use('/api/voice', voiceRoutes);
app.use('/api/family', familyRoutes);
app.use('/api/activities', activitiesRoutes);
app.use('/api/quiz-arena', quizArenaRoutes);
app.use('/api/missions', missionsRoutes);
app.use('/api/seasons', seasonsRoutes);
app.use('/api/portfolio', portfolioRoutes);
app.use('/api/resource-exchange', resourceExchangeRoutes);
app.use('/api/admin/advanced', adminAdvancedRoutes);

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
attachVoiceWebSocketServer(httpServer);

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
        void ensureAdvancedCatalogsSeeded();
        void syncSeasonLifecycles(true);
        void cleanupExpiredTempDocuments();
        void recoverStaleJobs(120);
        void pruneExpiredActivityLogs(true);
        startPartyClockTicker();
        startQuizArenaClockTicker();
        startGradePublicationTicker();
      }
    });

    // Periodic sweep for expired temporary AI documents & >30d user activity history (every 15 minutes)
    setInterval(() => {
      void cleanupExpiredTempDocuments();
      void pruneExpiredActivityLogs(false);
    }, 15 * 60_000).unref();

    // Periodic recovery for stale AI queue jobs & season lifecycle transitions (every 60s)
    setInterval(() => {
      void recoverStaleJobs(120);
      void syncSeasonLifecycles();
    }, 60_000).unref();
  }
}

bootstrap();
