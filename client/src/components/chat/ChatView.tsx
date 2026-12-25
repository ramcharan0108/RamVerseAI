import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bot,
  Brain,
  Check,
  CheckSquare,
  Copy,
  Download,
  FileText,
  History,
  Loader2,
  MessageSquarePlus,
  Mic,
  MicOff,
  PanelLeft,
  Paperclip,
  Pencil,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AI_MODES, getAiModeMeta } from '../../lib/aiModes';
import { api, ApiError } from '../../lib/api';
import { CINEMATIC_EASE } from '../../lib/motion';
import { formatIstDateTime, formatRelativeTime } from '../../lib/time';
import type {
  AiMode,
  ChatMessage,
  Conversation,
  DocumentItem,
  NovaOrbState,
  PendingAction,
  VoiceHistoryEntry,
} from '../../types';
import { AudioWaveform } from '../ui/AudioWaveform';
import { ConfirmModal } from '../ui/ConfirmModal';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { NovaCore } from '../ui/NovaCore';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ChatViewProps {
  userId: string;
  initialConversationId?: string | null;
  initialPromptSignal?: { id: number; prompt: string; mode: AiMode } | null;
  triggerVoiceSignal: number;
  geminiConfigured: boolean;
  onOrbStateChange: (state: NovaOrbState) => void;
  onDataMutated: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
  voice: {
    sttSupported: boolean;
    ttsSupported: boolean;
    isListening: boolean;
    isSpeaking: boolean;
    interimTranscript: string;
    voiceError: string | null;
    autoSpeak: boolean;
    setAutoSpeak: (v: boolean) => void;
    startListening: (cb: (text: string) => void) => void;
    stopListening: () => void;
    speak: (text: string) => void;
    stopSpeaking: () => void;
    clearVoiceError: () => void;
  };
}

export function ChatView({
  userId,
  initialConversationId,
  initialPromptSignal,
  triggerVoiceSignal,
  geminiConfigured,
  onOrbStateChange,
  onDataMutated,
  onToast,
  voice,
}: ChatViewProps) {
  const voiceHistoryKey = `rv_voice_history_${userId}`;

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [convoSearch, setConvoSearch] = useState('');
  const [activeId, setActiveId] = useState<string | null>(initialConversationId || null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pendingActions, setPendingActions] = useState<PendingAction[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [mode, setMode] = useState<AiMode>(initialPromptSignal?.mode || 'general');
  const [memoryEnabled, setMemoryEnabled] = useState(true);

  const [input, setInput] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [showSidebar, setShowSidebar] = useState(true);
  const [showVoiceHistory, setShowVoiceHistory] = useState(false);
  const [voiceHistory, setVoiceHistory] = useState<VoiceHistoryEntry[]>(() => {
    try {
      const saved = localStorage.getItem(voiceHistoryKey);
      return saved ? (JSON.parse(saved) as VoiceHistoryEntry[]) : [];
    } catch {
      return [];
    }
  });

  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editMsgDraft, setEditMsgDraft] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const lastVoiceSignalRef = useRef<number>(0);
  const lastPromptSignalRef = useRef<number>(0);
  const streamAbortRef = useRef<AbortController | null>(null);

  const currentOrbState: NovaOrbState = useMemo(() => {
    if (chatError || voice.voiceError || !geminiConfigured) return 'error';
    if (voice.isListening) return 'listening';
    if (sending) return 'thinking';
    if (voice.isSpeaking) return 'speaking';
    return 'idle';
  }, [chatError, voice.voiceError, geminiConfigured, voice.isListening, sending, voice.isSpeaking]);

  useEffect(() => {
    onOrbStateChange(currentOrbState);
  }, [currentOrbState, onOrbStateChange]);

  useEffect(() => {
    try {
      localStorage.setItem(voiceHistoryKey, JSON.stringify(voiceHistory.slice(0, 30)));
    } catch {
      // Ignore storage quota errors
    }
  }, [voiceHistory, voiceHistoryKey]);

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, sending]);

  const loadConversations = useCallback(async () => {
    try {
      const [{ conversations: list }, { documents: docs }, memSettings] = await Promise.all([
        api.listConversations(),
        api.listDocuments(),
        api.getMemorySettings(),
      ]);
      setConversations(list);
      setDocuments(docs);
      setMemoryEnabled(memSettings.enabled);
      if (initialConversationId && list.some((c) => c.id === initialConversationId)) {
        setActiveId(initialConversationId);
      } else if (!activeId && list.length > 0 && !initialPromptSignal) {
        setActiveId(list[0].id);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load conversations.');
    } finally {
      setLoadingList(false);
    }
  }, [initialConversationId, activeId, initialPromptSignal, onToast]);

  useEffect(() => {
    loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (initialConversationId) setActiveId(initialConversationId);
  }, [initialConversationId]);

  const loadMessages = useCallback(async (id: string) => {
    setLoadingMsgs(true);
    setChatError(null);
    try {
      const res = await api.getMessages(id);
      setMessages(res.messages);
      setPendingActions(res.pendingActions);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not load conversation.');
    } finally {
      setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    if (activeId) {
      loadMessages(activeId);
    } else {
      setMessages([]);
      setPendingActions([]);
    }
  }, [activeId, loadMessages]);

  const handleNewConversation = useCallback(async (): Promise<string | null> => {
    try {
      const { conversation } = await api.createConversation();
      setConversations((prev) => [conversation, ...prev]);
      setActiveId(conversation.id);
      setMessages([]);
      setPendingActions([]);
      setChatError(null);
      return conversation.id;
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not create conversation.');
      return null;
    }
  }, [onToast]);

  const handleSend = useCallback(
    async (
      overrideText?: string,
      opts?: { conversationId?: string; mode?: AiMode; fromVoice?: boolean }
    ) => {
      const content = (overrideText ?? input).trim();
      if (!content || sending) return;

      const activeMode = opts?.mode || mode;
      setChatError(null);
      setShowAttachMenu(false);

      let targetId = opts?.conversationId || activeId;
      if (!targetId) {
        targetId = await handleNewConversation();
        if (!targetId) return;
      }

      const tempUserId = `temp-user-${Date.now()}`;
      const tempAssistantId = `temp-assistant-${Date.now()}`;
      const optimisticMsg: ChatMessage = {
        id: tempUserId,
        conversation_id: targetId,
        role: 'user',
        content,
        document_id: selectedDocIds[0] || null,
        toolEvents: [],
        created_at: new Date().toISOString(),
      };
      const streamingMsg: ChatMessage = {
        id: tempAssistantId,
        conversation_id: targetId,
        role: 'assistant',
        content: '',
        document_id: selectedDocIds[0] || null,
        toolEvents: [],
        created_at: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, optimisticMsg, streamingMsg]);
      if (!overrideText) setInput('');
      setSending(true);

      const controller = new AbortController();
      streamAbortRef.current = controller;
      let streamErrored = false;
      const voiceEntryId = opts?.fromVoice ? `${Date.now()}` : null;

      if (voiceEntryId) {
        setVoiceHistory((prev) => [
          {
            id: voiceEntryId,
            transcript: content,
            mode: activeMode,
            createdAt: new Date().toISOString(),
          },
          ...prev.slice(0, 29),
        ]);
      }

      try {
        await api.streamMessage(
          targetId,
          content,
          { documentIds: selectedDocIds, mode: activeMode },
          {
            onUserMessage: ({ title, userMessage }) => {
              setMessages((prev) => prev.map((m) => (m.id === tempUserId ? userMessage : m)));
              setConversations((prev) =>
                prev.map((c) => (c.id === targetId ? { ...c, title } : c))
              );
            },
            onDelta: (chunk) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempAssistantId ? { ...m, content: m.content + chunk } : m
                )
              );
            },
            onToolEvent: (event) => {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempAssistantId
                    ? { ...m, toolEvents: [...m.toolEvents, event] }
                    : m
                )
              );
            },
            onDone: ({ title, assistantMessage, pendingActions: newPending }) => {
              setMessages((prev) =>
                prev.map((m) => (m.id === tempAssistantId ? assistantMessage : m))
              );
              if (voiceEntryId) {
                setVoiceHistory((prev) =>
                  prev.map((v) =>
                    v.id === voiceEntryId
                      ? { ...v, responsePreview: assistantMessage.content.slice(0, 140) }
                      : v
                  )
                );
              }
              if (newPending.length > 0) {
                setPendingActions((prev) => [...newPending, ...prev]);
              }
              setConversations((prev) =>
                prev
                  .map((c) =>
                    c.id === targetId
                      ? { ...c, title, updated_at: assistantMessage.created_at }
                      : c
                  )
                  .sort(
                    (a, b) =>
                      new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
                  )
              );
              if (assistantMessage.toolEvents?.length > 0) {
                onDataMutated();
              }
              if (voice.autoSpeak) {
                voice.speak(assistantMessage.content);
              }
            },
            onError: ({ error }) => {
              streamErrored = true;
              setMessages((prev) =>
                prev.filter((m) => m.id !== tempUserId && m.id !== tempAssistantId)
              );
              if (!overrideText) setInput(content);
              setChatError(error);
              onToast('error', error);
            },
          },
          controller.signal
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          onToast('info', 'Generation stopped.');
          setMessages((prev) =>
            prev.filter((m) => !(m.id === tempAssistantId && !m.content.trim()))
          );
        } else if (!streamErrored) {
          setMessages((prev) =>
            prev.filter((m) => m.id !== tempUserId && m.id !== tempAssistantId)
          );
          if (!overrideText) setInput(content);
          const message =
            err instanceof ApiError
              ? err.message
              : err instanceof Error
                ? err.message
                : 'Failed to reach RamVerse AI backend.';
          setChatError(message);
          onToast('error', message);
        }
      } finally {
        streamAbortRef.current = null;
        setSending(false);
      }
    },
    [input, sending, mode, activeId, selectedDocIds, handleNewConversation, onDataMutated, onToast, voice]
  );

  // Trigger prompt/mode launched from Dashboard hero composer
  useEffect(() => {
    if (
      initialPromptSignal &&
      initialPromptSignal.id > 0 &&
      initialPromptSignal.id !== lastPromptSignalRef.current
    ) {
      lastPromptSignalRef.current = initialPromptSignal.id;
      setMode(initialPromptSignal.mode);
      if (initialPromptSignal.prompt.trim()) {
        (async () => {
          const newId = await handleNewConversation();
          if (newId) {
            await handleSend(initialPromptSignal.prompt, {
              conversationId: newId,
              mode: initialPromptSignal.mode,
            });
          }
        })();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPromptSignal]);

  const handleVoiceToggle = () => {
    if (voice.isListening) {
      voice.stopListening();
      return;
    }
    voice.startListening((transcript) => {
      handleSend(transcript, { fromVoice: true });
    });
  };

  useEffect(() => {
    if (triggerVoiceSignal > 0 && triggerVoiceSignal !== lastVoiceSignalRef.current) {
      lastVoiceSignalRef.current = triggerVoiceSignal;
      if (voice.sttSupported && !voice.isListening) {
        voice.startListening((transcript) => handleSend(transcript, { fromVoice: true }));
      } else if (!voice.sttSupported) {
        onToast('info', 'Speech recognition requires Chrome or Edge.');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triggerVoiceSignal]);

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedMsgId(msg.id);
      window.setTimeout(() => setCopiedMsgId((prev) => (prev === msg.id ? null : prev)), 1800);
    } catch {
      onToast('error', 'Clipboard copy was blocked.');
    }
  };

  const handleRegenerate = async (msg: ChatMessage) => {
    if (!activeId || sending) return;
    try {
      const res = await api.truncateForRegenerate(activeId, msg.id);
      await loadMessages(activeId);
      await handleSend(res.prompt, { conversationId: activeId });
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not regenerate response.');
    }
  };

  const handleCommitEditMessage = async (msg: ChatMessage) => {
    const trimmed = editMsgDraft.trim();
    if (!activeId || !trimmed || sending) return;
    setEditingMsgId(null);
    try {
      await api.editMessageForResend(activeId, msg.id, trimmed);
      await loadMessages(activeId);
      await handleSend(trimmed, { conversationId: activeId });
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not edit message.');
    }
  };

  const handleCommitRename = async (convo: Conversation) => {
    const trimmed = renameDraft.trim();
    setRenamingId(null);
    if (!trimmed || trimmed === convo.title) return;
    try {
      const { conversation } = await api.renameConversation(convo.id, trimmed);
      setConversations((prev) =>
        prev.map((c) => (c.id === convo.id ? { ...c, title: conversation.title } : c))
      );
      onToast('success', 'Conversation renamed.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Rename failed.');
    }
  };

  const handleDeleteConversation = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteConversation(deleteTarget.id);
      const remaining = conversations.filter((c) => c.id !== deleteTarget.id);
      setConversations(remaining);
      if (activeId === deleteTarget.id) {
        setActiveId(remaining[0]?.id || null);
      }
      setDeleteTarget(null);
      onDataMutated();
      onToast('success', 'Conversation deleted.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handlePendingDecision = async (action: PendingAction, decision: 'confirm' | 'reject') => {
    setActionBusyId(action.id);
    try {
      if (decision === 'confirm') {
        await api.confirmAction(action.id);
        setPendingActions((prev) =>
          prev.map((a) => (a.id === action.id ? { ...a, status: 'executed' } : a))
        );
        onToast('success', 'Confirmed and executed successfully.');
        onDataMutated();
      } else {
        await api.rejectAction(action.id);
        setPendingActions((prev) =>
          prev.map((a) => (a.id === action.id ? { ...a, status: 'rejected' } : a))
        );
        onToast('info', 'Action cancelled.');
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const toggleDocSelection = (docId: string) => {
    setSelectedDocIds((prev) => {
      if (prev.includes(docId)) return prev.filter((id) => id !== docId);
      if (prev.length >= 4) {
        onToast('info', 'You can attach up to 4 PDFs per message.');
        return prev;
      }
      return [...prev, docId];
    });
  };

  const filteredConversations = conversations.filter((c) =>
    c.title.toLowerCase().includes(convoSearch.trim().toLowerCase())
  );

  const openPendingActions = pendingActions.filter((a) => a.status === 'pending');
  const activeModeMeta = getAiModeMeta(mode);
  const voiceStateLabel = currentOrbState.toUpperCase();

  return (
    <div className="h-[calc(100vh-8rem)] max-w-7xl mx-auto flex gap-4">
      {/* Conversations Sidebar */}
      {showSidebar && (
        <aside className="w-64 shrink-0 hidden md:flex flex-col nova-glass rounded-2xl overflow-hidden">
          <div className="p-3 border-b border-slate-800/80 space-y-2.5">
            <button
              type="button"
              onClick={handleNewConversation}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-200 text-xs font-semibold transition-colors"
            >
              <MessageSquarePlus className="w-4 h-4" />
              New Chat
            </button>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={convoSearch}
                onChange={(e) => setConvoSearch(e.target.value)}
                placeholder="Search chats..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#050b16]/80 border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:border-sky-400/50 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {loadingList ? (
              <LoadingSpinner label="Loading" />
            ) : filteredConversations.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8 px-3">
                {convoSearch ? 'No matching chats.' : 'No conversations yet. Start chatting with RamVerse AI!'}
              </p>
            ) : (
              filteredConversations.map((convo) => (
                <div
                  key={convo.id}
                  className={`group flex items-center gap-1.5 px-3 py-2.5 rounded-xl cursor-pointer transition-all ${
                    activeId === convo.id
                      ? 'bg-sky-500/14 border border-sky-400/30 text-white'
                      : 'border border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                  }`}
                  onClick={() => setActiveId(convo.id)}
                >
                  <div className="min-w-0 flex-1">
                    {renamingId === convo.id ? (
                      <input
                        type="text"
                        value={renameDraft}
                        autoFocus
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => handleCommitRename(convo)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCommitRename(convo);
                          if (e.key === 'Escape') setRenamingId(null);
                        }}
                        className="w-full rounded-md bg-slate-950 border border-sky-400/60 px-2 py-0.5 text-xs text-white focus:outline-none"
                      />
                    ) : (
                      <>
                        <p className="text-xs font-medium truncate">{convo.title}</p>
                        <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                          {formatRelativeTime(convo.updated_at)}
                        </p>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingId(convo.id);
                      setRenameDraft(convo.title);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-500 hover:text-sky-300 transition-all"
                    aria-label={`Rename ${convo.title}`}
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteTarget(convo);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-500 hover:text-rose-400 transition-all"
                    aria-label={`Delete ${convo.title}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>
      )}

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col nova-glass rounded-2xl overflow-hidden min-w-0 relative">
        {/* Toolbar */}
        <div className="px-4 py-2.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 bg-[#050b16]/60">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setShowSidebar((s) => !s)}
              className="hidden md:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-sky-200 hover:bg-white/[0.05]"
              title="Toggle conversation list"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleNewConversation}
              className="md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-200 text-xs"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" /> New
            </button>
            <span className="text-sm font-medium text-white truncate max-w-[180px] sm:max-w-[260px]">
              {conversations.find((c) => c.id === activeId)?.title || 'New Conversation'}
            </span>
            <span
              className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider border ${
                currentOrbState === 'listening'
                  ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                  : currentOrbState === 'thinking'
                    ? 'bg-violet-500/15 border-violet-400/35 text-violet-200'
                    : currentOrbState === 'speaking'
                      ? 'bg-sky-500/15 border-sky-400/35 text-sky-200'
                      : currentOrbState === 'error'
                        ? 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                        : 'bg-white/[0.03] border-slate-700/70 text-slate-400'
              }`}
            >
              {voiceStateLabel}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span
              title={memoryEnabled ? 'Personal memory is active' : 'Personal memory is paused'}
              className={`hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono border ${
                memoryEnabled
                  ? 'bg-emerald-500/10 border-emerald-400/25 text-emerald-300'
                  : 'bg-amber-500/10 border-amber-400/25 text-amber-300'
              }`}
            >
              <Brain className="w-3 h-3" />
              {memoryEnabled ? 'Mem ON' : 'Mem OFF'}
            </span>

            {activeId && messages.length > 0 && (
              <div className="inline-flex items-center rounded-lg bg-white/[0.03] border border-slate-800 overflow-hidden">
                <a
                  href={`/api/chat/conversations/${activeId}/export?format=md`}
                  download
                  className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] text-slate-300 hover:text-white hover:bg-white/[0.06]"
                  title="Export conversation as Markdown"
                >
                  <Download className="w-3 h-3" /> MD
                </a>
                <a
                  href={`/api/chat/conversations/${activeId}/export?format=json`}
                  download
                  className="px-2 py-1.5 text-[11px] text-slate-400 hover:text-white hover:bg-white/[0.06] border-l border-slate-800"
                  title="Export conversation as JSON"
                >
                  JSON
                </a>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowVoiceHistory((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                showVoiceHistory
                  ? 'bg-emerald-500/18 border-emerald-400/35 text-emerald-200'
                  : 'bg-white/[0.03] border-slate-800 text-slate-400 hover:text-white'
              }`}
              title="Voice interaction history"
            >
              <History className="w-3.5 h-3.5" />
            </button>

            {voice.ttsSupported && (
              <button
                type="button"
                onClick={() => voice.setAutoSpeak(!voice.autoSpeak)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                  voice.autoSpeak
                    ? 'bg-sky-500/18 border-sky-400/35 text-sky-200'
                    : 'bg-white/[0.03] border-slate-800 text-slate-400 hover:text-white'
                }`}
                title="Automatically read RamVerse AI responses aloud"
              >
                {voice.autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>
        </div>

        {/* AI Mode Selector Strip */}
        <div className="px-3 sm:px-4 py-2 border-b border-slate-800/60 bg-[#050b16]/35 flex items-center gap-1.5 overflow-x-auto">
          {AI_MODES.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border whitespace-nowrap transition-colors shrink-0 ${
                  active
                    ? m.badgeClass
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                }`}
                title={m.tagline}
              >
                <Icon className="w-3 h-3" />
                {m.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Voice Interaction History Drawer */}
        <AnimatePresence>
          {showVoiceHistory && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="border-b border-slate-800 bg-[#060d1c]/95 overflow-hidden"
            >
              <div className="p-3.5 max-h-48 overflow-y-auto">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-300">
                    Voice Interaction History ({voiceHistory.length})
                  </span>
                  {voiceHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setVoiceHistory([])}
                      className="text-[11px] text-slate-400 hover:text-rose-300"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {voiceHistory.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No voice commands yet. Tap the microphone button to speak with RamVerse AI.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {voiceHistory.map((item) => (
                      <li
                        key={item.id}
                        className="p-2 rounded-lg bg-[#040914] border border-slate-800/80 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs text-slate-100 truncate">“{item.transcript}”</p>
                          {item.responsePreview && (
                            <p className="text-[11px] text-slate-400 truncate mt-0.5">
                              {item.responsePreview}
                            </p>
                          )}
                          <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                            {formatIstDateTime(item.createdAt)} • {item.mode}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSend(item.transcript, { mode: item.mode })}
                          className="text-[10px] px-2 py-1 rounded bg-white/[0.05] text-sky-300 hover:bg-white/[0.1] shrink-0"
                        >
                          Replay
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
          {loadingMsgs ? (
            <LoadingSpinner label="Retrieving conversation" />
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-6">
              <NovaCore size="md" state={currentOrbState} />
              <h3 className="font-display text-xl font-semibold text-white mt-5">
                RamVerse AI is ready. How can I assist you?
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 max-w-md mt-1.5">
                Active mode: <span className={activeModeMeta.accent}>{activeModeMeta.label}</span> — {activeModeMeta.tagline}.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-6 max-w-xl w-full">
                {activeModeMeta.samplePrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleSend(prompt)}
                    className="text-left px-3.5 py-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-slate-800 hover:border-sky-400/35 text-xs text-slate-300 hover:text-white transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages
              .filter(
                (msg) => !(sending && msg.role === 'assistant' && !msg.content && msg.toolEvents.length === 0)
              )
              .map((msg, idx, arr) => {
                const isStreamingThis =
                  sending && msg.role === 'assistant' && idx === arr.length - 1;
                const isEditingThis = editingMsgId === msg.id;
                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 10, scale: 0.99 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.24, ease: CINEMATIC_EASE }}
                    className={`group flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    {msg.role === 'assistant' && (
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500/20 to-indigo-500/20 border border-sky-400/25 flex items-center justify-center shrink-0 mt-0.5">
                        <Bot className="w-4 h-4 text-sky-300" />
                      </div>
                    )}

                    <div
                      className={`max-w-[86%] sm:max-w-[78%] rounded-2xl px-4 py-3 ${
                        msg.role === 'user'
                          ? 'bg-gradient-to-br from-sky-500/22 via-blue-600/18 to-indigo-600/20 border border-sky-400/25 text-white'
                          : 'bg-[#0a1222]/92 border border-slate-800/85 text-slate-100'
                      }`}
                    >
                      {isEditingThis ? (
                        <div className="space-y-2 min-w-[240px]">
                          <textarea
                            rows={3}
                            value={editMsgDraft}
                            autoFocus
                            onChange={(e) => setEditMsgDraft(e.target.value)}
                            className="w-full rounded-lg bg-[#040914] border border-sky-400/50 px-3 py-2 text-sm text-white focus:outline-none"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingMsgId(null)}
                              className="px-2.5 py-1 rounded-md bg-slate-800 text-xs text-slate-300"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCommitEditMessage(msg)}
                              className="px-3 py-1 rounded-md bg-sky-500 hover:bg-sky-400 text-xs text-slate-950 font-semibold"
                            >
                              Save &amp; Resend
                            </button>
                          </div>
                        </div>
                      ) : msg.role === 'assistant' ? (
                        <MarkdownRenderer content={msg.content} streaming={isStreamingThis} />
                      ) : (
                        <p className="text-[14px] whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                      )}

                      {msg.toolEvents && msg.toolEvents.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-800 flex flex-wrap gap-1.5">
                          {msg.toolEvents.map((ev, evIdx) => (
                            <span
                              key={`${msg.id}-ev-${evIdx}`}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono border ${
                                ev.type === 'confirmation_required'
                                  ? 'bg-amber-500/12 border-amber-400/30 text-amber-200'
                                  : 'bg-emerald-500/12 border-emerald-400/28 text-emerald-200'
                              }`}
                            >
                              {ev.type === 'confirmation_required' ? (
                                <ShieldAlert className="w-3 h-3" />
                              ) : (
                                <Sparkles className="w-3 h-3" />
                              )}
                              {ev.summary}
                            </span>
                          ))}
                        </div>
                      )}

                      {!isEditingThis && (
                        <div className="mt-2.5 flex items-center justify-between gap-4">
                          <span className="text-[10px] font-mono text-slate-500">
                            {formatIstDateTime(msg.created_at)}
                          </span>
                          <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100 transition-opacity">
                            {msg.role === 'user' && !sending && !msg.id.startsWith('temp-') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMsgId(msg.id);
                                  setEditMsgDraft(msg.content);
                                }}
                                className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/[0.08]"
                                title="Edit message and regenerate"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                            {msg.role === 'assistant' && !isStreamingThis && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleCopyMessage(msg)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] text-slate-400 hover:text-white hover:bg-white/[0.06]"
                                  title="Copy response"
                                >
                                  {copiedMsgId === msg.id ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-400" />
                                      <span className="text-emerald-300">Copied</span>
                                    </>
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={sending}
                                  onClick={() => handleRegenerate(msg)}
                                  className="p-1 rounded-md text-slate-400 hover:text-sky-300 hover:bg-white/[0.06]"
                                  title="Regenerate response"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                </button>
                                {voice.ttsSupported && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      voice.isSpeaking
                                        ? voice.stopSpeaking()
                                        : voice.speak(msg.content)
                                    }
                                    className="p-1 rounded-md text-slate-400 hover:text-sky-300 hover:bg-white/[0.06]"
                                    title={voice.isSpeaking ? 'Stop speech' : 'Read aloud'}
                                  >
                                    {voice.isSpeaking ? (
                                      <VolumeX className="w-3.5 h-3.5" />
                                    ) : (
                                      <Volume2 className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {msg.role === 'user' && (
                      <div className="w-8 h-8 rounded-xl bg-indigo-500/18 border border-indigo-400/25 flex items-center justify-center shrink-0 mt-0.5">
                        <User className="w-4 h-4 text-indigo-200" />
                      </div>
                    )}
                  </motion.div>
                );
              })
          )}

          {/* Pending confirmation cards */}
          {openPendingActions.length > 0 && (
            <div className="space-y-3 pt-2">
              {openPendingActions.map((action) => (
                <div
                  key={action.id}
                  className="rounded-2xl bg-amber-950/25 border border-amber-500/40 p-4"
                >
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-mono uppercase tracking-wider text-amber-300">
                        Confirmation Required
                      </p>
                      <p className="text-sm font-medium text-white mt-1">{action.summary}</p>
                      <div className="mt-2 rounded-lg bg-slate-950/70 border border-slate-800 p-2.5 text-xs font-mono text-slate-300 space-y-1">
                        {Object.entries(action.payload).map(([k, v]) => (
                          <div key={k} className="truncate">
                            <span className="text-slate-500">{k}:</span> {String(v)}
                          </div>
                        ))}
                      </div>
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={actionBusyId === action.id}
                          onClick={() => handlePendingDecision(action, 'confirm')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve &amp; Execute
                        </button>
                        <button
                          type="button"
                          disabled={actionBusyId === action.id}
                          onClick={() => handlePendingDecision(action, 'reject')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <AnimatePresence>
            {sending && !messages.some((m) => m.id.startsWith('temp-assistant-') && m.content) && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="flex items-center gap-3"
              >
                <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0">
                  <Loader2 className="w-4 h-4 text-sky-300 animate-spin" />
                </div>
                <div className="px-4 py-2.5 rounded-2xl bg-[#0a1222]/90 border border-slate-800 text-xs font-mono text-sky-200 flex items-center gap-3">
                  <AudioWaveform mode="thinking" active bars={5} />
                  <span>Thinking with Gemini</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div ref={bottomRef} />
        </div>

        {/* Real-time Voice Waveform / Error Bar */}
        <AnimatePresence>
          {(chatError || voice.voiceError || voice.isListening || voice.interimTranscript) && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="px-4 py-2.5 border-t border-slate-800/80 bg-[#050b16]/85 overflow-hidden"
            >
              {voice.isListening && (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <AudioWaveform mode="listening" active bars={16} />
                    <p className="text-xs text-emerald-200 font-mono truncate">
                      {voice.interimTranscript
                        ? `“${voice.interimTranscript}”`
                        : 'Listening to your voice...'}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 shrink-0">
                    LISTENING
                  </span>
                </div>
              )}
              {(chatError || voice.voiceError) && (
                <div className="flex items-center justify-between gap-2 text-xs text-rose-300 mt-1 first:mt-0">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {chatError || voice.voiceError}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setChatError(null);
                      voice.clearVoiceError();
                    }}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="relative p-3 sm:p-4 border-t border-slate-800/80 bg-[#050b16]/70"
        >
          {/* Attached PDF chips */}
          {selectedDocIds.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {selectedDocIds.map((docId) => (
                <span
                  key={docId}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-500/15 border border-violet-400/30 text-violet-200 text-xs"
                >
                  <FileText className="w-3 h-3" />
                  <span className="max-w-[160px] truncate">
                    {documents.find((d) => d.id === docId)?.original_name || 'PDF'}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleDocSelection(docId)}
                    className="hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Multi-PDF Attachment Popover */}
          <AnimatePresence>
            {showAttachMenu && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                className="absolute bottom-full left-3 mb-2 w-72 rounded-xl bg-[#091224] border border-slate-700/90 shadow-2xl p-2.5 z-30"
              >
                <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-800">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-sky-300">
                    Attach PDFs ({selectedDocIds.length}/4)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAttachMenu(false)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {documents.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 px-1">
                    No PDFs uploaded yet. Upload files in Documents to attach them here.
                  </p>
                ) : (
                  <ul className="max-h-48 overflow-y-auto pt-1.5 space-y-1">
                    {documents.map((doc) => {
                      const checked = selectedDocIds.includes(doc.id);
                      return (
                        <li key={doc.id}>
                          <button
                            type="button"
                            onClick={() => toggleDocSelection(doc.id)}
                            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-xs transition-colors ${
                              checked
                                ? 'bg-violet-500/18 text-violet-100'
                                : 'text-slate-300 hover:bg-white/[0.05]'
                            }`}
                          >
                            {checked ? (
                              <CheckSquare className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                            ) : (
                              <Square className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            )}
                            <span className="truncate">{doc.original_name}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => setShowAttachMenu((v) => !v)}
              title="Attach PDF documents (up to 4)"
              className={`p-3 rounded-xl border transition-colors shrink-0 ${
                selectedDocIds.length > 0 || showAttachMenu
                  ? 'bg-violet-500/20 border-violet-400/45 text-violet-200'
                  : 'bg-[#0a1222] border-slate-800 hover:border-sky-400/40 text-slate-300 hover:text-white'
              }`}
            >
              <Paperclip className="w-5 h-5" />
            </button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.94 }}
              onClick={handleVoiceToggle}
              disabled={!voice.sttSupported || sending}
              title={
                voice.sttSupported
                  ? voice.isListening
                    ? 'Stop listening'
                    : 'Voice command'
                  : 'Voice input unsupported in this browser'
              }
              className={`p-3 rounded-xl border transition-all shrink-0 disabled:opacity-40 ${
                voice.isListening
                  ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200 shadow-[0_0_22px_-4px_rgba(16,185,129,0.6)]'
                  : 'bg-[#0a1222] border-slate-800 hover:border-sky-400/45 text-slate-300 hover:text-sky-200'
              }`}
            >
              {voice.isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </motion.button>

            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              rows={1}
              placeholder={`Message RamVerse AI (${activeModeMeta.shortLabel})...`}
              className="flex-1 resize-none max-h-36 rounded-xl bg-[#0a1222]/90 border border-slate-800 focus:border-sky-400/60 focus:outline-none px-4 py-3 text-sm text-white placeholder:text-slate-500 transition-colors"
            />

            {sending ? (
              <motion.button
                type="button"
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => streamAbortRef.current?.abort()}
                className="p-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/45 text-rose-200 font-semibold transition-all shrink-0"
                aria-label="Stop response"
                title="Stop generating"
              >
                <Square className="w-5 h-5 fill-current" />
              </motion.button>
            ) : (
              <motion.button
                type="submit"
                whileHover={input.trim() ? { scale: 1.04 } : undefined}
                whileTap={input.trim() ? { scale: 0.94 } : undefined}
                disabled={!input.trim()}
                className="p-3 rounded-xl bg-gradient-to-br from-sky-400 via-cyan-400 to-indigo-500 hover:from-sky-300 hover:to-indigo-400 text-slate-950 font-semibold shadow-[0_6px_22px_-6px_rgba(56,189,248,0.55)] disabled:opacity-35 disabled:cursor-not-allowed transition-all shrink-0"
                aria-label="Send message"
              >
                <Send className="w-5 h-5" />
              </motion.button>
            )}
          </div>
        </form>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Conversation"
        description={`Permanently delete "${deleteTarget?.title || ''}" and all of its messages? This cannot be undone.`}
        confirmLabel="Delete Conversation"
        onConfirm={handleDeleteConversation}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
