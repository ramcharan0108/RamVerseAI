import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, normalizeRow, normalizeRows } from '../db/index.js';
import { AppError } from '../middleware/errorHandler.js';
import { DEFAULT_TIMEZONE, getDateKeyInTimezone, getNowIso } from '../utils/timezone.js';

export const tasksRouter = Router();

const priorityEnum = z.enum(['low', 'medium', 'high']);
const statusEnum = z.enum(['pending', 'in_progress', 'completed']);

const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required.').max(200),
  description: z.string().trim().max(2000).optional().default(''),
  priority: priorityEnum.default('medium'),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'due_date must be YYYY-MM-DD')
    .nullable()
    .optional(),
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  priority: priorityEnum.optional(),
  status: statusEnum.optional(),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'due_date must be YYYY-MM-DD')
    .nullable()
    .optional(),
});

tasksRouter.get('/', (req, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const priority = typeof req.query.priority === 'string' ? req.query.priority.trim() : '';
  const scope = typeof req.query.scope === 'string' ? req.query.scope.trim() : '';

  const conditions: string[] = ['user_id = ?'];
  const params: string[] = [userId];

  if (status && status !== 'all') {
    if (status === 'active') {
      conditions.push("status != 'completed'");
    } else {
      conditions.push('status = ?');
      params.push(status);
    }
  }
  if (priority && priority !== 'all') {
    conditions.push('priority = ?');
    params.push(priority);
  }
  if (scope === 'today') {
    conditions.push('due_date = ?');
    params.push(getDateKeyInTimezone(new Date(), DEFAULT_TIMEZONE));
  }

  const tasks = normalizeRows(
    db
      .prepare(
        `SELECT * FROM tasks WHERE ${conditions.join(' AND ')}
         ORDER BY
           CASE status WHEN 'completed' THEN 1 ELSE 0 END ASC,
           CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END ASC,
           COALESCE(due_date, '9999-12-31') ASC,
           created_at DESC`
      )
      .all(...params)
  );

  res.json({ tasks });
});

tasksRouter.post('/', (req, res, next) => {
  try {
    const parsed = createTaskSchema.parse(req.body);
    const db = getDb();
    const userId = req.user!.id;
    const id = crypto.randomUUID();
    const now = getNowIso();

    db.prepare(
      'INSERT INTO tasks (id, user_id, title, description, priority, status, due_date, created_at, updated_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)'
    ).run(id, userId, parsed.title, parsed.description, parsed.priority, 'pending', parsed.due_date ?? null, now, now);

    const task = normalizeRow(
      db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').get(id, userId)
    );
    res.status(201).json({ task });
  } catch (err) {
    next(err);
  }
});

tasksRouter.patch('/:id', (req, res, next) => {
  try {
    const parsed = updateTaskSchema.parse(req.body);
    const db = getDb();
    const userId = req.user!.id;
    const id = String(req.params.id);
    const existing = normalizeRow<{
      id: string;
      title: string;
      description: string;
      priority: string;
      status: string;
      due_date: string | null;
      completed_at: string | null;
    }>(db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').get(id, userId));

    if (!existing) {
      throw new AppError(404, 'Task not found.', 'NOT_FOUND');
    }

    const now = getNowIso();
    const nextStatus = parsed.status ?? existing.status;
    let completedAt = existing.completed_at;
    if (nextStatus === 'completed' && !existing.completed_at) {
      completedAt = now;
    } else if (nextStatus !== 'completed') {
      completedAt = null;
    }

    const nextDueDate = parsed.due_date === undefined ? existing.due_date : parsed.due_date;

    db.prepare(
      'UPDATE tasks SET title = ?, description = ?, priority = ?, status = ?, due_date = ?, updated_at = ?, completed_at = ? WHERE id = ? AND user_id = ?'
    ).run(
      parsed.title ?? existing.title,
      parsed.description ?? existing.description,
      parsed.priority ?? existing.priority,
      nextStatus,
      nextDueDate,
      now,
      completedAt,
      id,
      userId
    );

    const task = normalizeRow(
      db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').get(id, userId)
    );
    res.json({ task });
  } catch (err) {
    next(err);
  }
});

tasksRouter.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const id = String(req.params.id);
    const result = db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').run(id, req.user!.id);
    if (result.changes === 0) {
      throw new AppError(404, 'Task not found.', 'NOT_FOUND');
    }
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});
