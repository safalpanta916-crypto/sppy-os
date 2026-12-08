import http from 'node:http';
import os from 'node:os';
import {
  COMPANION_HOST,
  COMPANION_PORT,
  COMPANION_VERSION,
  getApprovedDirectoryRoots,
  loadApprovedProjects,
  loadOrCreateToken,
} from './lib/config.mjs';
import { getAuditEvents, getLastSuccess, recordAudit } from './lib/audit.mjs';
import {
  ACTION_REGISTRY,
  HttpRequestError,
  isHostHeaderAllowed,
  isOriginAllowed,
  readJsonBody,
  sendJson,
  verifyBearer,
} from './lib/security.mjs';
import { assertAutomationEnabled, getPermissionOverview } from './lib/permissions.mjs';
import { getMacMetrics } from './lib/metrics.mjs';
import {
  addCustomApp,
  getAllAllowlistedApps,
  launchAllowlistedApp,
  loadCustomApps,
  removeCustomApp,
} from './lib/apps.mjs';
import { checkPlaywrightAvailable, openUrlSafely, runYouTubeWorkflow } from './lib/browser.mjs';
import {
  createApprovedFolder,
  createApprovedTextFile,
  locateFilesInApprovedDirs,
  openApprovedFile,
  openApprovedFolder,
  openApprovedProject,
  readApprovedTextFile,
} from './lib/files.mjs';

const { token: AUTH_TOKEN, source: AUTH_SOURCE } = loadOrCreateToken();
let automationEnabled = process.env.SPPY_AUTO_ENABLE === 'true';

async function executeFileOperation(body) {
  const operation = typeof body.operation === 'string' ? body.operation.trim() : '';
  const targetPath = typeof body.targetPath === 'string' ? body.targetPath.trim() : '';
  const openWith =
    body.openWith === 'vscode' || body.openWith === 'finder' || body.openWith === 'terminal'
      ? body.openWith
      : 'default';

  switch (operation) {
    case 'open_folder': {
      const res = await openApprovedFolder(targetPath, openWith === 'default' ? 'finder' : openWith);
      recordAudit('automation', 'Opened Folder', res.path, 'completed');
      return res;
    }
    case 'open_file': {
      const res = await openApprovedFile(targetPath, openWith);
      recordAudit('automation', 'Opened File', res.path, 'completed');
      return res;
    }
    case 'locate_files': {
      const query = typeof body.query === 'string' ? body.query.trim() : targetPath;
      const directoryHint = typeof body.directory === 'string' ? body.directory.trim() : undefined;
      const res = locateFilesInApprovedDirs(query, directoryHint);
      recordAudit('automation', 'Located Files', res.summary, 'completed');
      return res;
    }
    case 'create_folder': {
      const res = createApprovedFolder(targetPath);
      recordAudit('automation', 'Created Folder', res.path, 'completed');
      return res;
    }
    case 'create_text_file': {
      const content = typeof body.content === 'string' ? body.content : '';
      const res = createApprovedTextFile(targetPath, content);
      recordAudit('automation', 'Created Text File', res.path, 'completed');
      return res;
    }
    case 'read_file': {
      const res = readApprovedTextFile(targetPath, body.authorized === true);
      recordAudit('automation', 'Read Text File', res.path, 'completed');
      return res;
    }
    default:
      throw new HttpRequestError(
        400,
        'Unsupported file operation. Allowed: open_folder, open_file, locate_files, create_folder, create_text_file, read_file.',
      );
  }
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
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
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
        version: COMPANION_VERSION,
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
  if (!verifyBearer(req, AUTH_TOKEN)) {
    sendJson(res, 401, { error: 'Unauthorized: invalid or missing companion token.' }, origin);
    return;
  }

  try {
    if (req.method === 'GET' && urlPath === '/capabilities') {
      const playwrightAvailable = await checkPlaywrightAvailable();
      const allApps = getAllAllowlistedApps();
      sendJson(
        res,
        200,
        {
          authenticated: true,
          automationEnabled,
          version: COMPANION_VERSION,
          platform: process.platform,
          hostname: os.hostname(),
          playwrightAvailable,
          allowlistedApps: allApps.map((a) => a.id),
          configuredApps: allApps,
          customApps: loadCustomApps(),
          approvedProjects: loadApprovedProjects().map(({ id, label, path: p }) => ({
            id,
            label,
            path: p,
          })),
          approvedDirectories: getApprovedDirectoryRoots(),
          permissions: getPermissionOverview(automationEnabled, playwrightAvailable),
          actionRegistry: ACTION_REGISTRY,
          lastSuccess: getLastSuccess(),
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
      sendJson(
        res,
        200,
        {
          events: getAuditEvents(),
          lastSuccess: getLastSuccess(),
        },
        origin,
      );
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

    if (req.method === 'POST' && urlPath === '/apps/custom') {
      const body = await readJsonBody(req);
      const added = addCustomApp(body);
      recordAudit('system', `Added App: ${added.label}`, `macOS app: ${added.macApp}`, 'completed');
      sendJson(res, 200, { ok: true, app: added, configuredApps: getAllAllowlistedApps() }, origin);
      return;
    }

    if (req.method === 'DELETE' && urlPath === '/apps/custom') {
      const body = await readJsonBody(req);
      const removedId = removeCustomApp(body.id);
      recordAudit('system', `Removed Custom App: ${removedId}`, 'Updated allowlist.', 'completed');
      sendJson(res, 200, { ok: true, removedId, configuredApps: getAllAllowlistedApps() }, origin);
      return;
    }

    if (req.method === 'POST' && urlPath === '/projects/open') {
      assertAutomationEnabled(automationEnabled);
      const body = await readJsonBody(req);
      const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : undefined;
      const openWith =
        body.openWith === 'finder' || body.openWith === 'terminal' ? body.openWith : 'vscode';

      const opened = await openApprovedProject(projectId, openWith);
      recordAudit(
        'launch',
        `Opened ${opened.project.label}`,
        `${opened.targetApp}: ${opened.resolved}`,
        'completed',
      );
      sendJson(
        res,
        200,
        { ok: true, summary: `Opened ${opened.project.label} in ${opened.targetApp}.`, path: opened.resolved },
        origin,
      );
      return;
    }

    if (req.method === 'POST' && urlPath === '/launch') {
      assertAutomationEnabled(automationEnabled);
      const body = await readJsonBody(req);
      const appId = typeof body.application === 'string' ? body.application.trim() : '';
      const projectId = typeof body.projectId === 'string' ? body.projectId.trim() : undefined;
      const launched = await launchAllowlistedApp(appId, projectId);
      recordAudit('launch', `Launched ${launched.label}`, launched.detail, 'completed');
      sendJson(res, 200, { ok: true, summary: launched.summary }, origin);
      return;
    }

    if (req.method === 'POST' && urlPath === '/browser/workflow') {
      assertAutomationEnabled(automationEnabled);
      const body = await readJsonBody(req);
      const workflowType = typeof body.type === 'string' ? body.type.trim() : 'open_url';
      const preferredBrowser =
        typeof body.preferredBrowser === 'string' ? body.preferredBrowser.trim() : 'safari';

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

        const safeUrl = await openUrlSafely(targetUrl, preferredBrowser);
        recordAudit('automation', 'Opened Browser URL', safeUrl, 'completed');
        sendJson(
          res,
          200,
          { ok: true, summary: `Opened ${safeUrl} in ${preferredBrowser}.`, url: safeUrl },
          origin,
        );
        return;
      }

      sendJson(res, 400, { error: 'Unsupported browser workflow type.' }, origin);
      return;
    }

    if (req.method === 'POST' && urlPath === '/files/operation') {
      assertAutomationEnabled(automationEnabled);
      const body = await readJsonBody(req);
      const result = await executeFileOperation(body);
      sendJson(res, 200, { ok: true, ...result }, origin);
      return;
    }

    if (req.method === 'POST' && urlPath === '/action') {
      assertAutomationEnabled(automationEnabled);
      const body = await readJsonBody(req);
      const action = typeof body.action === 'string' ? body.action.trim() : '';
      if (!ACTION_REGISTRY.includes(action)) {
        recordAudit('security', 'Blocked Invalid Action', action || 'empty', 'blocked');
        sendJson(res, 400, { error: `Action "${action}" is not in the companion action registry.` }, origin);
        return;
      }

      if (action === 'app.launch') {
        const launched = await launchAllowlistedApp(body.application, body.projectId);
        recordAudit('launch', `Launched ${launched.label}`, launched.detail, 'completed');
        sendJson(res, 200, { ok: true, summary: launched.summary }, origin);
        return;
      }

      if (action.startsWith('file.')) {
        const opMap = {
          'file.open_folder': 'open_folder',
          'file.open_file': 'open_file',
          'file.locate': 'locate_files',
          'file.create_folder': 'create_folder',
          'file.create_text_file': 'create_text_file',
          'file.read_text_file': 'read_file',
        };
        const result = await executeFileOperation({ ...body, operation: opMap[action] });
        sendJson(res, 200, { ok: true, ...result }, origin);
        return;
      }

      sendJson(res, 400, { error: `Action "${action}" should be invoked on its dedicated endpoint.` }, origin);
      return;
    }

    sendJson(res, 404, { error: 'Companion endpoint not found.' }, origin);
  } catch (err) {
    const statusCode = err instanceof HttpRequestError ? err.statusCode : 500;
    const message = err instanceof Error ? err.message : 'Companion execution error.';
    const auditStatus = statusCode === 403 ? 'blocked' : 'failed';
    recordAudit('system', 'Companion Action Error', message, auditStatus);
    sendJson(res, statusCode, { error: message }, origin);
  }
});

server.listen(COMPANION_PORT, COMPANION_HOST, () => {
  console.log('');
  console.log('=======================================================');
  console.log(`  SPPY-OS Local Companion v${COMPANION_VERSION} for macOS`);
  console.log('  Created by Safal Panta — SPPyntex');
  console.log('=======================================================');
  console.log(`  Listening strictly on: http://${COMPANION_HOST}:${COMPANION_PORT}`);
  console.log(`  Token source:          ${AUTH_SOURCE}`);
  console.log(`  Automation state:      ${automationEnabled ? 'ENABLED' : 'LOCKED (enable in SPPY-OS UI)'}`);
  console.log(`  Pairing Token:         ${AUTH_TOKEN}`);
  console.log('  Keep this token private. Paste it into SPPY-OS -> Local Companion.');
  console.log('=======================================================');
  console.log('');
});
