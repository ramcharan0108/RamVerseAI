import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { NovaOrbState } from '../../types';

interface NovaCoreProps {
  state?: NovaOrbState;
  size?: 'sm' | 'md' | 'lg';
  onClick?: () => void;
  label?: string;
}

const SIZE_MAP = {
  sm: { outer: 'w-12 h-12', ring1: 'inset-0', ring2: 'inset-1', core: 'w-5 h-5' },
  md: { outer: 'w-32 h-32', ring1: 'inset-0', ring2: 'inset-3', core: 'w-12 h-12' },
  lg: { outer: 'w-48 h-48 sm:w-56 sm:h-56', ring1: 'inset-0', ring2: 'inset-4', core: 'w-20 h-20' },
};

const STATE_PALETTE: Record<
  NovaOrbState,
  {
    glow: string;
    border: string;
    stroke: string;
    orbit: string;
    core: string;
    text: string;
    defaultLabel: string;
  }
> = {
  idle: {
    glow: 'shadow-[0_0_55px_-6px_rgba(34,211,238,0.48)]',
    border: 'border-cyan-400/45',
    stroke: '#22d3ee',
    orbit: 'bg-cyan-300',
    core: 'from-cyan-200 via-sky-500 to-indigo-600',
    text: 'text-cyan-300',
    defaultLabel: 'STANDBY',
  },
  listening: {
    glow: 'shadow-[0_0_80px_-4px_rgba(16,185,129,0.68)]',
    border: 'border-emerald-400/80',
    stroke: '#34d399',
    orbit: 'bg-emerald-300',
    core: 'from-emerald-100 via-emerald-400 to-teal-600',
    text: 'text-emerald-300',
    defaultLabel: 'LISTENING',
  },
  thinking: {
    glow: 'shadow-[0_0_80px_-4px_rgba(139,92,246,0.68)]',
    border: 'border-violet-400/80',
    stroke: '#a78bfa',
    orbit: 'bg-violet-300',
    core: 'from-violet-200 via-indigo-400 to-cyan-500',
    text: 'text-violet-300',
    defaultLabel: 'PROCESSING',
  },
  speaking: {
    glow: 'shadow-[0_0_88px_-4px_rgba(56,189,248,0.82)]',
    border: 'border-sky-300/90',
    stroke: '#7dd3fc',
    orbit: 'bg-sky-200',
    core: 'from-white via-cyan-300 to-blue-600',
    text: 'text-sky-200',
    defaultLabel: 'RESPONDING',
  },
  error: {
    glow: 'shadow-[0_0_60px_-6px_rgba(244,63,94,0.58)]',
    border: 'border-rose-400/75',
    stroke: '#fb7185',
    orbit: 'bg-rose-400',
    core: 'from-rose-200 via-rose-500 to-orange-600',
    text: 'text-rose-300',
    defaultLabel: 'OFFLINE',
  },
};

const TICK_ANGLES = Array.from({ length: 24 }, (_, i) => i * 15);

export function NovaCore({ state = 'idle', size = 'lg', onClick, label }: NovaCoreProps) {
  const [rippleKey, setRippleKey] = useState(0);
  const s = SIZE_MAP[size];
  const palette = STATE_PALETTE[state];
  const speed = state === 'thinking' ? 2.6 : state === 'listening' ? 1.9 : state === 'speaking' ? 1.7 : 1;

  const handlePress = () => {
    if (!onClick) return;
    setRippleKey((k) => k + 1);
    onClick();
  };

  return (
    <div className="flex flex-col items-center gap-3.5 select-none">
      <motion.button
        type="button"
        onClick={handlePress}
        whileHover={onClick ? { scale: 1.06 } : undefined}
        whileTap={onClick ? { scale: 0.94 } : undefined}
        transition={{ type: 'spring', stiffness: 320, damping: 20 }}
        className={`relative ${s.outer} rounded-full flex items-center justify-center focus:outline-none ${
          onClick ? 'cursor-pointer' : 'cursor-default'
        }`}
        aria-label={label || `RamVerse AI status: ${palette.defaultLabel}`}
      >
        {/* Shockwave click ripple */}
        <AnimatePresence>
          {rippleKey > 0 && size !== 'sm' && (
            <motion.span
              key={rippleKey}
              initial={{ scale: 0.65, opacity: 0.75 }}
              animate={{ scale: 1.55, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
              className={`absolute inset-0 rounded-full border-2 ${palette.border} pointer-events-none`}
            />
          )}
        </AnimatePresence>

        {/* Ambient radial energy bloom */}
        <motion.div
          className={`absolute -inset-4 rounded-full blur-2xl bg-gradient-to-tr ${palette.core}`}
          animate={{
            scale: state === 'listening' || state === 'speaking' ? [1, 1.24, 1] : [0.94, 1.08, 0.94],
            opacity: state === 'idle' ? [0.22, 0.38, 0.22] : [0.38, 0.65, 0.38],
          }}
          transition={{ duration: state === 'idle' ? 3.8 : 1.2, repeat: Infinity, ease: 'easeInOut' }}
        />

        {/* SVG Precision Radial Tick Ring (large & medium cores) */}
        {size !== 'sm' && (
          <motion.svg
            viewBox="0 0 200 200"
            className="absolute -inset-2 w-[calc(100%+1rem)] h-[calc(100%+1rem)] pointer-events-none"
            animate={{ rotate: 360 }}
            transition={{ duration: 36 / speed, repeat: Infinity, ease: 'linear' }}
          >
            {TICK_ANGLES.map((angle, idx) => {
              const isMajor = idx % 3 === 0;
              return (
                <line
                  key={angle}
                  x1="100"
                  y1={isMajor ? '4' : '9'}
                  x2="100"
                  y2={isMajor ? '15' : '14'}
                  stroke={palette.stroke}
                  strokeOpacity={isMajor ? 0.65 : 0.28}
                  strokeWidth={isMajor ? 2 : 1.2}
                  strokeLinecap="round"
                  transform={`rotate(${angle} 100 100)`}
                />
              );
            })}
          </motion.svg>
        )}

        {/* Outer dashed telemetry ring */}
        <motion.div
          className={`absolute ${s.ring1} rounded-full border border-dashed ${palette.border}`}
          animate={{ rotate: 360 }}
          transition={{ duration: 20 / speed, repeat: Infinity, ease: 'linear' }}
        />

        {/* Counter-rotating arc reactor ring */}
        <motion.div
          className={`absolute ${s.ring2} rounded-full border-2 border-transparent border-t-cyan-200/90 border-r-indigo-400/70 border-b-cyan-500/20`}
          animate={{ rotate: -360 }}
          transition={{ duration: 11 / speed, repeat: Infinity, ease: 'linear' }}
        />

        {/* Orbiting energy satellite dot */}
        {size !== 'sm' && (
          <motion.div
            className="absolute inset-2 rounded-full pointer-events-none"
            animate={{ rotate: 360 }}
            transition={{ duration: 6.5 / speed, repeat: Infinity, ease: 'linear' }}
          >
            <span
              className={`block w-2 h-2 rounded-full ${palette.orbit} shadow-[0_0_12px_currentColor] mx-auto -mt-1`}
            />
          </motion.div>
        )}

        {/* Secondary inner precision ring */}
        {size !== 'sm' && (
          <motion.div
            className={`absolute ${size === 'lg' ? 'inset-9' : 'inset-6'} rounded-full border border-cyan-300/30 border-l-cyan-200/90 border-b-indigo-400/60`}
            animate={{ rotate: -360 }}
            transition={{ duration: 7.5 / speed, repeat: Infinity, ease: 'linear' }}
          />
        )}

        {/* Pulsing central Arc-Reactor sphere */}
        <motion.div
          className={`relative ${s.core} rounded-full bg-gradient-to-br ${palette.core} ${palette.glow} flex items-center justify-center`}
          animate={{
            scale:
              state === 'speaking'
                ? [1, 1.18, 0.96, 1.14, 1]
                : state === 'listening'
                  ? [1, 1.15, 1]
                  : state === 'thinking'
                    ? [0.92, 1.1, 0.92]
                    : [1, 1.05, 1],
          }}
          transition={{
            duration: state === 'speaking' ? 0.95 : state === 'idle' ? 3 : 1.25,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        >
          <div className="w-[46%] h-[46%] rounded-full bg-white/90 blur-[1px]" />
          <motion.div
            className="absolute inset-0 rounded-full border border-white/40"
            animate={{ opacity: [0.3, 0.85, 0.3] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          />
        </motion.div>
      </motion.button>

      {size !== 'sm' && (
        <div className="flex items-center gap-2">
          {(state === 'listening' || state === 'speaking' || state === 'thinking') && (
            <div className="flex items-center gap-0.5 h-3.5">
              {[0, 1, 2, 3, 4].map((bar) => (
                <motion.span
                  key={bar}
                  className={`w-0.5 rounded-full ${
                    state === 'listening'
                      ? 'bg-emerald-400'
                      : state === 'thinking'
                        ? 'bg-violet-400'
                        : 'bg-cyan-300'
                  }`}
                  animate={{ height: ['22%', '100%', '30%'] }}
                  transition={{
                    duration: state === 'thinking' ? 0.8 : 0.55,
                    delay: bar * 0.08,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                />
              ))}
            </div>
          )}
          <span className={`font-mono text-[11px] tracking-[0.26em] uppercase ${palette.text}`}>
            {label || palette.defaultLabel}
          </span>
        </div>
      )}
    </div>
  );
}
