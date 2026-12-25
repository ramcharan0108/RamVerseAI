import type { NextFunction, Request, Response } from 'express';
import { getDb, normalizeRow } from '../db/index.js';
import { extractSessionToken, hashSessionToken } from '../utils/auth.js';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  created_at: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      sessionTokenHash?: string;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractSessionToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.', code: 'AUTH_REQUIRED' });
    return;
  }

  const db = getDb();
  const tokenHash = hashSessionToken(token);
  const row = normalizeRow<{
    id: string;
    name: string;
    email: string;
    created_at: string;
    expires_at: number;
  }>(
    db
      .prepare(
        `SELECT u.id, u.name, u.email, u.created_at, s.expires_at
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash)
  );

  if (!row || row.expires_at <= Date.now()) {
    if (row) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    res.status(401).json({ error: 'Session expired. Please sign in again.', code: 'SESSION_EXPIRED' });
    return;
  }

  req.user = {
    id: row.id,
    name: row.name,
    email: row.email,
    created_at: row.created_at,
  };
  req.sessionTokenHash = tokenHash;
  next();
}
