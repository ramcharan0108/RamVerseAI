import { motion } from 'framer-motion';

export function LoadingSpinner({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12 text-slate-400">
      <div className="relative w-9 h-9">
        <motion.span
          className="absolute inset-0 rounded-full border border-sky-400/20"
          animate={{ scale: [0.9, 1.15, 0.9], opacity: [0.35, 0.7, 0.35] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.span
          className="absolute inset-0 rounded-full border-2 border-transparent border-t-sky-400 border-r-indigo-400/60"
          animate={{ rotate: 360 }}
          transition={{ duration: 0.9, repeat: Infinity, ease: 'linear' }}
        />
      </div>
      <span className="text-[11px] font-mono tracking-[0.18em] uppercase text-slate-400/90">
        {label}
      </span>
    </div>
  );
}
