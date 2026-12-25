import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';

interface AudioWaveformProps {
  mode: 'listening' | 'thinking' | 'speaking' | 'idle';
  active?: boolean;
  bars?: number;
}

/**
 * Real-time microphone waveform using Web Audio API AnalyserNode when listening.
 * Never fabricates audio levels when no real microphone stream is available.
 */
export function AudioWaveform({ mode, active = false, bars = 20 }: AudioWaveformProps) {
  const [levels, setLevels] = useState<number[]>(() => Array(bars).fill(0.14));
  const [hasMicAnalyser, setHasMicAnalyser] = useState(false);
  const rafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (mode !== 'listening' || !active || !navigator.mediaDevices?.getUserMedia) {
      setHasMicAnalyser(false);
      return;
    }

    let cancelled = false;

    const startAnalyser = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        const audioCtx = new AudioCtx();
        ctxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.78;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        setHasMicAnalyser(true);

        const tick = () => {
          if (cancelled) return;
          analyser.getByteFrequencyData(dataArray);
          const next: number[] = [];
          const step = Math.max(1, Math.floor(dataArray.length / bars));
          for (let i = 0; i < bars; i++) {
            const val = dataArray[Math.min(i * step, dataArray.length - 1)] || 0;
            next.push(Math.max(0.14, Math.min(1, val / 210)));
          }
          setLevels(next);
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setHasMicAnalyser(false);
      }
    };

    startAnalyser();

    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (ctxRef.current) {
        ctxRef.current.close().catch(() => {});
        ctxRef.current = null;
      }
      setHasMicAnalyser(false);
    };
  }, [mode, active, bars]);

  const barColor =
    mode === 'listening'
      ? 'bg-emerald-400'
      : mode === 'thinking'
        ? 'bg-violet-400'
        : mode === 'speaking'
          ? 'bg-sky-300'
          : 'bg-slate-600';

  if (mode === 'listening' && hasMicAnalyser) {
    return (
      <div className="flex items-center justify-center gap-0.5 h-6" aria-label="Live microphone waveform">
        {levels.map((lvl, idx) => (
          <span
            key={idx}
            className={`w-[3px] rounded-full transition-[height] duration-75 ${barColor}`}
            style={{ height: `${Math.round(lvl * 100)}%`, opacity: 0.45 + lvl * 0.55 }}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center gap-1 h-5" aria-label={`Voice state: ${mode}`}>
      {Array.from({ length: Math.min(bars, 7) }).map((_, i) => (
        <motion.span
          key={i}
          className={`w-[3px] rounded-full ${barColor}`}
          animate={
            active
              ? { height: ['24%', '88%', '32%'], opacity: [0.5, 1, 0.5] }
              : { height: '24%', opacity: 0.35 }
          }
          transition={
            active
              ? {
                  duration: mode === 'thinking' ? 1.1 : 0.75,
                  delay: i * 0.08,
                  repeat: Infinity,
                  ease: 'easeInOut',
                }
              : { duration: 0.2 }
          }
        />
      ))}
    </div>
  );
}
