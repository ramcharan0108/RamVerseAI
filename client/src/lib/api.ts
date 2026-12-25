import type {
  AiMode,
  AuthUser,
  CalendarEvent,
  ChatMessage,
  Conversation,
  DashboardData,
  DocumentItem,
  DriveFile,
  GmailMessage,
  GoogleStatus,
  HealthStatus,
  MemoryCategory,
  MemoryItem,
  PendingAction,
  PrivacyCounts,
  ReminderItem,
  ReminderStatus,
  TaskItem,
  TaskPriority,
  TaskStatus,
  ToolEvent,
} from '../types';

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = init?.body instanceof FormData;
  const res = await fetch(path, {
    credentials: 'include',
    ...init,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code: string | undefined;
    try {
      const data = (await res.json()) as { error?: string; code?: string };
      if (data.error) message = data.error;
      if (data.code) code = data.code;
    } catch {
      // Keep default error message
    }
    if (res.status === 401 && !path.startsWith('/api/auth/login') && !path.startsWith('/api/auth/register') && !path.startsWith('/api/auth/change-password')) {
      unauthorizedHandler?.();
    }
    throw new ApiError(res.status, message, code);
  }

  return (await res.json()) as T;
}

export const api = {
  health: () => request<HealthStatus>('/api/health'),
  dashboard: () => request<DashboardData>('/api/dashboard'),

  // Auth / accounts
  auth: {
    me: () => request<{ user: AuthUser }>('/api/auth/me'),
    login: (data: { email: string; password: string }) =>
      request<{ user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    register: (data: { name: string; email: string; password: string }) =>
      request<{ user: AuthUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    logout: () => request<{ loggedOut: boolean }>('/api/auth/logout', { method: 'POST' }),
    changePassword: (data: { currentPassword: string; newPassword: string }) =>
      request<{ updated: boolean }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },

  // Chat & conversations
  listConversations: () => request<{ conversations: Conversation[] }>('/api/chat/conversations'),
  createConversation: (title?: string) =>
    request<{ conversation: Conversation }>('/api/chat/conversations', {
      method: 'POST',
      body: JSON.stringify(title ? { title } : {}),
    }),
  renameConversation: (id: string, title: string) =>
    request<{ conversation: Conversation }>(`/api/chat/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    }),
  deleteConversation: (id: string) =>
    request<{ deleted: boolean }>(`/api/chat/conversations/${id}`, { method: 'DELETE' }),
  getMessages: (conversationId: string) =>
    request<{ conversation: Conversation; messages: ChatMessage[]; pendingActions: PendingAction[] }>(
      `/api/chat/conversations/${conversationId}/messages`
    ),
  sendMessage: (
    conversationId: string,
    content: string,
    options?: { documentId?: string | null; documentIds?: string[]; mode?: AiMode }
  ) =>
    request<{
      title: string;
      userMessage: ChatMessage;
      assistantMessage: ChatMessage;
      pendingActions: PendingAction[];
    }>(`/api/chat/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        content,
        documentId: options?.documentId || null,
        documentIds: options?.documentIds,
        mode: options?.mode || 'general',
      }),
    }),
  streamMessage: async (
    conversationId: string,
    content: string,
    options: { documentId?: string | null; documentIds?: string[]; mode?: AiMode } | null | undefined,
    handlers: {
      onUserMessage?: (data: { title: string; userMessage: ChatMessage }) => void;
      onDelta?: (text: string) => void;
      onToolEvent?: (event: ToolEvent) => void;
      onDone?: (data: {
        title: string;
        assistantMessage: ChatMessage;
        pendingActions: PendingAction[];
      }) => void;
      onError?: (error: { error: string; code?: string }) => void;
    },
    signal?: AbortSignal
  ) => {
    const res = await fetch(`/api/chat/conversations/${conversationId}/messages/stream`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content,
        documentId: options?.documentId || null,
        documentIds: options?.documentIds,
        mode: options?.mode || 'general',
      }),
      signal,
    });

    if (!res.ok) {
      let message = `Request failed (${res.status})`;
      let code: string | undefined;
      try {
        const data = (await res.json()) as { error?: string; code?: string };
        if (data.error) message = data.error;
        if (data.code) code = data.code;
      } catch {
        // Keep default
      }
      throw new ApiError(res.status, message, code);
    }

    if (!res.body) {
      throw new ApiError(500, 'Streaming response body unavailable.', 'STREAM_UNAVAILABLE');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const dispatchBlock = (block: string) => {
      const lines = block.split(/\r?\n/);
      let eventName = 'message';
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length === 0) return;
      let payload: unknown;
      try {
        payload = JSON.parse(dataLines.join('\n'));
      } catch {
        return;
      }
      if (eventName === 'user_message') {
        handlers.onUserMessage?.(payload as { title: string; userMessage: ChatMessage });
      } else if (eventName === 'delta') {
        handlers.onDelta?.((payload as { text: string }).text || '');
      } else if (eventName === 'tool_event') {
        handlers.onToolEvent?.(payload as ToolEvent);
      } else if (eventName === 'done') {
        handlers.onDone?.(
          payload as {
            title: string;
            assistantMessage: ChatMessage;
            pendingActions: PendingAction[];
          }
        );
      } else if (eventName === 'error') {
        handlers.onError?.(payload as { error: string; code?: string });
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() || '';
      for (const part of parts) {
        if (part.trim()) dispatchBlock(part);
      }
    }
    if (buffer.trim()) dispatchBlock(buffer);
  },
  editMessageForResend: (conversationId: string, messageId: string, content: string) =>
    request<{ readyForResend: boolean; content: string }>(
      `/api/chat/conversations/${conversationId}/messages/${messageId}`,
      { method: 'PATCH', body: JSON.stringify({ content }) }
    ),
  truncateForRegenerate: (conversationId: string, messageId: string) =>
    request<{ truncated: boolean; prompt: string }>(
      `/api/chat/conversations/${conversationId}/messages/${messageId}/truncate`,
      { method: 'DELETE' }
    ),
  listPendingActions: () => request<{ actions: PendingAction[] }>('/api/chat/actions/pending'),
  confirmAction: (id: string) =>
    request<{ id: string; status: string; result: unknown }>(`/api/chat/actions/${id}/confirm`, {
      method: 'POST',
    }),
  rejectAction: (id: string) =>
    request<{ id: string; status: string }>(`/api/chat/actions/${id}/reject`, { method: 'POST' }),

  // Memories
  listMemories: (params?: { category?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.category && params.category !== 'all') qs.set('category', params.category);
    if (params?.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ memories: MemoryItem[]; memoryEnabled: boolean }>(`/api/memories${suffix}`);
  },
  getMemorySettings: () => request<{ enabled: boolean }>('/api/memories/settings'),
  setMemorySettings: (enabled: boolean) =>
    request<{ enabled: boolean }>('/api/memories/settings', {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  createMemory: (data: { category: MemoryCategory; content: string }) =>
    request<{ memory: MemoryItem }>('/api/memories', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateMemory: (id: string, data: { category?: MemoryCategory; content?: string }) =>
    request<{ memory: MemoryItem }>(`/api/memories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteMemory: (id: string) =>
    request<{ deleted: boolean }>(`/api/memories/${id}`, { method: 'DELETE' }),

  // Tasks
  listTasks: (params?: { status?: string; priority?: string; scope?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.priority && params.priority !== 'all') qs.set('priority', params.priority);
    if (params?.scope) qs.set('scope', params.scope);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ tasks: TaskItem[] }>(`/api/tasks${suffix}`);
  },
  createTask: (data: {
    title: string;
    description?: string;
    priority?: TaskPriority;
    due_date?: string | null;
  }) =>
    request<{ task: TaskItem }>('/api/tasks', { method: 'POST', body: JSON.stringify(data) }),
  updateTask: (
    id: string,
    data: Partial<{
      title: string;
      description: string;
      priority: TaskPriority;
      status: TaskStatus;
      due_date: string | null;
    }>
  ) =>
    request<{ task: TaskItem }>(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteTask: (id: string) => request<{ deleted: boolean }>(`/api/tasks/${id}`, { method: 'DELETE' }),

  // Reminders
  listReminders: () => request<{ reminders: ReminderItem[]; timezone: string }>('/api/reminders'),
  getDueReminders: () =>
    request<{ dueReminders: ReminderItem[]; serverTime: string; timezone: string }>(
      '/api/reminders/due'
    ),
  createReminder: (data: { title: string; notes?: string; remind_at: string; timezone?: string }) =>
    request<{ reminder: ReminderItem }>('/api/reminders', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateReminder: (
    id: string,
    data: Partial<{ title: string; notes: string; remind_at: string; status: ReminderStatus }>
  ) =>
    request<{ reminder: ReminderItem }>(`/api/reminders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteReminder: (id: string) =>
    request<{ deleted: boolean }>(`/api/reminders/${id}`, { method: 'DELETE' }),

  // PDF Documents
  listDocuments: () => request<{ documents: DocumentItem[] }>('/api/documents'),
  getDocument: (id: string) => request<{ document: DocumentItem }>(`/api/documents/${id}`),
  uploadDocument: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ document: DocumentItem }>('/api/documents/upload', {
      method: 'POST',
      body: form,
    });
  },
  askDocument: (id: string, question: string) =>
    request<{
      documentId: string;
      documentName: string;
      question: string;
      answer: string;
      usedExcerptChars: number;
    }>(`/api/documents/${id}/ask`, { method: 'POST', body: JSON.stringify({ question }) }),
  summarizeDocument: (id: string) =>
    request<{
      documentId: string;
      documentName: string;
      summary: string;
      usedExcerptChars: number;
    }>(`/api/documents/${id}/summarize`, { method: 'POST' }),
  compareDocuments: (documentIds: string[], question?: string) =>
    request<{
      documents: Array<{ id: string; original_name: string }>;
      question: string;
      answer: string;
      usedExcerptChars: number;
    }>('/api/documents/compare', {
      method: 'POST',
      body: JSON.stringify({ documentIds, ...(question ? { question } : {}) }),
    }),
  deleteDocument: (id: string) =>
    request<{ deleted: boolean }>(`/api/documents/${id}`, { method: 'DELETE' }),

  // Google Integrations
  googleStatus: () => request<GoogleStatus>('/api/integrations/google/status'),
  googleAuthUrl: () => request<{ url: string; state: string }>('/api/integrations/google/auth-url'),
  googleDisconnect: () =>
    request<{ disconnected: boolean }>('/api/integrations/google/disconnect', { method: 'POST' }),
  gmailMessages: () => request<{ messages: GmailMessage[] }>('/api/integrations/google/gmail/messages'),
  proposeEmail: (data: { to: string; subject: string; body: string }) =>
    request<{ pendingAction: PendingAction }>('/api/integrations/google/gmail/propose-send', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  calendarEvents: () => request<{ events: CalendarEvent[] }>('/api/integrations/google/calendar/events'),
  proposeCalendarEvent: (data: {
    summary: string;
    description?: string;
    startIso: string;
    endIso: string;
    location?: string;
  }) =>
    request<{ pendingAction: PendingAction }>('/api/integrations/google/calendar/propose-event', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  driveFiles: () => request<{ files: DriveFile[] }>('/api/integrations/google/drive/files'),

  // Privacy & Data controls
  privacySummary: () => request<{ counts: PrivacyCounts }>('/api/privacy/summary'),
  purgeData: (category: string, confirmText: string) =>
    request<{ purged: boolean; category: string }>('/api/privacy/purge', {
      method: 'DELETE',
      body: JSON.stringify({ category, confirmText }),
    }),
};
