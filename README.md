# RamVerse AI — Personal AI Assistant

## Your Intelligence. Your Creativity. Your World.

A full-stack personal AI platform built with **React + TypeScript + Tailwind CSS + Framer Motion**, **Node.js + Express + SQLite**, **Google Gemini API**, **KaTeX math rendering**, and the **Web Speech API**.

> **Zero fake AI or fake integrations.** RamVerse AI calls the real Gemini API from your backend, persists everything in local SQLite, and implements real Google OAuth 2.0 (Gmail, Calendar, Drive) with explicit confirmation before external or destructive actions.

---

## Features

1. **AI Chat (Real Gemini API + SSE Streaming)** — Multi-conversation chat with live token-by-token streaming, Stop button, inline conversation renaming, persistent context, markdown rendering, PDF context attachment, and safe tool-calling (save memories, create tasks, schedule IST reminders, and propose confirmed email/calendar/delete actions).
2. **Voice Assistant (Web Speech API)** — Speech-to-text microphone commands (configurable `en-IN`, `en-US`, `en-GB`, `hi-IN`), natural text-to-speech playback, auto-speak toggle, voice/rate controls, and a quick **Stop Speech** button.
3. **Personal Memory Bank** — Save, search, filter, edit, and delete preferences & facts. Memories are automatically injected into Gemini's system context.
4. **Task Management** — Create, edit, delete, complete, and filter tasks by status and priority.
5. **Reminders (`Asia/Kolkata` IST)** — Schedule reminders in IST with automatic browser notification polling (`Notification` API).
6. **PDF Assistant** — Drag-and-drop PDF upload with magic-byte validation, local text extraction & chunking, text preview, and real Gemini Q&A.
7. **Daily Dashboard** — Welcome greeting, live IST clock, animated `NovaCore` visualizer, today's focus tasks, upcoming reminders, and recent conversations.
8. **Google Integrations (Real OAuth 2.0)** — Architecture & live API routes for Gmail, Google Calendar, and Google Drive with AES-256-GCM encrypted token storage at rest.
9. **Security & Privacy Controls** — Backend-only secrets, confirmation cards for sending emails / creating calendar events / destructive actions, JSON data export, and per-category or full data wipe (requires typing `DELETE`).

---

## Prerequisites

- **Node.js v22.5+ or v24+** (uses built-in `node:sqlite`, zero native C++ build steps)
- A **Google Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey)
- *(Optional)* A **Google Cloud OAuth 2.0 Client ID** for Gmail, Calendar, and Drive

---

## Setup Instructions

### 1. Install dependencies

From the project root:

```bash
npm install
npm run install:all
```

> **Windows corporate proxy / custom CA note:** If `npm install` fails with `UNABLE_TO_VERIFY_LEAF_SIGNATURE` on Node.js 24, run:
> ```powershell
> $env:NODE_OPTIONS='--use-system-ca'
> npm install
> npm run install:all
> ```

### 2. Configure environment variables

Copy `.env.example` to `.env` in the project root:

```bash
cp .env.example .env
```

Fill in at least:

```env
GEMINI_API_KEY=your_actual_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
ENCRYPTION_KEY=generate_with_crypto_randomBytes_32_hex
```

Generate a strong `ENCRYPTION_KEY`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

*(Optional)* For **Google Integrations**, create an OAuth 2.0 Client ID (Web application) in Google Cloud Console, enable the **Gmail**, **Google Calendar**, and **Google Drive** APIs, add `http://localhost:3001/api/integrations/google/callback` as an Authorized Redirect URI, and set:

```env
GOOGLE_CLIENT_ID=your_client_id
GOOGLE_CLIENT_SECRET=your_client_secret
GOOGLE_REDIRECT_URI=http://localhost:3001/api/integrations/google/callback
```

### 3. Run in development mode

```bash
npm run dev
```

- **Frontend:** http://localhost:5173
- **Backend API:** http://localhost:3001

### 4. Automated tests & production build

```bash
npm run build
npm test
NODE_ENV=production npm start
```

> The backend test suite (`server/tests/api.test.mjs`) runs against an isolated temporary SQLite database and covers multi-user auth, User A/B data isolation, health, dashboard, chat CRUD/rename/SSE error handling, memories, tasks, reminders, PDF validation/extraction, persistent `oauth_states`, staged action approvals, and privacy export/purge.

---

## Production Deployment (GitHub + Render)

1. Push this repository to a **GitHub** repository (`.env` and `server/data/` are excluded by `.gitignore`).
2. In **Render**, choose **New + → Blueprint** (uses [render.yaml](render.yaml)) or **New + → Web Service** connected to your repo.
3. Configure:
   - **Runtime:** Node (`24`, pinned via `.node-version` and `engines.node >= 22.5.0`)
   - **Build Command:** `npm install && npm run install:all && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Set environment variables in Render (**Environment** tab):
   - `NODE_ENV=production`
   - `TIMEZONE=Asia/Kolkata`
   - `GEMINI_API_KEY=<your rotated Gemini API key>`
   - `GEMINI_MODEL=gemini-3.5-flash-lite`
   - `ENCRYPTION_KEY=<64-char random hex string>` (auto-generated if using `render.yaml`)
   - `DATABASE_PATH=./data/ramverse.db` (or `/var/data/ramverse.db` if using a Render Persistent Disk)
   - `UPLOAD_DIR=./data/uploads` (or `/var/data/uploads` if using a Render Persistent Disk)
   - *(Optional Google OAuth)* `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI=https://<your-service>.onrender.com/api/integrations/google/callback`
5. **SQLite Persistence Note:** Render's **Free** tier uses an ephemeral filesystem — data in SQLite and uploaded PDFs reset on container restart/redeploy. For permanent accounts and data, attach a **Render Persistent Disk** (`Starter` plan+, mounted at `/var/data`).

---

## Project Structure

```
NOVA-Personal-AI/
├── .env.example
├── package.json              # Root scripts (dev, build, start, typecheck)
├── server/
│   ├── src/
│   │   ├── index.ts          # Express entry point
│   │   ├── config.ts         # Backend env loading & validation
│   │   ├── db/               # SQLite connection & schema.sql
│   │   ├── middleware/       # Error handler & rate limiter
│   │   ├── services/         # gemini.ts, pdf.ts, google.ts, memory.ts
│   │   ├── utils/            # crypto.ts (AES-256-GCM), timezone.ts (IST)
│   │   └── routes/           # REST API endpoints
│   └── data/                 # Local SQLite DB & uploaded PDFs (gitignored)
└── client/
    └── src/
        ├── App.tsx
        ├── types/            # Shared frontend TypeScript types
        ├── lib/              # API client & Asia/Kolkata time utilities
        ├── hooks/            # useVoice, useNotifications, useClock
        └── components/       # UI primitives, layout, and feature views
```

---

## Security Notes

- **Never** put `GEMINI_API_KEY` or `GOOGLE_CLIENT_SECRET` in `client/`.
- `.env` and `server/data/` are excluded via `.gitignore`.
- Google OAuth tokens are encrypted using **AES-256-GCM** before writing to SQLite.
- External side effects (`send_email`, `create_calendar_event`) and AI-proposed deletions always require explicit user confirmation via the approval card before execution.
- PDF uploads enforce `.pdf` extension, MIME type, size limit, and `%PDF-` magic-byte verification.
