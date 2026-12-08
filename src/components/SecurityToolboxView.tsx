import { useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  FileCheck2,
  Globe,
  Hash,
  KeyRound,
  Network,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  ActivityEvent,
  DnsLookupResult,
  DomainInspectionResult,
  UserPreferences,
} from '../shared/types';
import { parseJsonResponse } from '../services/apiClient';

interface SecurityToolboxViewProps {
  preferences: UserPreferences;
  onAddActivity: (event: Omit<ActivityEvent, 'id' | 'timestamp'>) => void;
}

async function computeWebCryptoHash(
  buffer: ArrayBuffer,
  algorithm: 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512',
): Promise<string> {
  const digest = await crypto.subtle.digest(algorithm, buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function analyzePasswordStrength(password: string) {
  if (!password) {
    return {
      scoreLabel: 'Empty',
      entropyBits: 0,
      poolSize: 0,
      warnings: [] as string[],
    };
  }
  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/[0-9]/.test(password)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(password)) pool += 33;

  const warnings: string[] = [];
  if (password.length < 12) warnings.push('Use at least 12–16 characters.');
  if (/(.)\1{2,}/.test(password)) warnings.push('Avoid repeated character runs.');
  if (/1234|abcd|qwerty|password|admin|sppy/i.test(password)) {
    warnings.push('Contains a common keyboard or dictionary pattern.');
  }
  if (pool <= 36) warnings.push('Mix uppercase, lowercase, numbers, and symbols.');

  const entropyBits = Math.round(password.length * Math.log2(Math.max(1, pool)));
  const scoreLabel =
    entropyBits >= 80 && warnings.length === 0
      ? 'Strong'
      : entropyBits >= 55
        ? 'Moderate'
        : 'Weak';

  return { scoreLabel, entropyBits, poolSize: pool, warnings };
}

export function SecurityToolboxView({
  preferences,
  onAddActivity,
}: SecurityToolboxViewProps) {
  const isLight = preferences.theme === 'light';
  const cardCls = isLight
    ? 'bg-white border border-slate-200 rounded-xl'
    : 'bg-[#0E1412] border border-emerald-500/18 rounded-xl';
  const subCls = isLight
    ? 'bg-slate-50 border border-slate-200 rounded-lg'
    : 'bg-[#080C0A] border border-emerald-500/12 rounded-lg';

  // Public IP Lookup
  const [ipInput, setIpInput] = useState('');
  const [ipLoading, setIpLoading] = useState(false);
  const [ipResult, setIpResult] = useState<{
    ip: string;
    scope: string;
    note?: string;
    reverseHostnames: string[];
    rdap?: { name?: string; country?: string; cidr?: string };
  } | null>(null);
  const [ipError, setIpError] = useState<string | null>(null);

  // DNS Lookup
  const [dnsDomain, setDnsDomain] = useState('');
  const [dnsLoading, setDnsLoading] = useState(false);
  const [dnsResult, setDnsResult] = useState<DnsLookupResult | null>(null);
  const [dnsError, setDnsError] = useState<string | null>(null);

  // Authorized Domain & TLS Inspection
  const [inspectDomainInput, setInspectDomainInput] = useState('');
  const [inspectAuthorized, setInspectAuthorized] = useState(false);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectResult, setInspectResult] = useState<DomainInspectionResult | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);

  // Text Hash Generator
  const [hashText, setHashText] = useState('');
  const [hashAlg, setHashAlg] = useState<'SHA-256' | 'SHA-384' | 'SHA-512' | 'SHA-1'>('SHA-256');
  const [hashOutput, setHashOutput] = useState('');

  // File Hash Verification
  const [fileName, setFileName] = useState('');
  const [fileHash, setFileHash] = useState('');
  const [expectedHash, setExpectedHash] = useState('');

  // Password Strength Analyzer
  const [passwordInput, setPasswordInput] = useState('');
  const pwdAnalysis = analyzePasswordStrength(passwordInput);

  const runIpLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setIpLoading(true);
    setIpError(null);
    try {
      const res = await fetch('/api/security/ip-lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip: ipInput.trim() || undefined }),
      });
      const data = await parseJsonResponse<{
        ip: string;
        scope: string;
        note?: string;
        reverseHostnames: string[];
        rdap?: { name?: string; country?: string; cidr?: string };
      }>(res, 'IP lookup failed');
      setIpResult(data);
      onAddActivity({
        category: 'security',
        title: `IP Lookup: ${data.ip}`,
        detail: `Scope: ${data.scope}`,
        status: 'completed',
      });
    } catch (err) {
      setIpError(err instanceof Error ? err.message : 'IP lookup failed.');
    } finally {
      setIpLoading(false);
    }
  };

  const runDnsLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dnsDomain.trim()) return;
    setDnsLoading(true);
    setDnsError(null);
    try {
      const res = await fetch('/api/security/dns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: dnsDomain.trim() }),
      });
      const data = await parseJsonResponse<DnsLookupResult>(res, 'DNS lookup failed');
      setDnsResult(data);
      onAddActivity({
        category: 'security',
        title: `DNS Lookup: ${data.domain}`,
        detail: `Completed in ${data.latencyMs} ms`,
        status: 'completed',
      });
    } catch (err) {
      setDnsError(err instanceof Error ? err.message : 'DNS lookup failed.');
    } finally {
      setDnsLoading(false);
    }
  };

  const runDomainInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectDomainInput.trim()) return;
    setInspectLoading(true);
    setInspectError(null);
    try {
      const res = await fetch('/api/security/domain-info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: inspectDomainInput.trim(),
          authorized: inspectAuthorized,
        }),
      });
      const data = await parseJsonResponse<DomainInspectionResult>(
        res,
        'Domain inspection failed',
      );
      setInspectResult(data);
      onAddActivity({
        category: 'security',
        title: `TLS & Header Check: ${data.domain}`,
        detail: `Latency: ${data.latencyMs} ms`,
        status: 'completed',
      });
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : 'Domain inspection failed.');
    } finally {
      setInspectLoading(false);
    }
  };

  const handleComputeTextHash = async (
    text: string,
    alg: 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512',
  ) => {
    setHashText(text);
    setHashAlg(alg);
    if (!text) {
      setHashOutput('');
      return;
    }
    const bytes = new TextEncoder().encode(text);
    const hex = await computeWebCryptoHash(bytes.buffer, alg);
    setHashOutput(hex);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const buffer = await file.arrayBuffer();
    const hex = await computeWebCryptoHash(buffer, 'SHA-256');
    setFileHash(hex);
  };

  const normalizedExpected = expectedHash.trim().toLowerCase();
  const hashMatches =
    fileHash.length > 0 && normalizedExpected.length > 0 && fileHash === normalizedExpected;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-emerald-500/15 pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold">Cybersecurity Toolbox</h1>
          <p className="text-sm text-slate-400">
            Informational cryptographic utilities and authorization-gated public network diagnostics.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <a
            href="https://sppyntexsecurity.netlify.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
          >
            <span>SPPyntex Security</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <a
            href="https://sppyntex.netlify.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300"
          >
            <span>Cyber Attack Simulator</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* SECTION 1: Informational & Local Cryptographic Utilities */}
      <div className="space-y-4">
        <h2 className="text-sm font-medium text-emerald-400">
          01. Local Cryptographic &amp; Informational Utilities
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Hash Generator */}
          <section className={`${cardCls} p-5 space-y-4`}>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Hash Generator</h3>
              <Hash className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="flex gap-1.5">
              {(['SHA-256', 'SHA-384', 'SHA-512', 'SHA-1'] as const).map((alg) => (
                <button
                  key={alg}
                  type="button"
                  onClick={() => void handleComputeTextHash(hashText, alg)}
                  className={`px-2.5 py-1 rounded text-xs font-mono border ${
                    hashAlg === alg
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                      : 'border-emerald-500/15 text-slate-400'
                  }`}
                >
                  {alg}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={hashText}
              onChange={(e) => void handleComputeTextHash(e.target.value, hashAlg)}
              placeholder="Enter text to digest locally via Web Crypto..."
              className={`w-full rounded-lg p-3 text-xs font-mono border focus:outline-none focus:border-emerald-400 ${
                isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
              }`}
            />
            <div className={`${subCls} p-3 min-h-[64px]`}>
              <p className="text-[11px] text-slate-500 mb-1">{hashAlg} Hex Digest</p>
              <p className="font-mono text-xs break-all text-emerald-300">
                {hashOutput || 'Enter input above to compute digest.'}
              </p>
            </div>
          </section>

          {/* File Hash Verification */}
          <section className={`${cardCls} p-5 space-y-4`}>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">File Hash Verification</h3>
              <FileCheck2 className="h-4 w-4 text-cyan-400" />
            </div>
            <label className={`${subCls} p-4 block cursor-pointer hover:border-emerald-400/50 text-center`}>
              <input type="file" onChange={(e) => void handleFileChange(e)} className="hidden" />
              <span className="text-xs font-medium text-emerald-300">
                {fileName ? `Selected: ${fileName}` : 'Choose a local file to compute SHA-256'}
              </span>
            </label>
            <input
              type="text"
              value={expectedHash}
              onChange={(e) => setExpectedHash(e.target.value)}
              placeholder="Paste expected SHA-256 checksum..."
              className={`w-full rounded-lg px-3 py-2 text-xs font-mono border focus:outline-none focus:border-emerald-400 ${
                isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
              }`}
            />
            <div className={`${subCls} p-3 space-y-1.5`}>
              <p className="font-mono text-[11px] break-all text-slate-300">
                {fileHash || 'No file hashed yet.'}
              </p>
              {fileHash && normalizedExpected && (
                <div className="flex items-center gap-1.5 text-xs pt-1">
                  {hashMatches ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-400 font-medium">Checksum verified match</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-3.5 w-3.5 text-rose-400" />
                      <span className="text-rose-400 font-medium">Checksum mismatch</span>
                    </>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Password Strength Analyzer */}
          <section className={`${cardCls} p-5 space-y-4`}>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Password Strength Analysis</h3>
              <KeyRound className="h-4 w-4 text-emerald-400" />
            </div>
            <input
              type="password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Test password locally (never transmitted)..."
              className={`w-full rounded-lg px-3 py-2 text-sm border focus:outline-none focus:border-emerald-400 ${
                isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
              }`}
            />
            <div className={`${subCls} p-3.5 space-y-2`}>
              <div className="flex items-center justify-between text-xs">
                <span>Rating:</span>
                <span
                  className={`font-semibold ${
                    pwdAnalysis.scoreLabel === 'Strong'
                      ? 'text-emerald-400'
                      : pwdAnalysis.scoreLabel === 'Moderate'
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }`}
                >
                  {pwdAnalysis.scoreLabel}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span>Estimated Entropy:</span>
                <span className="font-mono tabular-nums">{pwdAnalysis.entropyBits} bits</span>
              </div>
              {pwdAnalysis.warnings.length > 0 && (
                <ul className="text-[11px] text-amber-300 space-y-1 pt-1 border-t border-emerald-500/12">
                  {pwdAnalysis.warnings.map((w) => (
                    <li key={w}>· {w}</li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* SECTION 2: Network & Authorized Domain Diagnostics */}
      <div className="space-y-4">
        <h2 className="text-sm font-medium text-cyan-400">
          02. Public IP, DNS &amp; Authorized Target Diagnostics
        </h2>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Public IP Lookup */}
          <section className={`${cardCls} p-5 space-y-4`}>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Public IP &amp; RDAP Lookup</h3>
              <Network className="h-4 w-4 text-emerald-400" />
            </div>
            <form onSubmit={runIpLookup} className="flex gap-2">
              <input
                type="text"
                value={ipInput}
                onChange={(e) => setIpInput(e.target.value)}
                placeholder="Leave blank for current exit IP, or enter public IP..."
                className={`flex-1 rounded-lg px-3 py-2 text-xs font-mono border focus:outline-none focus:border-emerald-400 ${
                  isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
                }`}
              />
              <button
                type="submit"
                disabled={ipLoading}
                className="px-4 py-2 rounded-lg bg-emerald-500 text-[#05110B] text-xs font-semibold hover:bg-emerald-400 disabled:opacity-50"
              >
                {ipLoading ? 'Checking...' : 'Lookup IP'}
              </button>
            </form>
            {ipError && <p className="text-xs text-rose-400">{ipError}</p>}
            {ipResult && (
              <div className={`${subCls} p-3.5 text-xs space-y-1.5 font-mono`}>
                <p>IP: {ipResult.ip}</p>
                <p>Scope: {ipResult.scope}</p>
                {ipResult.rdap?.name && <p>Network: {ipResult.rdap.name}</p>}
                {ipResult.rdap?.cidr && <p>CIDR: {ipResult.rdap.cidr}</p>}
                {ipResult.rdap?.country && <p>Country: {ipResult.rdap.country}</p>}
                {ipResult.reverseHostnames.length > 0 && (
                  <p>PTR: {ipResult.reverseHostnames.join(', ')}</p>
                )}
                {ipResult.note && <p className="text-amber-300">{ipResult.note}</p>}
              </div>
            )}
          </section>

          {/* DNS Lookup */}
          <section className={`${cardCls} p-5 space-y-4`}>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">DNS Record Lookup</h3>
              <Globe className="h-4 w-4 text-cyan-400" />
            </div>
            <form onSubmit={runDnsLookup} className="flex gap-2">
              <input
                type="text"
                value={dnsDomain}
                onChange={(e) => setDnsDomain(e.target.value)}
                placeholder="example.com"
                className={`flex-1 rounded-lg px-3 py-2 text-xs font-mono border focus:outline-none focus:border-emerald-400 ${
                  isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
                }`}
              />
              <button
                type="submit"
                disabled={dnsLoading}
                className="px-4 py-2 rounded-lg bg-emerald-500 text-[#05110B] text-xs font-semibold hover:bg-emerald-400 disabled:opacity-50"
              >
                {dnsLoading ? 'Resolving...' : 'Resolve DNS'}
              </button>
            </form>
            {dnsError && <p className="text-xs text-rose-400">{dnsError}</p>}
            {dnsResult && (
              <div className={`${subCls} p-3.5 text-xs font-mono space-y-1.5 max-h-52 overflow-y-auto`}>
                <p className="text-emerald-400">
                  {dnsResult.domain} ({dnsResult.latencyMs} ms)
                </p>
                <p>A: {dnsResult.records.a.join(', ') || 'None'}</p>
                <p>AAAA: {dnsResult.records.aaaa.join(', ') || 'None'}</p>
                <p>
                  MX:{' '}
                  {dnsResult.records.mx.map((m) => `${m.priority} ${m.exchange}`).join(', ') ||
                    'None'}
                </p>
                <p>NS: {dnsResult.records.ns.join(', ') || 'None'}</p>
                <p className="break-all">TXT: {dnsResult.records.txt.join(' | ') || 'None'}</p>
              </div>
            )}
          </section>
        </div>

        {/* Active Target TLS & HTTP Security Header Inspection (Authorization Gated) */}
        <section className={`${cardCls} p-5 space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold">
                Authorized Domain TLS &amp; Security Header Inspection
              </h3>
              <p className="text-xs text-slate-400">
                Active TLS handshake and HTTP header verification. Private/internal IP targets are strictly blocked.
              </p>
            </div>
            {inspectAuthorized ? (
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-amber-400" />
            )}
          </div>

          <form onSubmit={runDomainInspection} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={inspectDomainInput}
                onChange={(e) => setInspectDomainInput(e.target.value)}
                placeholder="Authorized public domain (e.g., sppyntex.vercel.app)"
                className={`flex-1 rounded-lg px-3 py-2 text-xs font-mono border focus:outline-none focus:border-emerald-400 ${
                  isLight ? 'bg-slate-50 border-slate-300' : 'bg-[#080C0A] border-emerald-500/20 text-white'
                }`}
              />
              <button
                type="submit"
                disabled={inspectLoading || !inspectAuthorized}
                className="px-4 py-2 rounded-lg bg-emerald-500 text-[#05110B] text-xs font-semibold hover:bg-emerald-400 disabled:opacity-40 whitespace-nowrap"
              >
                {inspectLoading ? 'Inspecting...' : 'Run TLS & Header Check'}
              </button>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={inspectAuthorized}
                onChange={(e) => setInspectAuthorized(e.target.checked)}
                className="rounded border-emerald-500/40 accent-emerald-500"
              />
              <span>
                I confirm this inspection targets a public domain I own or am explicitly authorized to verify.
              </span>
            </label>
          </form>

          {inspectError && <p className="text-xs text-rose-400">{inspectError}</p>}

          {inspectResult && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className={`${subCls} p-4 text-xs font-mono space-y-1.5`}>
                <p className="text-emerald-400 font-semibold">TLS Certificate</p>
                <p>Trusted: {inspectResult.tls.authorized ? 'Yes' : 'No'}</p>
                <p>Subject: {inspectResult.tls.subject || 'Unavailable'}</p>
                <p>Issuer: {inspectResult.tls.issuer || 'Unavailable'}</p>
                <p>Protocol: {inspectResult.tls.protocol || 'Unavailable'}</p>
                <p>
                  Valid Until: {inspectResult.tls.validTo || 'Unavailable'}
                  {inspectResult.tls.daysRemaining !== undefined
                    ? ` (${inspectResult.tls.daysRemaining}d remaining)`
                    : ''}
                </p>
              </div>
              <div className={`${subCls} p-4 text-xs font-mono space-y-1.5`}>
                <p className="text-cyan-400 font-semibold">HTTP Security Headers</p>
                <p>Status: {inspectResult.httpHeaders.statusCode ?? 'Unavailable'}</p>
                <p className="truncate">
                  HSTS: {inspectResult.httpHeaders.strictTransportSecurity || 'Missing'}
                </p>
                <p className="truncate">
                  CSP: {inspectResult.httpHeaders.contentSecurityPolicy || 'Missing'}
                </p>
                <p>X-Frame-Options: {inspectResult.httpHeaders.xFrameOptions || 'Missing'}</p>
                <p>
                  X-Content-Type-Options:{' '}
                  {inspectResult.httpHeaders.xContentTypeOptions || 'Missing'}
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
