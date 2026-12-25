import crypto from 'node:crypto';
import { GoogleGenAI, Type, type Content, type FunctionDeclaration, type Part } from '@google/genai';
import { config, isGeminiConfigured } from '../config.js';
import { getDb, normalizeRow, normalizeRows } from '../db/index.js';
import { AppError } from '../middleware/errorHandler.js';
import { DEFAULT_TIMEZONE, getNowIso } from '../utils/timezone.js';
import { buildPersonalContextSummary, isMemoryEnabled } from './memory.js';
import { getRelevantDocumentContext } from './pdf.js';

export type AiMode =
  | 'general'
  | 'education'
  | 'coding'
  | 'writing'
  | 'creative'
  | 'productivity';

const MODE_INSTRUCTIONS: Record<AiMode, string> = {
  general:
    'Mode: General Intelligence. Adapt clarity and depth to the user, explain complex topics intuitively, handle follow-up questions gracefully, and use structured Markdown with tables or callouts (> [!NOTE], > [!TIP]) when helpful.',
  education:
    'Mode: Education Assistant. Teach step by step with crystal-clear intuition, analogies, worked examples, LaTeX math ($...$ inline and $$...$$ display), exam notes, practice quizzes, and structured study plans.',
  coding:
    'Mode: Coding Assistant. Act as a senior software engineer. Produce clean, well-typed, runnable code in fenced blocks with language tags, diagnose bugs with root-cause reasoning, explain architecture step by step, and highlight edge cases and security pitfalls.',
  writing:
    'Mode: Writing Assistant. Craft polished, natural prose tailored to audience and tone — emails, resumes, reports, grammar fixes, captions, and concise executive summaries. Offer quick alternative phrasings when helpful.',
  creative:
    'Mode: Creative Assistant. Brainstorm original ideas, business concepts, stories, scripts, marketing strategies, UI/UX concepts, branding directions, and rich, detailed image generation prompts.',
  productivity:
    'Mode: Productivity Assistant. Focus on clarity and action — organize tasks, schedule IST reminders, prioritize daily plans, break large goals into concrete steps, and summarize priorities cleanly.',
};

export interface ToolEvent {
  type: 'memory_saved' | 'task_created' | 'reminder_created' | 'tasks_listed' | 'confirmation_required';
  summary: string;
  pendingActionId?: string;
  data?: Record<string, unknown>;
}

interface PendingActionRow {
  id: string;
  action_type: string;
  summary: string;
  payload_json: string;
  status: string;
  conversation_id: string | null;
  created_at: string;
}

const NOVA_TOOLS: FunctionDeclaration[] = [
  {
    name: 'save_memory',
    description:
      'Save a personal preference, fact, goal, or note about the user when they explicitly ask RamVerse AI to remember something.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        content: { type: Type.STRING, description: 'Clear concise fact or preference to remember.' },
        category: {
          type: Type.STRING,
          enum: ['preference', 'personal', 'work', 'goal', 'fact', 'other'],
          description: 'Category for the memory.',
        },
      },
      required: ['content', 'category'],
    },
  },
  {
    name: 'create_task',
    description: 'Create a new personal task in the user task list.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short actionable task title.' },
        description: { type: Type.STRING, description: 'Optional extra details.' },
        priority: { type: Type.STRING, enum: ['low', 'medium', 'high'] },
        due_date: {
          type: Type.STRING,
          description: 'Optional due date in YYYY-MM-DD format (Asia/Kolkata timezone).',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'create_reminder',
    description:
      'Schedule a reminder for the user. Convert any natural language date/time in Asia/Kolkata (+05:30) into a valid ISO 8601 timestamp.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'What to remind the user about.' },
        notes: { type: Type.STRING, description: 'Optional notes.' },
        remind_at_iso: {
          type: Type.STRING,
          description: 'ISO 8601 timestamp with offset or UTC Z, e.g. 2026-12-19T09:00:00+05:30',
        },
      },
      required: ['title', 'remind_at_iso'],
    },
  },
  {
    name: 'propose_send_email',
    description:
      'Propose sending an email via Gmail. This NEVER sends immediately; it creates a confirmation card for the user to approve first.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        to: { type: Type.STRING, description: 'Recipient email address.' },
        subject: { type: Type.STRING, description: 'Email subject.' },
        body: { type: Type.STRING, description: 'Plain text email body.' },
      },
      required: ['to', 'subject', 'body'],
    },
  },
  {
    name: 'propose_calendar_event',
    description:
      'Propose creating a Google Calendar event. This NEVER creates immediately; it creates a confirmation card for the user to approve first.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING, description: 'Event title.' },
        description: { type: Type.STRING, description: 'Optional description.' },
        start_iso: { type: Type.STRING, description: 'Start ISO 8601 timestamp (e.g. +05:30).' },
        end_iso: { type: Type.STRING, description: 'End ISO 8601 timestamp (e.g. +05:30).' },
        location: { type: Type.STRING, description: 'Optional location.' },
      },
      required: ['summary', 'start_iso', 'end_iso'],
    },
  },
  {
    name: 'propose_delete_item',
    description:
      'Propose deleting a saved memory, task, reminder, or document. Always requires user confirmation before deleting.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        item_type: { type: Type.STRING, enum: ['memory', 'task', 'reminder', 'document'] },
        item_id: { type: Type.STRING, description: 'Exact ID of the item to delete.' },
        reason: { type: Type.STRING, description: 'Human-readable summary of what will be deleted.' },
      },
      required: ['item_type', 'item_id', 'reason'],
    },
  },
];

function getClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new AppError(
      503,
      'Gemini API key is not configured on the backend. Add GEMINI_API_KEY to your .env file and restart the server.',
      'GEMINI_NOT_CONFIGURED'
    );
  }
  return new GoogleGenAI({ apiKey: config.geminiApiKey });
}

function executeToolCall(
  name: string,
  args: Record<string, unknown>,
  conversationId: string,
  userId: string
): { response: Record<string, unknown>; event: ToolEvent } {
  const db = getDb();
  const now = getNowIso();

  if (name === 'save_memory') {
    if (!isMemoryEnabled(userId)) {
      return {
        response: {
          ok: false,
          error: 'Personal memory is currently turned OFF by the user. Do not save anything.',
        },
        event: {
          type: 'memory_saved',
          summary: 'Skipped saving memory (Memory is paused).',
        },
      };
    }
    const content = String(args.content || '').trim();
    const categoryRaw = String(args.category || 'other');
    const validCategories = new Set(['preference', 'personal', 'work', 'goal', 'fact', 'other']);
    const category = validCategories.has(categoryRaw) ? categoryRaw : 'other';
    if (!content) {
      return {
        response: { ok: false, error: 'Memory content was empty.' },
        event: { type: 'memory_saved', summary: 'Skipped empty memory.' },
      };
    }
    const id = crypto.randomUUID();
    db.prepare(
      'INSERT INTO memories (id, user_id, category, content, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, userId, category, content, 'assistant', now, now);
    return {
      response: { ok: true, id, category, content },
      event: { type: 'memory_saved', summary: `Remembered: "${content}"`, data: { id, category, content } },
    };
  }

  if (name === 'create_task') {
    const title = String(args.title || '').trim();
    const description = String(args.description || '').trim();
    const priorityRaw = String(args.priority || 'medium');
    const priority = ['low', 'medium', 'high'].includes(priorityRaw) ? priorityRaw : 'medium';
    const dueDate = args.due_date ? String(args.due_date).trim() : null;
    if (!title) {
      return {
        response: { ok: false, error: 'Task title was empty.' },
        event: { type: 'task_created', summary: 'Skipped empty task.' },
      };
    }
    const id = crypto.randomUUID();
    db.prepare(
      'INSERT INTO tasks (id, user_id, title, description, priority, status, due_date, created_at, updated_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)'
    ).run(id, userId, title, description, priority, 'pending', dueDate, now, now);
    return {
      response: { ok: true, id, title, priority, due_date: dueDate },
      event: {
        type: 'task_created',
        summary: `Created task: "${title}"`,
        data: { id, title, priority, due_date: dueDate },
      },
    };
  }

  if (name === 'create_reminder') {
    const title = String(args.title || '').trim();
    const notes = String(args.notes || '').trim();
    const remindAtRaw = String(args.remind_at_iso || '').trim();
    const parsedDate = new Date(remindAtRaw);
    if (!title || Number.isNaN(parsedDate.getTime())) {
      return {
        response: { ok: false, error: 'Invalid reminder title or ISO timestamp.' },
        event: { type: 'reminder_created', summary: 'Could not create reminder due to invalid time.' },
      };
    }
    const id = crypto.randomUUID();
    const iso = parsedDate.toISOString();
    db.prepare(
      'INSERT INTO reminders (id, user_id, title, notes, remind_at, timezone, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, userId, title, notes, iso, DEFAULT_TIMEZONE, 'scheduled', now, now);
    return {
      response: { ok: true, id, title, remind_at: iso, timezone: DEFAULT_TIMEZONE },
      event: {
        type: 'reminder_created',
        summary: `Scheduled reminder: "${title}"`,
        data: { id, title, remind_at: iso, timezone: DEFAULT_TIMEZONE },
      },
    };
  }

  if (name === 'propose_send_email') {
    const id = crypto.randomUUID();
    const payload = {
      to: String(args.to || ''),
      subject: String(args.subject || ''),
      body: String(args.body || ''),
    };
    const summary = `Send email to ${payload.to} with subject "${payload.subject}"`;
    db.prepare(
      'INSERT INTO pending_actions (id, user_id, action_type, summary, payload_json, status, conversation_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, userId, 'send_email', summary, JSON.stringify(payload), 'pending', conversationId, now);
    return {
      response: { ok: true, pending_action_id: id, status: 'awaiting_user_confirmation' },
      event: { type: 'confirmation_required', summary, pendingActionId: id, data: payload },
    };
  }

  if (name === 'propose_calendar_event') {
    const id = crypto.randomUUID();
    const payload = {
      summary: String(args.summary || ''),
      description: String(args.description || ''),
      startIso: String(args.start_iso || ''),
      endIso: String(args.end_iso || ''),
      location: String(args.location || ''),
    };
    const summary = `Create Google Calendar event "${payload.summary}"`;
    db.prepare(
      'INSERT INTO pending_actions (id, user_id, action_type, summary, payload_json, status, conversation_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, userId, 'create_calendar_event', summary, JSON.stringify(payload), 'pending', conversationId, now);
    return {
      response: { ok: true, pending_action_id: id, status: 'awaiting_user_confirmation' },
      event: { type: 'confirmation_required', summary, pendingActionId: id, data: payload },
    };
  }

  if (name === 'propose_delete_item') {
    const id = crypto.randomUUID();
    const payload = {
      itemType: String(args.item_type || ''),
      itemId: String(args.item_id || ''),
      reason: String(args.reason || ''),
    };
    const summary = `Delete ${payload.itemType}: ${payload.reason}`;
    db.prepare(
      'INSERT INTO pending_actions (id, user_id, action_type, summary, payload_json, status, conversation_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, userId, 'delete_item', summary, JSON.stringify(payload), 'pending', conversationId, now);
    return {
      response: { ok: true, pending_action_id: id, status: 'awaiting_user_confirmation' },
      event: { type: 'confirmation_required', summary, pendingActionId: id, data: payload },
    };
  }

  return {
    response: { ok: false, error: `Unknown tool: ${name}` },
    event: { type: 'tasks_listed', summary: `Unknown tool requested: ${name}` },
  };
}

function buildChatPromptContext(params: {
  userId: string;
  conversationId: string;
  userMessage: string;
  documentId?: string | null;
  documentIds?: string[];
  mode?: AiMode;
}): { systemInstruction: string; contents: Content[] } {
  const db = getDb();
  const historyRows = normalizeRows<{ role: string; content: string }>(
    db
      .prepare(
        'SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at ASC LIMIT 40'
      )
      .all(params.conversationId)
  );

  const personalContext = buildPersonalContextSummary(params.userId);
  const mode: AiMode = params.mode && MODE_INSTRUCTIONS[params.mode] ? params.mode : 'general';

  const docIds = Array.from(
    new Set([
      ...(params.documentIds || []),
      ...(params.documentId ? [params.documentId] : []),
    ])
  ).slice(0, 4);

  const docSections: string[] = [];
  if (docIds.length > 0) {
    const perDocBudget = Math.max(6000, Math.floor(20000 / docIds.length));
    for (const docId of docIds) {
      const doc = normalizeRow<{ id: string; original_name: string }>(
        db
          .prepare('SELECT id, original_name FROM documents WHERE id = ? AND user_id = ?')
          .get(docId, params.userId)
      );
      if (doc) {
        const relevantText = getRelevantDocumentContext(doc.id, params.userMessage, perDocBudget);
        if (relevantText) {
          docSections.push(`### Document: "${doc.original_name}"\n${relevantText}`);
        }
      }
    }
  }
  const documentSection =
    docSections.length > 0
      ? `\n\nAttached PDF Document Context (${docSections.length} file${docSections.length > 1 ? 's' : ''}):\n${docSections.join('\n\n')}`
      : '';

  const systemInstruction = [
    'You are RamVerse AI — "Your Intelligence. Your Creativity. Your World." Always identify yourself strictly as "RamVerse AI". Never refer to yourself by any other product name.',
    MODE_INSTRUCTIONS[mode],
    'Style: intelligent, clear, calm, creative, modern, and genuinely helpful.',
    'Format responses cleanly using Markdown: fenced code blocks with language tags, tables, numbered steps, LaTeX math ($...$ / $$...$$), and GitHub-style callouts (> [!NOTE], > [!TIP], > [!IMPORTANT], > [!WARNING]) when highlighting key takeaways.',
    'You have real persistent memory (when enabled by the user), tasks, reminders (Asia/Kolkata timezone), and optional multi-PDF document context.',
    'PRIVACY RULE: Only call save_memory when the user explicitly asks you to remember something AND memory is enabled. NEVER store sensitive secrets like passwords, API keys, bank/card numbers, or government IDs.',
    'When the user asks to add a task or to-do, call create_task.',
    'When the user asks to set a reminder, call create_reminder with an accurate ISO 8601 timestamp using +05:30 (Asia/Kolkata) or UTC.',
    'SAFETY RULE: Never claim you sent an email, created a calendar event, or deleted an item immediately. Always use propose_send_email, propose_calendar_event, or propose_delete_item so the user can review and confirm first.',
    'When PDF documents are attached, ground your answers in the provided excerpts, cite document names and [Section X] numbers, and compare files clearly when multiple are attached.',
    '',
    '--- LIVE USER CONTEXT ---',
    personalContext,
    documentSection,
  ].join('\n');

  const contents: Content[] = historyRows.map((row) => ({
    role: row.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: row.content }],
  }));

  return { systemInstruction, contents };
}

export async function generateChatResponse(params: {
  userId: string;
  conversationId: string;
  userMessage: string;
  documentId?: string | null;
  documentIds?: string[];
  mode?: AiMode;
}): Promise<{ text: string; toolEvents: ToolEvent[]; pendingActions: PendingActionRow[] }> {
  const ai = getClient();
  const db = getDb();
  const { systemInstruction, contents } = buildChatPromptContext(params);

  const toolEvents: ToolEvent[] = [];
  const pendingActionIds: string[] = [];
  let finalText = '';

  // Up to 3 tool-calling rounds
  for (let round = 0; round < 3; round++) {
    let response;
    try {
      response = await ai.models.generateContent({
        model: config.geminiModel,
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: NOVA_TOOLS }],
          temperature: 0.65,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini API request failed.';
      throw new AppError(502, `Gemini API error: ${msg}`, 'GEMINI_API_ERROR');
    }

    const functionCalls = response.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      finalText = (response.text || '').trim();
      break;
    }

    // Preserve model turn containing functionCall parts
    const modelParts = response.candidates?.[0]?.content?.parts || [];
    contents.push({
      role: 'model',
      parts: modelParts as Part[],
    });

    const responseParts: Part[] = [];
    for (const call of functionCalls) {
      const callName = call.name || '';
      const callArgs = (call.args || {}) as Record<string, unknown>;
      const result = executeToolCall(callName, callArgs, params.conversationId, params.userId);
      toolEvents.push(result.event);
      if (result.event.pendingActionId) {
        pendingActionIds.push(result.event.pendingActionId);
      }
      responseParts.push({
        functionResponse: {
          name: callName,
          response: result.response,
        },
      });
    }

    contents.push({
      role: 'user',
      parts: responseParts,
    });

    // If final round produced no follow-up text, synthesize on next loop or fallback
    if (round === 2 && !finalText) {
      finalText = (response.text || 'I processed the requested actions.').trim();
    }
  }

  if (!finalText) {
    finalText = 'Done. Let me know what you would like to do next.';
  }

  const pendingActions =
    pendingActionIds.length > 0
      ? normalizeRows<PendingActionRow>(
          db
            .prepare(
              `SELECT * FROM pending_actions WHERE id IN (${pendingActionIds.map(() => '?').join(',')})`
            )
            .all(...pendingActionIds)
        )
      : [];

  return { text: finalText, toolEvents, pendingActions };
}

export async function streamChatResponse(
  params: {
    userId: string;
    conversationId: string;
    userMessage: string;
    documentId?: string | null;
    documentIds?: string[];
    mode?: AiMode;
  },
  callbacks: {
    onDelta: (chunk: string) => void;
    onToolEvent: (event: ToolEvent) => void;
    shouldAbort?: () => boolean;
  }
): Promise<{ text: string; toolEvents: ToolEvent[]; pendingActions: PendingActionRow[] }> {
  const ai = getClient();
  const db = getDb();
  const { systemInstruction, contents } = buildChatPromptContext(params);

  const toolEvents: ToolEvent[] = [];
  const pendingActionIds: string[] = [];
  let accumulatedText = '';

  for (let round = 0; round < 3; round++) {
    if (callbacks.shouldAbort?.()) break;

    let stream;
    try {
      stream = await ai.models.generateContentStream({
        model: config.geminiModel,
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: NOVA_TOOLS }],
          temperature: 0.65,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini streaming request failed.';
      throw new AppError(502, `Gemini API error: ${msg}`, 'GEMINI_API_ERROR');
    }

    const collectedModelParts: Part[] = [];
    const collectedFunctionCalls: Array<{ name?: string; args?: Record<string, unknown> }> = [];

    for await (const chunk of stream) {
      if (callbacks.shouldAbort?.()) break;

      const parts = chunk.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        collectedModelParts.push(part as Part);
        if (part.functionCall) {
          collectedFunctionCalls.push({
            name: part.functionCall.name,
            args: (part.functionCall.args || {}) as Record<string, unknown>,
          });
        } else if (typeof part.text === 'string' && part.text.length > 0) {
          accumulatedText += part.text;
          callbacks.onDelta(part.text);
        }
      }
    }

    if (collectedFunctionCalls.length === 0) {
      break;
    }

    contents.push({
      role: 'model',
      parts: collectedModelParts,
    });

    const responseParts: Part[] = [];
    for (const call of collectedFunctionCalls) {
      const callName = call.name || '';
      const callArgs = call.args || {};
      const result = executeToolCall(callName, callArgs, params.conversationId, params.userId);
      toolEvents.push(result.event);
      callbacks.onToolEvent(result.event);
      if (result.event.pendingActionId) {
        pendingActionIds.push(result.event.pendingActionId);
      }
      responseParts.push({
        functionResponse: {
          name: callName,
          response: result.response,
        },
      });
    }

    contents.push({
      role: 'user',
      parts: responseParts,
    });
  }

  const finalText = accumulatedText.trim() || 'Done. Let me know what you would like to do next.';

  const pendingActions =
    pendingActionIds.length > 0
      ? normalizeRows<PendingActionRow>(
          db
            .prepare(
              `SELECT * FROM pending_actions WHERE id IN (${pendingActionIds.map(() => '?').join(',')})`
            )
            .all(...pendingActionIds)
        )
      : [];

  return { text: finalText, toolEvents, pendingActions };
}

export async function generateDocumentAnswer(params: {
  documentId: string;
  documentName: string;
  question: string;
}): Promise<{ answer: string; usedExcerptChars: number }> {
  const ai = getClient();
  const excerpt = getRelevantDocumentContext(params.documentId, params.question, 24000);
  if (!excerpt) {
    throw new AppError(
      400,
      'This PDF does not contain extractable text (it may be scanned images).',
      'EMPTY_PDF_TEXT'
    );
  }

  try {
    const response = await ai.models.generateContent({
      model: config.geminiModel,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Document: "${params.documentName}"\n\nRelevant Excerpts:\n${excerpt}\n\nQuestion: ${params.question}`,
            },
          ],
        },
      ],
      config: {
        systemInstruction:
          'You are RamVerse AI analyzing an uploaded PDF document. Answer accurately using ONLY the provided excerpts. Quote or reference [Section X] numbers where helpful. If the answer is not in the excerpts, state that clearly instead of guessing.',
        temperature: 0.3,
      },
    });

    return {
      answer: (response.text || 'I could not generate an answer for that question.').trim(),
      usedExcerptChars: excerpt.length,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini API error while analyzing PDF.';
    throw new AppError(502, `Gemini PDF Q&A error: ${msg}`, 'GEMINI_API_ERROR');
  }
}

export async function generateDocumentSummary(params: {
  documentId: string;
  documentName: string;
}): Promise<{ summary: string; usedExcerptChars: number }> {
  const ai = getClient();
  const excerpt = getRelevantDocumentContext(
    params.documentId,
    'overview summary key points findings dates numbers action items recommendations',
    28000
  );
  if (!excerpt) {
    throw new AppError(
      400,
      'This PDF does not contain extractable text (it may be scanned images).',
      'EMPTY_PDF_TEXT'
    );
  }

  try {
    const response = await ai.models.generateContent({
      model: config.geminiModel,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Document: "${params.documentName}"\n\nExcerpts:\n${excerpt}\n\nProvide a crisp, high-value summary with:\n1. **Executive Overview** (2–3 sentences)\n2. **Key Points & Insights** (bullet list)\n3. **Important Dates, Metrics, or Entities** (if present)\n4. **Recommended Action Items** (if applicable)\nCite [Section X] where helpful.`,
            },
          ],
        },
      ],
      config: {
        systemInstruction:
          'You are RamVerse AI summarizing an uploaded PDF document. Be accurate, structured, concise, and strictly grounded in the excerpts provided.',
        temperature: 0.25,
      },
    });
    return {
      summary: (response.text || 'Unable to generate summary.').trim(),
      usedExcerptChars: excerpt.length,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini API error while summarizing PDF.';
    throw new AppError(502, `Gemini summary error: ${msg}`, 'GEMINI_API_ERROR');
  }
}

export async function compareDocuments(params: {
  documents: Array<{ id: string; original_name: string }>;
  question: string;
}): Promise<{ answer: string; usedExcerptChars: number }> {
  const ai = getClient();
  const perDocBudget = Math.max(5000, Math.floor(26000 / params.documents.length));
  const blocks: string[] = [];
  let totalChars = 0;

  for (const doc of params.documents) {
    const excerpt = getRelevantDocumentContext(doc.id, params.question, perDocBudget);
    if (excerpt) {
      blocks.push(`=== Document: "${doc.original_name}" ===\n${excerpt}`);
      totalChars += excerpt.length;
    }
  }

  if (blocks.length === 0) {
    throw new AppError(400, 'Selected PDFs do not contain extractable text.', 'EMPTY_PDF_TEXT');
  }

  try {
    const response = await ai.models.generateContent({
      model: config.geminiModel,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `${blocks.join('\n\n')}\n\nComparison Request: ${params.question}`,
            },
          ],
        },
      ],
      config: {
        systemInstruction:
          'You are RamVerse AI comparing multiple PDF documents. Compare accurately using ONLY the provided excerpts. Use a clean Markdown comparison table when helpful, clearly highlight similarities, differences, and cite document names and [Section X].',
        temperature: 0.3,
      },
    });
    return {
      answer: (response.text || 'Unable to compare documents.').trim(),
      usedExcerptChars: totalChars,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini API error while comparing PDFs.';
    throw new AppError(502, `Gemini compare error: ${msg}`, 'GEMINI_API_ERROR');
  }
}

export async function generateConversationTitle(firstMessage: string): Promise<string> {
  const clean = firstMessage.replace(/\s+/g, ' ').trim();
  if (clean.length <= 42) return clean || 'New Conversation';
  return `${clean.slice(0, 40).trim()}…`;
}
