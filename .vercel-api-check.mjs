// server/app.ts
import express from "express";
import dotenv from "dotenv";
import os2 from "node:os";

// server/intelligence.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GoogleGenAI, Type } from "@google/genai";

// src/shared/ecosystem.ts
var SPPYNTEX_ECOSYSTEM = [
  {
    id: "sppyntex-main",
    name: "SPPyntex Official Portal",
    category: "Parent Organization",
    url: "https://sppyntex.vercel.app/",
    description: "Primary digital headquarters of SPPyntex \u2014 showcasing engineering systems, vision, and core initiatives founded by Safal Panta.",
    iconKey: "globe"
  },
  {
    id: "sppyntex-security",
    name: "SPPyntex Security",
    category: "Cybersecurity Platform",
    url: "https://sppyntexsecurity.netlify.app/",
    description: "Dedicated cybersecurity platform delivering defense workflows, threat intelligence, and security analysis tools.",
    iconKey: "shield"
  },
  {
    id: "sppyntex-simulator",
    name: "Cyber Attack Simulator",
    category: "Training & Simulation",
    url: "https://sppyntex.netlify.app/",
    description: "Interactive cyber attack simulation environment built for defensive readiness, scenario analysis, and security training.",
    iconKey: "radar"
  },
  {
    id: "sppyntex-platform",
    name: "SPPyntex Lab Platform",
    category: "Ecosystem Platform",
    url: "https://sppy.lovable.app/",
    description: "Extended SPPyntex digital workspace and connected web platform within the personal engineering ecosystem.",
    iconKey: "layers"
  },
  {
    id: "safal-github",
    name: "GitHub \u2014 Safal Panta",
    category: "Source & Engineering",
    url: "https://github.com/safalpanta916-crypto",
    description: "Official GitHub repositories, open engineering builds, and technical development archives by Safal Panta.",
    iconKey: "github"
  },
  {
    id: "safal-linkedin",
    name: "LinkedIn \u2014 Safal Panta",
    category: "Founder Profile",
    url: "https://www.linkedin.com/in/safal-panta-a69958415/",
    description: "Official professional profile of Safal Panta, Founder of SPPyntex and Creator of SPPY-OS.",
    iconKey: "linkedin"
  }
];
var APPROVED_APPLICATIONS = [
  {
    id: "vscode",
    label: "VS Code",
    category: "development",
    macAppName: "Visual Studio Code",
    description: "Primary code editor and workspace"
  },
  {
    id: "terminal",
    label: "Terminal",
    category: "system",
    macAppName: "Terminal",
    description: "macOS command-line shell"
  },
  {
    id: "finder",
    label: "Finder",
    category: "system",
    macAppName: "Finder",
    description: "macOS file system explorer"
  },
  {
    id: "safari",
    label: "Safari",
    category: "browser",
    macAppName: "Safari",
    description: "Apple native web browser"
  },
  {
    id: "chrome",
    label: "Google Chrome",
    category: "browser",
    macAppName: "Google Chrome",
    description: "Chromium web browser"
  },
  {
    id: "arc",
    label: "Arc",
    category: "browser",
    macAppName: "Arc",
    description: "Modern workspace browser"
  },
  {
    id: "notes",
    label: "Notes",
    category: "productivity",
    macAppName: "Notes",
    description: "Quick desktop notes"
  },
  {
    id: "sppyntex_workspace",
    label: "SPPyntex Project",
    category: "development",
    macAppName: "Visual Studio Code",
    description: "Configured SPPyntex local project folder"
  }
];

// server/intelligence.ts
var RUNTIME_CONFIG_PATH = process.env.VERCEL ? path.join(os.tmpdir(), "sppy-runtime-config.json") : path.resolve(process.cwd(), ".sppy-runtime-config.json");
var DEFAULT_SERVER_API_ENTRIES = [
  {
    id: "api_command",
    apiName: "Command Interpreter API",
    providerName: "gemini",
    modelName: "gemini-4-hydrogen",
    routePath: "/api/command/interpret",
    enabled: true
  },
  {
    id: "api_research",
    apiName: "Research Briefing API",
    providerName: "gemini",
    modelName: "gemini-4-hydrogen",
    routePath: "/api/research/query",
    enabled: true
  },
  {
    id: "api_dns",
    apiName: "DNS Lookup API",
    providerName: "sppy-os-server",
    modelName: "node-dns-promises",
    routePath: "/api/security/dns",
    enabled: true
  },
  {
    id: "api_domain",
    apiName: "Domain & TLS Inspection API",
    providerName: "sppy-os-server",
    modelName: "node-tls-inspector",
    routePath: "/api/security/domain-info",
    enabled: true
  },
  {
    id: "api_ip",
    apiName: "Public IP & RDAP API",
    providerName: "sppy-os-server",
    modelName: "arin-rdap",
    routePath: "/api/security/ip-lookup",
    enabled: true
  },
  {
    id: "api_companion",
    apiName: "macOS Companion Bridge",
    providerName: "local-companion",
    modelName: "darwin-execfile",
    routePath: "http://127.0.0.1:4848",
    enabled: true
  }
];
function getDefaultApiNaming() {
  const envProvider = (process.env.AI_PROVIDER || "").trim().toLowerCase();
  return {
    coreDisplayName: "SPPY Core Engine",
    coreProviderName: envProvider === "google" || !envProvider ? "gemini" : envProvider,
    coreModelName: (process.env.AI_MODEL || "gemini-4-hydrogen").trim() || "gemini-4-hydrogen",
    entries: DEFAULT_SERVER_API_ENTRIES
  };
}
function loadPersistedApiNaming() {
  const fallback = getDefaultApiNaming();
  try {
    if (!fs.existsSync(RUNTIME_CONFIG_PATH)) return fallback;
    const raw = fs.readFileSync(RUNTIME_CONFIG_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return {
      coreDisplayName: typeof parsed.coreDisplayName === "string" && parsed.coreDisplayName.trim() ? parsed.coreDisplayName.trim() : fallback.coreDisplayName,
      coreProviderName: typeof parsed.coreProviderName === "string" && parsed.coreProviderName.trim() ? parsed.coreProviderName.trim().toLowerCase() : fallback.coreProviderName,
      coreModelName: typeof parsed.coreModelName === "string" && parsed.coreModelName.trim() ? parsed.coreModelName.trim() : fallback.coreModelName,
      entries: Array.isArray(parsed.entries) ? parsed.entries : fallback.entries
    };
  } catch {
    return fallback;
  }
}
var runtimeApiNaming = loadPersistedApiNaming();
function getRuntimeApiNaming() {
  return runtimeApiNaming;
}
function validateAndSaveApiNaming(payload) {
  if (!payload || typeof payload !== "object") {
    throw new Error("Invalid API naming payload.");
  }
  const body = payload;
  const coreDisplayName = typeof body.coreDisplayName === "string" ? body.coreDisplayName.trim() : "";
  const coreProviderName = typeof body.coreProviderName === "string" ? body.coreProviderName.trim().toLowerCase() : "";
  const coreModelName = typeof body.coreModelName === "string" ? body.coreModelName.trim() : "";
  if (!coreDisplayName || coreDisplayName.length > 60) {
    throw new Error("Core Engine Display Name is required (1\u201360 characters).");
  }
  if (!coreProviderName || !/^[a-z0-9._-]{2,40}$/.test(coreProviderName)) {
    throw new Error("Provider Name must be 2\u201340 lowercase letters, numbers, dots, underscores, or hyphens.");
  }
  if (!coreModelName || !/^[a-zA-Z0-9._:/-]{2,80}$/.test(coreModelName)) {
    throw new Error("Model Name must be 2\u201380 valid model characters (letters, numbers, ., _, :, /, -).");
  }
  if (!Array.isArray(body.entries)) {
    throw new Error("API Endpoints Registry entries must be a list.");
  }
  if (body.entries.length > 40) {
    throw new Error("API Endpoints Registry supports up to 40 entries.");
  }
  const seenNames = /* @__PURE__ */ new Set();
  const sanitizedEntries = body.entries.map((raw, idx) => {
    if (!raw || typeof raw !== "object") {
      throw new Error(`Endpoint entry #${idx + 1} is invalid.`);
    }
    const item = raw;
    const id = typeof item.id === "string" && item.id.trim() ? item.id.trim().slice(0, 60) : `api_${Date.now()}_${idx}`;
    const apiName = typeof item.apiName === "string" ? item.apiName.trim() : "";
    const providerName = typeof item.providerName === "string" ? item.providerName.trim() : "";
    const modelName = typeof item.modelName === "string" ? item.modelName.trim() : "";
    const routePath = typeof item.routePath === "string" ? item.routePath.trim() : "";
    const enabled = Boolean(item.enabled);
    if (!apiName || apiName.length > 80) {
      throw new Error(`Endpoint #${idx + 1} requires a valid API Name (1\u201380 characters).`);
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
    if (!routePath || routePath.length > 160 || !routePath.startsWith("/") && !/^https?:\/\//i.test(routePath)) {
      throw new Error(
        `Endpoint "${apiName}" route must start with "/" or "http(s)://".`
      );
    }
    return {
      id,
      apiName,
      providerName,
      modelName,
      routePath,
      enabled
    };
  });
  const nextConfig = {
    coreDisplayName,
    coreProviderName,
    coreModelName,
    entries: sanitizedEntries
  };
  try {
    fs.writeFileSync(RUNTIME_CONFIG_PATH, JSON.stringify(nextConfig, null, 2), { mode: 384 });
  } catch (err) {
    console.warn("Unable to persist runtime API config to disk; keeping active in memory:", err);
  }
  runtimeApiNaming = nextConfig;
  return nextConfig;
}
function getIntelligenceConfig() {
  const apiKey = (process.env.AI_API_KEY || process.env.GEMINI_API_KEY || "").trim();
  return {
    displayName: runtimeApiNaming.coreDisplayName,
    provider: runtimeApiNaming.coreProviderName,
    apiKey,
    model: runtimeApiNaming.coreModelName
  };
}
function getIntelligenceStatus() {
  const cfg = getIntelligenceConfig();
  return {
    configured: Boolean(cfg.apiKey),
    provider: cfg.provider,
    model: cfg.model
  };
}
function isEndpointEnabled(routePath) {
  const match = runtimeApiNaming.entries.find((e) => e.routePath === routePath);
  if (!match) return true;
  return match.enabled;
}
function createGeminiClient(apiKey) {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}
function stripWakePrefix(text, assistantName) {
  const escaped = assistantName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^(?:hey\\s+|ok\\s+|hello\\s+)?${escaped}[,\\s:]+`, "i");
  return text.replace(pattern, "").trim();
}
function routeDirectCommand(rawText, operatorName, assistantName) {
  const cfg = getIntelligenceConfig();
  const clean = stripWakePrefix(rawText.trim(), assistantName);
  const lower = clean.toLowerCase();
  if (/\b(what time|current time|time is it|what day|date today)\b/.test(lower)) {
    const nowStr = (/* @__PURE__ */ new Date()).toLocaleString("en-US", {
      weekday: "long",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit"
    });
    return {
      reply: `It is currently ${nowStr}, ${operatorName}.`,
      action: {
        intent: "system.time",
        parameters: {},
        requiresConfirmation: false
      },
      engineSource: "direct-router",
      provider: cfg.provider,
      model: cfg.model
    };
  }
  if (/\b(status of my system|system status|system health|diagnostics|telemetry)\b/.test(lower)) {
    return {
      reply: `Pulling live system telemetry for you now, ${operatorName}.`,
      action: {
        intent: "system.status",
        parameters: {},
        requiresConfirmation: false
      },
      engineSource: "direct-router",
      provider: cfg.provider,
      model: cfg.model
    };
  }
  if (/\b(syth_voice_id|voice settings|change (?:your |the )?voice|robotic voice|female voice|male voice|speech speed|voice pitch)\b/.test(
    lower
  )) {
    return {
      reply: `SPPY-OS uses your browser's native Web Speech API rather than any firmware lock or SYTH_VOICE_ID variable. Click Voice Settings on the Command Deck or open Settings & About to preview verified voices, filter by gender, adjust speed and pitch, and save your preferred voice, ${operatorName}.`,
      action: {
        intent: "conversation.reply",
        parameters: {},
        requiresConfirmation: false
      },
      engineSource: "direct-router",
      provider: cfg.provider,
      model: cfg.model
    };
  }
  const modeMatches = [
    { regex: /\b(developer|dev|coding)\s+mode\b/, mode: "developer", label: "Developer Mode" },
    {
      regex: /\b(cybersecurity|security|cyber|defense)\s+mode\b/,
      mode: "cybersecurity",
      label: "Cybersecurity Mode"
    },
    { regex: /\b(focus|deep work|pomodoro)\s+mode\b/, mode: "focus", label: "Focus Mode" },
    { regex: /\b(research|study)\s+mode\b/, mode: "research", label: "Research Mode" },
    { regex: /\b(personal|notes|tasks)\s+mode\b/, mode: "personal", label: "Personal Mode" }
  ];
  for (const m of modeMatches) {
    if (m.regex.test(lower)) {
      return {
        reply: `Activating ${m.label}, ${operatorName}.`,
        action: {
          intent: "mode.switch",
          parameters: { mode: m.mode },
          requiresConfirmation: false
        },
        engineSource: "direct-router",
        provider: cfg.provider,
        model: cfg.model
      };
    }
  }
  if (/\b(close|exit|end)\s+(the\s+)?(current\s+)?(workflow|mode|session)\b/.test(lower)) {
    return {
      reply: `Closing the active workflow and returning to the primary Command Deck, ${operatorName}.`,
      action: {
        intent: "workflow.close",
        parameters: {},
        requiresConfirmation: false
      },
      engineSource: "direct-router",
      provider: cfg.provider,
      model: cfg.model
    };
  }
  const ytPlayMatch = lower.match(
    /(?:open|launch|go to)\s+youtube(?:\s+and\s+(?:play|search(?:\s+for)?|find|watch))?\s+(.+)$/i
  ) || lower.match(/(?:play|watch)\s+(.+?)\s+on\s+youtube$/i) || lower.match(/search\s+youtube\s+(?:for\s+)?(.+)$/i);
  if (ytPlayMatch && ytPlayMatch[1]) {
    const query = clean.replace(/^.*?(?:youtube(?:\s+and\s+(?:play|search(?:\s+for)?|find|watch))?|play|watch|search\s+youtube(?:\s+for)?)\s+/i, "").replace(/\s+on\s+youtube$/i, "").trim();
    const wantsPlayback = /\b(play|watch)\b/i.test(lower);
    return {
      reply: `Routing YouTube ${wantsPlayback ? "playback" : "search"} for "${query}", ${operatorName}.`,
      action: {
        intent: "browser.youtube_search",
        parameters: {
          query,
          url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
          requiresPlayback: wantsPlayback
        },
        requiresConfirmation: false
      },
      engineSource: "direct-router",
      provider: cfg.provider,
      model: cfg.model
    };
  }
  if (/^(open|launch)\s+youtube$/i.test(lower)) {
    return {
      reply: `Preparing YouTube access, ${operatorName}.`,
      action: {
        intent: "browser.open_url",
        parameters: { url: "https://www.youtube.com/" },
        requiresConfirmation: false
      },
      engineSource: "direct-router",
      provider: cfg.provider,
      model: cfg.model
    };
  }
  const webSearchMatch = lower.match(/^(?:search|google|look up)(?:\s+google)?\s+(?:for\s+)?(.+)$/i);
  if (webSearchMatch && webSearchMatch[1]) {
    const query = clean.replace(/^(?:search|google|look up)(?:\s+google)?\s+(?:for\s+)?/i, "").trim();
    return {
      reply: `Searching for "${query}", ${operatorName}.`,
      action: {
        intent: "browser.web_search",
        parameters: {
          query,
          url: `https://www.google.com/search?q=${encodeURIComponent(query)}`
        },
        requiresConfirmation: false
      },
      engineSource: "direct-router",
      provider: cfg.provider,
      model: cfg.model
    };
  }
  if (/\b(sppyntex security|security platform)\b/.test(lower)) {
    return {
      reply: `Opening SPPyntex Security, ${operatorName}.`,
      action: {
        intent: "browser.open_url",
        parameters: { url: "https://sppyntexsecurity.netlify.app/" },
        requiresConfirmation: false
      },
      engineSource: "direct-router",
      provider: cfg.provider,
      model: cfg.model
    };
  }
  if (/\b(cyber attack simulator|attack simulator|simulator)\b/.test(lower)) {
    return {
      reply: `Opening the SPPyntex Cyber Attack Simulator, ${operatorName}.`,
      action: {
        intent: "browser.open_url",
        parameters: { url: "https://sppyntex.netlify.app/" },
        requiresConfirmation: false
      },
      engineSource: "direct-router",
      provider: cfg.provider,
      model: cfg.model
    };
  }
  if (/\b(sppyntex website|sppyntex portal|open sppyntex)\b/.test(lower)) {
    return {
      reply: `Opening the official SPPyntex portal, ${operatorName}.`,
      action: {
        intent: "browser.open_url",
        parameters: { url: "https://sppyntex.vercel.app/" },
        requiresConfirmation: false
      },
      engineSource: "direct-router",
      provider: cfg.provider,
      model: cfg.model
    };
  }
  if (/\b(open github|my github)\b/.test(lower)) {
    return {
      reply: `Opening your GitHub profile, ${operatorName}.`,
      action: {
        intent: "browser.open_url",
        parameters: { url: "https://github.com/safalpanta916-crypto" },
        requiresConfirmation: false
      },
      engineSource: "direct-router",
      provider: cfg.provider,
      model: cfg.model
    };
  }
  if (/\b(open linkedin|my linkedin|linkedin profile)\b/.test(lower)) {
    return {
      reply: `Opening your LinkedIn profile, ${operatorName}.`,
      action: {
        intent: "browser.open_url",
        parameters: { url: "https://www.linkedin.com/in/safal-panta-a69958415/" },
        requiresConfirmation: false
      },
      engineSource: "direct-router",
      provider: cfg.provider,
      model: cfg.model
    };
  }
  const appAliases = [
    { id: "vscode", patterns: [/\b(vs\s?code|visual studio code|code editor)\b/], label: "VS Code" },
    { id: "terminal", patterns: [/\b(terminal|shell|iterm)\b/], label: "Terminal" },
    { id: "finder", patterns: [/\b(finder|files)\b/], label: "Finder" },
    { id: "safari", patterns: [/\b(safari)\b/], label: "Safari" },
    { id: "chrome", patterns: [/\b(chrome|google chrome)\b/], label: "Google Chrome" },
    { id: "arc", patterns: [/\b(arc browser|open arc|launch arc)\b/], label: "Arc" },
    { id: "notes", patterns: [/\b(notes app|apple notes|open notes)\b/], label: "Notes" },
    {
      id: "sppyntex_workspace",
      patterns: [/\b(sppyntex project|my sppyntex project|workspace folder)\b/],
      label: "SPPyntex Project"
    }
  ];
  if (/^(open|launch|start|run)\b/.test(lower)) {
    for (const app2 of appAliases) {
      if (app2.patterns.some((p) => p.test(lower))) {
        return {
          reply: `Dispatching launch command for ${app2.label} to your local companion, ${operatorName}.`,
          action: {
            intent: "application.launch",
            parameters: { application: app2.id },
            requiresConfirmation: app2.id === "terminal",
            sensitiveReason: app2.id === "terminal" ? "Launching local macOS Terminal requires explicit approval." : void 0
          },
          engineSource: "direct-router",
          provider: cfg.provider,
          model: cfg.model
        };
      }
    }
  }
  return null;
}
async function interpretNaturalCommand(input) {
  const direct = routeDirectCommand(input.message, input.operatorName, input.assistantName);
  if (direct) {
    return direct;
  }
  const cfg = getIntelligenceConfig();
  if (!cfg.apiKey) {
    return {
      reply: `${input.assistantName} Direct Router did not match a local command, and the server Intelligence Core key is not configured yet. Configure GEMINI_API_KEY in the server environment to enable full conversational reasoning.`,
      action: {
        intent: "conversation.reply",
        parameters: {},
        requiresConfirmation: false
      },
      engineSource: "unconfigured",
      provider: cfg.provider,
      model: cfg.model,
      warning: "Intelligence Core key is not configured on the server."
    };
  }
  if (cfg.provider !== "gemini" && cfg.provider !== "google") {
    throw new Error(`Provider "${cfg.provider}" requires an adapter; default configured provider is "gemini".`);
  }
  const ai = createGeminiClient(cfg.apiKey);
  const allowedAppList = APPROVED_APPLICATIONS.map((a) => `${a.id} (${a.label})`).join(", ");
  const ecosystemList = SPPYNTEX_ECOSYSTEM.map((e) => `${e.name}: ${e.url}`).join("\n");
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
Local macOS companion connected: ${input.companionConnected ? "yes" : "no"}.
If the user asks to launch a macOS app and the local companion is disconnected, still return intent "application.launch" and politely mention that the local companion must be connected on their Mac.`;
  const recentContext = input.history.slice(-6).map((h) => `${h.role === "operator" ? input.operatorName : input.assistantName}: ${h.text}`).join("\n");
  const prompt = recentContext ? `Recent conversation:
${recentContext}

Latest operator request:
${input.message}` : input.message;
  const response = await ai.models.generateContent({
    model: cfg.model,
    contents: prompt,
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: {
            type: Type.STRING,
            description: "Concise, natural response from the assistant."
          },
          intent: {
            type: Type.STRING,
            description: "One of: conversation.reply, application.launch, browser.open_url, browser.youtube_search, browser.web_search, mode.switch, system.status, system.time, security.lookup, workflow.close"
          },
          application: {
            type: Type.STRING,
            description: "Approved application id if intent is application.launch"
          },
          url: {
            type: Type.STRING,
            description: "Safe https:// URL if intent is browser.open_url"
          },
          query: {
            type: Type.STRING,
            description: "Search query if intent is browser.youtube_search or browser.web_search"
          },
          mode: {
            type: Type.STRING,
            description: "One of developer, cybersecurity, focus, research, personal if intent is mode.switch"
          },
          domain: {
            type: Type.STRING,
            description: "Target domain if intent is security.lookup"
          },
          lookupType: {
            type: Type.STRING,
            description: "dns, ip, or domain if intent is security.lookup"
          },
          requiresPlayback: {
            type: Type.BOOLEAN,
            description: "True if user asked to play or watch on YouTube"
          },
          requiresConfirmation: {
            type: Type.BOOLEAN,
            description: "True only for sensitive desktop actions like launching Terminal"
          }
        },
        required: ["reply", "intent"]
      }
    }
  });
  const rawJson = (response.text || "{}").trim();
  const parsed = JSON.parse(rawJson);
  const validIntents = [
    "conversation.reply",
    "application.launch",
    "browser.open_url",
    "browser.youtube_search",
    "browser.web_search",
    "mode.switch",
    "system.status",
    "system.time",
    "security.lookup",
    "workflow.close"
  ];
  const intent = validIntents.includes(parsed.intent) ? parsed.intent : "conversation.reply";
  let safeUrl = parsed.url;
  if (safeUrl && !/^https:\/\//i.test(safeUrl)) {
    safeUrl = void 0;
  }
  if (intent === "browser.youtube_search" && parsed.query) {
    safeUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(parsed.query)}`;
  } else if (intent === "browser.web_search" && parsed.query) {
    safeUrl = `https://www.google.com/search?q=${encodeURIComponent(parsed.query)}`;
  }
  return {
    reply: parsed.reply || "Command processed.",
    action: {
      intent,
      parameters: {
        application: parsed.application,
        url: safeUrl,
        query: parsed.query,
        mode: parsed.mode,
        domain: parsed.domain,
        lookupType: parsed.lookupType,
        requiresPlayback: Boolean(parsed.requiresPlayback)
      },
      requiresConfirmation: Boolean(parsed.requiresConfirmation)
    },
    engineSource: "intelligence-core",
    provider: cfg.provider,
    model: cfg.model
  };
}
async function runResearchQuery(query) {
  const cfg = getIntelligenceConfig();
  if (!cfg.apiKey) {
    return {
      configured: false,
      summary: "Server Intelligence Core key is not configured. Add GEMINI_API_KEY in the server environment to enable live research synthesis.",
      keyPoints: [],
      sources: []
    };
  }
  const ai = createGeminiClient(cfg.apiKey);
  const response = await ai.models.generateContent({
    model: cfg.model,
    contents: `Research the following topic and provide a clear, factual engineering/security briefing with concise key takeaways:

${query}`,
    config: {
      tools: [{ googleSearch: {} }],
      systemInstruction: "Provide objective, well-structured technical research summaries. Never refer to yourself as an AI or Chatbot."
    }
  });
  const text = response.text || "No research summary returned.";
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("- ") || l.startsWith("* ")).map((l) => l.replace(/^[-*]\s+/, "")).slice(0, 6);
  const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sources = [];
  for (const chunk of groundingChunks) {
    if (chunk.web?.uri && /^https?:\/\//i.test(chunk.web.uri)) {
      sources.push({
        title: chunk.web.title || chunk.web.uri,
        url: chunk.web.uri
      });
    }
  }
  return {
    configured: true,
    summary: text,
    keyPoints: lines,
    sources: sources.slice(0, 6)
  };
}

// server/securityTools.ts
import dns from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";
import https from "node:https";
var DOMAIN_REGEX = /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;
var BLOCKED_HOSTNAME_SUFFIXES = [".local", ".internal", ".localhost", ".arpa", ".lan", ".home"];
function sanitizeDomainInput(raw) {
  let cleaned = raw.trim().toLowerCase();
  if (cleaned.startsWith("http://") || cleaned.startsWith("https://")) {
    try {
      const parsed = new URL(cleaned);
      cleaned = parsed.hostname.toLowerCase();
    } catch {
      throw new Error("Invalid domain or URL format.");
    }
  }
  cleaned = cleaned.replace(/\.$/, "");
  if (!DOMAIN_REGEX.test(cleaned)) {
    throw new Error("Please enter a valid public domain name (e.g., example.com).");
  }
  if (cleaned === "localhost" || BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => cleaned.endsWith(suffix))) {
    throw new Error("Private or local network hostnames are restricted.");
  }
  return cleaned;
}
function isPrivateOrReservedIp(ip) {
  const normalized = ip.replace(/^::ffff:/i, "");
  const version = net.isIP(normalized);
  if (version === 4) {
    const parts = normalized.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true;
    if (a === 10) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 0 && parts[2] === 0) return true;
    if (a === 192 && b === 0 && parts[2] === 2) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    const lower = normalized.toLowerCase();
    if (lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80") || lower.startsWith("ff")) {
      return true;
    }
    return false;
  }
  return true;
}
async function resolveAndValidatePublicHost(domain) {
  const cleanDomain = sanitizeDomainInput(domain);
  const ips = [];
  try {
    const v4 = await dns.resolve4(cleanDomain);
    ips.push(...v4);
  } catch {
  }
  try {
    const v6 = await dns.resolve6(cleanDomain);
    ips.push(...v6);
  } catch {
  }
  if (ips.length === 0) {
    throw new Error(`No public DNS address records resolved for ${cleanDomain}.`);
  }
  for (const ip of ips) {
    if (isPrivateOrReservedIp(ip)) {
      throw new Error(`Target ${cleanDomain} resolved to a restricted or non-public IP range.`);
    }
  }
  return ips;
}
async function performDnsLookup(rawDomain) {
  const domain = sanitizeDomainInput(rawDomain);
  const start = Date.now();
  const [a, aaaa, mx, ns, txt, cname] = await Promise.all([
    dns.resolve4(domain).catch(() => []),
    dns.resolve6(domain).catch(() => []),
    dns.resolveMx(domain).catch(() => []),
    dns.resolveNs(domain).catch(() => []),
    dns.resolveTxt(domain).then((chunks) => chunks.map((parts) => parts.join(""))).catch(() => []),
    dns.resolveCname(domain).catch(() => [])
  ]);
  return {
    domain,
    latencyMs: Date.now() - start,
    records: {
      a,
      aaaa,
      mx: mx.sort((x, y) => x.priority - y.priority),
      ns,
      txt,
      cname
    }
  };
}
async function inspectPublicDomain(rawDomain) {
  const domain = sanitizeDomainInput(rawDomain);
  const resolvedIps = await resolveAndValidatePublicHost(domain);
  const targetIp = resolvedIps[0];
  const start = Date.now();
  const tlsInfo = await new Promise((resolve) => {
    const socket = tls.connect(
      {
        host: targetIp,
        port: 443,
        servername: domain,
        timeout: 4500,
        rejectUnauthorized: false
      },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          const authorized = socket.authorized;
          const authorizationError = socket.authorizationError ? String(socket.authorizationError) : void 0;
          const validToDate = cert.valid_to ? new Date(cert.valid_to) : void 0;
          const daysRemaining = validToDate ? Math.floor((validToDate.getTime() - Date.now()) / (1e3 * 60 * 60 * 24)) : void 0;
          const toStr = (val) => Array.isArray(val) ? val.join(", ") : val;
          resolve({
            authorized,
            authorizationError,
            subject: toStr(cert.subject?.CN) || (cert.subject ? JSON.stringify(cert.subject) : void 0),
            issuer: toStr(cert.issuer?.O) || toStr(cert.issuer?.CN),
            validFrom: cert.valid_from,
            validTo: cert.valid_to,
            daysRemaining,
            protocol: socket.getProtocol() || void 0
          });
        } catch {
          resolve({ authorized: false, authorizationError: "Unable to parse peer certificate" });
        } finally {
          socket.end();
        }
      }
    );
    socket.on("timeout", () => {
      socket.destroy();
      resolve({ authorized: false, authorizationError: "TLS handshake timed out" });
    });
    socket.on("error", (err) => {
      resolve({ authorized: false, authorizationError: err.message });
    });
  });
  const httpHeaders = await new Promise((resolve) => {
    const req = https.request(
      {
        host: targetIp,
        port: 443,
        path: "/",
        method: "HEAD",
        servername: domain,
        headers: {
          Host: domain,
          "User-Agent": "SPPY-OS-Inspector/1.0"
        },
        timeout: 4500
      },
      (res) => {
        const pick = (key) => {
          const val = res.headers[key];
          return Array.isArray(val) ? val.join(", ") : val;
        };
        resolve({
          statusCode: res.statusCode,
          strictTransportSecurity: pick("strict-transport-security"),
          contentSecurityPolicy: pick("content-security-policy"),
          xFrameOptions: pick("x-frame-options"),
          xContentTypeOptions: pick("x-content-type-options"),
          referrerPolicy: pick("referrer-policy"),
          server: pick("server")
        });
        res.resume();
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve({});
    });
    req.on("error", () => {
      resolve({});
    });
    req.end();
  });
  return {
    domain,
    resolvedIps,
    tls: tlsInfo,
    httpHeaders,
    latencyMs: Date.now() - start
  };
}
async function lookupPublicIpInfo(rawIp) {
  let targetIp = (rawIp || "").trim();
  if (targetIp) {
    if (net.isIP(targetIp) === 0) {
      throw new Error("Invalid IPv4 or IPv6 address.");
    }
    if (isPrivateOrReservedIp(targetIp)) {
      return {
        ip: targetIp,
        scope: "private-or-reserved",
        note: "This address belongs to a private, loopback, or reserved network range.",
        reverseHostnames: []
      };
    }
  }
  let detectedIp = targetIp;
  if (!detectedIp) {
    const res = await fetch("https://api.ipify.org?format=json", {
      signal: AbortSignal.timeout(4e3)
    });
    if (!res.ok) {
      throw new Error("Could not resolve external public IP.");
    }
    const data = await res.json();
    if (!data.ip || net.isIP(data.ip) === 0) {
      throw new Error("Received unexpected IP format from lookup service.");
    }
    detectedIp = data.ip;
  }
  const reverseHostnames = await dns.reverse(detectedIp).catch(() => []);
  let rdapSummary = {};
  try {
    const rdapRes = await fetch(`https://rdap.arin.net/registry/ip/${encodeURIComponent(detectedIp)}`, {
      headers: { Accept: "application/rdap+json, application/json" },
      signal: AbortSignal.timeout(4500)
    });
    if (rdapRes.ok) {
      const rdap = await rdapRes.json();
      const firstCidr = rdap.cidr0_cidrs?.[0];
      const prefix = firstCidr?.v4prefix || firstCidr?.v6prefix;
      rdapSummary = {
        name: rdap.name,
        country: rdap.country,
        startAddress: rdap.startAddress,
        endAddress: rdap.endAddress,
        cidr: prefix && firstCidr?.length !== void 0 ? `${prefix}/${firstCidr.length}` : void 0
      };
    }
  } catch {
  }
  return {
    ip: detectedIp,
    scope: "public",
    reverseHostnames,
    rdap: rdapSummary
  };
}

// server/app.ts
dotenv.config();
var serverAuditLog = [];
function pushAudit(event) {
  serverAuditLog.unshift({
    ...event,
    id: `srv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
  if (serverAuditLog.length > 100) {
    serverAuditLog.length = 100;
  }
}
var rateWindows = /* @__PURE__ */ new Map();
function rateLimit(maxRequests, windowMs) {
  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const existing = rateWindows.get(ip);
    if (!existing || existing.resetAt <= now) {
      rateWindows.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (existing.count >= maxRequests) {
      res.status(429).json({ error: "Rate limit exceeded. Please wait briefly before retrying." });
      return;
    }
    existing.count += 1;
    next();
  };
}
var lastCpuTimes = os2.cpus().map((c) => c.times);
function sampleCpuUsagePercent() {
  const current = os2.cpus().map((c) => c.times);
  let idleDelta = 0;
  let totalDelta = 0;
  for (let i = 0; i < current.length; i++) {
    const prev = lastCpuTimes[i] || current[i];
    const curr = current[i];
    const prevTotal = prev.user + prev.nice + prev.sys + prev.idle + prev.irq;
    const currTotal = curr.user + curr.nice + curr.sys + curr.idle + curr.irq;
    idleDelta += curr.idle - prev.idle;
    totalDelta += currTotal - prevTotal;
  }
  lastCpuTimes = current;
  if (totalDelta <= 0) {
    const load1m = os2.loadavg()[0] || 0;
    return Math.min(100, Math.round(load1m / Math.max(1, current.length) * 100));
  }
  return Math.max(0, Math.min(100, Math.round((totalDelta - idleDelta) / totalDelta * 100)));
}
function getAllowedOrigins(req, port) {
  const origins = /* @__PURE__ */ new Set([
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`
  ]);
  for (const envUrl of [
    process.env.APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : void 0,
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : void 0,
    process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : void 0
  ]) {
    if (!envUrl) continue;
    try {
      origins.add(new URL(envUrl).origin);
    } catch {
    }
  }
  const host = req.get("x-forwarded-host") || req.get("host");
  const proto = req.get("x-forwarded-proto") || req.protocol || "https";
  if (host) {
    origins.add(`${proto}://${host}`);
    origins.add(`https://${host}`);
    origins.add(`http://${host}`);
  }
  return Array.from(origins);
}
function createApiApp(port = Number(process.env.PORT) || 3e3) {
  const app2 = express();
  app2.set("trust proxy", 1);
  app2.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "microphone=(self), geolocation=()");
    next();
  });
  app2.use("/api", (req, res, next) => {
    const origin = req.get("origin");
    const allowed = getAllowedOrigins(req, port);
    if (origin) {
      if (allowed.includes(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Requested-With");
      } else {
        res.status(403).json({ error: "Origin not allowed by SPPY-OS CORS policy." });
        return;
      }
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  const jsonParser = express.json({ limit: "64kb" });
  app2.use("/api", (req, res, next) => {
    if (req.body !== void 0) {
      if (typeof req.body === "string") {
        try {
          req.body = req.body.trim() ? JSON.parse(req.body) : {};
        } catch {
          res.status(400).json({ error: "Invalid JSON request body." });
          return;
        }
      }
      next();
      return;
    }
    jsonParser(req, res, next);
  });
  app2.use("/api", rateLimit(90, 6e4));
  app2.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "SPPY-OS",
      runtime: process.env.VERCEL ? "vercel-serverless" : "node-server",
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app2.get("/api/system/status", (_req, res) => {
    res.json({
      intelligence: getIntelligenceStatus(),
      serverTime: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app2.get("/api/config/api-names", (_req, res) => {
    res.json({
      apiNaming: getRuntimeApiNaming(),
      intelligence: getIntelligenceStatus()
    });
  });
  app2.post("/api/config/api-names", (req, res) => {
    try {
      const saved = validateAndSaveApiNaming(req.body);
      pushAudit({
        category: "system",
        title: "API Naming Configuration Updated",
        detail: `${saved.coreDisplayName} (${saved.coreProviderName} / ${saved.coreModelName}) \xB7 ${saved.entries.length} endpoints`,
        status: "completed"
      });
      res.json({
        ok: true,
        apiNaming: saved,
        intelligence: getIntelligenceStatus()
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to save API naming configuration.";
      res.status(400).json({ error: message });
    }
  });
  app2.get("/api/system/metrics", (_req, res) => {
    const cpus = os2.cpus();
    const totalMem = os2.totalmem();
    const freeMem = os2.freemem();
    const usedMem = totalMem - freeMem;
    const metrics = {
      hostname: os2.hostname(),
      platform: `${os2.type()} ${os2.release()}`,
      arch: os2.arch(),
      uptimeSeconds: Math.floor(os2.uptime()),
      cpuModel: cpus[0]?.model || "Unknown Processor",
      cpuCores: cpus.length,
      cpuLoadPercent: sampleCpuUsagePercent(),
      memoryTotalBytes: totalMem,
      memoryUsedBytes: usedMem,
      memoryUsagePercent: totalMem > 0 ? Math.round(usedMem / totalMem * 100) : 0,
      source: "host-server",
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    };
    res.json(metrics);
  });
  app2.post("/api/command/interpret", async (req, res) => {
    if (!isEndpointEnabled("/api/command/interpret")) {
      res.status(403).json({ error: "Command Interpreter API is disabled in API Names & Registry." });
      return;
    }
    try {
      const body = req.body || {};
      if (typeof body.message !== "string" || !body.message.trim()) {
        res.status(400).json({ error: "Command message is required." });
        return;
      }
      if (body.message.length > 1e3) {
        res.status(400).json({ error: "Command message exceeds maximum length (1000 characters)." });
        return;
      }
      const operatorName = typeof body.operatorName === "string" && body.operatorName.trim() ? body.operatorName.trim().slice(0, 40) : "Safal";
      const assistantName = typeof body.assistantName === "string" && body.assistantName.trim() ? body.assistantName.trim().slice(0, 30) : "Jarvis";
      const preferredBrowser = body.preferredBrowser === "chrome" || body.preferredBrowser === "arc" || body.preferredBrowser === "firefox" || body.preferredBrowser === "brave" ? body.preferredBrowser : "safari";
      const history = Array.isArray(body.history) ? body.history.filter(
        (item) => Boolean(item) && (item.role === "operator" || item.role === "assistant") && typeof item.text === "string"
      ).slice(-6) : [];
      const result = await interpretNaturalCommand({
        message: body.message.trim(),
        operatorName,
        assistantName,
        preferredBrowser,
        companionConnected: Boolean(body.companionConnected),
        history
      });
      pushAudit({
        category: "command",
        title: `Intent: ${result.action.intent}`,
        detail: `Command processed via ${result.engineSource}`,
        status: result.action.requiresConfirmation ? "pending" : "completed"
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to interpret command.";
      const status = message.includes("API_KEY") || message.includes("403") || message.includes("401") || message.includes("404") || message.includes("NOT_FOUND") ? 502 : 500;
      pushAudit({
        category: "command",
        title: "Command Interpretation Error",
        detail: message,
        status: "failed"
      });
      res.status(status).json({ error: message });
    }
  });
  app2.post("/api/research/query", async (req, res) => {
    if (!isEndpointEnabled("/api/research/query")) {
      res.status(403).json({ error: "Research Briefing API is disabled in API Names & Registry." });
      return;
    }
    try {
      const { query } = req.body || {};
      if (typeof query !== "string" || query.trim().length < 2 || query.length > 400) {
        res.status(400).json({ error: "Provide a research query between 2 and 400 characters." });
        return;
      }
      const data = await runResearchQuery(query.trim());
      pushAudit({
        category: "command",
        title: "Research Briefing Executed",
        detail: query.trim().slice(0, 80),
        status: data.configured ? "completed" : "failed"
      });
      res.json(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Research query failed.";
      res.status(500).json({ error: message });
    }
  });
  app2.post("/api/security/dns", async (req, res) => {
    if (!isEndpointEnabled("/api/security/dns")) {
      res.status(403).json({ error: "DNS Lookup API is disabled in API Names & Registry." });
      return;
    }
    try {
      const { domain } = req.body || {};
      if (typeof domain !== "string" || !domain.trim()) {
        res.status(400).json({ error: "A valid public domain is required." });
        return;
      }
      const result = await performDnsLookup(domain);
      pushAudit({
        category: "security",
        title: `DNS Lookup: ${result.domain}`,
        detail: `Resolved in ${result.latencyMs} ms`,
        status: "completed"
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "DNS lookup failed.";
      res.status(400).json({ error: message });
    }
  });
  app2.post("/api/security/domain-info", async (req, res) => {
    if (!isEndpointEnabled("/api/security/domain-info")) {
      res.status(403).json({ error: "Domain & TLS Inspection API is disabled in API Names & Registry." });
      return;
    }
    try {
      const { domain, authorized } = req.body || {};
      if (authorized !== true) {
        res.status(403).json({ error: "Explicit authorization confirmation is required before inspecting a domain." });
        return;
      }
      if (typeof domain !== "string" || !domain.trim()) {
        res.status(400).json({ error: "A valid public domain is required." });
        return;
      }
      const result = await inspectPublicDomain(domain);
      pushAudit({
        category: "security",
        title: `Domain & TLS Inspection: ${result.domain}`,
        detail: `Checked ${result.resolvedIps.length} public IP(s) in ${result.latencyMs} ms`,
        status: "completed"
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Domain inspection failed.";
      pushAudit({
        category: "security",
        title: "Domain Inspection Blocked/Failed",
        detail: message,
        status: "blocked"
      });
      res.status(400).json({ error: message });
    }
  });
  app2.post("/api/security/ip-lookup", async (req, res) => {
    if (!isEndpointEnabled("/api/security/ip-lookup")) {
      res.status(403).json({ error: "Public IP & RDAP API is disabled in API Names & Registry." });
      return;
    }
    try {
      const { ip } = req.body || {};
      if (ip !== void 0 && typeof ip !== "string") {
        res.status(400).json({ error: "Invalid IP parameter." });
        return;
      }
      const result = await lookupPublicIpInfo(ip);
      pushAudit({
        category: "security",
        title: `IP Lookup: ${result.ip}`,
        detail: `Scope: ${result.scope}`,
        status: "completed"
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "IP lookup failed.";
      res.status(400).json({ error: message });
    }
  });
  app2.get("/api/audit", (_req, res) => {
    res.json({ events: serverAuditLog });
  });
  app2.use("/api", (_req, res) => {
    res.status(404).json({ error: "SPPY-OS API route not found." });
  });
  app2.use(
    "/api",
    (err, _req, res, _next) => {
      const status = typeof err === "object" && err !== null && "status" in err && typeof err.status === "number" ? err.status : 500;
      const message = err instanceof Error ? err.message : "Internal API server error.";
      res.status(status).json({ error: message });
    }
  );
  return app2;
}

// api/index.ts
var app = createApiApp(Number(process.env.PORT) || 3e3);
function handler(req, res) {
  const parsed = new URL(req.url || "/", "http://localhost");
  const rewrittenPath = parsed.searchParams.get("__path");
  if (rewrittenPath !== null) {
    parsed.searchParams.delete("__path");
    const cleanPath = rewrittenPath.replace(/^\/+/, "");
    const qs = parsed.searchParams.toString();
    req.url = cleanPath ? `/api/${cleanPath}${qs ? `?${qs}` : ""}` : `/api${qs ? `?${qs}` : ""}`;
  } else if (req.url && !req.url.startsWith("/api")) {
    req.url = req.url.startsWith("/") ? `/api${req.url}` : `/api/${req.url}`;
  }
  return app(req, res);
}
export {
  handler as default
};
