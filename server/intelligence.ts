import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import type {
  ApiNamedEntry,
  ApiNamingConfig,
  CommandAction,
  CommandStep,
  FileOperationType,
  IntelligenceStatus,
  InterpretResponse,
  PersonalMode,
  PreferredBrowser,
} from '../src/shared/types.ts';
import { APPROVED_APPLICATIONS, SPPYNTEX_ECOSYSTEM } from '../src/shared/ecosystem.ts';

interface ProviderConfig {
  displayName: string;
  provider: string;
  apiKey: string;
  model: string;
}

const RUNTIME_CONFIG_PATH = process.env.VERCEL
  ? path.join(os.tmpdir(), 'sppy-runtime-config.json')
  : path.resolve(process.cwd(), '.sppy-runtime-config.json');

const DEFAULT_SERVER_API_ENTRIES: ApiNamedEntry[] = [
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
];

function getDefaultApiNaming(): ApiNamingConfig {
  const envProvider = (process.env.AI_PROVIDER || '').trim().toLowerCase();
  return {
    coreDisplayName: 'SPPY Core Engine',
    coreProviderName: envProvider === 'google' || !envProvider ? 'gemini' : envProvider,
    coreModelName: (process.env.AI_MODEL || 'gemini-4-hydrogen').trim() || 'gemini-4-hydrogen',
    entries: DEFAULT_SERVER_API_ENTRIES,
  };
}

function loadPersistedApiNaming(): ApiNamingConfig {
  const fallback = getDefaultApiNaming();
  try {
    if (!fs.existsSync(RUNTIME_CONFIG_PATH)) return fallback;
    const raw = fs.readFileSync(RUNTIME_CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ApiNamingConfig>;
    return {
      coreDisplayName:
        typeof parsed.coreDisplayName === 'string' && parsed.coreDisplayName.trim()
          ? parsed.coreDisplayName.trim()
          : fallback.coreDisplayName,
      coreProviderName:
        typeof parsed.coreProviderName === 'string' && parsed.coreProviderName.trim()
          ? parsed.coreProviderName.trim().toLowerCase()
          : fallback.coreProviderName,
      coreModelName:
        typeof parsed.coreModelName === 'string' && parsed.coreModelName.trim()
          ? parsed.coreModelName.trim()
          : fallback.coreModelName,
      entries: Array.isArray(parsed.entries) ? parsed.entries : fallback.entries,
    };
  } catch {
    return fallback;
  }
}

let runtimeApiNaming: ApiNamingConfig = loadPersistedApiNaming();

export function getRuntimeApiNaming(): ApiNamingConfig {
  return runtimeApiNaming;
}

export function validateAndSaveApiNaming(payload: unknown): ApiNamingConfig {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid API naming payload.');
  }
  const body = payload as Record<string, unknown>;

  const coreDisplayName =
    typeof body.coreDisplayName === 'string' ? body.coreDisplayName.trim() : '';
  const coreProviderName =
    typeof body.coreProviderName === 'string' ? body.coreProviderName.trim().toLowerCase() : '';
  const coreModelName =
    typeof body.coreModelName === 'string' ? body.coreModelName.trim() : '';

  if (!coreDisplayName || coreDisplayName.length > 60) {
    throw new Error('Core Engine Display Name is required (1–60 characters).');
  }
  if (!coreProviderName || !/^[a-z0-9._-]{2,40}$/.test(coreProviderName)) {
    throw new Error('Provider Name must be 2–40 lowercase letters, numbers, dots, underscores, or hyphens.');
  }
  if (!coreModelName || !/^[a-zA-Z0-9._:/-]{2,80}$/.test(coreModelName)) {
    throw new Error('Model Name must be 2–80 valid model characters (letters, numbers, ., _, :, /, -).');
  }

  if (!Array.isArray(body.entries)) {
    throw new Error('API Endpoints Registry entries must be a list.');
  }
  if (body.entries.length > 40) {
    throw new Error('API Endpoints Registry supports up to 40 entries.');
  }

  const seenNames = new Set<string>();
  const sanitizedEntries: ApiNamedEntry[] = body.entries.map((raw, idx) => {
    if (!raw || typeof raw !== 'object') {
      throw new Error(`Endpoint entry #${idx + 1} is invalid.`);
    }
    const item = raw as Record<string, unknown>;
    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim().slice(0, 60)
        : `api_${Date.now()}_${idx}`;
    const apiName = typeof item.apiName === 'string' ? item.apiName.trim() : '';
    const providerName = typeof item.providerName === 'string' ? item.providerName.trim() : '';
    const modelName = typeof item.modelName === 'string' ? item.modelName.trim() : '';
    const routePath = typeof item.routePath === 'string' ? item.routePath.trim() : '';
    const enabled = Boolean(item.enabled);

    if (!apiName || apiName.length > 80) {
      throw new Error(`Endpoint #${idx + 1} requires a valid API Name (1–80 characters).`);
    }
    const normalizedName = apiName.toLowerCase();
    if (seenNames.has(normalizedName)) {
      throw new Error(`Duplicate endpoint name detected: "${apiName}".`);
    }
    seenNames.add(normalizedName);

    if (!providerName || providerName.length > 50) {
      throw new Error(`Endpoint "${apiName}" requires a valid Provider Name.`);
    }
    if (!modelName || modelName.length > 80) {
      throw new Error(`Endpoint "${apiName}" requires a valid Model Name.`);
    }
    if (
      !routePath ||
      routePath.length > 160 ||
      (!routePath.startsWith('/') && !/^https?:\/\//i.test(routePath))
    ) {
      throw new Error(
        `Endpoint "${apiName}" route must start with "/" or "http(s)://".`,
      );
    }

    return {
      id,
      apiName,
      providerName,
      modelName,
      routePath,
      enabled,
    };
  });

  const nextConfig: ApiNamingConfig = {
    coreDisplayName,
    coreProviderName,
    coreModelName,
    entries: sanitizedEntries,
  };

  try {
    fs.writeFileSync(RUNTIME_CONFIG_PATH, JSON.stringify(nextConfig, null, 2), { mode: 0o600 });
  } catch (err) {
    console.warn('Unable to persist runtime API config to disk; keeping active in memory:', err);
  }
  runtimeApiNaming = nextConfig;
  return nextConfig;
}

export function getIntelligenceConfig(): ProviderConfig {
  const apiKey = (process.env.AI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
  return {
    displayName: runtimeApiNaming.coreDisplayName,
    provider: runtimeApiNaming.coreProviderName,
    apiKey,
    model: runtimeApiNaming.coreModelName,
  };
}

export function getIntelligenceStatus(): IntelligenceStatus {
  const cfg = getIntelligenceConfig();
  return {
    configured: Boolean(cfg.apiKey),
    provider: cfg.provider,
    model: cfg.model,
  };
}

export function isEndpointEnabled(routePath: string): boolean {
  const match = runtimeApiNaming.entries.find((e) => e.routePath === routePath);
  if (!match) return true;
  return match.enabled;
}

function createGeminiClient(apiKey: string) {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function stripWakePrefix(text: string, assistantName: string): string {
  const escaped = assistantName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^(?:hey\\s+|ok\\s+|hello\\s+|hi\\s+)?${escaped}[,\\s:]+`, 'i');
  return text.replace(pattern, '').trim();
}

function mapBrowserName(raw: string): PreferredBrowser {
  const lower = raw.toLowerCase();
  if (lower.includes('chrome')) return 'chrome';
  if (lower.includes('arc')) return 'arc';
  if (lower.includes('firefox')) return 'firefox';
  if (lower.includes('brave')) return 'brave';
  return 'safari';
}

function normalizeFolderAlias(raw: string): string | null {
  const lower = raw.trim().toLowerCase();
  if (lower === 'downloads' || lower === 'my downloads') return 'downloads';
  if (lower === 'desktop' || lower === 'my desktop') return 'desktop';
  if (lower === 'documents' || lower === 'my documents') return 'documents';
  if (lower === 'projects' || lower === 'my projects') return 'projects';
  if (lower.includes('sppyntex') || lower === 'sppy' || lower === 'my project') {
    return 'sppyntex_workspace';
  }
  return null;
}

export function routeDirectCommand(
  rawText: string,
  operatorName: string,
  assistantName: string,
  preferredBrowser: PreferredBrowser = 'safari',
  customApps: Array<{ id: string; label: string; macApp: string }> = [],
): InterpretResponse | null {
  const cfg = getIntelligenceConfig();
  const clean = stripWakePrefix(rawText.trim(), assistantName).replace(/[.?!]+$/, '').trim();
  const lower = clean.toLowerCase();

  // Time / Date queries
  if (/\b(what time|current time|time is it|what day|date today)\b/.test(lower)) {
    const nowStr = new Date().toLocaleString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
    return {
      reply: `It is currently ${nowStr}, ${operatorName}.`,
      action: {
        intent: 'system.time',
        parameters: {},
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  // System status / battery / storage / network / configured apps
  if (
    /\b(status of my system|system status|system health|diagnostics|telemetry|battery|storage|disk space|ram usage|memory usage|cpu usage|network status|configured apps|allowed apps)\b/.test(
      lower,
    )
  ) {
    return {
      reply: `Checking live system diagnostics for you now, ${operatorName}.`,
      action: {
        intent: 'system.status',
        parameters: {},
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  // Voice settings & audio output configuration questions
  if (
    /\b(syth_voice_id|voice settings|change (?:your |the )?voice|robotic voice|female voice|male voice|speech speed|voice pitch)\b/.test(
      lower,
    )
  ) {
    return {
      reply: `SPPY-OS uses your browser's native Web Speech API rather than any firmware lock or SYTH_VOICE_ID variable. Click Voice Settings on the Command Deck or open Settings & About to preview verified voices, filter by gender, adjust speed and pitch, and save your preferred voice, ${operatorName}.`,
      action: {
        intent: 'conversation.reply',
        parameters: {},
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  // Mode switching
  const modeMatches: Array<{ regex: RegExp; mode: PersonalMode; label: string }> = [
    { regex: /\b(developer|dev|coding)\s+mode\b/, mode: 'developer', label: 'Developer Mode' },
    {
      regex: /\b(cybersecurity|security|cyber|defense)\s+mode\b/,
      mode: 'cybersecurity',
      label: 'Cybersecurity Mode',
    },
    { regex: /\b(focus|deep work|pomodoro)\s+mode\b/, mode: 'focus', label: 'Focus Mode' },
    { regex: /\b(research|study)\s+mode\b/, mode: 'research', label: 'Research Mode' },
    { regex: /\b(personal|notes|tasks)\s+mode\b/, mode: 'personal', label: 'Personal Mode' },
  ];

  for (const m of modeMatches) {
    if (m.regex.test(lower)) {
      return {
        reply: `Activating ${m.label}, ${operatorName}.`,
        action: {
          intent: 'mode.switch',
          parameters: { mode: m.mode },
          requiresConfirmation: false,
        },
        engineSource: 'direct-router',
        provider: cfg.provider,
        model: cfg.model,
      };
    }
  }

  // Close current workflow
  if (/\b(close|exit|end)\s+(the\s+)?(current\s+)?(workflow|mode|session)\b/.test(lower)) {
    return {
      reply: `Closing the active workflow and returning to the primary Command Deck, ${operatorName}.`,
      action: {
        intent: 'workflow.close',
        parameters: {},
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  // Multi-step: "open Safari and search for cybersecurity news"
  const browserAndSearch = clean.match(
    /^(?:can you\s+|please\s+)?(?:open|launch|start|use)\s+(safari|google\s+chrome|chrome|arc|firefox|brave)\s+and\s+(?:search(?:\s+google)?(?:\s+for)?|look up|google)\s+(.+)$/i,
  );
  if (browserAndSearch && browserAndSearch[1] && browserAndSearch[2]) {
    const browserId = mapBrowserName(browserAndSearch[1]);
    const query = browserAndSearch[2].trim();
    const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    const steps: CommandStep[] = [
      ...(browserId === 'safari' || browserId === 'chrome' || browserId === 'arc'
        ? [
            {
              intent: 'application.launch' as const,
              parameters: { application: browserId },
              requiresConfirmation: false,
            },
          ]
        : []),
      {
        intent: 'browser.web_search',
        parameters: {
          query,
          url: searchUrl,
          preferredBrowser: browserId,
        },
        requiresConfirmation: false,
      },
    ];
    return {
      reply: `Opening ${browserId} and searching Google for "${query}", ${operatorName}.`,
      action: {
        intent: 'browser.web_search',
        parameters: {
          query,
          url: searchUrl,
          preferredBrowser: browserId,
        },
        requiresConfirmation: false,
        steps,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  // Multi-step: "open Safari and go to github.com"
  const browserAndUrl = clean.match(
    /^(?:can you\s+|please\s+)?(?:open|launch|start|use)\s+(safari|google\s+chrome|chrome|arc|firefox|brave)\s+and\s+(?:open|go to|navigate to|visit)\s+(https?:\/\/\S+|[a-z0-9.-]+\.[a-z]{2,}(?:\/\S*)?)$/i,
  );
  if (browserAndUrl && browserAndUrl[1] && browserAndUrl[2]) {
    const browserId = mapBrowserName(browserAndUrl[1]);
    const rawDest = browserAndUrl[2].trim();
    const targetUrl = /^https?:\/\//i.test(rawDest) ? rawDest : `https://${rawDest}`;
    return {
      reply: `Opening ${targetUrl} in ${browserId}, ${operatorName}.`,
      action: {
        intent: 'browser.open_url',
        parameters: {
          url: targetUrl,
          preferredBrowser: browserId,
        },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  // YouTube search & play
  const ytPlayMatch =
    lower.match(
      /(?:open|launch|go to)\s+youtube(?:\s+and\s+(?:play|search(?:\s+for)?|find|watch))?\s+(.+)$/i,
    ) ||
    lower.match(/(?:play|watch)\s+(.+?)\s+on\s+youtube$/i) ||
    lower.match(/search\s+youtube\s+(?:for\s+)?(.+)$/i);

  if (ytPlayMatch && ytPlayMatch[1]) {
    const query = clean
      .replace(
        /^.*?(?:youtube(?:\s+and\s+(?:play|search(?:\s+for)?|find|watch))?|play|watch|search\s+youtube(?:\s+for)?)\s+/i,
        '',
      )
      .replace(/\s+on\s+youtube$/i, '')
      .trim();
    const wantsPlayback = /\b(play|watch)\b/i.test(lower);
    return {
      reply: `Routing YouTube ${wantsPlayback ? 'playback' : 'search'} for "${query}", ${operatorName}.`,
      action: {
        intent: 'browser.youtube_search',
        parameters: {
          query,
          url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
          requiresPlayback: wantsPlayback,
          preferredBrowser,
        },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  if (/^(?:can you\s+)?(?:open|launch|go to)\s+youtube$/i.test(lower)) {
    return {
      reply: `Opening YouTube, ${operatorName}.`,
      action: {
        intent: 'browser.open_url',
        parameters: { url: 'https://www.youtube.com/', preferredBrowser },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  // Natural Google search expressions ("I need to search something on Google" or "search Google for ...")
  if (/^(?:i need to\s+)?search\s+(?:something\s+)?on\s+google$/i.test(lower)) {
    return {
      reply: `Opening Google Search in ${preferredBrowser}, ${operatorName}. Tell me what you'd like to search for anytime.`,
      action: {
        intent: 'browser.open_url',
        parameters: { url: 'https://www.google.com/', preferredBrowser },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  const webSearchMatch = lower.match(/^(?:search|google|look up)(?:\s+google)?\s+(?:for\s+)?(.+)$/i);
  if (webSearchMatch && webSearchMatch[1]) {
    const query = clean
      .replace(/^(?:search|google|look up)(?:\s+google)?\s+(?:for\s+)?/i, '')
      .trim();
    return {
      reply: `Searching Google for "${query}", ${operatorName}.`,
      action: {
        intent: 'browser.web_search',
        parameters: {
          query,
          url: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
          preferredBrowser,
        },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  // Controlled Folder & File operations
  const openFolderMatch = clean.match(
    /^(?:can you\s+|please\s+)?(?:open|show)\s+(downloads|my downloads|desktop|my desktop|documents|my documents|projects|my projects)(?:\s+(?:folder|directory))?(?:\s+in\s+(finder|vs\s?code|visual studio code|terminal))?$/i,
  );
  if (openFolderMatch && openFolderMatch[1]) {
    const rootId = normalizeFolderAlias(openFolderMatch[1]) || 'downloads';
    const rawApp = (openFolderMatch[2] || 'finder').toLowerCase();
    const openWith = rawApp.includes('code')
      ? 'vscode'
      : rawApp.includes('terminal')
        ? 'terminal'
        : 'finder';
    return {
      reply: `Opening your ${rootId} folder in ${openWith === 'vscode' ? 'VS Code' : openWith === 'terminal' ? 'Terminal' : 'Finder'}, ${operatorName}.`,
      action: {
        intent: 'file.operation',
        parameters: {
          fileOperation: 'open_folder',
          targetPath: rootId,
          openWith,
        },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  const openProjectMatch = clean.match(
    /^(?:can you\s+|please\s+)?open\s+(?:my\s+)?(?:sppyntex|sppy)(?:\s+project|\s+workspace)?(?:\s+in\s+(vs\s?code|visual studio code|finder|terminal))?$/i,
  );
  if (openProjectMatch) {
    const rawApp = (openProjectMatch[1] || 'vscode').toLowerCase();
    const openWith = rawApp.includes('finder')
      ? 'finder'
      : rawApp.includes('terminal')
        ? 'terminal'
        : 'vscode';
    if (openWith === 'vscode') {
      return {
        reply: `Opening your SPPyntex project in VS Code, ${operatorName}.`,
        action: {
          intent: 'application.launch',
          parameters: { application: 'sppyntex_workspace' },
          requiresConfirmation: false,
        },
        engineSource: 'direct-router',
        provider: cfg.provider,
        model: cfg.model,
      };
    }
    return {
      reply: `Opening your SPPyntex project in ${openWith === 'finder' ? 'Finder' : 'Terminal'}, ${operatorName}.`,
      action: {
        intent: 'file.operation',
        parameters: {
          fileOperation: 'open_folder',
          targetPath: 'sppyntex_workspace',
          openWith,
        },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  const locateFileMatch = clean.match(
    /^(?:find|locate|search for)\s+(?:file\s+|files\s+|folder\s+)?["']?([^"']+?)["']?(?:\s+in\s+(downloads|desktop|documents|projects|sppy))?$/i,
  );
  if (locateFileMatch && locateFileMatch[1] && !/\b(youtube|google|web)\b/i.test(lower)) {
    const query = locateFileMatch[1].trim();
    const directory = locateFileMatch[2] ? normalizeFolderAlias(locateFileMatch[2]) || undefined : undefined;
    return {
      reply: `Searching approved Mac directories for "${query}", ${operatorName}.`,
      action: {
        intent: 'file.operation',
        parameters: {
          fileOperation: 'locate_files',
          query,
          directory,
        },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  const createFolderMatch = clean.match(
    /^(?:create|make)\s+(?:a\s+)?(?:new\s+)?folder\s+(?:named\s+|called\s+)?["']?([a-zA-Z0-9._ -]{1,60})["']?\s+in\s+(downloads|desktop|documents|projects)$/i,
  );
  if (createFolderMatch && createFolderMatch[1] && createFolderMatch[2]) {
    const folderName = createFolderMatch[1].trim();
    const rootName = createFolderMatch[2].trim();
    const capitalizedRoot = rootName.charAt(0).toUpperCase() + rootName.slice(1).toLowerCase();
    return {
      reply: `Ready to create folder "${folderName}" inside ~/${capitalizedRoot}, ${operatorName}.`,
      action: {
        intent: 'file.operation',
        parameters: {
          fileOperation: 'create_folder',
          targetPath: `~/${capitalizedRoot}/${folderName}`,
        },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  // SPPyntex ecosystem URLs
  if (/\b(sppyntex security|security platform)\b/.test(lower)) {
    return {
      reply: `Opening SPPyntex Security, ${operatorName}.`,
      action: {
        intent: 'browser.open_url',
        parameters: { url: 'https://sppyntexsecurity.netlify.app/', preferredBrowser },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }
  if (/\b(cyber attack simulator|attack simulator|simulator)\b/.test(lower)) {
    return {
      reply: `Opening the SPPyntex Cyber Attack Simulator, ${operatorName}.`,
      action: {
        intent: 'browser.open_url',
        parameters: { url: 'https://sppyntex.netlify.app/', preferredBrowser },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }
  if (/\b(sppyntex website|sppyntex portal|open sppyntex)\b/.test(lower)) {
    return {
      reply: `Opening the official SPPyntex portal, ${operatorName}.`,
      action: {
        intent: 'browser.open_url',
        parameters: { url: 'https://sppyntex.vercel.app/', preferredBrowser },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }
  if (/\b(open github|my github)\b/.test(lower)) {
    return {
      reply: `Opening your GitHub profile, ${operatorName}.`,
      action: {
        intent: 'browser.open_url',
        parameters: { url: 'https://github.com/safalpanta916-crypto', preferredBrowser },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }
  if (/\b(open linkedin|my linkedin|linkedin profile)\b/.test(lower)) {
    return {
      reply: `Opening your LinkedIn profile, ${operatorName}.`,
      action: {
        intent: 'browser.open_url',
        parameters: { url: 'https://www.linkedin.com/in/safal-panta-a69958415/', preferredBrowser },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  // Natural browser launch ("Can you launch my browser?")
  if (/^(?:can you\s+|please\s+)?(?:open|launch|start|get)\s+(?:my\s+)?browser(?:\s+running)?$/i.test(lower)) {
    const browserApp =
      preferredBrowser === 'chrome' || preferredBrowser === 'arc' || preferredBrowser === 'safari'
        ? preferredBrowser
        : 'safari';
    return {
      reply: `Launching your configured browser (${browserApp}), ${operatorName}.`,
      action: {
        intent: 'application.launch',
        parameters: { application: browserApp },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  // Application launching (natural phrasing: "open X", "can you launch X", "get Safari running")
  const appAliases: Array<{ id: string; patterns: RegExp[]; label: string }> = [
    { id: 'vscode', patterns: [/\b(vs\s?code|visual studio code|code editor)\b/], label: 'VS Code' },
    { id: 'terminal', patterns: [/\b(terminal|shell|iterm)\b/], label: 'Terminal' },
    { id: 'finder', patterns: [/\b(finder|files)\b/], label: 'Finder' },
    { id: 'safari', patterns: [/\b(safari)\b/], label: 'Safari' },
    { id: 'chrome', patterns: [/\b(chrome|google chrome)\b/], label: 'Google Chrome' },
    { id: 'arc', patterns: [/\b(arc browser|arc)\b/], label: 'Arc' },
    {
      id: 'system_settings',
      patterns: [/\b(system settings|system preferences|mac settings|mac preferences)\b/],
      label: 'System Settings',
    },
    { id: 'calendar', patterns: [/\b(calendar|apple calendar)\b/], label: 'Calendar' },
    { id: 'notes', patterns: [/\b(notes app|apple notes|\bnotes\b)\b/], label: 'Notes' },
    {
      id: 'sppyntex_workspace',
      patterns: [/\b(sppyntex project|my sppyntex project|workspace folder)\b/],
      label: 'SPPyntex Project',
    },
    ...customApps.map((c) => ({
      id: c.id,
      patterns: [
        new RegExp(`\\b${c.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').toLowerCase()}\\b`),
        new RegExp(`\\b${c.macApp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').toLowerCase()}\\b`),
      ],
      label: c.label,
    })),
  ];

  const isLaunchIntent =
    /^(?:can you\s+|please\s+|could you\s+)?(?:open|launch|start|run|get)\b/.test(lower) ||
    /\b(?:running|open)\s*$/.test(lower);

  if (isLaunchIntent) {
    for (const app of appAliases) {
      if (app.patterns.some((p) => p.test(lower))) {
        return {
          reply: `Dispatching launch command for ${app.label} to your local companion, ${operatorName}.`,
          action: {
            intent: 'application.launch',
            parameters: { application: app.id },
            requiresConfirmation: app.id === 'terminal',
            sensitiveReason:
              app.id === 'terminal' ? 'Launching local macOS Terminal requires explicit approval.' : undefined,
          },
          engineSource: 'direct-router',
          provider: cfg.provider,
          model: cfg.model,
        };
      }
    }
  }

  return null;
}

export async function interpretNaturalCommand(input: {
  message: string;
  operatorName: string;
  assistantName: string;
  preferredBrowser: PreferredBrowser;
  companionConnected: boolean;
  customApps?: Array<{ id: string; label: string; macApp: string }>;
  history: Array<{ role: 'operator' | 'assistant'; text: string }>;
}): Promise<InterpretResponse> {
  const customApps = Array.isArray(input.customApps) ? input.customApps : [];
  const direct = routeDirectCommand(
    input.message,
    input.operatorName,
    input.assistantName,
    input.preferredBrowser,
    customApps,
  );
  if (direct) {
    return direct;
  }

  const cfg = getIntelligenceConfig();
  if (!cfg.apiKey) {
    return {
      reply: `${input.assistantName} Direct Router did not match a local command, and the server Intelligence Core key is not configured yet. Configure GEMINI_API_KEY in the server environment to enable full conversational reasoning.`,
      action: {
        intent: 'conversation.reply',
        parameters: {},
        requiresConfirmation: false,
      },
      engineSource: 'unconfigured',
      provider: cfg.provider,
      model: cfg.model,
      warning: 'Intelligence Core key is not configured on the server.',
    };
  }

  if (cfg.provider !== 'gemini' && cfg.provider !== 'google') {
    throw new Error(`Provider "${cfg.provider}" requires an adapter; default configured provider is "gemini".`);
  }

  const ai = createGeminiClient(cfg.apiKey);
  const allowedAppList = [
    ...APPROVED_APPLICATIONS.map((a) => `${a.id} (${a.label})`),
    ...customApps.map((c) => `${c.id} (${c.label})`),
  ].join(', ');
  const ecosystemList = SPPYNTEX_ECOSYSTEM.map((e) => `${e.name}: ${e.url}`).join('\n');

  const systemInstruction = `You are ${input.assistantName}, the Personal Intelligence voice and command interface inside SPPY-OS, designed and developed by Safal Panta (Founder of SPPyntex).
Never refer to yourself as an "AI", "AI Assistant", or "AI Chatbot". Speak concisely, calmly, and clearly like a sharp personal command system addressing ${input.operatorName}.
Keep spoken replies natural, crisp, and usually under 3 sentences unless explaining a technical concept in detail.

Classify the operator's input into a structured command intent from this strict registry:
- "conversation.reply": answering questions, explaining technical topics, or natural dialogue.
- "application.launch": launching an approved macOS app. Must choose application from: ${allowedAppList}.
- "browser.open_url": opening an https:// website (e.g. GitHub, SPPyntex portals, YouTube home).
- "browser.youtube_search": searching or playing content on YouTube. Extract clean search query and set requiresPlayback=true if the user asks to play/watch.
- "browser.web_search": searching the web via Google. Extract clean search query.
- "file.operation": controlled Mac file/folder operation inside approved directories (downloads, desktop, documents, projects, sppyntex_workspace). Choose fileOperation from: open_folder, open_file, locate_files, create_folder, create_text_file, read_file. Always set requiresConfirmation=true for read_file or create_text_file.
- "mode.switch": switching SPPY-OS mode to one of: developer, cybersecurity, focus, research, personal.
- "system.status": checking CPU/RAM/storage/battery/network/companion/configured apps status.
- "system.time": checking current time or date.
- "security.lookup": running a DNS, IP, or domain inspection in the Security Toolbox.
- "workflow.close": returning to the main Command Deck.

For multi-step requests (such as "open Safari and search for cybersecurity news"), populate the optional "steps" array with up to 3 ordered sub-actions (each specifying intent, application/query/url/preferredBrowser/fileOperation/targetPath).

Official SPPyntex ecosystem URLs:
${ecosystemList}

Voice & Audio Configuration Facts:
- SPPY-OS speech synthesis uses the browser-native Web Speech API (window.speechSynthesis).
- There is NO SYTH_VOICE_ID environment variable and audio is NOT locked to core firmware.
- Direct any voice customization requests to Voice Settings (Command Deck Voice Settings button or Settings & System Identity -> Voice Settings).

Operator preferred browser: ${input.preferredBrowser}.
Local macOS companion connected: ${input.companionConnected ? 'yes' : 'no'}.
If the user asks to perform a local macOS action and the local companion is disconnected, still return the structured intent and politely note that the local companion must be connected on their Mac.`;

  const recentContext = input.history
    .slice(-6)
    .map((h) => `${h.role === 'operator' ? input.operatorName : input.assistantName}: ${h.text}`)
    .join('\n');

  const prompt = recentContext
    ? `Recent conversation:\n${recentContext}\n\nLatest operator request:\n${input.message}`
    : input.message;

  const response = await ai.models.generateContent({
    model: cfg.model,
    contents: prompt,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: {
            type: Type.STRING,
            description: 'Concise, natural response from the assistant.',
          },
          intent: {
            type: Type.STRING,
            description:
              'One of: conversation.reply, application.launch, browser.open_url, browser.youtube_search, browser.web_search, file.operation, mode.switch, system.status, system.time, security.lookup, workflow.close',
          },
          application: {
            type: Type.STRING,
            description: 'Approved application id if intent is application.launch',
          },
          url: {
            type: Type.STRING,
            description: 'Safe https:// URL if intent is browser.open_url',
          },
          query: {
            type: Type.STRING,
            description: 'Search query for browser.youtube_search, browser.web_search, or file locate_files',
          },
          preferredBrowser: {
            type: Type.STRING,
            description: 'Optional browser override: safari, chrome, arc, firefox, brave',
          },
          fileOperation: {
            type: Type.STRING,
            description: 'One of: open_folder, open_file, locate_files, create_folder, create_text_file, read_file',
          },
          targetPath: {
            type: Type.STRING,
            description: 'Approved directory alias (downloads, desktop, documents, projects, sppyntex_workspace) or ~/... path',
          },
          directory: {
            type: Type.STRING,
            description: 'Optional directory hint for locate_files',
          },
          openWith: {
            type: Type.STRING,
            description: 'finder, vscode, terminal, or default',
          },
          content: {
            type: Type.STRING,
            description: 'Text content when fileOperation is create_text_file',
          },
          mode: {
            type: Type.STRING,
            description: 'One of developer, cybersecurity, focus, research, personal if intent is mode.switch',
          },
          domain: {
            type: Type.STRING,
            description: 'Target domain if intent is security.lookup',
          },
          lookupType: {
            type: Type.STRING,
            description: 'dns, ip, or domain if intent is security.lookup',
          },
          requiresPlayback: {
            type: Type.BOOLEAN,
            description: 'True if user asked to play or watch on YouTube',
          },
          requiresConfirmation: {
            type: Type.BOOLEAN,
            description: 'True for sensitive actions like Terminal, reading files, or writing files',
          },
          steps: {
            type: Type.ARRAY,
            description: 'Optional sequence of up to 3 sub-actions for multi-step commands',
            items: {
              type: Type.OBJECT,
              properties: {
                intent: { type: Type.STRING },
                application: { type: Type.STRING },
                url: { type: Type.STRING },
                query: { type: Type.STRING },
                preferredBrowser: { type: Type.STRING },
                fileOperation: { type: Type.STRING },
                targetPath: { type: Type.STRING },
                openWith: { type: Type.STRING },
                requiresPlayback: { type: Type.BOOLEAN },
                requiresConfirmation: { type: Type.BOOLEAN },
              },
              required: ['intent'],
            },
          },
        },
        required: ['reply', 'intent'],
      },
    },
  });

  const rawJson = (response.text || '{}').trim();
  const parsed = JSON.parse(rawJson) as {
    reply?: string;
    intent?: CommandAction['intent'];
    application?: string;
    url?: string;
    query?: string;
    preferredBrowser?: PreferredBrowser;
    fileOperation?: FileOperationType;
    targetPath?: string;
    directory?: string;
    openWith?: 'finder' | 'vscode' | 'terminal' | 'default';
    content?: string;
    mode?: PersonalMode;
    domain?: string;
    lookupType?: 'dns' | 'ip' | 'domain';
    requiresPlayback?: boolean;
    requiresConfirmation?: boolean;
    steps?: Array<{
      intent?: CommandStep['intent'];
      application?: string;
      url?: string;
      query?: string;
      preferredBrowser?: PreferredBrowser;
      fileOperation?: FileOperationType;
      targetPath?: string;
      openWith?: 'finder' | 'vscode' | 'terminal' | 'default';
      requiresPlayback?: boolean;
      requiresConfirmation?: boolean;
    }>;
  };

  const validIntents: CommandAction['intent'][] = [
    'conversation.reply',
    'application.launch',
    'browser.open_url',
    'browser.youtube_search',
    'browser.web_search',
    'file.operation',
    'mode.switch',
    'system.status',
    'system.time',
    'security.lookup',
    'workflow.close',
  ];

  const intent: CommandAction['intent'] = validIntents.includes(parsed.intent as CommandAction['intent'])
    ? (parsed.intent as CommandAction['intent'])
    : 'conversation.reply';

  const sanitizeUrl = (u?: string, i?: CommandAction['intent'], q?: string) => {
    let safe = u && /^https:\/\//i.test(u) ? u : undefined;
    if (i === 'browser.youtube_search' && q) {
      safe = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
    } else if (i === 'browser.web_search' && q) {
      safe = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
    }
    return safe;
  };

  const safeUrl = sanitizeUrl(parsed.url, intent, parsed.query);

  const sanitizedSteps: CommandStep[] | undefined = Array.isArray(parsed.steps)
    ? parsed.steps
        .slice(0, 3)
        .filter((s) => {
          const stepIntent = s?.intent as string | undefined;
          return (
            Boolean(stepIntent) &&
            stepIntent !== 'conversation.reply' &&
            validIntents.includes(stepIntent as CommandAction['intent'])
          );
        })
        .map((s) => {
          const stepIntent = s.intent as CommandStep['intent'];
          return {
            intent: stepIntent,
            parameters: {
              application: s.application,
              url: sanitizeUrl(s.url, stepIntent, s.query),
              query: s.query,
              preferredBrowser: s.preferredBrowser,
              fileOperation: s.fileOperation,
              targetPath: s.targetPath,
              openWith: s.openWith,
              requiresPlayback: Boolean(s.requiresPlayback),
            },
            requiresConfirmation:
              Boolean(s.requiresConfirmation) ||
              s.fileOperation === 'read_file' ||
              s.fileOperation === 'create_text_file',
          };
        })
    : undefined;

  const mustConfirm =
    Boolean(parsed.requiresConfirmation) ||
    parsed.fileOperation === 'read_file' ||
    parsed.fileOperation === 'create_text_file' ||
    parsed.application === 'terminal';

  return {
    reply: parsed.reply || 'Command processed.',
    action: {
      intent,
      parameters: {
        application: parsed.application,
        url: safeUrl,
        query: parsed.query,
        preferredBrowser: parsed.preferredBrowser,
        fileOperation: parsed.fileOperation,
        targetPath: parsed.targetPath,
        directory: parsed.directory,
        openWith: parsed.openWith,
        content: parsed.content,
        mode: parsed.mode,
        domain: parsed.domain,
        lookupType: parsed.lookupType,
        requiresPlayback: Boolean(parsed.requiresPlayback),
      },
      requiresConfirmation: mustConfirm,
      steps: sanitizedSteps && sanitizedSteps.length > 0 ? sanitizedSteps : undefined,
    },
    engineSource: 'intelligence-core',
    provider: cfg.provider,
    model: cfg.model,
  };
}

export async function runResearchQuery(query: string): Promise<{
  summary: string;
  keyPoints: string[];
  sources: Array<{ title: string; url: string }>;
  configured: boolean;
}> {
  const cfg = getIntelligenceConfig();
  if (!cfg.apiKey) {
    return {
      configured: false,
      summary:
        'Server Intelligence Core key is not configured. Add GEMINI_API_KEY in the server environment to enable live research synthesis.',
      keyPoints: [],
      sources: [],
    };
  }

  const ai = createGeminiClient(cfg.apiKey);
  const response = await ai.models.generateContent({
    model: cfg.model,
    contents: `Research the following topic and provide a clear, factual engineering/security briefing with concise key takeaways:\n\n${query}`,
    config: {
      tools: [{ googleSearch: {} }],
      systemInstruction:
        'Provide objective, well-structured technical research summaries. Never refer to yourself as an AI or Chatbot.',
    },
  });

  const text = response.text || 'No research summary returned.';
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- ') || l.startsWith('* '))
    .map((l) => l.replace(/^[-*]\s+/, ''))
    .slice(0, 6);

  const groundingChunks =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sources: Array<{ title: string; url: string }> = [];
  for (const chunk of groundingChunks) {
    if (chunk.web?.uri && /^https?:\/\//i.test(chunk.web.uri)) {
      sources.push({
        title: chunk.web.title || chunk.web.uri,
        url: chunk.web.uri,
      });
    }
  }

  return {
    configured: true,
    summary: text,
    keyPoints: lines,
    sources: sources.slice(0, 6),
  };
}
