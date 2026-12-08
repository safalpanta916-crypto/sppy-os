import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { HttpRequestError } from './security.mjs';
import { assertMacOS } from './permissions.mjs';

const execFileAsync = promisify(execFile);

const BROWSER_APP_MAP = Object.freeze({
  safari: 'Safari',
  chrome: 'Google Chrome',
  arc: 'Arc',
  firefox: 'Firefox',
  brave: 'Brave Browser',
});

let activeBrowser = null;

export async function checkPlaywrightAvailable() {
  try {
    await import('playwright');
    return true;
  } catch {
    return false;
  }
}

export function validateSafeHttpUrl(urlString) {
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
  return parsed.toString();
}

export async function openUrlSafely(urlString, preferredBrowser = 'safari') {
  const safeUrl = validateSafeHttpUrl(urlString);
  assertMacOS('Opening a browser URL');
  const browserApp = Object.hasOwn(BROWSER_APP_MAP, preferredBrowser)
    ? BROWSER_APP_MAP[preferredBrowser]
    : undefined;
  const args = browserApp ? ['-a', browserApp, safeUrl] : [safeUrl];
  await execFileAsync('open', args, { timeout: 6000 });
  return safeUrl;
}

export async function runYouTubeWorkflow(query, requiresPlayback, preferredBrowser) {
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
