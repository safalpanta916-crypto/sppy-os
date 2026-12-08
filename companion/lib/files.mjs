import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  getApprovedDirectoryRoots,
  loadApprovedProjects,
  resolveConfinedHomePath,
} from './config.mjs';
import { HttpRequestError } from './security.mjs';
import { assertMacOS } from './permissions.mjs';

const execFileAsync = promisify(execFile);

const MAX_READ_BYTES = 32768;
const MAX_WRITE_BYTES = 65536;
const SAFE_TEXT_EXTENSIONS = new Set(['.txt', '.md', '.json', '.log', '.csv', '.yaml', '.yml']);

function resolveInsideApprovedRoots(rawTarget) {
  const input = typeof rawTarget === 'string' ? rawTarget.trim() : '';
  if (!input) {
    throw new HttpRequestError(400, 'A target path inside an approved directory is required.');
  }

  // Allow shorthand directory IDs such as "downloads", "desktop", "documents", "projects", "sppyntex_workspace"
  const roots = getApprovedDirectoryRoots();
  const rootById = roots.find((r) => r.id === input.toLowerCase() || r.label.toLowerCase() === input.toLowerCase());
  const normalizedTarget = rootById ? rootById.path : input;

  const homeCheck = resolveConfinedHomePath(normalizedTarget);
  if (!homeCheck.allowed) {
    throw new HttpRequestError(403, homeCheck.reason || 'Path outside home directory is blocked.');
  }

  const inApprovedRoot = roots.some(
    (root) => homeCheck.resolved === root.path || homeCheck.resolved.startsWith(root.path + path.sep),
  );
  if (!inApprovedRoot) {
    throw new HttpRequestError(
      403,
      `Access denied: "${homeCheck.resolved}" is outside approved directories (${roots.map((r) => r.label).join(', ')}).`,
    );
  }

  return homeCheck;
}

export async function openApprovedProject(projectId, openWith = 'vscode') {
  const projects = loadApprovedProjects();
  const proj = projectId ? projects.find((item) => item.id === projectId) : projects[0];
  if (!proj) {
    throw new HttpRequestError(
      404,
      projectId ? `Approved project "${projectId}" was not found.` : 'No approved project folder configured.',
    );
  }

  const check = resolveConfinedHomePath(proj.path);
  if (!check.allowed) {
    throw new HttpRequestError(403, check.reason || 'Project path outside user home directory is blocked.');
  }
  if (!check.exists) {
    throw new HttpRequestError(404, `Configured project folder does not exist on disk: ${check.resolved}`);
  }

  assertMacOS(`Opening ${proj.label}`);
  const targetApp =
    openWith === 'finder'
      ? 'Finder'
      : openWith === 'terminal'
        ? 'Terminal'
        : 'Visual Studio Code';

  await execFileAsync('open', ['-a', targetApp, check.resolved], { timeout: 6000 });
  return { project: proj, targetApp, resolved: check.resolved };
}

export async function openApprovedFolder(targetPath, openWith = 'finder') {
  const check = resolveInsideApprovedRoots(targetPath);
  if (!check.exists) {
    throw new HttpRequestError(404, `Folder does not exist on disk: ${check.resolved}`);
  }
  const stat = fs.statSync(check.resolved);
  if (!stat.isDirectory()) {
    throw new HttpRequestError(400, `Target is not a folder: ${check.resolved}`);
  }

  assertMacOS('Opening a folder');
  const app =
    openWith === 'vscode' ? 'Visual Studio Code' : openWith === 'terminal' ? 'Terminal' : 'Finder';
  await execFileAsync('open', ['-a', app, check.resolved], { timeout: 6000 });
  return {
    summary: `Opened ${path.basename(check.resolved)} in ${app}.`,
    path: check.resolved,
  };
}

export async function openApprovedFile(targetPath, openWith = 'default') {
  const check = resolveInsideApprovedRoots(targetPath);
  if (!check.exists) {
    throw new HttpRequestError(404, `File does not exist on disk: ${check.resolved}`);
  }
  const stat = fs.statSync(check.resolved);
  if (!stat.isFile()) {
    throw new HttpRequestError(400, `Target is not a file: ${check.resolved}`);
  }

  assertMacOS('Opening a file');
  const args = openWith === 'vscode' ? ['-a', 'Visual Studio Code', check.resolved] : [check.resolved];
  await execFileAsync('open', args, { timeout: 6000 });
  return {
    summary: `Opened ${path.basename(check.resolved)}${openWith === 'vscode' ? ' in VS Code' : ''}.`,
    path: check.resolved,
  };
}

export function locateFilesInApprovedDirs(query, directoryHint) {
  const needle = typeof query === 'string' ? query.trim().toLowerCase() : '';
  if (!needle || needle.length > 120) {
    throw new HttpRequestError(400, 'Search filename query must be 1–120 characters.');
  }

  const searchRoots = directoryHint
    ? [resolveInsideApprovedRoots(directoryHint).resolved]
    : getApprovedDirectoryRoots()
        .filter((r) => r.exists)
        .map((r) => r.path);

  const matches = [];
  const skipDirs = new Set(['node_modules', '.git', 'dist', '.next', '.cache']);

  function walk(dirPath, depth) {
    if (depth > 3 || matches.length >= 30) return;
    let entries;
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (matches.length >= 30) break;
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dirPath, entry.name);
      if (entry.name.toLowerCase().includes(needle)) {
        matches.push({
          name: entry.name,
          path: full,
          type: entry.isDirectory() ? 'directory' : 'file',
        });
      }
      if (entry.isDirectory() && !skipDirs.has(entry.name)) {
        walk(full, depth + 1);
      }
    }
  }

  for (const root of searchRoots) {
    if (fs.existsSync(root)) {
      walk(root, 0);
    }
  }

  return {
    summary:
      matches.length > 0
        ? `Found ${matches.length} match${matches.length === 1 ? '' : 'es'} for "${query}" inside approved directories.`
        : `No files or folders matching "${query}" were found in approved directories.`,
    matches,
  };
}

export function createApprovedFolder(targetPath) {
  const check = resolveInsideApprovedRoots(targetPath);
  if (check.exists) {
    throw new HttpRequestError(409, `Folder already exists: ${check.resolved}`);
  }
  const parent = path.dirname(check.resolved);
  if (!fs.existsSync(parent)) {
    throw new HttpRequestError(404, `Parent directory does not exist: ${parent}`);
  }
  fs.mkdirSync(check.resolved, { recursive: false });
  return {
    summary: `Created folder "${path.basename(check.resolved)}" inside ${path.basename(parent)}.`,
    path: check.resolved,
  };
}

export function createApprovedTextFile(targetPath, content = '') {
  const check = resolveInsideApprovedRoots(targetPath);
  const ext = path.extname(check.resolved).toLowerCase();
  if (!SAFE_TEXT_EXTENSIONS.has(ext)) {
    throw new HttpRequestError(
      400,
      `Only plain text file extensions are allowed (${Array.from(SAFE_TEXT_EXTENSIONS).join(', ')}).`,
    );
  }
  if (typeof content !== 'string' || Buffer.byteLength(content, 'utf8') > MAX_WRITE_BYTES) {
    throw new HttpRequestError(400, 'Text content must be a string under 64 KB.');
  }
  if (check.exists) {
    throw new HttpRequestError(409, `Refusing to overwrite existing file: ${check.resolved}`);
  }
  const parent = path.dirname(check.resolved);
  if (!fs.existsSync(parent)) {
    throw new HttpRequestError(404, `Parent directory does not exist: ${parent}`);
  }
  fs.writeFileSync(check.resolved, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  return {
    summary: `Created text file "${path.basename(check.resolved)}".`,
    path: check.resolved,
  };
}

export function readApprovedTextFile(targetPath, authorized) {
  if (authorized !== true) {
    throw new HttpRequestError(
      403,
      'Explicit operator authorization is required before reading file contents.',
    );
  }
  const check = resolveInsideApprovedRoots(targetPath);
  if (!check.exists) {
    throw new HttpRequestError(404, `File does not exist: ${check.resolved}`);
  }
  const stat = fs.statSync(check.resolved);
  if (!stat.isFile()) {
    throw new HttpRequestError(400, `Target is not a file: ${check.resolved}`);
  }
  if (stat.size > MAX_READ_BYTES) {
    throw new HttpRequestError(400, `File exceeds ${MAX_READ_BYTES / 1024} KB safe read limit.`);
  }
  const content = fs.readFileSync(check.resolved, 'utf8');
  return {
    summary: `Read ${path.basename(check.resolved)} (${stat.size} bytes).`,
    path: check.resolved,
    content,
  };
}
