import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import type {
  ApiNamedEntry,
  ApiNamingConfig,
  CommandAction,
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
  const pattern = new RegExp(`^(?:hey\\s+|ok\\s+|hello\\s+)?${escaped}[,\\s:]+`, 'i');
  return text.replace(pattern, '').trim();
}

export function routeDirectCommand(
  rawText: string,
  operatorName: string,
  assistantName: string,
): InterpretResponse | null {
  const cfg = getIntelligenceConfig();
  const clean = stripWakePrefix(rawText.trim(), assistantName);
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

  // System status
  if (/\b(status of my system|system status|system health|diagnostics|telemetry)\b/.test(lower)) {
    return {
      reply: `Pulling live system telemetry for you now, ${operatorName}.`,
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

  // YouTube search & play
  const ytPlayMatch =
    lower.match(
      /(?:open|launch|go to)\s+youtube(?:\s+and\s+(?:play|search(?:\s+for)?|find|watch))?\s+(.+)$/i,
    ) ||
    lower.match(/(?:play|watch)\s+(.+?)\s+on\s+youtube$/i) ||
    lower.match(/search\s+youtube\s+(?:for\s+)?(.+)$/i);

  if (ytPlayMatch && ytPlayMatch[1]) {
    const query = clean
      .replace(/^.*?(?:youtube(?:\s+and\s+(?:play|search(?:\s+for)?|find|watch))?|play|watch|search\s+youtube(?:\s+for)?)\s+/i, '')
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
        },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  if (/^(open|launch)\s+youtube$/i.test(lower)) {
    return {
      reply: `Preparing YouTube access, ${operatorName}.`,
      action: {
        intent: 'browser.open_url',
        parameters: { url: 'https://www.youtube.com/' },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  // Google / web search
  const webSearchMatch = lower.match(/^(?:search|google|look up)(?:\s+google)?\s+(?:for\s+)?(.+)$/i);
  if (webSearchMatch && webSearchMatch[1]) {
    const query = clean.replace(/^(?:search|google|look up)(?:\s+google)?\s+(?:for\s+)?/i, '').trim();
    return {
      reply: `Searching for "${query}", ${operatorName}.`,
      action: {
        intent: 'browser.web_search',
        parameters: {
          query,
          url: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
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
        parameters: { url: 'https://sppyntexsecurity.netlify.app/' },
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
        parameters: { url: 'https://sppyntex.netlify.app/' },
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
        parameters: { url: 'https://sppyntex.vercel.app/' },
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
        parameters: { url: 'https://github.com/safalpanta916-crypto' },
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
        parameters: { url: 'https://www.linkedin.com/in/safal-panta-a69958415/' },
        requiresConfirmation: false,
      },
      engineSource: 'direct-router',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  // Application launching
  const appAliases: Array<{ id: string; patterns: RegExp[]; label: string }> = [
    { id: 'vscode', patterns: [/\b(vs\s?code|visual studio code|code editor)\b/], label: 'VS Code' },
    { id: 'terminal', patterns: [/\b(terminal|shell|iterm)\b/], label: 'Terminal' },
    { id: 'finder', patterns: [/\b(finder|files)\b/], label: 'Finder' },
    { id: 'safari', patterns: [/\b(safari)\b/], label: 'Safari' },
    { id: 'chrome', patterns: [/\b(chrome|google chrome)\b/], label: 'Google Chrome' },
    { id: 'arc', patterns: [/\b(arc browser|open arc|launch arc)\b/], label: 'Arc' },
    { id: 'notes', patterns: [/\b(notes app|apple notes|open notes)\b/], label: 'Notes' },
    {
      id: 'sppyntex_workspace',
      patterns: [/\b(sppyntex project|my sppyntex project|workspace folder)\b/],
      label: 'SPPyntex Project',
    },
  ];

  if (/^(open|launch|start|run)\b/.test(lower)) {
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
  history: Array<{ role: 'operator' | 'assistant'; text: string }>;
}): Promise<InterpretResponse> {
  const direct = routeDirectCommand(input.message, input.operatorName, input.assistantName);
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
  const allowedAppList = APPROVED_APPLICATIONS.map((a) => `${a.id} (${a.label})`).join(', ');
  const ecosystemList = SPPYNTEX_ECOSYSTEM.map((e) => `${e.name}: ${e.url}`).join('\n');

  const systemInstruction = `You are ${input.assistantName}, the Personal Intelligence voice and command interface inside SPPY-OS, designed and developed by Safal Panta (Founder of SPPyntex).
Never refer to yourself as an "AI", "AI Assistant", or "AI Chatbot". Speak concisely, calmly, and clearly like a sharp personal command system addressing ${input.operatorName}.
Keep spoken replies natural, crisp, and usually under 3 sentences unless explaining a technical concept in detail.

Classify the operator's input into a structured command intent from this strict registry:
- "conversation.reply": answering questions, explaining technical topics (e.g. DNS, networking, coding), or natural dialogue.
- "application.launch": launching an approved macOS app. Must choose application from: ${allowedAppList}.
- "browser.open_url": opening an https:// website (e.g. GitHub, SPPyntex portals, YouTube home).
- "browser.youtube_search": searching or playing content on YouTube. Extract clean search query and set requiresPlayback=true if the user asks to play/watch.
- "browser.web_search": searching the web via Google. Extract clean search query.
- "mode.switch": switching SPPY-OS mode to one of: developer, cybersecurity, focus, research, personal.
- "system.status": checking CPU/RAM/battery/companion status.
- "system.time": checking current time or date.
- "security.lookup": running a DNS, IP, or domain inspection in the Security Toolbox.
- "workflow.close": returning to the main Command Deck.

Official SPPyntex ecosystem URLs:
${ecosystemList}

Voice & Audio Configuration Facts:
- SPPY-OS speech synthesis uses the browser-native Web Speech API (window.speechSynthesis).
- There is NO SYTH_VOICE_ID environment variable and audio is NOT locked to core firmware. Never claim audio is locked or ask the operator to edit SYTH_VOICE_ID.
- If asked about changing voice, male/female profiles, speed, pitch, or improving voice quality, direct the operator to Voice Settings (accessible from the Command Deck Voice Settings button or Settings & About -> Voice Settings) to preview verified system voices, filter by gender, adjust speed/pitch, and save or restore defaults.

Operator preferred browser: ${input.preferredBrowser}.
Local macOS companion connected: ${input.companionConnected ? 'yes' : 'no'}.
If the user asks to launch a macOS app and the local companion is disconnected, still return intent "application.launch" and politely mention that the local companion must be connected on their Mac.`;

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
              'One of: conversation.reply, application.launch, browser.open_url, browser.youtube_search, browser.web_search, mode.switch, system.status, system.time, security.lookup, workflow.close',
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
            description: 'Search query if intent is browser.youtube_search or browser.web_search',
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
            description: 'True only for sensitive desktop actions like launching Terminal',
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
    mode?: PersonalMode;
    domain?: string;
    lookupType?: 'dns' | 'ip' | 'domain';
    requiresPlayback?: boolean;
    requiresConfirmation?: boolean;
  };

  const validIntents: CommandAction['intent'][] = [
    'conversation.reply',
    'application.launch',
    'browser.open_url',
    'browser.youtube_search',
    'browser.web_search',
    'mode.switch',
    'system.status',
    'system.time',
    'security.lookup',
    'workflow.close',
  ];

  const intent: CommandAction['intent'] = validIntents.includes(parsed.intent as CommandAction['intent'])
    ? (parsed.intent as CommandAction['intent'])
    : 'conversation.reply';

  let safeUrl = parsed.url;
  if (safeUrl && !/^https:\/\//i.test(safeUrl)) {
    safeUrl = undefined;
  }
  if (intent === 'browser.youtube_search' && parsed.query) {
    safeUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(parsed.query)}`;
  } else if (intent === 'browser.web_search' && parsed.query) {
    safeUrl = `https://www.google.com/search?q=${encodeURIComponent(parsed.query)}`;
  }

  return {
    reply: parsed.reply || 'Command processed.',
    action: {
      intent,
      parameters: {
        application: parsed.application,
        url: safeUrl,
        query: parsed.query,
        mode: parsed.mode,
        domain: parsed.domain,
        lookupType: parsed.lookupType,
        requiresPlayback: Boolean(parsed.requiresPlayback),
      },
      requiresConfirmation: Boolean(parsed.requiresConfirmation),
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
