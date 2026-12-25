import { Router } from 'express';
import { config, isGeminiConfigured, isGoogleOAuthConfigured } from '../config.js';
import { getGoogleConnectionStatus } from '../services/google.js';
import { extractSessionToken, hashSessionToken } from '../utils/auth.js';
import { getDb, normalizeRow } from '../db/index.js';
import { DEFAULT_TIMEZONE, getFormattedDateTime } from '../utils/timezone.js';

export const healthRouter = Router();

healthRouter.get('/', (req, res) => {
  // Optional user lookup so authenticated health checks reflect their own Google link status
  let userId: string | undefined;
  const token = extractSessionToken(req);
  if (token) {
    const db = getDb();
    const row = normalizeRow<{ user_id: string; expires_at: number }>(
      db.prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?').get(hashSessionToken(token))
    );
    if (row && row.expires_at > Date.now()) {
      userId = row.user_id;
    }
  }

  res.json({
    status: 'ok',
    name: 'RamVerse AI',
    timestamp: new Date().toISOString(),
    timezone: DEFAULT_TIMEZONE,
    localTime: getFormattedDateTime(new Date(), DEFAULT_TIMEZONE),
    gemini: {
      configured: isGeminiConfigured(),
      model: config.geminiModel,
    },
    google: {
      ...getGoogleConnectionStatus(userId),
      configured: isGoogleOAuthConfigured(),
    },
  });
});
