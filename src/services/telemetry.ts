import type { BrowserTelemetry, HostSystemMetrics } from '../shared/types';
import { parseJsonResponse } from './apiClient';

interface NavigatorBattery {
  level: number;
  charging: boolean;
}

interface NavigatorWithExtras extends Navigator {
  getBattery?: () => Promise<NavigatorBattery>;
  connection?: {
    effectiveType?: string;
    downlink?: number;
  };
}

export async function collectBrowserTelemetry(): Promise<BrowserTelemetry> {
  const nav = navigator as NavigatorWithExtras;
  const result: BrowserTelemetry = {
    online: navigator.onLine,
    effectiveType: nav.connection?.effectiveType,
    downlinkMbps: nav.connection?.downlink,
    batterySupported: typeof nav.getBattery === 'function',
    hardwareCores: navigator.hardwareConcurrency,
  };

  if (typeof nav.getBattery === 'function') {
    try {
      const battery = await nav.getBattery();
      result.batteryPercent = Math.round(battery.level * 100);
      result.batteryCharging = battery.charging;
    } catch {
      result.batterySupported = false;
    }
  }

  if (navigator.storage && typeof navigator.storage.estimate === 'function') {
    try {
      const est = await navigator.storage.estimate();
      result.storageUsedBytes = est.usage;
      result.storageQuotaBytes = est.quota;
    } catch {
      // Storage estimate unavailable
    }
  }

  return result;
}

export async function fetchHostServerMetrics(): Promise<HostSystemMetrics> {
  const res = await fetch('/api/system/metrics');
  return parseJsonResponse<HostSystemMetrics>(res, 'Failed to load host server telemetry');
}

export function formatBytes(bytes?: number): string {
  if (bytes === undefined || Number.isNaN(bytes)) return 'Unavailable';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, i);
  return `${value.toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
}

export function formatUptime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    return `${days}d ${hrs % 24}h`;
  }
  return `${hrs}h ${mins}m`;
}
