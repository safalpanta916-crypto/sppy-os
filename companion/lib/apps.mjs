import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { CUSTOM_APPS_FILE } from './config.mjs';
import { HttpRequestError } from './security.mjs';
import { assertMacOS } from './permissions.mjs';
import { openApprovedProject } from './files.mjs';

const execFileAsync = promisify(execFile);

export const BUILTIN_APPS = Object.freeze({
  safari: { id: 'safari', label: 'Safari', macApp: 'Safari', builtin: true },
  chrome: { id: 'chrome', label: 'Google Chrome', macApp: 'Google Chrome', builtin: true },
  finder: { id: 'finder', label: 'Finder', macApp: 'Finder', builtin: true },
  terminal: { id: 'terminal', label: 'Terminal', macApp: 'Terminal', builtin: true },
  vscode: { id: 'vscode', label: 'VS Code', macApp: 'Visual Studio Code', builtin: true },
  system_settings: {
    id: 'system_settings',
    label: 'System Settings',
    macApp: 'System Settings',
    builtin: true,
  },
  calendar: { id: 'calendar', label: 'Calendar', macApp: 'Calendar', builtin: true },
  notes: { id: 'notes', label: 'Notes', macApp: 'Notes', builtin: true },
  arc: { id: 'arc', label: 'Arc', macApp: 'Arc', builtin: true },
});

const SAFE_APP_NAME_REGEX = /^[A-Za-z0-9][A-Za-z0-9 ._+&-]{1,58}$/;
const SAFE_APP_ID_REGEX = /^[a-z0-9][a-z0-9_-]{1,38}$/;

export function loadCustomApps() {
  try {
    if (!fs.existsSync(CUSTOM_APPS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(CUSTOM_APPS_FILE, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          SAFE_APP_ID_REGEX.test(item.id) &&
          typeof item.label === 'string' &&
          SAFE_APP_NAME_REGEX.test(item.label) &&
          typeof item.macApp === 'string' &&
          SAFE_APP_NAME_REGEX.test(item.macApp) &&
          !Object.hasOwn(BUILTIN_APPS, item.id),
      )
      .slice(0, 25)
      .map((item) => ({
        id: item.id,
        label: item.label.trim(),
        macApp: item.macApp.trim(),
        builtin: false,
      }));
  } catch {
    return [];
  }
}

export function getAllAllowlistedApps() {
  const builtins = Object.values(BUILTIN_APPS);
  const custom = loadCustomApps();
  return [
    ...builtins,
    {
      id: 'sppyntex_workspace',
      label: 'SPPyntex Project',
      macApp: 'Visual Studio Code',
      builtin: true,
    },
    ...custom,
  ];
}

export function addCustomApp(input) {
  const macApp = typeof input.macApp === 'string' ? input.macApp.trim() : '';
  const label = typeof input.label === 'string' && input.label.trim() ? input.label.trim() : macApp;
  if (!SAFE_APP_NAME_REGEX.test(macApp) || !SAFE_APP_NAME_REGEX.test(label)) {
    throw new HttpRequestError(
      400,
      'Application name must be 2–59 safe characters (letters, numbers, spaces, ., _, +, &, -).',
    );
  }
  const rawId =
    typeof input.id === 'string' && input.id.trim()
      ? input.id.trim().toLowerCase()
      : macApp.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

  if (!SAFE_APP_ID_REGEX.test(rawId)) {
    throw new HttpRequestError(400, 'Generated application ID must be lowercase alphanumeric/underscore.');
  }
  if (Object.hasOwn(BUILTIN_APPS, rawId) || rawId === 'sppyntex_workspace') {
    throw new HttpRequestError(409, `"${rawId}" is already a built-in SPPY-OS allowlist application.`);
  }

  const existing = loadCustomApps().filter((a) => a.id !== rawId);
  const next = [...existing, { id: rawId, label, macApp, builtin: false }];
  if (next.length > 25) {
    throw new HttpRequestError(400, 'Maximum of 25 custom applications supported.');
  }
  fs.writeFileSync(CUSTOM_APPS_FILE, JSON.stringify(next, null, 2), { mode: 0o600 });
  return { id: rawId, label, macApp, builtin: false };
}

export function removeCustomApp(appId) {
  const cleanId = typeof appId === 'string' ? appId.trim().toLowerCase() : '';
  if (!SAFE_APP_ID_REGEX.test(cleanId)) {
    throw new HttpRequestError(400, 'Invalid custom application ID.');
  }
  const current = loadCustomApps();
  const next = current.filter((a) => a.id !== cleanId);
  if (next.length === current.length) {
    throw new HttpRequestError(404, `Custom application "${cleanId}" was not found.`);
  }
  fs.writeFileSync(CUSTOM_APPS_FILE, JSON.stringify(next, null, 2), { mode: 0o600 });
  return cleanId;
}

export async function launchAllowlistedApp(appId, projectId) {
  const cleanId = typeof appId === 'string' ? appId.trim().toLowerCase() : '';
  if (!cleanId || cleanId.length > 64) {
    throw new HttpRequestError(400, 'Field "application" must be a valid non-empty identifier.');
  }

  if (cleanId === 'sppyntex_workspace') {
    const opened = await openApprovedProject(projectId, 'vscode');
    return {
      summary: `Opened ${opened.project.label} in ${opened.targetApp}.`,
      detail: opened.resolved,
      label: opened.project.label,
    };
  }

  const customMatch = loadCustomApps().find(
    (c) => c.id === cleanId || c.macApp.toLowerCase() === cleanId || c.label.toLowerCase() === cleanId,
  );
  const entry = Object.hasOwn(BUILTIN_APPS, cleanId) ? BUILTIN_APPS[cleanId] : customMatch;

  if (!entry) {
    throw new HttpRequestError(403, `Application "${appId}" is not in the companion allowlist.`);
  }

  assertMacOS(`Launching ${entry.label}`);
  await execFileAsync('open', ['-a', entry.macApp], { timeout: 6000 });
  return {
    summary: `${entry.label} is now open.`,
    detail: `macOS app: ${entry.macApp}`,
    label: entry.label,
  };
}
