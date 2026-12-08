import type {
  ActivityEvent,
  CompanionStatus,
  HostSystemMetrics,
  PreferredBrowser,
} from '../shared/types';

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
    const statusData = (await statusRes.json()) as {
      version?: string;
      platform?: string;
      hostname?: string;
      automationEnabled?: boolean;
      playwrightAvailable?: boolean;
    };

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

    const capData = (await capRes.json()) as {
      authenticated: boolean;
      automationEnabled: boolean;
      platform: string;
      hostname: string;
      playwrightAvailable: boolean;
      allowlistedApps: string[];
      approvedProjects: Array<{ id: string; label: string; path: string }>;
    };

    return {
      connected: true,
      authenticated: Boolean(capData.authenticated),
      automationEnabled: Boolean(capData.automationEnabled),
      version: statusData.version,
      platform: capData.platform,
      hostname: capData.hostname,
      playwrightAvailable: capData.playwrightAvailable,
      allowlistedApps: capData.allowlistedApps,
      approvedProjects: capData.approvedProjects,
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
  const data = (await res.json()) as { automationEnabled?: boolean; error?: string };
  if (!res.ok) throw new Error(data.error || 'Failed to update companion automation state.');
  return { automationEnabled: Boolean(data.automationEnabled) };
}

export async function fetchCompanionMetrics(baseUrl: string): Promise<HostSystemMetrics> {
  const res = await fetch(`${normalizeUrl(baseUrl)}/metrics`, {
    headers: authHeaders(),
    signal: AbortSignal.timeout(3000),
  });
  const data = (await res.json()) as HostSystemMetrics & { error?: string };
  if (!res.ok) throw new Error(data.error || 'Unable to fetch Mac metrics.');
  return data;
}

export async function fetchCompanionAudit(baseUrl: string): Promise<ActivityEvent[]> {
  const res = await fetch(`${normalizeUrl(baseUrl)}/audit`, {
    headers: authHeaders(),
    signal: AbortSignal.timeout(2500),
  });
  const data = (await res.json()) as { events?: ActivityEvent[]; error?: string };
  if (!res.ok) throw new Error(data.error || 'Unable to read companion audit log.');
  return data.events || [];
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
  const data = (await res.json()) as { summary?: string; error?: string };
  if (!res.ok) throw new Error(data.error || 'Application launch failed.');
  return { summary: data.summary || `Launched ${application}.` };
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
  const data = (await res.json()) as { summary?: string; path?: string; error?: string };
  if (!res.ok) throw new Error(data.error || 'Unable to open project folder.');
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
  const data = (await res.json()) as {
    summary?: string;
    url?: string;
    mode?: string;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || 'Browser workflow failed.');
  return {
    summary: data.summary || 'Browser workflow executed.',
    url: data.url,
    mode: data.mode,
  };
}
