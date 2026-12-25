import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Brain,
  CheckCircle2,
  CheckSquare,
  Circle,
  Clock,
  FileText,
  MessageSquare,
  Mic,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useClock } from '../../hooks/useClock';
import { AI_MODES, getAiModeMeta } from '../../lib/aiModes';
import { api } from '../../lib/api';
import { formatIstDateTime, formatRelativeTime } from '../../lib/time';
import type { AiMode, DashboardData, NavTab, NovaOrbState } from '../../types';
import { AnimatedCounter } from '../ui/AnimatedCounter';
import { GlassCard } from '../ui/GlassCard';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { NovaCore } from '../ui/NovaCore';

interface DashboardViewProps {
  userName: string;
  onNavigate: (tab: NavTab, conversationId?: string) => void;
  onStartChatWithPrompt: (prompt: string, mode: AiMode) => void;
  onQuickVoiceChat: () => void;
  orbState: NovaOrbState;
  refreshSignal: number;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function DashboardView({
  userName,
  onNavigate,
  onStartChatWithPrompt,
  onQuickVoiceChat,
  orbState,
  refreshSignal,
  onToast,
}: DashboardViewProps) {
  const { timeLabel, dateLabel } = useClock();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quickPrompt, setQuickPrompt] = useState('');
  const [selectedMode, setSelectedMode] = useState<AiMode>('general');

  const load = async () => {
    try {
      setError(null);
      const res = await api.dashboard();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshSignal]);

  const handleToggleTask = async (taskId: string) => {
    try {
      await api.updateTask(taskId, { status: 'completed' });
      onToast('success', 'Task marked completed.');
      load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update task.');
    }
  };

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickPrompt.trim();
    if (!trimmed) return;
    setQuickPrompt('');
    onStartChatWithPrompt(trimmed, selectedMode);
  };

  if (loading) {
    return <LoadingSpinner label="Initializing RamVerse AI" />;
  }

  if (error || !data) {
    return (
      <GlassCard className="max-w-xl mx-auto mt-8 border-rose-500/30">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-display text-white font-semibold">Backend Connection Unavailable</h3>
            <p className="text-sm text-slate-300 mt-1">{error}</p>
            <button
              type="button"
              onClick={load}
              className="mt-4 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium"
            >
              Retry Connection
            </button>
          </div>
        </div>
      </GlassCard>
    );
  }

  const activeModeMeta = getAiModeMeta(selectedMode);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-6">
      {/* Hero Banner with Conversational Composer & NovaCore */}
      <GlassCard className="nova-glow-border p-6 sm:p-8 relative overflow-hidden">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-sky-500/10 blur-3xl pointer-events-none" />
        <div className="absolute -left-20 -bottom-20 w-64 h-64 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />

        <div className="relative flex flex-col lg:flex-row items-center justify-between gap-8">
          <div className="flex-1 w-full text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-500/[0.08] border border-sky-400/22 text-sky-200 text-[11px] font-mono tracking-[0.12em] uppercase mb-3">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8] animate-pulse" />
              <Sparkles className="w-3 h-3 text-sky-300" />
              RamVerse AI
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight nova-shimmer-text">
              {data.greeting}, {userName.split(' ')[0]}.
            </h1>
            <p className="mt-1.5 text-sm sm:text-base text-slate-300 font-medium">
              Your Intelligence. Your Creativity. Your World.
            </p>

            {/* Large Conversational Input Composer */}
            <form
              onSubmit={handleHeroSubmit}
              className="mt-5 rounded-2xl bg-[#050b16]/85 border border-slate-700/75 focus-within:border-sky-400/60 focus-within:shadow-[0_0_28px_-8px_rgba(56,189,248,0.35)] transition-all p-2.5 text-left"
            >
              <div className="flex items-end gap-2">
                <textarea
                  value={quickPrompt}
                  onChange={(e) => setQuickPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (quickPrompt.trim()) {
                        const p = quickPrompt.trim();
                        setQuickPrompt('');
                        onStartChatWithPrompt(p, selectedMode);
                      }
                    }
                  }}
                  rows={2}
                  placeholder={`Ask RamVerse AI (${activeModeMeta.label})...`}
                  className="flex-1 resize-none bg-transparent px-2.5 py-1.5 text-sm text-white placeholder:text-slate-500 focus:outline-none"
                />
                <div className="flex items-center gap-1.5 pb-0.5 pr-0.5">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    onClick={onQuickVoiceChat}
                    title="Voice command"
                    className="p-2.5 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-400/28 text-emerald-200 transition-colors"
                  >
                    <Mic className="w-4 h-4" />
                  </motion.button>
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.94 }}
                    disabled={!quickPrompt.trim()}
                    aria-label="Start conversation"
                    className="p-2.5 rounded-xl bg-gradient-to-br from-sky-400 via-cyan-400 to-indigo-400 text-slate-950 shadow-[0_6px_20px_-6px_rgba(56,189,248,0.5)] disabled:opacity-35 transition-all"
                  >
                    <Send className="w-4 h-4" />
                  </motion.button>
                </div>
              </div>

              {/* Mode Selector Pills */}
              <div className="mt-2 pt-2 border-t border-slate-800/75 flex flex-wrap items-center gap-1.5 px-1">
                {AI_MODES.map((m) => {
                  const Icon = m.icon;
                  const active = selectedMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMode(m.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                        active
                          ? m.badgeClass
                          : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      {m.shortLabel}
                    </button>
                  );
                })}
              </div>
            </form>

            {/* Suggested Prompts for active mode */}
            <div className="mt-3 flex flex-wrap items-center justify-center lg:justify-start gap-2">
              {activeModeMeta.samplePrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onStartChatWithPrompt(prompt, selectedMode)}
                  className="text-[11px] px-3 py-1.5 rounded-full bg-white/[0.03] hover:bg-white/[0.08] border border-slate-800 hover:border-sky-400/35 text-slate-300 hover:text-white transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          {/* Right side: Animated AI Core + Live IST Clock */}
          <div className="shrink-0 flex flex-col items-center gap-4">
            <NovaCore
              size="lg"
              state={data.systemStatus.geminiConfigured ? orbState : 'error'}
              onClick={onQuickVoiceChat}
              label={
                !data.systemStatus.geminiConfigured
                  ? 'API KEY REQUIRED'
                  : orbState === 'idle'
                    ? 'TAP TO SPEAK'
                    : undefined
              }
            />
            <div className="px-3.5 py-2 rounded-xl bg-[#050b16]/75 border border-slate-800/80 text-center">
              <div className="flex items-center justify-center gap-1.5 font-mono text-sm font-medium text-sky-200 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-sky-400" />
                {timeLabel}
              </div>
              <p className="text-[10px] text-slate-400 font-mono mt-0.5">{dateLabel}</p>
            </div>
          </div>
        </div>
      </GlassCard>

      {/* Missing API Key Banner */}
      {!data.systemStatus.geminiConfigured && (
        <GlassCard className="border-amber-500/35 bg-amber-950/15">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-sm font-semibold text-amber-200">
                  Gemini API key not configured yet
                </h3>
                <p className="text-xs text-amber-100/80 mt-0.5 leading-relaxed">
                  RamVerse AI never uses fake AI responses. Add <code className="font-mono text-amber-300">GEMINI_API_KEY</code>{' '}
                  to your backend environment variables to activate live AI chat and PDF Q&amp;A.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="shrink-0 px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-medium"
            >
              View Setup Status
            </button>
          </div>
        </GlassCard>
      )}

      {/* Quick Access AI Tools Grid */}
      <div>
        <div className="flex items-center justify-between mb-3 px-0.5">
          <h2 className="font-display text-sm font-semibold text-slate-200 tracking-wide uppercase">
            AI Capabilities
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('documents')}
            className="text-xs text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
          >
            Open Document Intelligence <ArrowRight className="w-3 h-3" />
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {AI_MODES.map((m, idx) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onStartChatWithPrompt('', m.id)}
                className="text-left focus:outline-none"
              >
                <GlassCard hover delay={idx * 0.03} className="h-full p-4 flex flex-col gap-2">
                  <div className="w-8 h-8 rounded-lg bg-white/[0.04] border border-slate-800 flex items-center justify-center">
                    <Icon className={`w-4 h-4 ${m.accent}`} />
                  </div>
                  <p className="text-xs font-semibold text-white">{m.shortLabel}</p>
                  <p className="text-[11px] text-slate-400 leading-snug line-clamp-2">{m.tagline}</p>
                </GlassCard>
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Pending Tasks', value: data.stats.pending_tasks, icon: CheckSquare, color: 'text-sky-300', tab: 'tasks' as NavTab },
          { label: 'Reminders', value: data.stats.scheduled_reminders, icon: Bell, color: 'text-indigo-300', tab: 'reminders' as NavTab },
          { label: 'Saved Memories', value: data.stats.total_memories, icon: Brain, color: 'text-emerald-300', tab: 'memories' as NavTab },
          { label: 'PDF Documents', value: data.stats.total_documents, icon: FileText, color: 'text-violet-300', tab: 'documents' as NavTab },
        ].map((metric, i) => {
          const Icon = metric.icon;
          return (
            <button
              key={metric.label}
              type="button"
              onClick={() => onNavigate(metric.tab)}
              className="text-left focus:outline-none"
            >
              <GlassCard hover delay={i * 0.04} className="h-full">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                    {metric.label}
                  </span>
                  <Icon className={`w-4 h-4 ${metric.color}`} />
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-white tabular-nums">
                  <AnimatedCounter value={metric.value} />
                </p>
              </GlassCard>
            </button>
          );
        })}
      </div>

      {/* Productivity Overview Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <GlassCard delay={0.08}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-sky-400" />
              Today&apos;s Focus
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
            >
              All <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {data.todaysTasks.length === 0 ? (
            <div className="py-8 text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-400/60 mx-auto mb-2" />
              <p className="text-sm text-slate-300">All clear for today.</p>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="mt-2 text-xs text-sky-300 hover:underline"
              >
                + Add a task
              </button>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {data.todaysTasks.map((task) => (
                <li
                  key={task.id}
                  className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#050b16]/60 border border-slate-800/80 hover:border-sky-400/28 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleTask(task.id)}
                    className="mt-0.5 text-slate-400 hover:text-emerald-400 transition-colors"
                    aria-label={`Complete task ${task.title}`}
                  >
                    <Circle className="w-4 h-4" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-100 truncate">{task.title}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span
                        className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded ${
                          task.priority === 'high'
                            ? 'bg-rose-500/15 text-rose-300'
                            : task.priority === 'medium'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-slate-700/50 text-slate-300'
                        }`}
                      >
                        {task.priority}
                      </span>
                      {task.due_date && (
                        <span className="text-[11px] text-slate-500 font-mono">{task.due_date}</span>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>

        <GlassCard delay={0.12}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-indigo-400" />
              Upcoming Reminders
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('reminders')}
              className="text-xs text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
            >
              Manage <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {data.upcomingReminders.length === 0 ? (
            <div className="py-8 text-center">
              <Bell className="w-8 h-8 text-indigo-400/50 mx-auto mb-2" />
              <p className="text-sm text-slate-300">No reminders scheduled.</p>
              <button
                type="button"
                onClick={() => onNavigate('reminders')}
                className="mt-2 text-xs text-sky-300 hover:underline"
              >
                + Schedule reminder
              </button>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {data.upcomingReminders.map((rem) => (
                <li
                  key={rem.id}
                  className="p-2.5 rounded-xl bg-[#050b16]/60 border border-slate-800/80"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm text-slate-100 font-medium truncate">{rem.title}</p>
                    <span className="text-[10px] font-mono text-indigo-300 shrink-0">
                      {formatRelativeTime(rem.remind_at)}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400 mt-1">
                    {formatIstDateTime(rem.remind_at)} IST
                  </p>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>

        <GlassCard delay={0.16}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-emerald-400" />
              Recent Conversations
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="text-xs text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
            >
              Chat <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {data.recentConversations.length === 0 ? (
            <div className="py-8 text-center">
              <MessageSquare className="w-8 h-8 text-sky-400/50 mx-auto mb-2" />
              <p className="text-sm text-slate-300">Start your first dialogue with RamVerse AI.</p>
              <button
                type="button"
                onClick={() => onNavigate('chat')}
                className="mt-2 text-xs text-sky-300 hover:underline"
              >
                Open AI Chat
              </button>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {data.recentConversations.map((convo) => (
                <li key={convo.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate('chat', convo.id)}
                    className="w-full text-left p-2.5 rounded-xl bg-[#050b16]/60 border border-slate-800/80 hover:border-sky-400/35 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm text-slate-100 font-medium truncate">{convo.title}</p>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        {formatRelativeTime(convo.updated_at)}
                      </span>
                    </div>
                    {convo.last_message && (
                      <p className="text-xs text-slate-400 truncate mt-1">{convo.last_message}</p>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
