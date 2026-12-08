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

const ALLOWED_ENV_KEYS = new Set([
  'LOCAL_AGENT_SECRET',
  'SPPY_COMPANION_PORT',
  'SPPY_ALLOWED_ORIGINS',
  'SPPY_AUTO_ENABLE',
]);

// Load only companion-scoped configuration from companion/.env or repo root ../.env
function loadCompanionEnvFiles() {
  const candidates = [
    path.join(__dirname, '.env'),
    path.resolve(__dirname, '..', '.env'),
  ];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    try {
      const content = fs.readFileSync(envPath, 'utf8');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).trim();
        if (!ALLOWED_ENV_KEYS.has(key)) continue;
        if (process.env[key] && process.env[key].trim() !== '') continue;
        let val = line.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (val) {
          process.env[key] = val;
        }
      }
    } catch {
      // Ignore unreadable optional .env file
    }
  }
}

loadCompanionEnvFiles();

const HOST = '127.0.0.1';
const parsedPort = Number(process.env.SPPY_COMPANION_PORT || 4848);
const PORT =
  Number.isInteger(parsedPort) && parsedPort >= 1024 && parsedPort <= 65535
    ? parsedPort
    : 4848;
const TOKEN_FILE = path.join(__dirname, '.companion-token');
const PROJECTS_CONFIG_FILE = path.join(__dirname, 'approved-projects.json');

// Strict application allowlist — never accepts arbitrary paths or shell strings
const APP_ALLOWLIST = Object.freeze({
  vscode: { label: 'VS Code', macApp: 'Visual Studio Code' },
  terminal: { label: 'Terminal', macApp: 'Terminal' },
  finder: { label: 'Finder', macApp: 'Finder' },
  safari: { label: 'Safari', macApp: 'Safari' },
  chrome: { label: 'Google Chrome', macApp: 'Google Chrome' },
  arc: { label: 'Arc', macApp: 'Arc' },
  notes: { label: 'Notes', macApp: 'Notes' },
});

const BROWSER_APP_MAP = Object.freeze({
  safari: 'Safari',
  chrome: 'Google Chrome',
  arc: 'Arc',
  firefox: 'Firefox',
  brave: 'Brave Browser',
});

function loadOrCreateToken() {
  const envSecret = (process.env.LOCAL_AGENT_SECRET || '').trim();
  if (envSecret.length > 0) {
    if (envSecret.length < 16) {
      throw new Error(
        'LOCAL_AGENT_SECRET must be at least 16 characters long. Update LOCAL_AGENT_SECRET or unset it to auto-generate a local pairing token.',
      );
    }
    return { token: envSecret, source: 'LOCAL_AGENT_SECRET' };
  }

  if (fs.existsSync(TOKEN_FILE)) {
    const existing = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
    if (existing.length >= 16) {
      return { token: existing, source: 'companion/.companion-token' };
    }
  }

  const token = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(TOKEN_FILE, `${token}\n`, { mode: 0o600 });
  return { token, source: 'companion/.companion-token (generated)' };
}

const { token: AUTH_TOKEN, source: AUTH_SOURCE } = loadOrCreateToken();

function expandHomePath(inputPath) {
  if (inputPath === '~') return os.homedir();
  if (inputPath.startsWith('~/')) {
    return path.join(os.homedir(), inputPath.slice(2));
  }
  return inputPath;
}

function resolveConfinedHomePath(targetPath) {
  const home = fs.realpathSync(os.homedir());
  const expanded = path.resolve(expandHomePath(targetPath));
  if (expanded !== home && !expanded.startsWith(home + path.sep)) {
    return { allowed: false, resolved: expanded, reason: 'Path must stay inside your home directory.' };
  }
  if (!fs.existsSync(expanded)) {
    return { allowed: true, exists: false, resolved: expanded };
  }
  const real = fs.realpathSync(expanded);
  if (real !== home && !real.startsWith(home + path.sep)) {
    return { allowed: false, resolved: real, reason: 'Symlink target resolves outside your home directory.' };
  }
  return { allowed: true, exists: true, resolved: real };
}

function loadApprovedProjects() {
  const sppyDir = path.join(os.homedir(), 'Projects', 'SPPY');
  const projectsRoot = path.join(os.homedir(), 'Projects');
  const defaultProjects = [
    {
      id: 'sppyntex_workspace',
      label: fs.existsSync(sppyDir) ? 'SPPY Workspace' : 'Projects Workspace',
      path: fs.existsSync(sppyDir) ? sppyDir : projectsRoot,
    },
  ];
  try {
    if (fs.existsSync(PROJECTS_CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PROJECTS_CONFIG_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        const sanitized = parsed
          .filter(
            (p) =>
              p &&
              typeof p.id === 'string' &&
              p.id.trim().length > 0 &&
              typeof p.label === 'string' &&
              p.label.trim().length > 0 &&
              typeof p.path === 'string' &&
              p.path.trim().length > 0,
          )
          .slice(0, 20)
          .map((p) => {
            const check = resolveConfinedHomePath(p.path.trim());
            return {
              id: p.id.trim(),
              label: p.label.trim(),
              path: check.resolved,
              allowed: check.allowed,
              exists: Boolean(check.exists),
            };
          })
          .filter((p) => p.allowed);
        if (sanitized.length > 0) return sanitized;
      }
    }
  } catch {
    // fallback to default
  }
  return defaultProjects.map((p) => ({
    ...p,
    exists: fs.existsSync(p.path),
  }));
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

function isHostHeaderAllowed(hostHeader) {
  if (!hostHeader) return true;
  const normalized = hostHeader.trim().toLowerCase();
  return (
    normalized === `127.0.0.1:${PORT}` ||
    normalized === `localhost:${PORT}` ||
    normalized === '127.0.0.1' ||
    normalized === 'localhost'
  );
}

class HttpRequestError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function sendJson(res, statusCode, payload, origin, extraHeaders = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...extraHeaders,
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
  const provided = Buffer.from(match[1].trim());
  const expected = Buffer.from(AUTH_TOKEN);
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      raw += chunk;
      if (raw.length > 32768) {
        settled = true;
        reject(new HttpRequestError(413, 'Payload too large (max 32 KB).'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        const parsed = raw ? JSON.parse(raw) : {};
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new HttpRequestError(400, 'Request body must be a JSON object.'));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new HttpRequestError(400, 'Invalid JSON payload.'));
      }
    });
    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(new HttpRequestError(400, err.message || 'Invalid request stream.'));
      }
    });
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

let lastCpuTimes = os.cpus().map((c) => c.times);
function sampleCpuUsagePercent() {
  const current = os.cpus().map((c) => c.times);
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
    const load1m = os.loadavg()[0] || 0;
    return Math.min(100, Math.round((load1m / Math.max(1, current.length)) * 100));
  }
  return Math.max(0, Math.min(100, Math.round(((totalDelta - idleDelta) / totalDelta) * 100)));
}

async function getMacMetrics() {
  const cpus = os.cpus();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const cpuLoadPercent = sampleCpuUsagePercent();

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
  if (typeof urlString !== 'string' || urlString.length === 0 || urlString.length > 2048) {
    throw new HttpRequestError(400, 'A valid URL (1–2048 characters) is required.');
  }
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new HttpRequestError(400, 'Invalid URL format.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new HttpRequestError(400, 'Only http/https URLs are permitted.');
  }
  if (parsed.username || parsed.password) {
    throw new HttpRequestError(400, 'URLs containing embedded credentials are not permitted.');
  }
  if (process.platform === 'darwin') {
    const browserApp = Object.hasOwn(BROWSER_APP_MAP, preferredBrowser)
      ? BROWSER_APP_MAP[preferredBrowser]
      : undefined;
    const args = browserApp ? ['-a', browserApp, parsed.toString()] : [parsed.toString()];
    await execFileAsync('open', args, { timeout: 5000 });
    return;
  }
  throw new HttpRequestError(400, `Native macOS URL launch requires macOS (current OS: ${process.platform}).`);
}

async function runYouTubeWorkflow(query, requiresPlayback, preferredBrowser) {
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  const hasPlaywright = await checkPlaywrightAvailable();

  if (hasPlaywright && requiresPlayback) {
    let context = null;
    try {
      const { chromium } = await import('playwright');
      if (!activeBrowser || !activeBrowser.isConnected()) {
        activeBrowser = await chromium.launch({ headless: false });
      }
      context = await activeBrowser.newContext();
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
      if (context) {
        await context.close().catch(() => {});
      }
      await openUrlSafely(searchUrl, preferredBrowser);
      return {
        mode: 'browser-open-fallback',
        summary: `Opened YouTube search results for "${query}" in ${preferredBrowser || 'default browser'} (Playwright fallback: ${err.message}).`,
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

async function openApprovedProject(projectId, openWith = 'vscode') {
  const projects = loadApprovedProjects();
  const proj = projectId
    ? projects.find((item) => item.id === projectId)
    : projects[0];
  if (!proj) {
    throw new HttpRequestError(404, projectId ? `Approved project "${projectId}" was not found.` : 'No approved project folder configured.');
  }

  const check = resolveConfinedHomePath(proj.path);
  if (!check.allowed) {
    throw new HttpRequestError(403, check.reason || 'Project path outside user home directory is blocked.');
  }
  if (!check.exists) {
    throw new HttpRequestError(404, `Configured project folder does not exist on disk: ${check.resolved}`);
  }

  if (process.platform !== 'darwin') {
    throw new HttpRequestError(400, `Native macOS folder open requires macOS (current OS: ${process.platform}).`);
  }

  const targetApp =
    openWith === 'finder'
      ? 'Finder'
      : openWith === 'terminal'
        ? 'Terminal'
        : 'Visual Studio Code';

  await execFileAsync('open', ['-a', targetApp, check.resolved], { timeout: 6000 });
  return { project: proj, targetApp, resolved: check.resolved };
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;

  if (!isHostHeaderAllowed(req.headers.host)) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Host header rejected by SPPY-OS Local Companion.' }));
    return;
  }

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
      if (req.headers['access-control-request-private-network'] === 'true') {
        headers['Access-Control-Allow-Private-Network'] = 'true';
      }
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
        version: '1.1.0',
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
          approvedProjects: loadApprovedProjects().map(({ id, label, path: p }) => ({
            id,
            label,
            path: p,
          })),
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
      if (typeof body.enabled !== 'boolean') {
        sendJson(res, 400, { error: 'Field "enabled" must be a boolean.' }, origin);
        return;
      }
      automationEnabled = body.enabled;
      recordAudit(
        'permission',
        automationEnabled ? 'Desktop Automation Enabled' : 'Desktop Automation Disabled',
        'Operator updated local companion authorization state.',
        'completed',
      );
      sendJson(res, 200, { automationEnabled }, origin);
      return;
    }

    if (req.method === 'POST' && urlPath === '/projects/open') {
      if (!automationEnabled) {
        recordAudit('launch', 'Project Open Blocked', 'Desktop automation is disabled.', 'blocked');
        sendJson(
          res,
          403,
          { error: 'Desktop automation is disabled. Enable it in SPPY-OS Local Companion settings.' },
          origin,
        );
        return;
      }

      const body = await readJsonBody(req);
      const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : undefined;
      const openWith =
        body.openWith === 'finder' || body.openWith === 'terminal' ? body.openWith : 'vscode';

      const opened = await openApprovedProject(projectId, openWith);
      recordAudit('launch', `Opened ${opened.project.label}`, `${opened.targetApp}: ${opened.resolved}`, 'completed');
      sendJson(
        res,
        200,
        { ok: true, summary: `Opened ${opened.project.label} in ${opened.targetApp}.`, path: opened.resolved },
        origin,
      );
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
      if (typeof body.application !== 'string' || !body.application.trim() || body.application.length > 64) {
        sendJson(res, 400, { error: 'Field "application" must be a valid non-empty identifier.' }, origin);
        return;
      }
      const appId = body.application.trim();

      if (appId === 'sppyntex_workspace') {
        const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : undefined;
        const opened = await openApprovedProject(projectId, 'vscode');
        recordAudit('launch', `Opened ${opened.project.label}`, opened.resolved, 'completed');
        sendJson(res, 200, { ok: true, summary: `Opened ${opened.project.label} in ${opened.targetApp}.` }, origin);
        return;
      }

      if (!Object.hasOwn(APP_ALLOWLIST, appId)) {
        recordAudit('launch', 'Blocked Unapproved App', appId, 'blocked');
        sendJson(res, 403, { error: `Application "${appId}" is not in the companion allowlist.` }, origin);
        return;
      }

      const entry = APP_ALLOWLIST[appId];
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
      const workflowType = typeof body.type === 'string' ? body.type.trim() : 'open_url';
      const preferredBrowser = typeof body.preferredBrowser === 'string' ? body.preferredBrowser.trim() : 'safari';

      if (workflowType === 'youtube_search') {
        const query = typeof body.query === 'string' ? body.query.trim() : '';
        if (!query || query.length > 300) {
          sendJson(res, 400, { error: 'Search query must be between 1 and 300 characters.' }, origin);
          return;
        }
        const result = await runYouTubeWorkflow(query, body.requiresPlayback === true, preferredBrowser);
        recordAudit('automation', 'YouTube Workflow', result.summary, 'completed');
        sendJson(res, 200, { ok: true, ...result }, origin);
        return;
      }

      if (workflowType === 'open_url' || workflowType === 'web_search') {
        let targetUrl = '';
        if (workflowType === 'web_search') {
          const query = typeof body.query === 'string' ? body.query.trim() : '';
          if (!query || query.length > 300) {
            sendJson(res, 400, { error: 'Web search query must be between 1 and 300 characters.' }, origin);
            return;
          }
          targetUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
        } else {
          targetUrl = typeof body.url === 'string' ? body.url.trim() : '';
        }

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
    const statusCode = err instanceof HttpRequestError ? err.statusCode : 500;
    const message = err instanceof Error ? err.message : 'Companion execution error.';
    recordAudit('system', 'Companion Error', message, 'failed');
    sendJson(res, statusCode, { error: message }, origin);
  }
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('=======================================================');
  console.log('  SPPY-OS Local Companion for macOS');
  console.log('  Created by Safal Panta — SPPyntex');
  console.log('=======================================================');
  console.log(`  Listening strictly on: http://${HOST}:${PORT}`);
  console.log(`  Token source:          ${AUTH_SOURCE}`);
  console.log(`  Automation state:      ${automationEnabled ? 'ENABLED' : 'LOCKED (enable in SPPY-OS UI)'}`);
  console.log(`  Pairing Token:         ${AUTH_TOKEN}`);
  console.log('  Keep this token private. Paste it into SPPY-OS -> Local Companion.');
  console.log('=======================================================');
  console.log('');
});
