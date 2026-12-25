import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { getDb, normalizeRows } from '../db/index.js';
import { AppError } from '../middleware/errorHandler.js';

export const privacyRouter = Router();

const purgeSchema = z.object({
  category: z.enum([
    'conversations',
    'memories',
    'tasks',
    'reminders',
    'documents',
    'oauth_tokens',
    'all',
  ]),
  confirmText: z.literal('DELETE', {
    errorMap: () => ({ message: 'Type DELETE to confirm this destructive action.' }),
  }),
});

privacyRouter.get('/summary', (req, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const counts = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM conversations WHERE user_id = ?) AS conversations,
        (SELECT COUNT(*) FROM messages m INNER JOIN conversations c ON c.id = m.conversation_id WHERE c.user_id = ?) AS messages,
        (SELECT COUNT(*) FROM memories WHERE user_id = ?) AS memories,
        (SELECT COUNT(*) FROM tasks WHERE user_id = ?) AS tasks,
        (SELECT COUNT(*) FROM reminders WHERE user_id = ?) AS reminders,
        (SELECT COUNT(*) FROM documents WHERE user_id = ?) AS documents,
        (SELECT COUNT(*) FROM pending_actions WHERE user_id = ?) AS pending_actions,
        (SELECT COUNT(*) FROM oauth_tokens WHERE user_id = ?) AS oauth_tokens`
    )
    .get(userId, userId, userId, userId, userId, userId, userId, userId) as Record<string, number>;

  res.json({ counts: { ...counts } });
});

privacyRouter.get('/export', (req, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const payload = {
    exportedAt: new Date().toISOString(),
    account: req.user,
    conversations: normalizeRows(
      db.prepare('SELECT * FROM conversations WHERE user_id = ? ORDER BY created_at ASC').all(userId)
    ),
    messages: normalizeRows(
      db
        .prepare(
          'SELECT m.* FROM messages m INNER JOIN conversations c ON c.id = m.conversation_id WHERE c.user_id = ? ORDER BY m.created_at ASC'
        )
        .all(userId)
    ),
    memories: normalizeRows(
      db.prepare('SELECT * FROM memories WHERE user_id = ? ORDER BY created_at ASC').all(userId)
    ),
    tasks: normalizeRows(
      db.prepare('SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at ASC').all(userId)
    ),
    reminders: normalizeRows(
      db.prepare('SELECT * FROM reminders WHERE user_id = ? ORDER BY created_at ASC').all(userId)
    ),
    documents: normalizeRows(
      db
        .prepare(
          'SELECT id, original_name, size_bytes, page_count, text_length, created_at FROM documents WHERE user_id = ? ORDER BY created_at ASC'
        )
        .all(userId)
    ),
    googleAccountConnected: Boolean(
      db
        .prepare("SELECT provider FROM oauth_tokens WHERE user_id = ? AND provider = 'google'")
        .get(userId)
    ),
  };

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="ramverse-ai-personal-data.json"');
  res.send(JSON.stringify(payload, null, 2));
});

privacyRouter.delete('/purge', (req, res, next) => {
  try {
    const parsed = purgeSchema.parse(req.body);
    const db = getDb();
    const userId = req.user!.id;

    const removeUserUploadedFiles = () => {
      const docs = normalizeRows<{ filename: string }>(
        db.prepare('SELECT filename FROM documents WHERE user_id = ?').all(userId)
      );
      for (const doc of docs) {
        const filePath = path.join(config.uploadDir, doc.filename);
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
    };

    if (parsed.category === 'all') {
      removeUserUploadedFiles();
      db.prepare(
        'DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE user_id = ?)'
      ).run(userId);
      db.prepare('DELETE FROM conversations WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM memories WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM tasks WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM reminders WHERE user_id = ?').run(userId);
      db.prepare(
        'DELETE FROM document_chunks WHERE document_id IN (SELECT id FROM documents WHERE user_id = ?)'
      ).run(userId);
      db.prepare('DELETE FROM documents WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM pending_actions WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM oauth_tokens WHERE user_id = ?').run(userId);
    } else if (parsed.category === 'conversations') {
      db.prepare(
        'DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE user_id = ?)'
      ).run(userId);
      db.prepare('DELETE FROM conversations WHERE user_id = ?').run(userId);
    } else if (parsed.category === 'memories') {
      db.prepare('DELETE FROM memories WHERE user_id = ?').run(userId);
    } else if (parsed.category === 'tasks') {
      db.prepare('DELETE FROM tasks WHERE user_id = ?').run(userId);
    } else if (parsed.category === 'reminders') {
      db.prepare('DELETE FROM reminders WHERE user_id = ?').run(userId);
    } else if (parsed.category === 'documents') {
      removeUserUploadedFiles();
      db.prepare(
        'DELETE FROM document_chunks WHERE document_id IN (SELECT id FROM documents WHERE user_id = ?)'
      ).run(userId);
      db.prepare('DELETE FROM documents WHERE user_id = ?').run(userId);
    } else if (parsed.category === 'oauth_tokens') {
      db.prepare('DELETE FROM oauth_tokens WHERE user_id = ?').run(userId);
    } else {
      throw new AppError(400, 'Invalid purge category.', 'INVALID_CATEGORY');
    }

    res.json({ purged: true, category: parsed.category });
  } catch (err) {
    next(err);
  }
});
