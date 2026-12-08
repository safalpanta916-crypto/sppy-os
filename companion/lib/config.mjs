import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const COMPANION_ROOT = path.resolve(__dirname, '..');

const ALLOWED_ENV_KEYS = new Set([
  'LOCAL_AGENT_SECRET',
  'SPPY_COMPANION_PORT',
  'SPPY_ALLOWED_ORIGINS',
  'SPPY_AUTO_ENABLE',
]);

export function loadCompanionEnvFiles() {
  const candidates = [
    path.join(COMPANION_ROOT, '.env'),
    path.resolve(COMPANION_ROOT, '..', '.env'),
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

export const COMPANION_HOST = '127.0.0.1';
const parsedPort = Number(process.env.SPPY_COMPANION_PORT || 4848);
export const COMPANION_PORT =
  Number.isInteger(parsedPort) && parsedPort >= 1024 && parsedPort <= 65535
    ? parsedPort
    : 4848;
export const COMPANION_VERSION = '1.2.0';

export const TOKEN_FILE = path.join(COMPANION_ROOT, '.companion-token');
export const PROJECTS_CONFIG_FILE = path.join(COMPANION_ROOT, 'approved-projects.json');
export const CUSTOM_APPS_FILE = path.join(COMPANION_ROOT, 'custom-apps.json');

export function loadOrCreateToken() {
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

export function expandHomePath(inputPath) {
  if (inputPath === '~') return os.homedir();
  if (inputPath.startsWith('~/')) {
    return path.join(os.homedir(), inputPath.slice(2));
  }
  return inputPath;
}

export function resolveConfinedHomePath(targetPath) {
  const home = fs.realpathSync(os.homedir());
  const expanded = path.resolve(expandHomePath(targetPath));
  if (expanded !== home && !expanded.startsWith(home + path.sep)) {
    return {
      allowed: false,
      resolved: expanded,
      reason: 'Path must stay inside your home directory.',
    };
  }
  if (!fs.existsSync(expanded)) {
    const parent = path.dirname(expanded);
    if (fs.existsSync(parent)) {
      const realParent = fs.realpathSync(parent);
      if (realParent !== home && !realParent.startsWith(home + path.sep)) {
        return {
          allowed: false,
          resolved: expanded,
          reason: 'Parent directory resolves outside your home directory.',
        };
      }
    }
    return { allowed: true, exists: false, resolved: expanded };
  }
  const real = fs.realpathSync(expanded);
  if (real !== home && !real.startsWith(home + path.sep)) {
    return {
      allowed: false,
      resolved: real,
      reason: 'Symlink target resolves outside your home directory.',
    };
  }
  return { allowed: true, exists: true, resolved: real };
}

export function loadApprovedProjects() {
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

export function getApprovedDirectoryRoots() {
  const home = fs.realpathSync(os.homedir());
  const candidates = [
    { id: 'projects', label: 'Projects', path: path.join(home, 'Projects') },
    { id: 'downloads', label: 'Downloads', path: path.join(home, 'Downloads') },
    { id: 'desktop', label: 'Desktop', path: path.join(home, 'Desktop') },
    { id: 'documents', label: 'Documents', path: path.join(home, 'Documents') },
  ];

  const roots = new Map();
  for (const item of candidates) {
    const check = resolveConfinedHomePath(item.path);
    if (check.allowed) {
      roots.set(check.resolved, {
        id: item.id,
        label: item.label,
        path: check.resolved,
        exists: Boolean(check.exists),
      });
    }
  }
  for (const proj of loadApprovedProjects()) {
    roots.set(proj.path, {
      id: proj.id,
      label: proj.label,
      path: proj.path,
      exists: Boolean(proj.exists),
    });
  }
  return Array.from(roots.values());
}
