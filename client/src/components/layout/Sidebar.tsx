import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  Brain,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FileText,
  LayoutDashboard,
  Link2,
  LogOut,
  MessageSquare,
  Shield,
  X,
} from 'lucide-react';
import { CINEMATIC_EASE, SPRING_SMOOTH } from '../../lib/motion';
import type { AuthUser, NavTab } from '../../types';
import { NovaCore } from '../ui/NovaCore';

interface SidebarProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  pendingActionsCount: number;
  geminiConfigured: boolean;
  user: AuthUser;
  onLogout: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'chat', label: 'AI Chat', icon: MessageSquare },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'reminders', label: 'Reminders', icon: Bell },
  { id: 'memories', label: 'Memory', icon: Brain },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'integrations', label: 'Integrations', icon: Link2 },
  { id: 'settings', label: 'Settings', icon: Shield },
];

export function Sidebar({
  activeTab,
  onSelect,
  mobileOpen,
  onCloseMobile,
  pendingActionsCount,
  geminiConfigured,
  user,
  onLogout,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('rv_sidebar_collapsed') === 'true'
  );
  const [hoveredId, setHoveredId] = useState<NavTab | null>(null);

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('rv_sidebar_collapsed', String(next));
      return next;
    });
  };

  const renderContent = (isMobile: boolean) => {
    const isCollapsed = isMobile ? false : collapsed;
    return (
      <div className="h-full flex flex-col bg-[#050b16]/90 backdrop-blur-2xl border-r border-slate-800/80 relative">
        {/* Subtle vertical edge sheen */}
        <div className="pointer-events-none absolute top-0 right-0 bottom-0 w-px bg-gradient-to-b from-sky-400/20 via-transparent to-indigo-400/15" />

        {/* Brand Header */}
        <div
          className={`h-16 flex items-center border-b border-slate-800/75 ${
            isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelect('dashboard')}
            className="flex items-center gap-3 focus:outline-none group min-w-0"
            title="RamVerse AI"
          >
            <NovaCore size="sm" state={geminiConfigured ? 'idle' : 'error'} />
            <AnimatePresence initial={false}>
              {!isCollapsed && (
                <motion.div
                  initial={{ opacity: 0, width: 0 }}
                  animate={{ opacity: 1, width: 'auto' }}
                  exit={{ opacity: 0, width: 0 }}
                  transition={{ duration: 0.18, ease: CINEMATIC_EASE }}
                  className="text-left overflow-hidden whitespace-nowrap"
                >
                  <h1 className="font-display text-[15px] font-semibold tracking-[0.04em] text-white leading-none group-hover:text-sky-200 transition-colors">
                    RamVerse AI
                  </h1>
                  <p className="text-[10px] font-mono tracking-[0.18em] text-sky-400/75 uppercase mt-1">
                    Intelligence
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </button>

          {isMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800/60 transition-colors"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto overflow-x-visible px-2.5 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <div
                key={item.id}
                className="relative"
                onMouseEnter={() => setHoveredId(item.id)}
                onMouseLeave={() => setHoveredId(null)}
              >
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => {
                    onSelect(item.id);
                    if (isMobile) onCloseMobile();
                  }}
                  aria-label={item.label}
                  className={`relative w-full flex items-center rounded-xl text-[13.5px] font-medium transition-colors ${
                    isCollapsed ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5'
                  } ${
                    active
                      ? 'text-white'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId={isMobile ? 'rv-sidebar-active-mobile' : 'rv-sidebar-active'}
                      transition={SPRING_SMOOTH}
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-sky-500/[0.16] via-sky-500/[0.08] to-indigo-500/[0.05] border border-sky-400/25 shadow-[0_4px_20px_-8px_rgba(56,189,248,0.45)]"
                    >
                      <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-gradient-to-b from-sky-300 to-indigo-400" />
                    </motion.div>
                  )}

                  <motion.span
                    className="relative z-10 flex items-center justify-center"
                    animate={{ scale: active ? 1.06 : 1 }}
                    transition={SPRING_SMOOTH}
                  >
                    <Icon
                      className={`w-[18px] h-[18px] transition-colors ${
                        active ? 'text-sky-300' : 'text-slate-400'
                      }`}
                    />
                  </motion.span>

                  <AnimatePresence initial={false}>
                    {!isCollapsed && (
                      <motion.span
                        initial={{ opacity: 0, width: 0 }}
                        animate={{ opacity: 1, width: 'auto' }}
                        exit={{ opacity: 0, width: 0 }}
                        transition={{ duration: 0.16 }}
                        className="relative z-10 flex-1 text-left truncate whitespace-nowrap overflow-hidden"
                      >
                        {item.label}
                      </motion.span>
                    )}
                  </AnimatePresence>

                  {item.id === 'chat' && pendingActionsCount > 0 && (
                    <span
                      className={`relative z-10 px-1.5 py-0.5 text-[10px] font-mono rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/35 ${
                        isCollapsed ? 'absolute -top-0.5 -right-0.5 px-1 py-0 text-[9px]' : ''
                      }`}
                    >
                      {pendingActionsCount}
                    </span>
                  )}
                </motion.button>

                {/* Floating tooltip when collapsed */}
                <AnimatePresence>
                  {isCollapsed && hoveredId === item.id && (
                    <motion.div
                      initial={{ opacity: 0, x: -6, scale: 0.96 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      exit={{ opacity: 0, x: -4, scale: 0.96 }}
                      transition={{ duration: 0.14 }}
                      className="hidden lg:flex items-center absolute left-[calc(100%+12px)] top-1/2 -translate-y-1/2 z-50 px-2.5 py-1.5 rounded-lg bg-[#0b1324] border border-slate-700/80 shadow-xl text-xs font-medium text-white whitespace-nowrap pointer-events-none"
                    >
                      {item.label}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </nav>

        {/* Collapse toggle (desktop only) */}
        {!isMobile && (
          <div className="px-2.5 pb-2">
            <button
              type="button"
              onClick={toggleCollapse}
              className={`w-full flex items-center rounded-xl py-2 text-xs text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] transition-colors ${
                isCollapsed ? 'justify-center px-0' : 'justify-between px-3'
              }`}
              title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {!isCollapsed && <span className="font-mono text-[10px] tracking-wider uppercase">Collapse</span>}
              {isCollapsed ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>
          </div>
        )}

        {/* Footer account & status */}
        <div className="p-2.5 border-t border-slate-800/75 space-y-2">
          <div
            className={`rounded-xl bg-white/[0.03] border border-slate-800/80 flex items-center ${
              isCollapsed ? 'justify-center p-2' : 'gap-2.5 px-2.5 py-2'
            }`}
          >
            <div
              className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500/30 to-indigo-500/30 border border-sky-400/25 flex items-center justify-center text-xs font-display font-bold text-sky-200 shrink-0"
              title={`${user.name} (${user.email})`}
            >
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            {!isCollapsed && (
              <>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-100 truncate">{user.name}</p>
                  <p className="text-[10px] text-slate-500 truncate">{user.email}</p>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  aria-label="Sign out"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>

          {!isCollapsed && (
            <div className="rounded-xl bg-slate-900/45 border border-slate-800/60 px-3 py-1.5 flex items-center gap-2">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  geminiConfigured
                    ? 'bg-emerald-400 shadow-[0_0_8px_#10b981]'
                    : 'bg-amber-400'
                }`}
              />
              <p className="text-[11px] text-slate-300 truncate flex-1">
                {geminiConfigured ? 'Gemini Ready' : 'API Key Needed'}
              </p>
              <span className="text-[10px] text-slate-500 font-mono">IST</span>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop collapsible rail */}
      <motion.aside
        animate={{ width: collapsed ? 76 : 252 }}
        transition={SPRING_SMOOTH}
        className="hidden lg:block shrink-0 h-full relative z-20"
      >
        {renderContent(false)}
      </motion.aside>

      {/* Mobile animated drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm"
              onClick={onCloseMobile}
            />
            <motion.aside
              initial={{ x: -268 }}
              animate={{ x: 0 }}
              exit={{ x: -268 }}
              transition={SPRING_SMOOTH}
              className="relative w-64 max-w-[82vw] h-full z-10"
            >
              {renderContent(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
