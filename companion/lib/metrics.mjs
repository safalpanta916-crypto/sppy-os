import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

let lastCpuTimes = os.cpus().map((c) => c.times);

export function sampleCpuUsagePercent() {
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

function readNetworkSummary() {
  const interfaces = os.networkInterfaces();
  const activeInterfaces = [];
  for (const [name, list] of Object.entries(interfaces)) {
    if (!Array.isArray(list)) continue;
    for (const iface of list) {
      if (!iface.internal && iface.family === 'IPv4') {
        activeInterfaces.push({
          name,
          address: iface.address,
        });
      }
    }
  }
  return {
    connected: activeInterfaces.length > 0,
    interfaces: activeInterfaces,
  };
}

export async function getMacMetrics() {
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
          availableBytes: Math.max(0, (totalKb - usedKb) * 1024),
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
    cpuModel: cpus[0]?.model || 'Host CPU',
    cpuCores: cpus.length,
    cpuLoadPercent,
    memoryTotalBytes: totalMem,
    memoryUsedBytes: usedMem,
    memoryUsagePercent: totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 0,
    source: 'mac-companion',
    disk,
    battery,
    network: readNetworkSummary(),
    timestamp: new Date().toISOString(),
  };
}
