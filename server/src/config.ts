import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');
const projectRoot = path.resolve(serverRoot, '..');

// Load .env from project root first, then allow server/.env overrides (no-op if files do not exist in production)
dotenv.config({ path: path.join(projectRoot, '.env') });
dotenv.config({ path: path.join(serverRoot, '.env'), override: true });

const nodeEnv = (process.env.NODE_ENV || 'development').trim();
const isProduction = nodeEnv === 'production';

// Render automatically sets RENDER_EXTERNAL_URL (e.g. https://ramverse-ai.onrender.com)
const renderExternalUrl = (process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/$/, '');

const dbPathEnv = process.env.DATABASE_PATH || './data/nova.db';
const uploadDirEnv = process.env.UPLOAD_DIR || './data/uploads';

const clientOriginEnv = (process.env.CLIENT_ORIGIN || '').trim();
const resolvedClientOrigin = clientOriginEnv || renderExternalUrl || (isProduction ? '' : 'http://localhost:5173');

const googleRedirectEnv = (process.env.GOOGLE_REDIRECT_URI || '').trim();
const resolvedGoogleRedirectUri =
  googleRedirectEnv ||
  (renderExternalUrl
    ? `${renderExternalUrl}/api/integrations/google/callback`
    : isProduction
      ? ''
      : 'http://localhost:3001/api/integrations/google/callback');

export const config = {
  port: Number(process.env.PORT) || 3001,
  nodeEnv,
  isProduction,
  renderExternalUrl,
  clientOrigin: resolvedClientOrigin,
  timezone: process.env.TIMEZONE || 'Asia/Kolkata',
  serverRoot,
  projectRoot,
  databasePath: path.isAbsolute(dbPathEnv) ? dbPathEnv : path.resolve(serverRoot, dbPathEnv),
  uploadDir: path.isAbsolute(uploadDirEnv) ? uploadDirEnv : path.resolve(serverRoot, uploadDirEnv),
  maxPdfSizeBytes: (Number(process.env.MAX_PDF_SIZE_MB) || 15) * 1024 * 1024,
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  encryptionKey: (process.env.ENCRYPTION_KEY || '').trim(),
  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  googleRedirectUri: resolvedGoogleRedirectUri,
};

export function isGeminiConfigured(): boolean {
  return Boolean(
    config.geminiApiKey &&
      config.geminiApiKey !== 'your_gemini_api_key_here' &&
      config.geminiApiKey.length > 10
  );
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(config.googleClientId && config.googleClientSecret && config.googleRedirectUri);
}
