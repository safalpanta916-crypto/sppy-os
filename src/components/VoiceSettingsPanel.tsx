import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Square,
  Volume2,
} from 'lucide-react';
import type { UserPreferences } from '../shared/types';
import {
  getVerifiedSystemVoices,
  resolvePreferredVoice,
  speakText,
  type VerifiedSystemVoice,
} from '../services/voiceEngine';

interface VoiceSettingsPanelProps {
  preferences: UserPreferences;
  onUpdatePreferences: (next: UserPreferences) => void;
}

export function VoiceSettingsPanel({
  preferences,
  onUpdatePreferences,
}: VoiceSettingsPanelProps) {
  const isLight = preferences.theme === 'light';
  const cardCls = isLight
    ? 'bg-white border border-slate-200 rounded-xl'
    : 'bg-[#0E1412] border border-emerald-500/18 rounded-xl';
  const subCls = isLight
    ? 'bg-slate-50 border border-slate-200 rounded-lg'
    : 'bg-[#080C0A] border border-emerald-500/12 rounded-lg';

  const [voices, setVoices] = useState<VerifiedSystemVoice[]>(() => getVerifiedSystemVoices());
  const [draftEnabled, setDraftEnabled] = useState(preferences.voiceEnabled);
  const [draftVoiceName, setDraftVoiceName] = useState(preferences.voiceName);
  const [draftRate, setDraftRate] = useState(preferences.voiceRate);
  const [draftPitch, setDraftPitch] = useState(preferences.voicePitch || 1.0);
  const [draftGender, setDraftGender] = useState<'all' | 'female' | 'male'>(
    preferences.voiceGenderPreference || 'all',
  );
  const [englishOnly, setEnglishOnly] = useState(true);
  const [previewText, setPreviewText] = useState(
    () =>
      `Hello ${preferences.operatorName}. ${preferences.assistantName} is ready with smooth, natural voice output.`,
  );
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const refreshVoices = useCallback(() => {
    setVoices(getVerifiedSystemVoices());
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    refreshVoices();
    const synth = window.speechSynthesis;
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', refreshVoices);
    }
    // Some browsers populate voices slightly after mount
    const t = setTimeout(refreshVoices, 300);
    return () => {
      clearTimeout(t);
      if (typeof synth.removeEventListener === 'function') {
        synth.removeEventListener('voiceschanged', refreshVoices);
      }
      synth.cancel();
    };
  }, [refreshVoices]);

  useEffect(() => {
    setDraftEnabled(preferences.voiceEnabled);
    setDraftVoiceName(preferences.voiceName);
    setDraftRate(preferences.voiceRate);
    setDraftPitch(preferences.voicePitch || 1.0);
    setDraftGender(preferences.voiceGenderPreference || 'all');
  }, [
    preferences.voiceEnabled,
    preferences.voiceGenderPreference,
    preferences.voiceName,
    preferences.voicePitch,
    preferences.voiceRate,
  ]);

  const speechSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const filteredVoices = useMemo(() => {
    return voices.filter((v) => {
      if (englishOnly && !v.lang.toLowerCase().startsWith('en')) return false;
      if (draftGender !== 'all' && v.gender !== draftGender) return false;
      return true;
    });
  }, [draftGender, englishOnly, voices]);

  const resolvedActive = useMemo(
    () =>
      resolvePreferredVoice({
        voiceName: draftVoiceName,
        voiceGenderPreference: draftGender,
      }),
    [draftGender, draftVoiceName, voices],
  );

  const previewSpecificVoice = (targetVoiceName: string) => {
    if (!speechSupported) return;
    if (previewingVoice === targetVoiceName) {
      window.speechSynthesis.cancel();
      setPreviewingVoice(null);
      return;
    }

    speakText(
      previewText,
      {
        voiceEnabled: true,
        voiceName: targetVoiceName,
        voiceRate: draftRate,
        voicePitch: draftPitch,
        voiceGenderPreference: draftGender,
      },
      {
        onStart: () => setPreviewingVoice(targetVoiceName),
        onEnd: () => setPreviewingVoice(null),
        onError: () => setPreviewingVoice(null),
      },
      targetVoiceName,
    );
  };

  const stopPreview = () => {
    if (speechSupported) {
      window.speechSynthesis.cancel();
    }
    setPreviewingVoice(null);
  };

  const handleSave = () => {
    onUpdatePreferences({
      ...preferences,
      voiceEnabled: draftEnabled,
      voiceName: draftVoiceName,
      voiceRate: draftRate,
      voicePitch: draftPitch,
      voiceGenderPreference: draftGender,
    });
    const chosenLabel = draftVoiceName || `Auto (${resolvedActive?.name || 'System Default'})`;
    setSavedBanner(`Saved preferred voice: ${chosenLabel}. All ${preferences.assistantName} responses will now use this voice.`);
    setTimeout(() => setSavedBanner(null), 4000);
  };

  const handleRestoreDefault = () => {
    stopPreview();
    setDraftEnabled(true);
    setDraftVoiceName('');
    setDraftRate(1.0);
    setDraftPitch(1.0);
    setDraftGender('all');
    onUpdatePreferences({
      ...preferences,
      voiceEnabled: true,
      voiceName: '',
      voiceRate: 1.0,
      voicePitch: 1.0,
      voiceGenderPreference: 'all',
    });
    setSavedBanner('Restored default automatic natural voice selection.');
    setTimeout(() => setSavedBanner(null), 3500);
  };

  const isDirty =
    draftEnabled !== preferences.voiceEnabled ||
    draftVoiceName !== preferences.voiceName ||
    draftRate !== preferences.voiceRate ||
    draftPitch !== (preferences.voicePitch || 1.0) ||
    draftGender !== (preferences.voiceGenderPreference || 'all');

  return (
    <section id="voice-settings" className={`${cardCls} p-6 space-y-5 lg:col-span-2`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-emerald-500/12 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Volume2 className="h-5 w-5 text-emerald-400" />
            <h2 className="font-display text-lg font-semibold">Voice Settings</h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Engine: <span className="font-mono text-emerald-400">Browser Web Speech API</span>
            <span aria-hidden="true"> · </span>
            Verified Voices Available:{' '}
            <span className="font-mono tabular-nums">{voices.length}</span>
            {resolvedActive && (
              <>
                <span aria-hidden="true"> · </span>
                Active Profile: <span className="font-mono text-cyan-400">{resolvedActive.name}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={refreshVoices}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/20 text-xs font-medium text-slate-300 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reload Voices
          </button>
          <button
            type="button"
            onClick={handleRestoreDefault}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/20 text-xs font-medium text-slate-300 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restore Default
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-[#05110B] text-xs font-semibold hover:bg-emerald-400 transition-colors"
          >
            <Save className="h-3.5 w-3.5" />
            {isDirty ? 'Save Preferred Voice' : 'Save Voice Settings'}
          </button>
        </div>
      </div>

      {savedBanner && (
        <div className="rounded-lg px-4 py-2.5 bg-emerald-500/12 border border-emerald-500/35 text-xs text-emerald-300 flex items-center gap-2">
          <Check className="h-4 w-4 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}

      {!speechSupported ? (
        <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg p-4">
          Browser speech synthesis (`window.speechSynthesis`) is unavailable in this browser environment.
        </p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Controls (Enable, Gender, Speed, Pitch, Preview Phrase) */}
          <div className="lg:col-span-5 space-y-4">
            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={draftEnabled}
                onChange={(e) => setDraftEnabled(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Enable spoken responses for {preferences.assistantName}</span>
            </label>

            <div className="space-y-2">
              <span className="block text-xs text-slate-400">Voice Gender Filter</span>
              <div
                className={`inline-flex p-1 rounded-lg border ${
                  isLight ? 'bg-slate-100 border-slate-200' : 'bg-[#080C0A] border-emerald-500/15'
                }`}
              >
                {(
                  [
                    { id: 'all', label: 'All Verified' },
                    { id: 'female', label: 'Female' },
                    { id: 'male', label: 'Male' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDraftGender(opt.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      draftGender === opt.id
                        ? 'bg-emerald-500 text-[#05110B]'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={englishOnly}
                onChange={(e) => setEnglishOnly(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Show clear English voices only (`en-*`)</span>
            </label>

            <div>
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>Speech Speed</span>
                <span className="font-mono tabular-nums">{draftRate.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.7"
                max="1.4"
                step="0.05"
                value={draftRate}
                onChange={(e) => setDraftRate(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>Voice Pitch</span>
                <span className="font-mono tabular-nums">{draftPitch.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0.75"
                max="1.35"
                step="0.02"
                value={draftPitch}
                onChange={(e) => setDraftPitch(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="voice-preview-text" className="block text-xs text-slate-400">
                Preview Phrase
              </label>
              <textarea
                id="voice-preview-text"
                rows={2}
                value={previewText}
                onChange={(e) => setPreviewText(e.target.value)}
                className={`w-full rounded-lg p-2.5 text-xs border focus:outline-none focus:border-emerald-400 ${
                  isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
                }`}
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => previewSpecificVoice(draftVoiceName || resolvedActive?.name || '')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
                >
                  <Play className="h-3.5 w-3.5" />
                  Preview Selected Voice
                </button>
                {previewingVoice !== null && (
                  <button
                    type="button"
                    onClick={stopPreview}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-amber-500/35 text-xs text-amber-300"
                  >
                    <Square className="h-3 w-3" />
                    Stop
                  </button>
                )}
              </div>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed border-t border-emerald-500/12 pt-3">
              Tip for macOS: To unlock Apple&apos;s Siri-quality Enhanced voices (such as Ava, Allison, Samantha Enhanced, or Daniel Enhanced) inside Safari and Chrome, download them in macOS{' '}
              <strong className="text-slate-300 font-medium">
                System Settings → Accessibility → Spoken Content → System Voice
              </strong>
              , then click Reload Voices.
            </p>
          </div>

          {/* Right: Verified System Voices Selector with inline Preview */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                Verified System Voices ({filteredVoices.length})
              </span>
              <button
                type="button"
                onClick={() => setDraftVoiceName('')}
                className={`text-xs px-2.5 py-1 rounded border transition-colors ${
                  draftVoiceName === ''
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'border-emerald-500/15 text-slate-400 hover:text-white'
                }`}
              >
                Auto (Best Natural Voice)
              </button>
            </div>

            <div className={`${subCls} p-2 max-h-[340px] overflow-y-auto space-y-1.5`}>
              {filteredVoices.length === 0 ? (
                <p className="text-xs text-slate-400 p-6 text-center">
                  No verified voices match the active filter. Try switching Voice Gender Filter to All Verified or unchecking English-only.
                </p>
              ) : (
                filteredVoices.map((item) => {
                  const isSelected = draftVoiceName === item.name;
                  const isPlayingThis = previewingVoice === item.name;
                  return (
                    <div
                      key={`${item.name}-${item.lang}`}
                      className={`p-3 rounded-lg border flex items-center justify-between gap-3 transition-colors ${
                        isSelected
                          ? 'bg-emerald-500/15 border-emerald-400'
                          : isLight
                            ? 'bg-white border-slate-200 hover:border-emerald-400'
                            : 'bg-[#0E1412] border-emerald-500/12 hover:border-emerald-500/35'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setDraftVoiceName(item.name)}
                        className="text-left flex-1 min-w-0"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium truncate">{item.name}</span>
                          {isSelected && <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                          <span className="font-mono">{item.lang}</span>
                          <span aria-hidden="true"> · </span>
                          <span
                            className={
                              item.qualityTag === 'Natural / Enhanced'
                                ? 'text-emerald-400'
                                : 'text-slate-400'
                            }
                          >
                            {item.qualityTag}
                          </span>
                          {item.gender !== 'unspecified' && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="capitalize">{item.gender}</span>
                            </>
                          )}
                          <span aria-hidden="true"> · </span>
                          <span>{item.localService ? 'Local OS' : 'Network'}</span>
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => previewSpecificVoice(item.name)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border shrink-0 transition-colors ${
                          isPlayingThis
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            : 'border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/15'
                        }`}
                      >
                        {isPlayingThis ? (
                          <>
                            <Square className="h-3 w-3" />
                            Stop
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3" />
                            Preview
                          </>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
