import { Router } from 'express';
import { isGeminiConfigured } from '../config.js';
import { getDb, normalizeRows } from '../db/index.js';
import { getGoogleConnectionStatus } from '../services/google.js';
import {
  DEFAULT_TIMEZONE,
  getDateKeyInTimezone,
  getFormattedDateTime,
  getGreeting,
} from '../utils/timezone.js';

export const dashboardRouter = Router();

dashboardRouter.get('/', (req, res) => {
  const db = getDb();
  const userId = req.user!.id;
  const now = new Date();
  const todayKey = getDateKeyInTimezone(now, DEFAULT_TIMEZONE);

  const todaysTasks = normalizeRows(
    db
      .prepare(
        `SELECT * FROM tasks
         WHERE user_id = ? AND status != 'completed' AND (due_date = ? OR due_date IS NULL)
         ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, COALESCE(due_date, '9999-12-31') ASC
         LIMIT 8`
      )
      .all(userId, todayKey)
  );

  const upcomingReminders = normalizeRows(
    db
      .prepare(
        `SELECT * FROM reminders
         WHERE user_id = ? AND status IN ('scheduled', 'notified')
         ORDER BY remind_at ASC
         LIMIT 6`
      )
      .all(userId)
  );

  const recentConversations = normalizeRows(
    db
      .prepare(
        `SELECT c.id, c.title, c.created_at, c.updated_at,
                (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count,
                (SELECT m.content FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message
         FROM conversations c
         WHERE c.user_id = ?
         ORDER BY c.updated_at DESC
         LIMIT 5`
      )
      .all(userId)
  );

  const pendingActions = normalizeRows(
    db
      .prepare(
        "SELECT * FROM pending_actions WHERE user_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 5"
      )
      .all(userId)
  );

  const statsRow = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM tasks WHERE user_id = ? AND status != 'completed') AS pending_tasks,
        (SELECT COUNT(*) FROM tasks WHERE user_id = ? AND status = 'completed') AS completed_tasks,
        (SELECT COUNT(*) FROM reminders WHERE user_id = ? AND status = 'scheduled') AS scheduled_reminders,
        (SELECT COUNT(*) FROM memories WHERE user_id = ?) AS total_memories,
        (SELECT COUNT(*) FROM documents WHERE user_id = ?) AS total_documents,
        (SELECT COUNT(*) FROM conversations WHERE user_id = ?) AS total_conversations`
    )
    .get(userId, userId, userId, userId, userId, userId) as Record<string, number>;

  res.json({
    greeting: getGreeting(now, DEFAULT_TIMEZONE),
    timezone: DEFAULT_TIMEZONE,
    localTime: getFormattedDateTime(now, DEFAULT_TIMEZONE),
    todayKey,
    isoTime: now.toISOString(),
    systemStatus: {
      geminiConfigured: isGeminiConfigured(),
      googleConnected: getGoogleConnectionStatus(userId).connected,
      database: 'online',
    },
    stats: { ...statsRow },
    todaysTasks,
    upcomingReminders,
    recentConversations,
    pendingActions,
  });
});
