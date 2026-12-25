import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Bell, BellRing, Check, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import {
  formatIstDateTime,
  formatRelativeTime,
  isoToIstLocalInput,
  istLocalInputToIso,
} from '../../lib/time';
import type { ReminderItem } from '../../types';
import { ConfirmModal } from '../ui/ConfirmModal';
import { EmptyState } from '../ui/EmptyState';
import { GlassCard } from '../ui/GlassCard';
import { LoadingSpinner } from '../ui/LoadingSpinner';

interface RemindersViewProps {
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestNotifications: () => void;
  onDataMutated: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function RemindersView({
  notificationPermission,
  onRequestNotifications,
  onDataMutated,
  onToast,
}: RemindersViewProps) {
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dateTimeLocal, setDateTimeLocal] = useState(() => isoToIstLocalInput());
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ReminderItem | null>(null);

  const loadReminders = useCallback(async () => {
    try {
      const { reminders: list } = await api.listReminders();
      setReminders(list);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load reminders.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadReminders();
  }, [loadReminders]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dateTimeLocal) return;
    setSubmitting(true);
    try {
      const remindAtIso = istLocalInputToIso(dateTimeLocal);
      await api.createReminder({
        title: title.trim(),
        notes: notes.trim(),
        remind_at: remindAtIso,
        timezone: 'Asia/Kolkata',
      });
      setTitle('');
      setNotes('');
      setDateTimeLocal(isoToIstLocalInput());
      onDataMutated();
      onToast('success', 'Reminder scheduled in Asia/Kolkata timezone.');
      loadReminders();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to schedule reminder.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkDone = async (id: string) => {
    try {
      await api.updateReminder(id, { status: 'completed' });
      onDataMutated();
      loadReminders();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update reminder.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteReminder(deleteTarget.id);
      setDeleteTarget(null);
      onDataMutated();
      onToast('success', 'Reminder deleted.');
      loadReminders();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Browser notification status */}
      <GlassCard className={notificationPermission === 'granted' ? 'border-emerald-500/25' : 'border-indigo-500/35'}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <BellRing
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                notificationPermission === 'granted' ? 'text-emerald-400' : 'text-indigo-300'
              }`}
            />
            <div>
              <h3 className="text-sm font-semibold text-white">
                {notificationPermission === 'granted'
                  ? 'Browser notifications enabled (Asia/Kolkata)'
                  : notificationPermission === 'denied'
                    ? 'Browser notifications blocked'
                    : notificationPermission === 'unsupported'
                      ? 'Browser notifications unavailable'
                      : 'Enable browser notifications'}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                All reminder times are interpreted and displayed in Indian Standard Time (IST, UTC+05:30).
              </p>
            </div>
          </div>
          {notificationPermission === 'default' && (
            <button
              type="button"
              onClick={onRequestNotifications}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium shrink-0"
            >
              Allow Notifications
            </button>
          )}
        </div>
      </GlassCard>

      {/* Create reminder form */}
      <GlassCard>
        <h3 className="font-display text-base font-semibold text-white mb-4 flex items-center gap-2">
          <Plus className="w-4 h-4 text-cyan-400" />
          Schedule Reminder (IST)
        </h3>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Remind me to..."
              required
              className="md:col-span-2 rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
            />
            <input
              type="datetime-local"
              value={dateTimeLocal}
              onChange={(e) => setDateTimeLocal(e.target.value)}
              required
              className="rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3 py-2.5 text-sm text-slate-200 font-mono"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes..."
              className="flex-1 rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3.5 py-2 text-sm text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={submitting || !title.trim()}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 hover:from-indigo-400 hover:to-cyan-400 text-slate-950 font-semibold text-sm disabled:opacity-40"
            >
              {submitting ? 'Scheduling...' : 'Set Reminder'}
            </button>
          </div>
        </form>
      </GlassCard>

      {/* Reminders list */}
      <GlassCard>
        {loading ? (
          <LoadingSpinner label="Loading reminders" />
        ) : reminders.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="No reminders scheduled"
            description="Set a reminder with date & time in IST, or tell RamVerse AI in chat to remind you."
          />
        ) : (
          <ul className="space-y-3">
            {reminders.map((rem) => (
              <motion.li
                key={rem.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="p-3.5 rounded-xl bg-[#070e1c]/80 border border-slate-800/80 hover:border-sky-400/25 flex items-start justify-between gap-3 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p
                      className={`text-sm font-medium ${
                        rem.status === 'completed' ? 'line-through text-slate-500' : 'text-slate-100'
                      }`}
                    >
                      {rem.title}
                    </p>
                    <span
                      className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                        rem.status === 'scheduled'
                          ? 'bg-indigo-500/15 border-indigo-500/35 text-indigo-300'
                          : rem.status === 'notified'
                            ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                            : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                      }`}
                    >
                      {rem.status}
                    </span>
                  </div>
                  {rem.notes && <p className="text-xs text-slate-400 mt-1">{rem.notes}</p>}
                  <p className="text-xs font-mono text-cyan-300/90 mt-1.5">
                    {formatIstDateTime(rem.remind_at)} IST{' '}
                    <span className="text-slate-500">({formatRelativeTime(rem.remind_at)})</span>
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {rem.status !== 'completed' && (
                    <button
                      type="button"
                      onClick={() => handleMarkDone(rem.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-slate-800"
                      title="Mark completed"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(rem)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                    title="Delete reminder"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </motion.li>
            ))}
          </ul>
        )}
      </GlassCard>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Reminder"
        description={`Remove reminder "${deleteTarget?.title || ''}"?`}
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
