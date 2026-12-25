import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Menu, Mic, Volume2, VolumeX } from 'lucide-react';
import { useClock } from '../../hooks/useClock';
import { CINEMATIC_EASE } from '../../lib/motion';
import type { NavTab } from '../../types';
import { AudioWaveform } from '../ui/AudioWaveform';

interface TopBarProps {
  activeTab: NavTab;
  onOpenMobileMenu: () => void;
  isSpeaking: boolean;
  isListening: boolean;
  onStopSpeaking: () => void;
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestNotifications: () => void;
  geminiConfigured: boolean;
}

const TAB_TITLES: Record<NavTab, string> = {
  dashboard: 'Command Center',
  chat: 'RamVerse AI Chat',
  tasks: 'Task Matrix',
  reminders: 'Reminders',
  memories: 'Memory Bank',
  documents: 'Document Intelligence',
  integrations: 'Connected Apps',
  settings: 'Settings & Privacy',
};

export function TopBar({
  activeTab,
  onOpenMobileMenu,
  isSpeaking,
  isListening,
  onStopSpeaking,
  notificationPermission,
  onRequestNotifications,
  geminiConfigured,
}: TopBarProps) {
  const { timeLabel } = useClock();

  return (
    <header className="relative h-16 shrink-0 px-4 lg:px-6 flex items-center justify-between border-b border-slate-800/75 bg-[#050b16]/70 backdrop-blur-xl">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-sky-400/20 to-transparent" />

      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <AnimatePresence mode="wait">
            <motion.h2
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: CINEMATIC_EASE }}
              className="font-display text-[15px] sm:text-base font-semibold text-white tracking-tight truncate"
            >
              {TAB_TITLES[activeTab]}
            </motion.h2>
          </AnimatePresence>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-2.5">
        <AnimatePresence>
          {isListening && (
            <motion.div
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              className="hidden sm:flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/12 border border-emerald-400/30 text-emerald-200 text-[11px] font-mono tracking-wider"
            >
              <Mic className="w-3.5 h-3.5 text-emerald-300" />
              <AudioWaveform mode="listening" active bars={5} />
              <span>LIVE</span>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {isSpeaking && (
            <motion.button
              type="button"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              whileTap={{ scale: 0.95 }}
              onClick={onStopSpeaking}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 text-xs font-medium transition-colors"
              title="Stop speaking"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Stop Speech</span>
              <VolumeX className="w-3.5 h-3.5 sm:hidden" />
            </motion.button>
          )}
        </AnimatePresence>

        <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.03] border border-slate-800/80">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              geminiConfigured ? 'bg-sky-400 shadow-[0_0_6px_#38bdf8]' : 'bg-amber-400'
            }`}
          />
          <span className="font-mono text-xs text-slate-200 tabular-nums">{timeLabel}</span>
          <span className="text-[10px] font-mono text-slate-500">IST</span>
        </div>

        {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && (
          <motion.button
            type="button"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={onRequestNotifications}
            className="relative p-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-slate-800/80 text-slate-300 hover:text-sky-300 transition-colors"
            title="Enable browser reminder notifications"
            aria-label="Enable browser notifications"
          >
            <Bell className="w-4 h-4" />
            <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
          </motion.button>
        )}
      </div>
    </header>
  );
}
