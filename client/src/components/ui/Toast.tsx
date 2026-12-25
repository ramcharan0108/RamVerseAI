import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { CINEMATIC_EASE } from '../../lib/motion';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            layout
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 24, scale: 0.95 }}
            transition={{ duration: 0.24, ease: CINEMATIC_EASE }}
            className={`pointer-events-auto relative overflow-hidden rounded-xl bg-[#091121]/92 backdrop-blur-xl px-4 py-3 flex items-start gap-2.5 shadow-[0_12px_40px_rgba(0,0,0,0.45)] border ${
              toast.type === 'success'
                ? 'border-emerald-400/30'
                : toast.type === 'error'
                  ? 'border-rose-400/35'
                  : 'border-sky-400/28'
            }`}
          >
            {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />}
            {toast.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />}
            {toast.type === 'info' && <Info className="w-4 h-4 text-sky-400 mt-0.5 shrink-0" />}
            <p className="text-xs sm:text-sm text-slate-100 flex-1 leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="text-slate-400 hover:text-white shrink-0 transition-colors"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>

            {/* Animated auto-dismiss indicator line */}
            <motion.span
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: 4.5, ease: 'linear' }}
              className={`absolute bottom-0 left-0 right-0 h-[2px] origin-left ${
                toast.type === 'success'
                  ? 'bg-emerald-400/60'
                  : toast.type === 'error'
                    ? 'bg-rose-400/60'
                    : 'bg-sky-400/60'
              }`}
            />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
