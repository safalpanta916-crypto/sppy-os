import crypto from 'node:crypto';
import { COMPANION_PORT } from './config.mjs';

export class HttpRequestError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

export const ACTION_REGISTRY = Object.freeze([
  'status',
  'capabilities',
  'metrics',
  'audit',
  'automation.toggle',
  'app.launch',
  'apps.custom.add',
  'apps.custom.remove',
  'project.open',
  'browser.workflow',
  'file.open_folder',
  'file.open_file',
  'file.locate',
  'file.create_folder',
  'file.create_text_file',
  'file.read_text_file',
]);

export function getAllowedOrigins() {
  const raw =
    process.env.SPPY_ALLOWED_ORIGINS ||
    'http://localhost:3000,http://127.0.0.1:3000';
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isOriginAllowed(origin) {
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

export function isHostHeaderAllowed(hostHeader) {
  if (!hostHeader) return true;
  const normalized = hostHeader.trim().toLowerCase();
  return (
    normalized === `127.0.0.1:${COMPANION_PORT}` ||
    normalized === `localhost:${COMPANION_PORT}` ||
    normalized === '127.0.0.1' ||
    normalized === 'localhost'
  );
}

export function sendJson(res, statusCode, payload, origin, extraHeaders = {}) {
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

export function verifyBearer(req, expectedToken) {
  const auth = req.headers.authorization || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const provided = Buffer.from(match[1].trim());
  const expected = Buffer.from(expectedToken);
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

export function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      raw += chunk;
      if (raw.length > 65536) {
        settled = true;
        reject(new HttpRequestError(413, 'Payload too large (max 64 KB).'));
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
