import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverEntry = path.resolve(__dirname, '..', 'dist', 'index.js');

const PORT = 4029;
const BASE = `http://127.0.0.1:${PORT}`;
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ramverse-api-test-'));
const dbPath = path.join(tmpDir, 'test.db');
const uploadDir = path.join(tmpDir, 'uploads');

function createMinimalPdf(text) {
  const contentStream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
}

function getCookieFromResponse(res) {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return '';
  return setCookie.split(';')[0];
}

async function req(urlPath, init = {}, cookie = '') {
  const headers = {
    ...(init.headers || {}),
    ...(cookie ? { Cookie: cookie } : {}),
  };
  const res = await fetch(`${BASE}${urlPath}`, { ...init, headers });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Non-JSON response
  }
  return { status: res.status, json, text, headers: res.headers, cookie: getCookieFromResponse(res) };
}

let serverProc;

before(async () => {
  assert.ok(fs.existsSync(serverEntry), 'Run `npm run build --prefix server` before running tests.');
  serverProc = spawn('node', [serverEntry], {
    env: {
      ...process.env,
      PORT: String(PORT),
      DATABASE_PATH: dbPath,
      UPLOAD_DIR: uploadDir,
      GEMINI_API_KEY: '',
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
      NODE_ENV: 'test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const start = Date.now();
  while (Date.now() - start < 8000) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      // Retry until ready
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Test server failed to start in time.');
});

after(async () => {
  if (serverProc) {
    serverProc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('RamVerse AI Backend API (Multi-User Auth)', () => {
  let cookieA = '';
  let cookieB = '';
  let convoId;
  let memoryId;
  let taskId;
  let reminderId;
  let docId;

  it('reports public health status without leaking secrets', async () => {
    const res = await req('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.json.name, 'RamVerse AI');
    assert.equal(res.json.timezone, 'Asia/Kolkata');
    assert.equal(res.json.gemini.configured, false);
    assert.equal(res.text.includes('GEMINI_API_KEY'), false);
  });

  it('blocks unauthenticated access to private endpoints', async () => {
    assert.equal((await req('/api/auth/me')).status, 401);
    assert.equal((await req('/api/dashboard')).status, 401);
    assert.equal((await req('/api/memories')).status, 401);
    assert.equal((await req('/api/tasks')).status, 401);
    assert.equal((await req('/api/reminders')).status, 401);
    assert.equal((await req('/api/documents')).status, 401);
    assert.equal((await req('/api/privacy/summary')).status, 401);
  });

  it('handles register, duplicate email, login, wrong password, me, and change-password', async () => {
    const regA = await req('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Ram', email: 'ram@example.com', password: 'StrongPassword123' }),
    });
    assert.equal(regA.status, 201);
    assert.equal(regA.json.user.email, 'ram@example.com');
    assert.ok(regA.cookie.startsWith('ramverse_session='));
    cookieA = regA.cookie;

    // Duplicate email rejected
    const dup = await req('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Ram2', email: 'RAM@example.com', password: 'StrongPassword123' }),
    });
    assert.equal(dup.status, 409);

    // Wrong password rejected
    const badLogin = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ram@example.com', password: 'WrongPassword' }),
    });
    assert.equal(badLogin.status, 401);

    // Valid login succeeds
    const goodLogin = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ram@example.com', password: 'StrongPassword123' }),
    });
    assert.equal(goodLogin.status, 200);
    cookieA = goodLogin.cookie;

    const me = await req('/api/auth/me', {}, cookieA);
    assert.equal(me.status, 200);
    assert.equal(me.json.user.name, 'Ram');

    // Change password
    const pwRes = await req(
      '/api/auth/change-password',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: 'StrongPassword123',
          newPassword: 'EvenStrongerPassword456',
        }),
      },
      cookieA
    );
    assert.equal(pwRes.status, 200);

    // Register second friend account
    const regB = await req('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Alex', email: 'alex@example.com', password: 'AlexPassword123' }),
    });
    assert.equal(regB.status, 201);
    cookieB = regB.cookie;
  });

  it('returns dashboard telemetry for signed-in user', async () => {
    const res = await req('/api/dashboard', {}, cookieA);
    assert.equal(res.status, 200);
    assert.equal(res.json.timezone, 'Asia/Kolkata');
    assert.ok(typeof res.json.greeting === 'string');
  });

  it('supports conversation CRUD, rename, and honest 503/SSE error when Gemini unconfigured', async () => {
    const created = await req(
      '/api/chat/conversations',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Initial Title' }),
      },
      cookieA
    );
    assert.equal(created.status, 201);
    convoId = created.json.conversation.id;

    const renamed = await req(
      `/api/chat/conversations/${convoId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Renamed Title' }),
      },
      cookieA
    );
    assert.equal(renamed.status, 200);
    assert.equal(renamed.json.conversation.title, 'Renamed Title');

    const nonStream = await req(
      `/api/chat/conversations/${convoId}/messages`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'Hello RamVerse AI' }),
      },
      cookieA
    );
    assert.equal(nonStream.status, 503);
    assert.equal(nonStream.json.code, 'GEMINI_NOT_CONFIGURED');

    const stream = await req(
      `/api/chat/conversations/${convoId}/messages/stream`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'Stream test' }),
      },
      cookieA
    );
    assert.equal(stream.status, 200);
    assert.ok(stream.headers.get('content-type')?.includes('text/event-stream'));
    assert.ok(stream.text.includes('GEMINI_NOT_CONFIGURED'));
  });

  it('supports memory, task, reminder, and PDF CRUD for User A', async () => {
    const mem = await req(
      '/api/memories',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: 'preference', content: 'Ram private preference' }),
      },
      cookieA
    );
    assert.equal(mem.status, 201);
    memoryId = mem.json.memory.id;

    const task = await req(
      '/api/tasks',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Ram private task', priority: 'high' }),
      },
      cookieA
    );
    assert.equal(task.status, 201);
    taskId = task.json.task.id;

    const done = await req(
      `/api/tasks/${taskId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      },
      cookieA
    );
    assert.equal(done.status, 200);
    assert.ok(done.json.task.completed_at);

    const rem = await req(
      '/api/reminders',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Standup Call',
          remind_at: new Date(Date.now() - 60_000).toISOString(),
        }),
      },
      cookieA
    );
    assert.equal(rem.status, 201);
    reminderId = rem.json.reminder.id;
    const due = await req('/api/reminders/due', {}, cookieA);
    assert.equal(due.json.dueReminders.length, 1);

    const badForm = new FormData();
    badForm.append('file', new Blob(['not a pdf'], { type: 'application/pdf' }), 'fake.pdf');
    assert.equal((await req('/api/documents/upload', { method: 'POST', body: badForm }, cookieA)).status, 400);

    const goodForm = new FormData();
    goodForm.append(
      'file',
      new Blob([createMinimalPdf('RamVerse AI Secret Document')], { type: 'application/pdf' }),
      'secret.pdf'
    );
    const up = await req('/api/documents/upload', { method: 'POST', body: goodForm }, cookieA);
    assert.equal(up.status, 201, up.text);
    docId = up.json.document.id;
  });

  it('strictly isolates User A data from User B', async () => {
    assert.equal((await req('/api/chat/conversations', {}, cookieB)).json.conversations.length, 0);
    assert.equal((await req('/api/memories', {}, cookieB)).json.memories.length, 0);
    assert.equal((await req('/api/tasks', {}, cookieB)).json.tasks.length, 0);
    assert.equal((await req('/api/reminders', {}, cookieB)).json.reminders.length, 0);
    assert.equal((await req('/api/documents', {}, cookieB)).json.documents.length, 0);

    // Direct ID access returns 404
    assert.equal((await req(`/api/chat/conversations/${convoId}/messages`, {}, cookieB)).status, 404);
    assert.equal((await req(`/api/memories/${memoryId}`, { method: 'DELETE' }, cookieB)).status, 404);
    assert.equal((await req(`/api/tasks/${taskId}`, { method: 'DELETE' }, cookieB)).status, 404);
    assert.equal((await req(`/api/reminders/${reminderId}`, { method: 'DELETE' }, cookieB)).status, 404);
    assert.equal((await req(`/api/documents/${docId}`, {}, cookieB)).status, 404);
    assert.equal((await req(`/api/documents/${docId}`, { method: 'DELETE' }, cookieB)).status, 404);
  });

  it('persists oauth_states and gates external actions per user', async () => {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    const tableRow = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='oauth_states'")
      .get();
    db.close();
    assert.ok(tableRow);

    const staged = await req(
      '/api/integrations/google/gmail/propose-send',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: 'friend@example.com', subject: 'Hi', body: 'Hello' }),
      },
      cookieA
    );
    assert.equal(staged.status, 201);
    const actionId = staged.json.pendingAction.id;

    // User B cannot see or reject User A's pending action
    assert.equal((await req('/api/chat/actions/pending', {}, cookieB)).json.actions.length, 0);
    assert.equal((await req(`/api/chat/actions/${actionId}/reject`, { method: 'POST' }, cookieB)).status, 404);

    assert.equal((await req(`/api/chat/actions/${actionId}/reject`, { method: 'POST' }, cookieA)).status, 200);
  });

  it('supports user-scoped privacy export, DELETE guard, purge, and logout', async () => {
    const exported = await req('/api/privacy/export', {}, cookieA);
    assert.equal(exported.status, 200);
    assert.ok(exported.headers.get('content-disposition')?.includes('ramverse-ai-personal-data.json'));
    assert.equal(exported.json.account.email, 'ram@example.com');

    assert.equal(
      (
        await req(
          '/api/privacy/purge',
          {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ category: 'all', confirmText: 'NOPE' }),
          },
          cookieA
        )
      ).status,
      400
    );

    assert.equal(
      (
        await req(
          '/api/privacy/purge',
          {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ category: 'all', confirmText: 'DELETE' }),
          },
          cookieA
        )
      ).status,
      200
    );

    const logout = await req('/api/auth/logout', { method: 'POST' }, cookieA);
    assert.equal(logout.status, 200);
    assert.equal((await req('/api/auth/me', {}, cookieA)).status, 401);
  });
});
