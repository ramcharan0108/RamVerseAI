import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config, isGeminiConfigured, isGoogleOAuthConfigured } from './config.js';
import { closeDb, getDb } from './db/index.js';
import { requireAuth } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { authRouter } from './routes/auth.js';
import { chatRouter } from './routes/chat.js';
import { dashboardRouter } from './routes/dashboard.js';
import { documentsRouter } from './routes/documents.js';
import { healthRouter } from './routes/health.js';
import { integrationsRouter } from './routes/integrations.js';
import { memoriesRouter } from './routes/memories.js';
import { privacyRouter } from './routes/privacy.js';
import { remindersRouter } from './routes/reminders.js';
import { tasksRouter } from './routes/tasks.js';

// Initialize SQLite database, schema & migrations before accepting traffic
getDb();

const app = express();

// Trust first reverse proxy (Railway, Render, Cloudflare, Nginx) so Secure cookies work on HTTPS
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

const configuredOrigins = config.clientOrigin
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

const devOrigins = config.isProduction ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173'];
const allowedOrigins = new Set([
  ...configuredOrigins,
  ...(config.renderExternalUrl ? [config.renderExternalUrl] : []),
  ...devOrigins,
]);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow same-origin requests (production Express serving client/dist) and non-browser probes
      if (!origin || allowedOrigins.has(origin.replace(/\/$/, ''))) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin ${origin} is not allowed by CORS`));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '2mb' }));

// Public routes
app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);

// Integrations router handles public /google/callback internally and protects all other endpoints
app.use('/api/integrations', integrationsRouter);

// Authenticated user-scoped API routes
app.use('/api/dashboard', requireAuth, dashboardRouter);
app.use('/api/chat', requireAuth, chatRouter);
app.use('/api/memories', requireAuth, memoriesRouter);
app.use('/api/tasks', requireAuth, tasksRouter);
app.use('/api/reminders', requireAuth, remindersRouter);
app.use('/api/documents', requireAuth, documentsRouter);
app.use('/api/privacy', requireAuth, privacyRouter);

// Serve built frontend in production if present
const clientDist = path.resolve(config.projectRoot, 'client', 'dist');
if (config.isProduction && fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// 404 for unknown API routes
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
});

app.use(errorHandler);

const server = app.listen(config.port, '0.0.0.0', () => {
  const endpoint = config.renderExternalUrl || `0.0.0.0:${config.port}`;
  console.log(`\n  RamVerse AI Backend online (${config.nodeEnv}) at ${endpoint}`);
  console.log(`  Timezone: ${config.timezone}`);
  console.log(`  Database: ${config.databasePath}`);
  console.log(`  Static UI: ${config.isProduction && fs.existsSync(clientDist) ? clientDist : 'Vite dev server'}`);
  console.log(
    `  Gemini API: ${isGeminiConfigured() ? `Configured (${config.geminiModel})` : 'NOT CONFIGURED (set GEMINI_API_KEY env var)'}`
  );
  console.log(
    `  Google OAuth: ${isGoogleOAuthConfigured() ? 'Configured' : 'Not configured (optional)'}\n`
  );
});

function shutdown() {
  server.close(() => {
    closeDb();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
