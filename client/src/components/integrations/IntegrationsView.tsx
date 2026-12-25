import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ExternalLink,
  HardDrive,
  Link2,
  Lock,
  Mail,
  RefreshCw,
  Send,
  ShieldAlert,
  Unlink,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatIstDateTime, isoToIstLocalInput, istLocalInputToIso } from '../../lib/time';
import type { CalendarEvent, DriveFile, GmailMessage, GoogleStatus, PendingAction } from '../../types';
import { ConfirmModal } from '../ui/ConfirmModal';
import { GlassCard } from '../ui/GlassCard';
import { LoadingSpinner } from '../ui/LoadingSpinner';

interface IntegrationsViewProps {
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
  onStatusChanged: () => void;
}

export function IntegrationsView({ onToast, onStatusChanged }: IntegrationsViewProps) {
  const [status, setStatus] = useState<GoogleStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);

  const [emails, setEmails] = useState<GmailMessage[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [pendingActions, setPendingActions] = useState<PendingAction[]>([]);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [loadingTab, setLoadingTab] = useState<'gmail' | 'calendar' | 'drive' | null>(null);

  // Email proposal form state (never sends immediately — always creates a pending approval)
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');

  // Calendar proposal form state (never creates immediately — always creates a pending approval)
  const [eventSummary, setEventSummary] = useState('');
  const [eventStart, setEventStart] = useState(() => isoToIstLocalInput());
  const [eventEnd, setEventEnd] = useState(() =>
    isoToIstLocalInput(new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString())
  );
  const [eventLocation, setEventLocation] = useState('');
  const [confirmActionTarget, setConfirmActionTarget] = useState<PendingAction | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const [s, p] = await Promise.all([api.googleStatus(), api.listPendingActions()]);
      setStatus(s);
      setPendingActions(
        p.actions.filter(
          (a) => a.action_type === 'send_email' || a.action_type === 'create_calendar_event'
        )
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to check Google OAuth status.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadStatus();
    // Read OAuth redirect query params once
    const params = new URLSearchParams(window.location.search);
    if (params.get('google_connected') === '1') {
      onToast('success', 'Google account connected securely via OAuth 2.0!');
      onStatusChanged();
      window.history.replaceState({}, '', window.location.pathname);
    } else if (params.get('google_error')) {
      onToast('error', `Google OAuth failed: ${params.get('google_error')}`);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [loadStatus, onToast, onStatusChanged]);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      const { url } = await api.googleAuthUrl();
      window.location.href = url;
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not initiate Google OAuth.');
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await api.googleDisconnect();
      setDisconnectOpen(false);
      setEmails([]);
      setEvents([]);
      setFiles([]);
      onToast('success', 'Google account disconnected and tokens removed.');
      await loadStatus();
      onStatusChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Disconnect failed.');
    }
  };

  const fetchGmail = async () => {
    setLoadingTab('gmail');
    try {
      const res = await api.gmailMessages();
      setEmails(res.messages);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to fetch Gmail messages.');
    } finally {
      setLoadingTab(null);
    }
  };

  const fetchCalendar = async () => {
    setLoadingTab('calendar');
    try {
      const res = await api.calendarEvents();
      setEvents(res.events);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to fetch Calendar events.');
    } finally {
      setLoadingTab(null);
    }
  };

  const fetchDrive = async () => {
    setLoadingTab('drive');
    try {
      const res = await api.driveFiles();
      setFiles(res.files);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to fetch Drive files.');
    } finally {
      setLoadingTab(null);
    }
  };

  const handleStageEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { pendingAction } = await api.proposeEmail({
        to: emailTo.trim(),
        subject: emailSubject.trim(),
        body: emailBody.trim(),
      });
      setPendingActions((prev) => [pendingAction, ...prev]);
      setEmailTo('');
      setEmailSubject('');
      setEmailBody('');
      onStatusChanged();
      onToast('info', 'Email staged. Review and confirm below before sending.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not stage email.');
    }
  };

  const handleStageEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { pendingAction } = await api.proposeCalendarEvent({
        summary: eventSummary.trim(),
        startIso: istLocalInputToIso(eventStart),
        endIso: istLocalInputToIso(eventEnd),
        location: eventLocation.trim(),
      });
      setPendingActions((prev) => [pendingAction, ...prev]);
      setEventSummary('');
      setEventLocation('');
      onStatusChanged();
      onToast('info', 'Calendar event staged. Review and confirm below before creating.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not stage event.');
    }
  };

  const handleExecuteConfirmed = async () => {
    if (!confirmActionTarget) return;
    const target = confirmActionTarget;
    setActionBusyId(target.id);
    try {
      await api.confirmAction(target.id);
      setPendingActions((prev) => prev.filter((a) => a.id !== target.id));
      setConfirmActionTarget(null);
      onStatusChanged();
      onToast('success', 'Confirmed and executed successfully.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Execution failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRejectAction = async (id: string) => {
    setActionBusyId(id);
    try {
      await api.rejectAction(id);
      setPendingActions((prev) => prev.filter((a) => a.id !== id));
      onStatusChanged();
      onToast('info', 'Staged action cancelled.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not reject action.');
    } finally {
      setActionBusyId(null);
    }
  };

  if (loading || !status) return <LoadingSpinner label="Checking OAuth status" />;

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Connection status hero */}
      <GlassCard className={status.connected ? 'border-emerald-500/30' : 'border-cyan-500/20'}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`p-3 rounded-2xl border ${
                status.connected
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-cyan-500/10 border-cyan-500/25 text-cyan-300'
              }`}
            >
              <Link2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-white">
                Google Workspace OAuth 2.0
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                {status.connected
                  ? `Connected as ${status.accountEmail || 'Google account'}. Tokens are encrypted at rest with AES-256-GCM.`
                  : status.configured
                    ? 'OAuth credentials detected on backend. Connect your Google account to enable real Gmail, Calendar, and Drive access.'
                    : 'Not configured yet. No fake data is used — add your real Google OAuth credentials to enable live access.'}
              </p>
            </div>
          </div>

          <div className="shrink-0">
            {status.connected ? (
              <button
                type="button"
                onClick={() => setDisconnectOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 text-sm font-medium"
              >
                <Unlink className="w-4 h-4" /> Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnect}
                disabled={!status.configured || connecting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-semibold text-sm shadow-glow-cyan disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Lock className="w-4 h-4" />
                {connecting ? 'Redirecting...' : 'Connect Google Account'}
              </button>
            )}
          </div>
        </div>
      </GlassCard>

      {/* Setup guide when unconfigured */}
      {!status.configured && (
        <GlassCard className="border-amber-500/30 bg-amber-950/10">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-2.5 text-sm text-slate-300">
              <h4 className="font-display font-semibold text-amber-200">
                Backend OAuth Setup Required
              </h4>
              <ol className="list-decimal pl-5 space-y-1.5 text-xs text-slate-300 leading-relaxed">
                <li>Open Google Cloud Console and enable the Gmail, Google Calendar, and Google Drive APIs.</li>
                <li>Create an OAuth 2.0 Client ID (Web application) with authorized redirect URI:</li>
              </ol>
              <code className="block px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-cyan-300 break-all">
                {status.redirectUri}
              </code>
              <p className="text-xs text-slate-400">
                Then set <code className="font-mono text-amber-200">GOOGLE_CLIENT_ID</code> and{' '}
                <code className="font-mono text-amber-200">GOOGLE_CLIENT_SECRET</code> in your root{' '}
                <code className="font-mono text-amber-200">.env</code> file and restart the backend server.
              </p>
            </div>
          </div>
        </GlassCard>
      )}

      {/* Service cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { key: 'gmail' as const, icon: Mail, color: 'text-rose-300', info: status.services.gmail, desc: 'Read recent inbox emails & stage confirmed replies.', action: fetchGmail },
          { key: 'calendar' as const, icon: Calendar, color: 'text-cyan-300', info: status.services.calendar, desc: 'View upcoming events & stage confirmed invites.', action: fetchCalendar },
          { key: 'drive' as const, icon: HardDrive, color: 'text-emerald-300', info: status.services.drive, desc: 'Browse recent Google Drive files read-only.', action: fetchDrive },
        ].map((svc) => {
          const Icon = svc.icon;
          return (
            <GlassCard key={svc.key} className="flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between">
                  <Icon className={`w-5 h-5 ${svc.color}`} />
                  {svc.info.connected ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
                      <CheckCircle2 className="w-3 h-3" /> Active
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-400">
                      Disconnected
                    </span>
                  )}
                </div>
                <h4 className="font-display text-base font-semibold text-white mt-3">{svc.info.name}</h4>
                <p className="text-xs text-slate-400 mt-1">{svc.desc}</p>
                <div className="flex flex-wrap gap-1 mt-3">
                  {svc.info.scopes.map((scope) => (
                    <span key={scope} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800">
                      {scope}
                    </span>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={!svc.info.connected || loadingTab === svc.key}
                onClick={svc.action}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingTab === svc.key ? 'animate-spin' : ''}`} />
                {loadingTab === svc.key ? 'Loading...' : `Load ${svc.info.name}`}
              </button>
            </GlassCard>
          );
        })}
      </div>

      {/* Live fetched previews */}
      {emails.length > 0 && (
        <GlassCard>
          <h4 className="font-display text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <Mail className="w-4 h-4 text-rose-300" /> Recent Gmail Messages
          </h4>
          <ul className="space-y-2">
            {emails.map((m) => (
              <li key={m.id} className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <p className="text-sm font-medium text-white truncate">{m.subject}</p>
                <p className="text-xs text-cyan-300/80 font-mono truncate">{m.from}</p>
                <p className="text-xs text-slate-400 mt-1 line-clamp-2">{m.snippet}</p>
              </li>
            ))}
          </ul>
        </GlassCard>
      )}

      {events.length > 0 && (
        <GlassCard>
          <h4 className="font-display text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-cyan-300" /> Upcoming Calendar Events
          </h4>
          <ul className="space-y-2">
            {events.map((ev) => (
              <li key={ev.id} className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-white">{ev.summary}</p>
                  <p className="text-xs font-mono text-slate-400 mt-0.5">
                    {ev.start ? formatIstDateTime(ev.start) : 'TBD'}
                  </p>
                </div>
                {ev.htmlLink && (
                  <a href={ev.htmlLink} target="_blank" rel="noreferrer" className="text-cyan-300 hover:text-cyan-200">
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        </GlassCard>
      )}

      {files.length > 0 && (
        <GlassCard>
          <h4 className="font-display text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-emerald-300" /> Recent Google Drive Files
          </h4>
          <ul className="space-y-2">
            {files.map((f) => (
              <li key={f.id} className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">{f.name}</p>
                  <p className="text-[11px] font-mono text-slate-400 truncate">{f.mimeType}</p>
                </div>
                {f.webViewLink && (
                  <a href={f.webViewLink} target="_blank" rel="noreferrer" className="text-cyan-300 hover:text-cyan-200 shrink-0">
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        </GlassCard>
      )}

      {/* Staged Pending Actions (require explicit approval) */}
      {pendingActions.length > 0 && (
        <GlassCard className="border-amber-500/40 bg-amber-950/15">
          <h4 className="font-display text-sm font-semibold text-amber-200 mb-3 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            Staged Actions Awaiting Your Approval ({pendingActions.length})
          </h4>
          <ul className="space-y-3">
            {pendingActions.map((action) => (
              <li
                key={action.id}
                className="p-3.5 rounded-xl bg-slate-950/70 border border-amber-500/25 space-y-2"
              >
                <p className="text-sm font-medium text-white">{action.summary}</p>
                <div className="text-xs font-mono text-slate-300 space-y-0.5">
                  {Object.entries(action.payload).map(([k, v]) => (
                    <div key={k} className="truncate">
                      <span className="text-slate-500">{k}:</span> {String(v)}
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={actionBusyId === action.id}
                    onClick={() => setConfirmActionTarget(action)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-medium disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" /> Confirm &amp; Execute
                  </button>
                  <button
                    type="button"
                    disabled={actionBusyId === action.id}
                    onClick={() => handleRejectAction(action.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" /> Cancel
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </GlassCard>
      )}

      {/* Proposal forms when connected */}
      {status.connected && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <GlassCard>
            <h4 className="font-display text-sm font-semibold text-white mb-3 flex items-center gap-2">
              <Send className="w-4 h-4 text-rose-300" /> Draft Email (Requires Confirmation)
            </h4>
            <form onSubmit={handleStageEmail} className="space-y-2.5">
              <input
                type="email"
                required
                value={emailTo}
                onChange={(e) => setEmailTo(e.target.value)}
                placeholder="Recipient email"
                className="w-full rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                required
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                placeholder="Subject"
                className="w-full rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3 py-2 text-xs text-white"
              />
              <textarea
                required
                rows={3}
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                placeholder="Message body..."
                className="w-full rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3 py-2 text-xs text-white resize-none"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-medium"
              >
                Stage Email for Approval
              </button>
            </form>
          </GlassCard>

          <GlassCard>
            <h4 className="font-display text-sm font-semibold text-white mb-3 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-cyan-300" /> Propose Calendar Event (IST)
            </h4>
            <form onSubmit={handleStageEvent} className="space-y-2.5">
              <input
                type="text"
                required
                value={eventSummary}
                onChange={(e) => setEventSummary(e.target.value)}
                placeholder="Event title"
                className="w-full rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3 py-2 text-xs text-white"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="datetime-local"
                  required
                  value={eventStart}
                  onChange={(e) => setEventStart(e.target.value)}
                  className="rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3 py-2 text-xs text-slate-200 font-mono"
                />
                <input
                  type="datetime-local"
                  required
                  value={eventEnd}
                  onChange={(e) => setEventEnd(e.target.value)}
                  className="rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3 py-2 text-xs text-slate-200 font-mono"
                />
              </div>
              <input
                type="text"
                value={eventLocation}
                onChange={(e) => setEventLocation(e.target.value)}
                placeholder="Location or meeting link (optional)"
                className="w-full rounded-xl bg-slate-950/80 border border-slate-700 focus:border-cyan-400 focus:outline-none px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-xs font-medium"
              >
                Stage Event for Approval
              </button>
            </form>
          </GlassCard>
        </div>
      )}

      {/* Security note */}
      <GlassCard className="border-slate-800">
        <div className="flex items-start gap-3">
          <Lock className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <p className="text-xs text-slate-400 leading-relaxed">
            <strong className="text-slate-200">Security Guarantee:</strong> OAuth secrets never leave the backend. Sending emails or creating calendar events through RamVerse AI always generates a pending approval card that you must explicitly confirm before execution.
          </p>
        </div>
      </GlassCard>

      <ConfirmModal
        open={disconnectOpen}
        title="Disconnect Google Account"
        description="Remove your stored encrypted OAuth tokens from this device? You can reconnect at any time."
        confirmLabel="Disconnect"
        onConfirm={handleDisconnect}
        onCancel={() => setDisconnectOpen(false)}
      />

      <ConfirmModal
        open={Boolean(confirmActionTarget)}
        title="Confirm External Action"
        description={
          confirmActionTarget
            ? `Are you sure you want to execute: ${confirmActionTarget.summary}?`
            : ''
        }
        variant="warning"
        confirmLabel="Approve & Execute"
        loading={Boolean(confirmActionTarget && actionBusyId === confirmActionTarget.id)}
        onConfirm={handleExecuteConfirmed}
        onCancel={() => setConfirmActionTarget(null)}
      />
    </div>
  );
}
