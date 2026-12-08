import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Calendar,
  Check,
  Code2,
  Download,
  FolderGit2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Shield,
  Terminal,
  Timer,
  Trash2,
} from 'lucide-react';
import type {
  ActivityEvent,
  CompanionStatus,
  PersonalMode,
  SppyView,
  UserPreferences,
} from '../shared/types';
import { launchCompanionApp } from '../services/companionClient';
import { parseJsonResponse } from '../services/apiClient';

interface PersonalModesViewProps {
  activeMode: PersonalMode;
  onSelectMode: (mode: PersonalMode) => void;
  preferences: UserPreferences;
  companion: CompanionStatus;
  onAddActivity: (event: Omit<ActivityEvent, 'id' | 'timestamp'>) => void;
  onSwitchView: (view: SppyView) => void;
}

interface TaskItem {
  id: string;
  text: string;
  done: boolean;
}

interface ReminderItem {
  id: string;
  title: string;
  due: string;
  done: boolean;
}

const MODE_TABS: Array<{ id: PersonalMode; label: string; icon: typeof Code2 }> = [
  { id: 'developer', label: 'Developer', icon: Code2 },
  { id: 'cybersecurity', label: 'Cybersecurity', icon: Shield },
  { id: 'focus', label: 'Focus', icon: Timer },
  { id: 'research', label: 'Research', icon: BookOpen },
  { id: 'personal', label: 'Personal', icon: Calendar },
];

export function PersonalModesView({
  activeMode,
  onSelectMode,
  preferences,
  companion,
  onAddActivity,
  onSwitchView,
}: PersonalModesViewProps) {
  const isLight = preferences.theme === 'light';
  const cardCls = isLight
    ? 'bg-white border border-slate-200 rounded-xl'
    : 'bg-[#0E1412] border border-emerald-500/18 rounded-xl';
  const subCls = isLight
    ? 'bg-slate-50 border border-slate-200 rounded-lg'
    : 'bg-[#080C0A] border border-emerald-500/12 rounded-lg';

  const [launchNotice, setLaunchNotice] = useState<string | null>(null);

  // Developer scratchpad
  const [devScratchpad, setDevScratchpad] = useState(
    () => localStorage.getItem('sppy_os_dev_scratchpad_v1') || '',
  );
  useEffect(() => {
    localStorage.setItem('sppy_os_dev_scratchpad_v1', devScratchpad);
  }, [devScratchpad]);

  // Focus mode timer & tasks
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [tasks, setTasks] = useState<TaskItem[]>(() => {
    try {
      const raw = localStorage.getItem('sppy_os_focus_tasks_v1');
      return raw ? (JSON.parse(raw) as TaskItem[]) : [];
    } catch {
      return [];
    }
  });
  const [newTaskText, setNewTaskText] = useState('');

  useEffect(() => {
    localStorage.setItem('sppy_os_focus_tasks_v1', JSON.stringify(tasks));
  }, [tasks]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          onAddActivity({
            category: 'system',
            title: 'Focus Session Complete',
            detail: `Completed ${focusMinutes}-minute deep-work session.`,
            status: 'completed',
          });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [focusMinutes, onAddActivity, timerRunning]);

  // Research mode state
  const [researchQuery, setResearchQuery] = useState('');
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchResult, setResearchResult] = useState<{
    summary: string;
    keyPoints: string[];
    sources: Array<{ title: string; url: string }>;
    configured: boolean;
  } | null>(null);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [researchNotes, setResearchNotes] = useState(
    () => localStorage.getItem('sppy_os_research_notes_v1') || '',
  );
  useEffect(() => {
    localStorage.setItem('sppy_os_research_notes_v1', researchNotes);
  }, [researchNotes]);

  // Personal mode state
  const [personalNotes, setPersonalNotes] = useState(
    () => localStorage.getItem('sppy_os_personal_notes_v1') || '',
  );
  const [reminders, setReminders] = useState<ReminderItem[]>(() => {
    try {
      const raw = localStorage.getItem('sppy_os_personal_reminders_v1');
      return raw ? (JSON.parse(raw) as ReminderItem[]) : [];
    } catch {
      return [];
    }
  });
  const [reminderTitle, setReminderTitle] = useState('');
  const [reminderDue, setReminderDue] = useState('');

  useEffect(() => {
    localStorage.setItem('sppy_os_personal_notes_v1', personalNotes);
  }, [personalNotes]);

  useEffect(() => {
    localStorage.setItem('sppy_os_personal_reminders_v1', JSON.stringify(reminders));
  }, [reminders]);

  const handleCompanionAppLaunch = async (appId: string, label: string) => {
    setLaunchNotice(null);
    if (!companion.connected || !companion.authenticated || !companion.automationEnabled) {
      setLaunchNotice(
        `Local Companion must be running, paired, and enabled to launch ${label} on macOS.`,
      );
      return;
    }
    try {
      const res = await launchCompanionApp(preferences.companionUrl, appId);
      setLaunchNotice(res.summary);
      onAddActivity({
        category: 'launch',
        title: `Launched ${label}`,
        detail: res.summary,
        status: 'completed',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Failed to launch ${label}.`;
      setLaunchNotice(msg);
    }
  };

  const handleResearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!researchQuery.trim()) return;
    setResearchLoading(true);
    setResearchError(null);
    try {
      const res = await fetch('/api/research/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: researchQuery.trim() }),
      });
      const data = await parseJsonResponse<{
        summary: string;
        keyPoints: string[];
        sources: Array<{ title: string; url: string }>;
        configured: boolean;
      }>(res, 'Research request failed');
      setResearchResult(data);
    } catch (err) {
      setResearchError(err instanceof Error ? err.message : 'Research request failed.');
    } finally {
      setResearchLoading(false);
    }
  };

  const exportMarkdownNotes = () => {
    const blob = new Blob([researchNotes || '# SPPY-OS Research Notes\n'], {
      type: 'text/markdown',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sppy-os-research-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">Personal Operational Modes</h1>
          <p className="text-sm text-slate-400">
            Switch between specialized workspaces tailored for development, security, focus, and research.
          </p>
        </div>

        <div
          className={`inline-flex flex-wrap gap-1 p-1 rounded-lg border ${
            isLight ? 'bg-slate-100 border-slate-200' : 'bg-[#0E1412] border-emerald-500/18'
          }`}
        >
          {MODE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectMode(tab.id)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500 text-[#05110B]'
                    : isLight
                      ? 'text-slate-600 hover:text-slate-900'
                      : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* DEVELOPER MODE */}
      {activeMode === 'developer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className={`${cardCls} lg:col-span-5 p-6 space-y-4`}>
            <h2 className="font-display text-lg font-semibold">Development Workspace</h2>
            <p className="text-xs text-slate-400">
              Launch approved local developer tools via your Mac companion or jump directly to repositories.
            </p>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => void handleCompanionAppLaunch('vscode', 'VS Code')}
                className={`${subCls} w-full p-3.5 flex items-center justify-between hover:border-emerald-400/50 transition-colors text-left`}
              >
                <div>
                  <p className="text-sm font-medium">Open VS Code</p>
                  <p className="text-xs text-slate-400">Launch Visual Studio Code on macOS</p>
                </div>
                <Code2 className="h-4 w-4 text-emerald-400" />
              </button>
              <button
                type="button"
                onClick={() => void handleCompanionAppLaunch('terminal', 'Terminal')}
                className={`${subCls} w-full p-3.5 flex items-center justify-between hover:border-emerald-400/50 transition-colors text-left`}
              >
                <div>
                  <p className="text-sm font-medium">Open Terminal</p>
                  <p className="text-xs text-slate-400">Launch native macOS Terminal shell</p>
                </div>
                <Terminal className="h-4 w-4 text-emerald-400" />
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleCompanionAppLaunch('sppyntex_workspace', 'SPPyntex Project')
                }
                className={`${subCls} w-full p-3.5 flex items-center justify-between hover:border-emerald-400/50 transition-colors text-left`}
              >
                <div>
                  <p className="text-sm font-medium">Open SPPyntex Workspace</p>
                  <p className="text-xs text-slate-400">Configured local project directory</p>
                </div>
                <FolderGit2 className="h-4 w-4 text-cyan-400" />
              </button>
              <a
                href="https://github.com/safalpanta916-crypto"
                target="_blank"
                rel="noopener noreferrer"
                className={`${subCls} w-full p-3.5 flex items-center justify-between hover:border-emerald-400/50 transition-colors`}
              >
                <div>
                  <p className="text-sm font-medium">GitHub — Safal Panta</p>
                  <p className="text-xs text-slate-400">github.com/safalpanta916-crypto</p>
                </div>
                <ArrowUpRight className="h-4 w-4 text-emerald-400" />
              </a>
            </div>
            {launchNotice && (
              <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg p-3">
                {launchNotice}
              </p>
            )}
          </section>

          <section className={`${cardCls} lg:col-span-7 p-6 space-y-3`}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">Engineering Scratchpad</h2>
              <span className="text-xs text-slate-500">Saved locally</span>
            </div>
            <textarea
              value={devScratchpad}
              onChange={(e) => setDevScratchpad(e.target.value)}
              rows={12}
              placeholder="Store architecture notes, terminal commands, or API endpoint drafts..."
              className={`w-full rounded-lg p-4 font-mono text-xs leading-relaxed border focus:outline-none focus:border-emerald-400 ${
                isLight
                  ? 'bg-slate-50 border-slate-300 text-slate-900'
                  : 'bg-[#080C0A] border-emerald-500/20 text-emerald-50'
              }`}
            />
          </section>
        </div>
      )}

      {/* CYBERSECURITY MODE */}
      {activeMode === 'cybersecurity' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className={`${cardCls} lg:col-span-6 p-6 space-y-4`}>
            <h2 className="font-display text-lg font-semibold">SPPyntex Security Platforms</h2>
            <p className="text-xs text-slate-400">
              Authorized defensive labs, simulation environments, and personal diagnostic tools.
            </p>
            <div className="space-y-3">
              <a
                href="https://sppyntexsecurity.netlify.app/"
                target="_blank"
                rel="noopener noreferrer"
                className={`${subCls} p-4 flex items-center justify-between hover:border-emerald-400/50 transition-colors`}
              >
                <div>
                  <p className="text-sm font-semibold">SPPyntex Security</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    sppyntexsecurity.netlify.app · Defensive operations &amp; security workflows
                  </p>
                </div>
                <ArrowUpRight className="h-4 w-4 text-emerald-400 shrink-0" />
              </a>
              <a
                href="https://sppyntex.netlify.app/"
                target="_blank"
                rel="noopener noreferrer"
                className={`${subCls} p-4 flex items-center justify-between hover:border-cyan-400/50 transition-colors`}
              >
                <div>
                  <p className="text-sm font-semibold">Cyber Attack Simulator</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    sppyntex.netlify.app · Scenario analysis &amp; readiness simulation
                  </p>
                </div>
                <ArrowUpRight className="h-4 w-4 text-cyan-400 shrink-0" />
              </a>
            </div>
            <button
              type="button"
              onClick={() => onSwitchView('security')}
              className="w-full py-2.5 rounded-lg bg-emerald-500 text-[#05110B] font-semibold text-sm hover:bg-emerald-400 transition-colors"
            >
              Open Full Security Toolbox
            </button>
          </section>

          <section className={`${cardCls} lg:col-span-6 p-6 space-y-4`}>
            <h2 className="font-display text-lg font-semibold">Authorized Lab &amp; Reference Standards</h2>
            <div className="space-y-2.5 text-xs">
              <a
                href="https://owasp.org/www-project-top-ten/"
                target="_blank"
                rel="noopener noreferrer"
                className={`${subCls} p-3 flex items-center justify-between hover:border-emerald-400/40`}
              >
                <span>OWASP Top 10 Web Application Security Risks</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
              </a>
              <a
                href="https://attack.mitre.org/"
                target="_blank"
                rel="noopener noreferrer"
                className={`${subCls} p-3 flex items-center justify-between hover:border-emerald-400/40`}
              >
                <span>MITRE ATT&amp;CK Knowledge Base</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
              </a>
              <a
                href="https://nvd.nist.gov/"
                target="_blank"
                rel="noopener noreferrer"
                className={`${subCls} p-3 flex items-center justify-between hover:border-emerald-400/40`}
              >
                <span>NIST National Vulnerability Database (NVD)</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
              </a>
            </div>
            <p className="text-xs text-slate-400 border-t border-emerald-500/12 pt-3">
              Active diagnostics inside SPPY-OS are restricted to public targets with explicit operator confirmation and strictly block private or internal IP ranges.
            </p>
          </section>
        </div>
      )}

      {/* FOCUS MODE */}
      {activeMode === 'focus' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className={`${cardCls} lg:col-span-5 p-6 flex flex-col items-center justify-center text-center space-y-5`}>
            <p className="text-xs font-mono text-emerald-400">DEEP WORK TIMER</p>
            <p className="font-mono text-5xl font-semibold tabular-nums tracking-tight">
              {mm}:{ss}
            </p>
            <div className="flex items-center gap-2">
              {[15, 25, 45, 60].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setFocusMinutes(mins);
                    setSecondsLeft(mins * 60);
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-mono border ${
                    focusMinutes === mins
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                      : 'border-emerald-500/15 text-slate-400 hover:text-white'
                  }`}
                >
                  {mins}m
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setTimerRunning((r) => !r)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 text-[#05110B] font-semibold text-sm hover:bg-emerald-400 transition-colors"
              >
                {timerRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {timerRunning ? 'Pause' : 'Start Focus'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setSecondsLeft(focusMinutes * 60);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-emerald-500/20 text-sm text-slate-300 hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
                Reset
              </button>
            </div>
          </section>

          <section className={`${cardCls} lg:col-span-7 p-6 space-y-4`}>
            <h2 className="font-display text-lg font-semibold">Daily Priority Tasks</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTaskText.trim()) return;
                setTasks((prev) => [
                  ...prev,
                  { id: `t_${Date.now()}`, text: newTaskText.trim(), done: false },
                ]);
                setNewTaskText('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={newTaskText}
                onChange={(e) => setNewTaskText(e.target.value)}
                placeholder="Add a focused task..."
                className={`flex-1 rounded-lg px-3.5 py-2 text-sm border focus:outline-none focus:border-emerald-400 ${
                  isLight
                    ? 'bg-slate-50 border-slate-300 text-slate-900'
                    : 'bg-[#080C0A] border-emerald-500/20 text-white'
                }`}
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-[#05110B] text-sm font-semibold hover:bg-emerald-400"
              >
                <Plus className="h-4 w-4" />
                Add
              </button>
            </form>

            <div className="space-y-2 max-h-[260px] overflow-y-auto">
              {tasks.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">
                  No priority tasks queued yet.
                </p>
              ) : (
                tasks.map((task) => (
                  <div
                    key={task.id}
                    className={`${subCls} px-3.5 py-2.5 flex items-center justify-between gap-3`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setTasks((prev) =>
                          prev.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t)),
                        )
                      }
                      className="flex items-center gap-3 text-left flex-1 min-w-0"
                    >
                      <span
                        className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                          task.done
                            ? 'bg-emerald-500 border-emerald-500 text-[#05110B]'
                            : 'border-slate-500'
                        }`}
                      >
                        {task.done && <Check className="h-3 w-3" />}
                      </span>
                      <span
                        className={`text-sm truncate ${
                          task.done ? 'line-through text-slate-500' : ''
                        }`}
                      >
                        {task.text}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete task"
                      onClick={() => setTasks((prev) => prev.filter((t) => t.id !== task.id))}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* RESEARCH MODE */}
      {activeMode === 'research' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className={`${cardCls} lg:col-span-7 p-6 space-y-4`}>
            <h2 className="font-display text-lg font-semibold">Research Briefing Engine</h2>
            <form onSubmit={handleResearchSubmit} className="flex gap-2">
              <input
                type="text"
                value={researchQuery}
                onChange={(e) => setResearchQuery(e.target.value)}
                placeholder="Enter a technical or security topic to research..."
                className={`flex-1 rounded-lg px-3.5 py-2.5 text-sm border focus:outline-none focus:border-emerald-400 ${
                  isLight
                    ? 'bg-slate-50 border-slate-300 text-slate-900'
                    : 'bg-[#080C0A] border-emerald-500/20 text-white'
                }`}
              />
              <button
                type="submit"
                disabled={researchLoading}
                className="px-4 py-2.5 rounded-lg bg-emerald-500 text-[#05110B] text-sm font-semibold hover:bg-emerald-400 disabled:opacity-50"
              >
                {researchLoading ? 'Researching...' : 'Search'}
              </button>
            </form>

            {researchError && (
              <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg p-3">
                {researchError}
              </p>
            )}

            {researchResult && (
              <div className={`${subCls} p-4 space-y-3`}>
                <p className="text-sm leading-relaxed whitespace-pre-wrap">
                  {researchResult.summary}
                </p>
                {researchResult.sources.length > 0 && (
                  <div className="border-t border-emerald-500/15 pt-3 space-y-1.5">
                    <p className="text-xs font-medium text-emerald-400">Sources</p>
                    {researchResult.sources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 text-xs text-cyan-400 hover:underline truncate"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{src.title}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className={`${cardCls} lg:col-span-5 p-6 space-y-3`}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">Research Notes</h2>
              <button
                type="button"
                onClick={exportMarkdownNotes}
                className="inline-flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300"
              >
                <Download className="h-3.5 w-3.5" />
                Export .md
              </button>
            </div>
            <textarea
              value={researchNotes}
              onChange={(e) => setResearchNotes(e.target.value)}
              rows={12}
              placeholder="Capture findings, citations, and structured summaries..."
              className={`w-full rounded-lg p-3.5 text-sm border focus:outline-none focus:border-emerald-400 ${
                isLight
                  ? 'bg-slate-50 border-slate-300 text-slate-900'
                  : 'bg-[#080C0A] border-emerald-500/20 text-white'
              }`}
            />
          </section>
        </div>
      )}

      {/* PERSONAL MODE */}
      {activeMode === 'personal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className={`${cardCls} lg:col-span-6 p-6 space-y-4`}>
            <h2 className="font-display text-lg font-semibold">Reminders</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!reminderTitle.trim()) return;
                setReminders((prev) => [
                  ...prev,
                  {
                    id: `rem_${Date.now()}`,
                    title: reminderTitle.trim(),
                    due: reminderDue || 'Today',
                    done: false,
                  },
                ]);
                setReminderTitle('');
                setReminderDue('');
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-2"
            >
              <input
                type="text"
                value={reminderTitle}
                onChange={(e) => setReminderTitle(e.target.value)}
                placeholder="Reminder title..."
                className={`sm:col-span-2 rounded-lg px-3 py-2 text-sm border focus:outline-none focus:border-emerald-400 ${
                  isLight
                    ? 'bg-slate-50 border-slate-300 text-slate-900'
                    : 'bg-[#080C0A] border-emerald-500/20 text-white'
                }`}
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={reminderDue}
                  onChange={(e) => setReminderDue(e.target.value)}
                  placeholder="Time / Due"
                  className={`w-full rounded-lg px-3 py-2 text-sm border focus:outline-none focus:border-emerald-400 ${
                    isLight
                      ? 'bg-slate-50 border-slate-300 text-slate-900'
                      : 'bg-[#080C0A] border-emerald-500/20 text-white'
                  }`}
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-emerald-500 text-[#05110B] text-sm font-semibold hover:bg-emerald-400 shrink-0"
                >
                  Add
                </button>
              </div>
            </form>

            <div className="space-y-2 max-h-[260px] overflow-y-auto">
              {reminders.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">No reminders saved yet.</p>
              ) : (
                reminders.map((rem) => (
                  <div
                    key={rem.id}
                    className={`${subCls} px-3.5 py-2.5 flex items-center justify-between gap-3`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setReminders((prev) =>
                          prev.map((r) => (r.id === rem.id ? { ...r, done: !r.done } : r)),
                        )
                      }
                      className="flex items-center gap-3 text-left min-w-0 flex-1"
                    >
                      <span
                        className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                          rem.done
                            ? 'bg-emerald-500 border-emerald-500 text-[#05110B]'
                            : 'border-slate-500'
                        }`}
                      >
                        {rem.done && <Check className="h-3 w-3" />}
                      </span>
                      <div className="min-w-0">
                        <p className={`text-sm truncate ${rem.done ? 'line-through text-slate-500' : ''}`}>
                          {rem.title}
                        </p>
                        <p className="text-[11px] text-slate-400">{rem.due}</p>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label="Remove reminder"
                      onClick={() => setReminders((prev) => prev.filter((r) => r.id !== rem.id))}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className={`${cardCls} lg:col-span-6 p-6 space-y-3`}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">Personal Notes</h2>
              <span className="text-xs text-slate-500">Local storage</span>
            </div>
            <textarea
              value={personalNotes}
              onChange={(e) => setPersonalNotes(e.target.value)}
              rows={11}
              placeholder="Write personal memos, ideas, or daily logs..."
              className={`w-full rounded-lg p-3.5 text-sm border focus:outline-none focus:border-emerald-400 ${
                isLight
                  ? 'bg-slate-50 border-slate-300 text-slate-900'
                  : 'bg-[#080C0A] border-emerald-500/20 text-white'
              }`}
            />
          </section>
        </div>
      )}
    </div>
  );
}
