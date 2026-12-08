import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AppWindow,
  ArrowDown,
  ArrowUpRight,
  Battery,
  BatteryCharging,
  CheckCircle2,
  Cpu,
  ExternalLink,
  HardDrive,
  Laptop,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  Square,
  Terminal,
  Volume2,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { APPROVED_APPLICATIONS, OWNER_CREDITS, SPPYNTEX_ECOSYSTEM } from '../shared/ecosystem';
import type {
  ActivityEvent,
  BrowserTelemetry,
  CommandAction,
  CompanionStatus,
  ConversationEntry,
  HostSystemMetrics,
  IntelligenceStatus,
  InterpretResponse,
  PersonalMode,
  SppyView,
  UserPreferences,
} from '../shared/types';
import { getTimeBasedGreeting } from '../services/preferences';
import {
  fetchCompanionMetrics,
  launchCompanionApp,
  runCompanionBrowserWorkflow,
  runCompanionFileOperation,
} from '../services/companionClient';
import {
  collectBrowserTelemetry,
  fetchHostServerMetrics,
  formatBytes,
  formatUptime,
} from '../services/telemetry';
import { VoiceWaveform, type JarvisVisualState } from './VoiceWaveform';
import { resolvePreferredVoice, speakText } from '../services/voiceEngine';
import { parseJsonResponse } from '../services/apiClient';

interface SpeechRecognitionResultEvent {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [subIndex: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface CommandDeckProps {
  preferences: UserPreferences;
  companion: CompanionStatus;
  intelligenceStatus: IntelligenceStatus;
  conversation: ConversationEntry[];
  activityLog: ActivityEvent[];
  onAddConversation: (entry: ConversationEntry) => void;
  onAddActivity: (event: Omit<ActivityEvent, 'id' | 'timestamp'>) => void;
  onSwitchView: (view: SppyView) => void;
  onSwitchMode: (mode: PersonalMode) => void;
}

const SAMPLE_PROMPTS = [
  'Open VS Code',
  'Activate cybersecurity mode',
  'Tell me the status of my system',
  'Explain how DNS works',
];

export function CommandDeck({
  preferences,
  companion,
  intelligenceStatus,
  conversation,
  activityLog,
  onAddConversation,
  onAddActivity,
  onSwitchView,
  onSwitchMode,
}: CommandDeckProps) {
  const isLight = preferences.theme === 'light';

  const [now, setNow] = useState(() => new Date());
  const [hostMetrics, setHostMetrics] = useState<HostSystemMetrics | null>(null);
  const [macMetrics, setMacMetrics] = useState<HostSystemMetrics | null>(null);
  const [browserTelemetry, setBrowserTelemetry] = useState<BrowserTelemetry | null>(null);

  const [commandText, setCommandText] = useState('');
  const [voiceState, setVoiceState] = useState<JarvisVisualState>('idle');
  const [audioLevel, setAudioLevel] = useState(0);
  const [speechPulse, setSpeechPulse] = useState(0);
  const [statusDetail, setStatusDetail] = useState<string | undefined>(undefined);
  const [micPermission, setMicPermission] = useState<'ready' | 'granted' | 'denied' | 'unsupported'>('ready');
  const [voiceNotice, setVoiceNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [pendingAction, setPendingAction] = useState<{
    action: CommandAction;
    reply: string;
  } | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const levelRafRef = useRef<number>(0);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const prevConvLengthRef = useRef(conversation.length);
  const hasInitializedScrollRef = useRef(false);
  const transientTimerRef = useRef<number | null>(null);
  const manualStopRef = useRef(false);
  const recognitionErrorRef = useRef(false);

  const [activeVoiceLabel, setActiveVoiceLabel] = useState<string>(() => {
    const resolved = resolvePreferredVoice(preferences);
    if (preferences.voiceName) return resolved?.name || preferences.voiceName;
    return resolved ? `${resolved.name} (Auto)` : 'System Default';
  });

  const clearTransientTimer = useCallback(() => {
    if (transientTimerRef.current !== null) {
      window.clearTimeout(transientTimerRef.current);
      transientTimerRef.current = null;
    }
  }, []);

  const triggerTransientState = useCallback(
    (target: 'success' | 'error', detail?: string, durationMs = 1700) => {
      clearTransientTimer();
      setVoiceState(target);
      setStatusDetail(detail);
      transientTimerRef.current = window.setTimeout(() => {
        setVoiceState((prev) => (prev === target ? 'idle' : prev));
        setStatusDetail(undefined);
        transientTimerRef.current = null;
      }, durationMs);
    },
    [clearTransientTimer],
  );

  useEffect(() => {
    const refreshVoiceLabel = () => {
      const resolved = resolvePreferredVoice(preferences);
      if (preferences.voiceName) {
        setActiveVoiceLabel(resolved?.name || preferences.voiceName);
      } else {
        setActiveVoiceLabel(resolved ? `${resolved.name} (Auto)` : 'System Default');
      }
    };
    refreshVoiceLabel();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const synth = window.speechSynthesis;
      if (typeof synth.addEventListener === 'function') {
        synth.addEventListener('voiceschanged', refreshVoiceLabel);
      }
      const timer = setTimeout(refreshVoiceLabel, 350);
      return () => {
        clearTimeout(timer);
        if (typeof synth.removeEventListener === 'function') {
          synth.removeEventListener('voiceschanged', refreshVoiceLabel);
        }
      };
    }
    return undefined;
  }, [preferences.voiceName, preferences.voiceGenderPreference]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Scroll ONLY the independent chat container (never outer page/window),
  // and only when already near the bottom or immediately after the operator sends a message.
  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el) return;

    if (!hasInitializedScrollRef.current) {
      hasInitializedScrollRef.current = true;
      el.scrollTop = el.scrollHeight;
      prevConvLengthRef.current = conversation.length;
      return;
    }

    if (conversation.length > prevConvLengthRef.current) {
      const latest = conversation[conversation.length - 1];
      const shouldAutoScroll = latest?.role === 'operator' || isNearBottomRef.current;
      if (shouldAutoScroll) {
        const reduceMotion =
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        el.scrollTo({
          top: el.scrollHeight,
          behavior: reduceMotion ? 'auto' : 'smooth',
        });
        setShowJumpToLatest(false);
      } else {
        setShowJumpToLatest(true);
      }
    } else if (conversation.length < prevConvLengthRef.current) {
      setShowJumpToLatest(false);
      isNearBottomRef.current = true;
    }

    prevConvLengthRef.current = conversation.length;
  }, [conversation]);

  const handleChatScroll = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= 72;
    isNearBottomRef.current = nearBottom;
    if (nearBottom && showJumpToLatest) {
      setShowJumpToLatest(false);
    }
  };

  const jumpToLatestMessages = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
    isNearBottomRef.current = true;
    setShowJumpToLatest(false);
  };

  const refreshTelemetry = useCallback(async () => {
    try {
      const [host, browser] = await Promise.all([
        fetchHostServerMetrics(),
        collectBrowserTelemetry(),
      ]);
      setHostMetrics(host);
      setBrowserTelemetry(browser);
    } catch {
      // ignore transient poll failure
    }

    if (companion.connected && companion.authenticated) {
      try {
        const mac = await fetchCompanionMetrics(preferences.companionUrl);
        setMacMetrics(mac);
      } catch {
        setMacMetrics(null);
      }
    } else {
      setMacMetrics(null);
    }
  }, [companion.connected, companion.authenticated, preferences.companionUrl]);

  useEffect(() => {
    void refreshTelemetry();
    const interval = setInterval(() => {
      void refreshTelemetry();
    }, 8000);
    return () => clearInterval(interval);
  }, [refreshTelemetry]);

  const stopAudioMeter = useCallback(() => {
    if (levelRafRef.current) {
      cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = 0;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      clearTransientTimer();
      stopAudioMeter();
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [clearTransientTimer, stopAudioMeter]);

  const speakReply = useCallback(
    (
      text: string,
      outcome: 'success' | 'error' = 'success',
      outcomeDetail?: string,
    ) => {
      clearTransientTimer();
      manualStopRef.current = false;

      if (!preferences.voiceEnabled) {
        triggerTransientState(
          outcome,
          outcomeDetail,
          outcome === 'error' ? 2400 : 1500,
        );
        return;
      }

      const result = speakText(text, preferences, {
        onStart: () => {
          setVoiceState('speaking');
          setStatusDetail(activeVoiceLabel);
        },
        onBoundary: () => {
          setSpeechPulse(Date.now());
        },
        onEnd: () => {
          if (manualStopRef.current) {
            manualStopRef.current = false;
            setVoiceState('idle');
            setStatusDetail(undefined);
            return;
          }
          triggerTransientState(
            outcome,
            outcomeDetail,
            outcome === 'error' ? 2400 : 1400,
          );
        },
        onError: () => {
          if (manualStopRef.current) {
            manualStopRef.current = false;
            setVoiceState('idle');
            setStatusDetail(undefined);
            return;
          }
          triggerTransientState('error', 'Audio output interrupted', 2200);
        },
      });

      if (!result.started) {
        triggerTransientState(
          outcome,
          outcomeDetail,
          outcome === 'error' ? 2400 : 1500,
        );
      }
    },
    [
      activeVoiceLabel,
      clearTransientTimer,
      preferences,
      triggerTransientState,
    ],
  );

  const stopSpeaking = useCallback(() => {
    manualStopRef.current = true;
    clearTransientTimer();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setVoiceState('idle');
    setStatusDetail(undefined);
  }, [clearTransientTimer]);

  const executeResolvedAction = useCallback(
    async (action: CommandAction, assistantReply: string, skipConfirmation = false) => {
      const stepsToCheck = action.steps && action.steps.length > 0 ? action.steps : [action];
      const needsConfirm =
        !skipConfirmation &&
        (action.requiresConfirmation ||
          stepsToCheck.some((s) => s.requiresConfirmation) ||
          (preferences.requireConfirmationForAutomation &&
            stepsToCheck.some(
              (s) =>
                s.intent === 'application.launch' ||
                s.intent === 'browser.youtube_search' ||
                s.intent === 'file.operation',
            )));

      if (needsConfirm && companion.connected && companion.authenticated && companion.automationEnabled) {
        setPendingAction({ action, reply: assistantReply });
        onAddActivity({
          category: 'permission',
          title: `Confirmation Requested: ${action.intent}`,
          detail: action.sensitiveReason || 'Awaiting operator confirmation before local execution.',
          status: 'pending',
        });
        return;
      }

      // Multi-step pipeline (e.g. "open Safari and search for cybersecurity news")
      if (action.steps && action.steps.length > 0) {
        const summaries: string[] = [];
        let lastUrl: string | undefined;
        let lastBrowserLabel: string | undefined;
        let anyFailed = false;

        for (const step of action.steps) {
          if (step.intent === 'application.launch' && step.parameters.application) {
            if (!companion.connected || !companion.authenticated || !companion.automationEnabled) {
              summaries.push(
                `Mac companion unavailable to launch ${step.parameters.application}.`,
              );
              anyFailed = true;
              continue;
            }
            try {
              const res = await launchCompanionApp(
                preferences.companionUrl,
                step.parameters.application,
              );
              summaries.push(res.summary);
              onAddActivity({
                category: 'launch',
                title: `Launched ${step.parameters.application}`,
                detail: res.summary,
                status: 'completed',
              });
            } catch (err) {
              anyFailed = true;
              const errMsg = err instanceof Error ? err.message : 'Application launch failed.';
              summaries.push(errMsg);
            }
          } else if (
            (step.intent === 'browser.web_search' ||
              step.intent === 'browser.youtube_search' ||
              step.intent === 'browser.open_url') &&
            step.parameters.url
          ) {
            const targetBrowser = step.parameters.preferredBrowser || preferences.preferredBrowser;
            if (companion.connected && companion.authenticated && companion.automationEnabled) {
              try {
                const wfType =
                  step.intent === 'browser.youtube_search'
                    ? 'youtube_search'
                    : step.intent === 'browser.web_search'
                      ? 'web_search'
                      : 'open_url';
                const res = await runCompanionBrowserWorkflow(preferences.companionUrl, {
                  type: wfType,
                  query: step.parameters.query,
                  url: step.parameters.url,
                  requiresPlayback: step.parameters.requiresPlayback,
                  preferredBrowser: targetBrowser,
                });
                summaries.push(res.summary);
                lastUrl = res.url || step.parameters.url;
                lastBrowserLabel = 'Open Link in Tab';
                onAddActivity({
                  category: 'automation',
                  title: 'Multi-step Browser Workflow',
                  detail: res.summary,
                  status: 'completed',
                });
              } catch (err) {
                anyFailed = true;
                summaries.push(err instanceof Error ? err.message : 'Browser workflow failed.');
                lastUrl = step.parameters.url;
                lastBrowserLabel = `Open Search for "${step.parameters.query || 'Destination'}"`;
              }
            } else {
              lastUrl = step.parameters.url;
              lastBrowserLabel = step.parameters.query
                ? `Open Search for "${step.parameters.query}"`
                : 'Open Destination';
              summaries.push(`Prepared search URL (${step.parameters.url}). Connect Local Companion for hands-free ${targetBrowser} control.`);
            }
          } else if (step.intent === 'file.operation' && step.parameters.fileOperation) {
            if (!companion.connected || !companion.authenticated || !companion.automationEnabled) {
              anyFailed = true;
              summaries.push('Mac companion is required for local file operations.');
            } else {
              try {
                const res = await runCompanionFileOperation(preferences.companionUrl, {
                  operation: step.parameters.fileOperation,
                  targetPath: step.parameters.targetPath,
                  query: step.parameters.query,
                  directory: step.parameters.directory,
                  openWith: step.parameters.openWith,
                  content: step.parameters.content,
                  authorized: true,
                });
                summaries.push(res.summary);
              } catch (err) {
                anyFailed = true;
                summaries.push(err instanceof Error ? err.message : 'File operation failed.');
              }
            }
          }
        }

        const combined = summaries.length > 0 ? summaries.join(' ') : assistantReply;
        onAddConversation({
          id: `ast_${Date.now()}`,
          role: 'assistant',
          text: combined,
          timestamp: new Date().toISOString(),
          intent: action.intent,
          actionResult: lastUrl
            ? {
                status: companion.connected && companion.authenticated ? 'completed' : 'browser_link',
                summary: combined,
                externalUrl: lastUrl,
                externalLabel: lastBrowserLabel,
              }
            : { status: anyFailed ? 'failed' : 'completed', summary: combined },
        });
        speakReply(combined, anyFailed ? 'error' : 'success');
        return;
      }

      if (action.intent === 'mode.switch' && action.parameters.mode) {
        onAddActivity({
          category: 'command',
          title: `Switched to ${action.parameters.mode} mode`,
          detail: 'Personal mode activated via command interface.',
          status: 'completed',
        });
        onAddConversation({
          id: `ast_${Date.now()}`,
          role: 'assistant',
          text: assistantReply,
          timestamp: new Date().toISOString(),
          intent: action.intent,
          actionResult: {
            status: 'completed',
            summary: `Activated ${action.parameters.mode} mode.`,
          },
        });
        speakReply(assistantReply);
        onSwitchMode(action.parameters.mode);
        return;
      }

      if (action.intent === 'workflow.close') {
        onAddActivity({
          category: 'command',
          title: 'Workflow Closed',
          detail: 'Returned to primary Command Deck.',
          status: 'completed',
        });
        onAddConversation({
          id: `ast_${Date.now()}`,
          role: 'assistant',
          text: assistantReply,
          timestamp: new Date().toISOString(),
          intent: action.intent,
          actionResult: { status: 'completed', summary: 'Returned to Command Deck.' },
        });
        speakReply(assistantReply);
        onSwitchView('dashboard');
        return;
      }

      if (action.intent === 'security.lookup') {
        onAddActivity({
          category: 'security',
          title: 'Opened Security Toolbox',
          detail: action.parameters.domain || 'Ready for lookup',
          status: 'completed',
        });
        onAddConversation({
          id: `ast_${Date.now()}`,
          role: 'assistant',
          text: assistantReply,
          timestamp: new Date().toISOString(),
          intent: action.intent,
          actionResult: { status: 'completed', summary: 'Opened Security Toolbox.' },
        });
        speakReply(assistantReply);
        onSwitchView('security');
        return;
      }

      if (action.intent === 'system.status') {
        const activeMetrics = macMetrics || hostMetrics;
        let summaryText = assistantReply;
        if (activeMetrics) {
          const parts: string[] = [
            `${activeMetrics.source === 'mac-companion' ? `MacBook (${activeMetrics.hostname})` : 'Host server'} CPU is at ${activeMetrics.cpuLoadPercent}% and memory usage is ${activeMetrics.memoryUsagePercent}%`,
          ];
          if (activeMetrics.disk) {
            parts.push(
              `storage is ${activeMetrics.disk.usagePercent}% used (${formatBytes(activeMetrics.disk.availableBytes ?? activeMetrics.disk.totalBytes - activeMetrics.disk.usedBytes)} free)`,
            );
          }
          if (activeMetrics.battery) {
            parts.push(
              `battery is at ${activeMetrics.battery.percent}% (${activeMetrics.battery.charging ? 'charging' : 'on battery'})`,
            );
          }
          if (activeMetrics.network) {
            parts.push(
              activeMetrics.network.connected
                ? `network is online (${activeMetrics.network.interfaces.map((i) => i.name).join(', ')})`
                : 'network appears offline',
            );
          }
          const appCount = companion.configuredApps?.length ?? APPROVED_APPLICATIONS.length;
          summaryText = `${parts.join(', ')}. Local companion is ${companion.connected && companion.authenticated ? `paired with ${appCount} configured apps` : 'disconnected'}.`;
        }

        onAddConversation({
          id: `ast_${Date.now()}`,
          role: 'assistant',
          text: summaryText,
          timestamp: new Date().toISOString(),
          intent: action.intent,
          actionResult: { status: 'completed', summary: 'Reported live system telemetry.' },
        });
        speakReply(summaryText);
        return;
      }

      if (action.intent === 'file.operation' && action.parameters.fileOperation) {
        if (!companion.connected || !companion.authenticated || !companion.automationEnabled) {
          const msg = !companion.connected
            ? 'Cannot perform local Mac file operations because the Local Companion is not connected. Open Local Companion to start and pair it.'
            : !companion.authenticated
              ? 'Local Companion is detected but not paired. Enter your pairing token in the Local Companion tab.'
              : 'Desktop automation is currently locked. Enable control in Local Companion settings before running file operations.';

          onAddActivity({
            category: 'automation',
            title: `File Operation Blocked: ${action.parameters.fileOperation}`,
            detail: msg,
            status: 'blocked',
          });
          onAddConversation({
            id: `ast_${Date.now()}`,
            role: 'assistant',
            text: msg,
            timestamp: new Date().toISOString(),
            intent: action.intent,
            actionResult: { status: 'failed', summary: 'Local Companion authorization required.' },
          });
          setVoiceNotice({ kind: 'error', text: msg });
          speakReply(msg, 'error', 'Companion unavailable');
          return;
        }

        try {
          const res = await runCompanionFileOperation(preferences.companionUrl, {
            operation: action.parameters.fileOperation,
            targetPath: action.parameters.targetPath,
            query: action.parameters.query,
            directory: action.parameters.directory,
            openWith: action.parameters.openWith,
            content: action.parameters.content,
            authorized: true,
          });
          let detailReply = res.summary;
          if (res.matches && res.matches.length > 0) {
            const top = res.matches
              .slice(0, 6)
              .map((m) => `• ${m.name} (${m.path})`)
              .join('\n');
            detailReply = `${res.summary}\n${top}`;
          } else if (res.content !== undefined) {
            const preview = res.content.slice(0, 800);
            detailReply = `${res.summary}\n\n${preview}${res.content.length > 800 ? '\n…(truncated)' : ''}`;
          }
          onAddActivity({
            category: 'automation',
            title: `File: ${action.parameters.fileOperation}`,
            detail: res.summary,
            status: 'completed',
          });
          onAddConversation({
            id: `ast_${Date.now()}`,
            role: 'assistant',
            text: detailReply,
            timestamp: new Date().toISOString(),
            intent: action.intent,
            actionResult: { status: 'completed', summary: res.summary },
          });
          speakReply(res.summary, 'success', res.summary);
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'File operation failed.';
          onAddActivity({
            category: 'automation',
            title: `File Error: ${action.parameters.fileOperation}`,
            detail: errMsg,
            status: 'failed',
          });
          onAddConversation({
            id: `ast_${Date.now()}`,
            role: 'assistant',
            text: errMsg,
            timestamp: new Date().toISOString(),
            intent: action.intent,
            actionResult: { status: 'failed', summary: errMsg },
          });
          setVoiceNotice({ kind: 'error', text: errMsg });
          speakReply(errMsg, 'error', 'File operation failed');
        }
        return;
      }

      if (action.intent === 'application.launch' && action.parameters.application) {
        if (!companion.connected || !companion.authenticated || !companion.automationEnabled) {
          const msg = !companion.connected
            ? `Cannot launch ${action.parameters.application} because the Local Companion is not connected on your Mac. Open the Local Companion tab to start and pair it.`
            : !companion.authenticated
              ? `Local Companion is detected but not paired. Enter your pairing token in the Local Companion tab.`
              : `Desktop automation is currently locked. Enable it in the Local Companion tab before launching macOS applications.`;

          onAddActivity({
            category: 'launch',
            title: `Launch Unavailable: ${action.parameters.application}`,
            detail: msg,
            status: 'blocked',
          });
          onAddConversation({
            id: `ast_${Date.now()}`,
            role: 'assistant',
            text: msg,
            timestamp: new Date().toISOString(),
            intent: action.intent,
            actionResult: { status: 'failed', summary: 'Local Companion authorization required.' },
          });
          setVoiceNotice({ kind: 'error', text: msg });
          speakReply(msg, 'error', 'Companion unavailable');
          return;
        }

        try {
          const res = await launchCompanionApp(
            preferences.companionUrl,
            action.parameters.application,
          );
          onAddActivity({
            category: 'launch',
            title: `Launched ${action.parameters.application}`,
            detail: res.summary,
            status: 'completed',
          });
          onAddConversation({
            id: `ast_${Date.now()}`,
            role: 'assistant',
            text: res.summary,
            timestamp: new Date().toISOString(),
            intent: action.intent,
            actionResult: { status: 'completed', summary: res.summary },
          });
          speakReply(res.summary, 'success', res.summary);
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'Application launch failed.';
          onAddActivity({
            category: 'launch',
            title: `Launch Failed: ${action.parameters.application}`,
            detail: errMsg,
            status: 'failed',
          });
          onAddConversation({
            id: `ast_${Date.now()}`,
            role: 'assistant',
            text: errMsg,
            timestamp: new Date().toISOString(),
            intent: action.intent,
            actionResult: { status: 'failed', summary: errMsg },
          });
          setVoiceNotice({ kind: 'error', text: errMsg });
          speakReply(errMsg, 'error', 'Launch failed');
        }
        return;
      }

      if (
        (action.intent === 'browser.youtube_search' ||
          action.intent === 'browser.web_search' ||
          action.intent === 'browser.open_url') &&
        action.parameters.url
      ) {
        const targetBrowser = action.parameters.preferredBrowser || preferences.preferredBrowser;
        if (companion.connected && companion.authenticated && companion.automationEnabled) {
          try {
            const wfType =
              action.intent === 'browser.youtube_search'
                ? 'youtube_search'
                : action.intent === 'browser.web_search'
                  ? 'web_search'
                  : 'open_url';
            const res = await runCompanionBrowserWorkflow(preferences.companionUrl, {
              type: wfType,
              query: action.parameters.query,
              url: action.parameters.url,
              requiresPlayback: action.parameters.requiresPlayback,
              preferredBrowser: targetBrowser,
            });
            onAddActivity({
              category: 'automation',
              title: 'Browser Workflow Executed',
              detail: res.summary,
              status: 'completed',
            });
            onAddConversation({
              id: `ast_${Date.now()}`,
              role: 'assistant',
              text: res.summary,
              timestamp: new Date().toISOString(),
              intent: action.intent,
              actionResult: {
                status: 'completed',
                summary: res.summary,
                externalUrl: res.url || action.parameters.url,
                externalLabel: 'Open Link in Tab',
              },
            });
            speakReply(res.summary);
            return;
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Companion browser workflow failed.';
            onAddActivity({
              category: 'automation',
              title: 'Companion Browser Fallback',
              detail: msg,
              status: 'failed',
            });
          }
        }

        // Browser-only receipt with safe direct link (no window.open popup blocking)
        const label =
          action.intent === 'browser.youtube_search'
            ? `Open YouTube Results for "${action.parameters.query}"`
            : action.intent === 'browser.web_search'
              ? `Open Search for "${action.parameters.query}"`
              : 'Open Destination';

        onAddActivity({
          category: 'automation',
          title: 'Prepared External Navigation',
          detail: action.parameters.url,
          status: 'completed',
        });
        onAddConversation({
          id: `ast_${Date.now()}`,
          role: 'assistant',
          text: `${assistantReply} Use the direct launch link below to open it in your browser (or connect the Local Companion for hands-free Mac browser automation).`,
          timestamp: new Date().toISOString(),
          intent: action.intent,
          actionResult: {
            status: 'browser_link',
            summary: 'Ready to open in browser tab.',
            externalUrl: action.parameters.url,
            externalLabel: label,
          },
        });
        speakReply(assistantReply);
        return;
      }

      // Standard conversational response
      onAddConversation({
        id: `ast_${Date.now()}`,
        role: 'assistant',
        text: assistantReply,
        timestamp: new Date().toISOString(),
        intent: action.intent,
      });
      speakReply(assistantReply);
    },
    [
      companion.authenticated,
      companion.automationEnabled,
      companion.configuredApps?.length,
      companion.connected,
      hostMetrics,
      macMetrics,
      onAddActivity,
      onAddConversation,
      onSwitchMode,
      onSwitchView,
      preferences.companionUrl,
      preferences.preferredBrowser,
      preferences.requireConfirmationForAutomation,
      speakReply,
    ],
  );

  const submitCommand = useCallback(
    async (rawInput: string) => {
      const trimmed = rawInput.trim();
      if (!trimmed) return;

      setCommandText('');
      setVoiceNotice(null);
      clearTransientTimer();
      setVoiceState('processing');
      setStatusDetail(`Heard: "${trimmed.slice(0, 38)}${trimmed.length > 38 ? '…' : ''}"`);

      onAddConversation({
        id: `op_${Date.now()}`,
        role: 'operator',
        text: trimmed,
        timestamp: new Date().toISOString(),
      });

      try {
        const res = await fetch('/api/command/interpret', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: trimmed,
            operatorName: preferences.operatorName,
            assistantName: preferences.assistantName,
            preferredBrowser: preferences.preferredBrowser,
            companionConnected: companion.connected && companion.authenticated,
            customApps: companion.customApps || [],
            history: conversation
              .filter((c) => c.role === 'operator' || c.role === 'assistant')
              .slice(-6)
              .map((c) => ({ role: c.role as 'operator' | 'assistant', text: c.text })),
          }),
        });

        const data = await parseJsonResponse<InterpretResponse>(
          res,
          'Command interpretation failed',
        );

        await executeResolvedAction(data.action, data.reply);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Unable to reach command server.';
        onAddActivity({
          category: 'command',
          title: 'Command Failed',
          detail: errMsg,
          status: 'failed',
        });
        onAddConversation({
          id: `sys_${Date.now()}`,
          role: 'system',
          text: errMsg,
          timestamp: new Date().toISOString(),
        });
        setVoiceNotice({ kind: 'error', text: errMsg });
        triggerTransientState('error', 'Command failed', 2600);
      }
    },
    [
      clearTransientTimer,
      companion.authenticated,
      companion.connected,
      companion.customApps,
      conversation,
      executeResolvedAction,
      onAddActivity,
      onAddConversation,
      preferences.assistantName,
      preferences.operatorName,
      preferences.preferredBrowser,
      triggerTransientState,
    ],
  );

  const toggleMicrophone = async () => {
    clearTransientTimer();
    if (voiceState === 'listening') {
      recognitionRef.current?.stop();
      stopAudioMeter();
      setVoiceState('idle');
      setStatusDetail(undefined);
      return;
    }

    if (voiceState === 'speaking') {
      stopSpeaking();
    }

    if (!preferences.voiceEnabled) {
      setVoiceNotice({
        kind: 'info',
        text: 'Voice interaction is currently turned off in Voice Settings.',
      });
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setMicPermission('unsupported');
      setVoiceNotice({
        kind: 'error',
        text: 'Speech recognition is not supported in this browser. Use Chrome, Edge, or Safari, or type commands below.',
      });
      triggerTransientState('error', 'Speech recognition unsupported', 2500);
      return;
    }

    setVoiceNotice(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      setMicPermission('granted');

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const updateLevel = () => {
        analyser.getByteTimeDomainData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const val = (dataArray[i] - 128) / 128;
          sum += val * val;
        }
        const rms = Math.sqrt(sum / dataArray.length);
        setAudioLevel(Math.min(1, rms * 4));
        levelRafRef.current = requestAnimationFrame(updateLevel);
      };
      levelRafRef.current = requestAnimationFrame(updateLevel);
    } catch {
      setMicPermission('denied');
      setVoiceNotice({
        kind: 'error',
        text: 'Microphone access was denied or unavailable. Check browser permissions.',
      });
      triggerTransientState('error', 'Microphone denied', 2600);
      return;
    }

    const recognition = new SpeechRec();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = 'en-US';
    recognitionErrorRef.current = false;

    let finalTranscript = '';
    recognition.onresult = (event) => {
      let interim = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalTranscript += res[0].transcript;
        } else {
          interim += res[0].transcript;
        }
      }
      setCommandText((finalTranscript || interim).trim());
    };

    recognition.onerror = (ev) => {
      recognitionErrorRef.current = true;
      stopAudioMeter();
      const friendly =
        ev.error === 'no-speech'
          ? 'No speech detected. Try speaking closer to your microphone.'
          : `Speech recognition error: ${ev.error}`;
      setVoiceNotice({ kind: 'error', text: friendly });
      triggerTransientState('error', ev.error, 2500);
    };

    recognition.onend = () => {
      stopAudioMeter();
      if (finalTranscript.trim()) {
        void submitCommand(finalTranscript.trim());
      } else if (!recognitionErrorRef.current) {
        setVoiceState('idle');
        setStatusDetail(undefined);
      }
      recognitionErrorRef.current = false;
    };

    recognitionRef.current = recognition;
    setVoiceState('listening');
    setStatusDetail('Live audio input');
    recognition.start();
  };

  const handleQuickLaunch = async (appId: string) => {
    const app = APPROVED_APPLICATIONS.find((a) => a.id === appId);
    if (!app) return;
    await executeResolvedAction(
      {
        intent: 'application.launch',
        parameters: { application: app.id },
        requiresConfirmation: app.id === 'terminal',
        sensitiveReason:
          app.id === 'terminal' ? 'Opening local macOS Terminal requires explicit approval.' : undefined,
      },
      `Launching ${app.label}.`,
    );
  };

  const activeSystem = macMetrics || hostMetrics;
  const cardCls = isLight
    ? 'bg-white border border-slate-200 rounded-xl'
    : 'bg-[#0E1412] border border-emerald-500/18 rounded-xl';
  const subSurfaceCls = isLight
    ? 'bg-slate-50 border border-slate-200 rounded-lg'
    : 'bg-[#080C0A] border border-emerald-500/12 rounded-lg';

  const greeting = preferences.greetingEnabled
    ? getTimeBasedGreeting(preferences.operatorName)
    : `Welcome, ${preferences.operatorName}.`;

  const configuredApps = APPROVED_APPLICATIONS.filter((a) =>
    preferences.launcherApps.includes(a.id),
  );

  return (
    <div className="space-y-6">
      {/* A. Operator Panel */}
      <section className={`${cardCls} p-5 md:p-6`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <img
              src={OWNER_CREDITS.assets.founderPhotoPath}
              alt="Safal Panta"
              className="h-16 w-16 rounded-xl object-cover object-top border border-emerald-500/30 shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="space-y-1">
              <p className="text-xs font-mono text-emerald-400">
                Operator · {preferences.operatorName} · SPPyntex
              </p>
              <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight">
                {greeting}
              </h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                <button
                  type="button"
                  onClick={() => onSwitchView('api-names')}
                  className="text-left hover:underline underline-offset-4"
                >
                  {preferences.apiNaming.coreDisplayName}:{' '}
                  <strong className={intelligenceStatus.configured ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                    {intelligenceStatus.configured
                      ? `${preferences.apiNaming.coreProviderName} (${preferences.apiNaming.coreModelName})`
                      : `Direct Router (${preferences.apiNaming.coreProviderName})`}
                  </strong>
                </button>
                <span aria-hidden="true">·</span>
                <span>
                  Local Companion:{' '}
                  <strong className={companion.connected && companion.authenticated ? 'text-emerald-400 font-medium' : 'text-slate-400 font-medium'}>
                    {companion.connected && companion.authenticated
                      ? companion.automationEnabled
                        ? 'Paired & Active'
                        : 'Paired (Locked)'
                      : 'Disconnected'}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div className="md:text-right shrink-0 space-y-1">
            <p className="font-mono text-2xl font-semibold tabular-nums">
              {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </p>
            <p className="text-xs text-slate-400">
              {now.toLocaleDateString([], {
                weekday: 'long',
                year: 'numeric',
                month: 'short',
                day: 'numeric',
              })}
            </p>
          </div>
        </div>
      </section>

      {/* Primary Two-Column Cyberdeck Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* B. Voice Assistant — JARVIS */}
        <section className={`${cardCls} xl:col-span-7 p-5 md:p-6 flex flex-col gap-4 h-[min(650px,84dvh)] min-h-[480px]`}>
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b border-emerald-500/12 pb-3.5">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold">
                {preferences.assistantName} · Voice &amp; Command Interface
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                State:{' '}
                <span
                  className={`font-mono capitalize ${
                    voiceState === 'error'
                      ? 'text-rose-400'
                      : voiceState === 'speaking'
                        ? 'text-cyan-400'
                        : 'text-emerald-400'
                  }`}
                >
                  {voiceState}
                </span>
                <span aria-hidden="true"> · </span>
                Microphone: <span className="font-mono capitalize">{micPermission}</span>
                <span aria-hidden="true"> · </span>
                Voice:{' '}
                <span className="font-mono text-cyan-400">
                  {preferences.voiceEnabled ? activeVoiceLabel : 'Muted'}
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {voiceState === 'speaking' && (
                <button
                  type="button"
                  onClick={stopSpeaking}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-500/35 text-xs font-medium text-amber-300 hover:bg-amber-500/25 transition-colors whitespace-nowrap"
                >
                  <Square className="h-3.5 w-3.5" />
                  Stop Speaking
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onSwitchView('settings');
                  setTimeout(() => {
                    document
                      .getElementById('voice-settings')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 80);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                  isLight
                    ? 'border-slate-300 text-slate-700 hover:border-emerald-500'
                    : 'border-emerald-500/20 text-slate-300 hover:border-emerald-400/50 hover:text-white'
                }`}
              >
                <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                Voice Settings
              </button>
              <button
                type="button"
                onClick={() => void toggleMicrophone()}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  voiceState === 'listening'
                    ? 'bg-rose-500/20 border border-rose-500/40 text-rose-300 hover:bg-rose-500/30'
                    : 'bg-emerald-500 text-[#05110B] hover:bg-emerald-400'
                }`}
              >
                {voiceState === 'listening' ? (
                  <>
                    <MicOff className="h-4 w-4" />
                    Stop Listening
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" />
                    Activate Mic
                  </>
                )}
              </button>
            </div>
          </div>

          <div
            className={`shrink-0 ${subSurfaceCls} px-3.5 py-2.5 transition-colors duration-200 ${
              voiceState === 'error'
                ? 'border-rose-500/40'
                : voiceState === 'speaking'
                  ? 'border-cyan-500/35'
                  : voiceState === 'listening' || voiceState === 'success'
                    ? 'border-emerald-400/45'
                    : ''
            }`}
          >
            <VoiceWaveform
              state={voiceState}
              audioLevel={audioLevel}
              speechPulse={speechPulse}
              statusDetail={statusDetail}
              isLight={isLight}
              onToggleMic={() => void toggleMicrophone()}
              onStopSpeaking={stopSpeaking}
            />
          </div>

          {voiceNotice && (
            <div
              role={voiceNotice.kind === 'error' ? 'alert' : 'status'}
              className={`shrink-0 text-xs rounded-lg px-3.5 py-2 border flex items-center justify-between gap-2 ${
                voiceNotice.kind === 'error'
                  ? 'text-rose-200 bg-rose-500/10 border-rose-500/30'
                  : 'text-amber-300 bg-amber-500/10 border-amber-500/25'
              }`}
            >
              <span>{voiceNotice.text}</span>
              <button
                type="button"
                onClick={() => setVoiceNotice(null)}
                className="text-[11px] opacity-75 hover:opacity-100 shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {pendingAction && (
            <div className="shrink-0 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-amber-200">
                    Authorization Required: {pendingAction.action.intent}
                  </p>
                  <p className="text-slate-300">
                    {pendingAction.action.sensitiveReason ||
                      `Approve local automation action (${pendingAction.action.parameters.application || pendingAction.action.parameters.query || pendingAction.action.parameters.url})?`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const current = pendingAction;
                    setPendingAction(null);
                    void executeResolvedAction(current.action, current.reply, true);
                  }}
                  className="px-3.5 py-1.5 rounded-md bg-emerald-500 text-[#05110B] text-xs font-semibold hover:bg-emerald-400 transition-colors"
                >
                  Approve Action
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onAddActivity({
                      category: 'permission',
                      title: `Cancelled: ${pendingAction.action.intent}`,
                      detail: 'Operator declined action confirmation.',
                      status: 'blocked',
                    });
                    setPendingAction(null);
                  }}
                  className="px-3.5 py-1.5 rounded-md border border-slate-600 text-xs text-slate-300 hover:text-white transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Independently Scrollable Conversation History */}
          <div className={`relative flex-1 min-h-0 ${subSurfaceCls} overflow-hidden flex flex-col`}>
            <div
              ref={chatScrollRef}
              onScroll={handleChatScroll}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3.5"
            >
              {conversation.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2">
                  <Volume2 className="h-6 w-6 text-emerald-400/70" />
                  <p className="text-sm font-medium">
                    {preferences.assistantName} is standing by, {preferences.operatorName}.
                  </p>
                  <p className="text-xs text-slate-400 max-w-md">
                    Click the energy orb above to speak a command, or type below. Try &ldquo;Open YouTube and play Taarak Mehta&rdquo; or &ldquo;Open VS Code&rdquo;.
                  </p>
                </div>
              ) : (
                conversation.map((entry) => (
                  <div
                    key={entry.id}
                    className={`sppy-msg-enter flex flex-col gap-1 ${
                      entry.role === 'operator' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      <span className="font-medium text-slate-400">
                        {entry.role === 'operator'
                          ? preferences.operatorName
                          : entry.role === 'assistant'
                            ? preferences.assistantName
                            : 'System'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(entry.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {entry.intent && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-emerald-400/80">{entry.intent}</span>
                        </>
                      )}
                    </div>
                    <div
                      className={`max-w-[90%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                        entry.role === 'operator'
                          ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-50'
                          : entry.role === 'system'
                            ? 'bg-rose-500/10 border border-rose-500/25 text-rose-200'
                            : isLight
                              ? 'bg-white border border-slate-200 text-slate-800'
                              : 'bg-[#121A17] border border-emerald-500/15 text-slate-100'
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{entry.text}</p>
                      {entry.actionResult?.externalUrl && (
                        <a
                          href={entry.actionResult.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 underline underline-offset-4"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>{entry.actionResult.externalLabel || 'Open Resource'}</span>
                        </a>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {showJumpToLatest && (
              <button
                type="button"
                onClick={jumpToLatestMessages}
                className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500 text-[#05110B] text-xs font-semibold shadow-md hover:bg-emerald-400 transition-colors"
              >
                <ArrowDown className="h-3.5 w-3.5" />
                Latest message
              </button>
            )}
          </div>

          {/* Permanently Visible Bottom Input + Prompt Chips */}
          <div className="shrink-0 space-y-2.5 pt-0.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitCommand(commandText);
              }}
              className="flex gap-2.5"
            >
              <input
                type="text"
                value={commandText}
                onChange={(e) => setCommandText(e.target.value)}
                placeholder={`Ask ${preferences.assistantName} or issue a command...`}
                className={`flex-1 min-w-0 rounded-lg px-4 py-2.5 text-sm border transition-colors focus:outline-none focus:border-emerald-400 ${
                  isLight
                    ? 'bg-slate-50 border-slate-300 text-slate-900'
                    : 'bg-[#080C0A] border-emerald-500/20 text-white placeholder:text-slate-500'
                }`}
              />
              <button
                type="submit"
                disabled={!commandText.trim() || voiceState === 'processing'}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 text-[#05110B] font-semibold text-sm hover:bg-emerald-400 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Send className="h-4 w-4" />
                Send
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => void submitCommand(sample)}
                  className={`text-xs px-3 py-1.5 rounded-md border transition-colors whitespace-nowrap ${
                    isLight
                      ? 'bg-slate-100 border-slate-200 text-slate-700 hover:border-emerald-500'
                      : 'bg-[#080C0A] border-emerald-500/15 text-slate-300 hover:border-emerald-400/50 hover:text-emerald-300'
                  }`}
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right Column: System Monitor + Quick Launcher */}
        <div className="xl:col-span-5 space-y-6">
          {/* C. Real System Monitor */}
          <section className={`${cardCls} p-5 md:p-6 space-y-4`}>
            <div className="flex items-center justify-between border-b border-emerald-500/12 pb-3">
              <div>
                <h2 className="font-display text-lg font-semibold">System Monitor</h2>
                <p className="text-xs text-slate-400">
                  Source:{' '}
                  <span className="font-mono text-emerald-400">
                    {macMetrics ? `Mac Companion (${macMetrics.hostname})` : 'Host Server + Browser Telemetry'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void refreshTelemetry()}
                className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
              >
                Refresh
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className={`${subSurfaceCls} p-3.5 space-y-1`}>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>CPU Load</span>
                  <Cpu className="h-3.5 w-3.5 text-emerald-400" />
                </div>
                <p className="font-mono text-xl font-semibold tabular-nums">
                  {activeSystem ? `${activeSystem.cpuLoadPercent}%` : '—'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {activeSystem ? `${activeSystem.cpuCores} cores · ${activeSystem.arch}` : 'Loading...'}
                </p>
              </div>

              <div className={`${subSurfaceCls} p-3.5 space-y-1`}>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Memory</span>
                  <Activity className="h-3.5 w-3.5 text-cyan-400" />
                </div>
                <p className="font-mono text-xl font-semibold tabular-nums">
                  {activeSystem ? `${activeSystem.memoryUsagePercent}%` : '—'}
                </p>
                <p className="text-[11px] text-slate-500 truncate font-mono">
                  {activeSystem
                    ? `${formatBytes(activeSystem.memoryUsedBytes)} / ${formatBytes(activeSystem.memoryTotalBytes)}`
                    : 'Loading...'}
                </p>
              </div>

              <div className={`${subSurfaceCls} p-3.5 space-y-1`}>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Storage</span>
                  <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
                </div>
                <p className="font-mono text-xl font-semibold tabular-nums">
                  {macMetrics?.disk
                    ? `${macMetrics.disk.usagePercent}%`
                    : browserTelemetry?.storageQuotaBytes
                      ? formatBytes(browserTelemetry.storageUsedBytes)
                      : 'Unavailable'}
                </p>
                <p className="text-[11px] text-slate-500 truncate font-mono">
                  {macMetrics?.disk
                    ? `${formatBytes(macMetrics.disk.usedBytes)} / ${formatBytes(macMetrics.disk.totalBytes)}`
                    : browserTelemetry?.storageQuotaBytes
                      ? `Browser quota: ${formatBytes(browserTelemetry.storageQuotaBytes)}`
                      : 'Connect companion for disk'}
                </p>
              </div>

              <div className={`${subSurfaceCls} p-3.5 space-y-1`}>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Battery</span>
                  {macMetrics?.battery?.charging || browserTelemetry?.batteryCharging ? (
                    <BatteryCharging className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Battery className="h-3.5 w-3.5 text-slate-400" />
                  )}
                </div>
                <p className="font-mono text-xl font-semibold tabular-nums">
                  {macMetrics?.battery
                    ? `${macMetrics.battery.percent}%`
                    : browserTelemetry?.batterySupported &&
                        browserTelemetry.batteryPercent !== undefined
                      ? `${browserTelemetry.batteryPercent}%`
                      : 'Unavailable'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {macMetrics?.battery
                    ? macMetrics.battery.charging
                      ? 'Charging (Mac)'
                      : 'On battery (Mac)'
                    : browserTelemetry?.batterySupported
                      ? browserTelemetry.batteryCharging
                        ? 'Charging (Browser)'
                        : 'Discharging (Browser)'
                      : 'Browser API restricted'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-1 border-t border-emerald-500/12">
              <div className="flex items-center gap-2">
                {(macMetrics?.network ? macMetrics.network.connected : browserTelemetry?.online) ? (
                  <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5 text-rose-400" />
                )}
                <span>
                  Network:{' '}
                  {macMetrics?.network
                    ? macMetrics.network.connected
                      ? `Online (${macMetrics.network.interfaces.map((i) => i.name).slice(0, 2).join(', ')})`
                      : 'Offline'
                    : browserTelemetry?.online
                      ? `Online${browserTelemetry?.effectiveType ? ` (${browserTelemetry.effectiveType.toUpperCase()})` : ''}`
                      : 'Offline'}
                </span>
              </div>
              <span className="font-mono tabular-nums">
                {activeSystem ? `Uptime ${formatUptime(activeSystem.uptimeSeconds)}` : ''}
              </span>
            </div>
          </section>

          {/* D. Quick Launcher */}
          <section className={`${cardCls} p-5 md:p-6 space-y-4`}>
            <div className="flex items-center justify-between border-b border-emerald-500/12 pb-3">
              <div>
                <h2 className="font-display text-lg font-semibold">Quick Launcher</h2>
                <p className="text-xs text-slate-400">
                  {companion.connected && companion.authenticated
                    ? 'Dispatches directly to your MacBook allowlist.'
                    : 'Requires Local Companion running on macOS.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSwitchView('companion')}
                className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300"
              >
                <Laptop className="h-3.5 w-3.5" />
                <span>Companion</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {configuredApps.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => void handleQuickLaunch(app.id)}
                  className={`${subSurfaceCls} p-3 text-left hover:border-emerald-400/50 transition-colors flex items-center justify-between gap-2`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{app.label}</p>
                    <p className="text-[11px] text-slate-500 truncate">{app.category}</p>
                  </div>
                  {app.id === 'terminal' ? (
                    <Terminal className="h-4 w-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AppWindow className="h-4 w-4 text-emerald-400 shrink-0" />
                  )}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Bottom Row: E. System Activity & F. Quick Access */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className={`${cardCls} lg:col-span-7 p-5 md:p-6 space-y-4`}>
          <div className="flex items-center justify-between border-b border-emerald-500/12 pb-3">
            <h2 className="font-display text-lg font-semibold">System Activity</h2>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {activityLog.length} events
            </span>
          </div>

          {activityLog.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              No recent commands or workflow events recorded in this session yet.
            </p>
          ) : (
            <div className="divide-y divide-emerald-500/10 max-h-[260px] overflow-y-auto">
              {activityLog.slice(0, 12).map((item) => (
                <div key={item.id} className="py-2.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {item.status === 'completed' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      ) : item.status === 'failed' || item.status === 'blocked' ? (
                        <XCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                      ) : (
                        <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      )}
                      <p className="text-sm font-medium truncate">{item.title}</p>
                    </div>
                    <p className="text-xs text-slate-400 truncate mt-0.5 pl-5">{item.detail}</p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                    {new Date(item.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className={`${cardCls} lg:col-span-5 p-5 md:p-6 space-y-4`}>
          <div className="flex items-center justify-between border-b border-emerald-500/12 pb-3">
            <h2 className="font-display text-lg font-semibold">Quick Access</h2>
            <button
              type="button"
              onClick={() => onSwitchView('ecosystem')}
              className="text-xs text-emerald-400 hover:text-emerald-300"
            >
              View Ecosystem
            </button>
          </div>

          <div className="space-y-2.5">
            {SPPYNTEX_ECOSYSTEM.slice(0, 4).map((site) => (
              <a
                key={site.id}
                href={site.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`${subSurfaceCls} px-3.5 py-2.5 flex items-center justify-between gap-3 hover:border-emerald-400/50 transition-colors`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{site.name}</p>
                  <p className="text-xs text-slate-400 truncate">{site.category}</p>
                </div>
                <ArrowUpRight className="h-4 w-4 text-emerald-400 shrink-0" />
              </a>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={() => onSwitchMode('developer')}
              className="px-3 py-2 rounded-lg border border-emerald-500/20 text-xs font-medium text-emerald-300 hover:bg-emerald-500/10 transition-colors"
            >
              Developer Mode
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('cybersecurity')}
              className="px-3 py-2 rounded-lg border border-cyan-500/25 text-xs font-medium text-cyan-300 hover:bg-cyan-500/10 transition-colors"
            >
              Cybersecurity Mode
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
