import { useState } from 'react';
import { ArrowRight, Check, ChevronLeft, Mic, Monitor, ShieldCheck } from 'lucide-react';
import { APPROVED_APPLICATIONS, OWNER_CREDITS } from '../shared/ecosystem';
import type { PreferredBrowser, UserPreferences } from '../shared/types';
import { probeCompanion, setCompanionTokenInMemory } from '../services/companionClient';

interface OnboardingSequenceProps {
  initialPreferences: UserPreferences;
  onComplete: (prefs: UserPreferences) => void;
}

const BROWSER_OPTIONS: Array<{ id: PreferredBrowser; label: string; note: string }> = [
  { id: 'safari', label: 'Safari', note: 'Native macOS speed & energy efficiency' },
  { id: 'chrome', label: 'Google Chrome', note: 'Full developer & extension compatibility' },
  { id: 'arc', label: 'Arc', note: 'Structured spaces & modern command bar' },
  { id: 'brave', label: 'Brave', note: 'Privacy-hardened Chromium browser' },
  { id: 'firefox', label: 'Firefox', note: 'Independent Gecko engine' },
];

export function OnboardingSequence({
  initialPreferences,
  onComplete,
}: OnboardingSequenceProps) {
  const [step, setStep] = useState<number>(0);
  const [operatorName, setOperatorName] = useState(initialPreferences.operatorName || 'Safal');
  const [assistantName, setAssistantName] = useState(initialPreferences.assistantName || 'Jarvis');
  const [preferredBrowser, setPreferredBrowser] = useState<PreferredBrowser>(
    initialPreferences.preferredBrowser || 'safari',
  );
  const [launcherApps, setLauncherApps] = useState<string[]>(initialPreferences.launcherApps);
  const [voiceEnabled, setVoiceEnabled] = useState(initialPreferences.voiceEnabled);
  const [companionUrl, setCompanionUrl] = useState(initialPreferences.companionUrl);
  const [pairingToken, setPairingToken] = useState('');
  const [probeMessage, setProbeMessage] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);

  const toggleApp = (id: string) => {
    setLauncherApps((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleTestCompanion = async () => {
    setProbing(true);
    setProbeMessage(null);
    if (pairingToken.trim()) {
      setCompanionTokenInMemory(pairingToken.trim());
    }
    const status = await probeCompanion(companionUrl);
    if (status.connected && status.authenticated) {
      setProbeMessage(`Connected and authenticated with ${status.hostname || 'local Mac'}.`);
    } else if (status.connected) {
      setProbeMessage(
        'Local companion detected on this machine. Enter the pairing token from your terminal to authenticate.',
      );
    } else {
      setProbeMessage(
        'Local companion is not currently running. You can finish initialization now and connect it later from the Local Companion view.',
      );
    }
    setProbing(false);
  };

  const finishSetup = () => {
    if (pairingToken.trim()) {
      setCompanionTokenInMemory(pairingToken.trim());
    }
    onComplete({
      ...initialPreferences,
      initialized: true,
      operatorName: operatorName.trim() || 'Safal',
      assistantName: assistantName.trim() || 'Jarvis',
      preferredBrowser,
      launcherApps: launcherApps.length > 0 ? launcherApps : ['safari', 'vscode', 'terminal'],
      voiceEnabled,
      companionUrl: companionUrl.trim() || 'http://127.0.0.1:4848',
    });
  };

  return (
    <div className="min-h-screen bg-[#060908] text-[#ECFDF5] flex flex-col justify-between p-6 md:p-10">
      <div className="max-w-3xl w-full mx-auto flex items-center justify-between border-b border-emerald-500/15 pb-5">
        <div className="flex items-center gap-3.5">
          <img
            src={OWNER_CREDITS.assets.logoPath}
            alt="SPPyntex official logo"
            className="h-10 w-10 rounded-lg object-cover border border-emerald-500/20"
            referrerPolicy="no-referrer"
          />
          <div>
            <p className="font-display text-base font-semibold tracking-tight text-emerald-50">
              SPPY-OS
            </p>
            <p className="text-xs text-slate-400">System Initialization · SPPyntex</p>
          </div>
        </div>
        <span className="font-mono text-xs text-emerald-400 tabular-nums">
          Step {step + 1} of 6
        </span>
      </div>

      <main className="max-w-2xl w-full mx-auto my-10">
        {step === 0 && (
          <div className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-mono text-emerald-400 tracking-wide">
                SYSTEM INITIALIZATION
              </p>
              <h1 className="font-display text-3xl md:text-4xl font-semibold text-white">
                Welcome to SPPY-OS.
              </h1>
              <p className="text-base text-slate-300 leading-relaxed">
                Let&apos;s configure your personal command environment. First, what should I call you?
              </p>
            </div>
            <div className="space-y-2">
              <label htmlFor="operator-name" className="block text-sm font-medium text-slate-300">
                Operator Name
              </label>
              <input
                id="operator-name"
                type="text"
                value={operatorName}
                onChange={(e) => setOperatorName(e.target.value)}
                placeholder="Safal"
                className="w-full rounded-lg bg-[#0E1412] border border-emerald-500/25 px-4 py-3 text-base text-white focus:outline-none focus:border-emerald-400"
              />
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-mono text-emerald-400 tracking-wide">
                VOICE INTERFACE IDENTITY
              </p>
              <h2 className="font-display text-2xl md:text-3xl font-semibold text-white">
                What should I call your assistant?
              </h2>
              <p className="text-sm text-slate-400">
                This sets the conversational identity and voice wake address for your personal intelligence interface.
              </p>
            </div>
            <div className="space-y-2">
              <label htmlFor="assistant-name" className="block text-sm font-medium text-slate-300">
                Assistant Identity
              </label>
              <input
                id="assistant-name"
                type="text"
                value={assistantName}
                onChange={(e) => setAssistantName(e.target.value)}
                placeholder="Jarvis"
                className="w-full rounded-lg bg-[#0E1412] border border-emerald-500/25 px-4 py-3 text-base text-white focus:outline-none focus:border-emerald-400"
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-mono text-emerald-400 tracking-wide">
                BROWSER ROUTING
              </p>
              <h2 className="font-display text-2xl md:text-3xl font-semibold text-white">
                Which browser do you prefer?
              </h2>
              <p className="text-sm text-slate-400">
                Used by the Local Companion when opening YouTube searches, web queries, and SPPyntex portals.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {BROWSER_OPTIONS.map((browser) => {
                const selected = preferredBrowser === browser.id;
                return (
                  <button
                    key={browser.id}
                    type="button"
                    onClick={() => setPreferredBrowser(browser.id)}
                    className={`text-left p-4 rounded-lg border transition-colors ${
                      selected
                        ? 'bg-emerald-500/12 border-emerald-400 text-white'
                        : 'bg-[#0E1412] border-emerald-500/15 text-slate-300 hover:border-emerald-500/35'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm">{browser.label}</span>
                      {selected && <Check className="h-4 w-4 text-emerald-400" />}
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{browser.note}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-mono text-emerald-400 tracking-wide">
                APPLICATION ALLOWLIST
              </p>
              <h2 className="font-display text-2xl md:text-3xl font-semibold text-white">
                Which applications should appear in your launcher?
              </h2>
              <p className="text-sm text-slate-400">
                Only approved applications from this registry can be triggered on macOS.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {APPROVED_APPLICATIONS.map((app) => {
                const active = launcherApps.includes(app.id);
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => toggleApp(app.id)}
                    className={`text-left p-3.5 rounded-lg border transition-colors ${
                      active
                        ? 'bg-emerald-500/12 border-emerald-400 text-white'
                        : 'bg-[#0E1412] border-emerald-500/15 text-slate-300 hover:border-emerald-500/35'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm">{app.label}</span>
                      {active && <Check className="h-4 w-4 text-emerald-400" />}
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{app.description}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-mono text-emerald-400 tracking-wide">
                SPEECH INTERFACE
              </p>
              <h2 className="font-display text-2xl md:text-3xl font-semibold text-white">
                Would you like voice interaction enabled?
              </h2>
              <p className="text-sm text-slate-400">
                Allows {assistantName || 'Jarvis'} to listen through your microphone when triggered and speak responses aloud. Text fallback always remains active.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setVoiceEnabled(true)}
                className={`p-5 rounded-lg border text-left transition-colors ${
                  voiceEnabled
                    ? 'bg-emerald-500/12 border-emerald-400 text-white'
                    : 'bg-[#0E1412] border-emerald-500/15 text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5 font-medium">
                  <Mic className="h-4 w-4 text-emerald-400" />
                  <span>Enable Voice Interface</span>
                </div>
                <p className="text-xs text-slate-400 mt-2">
                  Speech-to-text command capture with spoken synthesis responses.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setVoiceEnabled(false)}
                className={`p-5 rounded-lg border text-left transition-colors ${
                  !voiceEnabled
                    ? 'bg-emerald-500/12 border-emerald-400 text-white'
                    : 'bg-[#0E1412] border-emerald-500/15 text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2.5 font-medium">
                  <ShieldCheck className="h-4 w-4 text-cyan-400" />
                  <span>Text-Only Mode</span>
                </div>
                <p className="text-xs text-slate-400 mt-2">
                  Silent command entry without microphone or spoken output.
                </p>
              </button>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-mono text-emerald-400 tracking-wide">
                MACOS DESKTOP AUTOMATION
              </p>
              <h2 className="font-display text-2xl md:text-3xl font-semibold text-white">
                Would you like to connect your local Mac companion?
              </h2>
              <p className="text-sm text-slate-400">
                A hosted website cannot directly control macOS apps. Run the SPPY-OS Local Companion on your Mac (`cd companion && npm start`) to enable native launching and browser automation.
              </p>
            </div>

            <div className="space-y-4 bg-[#0E1412] border border-emerald-500/20 rounded-lg p-5">
              <div className="space-y-1.5">
                <label htmlFor="companion-url" className="block text-xs font-medium text-slate-300">
                  Local Companion Address
                </label>
                <input
                  id="companion-url"
                  type="url"
                  value={companionUrl}
                  onChange={(e) => setCompanionUrl(e.target.value)}
                  className="w-full rounded-md bg-[#060908] border border-emerald-500/20 px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="companion-token" className="block text-xs font-medium text-slate-300">
                  Pairing Token (optional during setup)
                </label>
                <input
                  id="companion-token"
                  type="password"
                  value={pairingToken}
                  onChange={(e) => setPairingToken(e.target.value)}
                  placeholder="Paste token shown in companion terminal"
                  className="w-full rounded-md bg-[#060908] border border-emerald-500/20 px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleTestCompanion}
                  disabled={probing}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 transition-colors disabled:opacity-50"
                >
                  <Monitor className="h-3.5 w-3.5" />
                  {probing ? 'Checking Connection...' : 'Test Local Connection'}
                </button>
              </div>

              {probeMessage && (
                <p className="text-xs text-slate-300 border-t border-emerald-500/15 pt-3">
                  {probeMessage}
                </p>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between mt-10 pt-6 border-t border-emerald-500/15">
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm text-slate-400 hover:text-white disabled:opacity-30 transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
            Back
          </button>

          {step < 5 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 text-[#05110B] font-semibold text-sm hover:bg-emerald-400 transition-colors"
            >
              Continue
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={finishSetup}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 text-[#05110B] font-semibold text-sm hover:bg-emerald-400 transition-colors"
            >
              Enter SPPY-OS
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </main>

      <footer className="max-w-3xl w-full mx-auto text-center text-xs text-slate-500 border-t border-emerald-500/10 pt-5">
        {OWNER_CREDITS.creditLine}
      </footer>
    </div>
  );
}
