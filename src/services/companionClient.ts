import type {
  ActivityEvent,
  CompanionAppEntry,
  CompanionPermissionItem,
  CompanionStatus,
  FileOperationType,
  HostSystemMetrics,
  PreferredBrowser,
} from '../shared/types';
import { parseJsonResponse } from './apiClient';

// Hold companion Bearer token strictly in memory during the active session
let inMemoryCompanionToken = '';

export function setCompanionTokenInMemory(token: string): void {
  inMemoryCompanionToken = token.trim();
}

export function clearCompanionToken(): void {
  inMemoryCompanionToken = '';
}

export function hasCompanionToken(): boolean {
  return inMemoryCompanionToken.length > 0;
}

function normalizeUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

function authHeaders(): HeadersInit {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (inMemoryCompanionToken) {
    headers.Authorization = `Bearer ${inMemoryCompanionToken}`;
  }
  return headers;
}

export async function probeCompanion(baseUrl: string): Promise<CompanionStatus> {
  const cleanUrl = normalizeUrl(baseUrl);
  try {
    const statusRes = await fetch(`${cleanUrl}/status`, {
      signal: AbortSignal.timeout(2500),
    });
    if (!statusRes.ok) {
      return {
        connected: false,
        authenticated: false,
        automationEnabled: false,
        lastError: `Companion returned status ${statusRes.status}`,
      };
    }
    const statusData = await parseJsonResponse<{
      version?: string;
      platform?: string;
      hostname?: string;
      automationEnabled?: boolean;
      playwrightAvailable?: boolean;
    }>(statusRes, `Companion returned status ${statusRes.status}`);

    if (!inMemoryCompanionToken) {
      return {
        connected: true,
        authenticated: false,
        automationEnabled: Boolean(statusData.automationEnabled),
        version: statusData.version,
        platform: statusData.platform,
        hostname: statusData.hostname,
        playwrightAvailable: Boolean(statusData.playwrightAvailable),
      };
    }

    const capRes = await fetch(`${cleanUrl}/capabilities`, {
      headers: authHeaders(),
      signal: AbortSignal.timeout(2500),
    });
    if (!capRes.ok) {
      return {
        connected: true,
        authenticated: false,
        automationEnabled: Boolean(statusData.automationEnabled),
        version: statusData.version,
        platform: statusData.platform,
        hostname: statusData.hostname,
        lastError: capRes.status === 401 ? 'Pairing token was rejected by the companion.' : undefined,
      };
    }

    const capData = await parseJsonResponse<{
      authenticated: boolean;
      automationEnabled: boolean;
      version?: string;
      platform: string;
      hostname: string;
      playwrightAvailable: boolean;
      allowlistedApps: string[];
      configuredApps?: CompanionAppEntry[];
      customApps?: CompanionAppEntry[];
      approvedProjects: Array<{ id: string; label: string; path: string }>;
      approvedDirectories?: Array<{ id: string; label: string; path: string; exists: boolean }>;
      permissions?: CompanionPermissionItem[];
      lastSuccess?: {
        title: string;
        detail: string;
        timestamp: string;
        category: string;
      } | null;
    }>(capRes, `Companion returned status ${capRes.status}`);

    return {
      connected: true,
      authenticated: Boolean(capData.authenticated),
      automationEnabled: Boolean(capData.automationEnabled),
      version: capData.version || statusData.version,
      platform: capData.platform,
      hostname: capData.hostname,
      playwrightAvailable: capData.playwrightAvailable,
      allowlistedApps: capData.allowlistedApps,
      configuredApps: capData.configuredApps,
      customApps: capData.customApps,
      approvedProjects: capData.approvedProjects,
      approvedDirectories: capData.approvedDirectories,
      permissions: capData.permissions,
      lastSuccess: capData.lastSuccess ?? null,
    };
  } catch {
    return {
      connected: false,
      authenticated: false,
      automationEnabled: false,
      lastError: 'Local companion not reachable on this machine.',
    };
  }
}

export async function toggleCompanionAutomation(
  baseUrl: string,
  enabled: boolean,
): Promise<{ automationEnabled: boolean }> {
  const res = await fetch(`${normalizeUrl(baseUrl)}/automation/toggle`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ enabled }),
  });
  const data = await parseJsonResponse<{ automationEnabled?: boolean }>(
    res,
    'Failed to update companion automation state',
  );
  return { automationEnabled: Boolean(data.automationEnabled) };
}

export async function fetchCompanionMetrics(baseUrl: string): Promise<HostSystemMetrics> {
  const res = await fetch(`${normalizeUrl(baseUrl)}/metrics`, {
    headers: authHeaders(),
    signal: AbortSignal.timeout(3000),
  });
  return parseJsonResponse<HostSystemMetrics>(res, 'Unable to fetch Mac metrics');
}

export async function fetchCompanionAudit(baseUrl: string): Promise<{
  events: ActivityEvent[];
  lastSuccess?: CompanionStatus['lastSuccess'];
}> {
  const res = await fetch(`${normalizeUrl(baseUrl)}/audit`, {
    headers: authHeaders(),
    signal: AbortSignal.timeout(2500),
  });
  const data = await parseJsonResponse<{
    events?: ActivityEvent[];
    lastSuccess?: CompanionStatus['lastSuccess'];
  }>(res, 'Unable to read companion audit log');
  return { events: data.events || [], lastSuccess: data.lastSuccess ?? null };
}

export async function launchCompanionApp(
  baseUrl: string,
  application: string,
): Promise<{ summary: string }> {
  const res = await fetch(`${normalizeUrl(baseUrl)}/launch`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ application }),
  });
  const data = await parseJsonResponse<{ summary?: string }>(
    res,
    'Application launch failed',
  );
  return { summary: data.summary || `Launched ${application}.` };
}

export async function addCompanionCustomApp(
  baseUrl: string,
  payload: { label: string; macApp: string },
): Promise<{ app: CompanionAppEntry; configuredApps: CompanionAppEntry[] }> {
  const res = await fetch(`${normalizeUrl(baseUrl)}/apps/custom`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<{ app: CompanionAppEntry; configuredApps: CompanionAppEntry[] }>(
    res,
    'Unable to add custom macOS application',
  );
}

export async function removeCompanionCustomApp(
  baseUrl: string,
  id: string,
): Promise<{ removedId: string; configuredApps: CompanionAppEntry[] }> {
  const res = await fetch(`${normalizeUrl(baseUrl)}/apps/custom`, {
    method: 'DELETE',
    headers: authHeaders(),
    body: JSON.stringify({ id }),
  });
  return parseJsonResponse<{ removedId: string; configuredApps: CompanionAppEntry[] }>(
    res,
    'Unable to remove custom macOS application',
  );
}

export async function openCompanionProject(
  baseUrl: string,
  projectId: string,
  openWith: 'vscode' | 'finder' | 'terminal' = 'vscode',
): Promise<{ summary: string; path?: string }> {
  const res = await fetch(`${normalizeUrl(baseUrl)}/projects/open`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ projectId, openWith }),
  });
  const data = await parseJsonResponse<{ summary?: string; path?: string }>(
    res,
    'Unable to open project folder',
  );
  return { summary: data.summary || 'Opened project folder.', path: data.path };
}

export async function runCompanionBrowserWorkflow(
  baseUrl: string,
  payload: {
    type: 'youtube_search' | 'open_url' | 'web_search';
    query?: string;
    url?: string;
    requiresPlayback?: boolean;
    preferredBrowser: PreferredBrowser;
  },
): Promise<{ summary: string; url?: string; mode?: string }> {
  const res = await fetch(`${normalizeUrl(baseUrl)}/browser/workflow`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{
    summary?: string;
    url?: string;
    mode?: string;
  }>(res, 'Browser workflow failed');
  return {
    summary: data.summary || 'Browser workflow executed.',
    url: data.url,
    mode: data.mode,
  };
}

export async function runCompanionFileOperation(
  baseUrl: string,
  payload: {
    operation: FileOperationType;
    targetPath?: string;
    query?: string;
    directory?: string;
    openWith?: 'finder' | 'vscode' | 'terminal' | 'default';
    content?: string;
    authorized?: boolean;
  },
): Promise<{
  summary: string;
  path?: string;
  content?: string;
  matches?: Array<{ name: string; path: string; type: 'file' | 'directory' }>;
}> {
  const res = await fetch(`${normalizeUrl(baseUrl)}/files/operation`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{
    summary?: string;
    path?: string;
    content?: string;
    matches?: Array<{ name: string; path: string; type: 'file' | 'directory' }>;
  }>(res, 'File operation failed');
  return {
    summary: data.summary || 'File operation executed.',
    path: data.path,
    content: data.content,
    matches: data.matches,
  };
}
