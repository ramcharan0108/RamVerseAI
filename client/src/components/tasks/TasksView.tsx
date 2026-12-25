import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, CheckSquare, Circle, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api } from '../../lib/api';
import { getTodayIstKey } from '../../lib/time';
import type { TaskItem, TaskPriority, TaskStatus } from '../../types';
import { ConfirmModal } from '../ui/ConfirmModal';
import { EmptyState } from '../ui/EmptyState';
import { GlassCard } from '../ui/GlassCard';
import { LoadingSpinner } from '../ui/LoadingSpinner';

interface TasksViewProps {
  onDataMutated: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function TasksView({ onDataMutated, onToast }: TasksViewProps) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'completed'>('active');
  const [filterPriority, setFilterPriority] = useState<'all' | TaskPriority>('all');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editing, setEditing] = useState<TaskItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskItem | null>(null);

  const loadTasks = useCallback(async () => {
    try {
      const { tasks: list } = await api.listTasks({ status: filterStatus, priority: filterPriority });
      setTasks(list);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load tasks.');
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterPriority, onToast]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await api.createTask({
        title: title.trim(),
        description: description.trim(),
        priority,
        due_date: dueDate || null,
      });
      setTitle('');
      setDescription('');
      setPriority('medium');
      setDueDate('');
      onDataMutated();
      onToast('success', 'Task created.');
      loadTasks();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to create task.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleComplete = async (task: TaskItem) => {
    const nextStatus: TaskStatus = task.status === 'completed' ? 'pending' : 'completed';
    try {
      await api.updateTask(task.id, { status: nextStatus });
      onDataMutated();
      loadTasks();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update task.');
    }
  };

  const handleSaveEdit = async () => {
    if (!editing || !editing.title.trim()) return;
    try {
      await api.updateTask(editing.id, {
        title: editing.title.trim(),
        description: editing.description,
        priority: editing.priority,
        status: editing.status,
        due_date: editing.due_date || null,
      });
      setEditing(null);
      onDataMutated();
      onToast('success', 'Task updated.');
      loadTasks();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteTask(deleteTarget.id);
      setDeleteTarget(null);
      onDataMutated();
      onToast('success', 'Task deleted.');
      loadTasks();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const todayKey = getTodayIstKey();

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Create Task Card */}
      <GlassCard>
        <h3 className="font-display text-base font-semibold text-white mb-4 flex items-center gap-2">
          <Plus className="w-4 h-4 text-cyan-400" />
          New Task
        </h3>
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What needs to get done?"
              required
              className="md:col-span-2 rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3 py-2.5 text-sm text-slate-200"
            >
              <option value="low">Low priority</option>
              <option value="medium">Medium priority</option>
              <option value="high">High priority</option>
            </select>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3 py-2.5 text-sm text-slate-200"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional notes or details..."
              className="flex-1 rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3.5 py-2 text-sm text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={submitting || !title.trim()}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-semibold text-sm shadow-glow-cyan disabled:opacity-40"
            >
              {submitting ? 'Adding...' : 'Add Task'}
            </button>
          </div>
        </form>
      </GlassCard>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-900/80 border border-slate-800">
          {(['active', 'completed', 'all'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilterStatus(status)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                filterStatus === status
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {status === 'active' ? 'Pending' : status}
            </button>
          ))}
        </div>

        <select
          value={filterPriority}
          onChange={(e) => setFilterPriority(e.target.value as 'all' | TaskPriority)}
          className="rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-200 px-3 py-2 focus:border-cyan-400 focus:outline-none"
        >
          <option value="all">All priorities</option>
          <option value="high">High priority</option>
          <option value="medium">Medium priority</option>
          <option value="low">Low priority</option>
        </select>
      </div>

      {/* Task List */}
      <GlassCard>
        {loading ? (
          <LoadingSpinner label="Loading tasks" />
        ) : tasks.length === 0 ? (
          <EmptyState
            icon={CheckSquare}
            title="No matching tasks"
            description="Add a new task above, or ask RamVerse AI in AI Chat to create tasks for you."
          />
        ) : (
          <ul className="space-y-3">
            {tasks.map((task) => {
              const isOverdue = task.status !== 'completed' && task.due_date && task.due_date < todayKey;
              return (
                <motion.li
                  key={task.id}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className="p-3.5 rounded-xl bg-[#070e1c]/80 border border-slate-800/80 hover:border-sky-400/28 transition-colors"
                >
                  {editing?.id === task.id ? (
                    <div className="space-y-3">
                      <input
                        type="text"
                        value={editing.title}
                        onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                        className="w-full rounded-lg bg-slate-900 border border-cyan-500/40 px-3 py-2 text-sm text-white focus:outline-none"
                      />
                      <input
                        type="text"
                        value={editing.description}
                        onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                        placeholder="Notes"
                        className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-slate-200 focus:outline-none"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={editing.priority}
                          onChange={(e) => setEditing({ ...editing, priority: e.target.value as TaskPriority })}
                          className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
                        >
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                        </select>
                        <input
                          type="date"
                          value={editing.due_date || ''}
                          onChange={(e) => setEditing({ ...editing, due_date: e.target.value || null })}
                          className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
                        />
                        <div className="ml-auto flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditing(null)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs"
                          >
                            <X className="w-3.5 h-3.5" /> Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveEdit}
                            className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => handleToggleComplete(task)}
                        className="mt-0.5 shrink-0 text-slate-400 hover:text-emerald-400 transition-colors"
                        aria-label="Toggle task complete"
                      >
                        {task.status === 'completed' ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                        ) : (
                          <Circle className="w-5 h-5" />
                        )}
                      </button>
                      <div className="flex-1 min-w-0">
                        <p
                          className={`text-sm font-medium ${
                            task.status === 'completed' ? 'line-through text-slate-500' : 'text-slate-100'
                          }`}
                        >
                          {task.title}
                        </p>
                        {task.description && (
                          <p className="text-xs text-slate-400 mt-0.5">{task.description}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 mt-2">
                          <span
                            className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                              task.priority === 'high'
                                ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                                : task.priority === 'medium'
                                  ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                  : 'bg-slate-800 border-slate-700 text-slate-300'
                            }`}
                          >
                            {task.priority}
                          </span>
                          {task.due_date && (
                            <span
                              className={`text-[11px] font-mono ${
                                isOverdue ? 'text-rose-400' : 'text-slate-400'
                              }`}
                            >
                              {isOverdue ? 'Overdue • ' : 'Due '}
                              {task.due_date}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditing(task)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-800"
                          aria-label="Edit task"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(task)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                          aria-label="Delete task"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </motion.li>
              );
            })}
          </ul>
        )}
      </GlassCard>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Task"
        description={`Delete "${deleteTarget?.title || ''}"? This cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
