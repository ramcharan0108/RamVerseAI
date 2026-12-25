import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { getDb, normalizeRow, normalizeRows } from '../db/index.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  generateChatResponse,
  generateConversationTitle,
  streamChatResponse,
  type AiMode,
} from '../services/gemini.js';
import { createGoogleCalendarEvent, sendGmailMessage } from '../services/google.js';
import { getNowIso } from '../utils/timezone.js';

export const chatRouter = Router();

const aiRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 25,
  message: 'Too many AI messages in a minute. Please pause briefly before sending another.',
});

const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
});

const renameConversationSchema = z.object({
  title: z.string().trim().min(1).max(120),
});

const aiModeEnum = z.enum([
  'general',
  'education',
  'coding',
  'writing',
  'creative',
  'productivity',
]);

const sendMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty.').max(12_000),
  documentId: z.string().trim().optional().nullable(),
  documentIds: z.array(z.string().trim().min(1)).max(4).optional(),
  mode: aiModeEnum.optional().default('general'),
});

const editMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty.').max(12_000),
});

chatRouter.get('/conversations', (req, res) => {
  const db = getDb();
  const rows = normalizeRows(
    db
      .prepare(
        `SELECT c.id, c.title, c.created_at, c.updated_at,
                (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count,
                (SELECT m.content FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message
         FROM conversations c
         WHERE c.user_id = ?
         ORDER BY c.updated_at DESC`
      )
      .all(req.user!.id)
  );
  res.json({ conversations: rows });
});

chatRouter.post('/conversations', (req, res, next) => {
  try {
    const parsed = createConversationSchema.parse(req.body || {});
    const db = getDb();
    const userId = req.user!.id;
    const id = crypto.randomUUID();
    const now = getNowIso();
    const title = parsed.title || 'New Conversation';

    db.prepare(
      'INSERT INTO conversations (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    ).run(id, userId, title, now, now);

    const conversation = normalizeRow(
      db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(id, userId)
    );
    res.status(201).json({ conversation });
  } catch (err) {
    next(err);
  }
});

chatRouter.patch('/conversations/:id', (req, res, next) => {
  try {
    const parsed = renameConversationSchema.parse(req.body);
    const db = getDb();
    const userId = req.user!.id;
    const id = String(req.params.id);
    const result = db
      .prepare('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .run(parsed.title, getNowIso(), id, userId);

    if (result.changes === 0) {
      throw new AppError(404, 'Conversation not found.', 'NOT_FOUND');
    }
    const conversation = normalizeRow(
      db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(id, userId)
    );
    res.json({ conversation });
  } catch (err) {
    next(err);
  }
});

chatRouter.delete('/conversations/:id', (req, res, next) => {
  try {
    const db = getDb();
    const id = String(req.params.id);
    const result = db
      .prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?')
      .run(id, req.user!.id);
    if (result.changes === 0) {
      throw new AppError(404, 'Conversation not found.', 'NOT_FOUND');
    }
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

chatRouter.get('/conversations/:id/messages', (req, res, next) => {
  try {
    const db = getDb();
    const userId = req.user!.id;
    const id = String(req.params.id);
    const convo = normalizeRow(
      db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(id, userId)
    );
    if (!convo) {
      throw new AppError(404, 'Conversation not found.', 'NOT_FOUND');
    }

    const rawMessages = normalizeRows<Record<string, unknown>>(
      db
        .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
        .all(id)
    );

    const messages = rawMessages.map((m) => ({
      ...m,
      toolEvents: m.tool_events_json ? JSON.parse(String(m.tool_events_json)) : [],
    }));

    const pendingActions = normalizeRows<Record<string, unknown>>(
      db
        .prepare(
          'SELECT * FROM pending_actions WHERE conversation_id = ? AND user_id = ? ORDER BY created_at DESC'
        )
        .all(id, userId)
    ).map((a) => ({
      ...a,
      payload: JSON.parse(String(a.payload_json)),
      result: a.result_json ? JSON.parse(String(a.result_json)) : null,
    }));

    res.json({ conversation: convo, messages, pendingActions });
  } catch (err) {
    next(err);
  }
});

chatRouter.post(
  '/conversations/:id/messages',
  aiRateLimit,
  asyncHandler(async (req, res) => {
    const parsed = sendMessageSchema.parse(req.body);
    const db = getDb();
    const userId = req.user!.id;
    const conversationId = String(req.params.id);

    const convo = normalizeRow<{ id: string; title: string }>(
      db
        .prepare('SELECT id, title FROM conversations WHERE id = ? AND user_id = ?')
        .get(conversationId, userId)
    );
    if (!convo) {
      throw new AppError(404, 'Conversation not found.', 'NOT_FOUND');
    }

    const existingCountRow = db
      .prepare('SELECT COUNT(*) AS count FROM messages WHERE conversation_id = ?')
      .get(conversationId) as { count: number };

    const userMsgId = crypto.randomUUID();
    const userNow = getNowIso();
    db.prepare(
      'INSERT INTO messages (id, conversation_id, role, content, document_id, tool_events_json, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)'
    ).run(userMsgId, conversationId, 'user', parsed.content, parsed.documentId || null, userNow);

    let updatedTitle = convo.title;
    if (existingCountRow.count === 0 && convo.title === 'New Conversation') {
      updatedTitle = await generateConversationTitle(parsed.content);
    }

    let aiResult;
    try {
      aiResult = await generateChatResponse({
        userId,
        conversationId,
        userMessage: parsed.content,
        documentId: parsed.documentId || null,
        documentIds: parsed.documentIds,
        mode: parsed.mode as AiMode,
      });
    } catch (err) {
      db.prepare('DELETE FROM messages WHERE id = ?').run(userMsgId);
      throw err;
    }

    const assistantMsgId = crypto.randomUUID();
    const assistantNow = getNowIso();
    db.prepare(
      'INSERT INTO messages (id, conversation_id, role, content, document_id, tool_events_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      assistantMsgId,
      conversationId,
      'assistant',
      aiResult.text,
      parsed.documentId || null,
      JSON.stringify(aiResult.toolEvents),
      assistantNow
    );

    db.prepare('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
      updatedTitle,
      assistantNow,
      conversationId,
      userId
    );

    const userMessage = normalizeRow<Record<string, unknown>>(
      db.prepare('SELECT * FROM messages WHERE id = ?').get(userMsgId)
    );
    const assistantMessage = normalizeRow<Record<string, unknown>>(
      db.prepare('SELECT * FROM messages WHERE id = ?').get(assistantMsgId)
    );

    res.status(201).json({
      title: updatedTitle,
      userMessage: { ...userMessage, toolEvents: [] },
      assistantMessage: {
        ...assistantMessage,
        toolEvents: aiResult.toolEvents,
      },
      pendingActions: aiResult.pendingActions.map((a) => ({
        ...a,
        payload: JSON.parse(a.payload_json),
      })),
    });
  })
);

chatRouter.post(
  '/conversations/:id/messages/stream',
  aiRateLimit,
  async (req, res, next) => {
    let parsed;
    try {
      parsed = sendMessageSchema.parse(req.body);
    } catch (err) {
      next(err);
      return;
    }

    const db = getDb();
    const userId = req.user!.id;
    const conversationId = String(req.params.id);
    const convo = normalizeRow<{ id: string; title: string }>(
      db
        .prepare('SELECT id, title FROM conversations WHERE id = ? AND user_id = ?')
        .get(conversationId, userId)
    );
    if (!convo) {
      next(new AppError(404, 'Conversation not found.', 'NOT_FOUND'));
      return;
    }

    const existingCountRow = db
      .prepare('SELECT COUNT(*) AS count FROM messages WHERE conversation_id = ?')
      .get(conversationId) as { count: number };

    const userMsgId = crypto.randomUUID();
    const userNow = getNowIso();
    db.prepare(
      'INSERT INTO messages (id, conversation_id, role, content, document_id, tool_events_json, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)'
    ).run(userMsgId, conversationId, 'user', parsed.content, parsed.documentId || null, userNow);

    let updatedTitle = convo.title;
    if (existingCountRow.count === 0 && convo.title === 'New Conversation') {
      updatedTitle = await generateConversationTitle(parsed.content);
    }

    const userMessage = normalizeRow<Record<string, unknown>>(
      db.prepare('SELECT * FROM messages WHERE id = ?').get(userMsgId)
    );

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    let clientAborted = false;
    res.on('close', () => {
      clientAborted = true;
    });

    writeEvent('user_message', {
      title: updatedTitle,
      userMessage: { ...userMessage, toolEvents: [] },
    });

    try {
      const aiResult = await streamChatResponse(
        {
          userId,
          conversationId,
          userMessage: parsed.content,
          documentId: parsed.documentId || null,
          documentIds: parsed.documentIds,
          mode: parsed.mode as AiMode,
        },
        {
          onDelta: (text) => writeEvent('delta', { text }),
          onToolEvent: (toolEvent) => writeEvent('tool_event', toolEvent),
          shouldAbort: () => clientAborted,
        }
      );

      if (clientAborted) {
        if (!res.writableEnded) res.end();
        return;
      }

      const assistantMsgId = crypto.randomUUID();
      const assistantNow = getNowIso();
      db.prepare(
        'INSERT INTO messages (id, conversation_id, role, content, document_id, tool_events_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(
        assistantMsgId,
        conversationId,
        'assistant',
        aiResult.text,
        parsed.documentId || null,
        JSON.stringify(aiResult.toolEvents),
        assistantNow
      );

      db.prepare(
        'UPDATE conversations SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?'
      ).run(updatedTitle, assistantNow, conversationId, userId);

      const assistantMessage = normalizeRow<Record<string, unknown>>(
        db.prepare('SELECT * FROM messages WHERE id = ?').get(assistantMsgId)
      );

      writeEvent('done', {
        title: updatedTitle,
        assistantMessage: {
          ...assistantMessage,
          toolEvents: aiResult.toolEvents,
        },
        pendingActions: aiResult.pendingActions.map((a) => ({
          ...a,
          payload: JSON.parse(a.payload_json),
        })),
      });
    } catch (err) {
      db.prepare('DELETE FROM messages WHERE id = ?').run(userMsgId);
      const code = err instanceof AppError ? err.code : 'INTERNAL_ERROR';
      const message = err instanceof Error ? err.message : 'Streaming failed.';
      writeEvent('error', { error: message, code });
    } finally {
      if (!res.writableEnded) res.end();
    }
  }
);

// Edit a user message and truncate subsequent messages so user can re-stream cleanly
chatRouter.patch('/conversations/:id/messages/:messageId', (req, res, next) => {
  try {
    const parsed = editMessageSchema.parse(req.body);
    const db = getDb();
    const userId = req.user!.id;
    const conversationId = String(req.params.id);
    const messageId = String(req.params.messageId);

    const convo = normalizeRow<{ id: string }>(
      db.prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?').get(conversationId, userId)
    );
    if (!convo) throw new AppError(404, 'Conversation not found.', 'NOT_FOUND');

    const msg = normalizeRow<{ id: string; role: string; created_at: string }>(
      db
        .prepare('SELECT id, role, created_at FROM messages WHERE id = ? AND conversation_id = ?')
        .get(messageId, conversationId)
    );
    if (!msg || msg.role !== 'user') {
      throw new AppError(404, 'Editable user message not found.', 'NOT_FOUND');
    }

    db.prepare('DELETE FROM messages WHERE conversation_id = ? AND created_at > ?').run(
      conversationId,
      msg.created_at
    );
    db.prepare('DELETE FROM messages WHERE id = ?').run(msg.id);
    res.json({ readyForResend: true, content: parsed.content, removedAfter: msg.created_at });
  } catch (err) {
    next(err);
  }
});

// Delete a message and any subsequent messages (used for Regenerate)
chatRouter.delete('/conversations/:id/messages/:messageId/truncate', (req, res, next) => {
  try {
    const db = getDb();
    const userId = req.user!.id;
    const conversationId = String(req.params.id);
    const messageId = String(req.params.messageId);

    const convo = normalizeRow<{ id: string }>(
      db.prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?').get(conversationId, userId)
    );
    if (!convo) throw new AppError(404, 'Conversation not found.', 'NOT_FOUND');

    const msg = normalizeRow<{ id: string; role: string; created_at: string }>(
      db
        .prepare('SELECT id, role, created_at FROM messages WHERE id = ? AND conversation_id = ?')
        .get(messageId, conversationId)
    );
    if (!msg) throw new AppError(404, 'Message not found.', 'NOT_FOUND');

    // Find the preceding user message to resend
    const precedingUser = normalizeRow<{ id: string; content: string; created_at: string }>(
      db
        .prepare(
          "SELECT id, content, created_at FROM messages WHERE conversation_id = ? AND role = 'user' AND created_at <= ? ORDER BY created_at DESC LIMIT 1"
        )
        .get(conversationId, msg.created_at)
    );
    if (!precedingUser) {
      throw new AppError(400, 'No preceding user prompt found to regenerate.', 'NO_USER_PROMPT');
    }

    db.prepare('DELETE FROM messages WHERE conversation_id = ? AND created_at >= ?').run(
      conversationId,
      precedingUser.created_at
    );

    res.json({ truncated: true, prompt: precedingUser.content });
  } catch (err) {
    next(err);
  }
});

// Export a conversation as Markdown or JSON
chatRouter.get('/conversations/:id/export', (req, res, next) => {
  try {
    const db = getDb();
    const userId = req.user!.id;
    const conversationId = String(req.params.id);
    const format = req.query.format === 'json' ? 'json' : 'md';

    const convo = normalizeRow<{ id: string; title: string; created_at: string; updated_at: string }>(
      db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(conversationId, userId)
    );
    if (!convo) throw new AppError(404, 'Conversation not found.', 'NOT_FOUND');

    const messages = normalizeRows<{ role: string; content: string; created_at: string }>(
      db
        .prepare('SELECT role, content, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
        .all(conversationId)
    );

    const safeSlug = convo.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'chat';

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="ramverse-${safeSlug}.json"`);
      res.send(JSON.stringify({ conversation: convo, messages }, null, 2));
      return;
    }

    const mdLines = [
      `# ${convo.title}`,
      `*Exported from RamVerse AI • ${new Date().toISOString()}*`,
      '',
      '---',
      '',
    ];
    for (const m of messages) {
      mdLines.push(`### ${m.role === 'user' ? 'You' : 'RamVerse AI'}`);
      mdLines.push(`*${m.created_at}*`);
      mdLines.push('');
      mdLines.push(m.content);
      mdLines.push('');
      mdLines.push('---');
      mdLines.push('');
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ramverse-${safeSlug}.md"`);
    res.send(mdLines.join('\n'));
  } catch (err) {
    next(err);
  }
});

chatRouter.get('/actions/pending', (req, res) => {
  const db = getDb();
  const actions = normalizeRows<Record<string, unknown>>(
    db
      .prepare(
        "SELECT * FROM pending_actions WHERE user_id = ? AND status = 'pending' ORDER BY created_at DESC"
      )
      .all(req.user!.id)
  ).map((a) => ({
    ...a,
    payload: JSON.parse(String(a.payload_json)),
  }));
  res.json({ actions });
});

chatRouter.post(
  '/actions/:id/confirm',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const userId = req.user!.id;
    const actionId = String(req.params.id);
    const action = normalizeRow<{
      id: string;
      action_type: string;
      summary: string;
      payload_json: string;
      status: string;
    }>(db.prepare('SELECT * FROM pending_actions WHERE id = ? AND user_id = ?').get(actionId, userId));

    if (!action) {
      throw new AppError(404, 'Pending action not found.', 'NOT_FOUND');
    }
    if (action.status !== 'pending') {
      throw new AppError(409, `Action has already been ${action.status}.`, 'ACTION_ALREADY_RESOLVED');
    }

    const payload = JSON.parse(action.payload_json) as Record<string, string>;
    const now = getNowIso();

    try {
      let result: unknown = null;

      if (action.action_type === 'send_email') {
        result = await sendGmailMessage(userId, {
          to: payload.to,
          subject: payload.subject,
          body: payload.body,
        });
      } else if (action.action_type === 'create_calendar_event') {
        result = await createGoogleCalendarEvent(userId, {
          summary: payload.summary,
          description: payload.description,
          startIso: payload.startIso,
          endIso: payload.endIso,
          location: payload.location,
        });
      } else if (action.action_type === 'delete_item') {
        const tableMap: Record<string, string> = {
          memory: 'memories',
          task: 'tasks',
          reminder: 'reminders',
          document: 'documents',
        };
        const table = tableMap[payload.itemType];
        if (!table) {
          throw new AppError(400, `Unsupported delete item type: ${payload.itemType}`, 'INVALID_ACTION');
        }
        if (payload.itemType === 'document') {
          const doc = normalizeRow<{ filename: string }>(
            db
              .prepare('SELECT filename FROM documents WHERE id = ? AND user_id = ?')
              .get(payload.itemId, userId)
          );
          if (doc) {
            const fullPath = path.join(config.uploadDir, doc.filename);
            if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
          }
        }
        const del = db
          .prepare(`DELETE FROM ${table} WHERE id = ? AND user_id = ?`)
          .run(payload.itemId, userId);
        result = { deleted: del.changes > 0, itemType: payload.itemType, itemId: payload.itemId };
      } else {
        throw new AppError(400, `Unsupported action type: ${action.action_type}`, 'INVALID_ACTION');
      }

      db.prepare(
        "UPDATE pending_actions SET status = 'executed', result_json = ?, resolved_at = ? WHERE id = ? AND user_id = ?"
      ).run(JSON.stringify(result), now, action.id, userId);

      res.json({ id: action.id, status: 'executed', result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Execution failed';
      db.prepare(
        "UPDATE pending_actions SET status = 'failed', error_message = ?, resolved_at = ? WHERE id = ? AND user_id = ?"
      ).run(msg, now, action.id, userId);
      throw err;
    }
  })
);

chatRouter.post('/actions/:id/reject', (req, res, next) => {
  try {
    const db = getDb();
    const userId = req.user!.id;
    const actionId = String(req.params.id);
    const action = normalizeRow<{ id: string; status: string }>(
      db
        .prepare('SELECT id, status FROM pending_actions WHERE id = ? AND user_id = ?')
        .get(actionId, userId)
    );
    if (!action) {
      throw new AppError(404, 'Pending action not found.', 'NOT_FOUND');
    }
    if (action.status !== 'pending') {
      throw new AppError(409, `Action has already been ${action.status}.`, 'ACTION_ALREADY_RESOLVED');
    }

    db.prepare(
      "UPDATE pending_actions SET status = 'rejected', resolved_at = ? WHERE id = ? AND user_id = ?"
    ).run(getNowIso(), action.id, userId);
    res.json({ id: action.id, status: 'rejected' });
  } catch (err) {
    next(err);
  }
});
