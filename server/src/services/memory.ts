import { getDb, normalizeRow, normalizeRows } from '../db/index.js';
import { getDateKeyInTimezone, getFormattedDateTime, getNowIso, DEFAULT_TIMEZONE } from '../utils/timezone.js';

export function isMemoryEnabled(userId: string): boolean {
  const db = getDb();
  const row = normalizeRow<{ value: string }>(
    db.prepare('SELECT value FROM settings WHERE key = ?').get(`memory_enabled:${userId}`)
  );
  if (!row) return true; // Enabled by default
  return row.value !== 'false';
}

export function setMemoryEnabled(userId: string, enabled: boolean): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(`memory_enabled:${userId}`, String(enabled), getNowIso());
}

export interface MemoryRecord {
  id: string;
  category: string;
  content: string;
  source: string;
  created_at: string;
  updated_at: string;
}

export interface TaskRecord {
  id: string;
  title: string;
  description: string;
  priority: string;
  status: string;
  due_date: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface ReminderRecord {
  id: string;
  title: string;
  notes: string;
  remind_at: string;
  timezone: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export function buildPersonalContextSummary(userId: string): string {
  const db = getDb();
  const memoryActive = isMemoryEnabled(userId);
  const memories = memoryActive
    ? normalizeRows<MemoryRecord>(
        db
          .prepare(
            'SELECT id, category, content, source, created_at, updated_at FROM memories WHERE user_id = ? ORDER BY updated_at DESC LIMIT 40'
          )
          .all(userId)
      )
    : [];
  const pendingTasks = normalizeRows<TaskRecord>(
    db
      .prepare(
        "SELECT id, title, description, priority, status, due_date, created_at, updated_at, completed_at FROM tasks WHERE user_id = ? AND status != 'completed' ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, COALESCE(due_date, '9999-12-31') ASC LIMIT 20"
      )
      .all(userId)
  );
  const upcomingReminders = normalizeRows<ReminderRecord>(
    db
      .prepare(
        "SELECT id, title, notes, remind_at, timezone, status, created_at, updated_at FROM reminders WHERE user_id = ? AND status = 'scheduled' ORDER BY remind_at ASC LIMIT 15"
      )
      .all(userId)
  );

  const now = new Date();
  const lines: string[] = [
    `Current local time (${DEFAULT_TIMEZONE}): ${getFormattedDateTime(now, DEFAULT_TIMEZONE)}`,
    `Today's date (${DEFAULT_TIMEZONE}): ${getDateKeyInTimezone(now, DEFAULT_TIMEZONE)}`,
    `Current UTC ISO timestamp: ${now.toISOString()}`,
  ];

  if (!memoryActive) {
    lines.push('\nSaved personal memories: PAUSED by user privacy setting (do NOT save or retrieve memories).');
  } else if (memories.length > 0) {
    lines.push('\nSaved personal memories & preferences:');
    for (const mem of memories) {
      lines.push(`- [${mem.category}] (id:${mem.id}) ${mem.content}`);
    }
  } else {
    lines.push('\nSaved personal memories: None yet.');
  }

  if (pendingTasks.length > 0) {
    lines.push('\nCurrent pending/in-progress tasks:');
    for (const task of pendingTasks) {
      const due = task.due_date ? ` | due: ${task.due_date}` : '';
      lines.push(`- [${task.priority.toUpperCase()}] (id:${task.id}) ${task.title} (${task.status}${due})`);
    }
  } else {
    lines.push('\nCurrent pending tasks: None.');
  }

  if (upcomingReminders.length > 0) {
    lines.push('\nUpcoming scheduled reminders:');
    for (const rem of upcomingReminders) {
      const localTime = getFormattedDateTime(new Date(rem.remind_at), DEFAULT_TIMEZONE);
      lines.push(`- (id:${rem.id}) ${rem.title} at ${localTime} (${DEFAULT_TIMEZONE})`);
    }
  } else {
    lines.push('\nUpcoming reminders: None.');
  }

  return lines.join('\n');
}
