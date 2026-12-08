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
  | 'file.operation'
  | 'mode.switch'
  | 'system.status'
  | 'system.time'
  | 'security.lookup'
  | 'workflow.close';

export type FileOperationType =
  | 'open_folder'
  | 'open_file'
  | 'locate_files'
  | 'create_folder'
  | 'create_text_file'
  | 'read_file';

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

export interface CommandStep {
  intent: Exclude<IntentType, 'conversation.reply'>;
  parameters: {
    application?: string;
    url?: string;
    query?: string;
    preferredBrowser?: PreferredBrowser;
    mode?: PersonalMode;
    domain?: string;
    lookupType?: 'dns' | 'ip' | 'domain';
    requiresPlayback?: boolean;
    fileOperation?: FileOperationType;
    targetPath?: string;
    directory?: string;
    openWith?: 'finder' | 'vscode' | 'terminal' | 'default';
    content?: string;
  };
  requiresConfirmation: boolean;
  sensitiveReason?: string;
}

export interface CommandAction {
  intent: IntentType;
  parameters: {
    application?: string;
    url?: string;
    query?: string;
    preferredBrowser?: PreferredBrowser;
    mode?: PersonalMode;
    domain?: string;
    lookupType?: 'dns' | 'ip' | 'domain';
    requiresPlayback?: boolean;
    fileOperation?: FileOperationType;
    targetPath?: string;
    directory?: string;
    openWith?: 'finder' | 'vscode' | 'terminal' | 'default';
    content?: string;
  };
  requiresConfirmation: boolean;
  sensitiveReason?: string;
  steps?: CommandStep[];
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
    availableBytes?: number;
    usagePercent: number;
  };
  battery?: {
    percent: number;
    charging: boolean;
    sourceLabel: string;
  };
  network?: {
    connected: boolean;
    interfaces: Array<{ name: string; address: string }>;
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

export interface CompanionAppEntry {
  id: string;
  label: string;
  macApp: string;
  builtin: boolean;
}

export interface CompanionPermissionItem {
  id: string;
  name: string;
  status: string;
  note: string;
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
  configuredApps?: CompanionAppEntry[];
  customApps?: CompanionAppEntry[];
  approvedProjects?: Array<{ id: string; label: string; path: string }>;
  approvedDirectories?: Array<{ id: string; label: string; path: string; exists: boolean }>;
  permissions?: CompanionPermissionItem[];
  lastSuccess?: {
    title: string;
    detail: string;
    timestamp: string;
    category: string;
  } | null;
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
