import { HttpRequestError } from './security.mjs';

export function assertMacOS(actionLabel) {
  if (process.platform !== 'darwin') {
    throw new HttpRequestError(
      400,
      `${actionLabel} requires macOS (current host platform: ${process.platform}).`,
    );
  }
}

export function assertAutomationEnabled(automationEnabled) {
  if (!automationEnabled) {
    throw new HttpRequestError(
      403,
      'Desktop automation is currently locked. Enable control in SPPY-OS Local Companion settings.',
    );
  }
}

export function getPermissionOverview(automationEnabled, playwrightAvailable) {
  return [
    {
      id: 'automation_gate',
      name: 'SPPY-OS Automation Gate',
      status: automationEnabled ? 'enabled' : 'locked',
      note: 'User-controlled toggle protecting macOS app, file, and browser actions.',
    },
    {
      id: 'macos_automation',
      name: 'macOS Automation (Apple Events)',
      status: process.platform === 'darwin' ? 'macOS-managed' : 'unsupported-os',
      note: 'Managed in System Settings -> Privacy & Security -> Automation.',
    },
    {
      id: 'macos_files',
      name: 'Files and Folders',
      status: process.platform === 'darwin' ? 'confined-home-roots' : 'unsupported-os',
      note: 'Restricted strictly to approved directories inside your user home folder.',
    },
    {
      id: 'playwright_browser',
      name: 'Playwright Browser Automation',
      status: playwrightAvailable ? 'available' : 'fallback-to-system-browser',
      note: playwrightAvailable
        ? 'Chromium automation available for multi-step YouTube playback.'
        : 'Uses macOS default browser open-url unless playwright Chromium is installed.',
    },
  ];
}
