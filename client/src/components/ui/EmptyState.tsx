import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { CINEMATIC_EASE } from '../../lib/motion';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: CINEMATIC_EASE }}
      className="flex flex-col items-center justify-center text-center py-12 px-4"
    >
      <motion.div
        animate={{ y: [-2, 2, -2] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
        className="w-12 h-12 rounded-2xl bg-sky-500/[0.08] border border-sky-400/20 flex items-center justify-center mb-3.5 shadow-[0_0_24px_-8px_rgba(56,189,248,0.3)]"
      >
        <Icon className="w-5 h-5 text-sky-300/90" />
      </motion.div>
      <h4 className="font-display text-sm sm:text-base font-medium text-slate-100">{title}</h4>
      <p className="mt-1 text-xs sm:text-sm text-slate-400 max-w-sm leading-relaxed">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </motion.div>
  );
}
