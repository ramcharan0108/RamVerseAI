import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { claimLegacyDataForFirstUser, getDb, normalizeRow } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  clearSessionCookie,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  SESSION_TTL_MS,
  setSessionCookie,
  verifyPassword,
} from '../utils/auth.js';
import { getNowIso } from '../utils/timezone.js';

export const authRouter = Router();

const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many authentication attempts. Please try again in a few minutes.',
});

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

function createSession(userId: string): string {
  const db = getDb();
  // Clean expired sessions opportunistically
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, userId, Date.now() + SESSION_TTL_MS, getNowIso());
  return token;
}

authRouter.post('/register', authRateLimit, (req, res, next) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const db = getDb();
    const email = parsed.email.toLowerCase();

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      throw new AppError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
    }

    const userCountRow = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
    const isFirstUser = userCountRow.count === 0;

    const id = crypto.randomUUID();
    const now = getNowIso();
    const passwordHash = hashPassword(parsed.password);

    db.prepare(
      'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(id, parsed.name, email, passwordHash, now);

    // Preserve pre-existing local data for the very first account created
    if (isFirstUser) {
      claimLegacyDataForFirstUser(id);
    }

    const token = createSession(id);
    setSessionCookie(req, res, token);

    res.status(201).json({
      user: { id, name: parsed.name, email, created_at: now },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', authRateLimit, (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const db = getDb();
    const email = parsed.email.toLowerCase();

    const user = normalizeRow<{
      id: string;
      name: string;
      email: string;
      password_hash: string;
      created_at: string;
    }>(db.prepare('SELECT * FROM users WHERE email = ?').get(email));

    if (!user || !verifyPassword(parsed.password, user.password_hash)) {
      throw new AppError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    const token = createSession(user.id);
    setSessionCookie(req, res, token);

    res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        created_at: user.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, (req, res) => {
  const db = getDb();
  if (req.sessionTokenHash) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionTokenHash);
  }
  clearSessionCookie(req, res);
  res.json({ loggedOut: true });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

authRouter.post('/change-password', requireAuth, (req, res, next) => {
  try {
    const parsed = changePasswordSchema.parse(req.body);
    const db = getDb();
    const userId = req.user!.id;

    const row = normalizeRow<{ password_hash: string }>(
      db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId)
    );
    if (!row || !verifyPassword(parsed.currentPassword, row.password_hash)) {
      throw new AppError(401, 'Current password is incorrect.', 'INVALID_CREDENTIALS');
    }

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(parsed.newPassword),
      userId
    );
    // Revoke other active sessions for this user
    if (req.sessionTokenHash) {
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(
        userId,
        req.sessionTokenHash
      );
    }

    res.json({ updated: true });
  } catch (err) {
    next(err);
  }
});
