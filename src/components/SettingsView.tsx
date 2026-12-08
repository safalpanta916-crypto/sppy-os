import { useState } from 'react';
import {
  Check,
  Download,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { APPROVED_APPLICATIONS, OWNER_CREDITS } from '../shared/ecosystem';
import type {
  ConversationEntry,
  IntelligenceStatus,
  PreferredBrowser,
  UserPreferences,
} from '../shared/types';
import { VoiceSettingsPanel } from './VoiceSettingsPanel';

interface SettingsViewProps {
  preferences: UserPreferences;
  intelligenceStatus: IntelligenceStatus;
  conversation: ConversationEntry[];
  onUpdatePreferences: (next: UserPreferences) => void;
  onClearHistory: () => void;
  onResetSystem: () => void;
}

export function SettingsView({
  preferences,
  intelligenceStatus,
  conversation,
  onUpdatePreferences,
  onClearHistory,
  onResetSystem,
}: SettingsViewProps) {
  const isLight = preferences.theme === 'light';
  const cardCls = isLight
    ? 'bg-white border border-slate-200 rounded-xl'
    : 'bg-[#0E1412] border border-emerald-500/18 rounded-xl';
  const subCls = isLight
    ? 'bg-slate-50 border border-slate-200 rounded-lg'
    : 'bg-[#080C0A] border border-emerald-500/12 rounded-lg';

  const [confirmReset, setConfirmReset] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const update = (patch: Partial<UserPreferences>) => {
    onUpdatePreferences({ ...preferences, ...patch });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1400);
  };

  const toggleApp = (appId: string) => {
    const exists = preferences.launcherApps.includes(appId);
    const next = exists
      ? preferences.launcherApps.filter((id) => id !== appId)
      : [...preferences.launcherApps, appId];
    update({ launcherApps: next });
  };

  const exportHistory = () => {
    const blob = new Blob([JSON.stringify(conversation, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sppy-os-transcript-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b border-emerald-500/15 pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">Settings &amp; System Identity</h1>
          <p className="text-sm text-slate-400">
            Configure operator identity, voice synthesis, launcher allowlist, privacy controls, and ownership details.
          </p>
        </div>
        {savedToast && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
            <Check className="h-3.5 w-3.5" />
            Preferences saved
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Identity & Personalization */}
        <section className={`${cardCls} p-6 space-y-4`}>
          <h2 className="font-display text-lg font-semibold">Identity &amp; Interface</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Operator Name</label>
              <input
                type="text"
                value={preferences.operatorName}
                onChange={(e) => update({ operatorName: e.target.value })}
                className={`w-full rounded-lg px-3 py-2 text-sm border focus:outline-none focus:border-emerald-400 ${
                  isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
                }`}
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Assistant Name</label>
              <input
                type="text"
                value={preferences.assistantName}
                onChange={(e) => update({ assistantName: e.target.value })}
                className={`w-full rounded-lg px-3 py-2 text-sm border focus:outline-none focus:border-emerald-400 ${
                  isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
                }`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Preferred Browser</label>
              <select
                value={preferences.preferredBrowser}
                onChange={(e) => update({ preferredBrowser: e.target.value as PreferredBrowser })}
                className={`w-full rounded-lg px-3 py-2 text-sm border focus:outline-none focus:border-emerald-400 ${
                  isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
                }`}
              >
                <option value="safari">Safari</option>
                <option value="chrome">Google Chrome</option>
                <option value="arc">Arc</option>
                <option value="brave">Brave</option>
                <option value="firefox">Firefox</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Interface Theme</label>
              <select
                value={preferences.theme}
                onChange={(e) => update({ theme: e.target.value as 'dark' | 'light' })}
                className={`w-full rounded-lg px-3 py-2 text-sm border focus:outline-none focus:border-emerald-400 ${
                  isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
                }`}
              >
                <option value="dark">Cyberdeck Dark</option>
                <option value="light">Clean Daylight</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={preferences.greetingEnabled}
              onChange={(e) => update({ greetingEnabled: e.target.checked })}
              className="accent-emerald-500"
            />
            <span>Show personalized time-of-day greeting on the Command Deck</span>
          </label>
        </section>

        {/* Dedicated Voice Settings Section */}
        <VoiceSettingsPanel
          preferences={preferences}
          onUpdatePreferences={onUpdatePreferences}
        />

        {/* Launcher Allowlist & Automation Safety */}
        <section className={`${cardCls} p-6 space-y-4`}>
          <h2 className="font-display text-lg font-semibold">Application Launcher &amp; Automation</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {APPROVED_APPLICATIONS.map((app) => {
              const enabled = preferences.launcherApps.includes(app.id);
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => toggleApp(app.id)}
                  className={`px-3 py-2 rounded-lg border text-left text-xs flex items-center justify-between ${
                    enabled
                      ? 'bg-emerald-500/12 border-emerald-400 text-emerald-200'
                      : isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-600'
                        : 'bg-[#080C0A] border-emerald-500/15 text-slate-400'
                  }`}
                >
                  <span>{app.label}</span>
                  {enabled && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                </button>
              );
            })}
          </div>
          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer pt-2">
            <input
              type="checkbox"
              checked={preferences.requireConfirmationForAutomation}
              onChange={(e) => update({ requireConfirmationForAutomation: e.target.checked })}
              className="accent-emerald-500"
            />
            <span>Require explicit confirmation before launching macOS apps or browser workflows</span>
          </label>
        </section>

        {/* Core Engine Status & Privacy */}
        <section className={`${cardCls} p-6 space-y-4`}>
          <h2 className="font-display text-lg font-semibold">Core Engine &amp; Privacy Controls</h2>

          <div className={`${subCls} p-4 space-y-1.5 text-xs`}>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Server Engine Status</span>
              <span
                className={`font-mono font-medium ${
                  intelligenceStatus.configured ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {intelligenceStatus.configured ? 'Connected' : 'Unconfigured'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Provider</span>
              <span className="font-mono">{intelligenceStatus.provider}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Active Model</span>
              <span className="font-mono">{intelligenceStatus.model}</span>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.saveConversationHistory}
              onChange={(e) => update({ saveConversationHistory: e.target.checked })}
              className="accent-emerald-500"
            />
            <span>Persist conversation transcripts locally in this browser</span>
          </label>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={exportHistory}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-500/25 text-xs font-medium text-emerald-300 hover:bg-emerald-500/10"
            >
              <Download className="h-3.5 w-3.5" />
              Export Transcript
            </button>
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-500/30 text-xs font-medium text-amber-300 hover:bg-amber-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear History
            </button>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-500/30 text-xs font-medium text-rose-300 hover:bg-rose-500/10"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                System Reset
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    onResetSystem();
                  }}
                  className="px-3.5 py-2 rounded-lg bg-rose-500 text-white text-xs font-semibold hover:bg-rose-400"
                >
                  Confirm Full Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-2 text-xs text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* About & Ownership Credits */}
      <section className={`${cardCls} p-6`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src={OWNER_CREDITS.assets.logoPath}
              alt="SPPyntex official logo"
              className="h-12 w-12 rounded-lg object-cover border border-emerald-500/20"
              referrerPolicy="no-referrer"
            />
            <div>
              <h2 className="font-display text-base font-semibold">About SPPY-OS</h2>
              <p className="text-xs text-slate-400 mt-0.5">{OWNER_CREDITS.creditLine}</p>
            </div>
          </div>
          <img
            src={OWNER_CREDITS.assets.founderPhotoPath}
            alt="Safal Panta"
            className="h-12 w-12 rounded-lg object-cover object-top border border-emerald-500/20"
            referrerPolicy="no-referrer"
          />
        </div>
      </section>
    </div>
  );
}
