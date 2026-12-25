import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, normalizeRow, normalizeRows } from '../db/index.js';
import { AppError } from '../middleware/errorHandler.js';
import { DEFAULT_TIMEZONE, getNowIso } from '../utils/timezone.js';

export const remindersRouter = Router();

const statusEnum = z.enum(['scheduled', 'notified', 'completed', 'dismissed']);

const createReminderSchema = z.object({
  title: z.string().trim().min(1, 'Reminder title is required.').max(200),
  notes: z.string().trim().max(1500).optional().default(''),
  remind_at: z.string().trim().refine((v) => !Number.isNaN(new Date(v).getTime()), {
    message: 'remind_at must be a valid date/time string.',
  }),
  timezone: z.string().trim().default(DEFAULT_TIMEZONE),
});

const updateReminderSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  notes: z.string().trim().max(1500).optional(),
  remind_at: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), { message: 'Invalid date/time.' })
    .optional(),
  status: statusEnum.optional(),
});

remindersRouter.get('/', (req, res) => {
  const db = getDb();
  const reminders = normalizeRows(
    db
      .prepare(
        `SELECT * FROM reminders WHERE user_id = ?
         ORDER BY
           CASE status WHEN 'scheduled' THEN 0 WHEN 'notified' THEN 1 ELSE 2 END ASC,
           remind_at ASC`
      )
      .all(req.user!.id)
  );
  res.json({ reminders, timezone: DEFAULT_TIMEZONE });
});

remindersRouter.get('/due', (req, res) => {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const dueReminders = normalizeRows(
    db
      .prepare(
        "SELECT * FROM reminders WHERE user_id = ? AND status = 'scheduled' AND remind_at <= ? ORDER BY remind_at ASC"
      )
      .all(req.user!.id, nowIso)
  );
  res.json({ dueReminders, serverTime: nowIso, timezone: DEFAULT_TIMEZONE });
});

remindersRouter.post('/', (req, res, next) => {
  try {
    const parsed = createReminderSchema.parse(req.body);
    const db = getDb();
    const userId = req.user!.id;
    const id = crypto.randomUUID();
    const now = getNowIso();
    const remindAtUtc = new Date(parsed.remind_at).toISOString();

    db.prepare(
      'INSERT INTO reminders (id, user_id, title, notes, remind_at, timezone, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, userId, parsed.title, parsed.notes, remindAtUtc, parsed.timezone || DEFAULT_TIMEZONE, 'scheduled', now, now);

    const reminder = normalizeRow(
      db.prepare('SELECT * FROM reminders WHERE id = ? AND user_id = ?').get(id, userId)
    );
    res.status(201).json({ reminder });
  } catch (err) {
    next(err);
  }
});

remindersRouter.patch('/:id', (req, res, next) => {
  try {
    const parsed = updateReminderSchema.parse(req.body);
    const db = getDb();
    const userId = req.user!.id;
    const id = String(req.params.id);
    const existing = normalizeRow<{
      id: string;
      title: string;
      notes: string;
      remind_at: string;
      status: string;
    }>(db.prepare('SELECT * FROM reminders WHERE id = ? AND user_id = ?').get(id, userId));

    if (!existing) {
      throw new AppError(404, 'Reminder not found.', 'NOT_FOUND');
    }

    const nextRemindAt = parsed.remind_at ? new Date(parsed.remind_at).toISOString() : existing.remind_at;
    db.prepare(
      'UPDATE reminders SET title = ?, notes = ?, remind_at = ?, status = ?, updated_at = ? WHERE id = ? AND user_id = ?'
    ).run(
      parsed.title ?? existing.title,
      parsed.notes ?? existing.notes,
      nextRemindAt,
      parsed.status ?? existing.status,
      getNowIso(),
      id,
      userId
    );

    const reminder = normalizeRow(
      db.prepare('SELECT * FROM reminders WHERE id = ? AND user_id = ?').get(id, userId)
    );
    res.json({ reminder });
  } catch (err) {
    next(err);
  }
});

remindersRouter.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const id = String(req.params.id);
    const result = db.prepare('DELETE FROM reminders WHERE id = ? AND user_id = ?').run(id, req.user!.id);
    if (result.changes === 0) {
      throw new AppError(404, 'Reminder not found.', 'NOT_FOUND');
    }
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});
