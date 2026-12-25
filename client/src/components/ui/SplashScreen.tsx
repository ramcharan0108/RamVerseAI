import { motion } from 'framer-motion';
import { CINEMATIC_EASE } from '../../lib/motion';

const SPARKS = [
  { x: '22%', y: '34%', delay: 0, size: 3 },
  { x: '78%', y: '28%', delay: 0.3, size: 2.5 },
  { x: '30%', y: '70%', delay: 0.6, size: 2 },
  { x: '72%', y: '68%', delay: 0.9, size: 3 },
  { x: '50%', y: '18%', delay: 0.2, size: 2 },
  { x: '50%', y: '82%', delay: 0.5, size: 2 },
];

export function SplashScreen() {
  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.02 }}
      transition={{ duration: 0.38, ease: CINEMATIC_EASE }}
      className="fixed inset-0 z-[100] bg-[#020611] flex flex-col items-center justify-center overflow-hidden"
    >
      {/* Subtle controlled ambient radial glow */}
      <div className="absolute w-[520px] h-[520px] rounded-full bg-sky-500/[0.08] blur-[120px] pointer-events-none" />
      <div className="absolute w-[340px] h-[340px] rounded-full bg-indigo-500/[0.07] blur-[100px] translate-x-24 -translate-y-16 pointer-events-none" />

      {/* Minimal glowing ambient particles */}
      {SPARKS.map((p, idx) => (
        <motion.span
          key={idx}
          style={{ left: p.x, top: p.y, width: p.size, height: p.size }}
          className="absolute rounded-full bg-cyan-300/70 shadow-[0_0_10px_rgba(56,189,248,0.8)]"
          animate={{ opacity: [0.15, 0.75, 0.15], y: [-6, 6, -6] }}
          transition={{ duration: 2.8, delay: p.delay, repeat: Infinity, ease: 'easeInOut' }}
        />
      ))}

      {/* Animated Geometric Logo Mark */}
      <div className="relative w-24 h-24 flex items-center justify-center">
        <motion.svg
          viewBox="0 0 100 100"
          className="absolute inset-0 w-full h-full"
          animate={{ rotate: 360 }}
          transition={{ duration: 10, repeat: Infinity, ease: 'linear' }}
        >
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="url(#rvSplashGrad)"
            strokeWidth="1.5"
            strokeDasharray="60 28 16 28"
            strokeLinecap="round"
          />
          <defs>
            <linearGradient id="rvSplashGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.95" />
              <stop offset="55%" stopColor="#818cf8" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.2" />
            </linearGradient>
          </defs>
        </motion.svg>

        <motion.svg
          viewBox="0 0 100 100"
          className="absolute inset-2.5 w-[calc(100%-1.25rem)] h-[calc(100%-1.25rem)]"
          animate={{ rotate: -360 }}
          transition={{ duration: 7, repeat: Infinity, ease: 'linear' }}
        >
          <circle
            cx="50"
            cy="50"
            r="40"
            fill="none"
            stroke="rgba(56,189,248,0.35)"
            strokeWidth="1"
            strokeDasharray="24 18"
          />
        </motion.svg>

        <motion.div
          className="w-10 h-10 rounded-full bg-gradient-to-br from-sky-300 via-cyan-400 to-indigo-500 shadow-[0_0_32px_rgba(56,189,248,0.55)] flex items-center justify-center"
          animate={{ scale: [0.94, 1.06, 0.94] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
        >
          <span className="font-display text-sm font-bold text-slate-950 tracking-tighter">R</span>
        </motion.div>
      </div>

      {/* Brand Wordmark */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.08, ease: CINEMATIC_EASE }}
        className="mt-7 text-center"
      >
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[0.22em] text-white">
          RAMVERSE AI
        </h1>
        <p className="mt-2 text-xs tracking-[0.28em] uppercase text-sky-300/75 font-mono">
          Your Personal Intelligence
        </p>
      </motion.div>

      {/* Smooth loading progress hairline */}
      <div className="mt-8 w-52 h-[2px] rounded-full bg-slate-800/80 overflow-hidden">
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-indigo-400"
          initial={{ x: '-100%' }}
          animate={{ x: '100%' }}
          transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
        />
      </div>
    </motion.div>
  );
}
