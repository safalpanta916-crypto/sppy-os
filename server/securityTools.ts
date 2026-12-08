import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import https from 'node:https';
import type { DnsLookupResult, DomainInspectionResult } from '../src/shared/types.ts';

const DOMAIN_REGEX =
  /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;

const BLOCKED_HOSTNAME_SUFFIXES = ['.local', '.internal', '.localhost', '.arpa', '.lan', '.home'];

export function sanitizeDomainInput(raw: string): string {
  let cleaned = raw.trim().toLowerCase();
  if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
    try {
      const parsed = new URL(cleaned);
      cleaned = parsed.hostname.toLowerCase();
    } catch {
      throw new Error('Invalid domain or URL format.');
    }
  }
  cleaned = cleaned.replace(/\.$/, '');
  if (!DOMAIN_REGEX.test(cleaned)) {
    throw new Error('Please enter a valid public domain name (e.g., example.com).');
  }
  if (
    cleaned === 'localhost' ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => cleaned.endsWith(suffix))
  ) {
    throw new Error('Private or local network hostnames are restricted.');
  }
  return cleaned;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.replace(/^::ffff:/i, '');
  const version = net.isIP(normalized);
  if (version === 4) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
    if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (version === 6) {
    const lower = normalized.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80') ||
      lower.startsWith('ff')
    ) {
      return true;
    }
    return false;
  }

  return true;
}

export async function resolveAndValidatePublicHost(domain: string): Promise<string[]> {
  const cleanDomain = sanitizeDomainInput(domain);
  const ips: string[] = [];

  try {
    const v4 = await dns.resolve4(cleanDomain);
    ips.push(...v4);
  } catch {
    // A records may not exist
  }

  try {
    const v6 = await dns.resolve6(cleanDomain);
    ips.push(...v6);
  } catch {
    // AAAA records may not exist
  }

  if (ips.length === 0) {
    throw new Error(`No public DNS address records resolved for ${cleanDomain}.`);
  }

  for (const ip of ips) {
    if (isPrivateOrReservedIp(ip)) {
      throw new Error(`Target ${cleanDomain} resolved to a restricted or non-public IP range.`);
    }
  }

  return ips;
}

export async function performDnsLookup(rawDomain: string): Promise<DnsLookupResult> {
  const domain = sanitizeDomainInput(rawDomain);
  const start = Date.now();

  const [a, aaaa, mx, ns, txt, cname] = await Promise.all([
    dns.resolve4(domain).catch(() => []),
    dns.resolve6(domain).catch(() => []),
    dns.resolveMx(domain).catch(() => []),
    dns.resolveNs(domain).catch(() => []),
    dns
      .resolveTxt(domain)
      .then((chunks) => chunks.map((parts) => parts.join('')))
      .catch(() => []),
    dns.resolveCname(domain).catch(() => []),
  ]);

  return {
    domain,
    latencyMs: Date.now() - start,
    records: {
      a,
      aaaa,
      mx: mx.sort((x, y) => x.priority - y.priority),
      ns,
      txt,
      cname,
    },
  };
}

export async function inspectPublicDomain(rawDomain: string): Promise<DomainInspectionResult> {
  const domain = sanitizeDomainInput(rawDomain);
  const resolvedIps = await resolveAndValidatePublicHost(domain);
  const targetIp = resolvedIps[0];
  const start = Date.now();

  const tlsInfo = await new Promise<DomainInspectionResult['tls']>((resolve) => {
    const socket = tls.connect(
      {
        host: targetIp,
        port: 443,
        servername: domain,
        timeout: 4500,
        rejectUnauthorized: false,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          const authorized = socket.authorized;
          const authorizationError = socket.authorizationError
            ? String(socket.authorizationError)
            : undefined;
          const validToDate = cert.valid_to ? new Date(cert.valid_to) : undefined;
          const daysRemaining = validToDate
            ? Math.floor((validToDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
            : undefined;

          const toStr = (val: string | string[] | undefined): string | undefined =>
            Array.isArray(val) ? val.join(', ') : val;

          resolve({
            authorized,
            authorizationError,
            subject:
              toStr(cert.subject?.CN) ||
              (cert.subject ? JSON.stringify(cert.subject) : undefined),
            issuer: toStr(cert.issuer?.O) || toStr(cert.issuer?.CN),
            validFrom: cert.valid_from,
            validTo: cert.valid_to,
            daysRemaining,
            protocol: socket.getProtocol() || undefined,
          });
        } catch {
          resolve({ authorized: false, authorizationError: 'Unable to parse peer certificate' });
        } finally {
          socket.end();
        }
      },
    );

    socket.on('timeout', () => {
      socket.destroy();
      resolve({ authorized: false, authorizationError: 'TLS handshake timed out' });
    });

    socket.on('error', (err) => {
      resolve({ authorized: false, authorizationError: err.message });
    });
  });

  const httpHeaders = await new Promise<DomainInspectionResult['httpHeaders']>((resolve) => {
    const req = https.request(
      {
        host: targetIp,
        port: 443,
        path: '/',
        method: 'HEAD',
        servername: domain,
        headers: {
          Host: domain,
          'User-Agent': 'SPPY-OS-Inspector/1.0',
        },
        timeout: 4500,
      },
      (res) => {
        const pick = (key: string) => {
          const val = res.headers[key];
          return Array.isArray(val) ? val.join(', ') : val;
        };
        resolve({
          statusCode: res.statusCode,
          strictTransportSecurity: pick('strict-transport-security'),
          contentSecurityPolicy: pick('content-security-policy'),
          xFrameOptions: pick('x-frame-options'),
          xContentTypeOptions: pick('x-content-type-options'),
          referrerPolicy: pick('referrer-policy'),
          server: pick('server'),
        });
        res.resume();
      },
    );

    req.on('timeout', () => {
      req.destroy();
      resolve({});
    });

    req.on('error', () => {
      resolve({});
    });

    req.end();
  });

  return {
    domain,
    resolvedIps,
    tls: tlsInfo,
    httpHeaders,
    latencyMs: Date.now() - start,
  };
}

export async function lookupPublicIpInfo(rawIp?: string) {
  let targetIp = (rawIp || '').trim();
  if (targetIp) {
    if (net.isIP(targetIp) === 0) {
      throw new Error('Invalid IPv4 or IPv6 address.');
    }
    if (isPrivateOrReservedIp(targetIp)) {
      return {
        ip: targetIp,
        scope: 'private-or-reserved',
        note: 'This address belongs to a private, loopback, or reserved network range.',
        reverseHostnames: [] as string[],
      };
    }
  }

  let detectedIp = targetIp;
  if (!detectedIp) {
    const res = await fetch('https://api.ipify.org?format=json', {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      throw new Error('Could not resolve external public IP.');
    }
    const data = (await res.json()) as { ip?: string };
    if (!data.ip || net.isIP(data.ip) === 0) {
      throw new Error('Received unexpected IP format from lookup service.');
    }
    detectedIp = data.ip;
  }

  const reverseHostnames = await dns.reverse(detectedIp).catch(() => []);

  let rdapSummary: {
    name?: string;
    country?: string;
    startAddress?: string;
    endAddress?: string;
    cidr?: string;
  } = {};

  try {
    const rdapRes = await fetch(`https://rdap.arin.net/registry/ip/${encodeURIComponent(detectedIp)}`, {
      headers: { Accept: 'application/rdap+json, application/json' },
      signal: AbortSignal.timeout(4500),
    });
    if (rdapRes.ok) {
      const rdap = (await rdapRes.json()) as {
        name?: string;
        country?: string;
        startAddress?: string;
        endAddress?: string;
        cidr0_cidrs?: Array<{ v4prefix?: string; v6prefix?: string; length?: number }>;
      };
      const firstCidr = rdap.cidr0_cidrs?.[0];
      const prefix = firstCidr?.v4prefix || firstCidr?.v6prefix;
      rdapSummary = {
        name: rdap.name,
        country: rdap.country,
        startAddress: rdap.startAddress,
        endAddress: rdap.endAddress,
        cidr: prefix && firstCidr?.length !== undefined ? `${prefix}/${firstCidr.length}` : undefined,
      };
    }
  } catch {
    // RDAP optional enrichment
  }

  return {
    ip: detectedIp,
    scope: 'public',
    reverseHostnames,
    rdap: rdapSummary,
  };
}
