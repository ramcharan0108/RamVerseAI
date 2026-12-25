import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  KeyRound,
  LogOut,
  Shield,
  Trash2,
  UserCheck,
  Volume2,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AuthUser, HealthStatus, PrivacyCounts } from '../../types';
import { ConfirmModal } from '../ui/ConfirmModal';
import { GlassCard } from '../ui/GlassCard';
import { LoadingSpinner } from '../ui/LoadingSpinner';

interface SettingsViewProps {
  user: AuthUser;
  onLogout: () => void;
  health: HealthStatus | null;
  onRefreshHealth: () => void;
  onDataMutated: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
  voice: {
    sttSupported: boolean;
    ttsSupported: boolean;
    voices: SpeechSynthesisVoice[];
    selectedVoiceURI: string;
    setSelectedVoiceURI: (uri: string) => void;
    autoSpeak: boolean;
    setAutoSpeak: (v: boolean) => void;
    rate: number;
    setRate: (r: number) => void;
    recognitionLang: string;
    setRecognitionLang: (lang: string) => void;
    speak: (text: string) => void;
  };
}

export function SettingsView({
  user,
  onLogout,
  health,
  onRefreshHealth,
  onDataMutated,
  onToast,
  voice,
}: SettingsViewProps) {
  const [counts, setCounts] = useState<PrivacyCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [purgeCategory, setPurgeCategory] = useState<string | null>(null);
  const [purging, setPurging] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingPw(true);
    try {
      await api.auth.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      onToast('success', 'Password updated. Other active sessions were signed out.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setChangingPw(false);
    }
  };

  const loadCounts = useCallback(async () => {
    try {
      const res = await api.privacySummary();
      setCounts(res.counts);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load privacy summary.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadCounts();
  }, [loadCounts]);

  const handlePurge = async () => {
    if (!purgeCategory) return;
    setPurging(true);
    try {
      await api.purgeData(purgeCategory, 'DELETE');
      setPurgeCategory(null);
      onToast('success', 'Selected personal data permanently deleted.');
      onDataMutated();
      onRefreshHealth();
      loadCounts();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Purge failed.');
    } finally {
      setPurging(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading privacy & system controls" />;

  const statusItem = (ok: boolean, label: string, detail: string) => (
    <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 flex items-center justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-white">{label}</p>
        <p className="text-xs text-slate-400 mt-0.5 font-mono">{detail}</p>
      </div>
      {ok ? (
        <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
      ) : (
        <XCircle className="w-5 h-5 text-amber-400 shrink-0" />
      )}
    </div>
  );

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Account & Security */}
      <GlassCard>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-semibold text-white">{user.name}</h3>
              <p className="text-xs text-slate-400 font-mono">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-200 hover:text-rose-200 text-xs font-medium transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>

        <form onSubmit={handleChangePassword} className="pt-4 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5 flex items-center gap-1">
              <KeyRound className="w-3 h-3" /> Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              className="w-full rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">New Password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password"
              className="w-full rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3 py-2 text-xs text-white"
            />
          </div>
          <button
            type="submit"
            disabled={changingPw}
            className="px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-xs font-medium disabled:opacity-50"
          >
            {changingPw ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </GlassCard>

      {/* System Status */}
      <GlassCard>
        <h3 className="font-display text-base font-semibold text-white mb-4 flex items-center gap-2">
          <Shield className="w-4 h-4 text-cyan-400" />
          Backend &amp; Security Diagnostics
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {statusItem(
            Boolean(health?.gemini.configured),
            'Gemini API',
            health?.gemini.configured
              ? `Configured • ${health.gemini.model}`
              : 'Set GEMINI_API_KEY in .env'
          )}
          {statusItem(
            true,
            'SQLite Local Database',
            'Online • Parameterized queries • Local storage'
          )}
          {statusItem(
            Boolean(health?.google.connected),
            'Google OAuth 2.0',
            health?.google.connected
              ? `Connected • ${health.google.accountEmail || 'OAuth active'}`
              : health?.google.configured
                ? 'Configured (not signed in)'
                : 'Optional credentials not set'
          )}
          {statusItem(
            true,
            'Timezone',
            `${health?.timezone || 'Asia/Kolkata'} (IST)`
          )}
        </div>
        <p className="text-xs text-slate-500 mt-4">
          All API keys and OAuth client secrets remain strictly on the Node.js backend and are never sent to the browser.
        </p>
      </GlassCard>

      {/* Voice Settings */}
      <GlassCard>
        <h3 className="font-display text-base font-semibold text-white mb-4 flex items-center gap-2">
          <Volume2 className="w-4 h-4 text-emerald-400" />
          Voice Assistant Settings (Web Speech API)
        </h3>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3 text-xs font-mono">
            <span className={`px-2.5 py-1 rounded-lg border ${voice.sttSupported ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-300'}`}>
              Speech-to-Text: {voice.sttSupported ? 'Supported' : 'Unsupported'}
            </span>
            <span className={`px-2.5 py-1 rounded-lg border ${voice.ttsSupported ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-300'}`}>
              Text-to-Speech: {voice.ttsSupported ? 'Supported' : 'Unsupported'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Recognition Language (STT)</label>
              <select
                value={voice.recognitionLang}
                onChange={(e) => voice.setRecognitionLang(e.target.value)}
                className="w-full rounded-xl bg-slate-950/80 border border-slate-700 px-3 py-2 text-sm text-slate-200 focus:border-cyan-400 focus:outline-none"
              >
                <option value="en-IN">English (India) — en-IN</option>
                <option value="en-US">English (US) — en-US</option>
                <option value="en-GB">English (UK) — en-GB</option>
                <option value="hi-IN">Hindi (India) — hi-IN</option>
              </select>
            </div>
            {voice.ttsSupported && (
              <>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Preferred Voice (TTS)</label>
                  <select
                    value={voice.selectedVoiceURI}
                    onChange={(e) => voice.setSelectedVoiceURI(e.target.value)}
                    className="w-full rounded-xl bg-slate-950/80 border border-slate-700 px-3 py-2 text-sm text-slate-200 focus:border-cyan-400 focus:outline-none"
                  >
                    {voice.voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">
                    Speech Rate: <span className="font-mono text-cyan-300">{voice.rate.toFixed(2)}x</span>
                  </label>
                  <input
                    type="range"
                    min={0.75}
                    max={1.45}
                    step={0.05}
                    value={voice.rate}
                    onChange={(e) => voice.setRate(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={voice.autoSpeak}
                onChange={(e) => voice.setAutoSpeak(e.target.checked)}
                className="accent-cyan-400 w-4 h-4 rounded"
              />
              Automatically read AI responses aloud
            </label>
            {voice.ttsSupported && (
              <button
                type="button"
                onClick={() => voice.speak('Systems online. RamVerse AI voice synthesis is ready.')}
                className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-cyan-200"
              >
                Test Voice
              </button>
            )}
          </div>
        </div>
      </GlassCard>

      {/* Personal Data & Privacy Controls */}
      <GlassCard className="border-rose-500/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Personal Data Controls
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              View stored data counts, export your local archive as JSON, or permanently delete categories.
            </p>
          </div>
          <a
            href="/api/privacy/export"
            download="ramverse-ai-personal-data.json"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-xs font-medium shrink-0"
          >
            <Download className="w-4 h-4" /> Export All Data (JSON)
          </a>
        </div>

        {counts && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-5">
            {[
              { key: 'conversations', label: 'Conversations', value: counts.conversations },
              { key: 'memories', label: 'Personal Memories', value: counts.memories },
              { key: 'tasks', label: 'Tasks', value: counts.tasks },
              { key: 'reminders', label: 'Reminders', value: counts.reminders },
              { key: 'documents', label: 'PDF Documents', value: counts.documents },
              { key: 'oauth_tokens', label: 'Google OAuth Tokens', value: counts.oauth_tokens },
            ].map((item) => (
              <div
                key={item.key}
                className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 flex items-center justify-between"
              >
                <div>
                  <p className="text-xs text-slate-400">{item.label}</p>
                  <p className="font-display text-2xl font-bold text-white tabular-nums mt-0.5">
                    {item.value}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={item.value === 0}
                  onClick={() => setPurgeCategory(item.key)}
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-30 disabled:pointer-events-none"
                  title={`Delete all ${item.label.toLowerCase()}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-rose-200">Danger Zone: Wipe All Local Data</p>
            <p className="text-xs text-slate-400">
              Permanently deletes conversations, memories, tasks, reminders, uploaded PDFs, and OAuth tokens.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPurgeCategory('all')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-200 text-xs font-semibold shrink-0"
          >
            <Trash2 className="w-4 h-4" /> Delete All Data
          </button>
        </div>
      </GlassCard>

      <ConfirmModal
        open={Boolean(purgeCategory)}
        title={purgeCategory === 'all' ? 'Delete ALL Personal Data' : `Delete All ${purgeCategory}`}
        description="This destructive action permanently erases the selected records from your local SQLite database and cannot be undone."
        confirmLabel="Permanently Delete"
        requireText="DELETE"
        loading={purging}
        onConfirm={handlePurge}
        onCancel={() => setPurgeCategory(null)}
      />
    </div>
  );
}
