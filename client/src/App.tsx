import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { AuthScreen } from './components/auth/AuthScreen';
import { DashboardView } from './components/dashboard/DashboardView';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { AmbientHud } from './components/ui/AmbientHud';
import { LoadingSpinner } from './components/ui/LoadingSpinner';
import { SplashScreen } from './components/ui/SplashScreen';
import { ToastContainer, type ToastItem } from './components/ui/Toast';
import { useNotifications } from './hooks/useNotifications';
import { useVoice } from './hooks/useVoice';
import { api, setUnauthorizedHandler } from './lib/api';
import type { AiMode, AuthUser, HealthStatus, NavTab, NovaOrbState, ReminderItem } from './types';

const ChatView = lazy(() =>
  import('./components/chat/ChatView').then((m) => ({ default: m.ChatView }))
);
const TasksView = lazy(() =>
  import('./components/tasks/TasksView').then((m) => ({ default: m.TasksView }))
);
const RemindersView = lazy(() =>
  import('./components/reminders/RemindersView').then((m) => ({ default: m.RemindersView }))
);
const MemoriesView = lazy(() =>
  import('./components/memories/MemoriesView').then((m) => ({ default: m.MemoriesView }))
);
const DocumentsView = lazy(() =>
  import('./components/documents/DocumentsView').then((m) => ({ default: m.DocumentsView }))
);
const IntegrationsView = lazy(() =>
  import('./components/integrations/IntegrationsView').then((m) => ({ default: m.IntegrationsView }))
);
const SettingsView = lazy(() =>
  import('./components/settings/SettingsView').then((m) => ({ default: m.SettingsView }))
);

const VALID_TABS: NavTab[] = [
  'dashboard',
  'chat',
  'tasks',
  'reminders',
  'memories',
  'documents',
  'integrations',
  'settings',
];

function getInitialTab(): NavTab {
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab') as NavTab | null;
  if (tab && VALID_TABS.includes(tab)) return tab;
  return 'dashboard';
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>(getInitialTab);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [promptSignal, setPromptSignal] = useState<{ id: number; prompt: string; mode: AiMode } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [orbState, setOrbState] = useState<NovaOrbState>('idle');
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [voiceSignal, setVoiceSignal] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const voice = useVoice();

  const pushToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
    });
    api.auth
      .me()
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setAuthChecking(false));
    return () => setUnauthorizedHandler(null);
  }, []);

  const refreshMeta = useCallback(async () => {
    if (!user) return;
    try {
      const [h, p] = await Promise.all([api.health(), api.listPendingActions()]);
      setHealth(h);
      setPendingCount(p.actions.length);
    } catch {
      // Handled gracefully in individual views
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      refreshMeta();
    }
  }, [user, refreshMeta, refreshSignal]);

  const handleLogout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // Clear local state regardless
    }
    setUser(null);
    setSelectedConversationId(null);
    setPendingCount(0);
    setActiveTab('dashboard');
    pushToast('info', 'Signed out of RamVerse AI.');
  }, [pushToast]);

  const handleDataMutated = useCallback(() => {
    setRefreshSignal((s) => s + 1);
  }, []);

  const notifications = useNotifications(
    Boolean(user),
    useCallback(
      (rem: ReminderItem) => {
        pushToast('info', `Reminder due: ${rem.title}`);
        handleDataMutated();
      },
      [pushToast, handleDataMutated]
    )
  );

  const handleNavigate = (tab: NavTab, conversationId?: string) => {
    setActiveTab(tab);
    if (conversationId) {
      setSelectedConversationId(conversationId);
    }
  };

  const handleQuickVoiceChat = () => {
    setActiveTab('chat');
    setVoiceSignal((s) => s + 1);
  };

  const handleStartChatWithPrompt = (prompt: string, mode: AiMode) => {
    setSelectedConversationId(null);
    setPromptSignal({ id: Date.now(), prompt, mode });
    setActiveTab('chat');
  };

  const geminiConfigured = Boolean(health?.gemini.configured);

  if (authChecking) {
    return (
      <MotionConfig reducedMotion="user">
        <SplashScreen />
      </MotionConfig>
    );
  }

  if (!user) {
    return (
      <MotionConfig reducedMotion="user">
        <AmbientHud />
        <AuthScreen
          onAuthenticated={(authedUser) => {
            setUser(authedUser);
            setRefreshSignal((s) => s + 1);
            pushToast('success', `Welcome to RamVerse AI, ${authedUser.name}!`);
          }}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="h-screen w-screen overflow-hidden flex nova-grid-bg text-slate-100 relative">
        <AmbientHud />

        <div className="relative z-10 flex w-full h-full">
          <Sidebar
            activeTab={activeTab}
            onSelect={(tab) => handleNavigate(tab)}
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
            pendingActionsCount={pendingCount}
            geminiConfigured={geminiConfigured}
            user={user}
            onLogout={handleLogout}
          />

          <div className="flex-1 flex flex-col min-w-0 h-full">
            <TopBar
              activeTab={activeTab}
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              isSpeaking={voice.isSpeaking}
              isListening={voice.isListening}
              onStopSpeaking={voice.stopSpeaking}
              notificationPermission={notifications.permission}
              onRequestNotifications={async () => {
                const res = await notifications.requestPermission();
                if (res === 'granted') pushToast('success', 'Browser notifications enabled.');
                else if (res === 'denied') pushToast('error', 'Notification permission denied in browser settings.');
              }}
              geminiConfigured={geminiConfigured}
            />

            <main className="flex-1 overflow-y-auto p-4 sm:p-6">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, y: -8, filter: 'blur(3px)' }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                  className="h-full"
                >
                  <Suspense fallback={<LoadingSpinner label="Loading module" />}>
                    {activeTab === 'dashboard' && (
                      <DashboardView
                        userName={user.name}
                        onNavigate={handleNavigate}
                        onStartChatWithPrompt={handleStartChatWithPrompt}
                        onQuickVoiceChat={handleQuickVoiceChat}
                        orbState={voice.isListening ? 'listening' : voice.isSpeaking ? 'speaking' : orbState}
                        refreshSignal={refreshSignal}
                        onToast={pushToast}
                      />
                    )}

                    {activeTab === 'chat' && (
                      <ChatView
                        userId={user.id}
                        initialConversationId={selectedConversationId}
                        initialPromptSignal={promptSignal}
                        triggerVoiceSignal={voiceSignal}
                        geminiConfigured={geminiConfigured}
                        onOrbStateChange={setOrbState}
                        onDataMutated={handleDataMutated}
                        onToast={pushToast}
                        voice={voice}
                      />
                    )}

                    {activeTab === 'tasks' && (
                      <TasksView onDataMutated={handleDataMutated} onToast={pushToast} />
                    )}

                    {activeTab === 'reminders' && (
                      <RemindersView
                        notificationPermission={notifications.permission}
                        onRequestNotifications={notifications.requestPermission}
                        onDataMutated={handleDataMutated}
                        onToast={pushToast}
                      />
                    )}

                    {activeTab === 'memories' && (
                      <MemoriesView onDataMutated={handleDataMutated} onToast={pushToast} />
                    )}

                    {activeTab === 'documents' && (
                      <DocumentsView onDataMutated={handleDataMutated} onToast={pushToast} />
                    )}

                    {activeTab === 'integrations' && (
                      <IntegrationsView onToast={pushToast} onStatusChanged={refreshMeta} />
                    )}

                    {activeTab === 'settings' && (
                      <SettingsView
                        user={user}
                        onLogout={handleLogout}
                        health={health}
                        onRefreshHealth={refreshMeta}
                        onDataMutated={handleDataMutated}
                        onToast={pushToast}
                        voice={voice}
                      />
                    )}
                  </Suspense>
                </motion.div>
              </AnimatePresence>
            </main>
          </div>
        </div>

        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    </MotionConfig>
  );
}
