import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import {
  disconnectGoogle,
  getGoogleAuthUrl,
  getGoogleConnectionStatus,
  handleGoogleOAuthCallback,
  listDriveFiles,
  listRecentEmails,
  listUpcomingCalendarEvents,
} from '../services/google.js';
import { getNowIso } from '../utils/timezone.js';

export const integrationsRouter = Router();

const emailProposalSchema = z.object({
  to: z.string().trim().email('Enter a valid recipient email.'),
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10_000),
});

const calendarProposalSchema = z.object({
  summary: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().default(''),
  startIso: z.string().trim().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid start time'),
  endIso: z.string().trim().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid end time'),
  location: z.string().trim().max(300).optional().default(''),
});

// Public OAuth callback uses SQLite oauth_states bound to the initiating user_id
integrationsRouter.get('/google/callback', async (req, res) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const error = typeof req.query.error === 'string' ? req.query.error : '';

  const baseOrigin = (config.clientOrigin.split(',')[0] || '').trim().replace(/\/$/, '');
  const redirectBase = baseOrigin ? `${baseOrigin}/?tab=integrations` : '/?tab=integrations';

  if (error) {
    res.redirect(`${redirectBase}&google_error=${encodeURIComponent(error)}`);
    return;
  }

  if (!code || !state) {
    res.redirect(`${redirectBase}&google_error=${encodeURIComponent('missing_code_or_state')}`);
    return;
  }

  try {
    await handleGoogleOAuthCallback(code, state);
    res.redirect(`${redirectBase}&google_connected=1`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'oauth_failed';
    res.redirect(`${redirectBase}&google_error=${encodeURIComponent(msg)}`);
  }
});

// All remaining integration routes require authentication
integrationsRouter.use(requireAuth);

integrationsRouter.get('/google/status', (req, res) => {
  res.json(getGoogleConnectionStatus(req.user!.id));
});

integrationsRouter.get('/google/auth-url', (req, res, next) => {
  try {
    const result = getGoogleAuthUrl(req.user!.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

integrationsRouter.post('/google/disconnect', (req, res) => {
  disconnectGoogle(req.user!.id);
  res.json({ disconnected: true });
});

integrationsRouter.get(
  '/google/gmail/messages',
  asyncHandler(async (req, res) => {
    const messages = await listRecentEmails(req.user!.id, 10);
    res.json({ messages });
  })
);

integrationsRouter.post('/google/gmail/propose-send', (req, res, next) => {
  try {
    const parsed = emailProposalSchema.parse(req.body);
    const db = getDb();
    const id = crypto.randomUUID();
    const summary = `Send email to ${parsed.to} with subject "${parsed.subject}"`;
    db.prepare(
      'INSERT INTO pending_actions (id, user_id, action_type, summary, payload_json, status, conversation_id, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)'
    ).run(id, req.user!.id, 'send_email', summary, JSON.stringify(parsed), 'pending', getNowIso());

    res.status(201).json({
      pendingAction: { id, action_type: 'send_email', summary, payload: parsed, status: 'pending' },
    });
  } catch (err) {
    next(err);
  }
});

integrationsRouter.get(
  '/google/calendar/events',
  asyncHandler(async (req, res) => {
    const events = await listUpcomingCalendarEvents(req.user!.id, 10);
    res.json({ events });
  })
);

integrationsRouter.post('/google/calendar/propose-event', (req, res, next) => {
  try {
    const parsed = calendarProposalSchema.parse(req.body);
    const db = getDb();
    const id = crypto.randomUUID();
    const summary = `Create Google Calendar event "${parsed.summary}"`;
    db.prepare(
      'INSERT INTO pending_actions (id, user_id, action_type, summary, payload_json, status, conversation_id, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)'
    ).run(
      id,
      req.user!.id,
      'create_calendar_event',
      summary,
      JSON.stringify(parsed),
      'pending',
      getNowIso()
    );

    res.status(201).json({
      pendingAction: {
        id,
        action_type: 'create_calendar_event',
        summary,
        payload: parsed,
        status: 'pending',
      },
    });
  } catch (err) {
    next(err);
  }
});

integrationsRouter.get(
  '/google/drive/files',
  asyncHandler(async (req, res) => {
    const files = await listDriveFiles(req.user!.id, 15);
    res.json({ files });
  })
);
