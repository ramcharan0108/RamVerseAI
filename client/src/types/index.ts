export interface AuthUser {
  id: string;
  name: string;
  email: string;
  created_at: string;
}

export type NavTab =
  | 'dashboard'
  | 'chat'
  | 'tasks'
  | 'reminders'
  | 'memories'
  | 'documents'
  | 'integrations'
  | 'settings';

export type AiMode =
  | 'general'
  | 'education'
  | 'coding'
  | 'writing'
  | 'creative'
  | 'productivity';

export interface VoiceHistoryEntry {
  id: string;
  transcript: string;
  responsePreview?: string;
  mode: AiMode;
  createdAt: string;
}

export type NovaOrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

export interface HealthStatus {
  status: string;
  name: string;
  timestamp: string;
  timezone: string;
  localTime: string;
  gemini: {
    configured: boolean;
    model: string;
  };
  google: GoogleStatus;
}

export interface GoogleServiceInfo {
  name: string;
  connected: boolean;
  scopes: string[];
}

export interface GoogleStatus {
  configured: boolean;
  connected: boolean;
  accountEmail: string | null;
  updatedAt: string | null;
  redirectUri: string;
  services: {
    gmail: GoogleServiceInfo;
    calendar: GoogleServiceInfo;
    drive: GoogleServiceInfo;
  };
}

export interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count?: number;
  last_message?: string | null;
}

export interface ToolEvent {
  type: 'memory_saved' | 'task_created' | 'reminder_created' | 'tasks_listed' | 'confirmation_required';
  summary: string;
  pendingActionId?: string;
  data?: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  document_id?: string | null;
  toolEvents: ToolEvent[];
  created_at: string;
}

export interface PendingAction {
  id: string;
  action_type: 'send_email' | 'create_calendar_event' | 'delete_item' | string;
  summary: string;
  payload: Record<string, string>;
  status: 'pending' | 'executed' | 'rejected' | 'failed';
  error_message?: string | null;
  conversation_id?: string | null;
  created_at: string;
  resolved_at?: string | null;
}

export type MemoryCategory = 'preference' | 'personal' | 'work' | 'goal' | 'fact' | 'other';

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  content: string;
  source: 'manual' | 'assistant';
  created_at: string;
  updated_at: string;
}

export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'pending' | 'in_progress' | 'completed';

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  due_date: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export type ReminderStatus = 'scheduled' | 'notified' | 'completed' | 'dismissed';

export interface ReminderItem {
  id: string;
  title: string;
  notes: string;
  remind_at: string;
  timezone: string;
  status: ReminderStatus;
  created_at: string;
  updated_at: string;
}

export interface DocumentItem {
  id: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  page_count: number;
  text_length: number;
  created_at: string;
  preview?: string;
  truncated?: boolean;
}

export interface DashboardData {
  greeting: string;
  timezone: string;
  localTime: string;
  todayKey: string;
  isoTime: string;
  systemStatus: {
    geminiConfigured: boolean;
    googleConnected: boolean;
    database: string;
  };
  stats: {
    pending_tasks: number;
    completed_tasks: number;
    scheduled_reminders: number;
    total_memories: number;
    total_documents: number;
    total_conversations: number;
  };
  todaysTasks: TaskItem[];
  upcomingReminders: ReminderItem[];
  recentConversations: Conversation[];
  pendingActions: Array<Omit<PendingAction, 'payload'> & { payload_json: string }>;
}

export interface PrivacyCounts {
  conversations: number;
  messages: number;
  memories: number;
  tasks: number;
  reminders: number;
  documents: number;
  pending_actions: number;
  oauth_tokens: number;
}

export interface GmailMessage {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export interface CalendarEvent {
  id: string;
  summary: string;
  start: string;
  end: string;
  location: string;
  htmlLink: string;
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}
