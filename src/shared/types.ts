export type SppyView =
  | 'dashboard'
  | 'modes'
  | 'security'
  | 'companion'
  | 'api-names'
  | 'ecosystem'
  | 'settings';

export type PersonalMode =
  | 'developer'
  | 'cybersecurity'
  | 'focus'
  | 'research'
  | 'personal';

export type PreferredBrowser = 'safari' | 'chrome' | 'arc' | 'firefox' | 'brave';

export type IntentType =
  | 'conversation.reply'
  | 'application.launch'
  | 'browser.open_url'
  | 'browser.youtube_search'
  | 'browser.web_search'
  | 'mode.switch'
  | 'system.status'
  | 'system.time'
  | 'security.lookup'
  | 'workflow.close';

export interface ApprovedApplication {
  id: string;
  label: string;
  category: 'browser' | 'development' | 'system' | 'productivity';
  macAppName: string;
  description: string;
}

export interface ApiNamedEntry {
  id: string;
  apiName: string;
  providerName: string;
  modelName: string;
  routePath: string;
  enabled: boolean;
}

export interface ApiNamingConfig {
  coreDisplayName: string;
  coreProviderName: string;
  coreModelName: string;
  entries: ApiNamedEntry[];
}

export interface UserPreferences {
  initialized: boolean;
  operatorName: string;
  assistantName: string;
  preferredBrowser: PreferredBrowser;
  launcherApps: string[];
  voiceEnabled: boolean;
  voiceName: string;
  voiceRate: number;
  voicePitch: number;
  voiceGenderPreference: 'all' | 'female' | 'male';
  greetingEnabled: boolean;
  theme: 'dark' | 'light';
  companionUrl: string;
  requireConfirmationForAutomation: boolean;
  saveConversationHistory: boolean;
  apiNaming: ApiNamingConfig;
}

export interface CommandAction {
  intent: IntentType;
  parameters: {
    application?: string;
    url?: string;
    query?: string;
    mode?: PersonalMode;
    domain?: string;
    lookupType?: 'dns' | 'ip' | 'domain';
    requiresPlayback?: boolean;
  };
  requiresConfirmation: boolean;
  sensitiveReason?: string;
}

export interface InterpretResponse {
  reply: string;
  action: CommandAction;
  engineSource: 'intelligence-core' | 'direct-router' | 'unconfigured';
  provider: string;
  model: string;
  warning?: string;
}

export interface ConversationEntry {
  id: string;
  role: 'operator' | 'assistant' | 'system';
  text: string;
  timestamp: string;
  intent?: IntentType;
  actionResult?: {
    status: 'completed' | 'pending_confirmation' | 'failed' | 'browser_link';
    summary: string;
    externalUrl?: string;
    externalLabel?: string;
  };
}

export interface ActivityEvent {
  id: string;
  timestamp: string;
  category: 'command' | 'launch' | 'automation' | 'permission' | 'security' | 'system';
  title: string;
  detail: string;
  status: 'completed' | 'failed' | 'pending' | 'blocked';
}

export interface HostSystemMetrics {
  hostname: string;
  platform: string;
  arch: string;
  uptimeSeconds: number;
  cpuModel: string;
  cpuCores: number;
  cpuLoadPercent: number;
  memoryTotalBytes: number;
  memoryUsedBytes: number;
  memoryUsagePercent: number;
  source: 'host-server' | 'mac-companion';
  disk?: {
    totalBytes: number;
    usedBytes: number;
    usagePercent: number;
  };
  battery?: {
    percent: number;
    charging: boolean;
    sourceLabel: string;
  };
  timestamp: string;
}

export interface BrowserTelemetry {
  online: boolean;
  effectiveType?: string;
  downlinkMbps?: number;
  storageUsedBytes?: number;
  storageQuotaBytes?: number;
  batteryPercent?: number;
  batteryCharging?: boolean;
  batterySupported: boolean;
  hardwareCores?: number;
}

export interface IntelligenceStatus {
  configured: boolean;
  provider: string;
  model: string;
}

export interface CompanionStatus {
  connected: boolean;
  authenticated: boolean;
  automationEnabled: boolean;
  version?: string;
  platform?: string;
  hostname?: string;
  playwrightAvailable?: boolean;
  allowlistedApps?: string[];
  approvedProjects?: Array<{ id: string; label: string; path: string }>;
  lastError?: string;
}

export interface DnsLookupResult {
  domain: string;
  latencyMs: number;
  records: {
    a: string[];
    aaaa: string[];
    mx: Array<{ exchange: string; priority: number }>;
    ns: string[];
    txt: string[];
    cname: string[];
  };
}

export interface DomainInspectionResult {
  domain: string;
  resolvedIps: string[];
  tls: {
    authorized: boolean;
    authorizationError?: string;
    subject?: string;
    issuer?: string;
    validFrom?: string;
    validTo?: string;
    daysRemaining?: number;
    protocol?: string;
  };
  httpHeaders: {
    statusCode?: number;
    strictTransportSecurity?: string;
    contentSecurityPolicy?: string;
    xFrameOptions?: string;
    xContentTypeOptions?: string;
    referrerPolicy?: string;
    server?: string;
  };
  latencyMs: number;
}
