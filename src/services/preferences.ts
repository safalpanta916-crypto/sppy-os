import type { ActivityEvent, ConversationEntry, UserPreferences } from '../shared/types';

const PREFS_KEY = 'sppy_os_preferences_v1';
const HISTORY_KEY = 'sppy_os_conversation_v1';
const ACTIVITY_KEY = 'sppy_os_activity_v1';

export const DEFAULT_API_NAMING = {
  coreDisplayName: 'SPPY Core Engine',
  coreProviderName: 'gemini',
  coreModelName: 'gemini-4-hydrogen',
  entries: [
    {
      id: 'api_command',
      apiName: 'Command Interpreter API',
      providerName: 'gemini',
      modelName: 'gemini-4-hydrogen',
      routePath: '/api/command/interpret',
      enabled: true,
    },
    {
      id: 'api_research',
      apiName: 'Research Briefing API',
      providerName: 'gemini',
      modelName: 'gemini-4-hydrogen',
      routePath: '/api/research/query',
      enabled: true,
    },
    {
      id: 'api_dns',
      apiName: 'DNS Lookup API',
      providerName: 'sppy-os-server',
      modelName: 'node-dns-promises',
      routePath: '/api/security/dns',
      enabled: true,
    },
    {
      id: 'api_domain',
      apiName: 'Domain & TLS Inspection API',
      providerName: 'sppy-os-server',
      modelName: 'node-tls-inspector',
      routePath: '/api/security/domain-info',
      enabled: true,
    },
    {
      id: 'api_ip',
      apiName: 'Public IP & RDAP API',
      providerName: 'sppy-os-server',
      modelName: 'arin-rdap',
      routePath: '/api/security/ip-lookup',
      enabled: true,
    },
    {
      id: 'api_companion',
      apiName: 'macOS Companion Bridge',
      providerName: 'local-companion',
      modelName: 'darwin-execfile',
      routePath: 'http://127.0.0.1:4848',
      enabled: true,
    },
  ],
};

export const DEFAULT_PREFERENCES: UserPreferences = {
  initialized: false,
  operatorName: 'Safal',
  assistantName: 'Jarvis',
  preferredBrowser: 'safari',
  launcherApps: ['safari', 'vscode', 'terminal', 'finder', 'sppyntex_workspace', 'notes'],
  voiceEnabled: true,
  voiceName: '',
  voiceRate: 1.0,
  voicePitch: 1.0,
  voiceGenderPreference: 'all',
  greetingEnabled: true,
  theme: 'dark',
  companionUrl: 'http://127.0.0.1:4848',
  requireConfirmationForAutomation: true,
  saveConversationHistory: true,
  apiNaming: DEFAULT_API_NAMING,
};

export function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      launcherApps: Array.isArray(parsed.launcherApps)
        ? parsed.launcherApps
        : DEFAULT_PREFERENCES.launcherApps,
      apiNaming: parsed.apiNaming
        ? {
            ...DEFAULT_API_NAMING,
            ...parsed.apiNaming,
            entries: Array.isArray(parsed.apiNaming.entries)
              ? parsed.apiNaming.entries
              : DEFAULT_API_NAMING.entries,
          }
        : DEFAULT_API_NAMING,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: UserPreferences): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

export function resetAllLocalData(): void {
  localStorage.removeItem(PREFS_KEY);
  localStorage.removeItem(HISTORY_KEY);
  localStorage.removeItem(ACTIVITY_KEY);
  localStorage.removeItem('sppy_os_focus_tasks_v1');
  localStorage.removeItem('sppy_os_research_notes_v1');
  localStorage.removeItem('sppy_os_personal_notes_v1');
  localStorage.removeItem('sppy_os_personal_reminders_v1');
  localStorage.removeItem('sppy_os_dev_scratchpad_v1');
}

export function loadConversationHistory(): ConversationEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveConversationHistory(entries: ConversationEntry[]): void {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(-60)));
}

export function clearConversationHistory(): void {
  localStorage.removeItem(HISTORY_KEY);
}

export function loadActivityLog(): ActivityEvent[] {
  try {
    const raw = localStorage.getItem(ACTIVITY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveActivityLog(events: ActivityEvent[]): void {
  localStorage.setItem(ACTIVITY_KEY, JSON.stringify(events.slice(0, 80)));
}

export function getTimeBasedGreeting(operatorName: string): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) {
    return `Good morning, ${operatorName}.`;
  }
  if (hour >= 12 && hour < 17) {
    return `Good afternoon, ${operatorName}. Welcome back.`;
  }
  return `Good evening, ${operatorName}. Your system is ready.`;
}
