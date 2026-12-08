import express from 'express';
import dotenv from 'dotenv';
import os from 'node:os';
import {
  getIntelligenceStatus,
  getRuntimeApiNaming,
  interpretNaturalCommand,
  isEndpointEnabled,
  runResearchQuery,
  validateAndSaveApiNaming,
} from './intelligence.ts';
import {
  inspectPublicDomain,
  lookupPublicIpInfo,
  performDnsLookup,
} from './securityTools.ts';
import type { ActivityEvent, HostSystemMetrics, PreferredBrowser } from '../src/shared/types.ts';

dotenv.config();

// Bounded server-side audit log
const serverAuditLog: ActivityEvent[] = [];
function pushAudit(event: Omit<ActivityEvent, 'id' | 'timestamp'>) {
  serverAuditLog.unshift({
    ...event,
    id: `srv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
  });
  if (serverAuditLog.length > 100) {
    serverAuditLog.length = 100;
  }
}

// Simple sliding-window rate limiter per IP
const rateWindows = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const existing = rateWindows.get(ip);
    if (!existing || existing.resetAt <= now) {
      rateWindows.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (existing.count >= maxRequests) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait briefly before retrying.' });
      return;
    }
    existing.count += 1;
    next();
  };
}

// CPU usage sampler over short delta
let lastCpuTimes = os.cpus().map((c) => c.times);
function sampleCpuUsagePercent(): number {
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

function getAllowedOrigins(req: express.Request, port: number): string[] {
  const origins = new Set<string>([
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
  ]);
  for (const envUrl of [
    process.env.APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : undefined,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
  ]) {
    if (!envUrl) continue;
    try {
      origins.add(new URL(envUrl).origin);
    } catch {
      // ignore invalid URL
    }
  }
  const host = req.get('x-forwarded-host') || req.get('host');
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  if (host) {
    origins.add(`${proto}://${host}`);
    origins.add(`https://${host}`);
    origins.add(`http://${host}`);
  }
  return Array.from(origins);
}

export function createApiApp(port = Number(process.env.PORT) || 3000): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'microphone=(self), geolocation=()');
    next();
  });

  // Strict CORS on /api
  app.use('/api', (req, res, next) => {
    const origin = req.get('origin');
    const allowed = getAllowedOrigins(req, port);
    if (origin) {
      if (allowed.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With');
      } else {
        res.status(403).json({ error: 'Origin not allowed by SPPY-OS CORS policy.' });
        return;
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const jsonParser = express.json({ limit: '64kb' });
  app.use('/api', (req, res, next) => {
    if (req.body !== undefined) {
      if (typeof req.body === 'string') {
        try {
          req.body = req.body.trim() ? JSON.parse(req.body) : {};
        } catch {
          res.status(400).json({ error: 'Invalid JSON request body.' });
          return;
        }
      }
      next();
      return;
    }
    jsonParser(req, res, next);
  });
  app.use('/api', rateLimit(90, 60_000));

  // Health & Intelligence Core status (never leaks API keys)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'SPPY-OS',
      runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-server',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/system/status', (_req, res) => {
    res.json({
      intelligence: getIntelligenceStatus(),
      serverTime: new Date().toISOString(),
    });
  });

  // Non-secret API naming & provider/model registry configuration
  app.get('/api/config/api-names', (_req, res) => {
    res.json({
      apiNaming: getRuntimeApiNaming(),
      intelligence: getIntelligenceStatus(),
    });
  });

  app.post('/api/config/api-names', (req, res) => {
    try {
      const saved = validateAndSaveApiNaming(req.body);
      pushAudit({
        category: 'system',
        title: 'API Naming Configuration Updated',
        detail: `${saved.coreDisplayName} (${saved.coreProviderName} / ${saved.coreModelName}) · ${saved.entries.length} endpoints`,
        status: 'completed',
      });
      res.json({
        ok: true,
        apiNaming: saved,
        intelligence: getIntelligenceStatus(),
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to save API naming configuration.';
      res.status(400).json({ error: message });
    }
  });

  // Real Host Server Metrics (explicitly marked as host-server)
  app.get('/api/system/metrics', (_req, res) => {
    const cpus = os.cpus();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;

    const metrics: HostSystemMetrics = {
      hostname: os.hostname(),
      platform: `${os.type()} ${os.release()}`,
      arch: os.arch(),
      uptimeSeconds: Math.floor(os.uptime()),
      cpuModel: cpus[0]?.model || 'Unknown Processor',
      cpuCores: cpus.length,
      cpuLoadPercent: sampleCpuUsagePercent(),
      memoryTotalBytes: totalMem,
      memoryUsedBytes: usedMem,
      memoryUsagePercent: totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 0,
      source: 'host-server',
      timestamp: new Date().toISOString(),
    };

    res.json(metrics);
  });

  // Natural language & command interpretation
  app.post('/api/command/interpret', async (req, res) => {
    if (!isEndpointEnabled('/api/command/interpret')) {
      res.status(403).json({ error: 'Command Interpreter API is disabled in API Names & Registry.' });
      return;
    }
    try {
      const body = (req.body || {}) as {
        message?: unknown;
        operatorName?: unknown;
        assistantName?: unknown;
        preferredBrowser?: unknown;
        companionConnected?: unknown;
        customApps?: unknown;
        history?: unknown;
      };

      if (typeof body.message !== 'string' || !body.message.trim()) {
        res.status(400).json({ error: 'Command message is required.' });
        return;
      }
      if (body.message.length > 1000) {
        res.status(400).json({ error: 'Command message exceeds maximum length (1000 characters).' });
        return;
      }

      const operatorName =
        typeof body.operatorName === 'string' && body.operatorName.trim()
          ? body.operatorName.trim().slice(0, 40)
          : 'Safal';
      const assistantName =
        typeof body.assistantName === 'string' && body.assistantName.trim()
          ? body.assistantName.trim().slice(0, 30)
          : 'Jarvis';
      const preferredBrowser: PreferredBrowser =
        body.preferredBrowser === 'chrome' ||
        body.preferredBrowser === 'arc' ||
        body.preferredBrowser === 'firefox' ||
        body.preferredBrowser === 'brave'
          ? body.preferredBrowser
          : 'safari';

      const customApps = Array.isArray(body.customApps)
        ? body.customApps
            .filter(
              (item): item is { id: string; label: string; macApp: string } =>
                Boolean(item) &&
                typeof item.id === 'string' &&
                typeof item.label === 'string' &&
                typeof item.macApp === 'string',
            )
            .slice(0, 25)
        : [];

      const history = Array.isArray(body.history)
        ? body.history
            .filter(
              (item): item is { role: 'operator' | 'assistant'; text: string } =>
                Boolean(item) &&
                (item.role === 'operator' || item.role === 'assistant') &&
                typeof item.text === 'string',
            )
            .slice(-6)
        : [];

      const result = await interpretNaturalCommand({
        message: body.message.trim(),
        operatorName,
        assistantName,
        preferredBrowser,
        companionConnected: Boolean(body.companionConnected),
        customApps,
        history,
      });

      pushAudit({
        category: 'command',
        title: `Intent: ${result.action.intent}`,
        detail: `Command processed via ${result.engineSource}`,
        status: result.action.requiresConfirmation ? 'pending' : 'completed',
      });

      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to interpret command.';
      const status =
        message.includes('API_KEY') ||
        message.includes('403') ||
        message.includes('401') ||
        message.includes('404') ||
        message.includes('NOT_FOUND')
          ? 502
          : 500;
      pushAudit({
        category: 'command',
        title: 'Command Interpretation Error',
        detail: message,
        status: 'failed',
      });
      res.status(status).json({ error: message });
    }
  });

  // Research mode endpoint
  app.post('/api/research/query', async (req, res) => {
    if (!isEndpointEnabled('/api/research/query')) {
      res.status(403).json({ error: 'Research Briefing API is disabled in API Names & Registry.' });
      return;
    }
    try {
      const { query } = (req.body || {}) as { query?: unknown };
      if (typeof query !== 'string' || query.trim().length < 2 || query.length > 400) {
        res.status(400).json({ error: 'Provide a research query between 2 and 400 characters.' });
        return;
      }
      const data = await runResearchQuery(query.trim());
      pushAudit({
        category: 'command',
        title: 'Research Briefing Executed',
        detail: query.trim().slice(0, 80),
        status: data.configured ? 'completed' : 'failed',
      });
      res.json(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Research query failed.';
      res.status(500).json({ error: message });
    }
  });

  // Cybersecurity Toolbox endpoints (real network/DNS/TLS diagnostics with SSRF protections)
  app.post('/api/security/dns', async (req, res) => {
    if (!isEndpointEnabled('/api/security/dns')) {
      res.status(403).json({ error: 'DNS Lookup API is disabled in API Names & Registry.' });
      return;
    }
    try {
      const { domain } = (req.body || {}) as { domain?: unknown };
      if (typeof domain !== 'string' || !domain.trim()) {
        res.status(400).json({ error: 'A valid public domain is required.' });
        return;
      }
      const result = await performDnsLookup(domain);
      pushAudit({
        category: 'security',
        title: `DNS Lookup: ${result.domain}`,
        detail: `Resolved in ${result.latencyMs} ms`,
        status: 'completed',
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'DNS lookup failed.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/security/domain-info', async (req, res) => {
    if (!isEndpointEnabled('/api/security/domain-info')) {
      res.status(403).json({ error: 'Domain & TLS Inspection API is disabled in API Names & Registry.' });
      return;
    }
    try {
      const { domain, authorized } = (req.body || {}) as { domain?: unknown; authorized?: unknown };
      if (authorized !== true) {
        res.status(403).json({ error: 'Explicit authorization confirmation is required before inspecting a domain.' });
        return;
      }
      if (typeof domain !== 'string' || !domain.trim()) {
        res.status(400).json({ error: 'A valid public domain is required.' });
        return;
      }
      const result = await inspectPublicDomain(domain);
      pushAudit({
        category: 'security',
        title: `Domain & TLS Inspection: ${result.domain}`,
        detail: `Checked ${result.resolvedIps.length} public IP(s) in ${result.latencyMs} ms`,
        status: 'completed',
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Domain inspection failed.';
      pushAudit({
        category: 'security',
        title: 'Domain Inspection Blocked/Failed',
        detail: message,
        status: 'blocked',
      });
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/security/ip-lookup', async (req, res) => {
    if (!isEndpointEnabled('/api/security/ip-lookup')) {
      res.status(403).json({ error: 'Public IP & RDAP API is disabled in API Names & Registry.' });
      return;
    }
    try {
      const { ip } = (req.body || {}) as { ip?: unknown };
      if (ip !== undefined && typeof ip !== 'string') {
        res.status(400).json({ error: 'Invalid IP parameter.' });
        return;
      }
      const result = await lookupPublicIpInfo(ip);
      pushAudit({
        category: 'security',
        title: `IP Lookup: ${result.ip}`,
        detail: `Scope: ${result.scope}`,
        status: 'completed',
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'IP lookup failed.';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/audit', (_req, res) => {
    res.json({ events: serverAuditLog });
  });

  // Always return JSON for unknown /api/* routes (never HTML or plain text)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'SPPY-OS API route not found.' });
  });

  // Ensure JSON parse errors or middleware errors under /api always return valid JSON
  app.use(
    '/api',
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      const message = err instanceof Error ? err.message : 'Internal API server error.';
      res.status(status).json({ error: message });
    },
  );

  return app;
}
