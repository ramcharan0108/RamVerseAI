import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'info';
  requireText?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  requireText,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (open) setTyped('');
  }, [open]);

  const canConfirm = !requireText || typed.trim() === requireText;

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm"
            onClick={loading ? undefined : onCancel}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            className="relative w-full max-w-md nova-glass rounded-2xl p-6 border border-cyan-500/25 shadow-2xl"
          >
            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-100 transition-colors"
              aria-label="Close confirmation dialog"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-start gap-3.5">
              <div
                className={`p-2.5 rounded-xl border ${
                  variant === 'danger'
                    ? 'bg-rose-500/15 border-rose-500/35 text-rose-400'
                    : variant === 'warning'
                      ? 'bg-amber-500/15 border-amber-500/35 text-amber-400'
                      : 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300'
                }`}
              >
                {variant === 'danger' ? (
                  <ShieldAlert className="w-5 h-5" />
                ) : (
                  <AlertTriangle className="w-5 h-5" />
                )}
              </div>
              <div className="flex-1">
                <h3 className="font-display text-lg font-semibold text-white">{title}</h3>
                <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">{description}</p>

                {requireText && (
                  <div className="mt-4">
                    <label className="block text-xs text-slate-400 mb-1.5">
                      Type <span className="font-mono text-rose-300">{requireText}</span> to confirm:
                    </label>
                    <input
                      type="text"
                      value={typed}
                      onChange={(e) => setTyped(e.target.value)}
                      placeholder={requireText}
                      autoFocus
                      className="w-full rounded-xl bg-slate-950/80 border border-slate-700 focus:border-rose-400 focus:outline-none px-3 py-2 text-sm text-white font-mono"
                    />
                  </div>
                )}

                <div className="mt-6 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={onCancel}
                    disabled={loading}
                    className="px-4 py-2 rounded-xl text-sm font-medium text-slate-300 hover:text-white bg-slate-800/70 hover:bg-slate-800 border border-slate-700/80 transition-colors"
                  >
                    {cancelLabel}
                  </button>
                  <button
                    type="button"
                    onClick={onConfirm}
                    disabled={!canConfirm || loading}
                    className={`px-4 py-2 rounded-xl text-sm font-medium text-white transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                      variant === 'danger'
                        ? 'bg-rose-600 hover:bg-rose-500 shadow-[0_0_20px_-6px_rgba(244,63,94,0.65)]'
                        : variant === 'warning'
                          ? 'bg-amber-600 hover:bg-amber-500'
                          : 'bg-cyan-600 hover:bg-cyan-500 shadow-glow-cyan'
                    }`}
                  >
                    {loading ? 'Processing...' : confirmLabel}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
