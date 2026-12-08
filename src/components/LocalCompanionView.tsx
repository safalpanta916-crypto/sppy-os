import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Copy,
  FolderOpen,
  Laptop,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Trash2,
  Unlock,
  XCircle,
} from 'lucide-react';
import { APPROVED_APPLICATIONS } from '../shared/ecosystem';
import type {
  ActivityEvent,
  CompanionStatus,
  HostSystemMetrics,
  UserPreferences,
} from '../shared/types';
import {
  addCompanionCustomApp,
  clearCompanionToken,
  fetchCompanionAudit,
  fetchCompanionMetrics,
  hasCompanionToken,
  launchCompanionApp,
  openCompanionProject,
  removeCompanionCustomApp,
  runCompanionFileOperation,
  setCompanionTokenInMemory,
  toggleCompanionAutomation,
} from '../services/companionClient';
import { formatBytes } from '../services/telemetry';

interface LocalCompanionViewProps {
  preferences: UserPreferences;
  companion: CompanionStatus;
  onUpdatePreferences: (next: UserPreferences) => void;
  onRefreshCompanion: () => Promise<void>;
  onAddActivity: (event: Omit<ActivityEvent, 'id' | 'timestamp'>) => void;
}

const MACOS_PERMISSIONS = [
  {
    name: 'Automation',
    path: 'System Settings → Privacy & Security → Automation',
    purpose: 'Permits Terminal / Node to request macOS to open allowlisted apps like VS Code, Safari, System Settings, and Calendar.',
  },
  {
    name: 'Files and Folders',
    path: 'System Settings → Privacy & Security → Files and Folders',
    purpose: 'Required for opening, locating, creating, or authorized reading inside Downloads, Desktop, Documents, and Projects.',
  },
  {
    name: 'Microphone',
    path: 'Browser Permission + System Settings → Privacy & Security → Microphone',
    purpose: 'Required for speech-to-text voice commands in the Jarvis interface.',
  },
  {
    name: 'Accessibility (Optional)',
    path: 'System Settings → Privacy & Security → Accessibility',
    purpose: 'Required only if you extend workflows to UI-level scripting.',
  },
  {
    name: 'Screen Recording (Optional)',
    path: 'System Settings → Privacy & Security → Screen Recording',
    purpose: 'Only needed if screen-capture workflows are added later.',
  },
];

export function LocalCompanionView({
  preferences,
  companion,
  onUpdatePreferences,
  onRefreshCompanion,
  onAddActivity,
}: LocalCompanionViewProps) {
  const isLight = preferences.theme === 'light';
  const cardCls = isLight
    ? 'bg-white border border-slate-200 rounded-xl'
    : 'bg-[#0E1412] border border-emerald-500/18 rounded-xl';
  const subCls = isLight
    ? 'bg-slate-50 border border-slate-200 rounded-lg'
    : 'bg-[#080C0A] border border-emerald-500/12 rounded-lg';

  const [urlInput, setUrlInput] = useState(preferences.companionUrl);
  const [tokenInput, setTokenInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [companionAudit, setCompanionAudit] = useState<ActivityEvent[]>([]);
  const [lastSuccess, setLastSuccess] = useState<CompanionStatus['lastSuccess']>(
    companion.lastSuccess ?? null,
  );
  const [macMetrics, setMacMetrics] = useState<HostSystemMetrics | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const [customAppLabel, setCustomAppLabel] = useState('');
  const [customMacApp, setCustomMacApp] = useState('');
  const [appBusy, setAppBusy] = useState(false);

  const loadCompanionDetails = useCallback(async () => {
    if (!companion.connected || !companion.authenticated) {
      setMacMetrics(null);
      return;
    }
    try {
      const [auditRes, metricsRes] = await Promise.all([
        fetchCompanionAudit(preferences.companionUrl),
        fetchCompanionMetrics(preferences.companionUrl),
      ]);
      setCompanionAudit(auditRes.events);
      setLastSuccess(auditRes.lastSuccess ?? companion.lastSuccess ?? null);
      setMacMetrics(metricsRes);
    } catch {
      // ignore transient error
    }
  }, [companion.authenticated, companion.connected, companion.lastSuccess, preferences.companionUrl]);

  useEffect(() => {
    void loadCompanionDetails();
  }, [loadCompanionDetails]);

  const handlePair = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    onUpdatePreferences({
      ...preferences,
      companionUrl: urlInput.trim() || 'http://127.0.0.1:4848',
    });
    if (tokenInput.trim()) {
      setCompanionTokenInMemory(tokenInput.trim());
    }
    await onRefreshCompanion();
    await loadCompanionDetails();
    setBusy(false);
  };

  const handleConnectionTest = async () => {
    setBusy(true);
    setFeedback(null);
    await onRefreshCompanion();
    await loadCompanionDetails();
    setFeedback(
      companion.connected
        ? companion.authenticated
          ? `Connection verified: Companion v${companion.version || '1.2.0'} on ${companion.hostname}.`
          : 'Companion reachable on 127.0.0.1:4848, awaiting pairing token.'
        : 'Connection test failed: companion not reachable on 127.0.0.1:4848.',
    );
    setBusy(false);
  };

  const handleDisconnect = async () => {
    clearCompanionToken();
    setTokenInput('');
    setCompanionAudit([]);
    setMacMetrics(null);
    await onRefreshCompanion();
    setFeedback('Pairing token cleared from active browser memory.');
  };

  const handleToggleAutomation = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const nextState = !companion.automationEnabled;
      await toggleCompanionAutomation(preferences.companionUrl, nextState);
      await onRefreshCompanion();
      await loadCompanionDetails();
      onAddActivity({
        category: 'permission',
        title: nextState ? 'Mac Automation Enabled' : 'Mac Automation Revoked',
        detail: 'Updated via SPPY-OS Local Companion control.',
        status: 'completed',
      });
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to toggle automation state.');
    } finally {
      setBusy(false);
    }
  };

  const handleTestLaunch = async (appId: string) => {
    setFeedback(null);
    try {
      const res = await launchCompanionApp(preferences.companionUrl, appId);
      setFeedback(res.summary);
      await loadCompanionDetails();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Launch failed.');
    }
  };

  const handleAddCustomApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customMacApp.trim()) return;
    setAppBusy(true);
    setFeedback(null);
    try {
      const res = await addCompanionCustomApp(preferences.companionUrl, {
        label: customAppLabel.trim() || customMacApp.trim(),
        macApp: customMacApp.trim(),
      });
      setCustomAppLabel('');
      setCustomMacApp('');
      setFeedback(`Added "${res.app.label}" (${res.app.macApp}) to the Mac companion allowlist.`);
      await onRefreshCompanion();
      await loadCompanionDetails();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to add custom app.');
    } finally {
      setAppBusy(false);
    }
  };

  const handleRemoveCustomApp = async (id: string) => {
    setAppBusy(true);
    setFeedback(null);
    try {
      await removeCompanionCustomApp(preferences.companionUrl, id);
      setFeedback(`Removed custom application "${id}".`);
      await onRefreshCompanion();
      await loadCompanionDetails();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to remove custom app.');
    } finally {
      setAppBusy(false);
    }
  };

  const handleOpenProject = async (
    projectId: string,
    openWith: 'vscode' | 'finder' | 'terminal',
  ) => {
    setFeedback(null);
    try {
      const res = await openCompanionProject(preferences.companionUrl, projectId, openWith);
      setFeedback(res.summary);
      await loadCompanionDetails();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to open project folder.');
    }
  };

  const handleOpenApprovedDir = async (dirId: string) => {
    setFeedback(null);
    try {
      const res = await runCompanionFileOperation(preferences.companionUrl, {
        operation: 'open_folder',
        targetPath: dirId,
        openWith: 'finder',
      });
      setFeedback(res.summary);
      await loadCompanionDetails();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to open directory.');
    }
  };

  const copyCommand = async () => {
    await navigator.clipboard.writeText('cd companion && npm install && npm start');
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
  };

  const mergedApps = [
    ...APPROVED_APPLICATIONS.map((a) => ({
      id: a.id,
      label: a.label,
      macApp: a.macAppName,
      builtin: true,
    })),
    ...(companion.customApps || []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-emerald-500/15 pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">macOS Local Companion</h1>
          <p className="text-sm text-slate-400">
            Authenticated localhost bridge (127.0.0.1:4848) connecting Vercel/SPPY-OS to allowlisted Mac applications, controlled directories, and real hardware metrics.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleConnectionTest()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-emerald-500/25 text-xs font-medium text-emerald-300 hover:bg-emerald-500/10 self-start disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
          Test &amp; Reconnect
        </button>
      </div>

      {/* Cloud vs Local Mac Capabilities Distinction */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className={`${cardCls} p-4 flex items-start gap-3`}>
          <Cloud className="h-5 w-5 text-cyan-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold">Cloud Intelligence (Vercel / Server)</p>
            <p className="text-xs text-slate-400 mt-1">
              Runs speech intent interpretation, Gemini reasoning, DNS/TLS/IP network lookups, and Research briefings. Never touches your Mac files directly.
            </p>
          </div>
        </div>
        <div className={`${cardCls} p-4 flex items-start gap-3`}>
          <Laptop className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold">Local Mac Companion (127.0.0.1:4848)</p>
            <p className="text-xs text-slate-400 mt-1">
              Runs strictly on your MacBook with Bearer pairing auth and explicit automation gate. Executes allowlisted apps, confined folder/file actions, and native browser workflows.
            </p>
          </div>
        </div>
      </div>

      {/* Live Companion Summary Strip */}
      <div className={`${cardCls} p-5 grid grid-cols-2 md:grid-cols-4 gap-4`}>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-slate-500">Status</p>
          <p className="text-sm font-semibold mt-1">
            {companion.connected && companion.authenticated ? (
              <span className="text-emerald-400">Connected · Paired</span>
            ) : companion.connected ? (
              <span className="text-amber-400">Reachable · Token Needed</span>
            ) : (
              <span className="text-slate-400">Disconnected</span>
            )}
          </p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-slate-500">Companion Version</p>
          <p className="text-sm font-mono mt-1">
            {companion.version ? `v${companion.version}` : '—'}
          </p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-slate-500">Mac Host / OS</p>
          <p className="text-sm font-mono mt-1 truncate">
            {companion.hostname ? `${companion.hostname} (${companion.platform})` : 'Not connected'}
          </p>
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-slate-500">Last Successful Command</p>
          <p className="text-xs mt-1 truncate text-emerald-300">
            {lastSuccess ? `${lastSuccess.title} (${new Date(lastSuccess.timestamp).toLocaleTimeString()})` : 'None in session'}
          </p>
        </div>
      </div>

      {macMetrics && (
        <div className={`${cardCls} p-5 grid grid-cols-2 md:grid-cols-5 gap-3 text-xs`}>
          <div className={`${subCls} p-3`}>
            <p className="text-slate-400">Mac CPU</p>
            <p className="font-mono text-base font-semibold mt-0.5">{macMetrics.cpuLoadPercent}%</p>
          </div>
          <div className={`${subCls} p-3`}>
            <p className="text-slate-400">Mac RAM</p>
            <p className="font-mono text-base font-semibold mt-0.5">
              {macMetrics.memoryUsagePercent}% ({formatBytes(macMetrics.memoryUsedBytes)})
            </p>
          </div>
          <div className={`${subCls} p-3`}>
            <p className="text-slate-400">Storage Used</p>
            <p className="font-mono text-base font-semibold mt-0.5">
              {macMetrics.disk ? `${macMetrics.disk.usagePercent}%` : 'Unavailable'}
            </p>
          </div>
          <div className={`${subCls} p-3`}>
            <p className="text-slate-400">Battery</p>
            <p className="font-mono text-base font-semibold mt-0.5">
              {macMetrics.battery
                ? `${macMetrics.battery.percent}% (${macMetrics.battery.charging ? 'Charging' : 'Battery'})`
                : 'Desktop / AC'}
            </p>
          </div>
          <div className={`${subCls} p-3`}>
            <p className="text-slate-400">Network</p>
            <p className="font-mono text-base font-semibold mt-0.5 truncate">
              {macMetrics.network?.connected
                ? macMetrics.network.interfaces.map((i) => i.name).join(', ')
                : 'Offline'}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Pairing & Authorization */}
        <section className={`${cardCls} lg:col-span-6 p-6 space-y-5`}>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">Connection &amp; Pairing</h2>
            <span className="font-mono text-xs">
              {companion.connected && companion.authenticated ? (
                <span className="text-emerald-400">Paired ({companion.hostname})</span>
              ) : companion.connected ? (
                <span className="text-amber-400">Reachable · Token Required</span>
              ) : (
                <span className="text-slate-400">Offline</span>
              )}
            </span>
          </div>

          <form onSubmit={handlePair} className="space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Companion Endpoint</label>
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                className={`w-full rounded-lg px-3 py-2 text-xs font-mono border focus:outline-none focus:border-emerald-400 ${
                  isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
                }`}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Pairing Token / LOCAL_AGENT_SECRET (kept strictly in browser session memory)
              </label>
              <input
                type="password"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder={
                  hasCompanionToken()
                    ? 'Token loaded in memory (enter new token to replace)'
                    : 'Paste Pairing Token printed in companion terminal'
                }
                className={`w-full rounded-lg px-3 py-2 text-xs font-mono border focus:outline-none focus:border-emerald-400 ${
                  isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
                }`}
              />
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-emerald-500 text-[#05110B] text-xs font-semibold hover:bg-emerald-400 transition-colors"
              >
                {busy ? 'Connecting...' : 'Pair & Reconnect'}
              </button>
              {hasCompanionToken() && (
                <button
                  type="button"
                  onClick={() => void handleDisconnect()}
                  className="px-4 py-2 rounded-lg border border-rose-500/30 text-xs font-medium text-rose-300 hover:bg-rose-500/10"
                >
                  Revoke Session Token
                </button>
              )}
            </div>
          </form>

          {companion.lastError && (
            <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg p-3">
              {companion.lastError}
            </p>
          )}
          {feedback && (
            <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg p-3">
              {feedback}
            </p>
          )}

          {/* Automation Gate */}
          <div className={`${subCls} p-4 flex items-center justify-between gap-4`}>
            <div>
              <p className="text-sm font-medium">Desktop Automation Gate</p>
              <p className="text-xs text-slate-400 mt-0.5">
                {companion.automationEnabled
                  ? 'Approved apps, file routes, and browser workflows are active.'
                  : 'Locked by default until you explicitly enable control.'}
              </p>
            </div>
            <button
              type="button"
              disabled={!companion.connected || !companion.authenticated || busy}
              onClick={() => void handleToggleAutomation()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 whitespace-nowrap ${
                companion.automationEnabled
                  ? 'bg-rose-500/20 border border-rose-500/35 text-rose-300 hover:bg-rose-500/30'
                  : 'bg-emerald-500 text-[#05110B] hover:bg-emerald-400'
              }`}
            >
              {companion.automationEnabled ? (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  Disable Control
                </>
              ) : (
                <>
                  <Unlock className="h-3.5 w-3.5" />
                  Enable Control
                </>
              )}
            </button>
          </div>
        </section>

        {/* Terminal Startup & Mac Permissions */}
        <section className={`${cardCls} lg:col-span-6 p-6 space-y-5`}>
          <div>
            <h2 className="font-display text-lg font-semibold">Start on Your MacBook</h2>
            <p className="text-xs text-slate-400 mt-1">
              Run the companion locally in your Mac Terminal. It binds exclusively to 127.0.0.1 and never exposes a shell endpoint.
            </p>
          </div>

          <div className={`${subCls} p-3.5 flex items-center justify-between gap-3`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <Terminal className="h-4 w-4 text-emerald-400 shrink-0" />
              <code className="text-xs text-emerald-300 truncate">cd companion &amp;&amp; npm install &amp;&amp; npm start</code>
            </div>
            <button
              type="button"
              onClick={() => void copyCommand()}
              className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white shrink-0"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>{copiedCmd ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-400">
            Run from <code className="text-slate-300">/Users/safalpanta/Projects/SPPY</code> once synced with the repository. Supports HTTPS Private Network Access from Vercel.
          </p>

          <div className="space-y-2.5">
            <p className="text-xs font-medium text-slate-300">
              Available &amp; Required macOS Permissions:
            </p>
            <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
              {companion.permissions && companion.permissions.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pb-1">
                  {companion.permissions.map((p) => (
                    <div key={p.id} className={`${subCls} p-2.5`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium">{p.name}</span>
                        <span className="text-[10px] font-mono text-emerald-400">{p.status}</span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{p.note}</p>
                    </div>
                  ))}
                </div>
              )}
              {MACOS_PERMISSIONS.map((perm) => (
                <div key={perm.name} className={`${subCls} p-3 space-y-0.5`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-emerald-300">{perm.name}</span>
                    <span className="text-[11px] font-mono text-slate-500 truncate">{perm.path}</span>
                  </div>
                  <p className="text-xs text-slate-400">{perm.purpose}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Allowlisted Applications, Directories & Companion Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className={`${cardCls} lg:col-span-6 p-6 space-y-4`}>
          <h2 className="font-display text-lg font-semibold">Allowed macOS Applications</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {mergedApps.map((app) => (
              <div
                key={app.id}
                className={`${subCls} p-3 flex items-center justify-between gap-2`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium truncate">{app.label}</p>
                  <p className="text-[11px] text-slate-500 truncate">{app.macApp}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!companion.connected || !companion.authenticated || !companion.automationEnabled}
                    onClick={() => void handleTestLaunch(app.id)}
                    className="text-[11px] font-medium text-emerald-400 hover:text-emerald-300 disabled:opacity-30"
                  >
                    Launch
                  </button>
                  {!app.builtin && (
                    <button
                      type="button"
                      disabled={appBusy}
                      onClick={() => void handleRemoveCustomApp(app.id)}
                      title="Remove custom application"
                      className="text-rose-400 hover:text-rose-300 disabled:opacity-30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Add Custom macOS Application */}
          {companion.connected && companion.authenticated && (
            <form onSubmit={handleAddCustomApp} className="pt-3 border-t border-emerald-500/12 space-y-2.5">
              <p className="text-xs font-medium text-slate-300">Add Custom macOS Application</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={customAppLabel}
                  onChange={(e) => setCustomAppLabel(e.target.value)}
                  placeholder="Display name (e.g. Spotify)"
                  className={`rounded-lg px-3 py-2 text-xs border focus:outline-none focus:border-emerald-400 ${
                    isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
                  }`}
                />
                <input
                  type="text"
                  value={customMacApp}
                  onChange={(e) => setCustomMacApp(e.target.value)}
                  placeholder="Exact macOS app name (e.g. Spotify)"
                  className={`rounded-lg px-3 py-2 text-xs border focus:outline-none focus:border-emerald-400 ${
                    isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
                  }`}
                />
              </div>
              <button
                type="submit"
                disabled={appBusy || !customMacApp.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 text-[#05110B] text-xs font-semibold hover:bg-emerald-400 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Add to Allowlist
              </button>
            </form>
          )}

          {companion.authenticated && companion.approvedDirectories && companion.approvedDirectories.length > 0 && (
            <div className="pt-3 border-t border-emerald-500/12 space-y-2">
              <p className="text-xs font-medium text-slate-300">Approved File &amp; Folder Roots</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {companion.approvedDirectories.map((dir) => (
                  <div
                    key={dir.id}
                    className={`${subCls} p-2.5 flex items-center justify-between gap-2`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{dir.label}</p>
                      <p className="text-[11px] font-mono text-slate-500 truncate">{dir.path}</p>
                    </div>
                    <button
                      type="button"
                      disabled={!companion.automationEnabled || !dir.exists}
                      onClick={() => void handleOpenApprovedDir(dir.id)}
                      className="inline-flex items-center gap-1 text-[11px] text-cyan-400 hover:text-cyan-300 disabled:opacity-30 shrink-0"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Finder
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {companion.authenticated && companion.approvedProjects && companion.approvedProjects.length > 0 && (
            <div className="pt-3 border-t border-emerald-500/12 space-y-2">
              <p className="text-xs font-medium text-slate-300">Configured Project Directories</p>
              {companion.approvedProjects.map((proj) => (
                <div
                  key={proj.id}
                  className={`${subCls} p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{proj.label}</p>
                    <p className="text-[11px] font-mono text-slate-500 truncate">{proj.path}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={!companion.automationEnabled}
                      onClick={() => void handleOpenProject(proj.id, 'vscode')}
                      className="text-[11px] font-medium text-emerald-400 hover:text-emerald-300 disabled:opacity-30"
                    >
                      VS Code
                    </button>
                    <span className="text-slate-600">·</span>
                    <button
                      type="button"
                      disabled={!companion.automationEnabled}
                      onClick={() => void handleOpenProject(proj.id, 'finder')}
                      className="text-[11px] font-medium text-cyan-400 hover:text-cyan-300 disabled:opacity-30"
                    >
                      Finder
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className={`${cardCls} lg:col-span-6 p-6 space-y-4`}>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">Recent Automation Activity</h2>
            <Laptop className="h-4 w-4 text-emerald-400" />
          </div>
          {companionAudit.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              Pair and authenticate your Local Companion to inspect live macOS automation audit records.
            </p>
          ) : (
            <div className="divide-y divide-emerald-500/10 max-h-[380px] overflow-y-auto">
              {companionAudit.map((ev) => (
                <div key={ev.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2 min-w-0">
                    {ev.status === 'completed' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 mt-0.5 shrink-0" />
                    ) : ev.status === 'blocked' ? (
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-400 mt-0.5 shrink-0" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-rose-400 mt-0.5 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{ev.title}</p>
                      <p className="text-[11px] text-slate-400 truncate">{ev.detail}</p>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 shrink-0">
                    {new Date(ev.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
