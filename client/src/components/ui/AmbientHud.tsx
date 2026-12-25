import { useEffect } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';

const PARTICLES = [
  { id: 1, x: '12%', y: '18%', size: 2.5, duration: 14, delay: 0 },
  { id: 2, x: '28%', y: '72%', size: 2, duration: 18, delay: 1.5 },
  { id: 3, x: '46%', y: '24%', size: 3, duration: 16, delay: 0.8 },
  { id: 4, x: '68%', y: '15%', size: 2, duration: 20, delay: 2.2 },
  { id: 5, x: '84%', y: '38%', size: 2.5, duration: 15, delay: 1.1 },
  { id: 6, x: '78%', y: '78%', size: 3, duration: 19, delay: 0.4 },
  { id: 7, x: '18%', y: '48%', size: 2, duration: 17, delay: 3 },
  { id: 8, x: '58%', y: '62%', size: 2.5, duration: 21, delay: 1.8 },
  { id: 9, x: '91%', y: '68%', size: 2, duration: 16, delay: 2.6 },
  { id: 10, x: '36%', y: '88%', size: 2, duration: 14, delay: 0.2 },
];

export function AmbientHud() {
  const mouseX = useMotionValue(-400);
  const mouseY = useMotionValue(-400);
  const springX = useSpring(mouseX, { stiffness: 90, damping: 24, mass: 0.6 });
  const springY = useSpring(mouseY, { stiffness: 90, damping: 24, mass: 0.6 });

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      mouseX.set(e.clientX - 240);
      mouseY.set(e.clientY - 240);
    };
    window.addEventListener('pointermove', handleMove, { passive: true });
    return () => window.removeEventListener('pointermove', handleMove);
  }, [mouseX, mouseY]);

  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
      {/* Pointer-tracking ambient aura (GPU transform only) */}
      <motion.div
        style={{ x: springX, y: springY }}
        className="w-[480px] h-[480px] rounded-full bg-cyan-400/[0.065] blur-[95px]"
      />

      {/* Slowly drifting holographic scanline */}
      <motion.div
        className="absolute inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-400/20 to-transparent"
        initial={{ y: '-10vh', opacity: 0 }}
        animate={{ y: '110vh', opacity: [0, 0.7, 0.7, 0] }}
        transition={{ duration: 11, repeat: Infinity, ease: 'linear', repeatDelay: 4 }}
      />

      {/* Floating ambient telemetry particles */}
      {PARTICLES.map((p) => (
        <motion.span
          key={p.id}
          style={{ left: p.x, top: p.y, width: p.size, height: p.size }}
          className="absolute rounded-full bg-cyan-300/60 shadow-[0_0_8px_rgba(34,211,238,0.85)]"
          animate={{
            y: [-16, 16, -16],
            x: [-8, 8, -8],
            opacity: [0.18, 0.65, 0.18],
            scale: [0.9, 1.35, 0.9],
          }}
          transition={{
            duration: p.duration,
            delay: p.delay,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
      ))}

      {/* Subtle corner HUD framing ticks */}
      <div className="hidden sm:block absolute top-3 left-3 w-5 h-5 border-t border-l border-cyan-400/20 rounded-tl-sm" />
      <div className="hidden sm:block absolute top-3 right-3 w-5 h-5 border-t border-r border-cyan-400/20 rounded-tr-sm" />
      <div className="hidden sm:block absolute bottom-3 left-3 w-5 h-5 border-b border-l border-cyan-400/20 rounded-bl-sm" />
      <div className="hidden sm:block absolute bottom-3 right-3 w-5 h-5 border-b border-r border-cyan-400/20 rounded-br-sm" />
    </div>
  );
}
