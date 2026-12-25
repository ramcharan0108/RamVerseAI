import crypto from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { config, isGoogleOAuthConfigured } from '../config.js';
import { getDb, normalizeRow } from '../db/index.js';
import { AppError } from '../middleware/errorHandler.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';
import { getNowIso, DEFAULT_TIMEZONE } from '../utils/timezone.js';

const GOOGLE_PROVIDER = 'google';

export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/drive.readonly',
];

interface OAuthTokenRow {
  user_id: string;
  provider: string;
  access_token_enc: string;
  refresh_token_enc: string | null;
  scope: string | null;
  expiry_date: number | null;
  account_email: string | null;
  updated_at: string;
}

function pruneStates(): void {
  const db = getDb();
  db.prepare('DELETE FROM oauth_states WHERE expires_at <= ?').run(Date.now());
}

export function createOAuthClient(): OAuth2Client {
  if (!isGoogleOAuthConfigured()) {
    throw new AppError(
      503,
      'Google OAuth is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI in your backend .env file.',
      'GOOGLE_NOT_CONFIGURED'
    );
  }
  return new OAuth2Client(config.googleClientId, config.googleClientSecret, config.googleRedirectUri);
}

export function getGoogleAuthUrl(userId: string): { url: string; state: string } {
  pruneStates();
  const db = getDb();
  const client = createOAuthClient();
  const state = crypto.randomBytes(24).toString('hex');
  db.prepare(
    'INSERT INTO oauth_states (state, user_id, provider, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(state, userId, GOOGLE_PROVIDER, Date.now() + 10 * 60 * 1000, getNowIso());

  const url = client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: GOOGLE_SCOPES,
    state,
  });

  return { url, state };
}

export function consumeOAuthState(state: string): string | null {
  pruneStates();
  const db = getDb();
  const row = normalizeRow<{ state: string; user_id: string | null; expires_at: number }>(
    db
      .prepare('SELECT state, user_id, expires_at FROM oauth_states WHERE state = ? AND provider = ?')
      .get(state, GOOGLE_PROVIDER)
  );
  if (!row || row.expires_at < Date.now() || !row.user_id) {
    return null;
  }
  db.prepare('DELETE FROM oauth_states WHERE state = ?').run(state);
  return row.user_id;
}

export async function handleGoogleOAuthCallback(code: string, state: string): Promise<{ email: string | null }> {
  const userId = consumeOAuthState(state);
  if (!userId) {
    throw new AppError(400, 'Invalid or expired OAuth state parameter. Please restart the connection.', 'INVALID_OAUTH_STATE');
  }

  const client = createOAuthClient();
  const { tokens } = await client.getToken(code);

  if (!tokens.access_token) {
    throw new AppError(400, 'Google did not return an access token.', 'OAUTH_TOKEN_ERROR');
  }

  client.setCredentials(tokens);

  let accountEmail: string | null = null;
  try {
    const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (profileRes.ok) {
      const profile = (await profileRes.json()) as { email?: string };
      accountEmail = profile.email ?? null;
    }
  } catch {
    // Non-fatal: email lookup is informational
  }

  const db = getDb();
  const existing = normalizeRow<OAuthTokenRow>(
    db.prepare('SELECT * FROM oauth_tokens WHERE user_id = ? AND provider = ?').get(userId, GOOGLE_PROVIDER)
  );

  const refreshTokenEnc = tokens.refresh_token
    ? encryptSecret(tokens.refresh_token)
    : existing?.refresh_token_enc ?? null;

  db.prepare(
    `INSERT INTO oauth_tokens (user_id, provider, access_token_enc, refresh_token_enc, scope, expiry_date, account_email, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, provider) DO UPDATE SET
       access_token_enc = excluded.access_token_enc,
       refresh_token_enc = COALESCE(excluded.refresh_token_enc, oauth_tokens.refresh_token_enc),
       scope = excluded.scope,
       expiry_date = excluded.expiry_date,
       account_email = COALESCE(excluded.account_email, oauth_tokens.account_email),
       updated_at = excluded.updated_at`
  ).run(
    userId,
    GOOGLE_PROVIDER,
    encryptSecret(tokens.access_token),
    refreshTokenEnc,
    tokens.scope ?? GOOGLE_SCOPES.join(' '),
    tokens.expiry_date ?? null,
    accountEmail,
    getNowIso()
  );

  return { email: accountEmail };
}

export function getGoogleConnectionStatus(userId?: string) {
  const configured = isGoogleOAuthConfigured();
  const db = getDb();
  const row = userId
    ? normalizeRow<OAuthTokenRow>(
        db
          .prepare('SELECT provider, scope, expiry_date, account_email, updated_at FROM oauth_tokens WHERE user_id = ? AND provider = ?')
          .get(userId, GOOGLE_PROVIDER)
      )
    : null;

  const scopes = row?.scope ? row.scope.split(/\s+/).filter(Boolean) : [];
  return {
    configured,
    connected: Boolean(configured && row),
    accountEmail: row?.account_email ?? null,
    updatedAt: row?.updated_at ?? null,
    redirectUri: config.googleRedirectUri,
    services: {
      gmail: {
        name: 'Gmail',
        connected: Boolean(configured && row && scopes.some((s) => s.includes('gmail'))),
        scopes: ['gmail.readonly', 'gmail.send'],
      },
      calendar: {
        name: 'Google Calendar',
        connected: Boolean(configured && row && scopes.some((s) => s.includes('calendar'))),
        scopes: ['calendar.readonly', 'calendar.events'],
      },
      drive: {
        name: 'Google Drive',
        connected: Boolean(configured && row && scopes.some((s) => s.includes('drive'))),
        scopes: ['drive.readonly'],
      },
    },
  };
}

export function disconnectGoogle(userId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM oauth_tokens WHERE user_id = ? AND provider = ?').run(userId, GOOGLE_PROVIDER);
}

async function getValidAccessToken(userId: string): Promise<string> {
  const db = getDb();
  const row = normalizeRow<OAuthTokenRow>(
    db.prepare('SELECT * FROM oauth_tokens WHERE user_id = ? AND provider = ?').get(userId, GOOGLE_PROVIDER)
  );
  if (!row) {
    throw new AppError(401, 'Google account is not connected. Connect it in Integrations first.', 'GOOGLE_NOT_CONNECTED');
  }

  const accessToken = decryptSecret(row.access_token_enc);
  const isExpired = row.expiry_date ? row.expiry_date < Date.now() + 60_000 : false;

  if (!isExpired) {
    return accessToken;
  }

  if (!row.refresh_token_enc) {
    throw new AppError(401, 'Google session expired. Please reconnect your Google account.', 'GOOGLE_TOKEN_EXPIRED');
  }

  const client = createOAuthClient();
  client.setCredentials({ refresh_token: decryptSecret(row.refresh_token_enc) });
  const { credentials } = await client.refreshAccessToken();

  if (!credentials.access_token) {
    throw new AppError(401, 'Unable to refresh Google access token. Please reconnect.', 'GOOGLE_REFRESH_FAILED');
  }

  db.prepare(
    'UPDATE oauth_tokens SET access_token_enc = ?, expiry_date = ?, updated_at = ? WHERE user_id = ? AND provider = ?'
  ).run(
    encryptSecret(credentials.access_token),
    credentials.expiry_date ?? null,
    getNowIso(),
    userId,
    GOOGLE_PROVIDER
  );

  return credentials.access_token;
}

export async function listRecentEmails(userId: string, maxResults = 10) {
  const token = await getValidAccessToken(userId);
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${encodeURIComponent(String(maxResults))}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!listRes.ok) {
    const text = await listRes.text();
    throw new AppError(listRes.status, `Gmail API error: ${text}`, 'GMAIL_API_ERROR');
  }

  const listData = (await listRes.json()) as { messages?: Array<{ id: string }> };
  const ids = (listData.messages || []).map((m) => m.id);

  const messages = await Promise.all(
    ids.slice(0, maxResults).map(async (id) => {
      const detailRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!detailRes.ok) return null;
      const detail = (await detailRes.json()) as {
        id: string;
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      };
      const headers = detail.payload?.headers || [];
      const header = (name: string) => headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
      return {
        id: detail.id,
        subject: header('Subject') || '(No subject)',
        from: header('From'),
        date: header('Date'),
        snippet: detail.snippet || '',
      };
    })
  );

  return messages.filter((m): m is NonNullable<typeof m> => m !== null);
}

export async function sendGmailMessage(userId: string, params: { to: string; subject: string; body: string }) {
  const token = await getValidAccessToken(userId);
  // Strip CRLF to prevent header injection
  const safeTo = params.to.replace(/[\r\n]+/g, ' ').trim();
  const safeSubject = params.subject.replace(/[\r\n]+/g, ' ').trim();

  const rawLines = [
    `To: ${safeTo}`,
    `Subject: ${safeSubject}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'MIME-Version: 1.0',
    '',
    params.body,
  ];
  const encoded = Buffer.from(rawLines.join('\r\n'), 'utf-8').toString('base64url');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: encoded }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new AppError(res.status, `Failed to send email via Gmail: ${text}`, 'GMAIL_SEND_ERROR');
  }
  return res.json();
}

export async function listUpcomingCalendarEvents(userId: string, maxResults = 10) {
  const token = await getValidAccessToken(userId);
  const timeMin = new Date().toISOString();
  const url =
    `https://www.googleapis.com/calendar/v3/calendars/primary/events` +
    `?singleEvents=true&orderBy=startTime&timeMin=${encodeURIComponent(timeMin)}&maxResults=${encodeURIComponent(String(maxResults))}`;

  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const text = await res.text();
    throw new AppError(res.status, `Google Calendar API error: ${text}`, 'CALENDAR_API_ERROR');
  }
  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      location?: string;
      htmlLink?: string;
    }>;
  };
  return (data.items || []).map((item) => ({
    id: item.id,
    summary: item.summary || '(Untitled event)',
    start: item.start?.dateTime || item.start?.date || '',
    end: item.end?.dateTime || item.end?.date || '',
    location: item.location || '',
    htmlLink: item.htmlLink || '',
  }));
}

export async function createGoogleCalendarEvent(userId: string, params: {
  summary: string;
  description?: string;
  startIso: string;
  endIso: string;
  location?: string;
}) {
  const token = await getValidAccessToken(userId);
  const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      summary: params.summary,
      description: params.description || '',
      location: params.location || '',
      start: { dateTime: params.startIso, timeZone: DEFAULT_TIMEZONE },
      end: { dateTime: params.endIso, timeZone: DEFAULT_TIMEZONE },
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new AppError(res.status, `Failed to create Google Calendar event: ${text}`, 'CALENDAR_CREATE_ERROR');
  }
  return res.json();
}

export async function listDriveFiles(userId: string, pageSize = 15) {
  const token = await getValidAccessToken(userId);
  const url =
    `https://www.googleapis.com/drive/v3/files` +
    `?pageSize=${encodeURIComponent(String(pageSize))}&fields=files(id,name,mimeType,modifiedTime,size,webViewLink)&orderBy=modifiedTime%20desc&q=trashed%3Dfalse`;

  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const text = await res.text();
    throw new AppError(res.status, `Google Drive API error: ${text}`, 'DRIVE_API_ERROR');
  }
  const data = (await res.json()) as { files?: Array<Record<string, unknown>> };
  return data.files || [];
}
