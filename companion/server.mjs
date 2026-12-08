import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HOST = '127.0.0.1';
const PORT = Number(process.env.SPPY_COMPANION_PORT) || 4848;
const TOKEN_FILE = path.join(__dirname, '.companion-token');
const PROJECTS_CONFIG_FILE = path.join(__dirname, 'approved-projects.json');

// Strict application allowlist — never accepts arbitrary paths or shell strings
const APP_ALLOWLIST = {
  vscode: { label: 'VS Code', macApp: 'Visual Studio Code' },
  terminal: { label: 'Terminal', macApp: 'Terminal' },
  finder: { label: 'Finder', macApp: 'Finder' },
  safari: { label: 'Safari', macApp: 'Safari' },
  chrome: { label: 'Google Chrome', macApp: 'Google Chrome' },
  arc: { label: 'Arc', macApp: 'Arc' },
  notes: { label: 'Notes', macApp: 'Notes' },
};

const BROWSER_APP_MAP = {
  safari: 'Safari',
  chrome: 'Google Chrome',
  arc: 'Arc',
  firefox: 'Firefox',
  brave: 'Brave Browser',
};

function loadOrCreateToken() {
  if (process.env.LOCAL_AGENT_SECRET && process.env.LOCAL_AGENT_SECRET.trim().length >= 16) {
    return process.env.LOCAL_AGENT_SECRET.trim();
  }
  if (fs.existsSync(TOKEN_FILE)) {
    const existing = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
    if (existing.length >= 16) return existing;
  }
  const token = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(TOKEN_FILE, `${token}\n`, { mode: 0o600 });
  return token;
}

const AUTH_TOKEN = loadOrCreateToken();

function loadApprovedProjects() {
  const defaultProjects = [
    {
      id: 'sppyntex_workspace',
      label: 'SPPyntex Workspace',
      path: path.join(os.homedir(), 'Projects'),
    },
  ];
  try {
    if (fs.existsSync(PROJECTS_CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PROJECTS_CONFIG_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (p) =>
            p &&
            typeof p.id === 'string' &&
            typeof p.label === 'string' &&
            typeof p.path === 'string',
        );
      }
    }
  } catch {
    // fallback to default
  }
  return defaultProjects;
}

let automationEnabled = process.env.SPPY_AUTO_ENABLE === 'true';
const auditLog = [];

function recordAudit(category, title, detail, status) {
  auditLog.unshift({
    id: `mac_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    category,
    title,
    detail,
    status,
  });
  if (auditLog.length > 100) auditLog.length = 100;
}

function getAllowedOrigins() {
  const raw =
    process.env.SPPY_ALLOWED_ORIGINS ||
    'http://localhost:3000,http://127.0.0.1:3000';
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function isOriginAllowed(origin) {
  if (!origin) return true;
  const list = getAllowedOrigins();
  if (list.includes(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname.endsWith('.run.app') ||
        parsed.hostname.endsWith('.vercel.app') ||
        parsed.hostname.endsWith('.netlify.app'))
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function sendJson(res, statusCode, payload, origin) {
  const headers = {
    'Content-Type': 'application/json',
    'X-Content-Type-Options': 'nosniff',
  };
  if (origin && isOriginAllowed(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  res.writeHead(statusCode, headers);
  res.end(JSON.stringify(payload));
}

function verifyBearer(req) {
  const auth = req.headers.authorization || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const provided = Buffer.from(match[1]);
  const expected = Buffer.from(AUTH_TOKEN);
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 32768) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

async function checkPlaywrightAvailable() {
  try {
    await import('playwright');
    return true;
  } catch {
    return false;
  }
}

async function getMacMetrics() {
  const cpus = os.cpus();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const load1m = os.loadavg()[0] || 0;
  const cpuLoadPercent = Math.min(100, Math.round((load1m / Math.max(1, cpus.length)) * 100));

  let disk;
  try {
    const { stdout } = await execFileAsync('df', ['-k', '/'], { timeout: 3000 });
    const lines = stdout.trim().split('\n');
    if (lines.length >= 2) {
      const cols = lines[1].trim().split(/\s+/);
      const totalKb = Number(cols[1]);
      const usedKb = Number(cols[2]);
      if (!Number.isNaN(totalKb) && !Number.isNaN(usedKb) && totalKb > 0) {
        disk = {
          totalBytes: totalKb * 1024,
          usedBytes: usedKb * 1024,
          usagePercent: Math.round((usedKb / totalKb) * 100),
        };
      }
    }
  } catch {
    // Disk metrics unavailable
  }

  let battery;
  if (process.platform === 'darwin') {
    try {
      const { stdout } = await execFileAsync('pmset', ['-g', 'batt'], { timeout: 3000 });
      const pctMatch = stdout.match(/(\d+)%/);
      if (pctMatch) {
        battery = {
          percent: Number(pctMatch[1]),
          charging: /AC Power|charging/i.test(stdout) && !/discharging/i.test(stdout),
          sourceLabel: 'macOS pmset',
        };
      }
    } catch {
      // Desktop Mac without battery
    }
  }

  return {
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()}`,
    arch: os.arch(),
    uptimeSeconds: Math.floor(os.uptime()),
    cpuModel: cpus[0]?.model || 'Apple Silicon / Host CPU',
    cpuCores: cpus.length,
    cpuLoadPercent,
    memoryTotalBytes: totalMem,
    memoryUsedBytes: usedMem,
    memoryUsagePercent: totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 0,
    source: 'mac-companion',
    disk,
    battery,
    timestamp: new Date().toISOString(),
  };
}

let activeBrowser = null;

async function openUrlSafely(urlString, preferredBrowser) {
  const parsed = new URL(urlString);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http/https URLs are permitted.');
  }
  if (process.platform === 'darwin') {
    const browserApp = BROWSER_APP_MAP[preferredBrowser];
    const args = browserApp ? ['-a', browserApp, parsed.toString()] : [parsed.toString()];
    await execFileAsync('open', args, { timeout: 5000 });
    return;
  }
  throw new Error(`OS URL launch not implemented for ${process.platform}`);
}

async function runYouTubeWorkflow(query, requiresPlayback, preferredBrowser) {
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  const hasPlaywright = await checkPlaywrightAvailable();

  if (hasPlaywright && requiresPlayback) {
    try {
      const { chromium } = await import('playwright');
      if (!activeBrowser || !activeBrowser.isConnected()) {
        activeBrowser = await chromium.launch({ headless: false });
      }
      const context = await activeBrowser.newContext();
      const page = await context.newPage();
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
      const firstVideo = page.locator('ytd-video-renderer a#video-title').first();
      await firstVideo.waitFor({ state: 'visible', timeout: 8000 });
      const title = (await firstVideo.textContent())?.trim() || query;
      await firstVideo.click();
      return {
        mode: 'playwright',
        summary: `Opened YouTube and started playback for "${title}".`,
        url: page.url(),
      };
    } catch (err) {
      // Fallback cleanly to opening the search results page in the configured browser
      await openUrlSafely(searchUrl, preferredBrowser);
      return {
        mode: 'browser-open-fallback',
        summary: `Opened YouTube search results for "${query}" in ${preferredBrowser || 'default browser'} (Playwright playback fallback: ${err.message}).`,
        url: searchUrl,
      };
    }
  }

  await openUrlSafely(searchUrl, preferredBrowser);
  return {
    mode: 'browser-open',
    summary: `Opened YouTube search results for "${query}" in ${preferredBrowser || 'default browser'}.`,
    url: searchUrl,
  };
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;

  if (origin && !isOriginAllowed(origin)) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Origin rejected by SPPY-OS Local Companion.' }));
    return;
  }

  if (req.method === 'OPTIONS') {
    const headers = {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '600',
    };
    if (origin && isOriginAllowed(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Vary'] = 'Origin';
    }
    res.writeHead(204, headers);
    res.end();
    return;
  }

  const urlPath = (req.url || '/').split('?')[0];

  // Unauthenticated status ping (exposes no sensitive data or control)
  if (req.method === 'GET' && urlPath === '/status') {
    const playwrightAvailable = await checkPlaywrightAvailable();
    sendJson(
      res,
      200,
      {
        service: 'sppy-os-local-companion',
        version: '1.0.0',
        platform: process.platform,
        hostname: os.hostname(),
        automationEnabled,
        playwrightAvailable,
        requiresAuth: true,
      },
      origin,
    );
    return;
  }

  // All operational endpoints require valid Bearer token
  if (!verifyBearer(req)) {
    sendJson(res, 401, { error: 'Unauthorized: invalid or missing companion token.' }, origin);
    return;
  }

  try {
    if (req.method === 'GET' && urlPath === '/capabilities') {
      const playwrightAvailable = await checkPlaywrightAvailable();
      sendJson(
        res,
        200,
        {
          authenticated: true,
          automationEnabled,
          platform: process.platform,
          hostname: os.hostname(),
          playwrightAvailable,
          allowlistedApps: Object.keys(APP_ALLOWLIST),
          approvedProjects: loadApprovedProjects(),
        },
        origin,
      );
      return;
    }

    if (req.method === 'GET' && urlPath === '/metrics') {
      const metrics = await getMacMetrics();
      sendJson(res, 200, metrics, origin);
      return;
    }

    if (req.method === 'GET' && urlPath === '/audit') {
      sendJson(res, 200, { events: auditLog }, origin);
      return;
    }

    if (req.method === 'POST' && urlPath === '/automation/toggle') {
      const body = await readJsonBody(req);
      automationEnabled = Boolean(body.enabled);
      recordAudit(
        'permission',
        automationEnabled ? 'Desktop Automation Enabled' : 'Desktop Automation Disabled',
        'Operator updated local companion authorization state.',
        'completed',
      );
      sendJson(res, 200, { automationEnabled }, origin);
      return;
    }

    if (req.method === 'POST' && urlPath === '/launch') {
      if (!automationEnabled) {
        recordAudit('launch', 'Launch Blocked', 'Desktop automation is currently disabled.', 'blocked');
        sendJson(
          res,
          403,
          { error: 'Desktop automation is disabled. Enable it in SPPY-OS Local Companion settings.' },
          origin,
        );
        return;
      }

      const body = await readJsonBody(req);
      const appId = String(body.application || '').trim();

      if (appId === 'sppyntex_workspace') {
        const projects = loadApprovedProjects();
        const proj = projects[0];
        if (!proj) {
          sendJson(res, 404, { error: 'No approved project folder configured.' }, origin);
          return;
        }
        const resolved = path.resolve(proj.path);
        const home = os.homedir();
        if (!resolved.startsWith(home + path.sep)) {
          sendJson(res, 403, { error: 'Project path outside user home directory is blocked.' }, origin);
          return;
        }
        if (!fs.existsSync(resolved)) {
          sendJson(res, 404, { error: `Configured folder does not exist: ${resolved}` }, origin);
          return;
        }
        if (process.platform === 'darwin') {
          await execFileAsync('open', ['-a', 'Visual Studio Code', resolved], { timeout: 6000 });
        }
        recordAudit('launch', `Opened ${proj.label}`, resolved, 'completed');
        sendJson(res, 200, { ok: true, summary: `Opened ${proj.label} in VS Code.` }, origin);
        return;
      }

      const entry = APP_ALLOWLIST[appId];
      if (!entry) {
        recordAudit('launch', 'Blocked Unapproved App', appId, 'blocked');
        sendJson(res, 403, { error: `Application "${appId}" is not in the companion allowlist.` }, origin);
        return;
      }

      if (process.platform !== 'darwin') {
        sendJson(
          res,
          400,
          { error: `Native macOS launch requires macOS (current OS: ${process.platform}).` },
          origin,
        );
        return;
      }

      await execFileAsync('open', ['-a', entry.macApp], { timeout: 6000 });
      recordAudit('launch', `Launched ${entry.label}`, `macOS app: ${entry.macApp}`, 'completed');
      sendJson(res, 200, { ok: true, summary: `${entry.label} is now open.` }, origin);
      return;
    }

    if (req.method === 'POST' && urlPath === '/browser/workflow') {
      if (!automationEnabled) {
        recordAudit('automation', 'Browser Workflow Blocked', 'Desktop automation is disabled.', 'blocked');
        sendJson(
          res,
          403,
          { error: 'Desktop automation is disabled. Enable it in SPPY-OS Local Companion settings.' },
          origin,
        );
        return;
      }

      const body = await readJsonBody(req);
      const workflowType = String(body.type || 'open_url');
      const preferredBrowser = String(body.preferredBrowser || 'safari');

      if (workflowType === 'youtube_search') {
        const query = String(body.query || '').trim();
        if (!query) {
          sendJson(res, 400, { error: 'Search query is required.' }, origin);
          return;
        }
        const result = await runYouTubeWorkflow(query, Boolean(body.requiresPlayback), preferredBrowser);
        recordAudit('automation', 'YouTube Workflow', result.summary, 'completed');
        sendJson(res, 200, { ok: true, ...result }, origin);
        return;
      }

      if (workflowType === 'open_url' || workflowType === 'web_search') {
        const targetUrl =
          workflowType === 'web_search' && body.query
            ? `https://www.google.com/search?q=${encodeURIComponent(String(body.query))}`
            : String(body.url || '');
        await openUrlSafely(targetUrl, preferredBrowser);
        recordAudit('automation', 'Opened Browser URL', targetUrl, 'completed');
        sendJson(
          res,
          200,
          { ok: true, summary: `Opened ${targetUrl} in ${preferredBrowser}.`, url: targetUrl },
          origin,
        );
        return;
      }

      sendJson(res, 400, { error: 'Unsupported browser workflow type.' }, origin);
      return;
    }

    sendJson(res, 404, { error: 'Companion endpoint not found.' }, origin);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Companion execution error.';
    recordAudit('system', 'Companion Error', message, 'failed');
    sendJson(res, 500, { error: message }, origin);
  }
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('=======================================================');
  console.log('  SPPY-OS Local Companion for macOS');
  console.log('  Created by Safal Panta — SPPyntex');
  console.log('=======================================================');
  console.log(`  Listening strictly on: http://${HOST}:${PORT}`);
  console.log(`  Automation state:      ${automationEnabled ? 'ENABLED' : 'LOCKED (enable in SPPY-OS UI)'}`);
  console.log(`  Pairing Token:         ${AUTH_TOKEN}`);
  console.log('  Keep this token private. Paste it into SPPY-OS -> Local Companion.');
  console.log('=======================================================');
  console.log('');
});
