import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, normalizeRow, normalizeRows } from '../db/index.js';
import { AppError } from '../middleware/errorHandler.js';
import { isMemoryEnabled, setMemoryEnabled } from '../services/memory.js';
import { getNowIso } from '../utils/timezone.js';

export const memoriesRouter = Router();

const memorySettingsSchema = z.object({
  enabled: z.boolean(),
});

memoriesRouter.get('/settings', (req, res) => {
  res.json({ enabled: isMemoryEnabled(req.user!.id) });
});

memoriesRouter.patch('/settings', (req, res, next) => {
  try {
    const parsed = memorySettingsSchema.parse(req.body);
    setMemoryEnabled(req.user!.id, parsed.enabled);
    res.json({ enabled: parsed.enabled });
  } catch (err) {
    next(err);
  }
});

const categoryEnum = z.enum(['preference', 'personal', 'work', 'goal', 'fact', 'other']);

const createMemorySchema = z.object({
  category: categoryEnum.default('other'),
  content: z.string().trim().min(1, 'Memory content is required.').max(2000),
});

const updateMemorySchema = z.object({
  category: categoryEnum.optional(),
  content: z.string().trim().min(1).max(2000).optional(),
});

memoriesRouter.get('/', (req, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  const conditions: string[] = ['user_id = ?'];
  const params: string[] = [userId];

  if (category && category !== 'all') {
    conditions.push('category = ?');
    params.push(category);
  }
  if (search) {
    conditions.push('content LIKE ?');
    params.push(`%${search}%`);
  }

  const memories = normalizeRows(
    db.prepare(`SELECT * FROM memories WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC`).all(...params)
  );
  res.json({ memories, memoryEnabled: isMemoryEnabled(userId) });
});

memoriesRouter.post('/', (req, res, next) => {
  try {
    const parsed = createMemorySchema.parse(req.body);
    const db = getDb();
    const userId = req.user!.id;
    const id = crypto.randomUUID();
    const now = getNowIso();

    db.prepare(
      'INSERT INTO memories (id, user_id, category, content, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, userId, parsed.category, parsed.content, 'manual', now, now);

    const memory = normalizeRow(
      db.prepare('SELECT * FROM memories WHERE id = ? AND user_id = ?').get(id, userId)
    );
    res.status(201).json({ memory });
  } catch (err) {
    next(err);
  }
});

memoriesRouter.patch('/:id', (req, res, next) => {
  try {
    const parsed = updateMemorySchema.parse(req.body);
    const db = getDb();
    const userId = req.user!.id;
    const id = String(req.params.id);
    const existing = normalizeRow<{ id: string; category: string; content: string }>(
      db.prepare('SELECT * FROM memories WHERE id = ? AND user_id = ?').get(id, userId)
    );
    if (!existing) {
      throw new AppError(404, 'Memory not found.', 'NOT_FOUND');
    }

    const updatedCategory = parsed.category ?? existing.category;
    const updatedContent = parsed.content ?? existing.content;
    db.prepare(
      'UPDATE memories SET category = ?, content = ?, updated_at = ? WHERE id = ? AND user_id = ?'
    ).run(updatedCategory, updatedContent, getNowIso(), id, userId);

    const memory = normalizeRow(
      db.prepare('SELECT * FROM memories WHERE id = ? AND user_id = ?').get(id, userId)
    );
    res.json({ memory });
  } catch (err) {
    next(err);
  }
});

memoriesRouter.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const id = String(req.params.id);
    const result = db.prepare('DELETE FROM memories WHERE id = ? AND user_id = ?').run(id, req.user!.id);
    if (result.changes === 0) {
      throw new AppError(404, 'Memory not found.', 'NOT_FOUND');
    }
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});
