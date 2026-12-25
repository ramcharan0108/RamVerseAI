import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Brain, Pencil, Plus, Search, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react';
import { api } from '../../lib/api';
import { formatIstDateTime } from '../../lib/time';
import type { MemoryCategory, MemoryItem } from '../../types';
import { ConfirmModal } from '../ui/ConfirmModal';
import { EmptyState } from '../ui/EmptyState';
import { GlassCard } from '../ui/GlassCard';
import { LoadingSpinner } from '../ui/LoadingSpinner';

interface MemoriesViewProps {
  onDataMutated: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const CATEGORIES: MemoryCategory[] = ['preference', 'personal', 'work', 'goal', 'fact', 'other'];

export function MemoriesView({ onDataMutated, onToast }: MemoriesViewProps) {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [memoryEnabled, setMemoryEnabled] = useState<boolean>(true);
  const [togglingMemory, setTogglingMemory] = useState(false);

  const [newCategory, setNewCategory] = useState<MemoryCategory>('preference');
  const [newContent, setNewContent] = useState('');
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState<MemoryItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MemoryItem | null>(null);

  const loadMemories = useCallback(async () => {
    try {
      const { memories: list, memoryEnabled: enabled } = await api.listMemories({
        category: categoryFilter,
        q: search.trim(),
      });
      setMemories(list);
      setMemoryEnabled(enabled);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load memories.');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, search, onToast]);

  const handleToggleMemory = async () => {
    setTogglingMemory(true);
    try {
      const next = !memoryEnabled;
      const res = await api.setMemorySettings(next);
      setMemoryEnabled(res.enabled);
      onToast(
        'info',
        res.enabled
          ? 'Personal memory enabled. RamVerse AI will use saved memories.'
          : 'Personal memory paused. RamVerse AI will not read or save memories.'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update memory setting.');
    } finally {
      setTogglingMemory(false);
    }
  };

  useEffect(() => {
    const id = setTimeout(loadMemories, 150);
    return () => clearTimeout(id);
  }, [loadMemories]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    setSaving(true);
    try {
      await api.createMemory({ category: newCategory, content: newContent.trim() });
      setNewContent('');
      onDataMutated();
      onToast('success', 'Memory saved. RamVerse AI will use this in future chats.');
      loadMemories();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not save memory.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editing || !editing.content.trim()) return;
    try {
      await api.updateMemory(editing.id, {
        category: editing.category,
        content: editing.content.trim(),
      });
      setEditing(null);
      onToast('success', 'Memory updated.');
      loadMemories();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteMemory(deleteTarget.id);
      setDeleteTarget(null);
      onDataMutated();
      onToast('success', 'Memory forgotten.');
      loadMemories();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Memory Consent & On/Off Control */}
      <GlassCard className={memoryEnabled ? 'border-emerald-400/25' : 'border-amber-400/30 bg-amber-950/10'}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`p-2.5 rounded-xl border shrink-0 ${
                memoryEnabled
                  ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-300'
                  : 'bg-amber-500/12 border-amber-400/30 text-amber-300'
              }`}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-sm sm:text-base font-semibold text-white">
                Personal Memory: {memoryEnabled ? 'Active' : 'Paused'}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed max-w-xl">
                {memoryEnabled
                  ? 'RamVerse AI remembers preferences you explicitly ask to save. Sensitive items like passwords, API keys, or card numbers are never stored.'
                  : 'Paused — saved memories are hidden from Gemini context and new memory requests are blocked until you turn it back on.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={togglingMemory}
            onClick={handleToggleMemory}
            role="switch"
            aria-checked={memoryEnabled}
            className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-colors disabled:opacity-50 w-12 ${
              memoryEnabled
                ? 'bg-emerald-500/30 border-emerald-400/50'
                : 'bg-slate-800 border-slate-600'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                memoryEnabled
                  ? 'translate-x-5 bg-emerald-300 shadow-[0_0_10px_#34d399]'
                  : 'translate-x-0.5 bg-slate-400'
              }`}
            />
          </button>
        </div>
      </GlassCard>

      <GlassCard>
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-emerald-400" />
              Add Personal Memory
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Stored locally in SQLite and injected into Gemini context so RamVerse AI remembers your preferences.
            </p>
          </div>
        </div>
        <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-3">
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
            className="rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3 py-2.5 text-sm text-slate-200 capitalize"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="e.g., I prefer concise TypeScript examples with strict types"
            required
            className="flex-1 rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={saving || !newContent.trim()}
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm disabled:opacity-40"
          >
            {saving ? 'Saving...' : 'Remember'}
          </button>
        </form>
      </GlassCard>

      {/* Search & filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved memories..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900/80 border border-slate-800 focus:border-cyan-400 focus:outline-none text-sm text-white placeholder:text-slate-500"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-xl bg-slate-900/80 border border-slate-800 px-3 py-2 text-sm text-slate-200 capitalize"
        >
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Memories grid */}
      <GlassCard>
        {loading ? (
          <LoadingSpinner label="Searching memory bank" />
        ) : memories.length === 0 ? (
          <EmptyState
            icon={Brain}
            title="No memories saved yet"
            description='Add preferences above or say "Remember that..." inside AI Chat.'
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {memories.map((mem) => (
              <motion.div
                key={mem.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.22 }}
                className="p-4 rounded-xl bg-[#070e1c]/80 border border-slate-800/80 hover:border-emerald-400/28 transition-colors flex flex-col justify-between gap-3"
              >
                {editing?.id === mem.id ? (
                  <div className="space-y-2.5">
                    <select
                      value={editing.category}
                      onChange={(e) => setEditing({ ...editing, category: e.target.value as MemoryCategory })}
                      className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1 text-xs text-slate-200 capitalize"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <textarea
                      value={editing.content}
                      onChange={(e) => setEditing({ ...editing, content: e.target.value })}
                      rows={3}
                      className="w-full rounded-lg bg-slate-900 border border-cyan-500/40 px-3 py-2 text-sm text-white focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditing(null)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 text-xs text-slate-300"
                      >
                        <X className="w-3 h-3" /> Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveEdit}
                        className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs text-white font-medium"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                          {mem.source === 'assistant' && <Sparkles className="w-2.5 h-2.5" />}
                          {mem.category}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditing(mem)}
                            className="p-1 text-slate-400 hover:text-cyan-300"
                            aria-label="Edit memory"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(mem)}
                            className="p-1 text-slate-400 hover:text-rose-400"
                            aria-label="Delete memory"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-sm text-slate-100 leading-relaxed">{mem.content}</p>
                    </div>
                    <p className="text-[10px] font-mono text-slate-500">
                      Updated {formatIstDateTime(mem.updated_at)}
                    </p>
                  </>
                )}
              </motion.div>
            ))}
          </div>
        )}
      </GlassCard>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Forget Memory"
        description={`Delete this memory: "${deleteTarget?.content || ''}"?`}
        confirmLabel="Forget"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
