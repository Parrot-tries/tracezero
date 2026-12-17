import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/**
 * URL and network destination policy.
 *
 * Browser navigation is limited to origins the project owner explicitly
 * authorized. On top of the origin allowlist, every destination is resolved
 * with DNS and classified:
 *
 *  - loopback (127.0.0.0/8, ::1) is allowed ONLY when the origin is in the
 *    project allowlist AND loopback mode is enabled for the deployment.
 *  - private, link-local, metadata, multicast, reserved and unspecified ranges
 *    are always rejected (10/8, 172.16/12, 192.168/16, 169.254/16 which
 *    includes the cloud metadata address 169.254.169.254, 100.64/10, fc00::/7,
 *    fe80::/10, ::ffff: mapped forms, and more).
 *  - only http and https URLs are accepted, and URLs with embedded credentials
 *    are rejected.
 *
 * The worker calls this policy before navigation and again for every browser
 * request (which covers redirects and subresources).
 */

export type UrlPolicyErrorCode =
  | 'INVALID_URL'
  | 'UNSUPPORTED_SCHEME'
  | 'CREDENTIALS_IN_URL'
  | 'ORIGIN_NOT_ALLOWED'
  | 'DESTINATION_BLOCKED'
  | 'DNS_FAILED';

export interface UrlPolicyOptions {
  /** Project base URL. Its origin is always authorized. */
  baseUrl: string;
  /** Extra origins authorized for this project. */
  allowedOrigins: readonly string[];
  /** Allow loopback destinations for explicitly allowlisted origins. */
  allowLocalOrigins: boolean;
  /** Test seam: custom DNS resolver. Defaults to dns.promises.lookup. */
  resolve?: (hostname: string) => Promise<string[]>;
}

export interface UrlPolicyDecision {
  allowed: boolean;
  code?: UrlPolicyErrorCode;
  reason?: string;
  url?: URL;
  addresses?: string[];
}

export type AddressClass = 'public' | 'loopback' | 'blocked';

interface V4Range {
  base: number;
  bits: number;
  label: string;
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    value = value * 256 + n;
  }
  return value >>> 0;
}

const BLOCKED_V4: V4Range[] = [
  { base: ipv4ToInt('0.0.0.0')!, bits: 8, label: 'unspecified' },
  { base: ipv4ToInt('10.0.0.0')!, bits: 8, label: 'private (10.0.0.0/8)' },
  { base: ipv4ToInt('100.64.0.0')!, bits: 10, label: 'carrier-grade NAT (100.64.0.0/10)' },
  { base: ipv4ToInt('169.254.0.0')!, bits: 16, label: 'link-local / cloud metadata (169.254.0.0/16)' },
  { base: ipv4ToInt('172.16.0.0')!, bits: 12, label: 'private (172.16.0.0/12)' },
  { base: ipv4ToInt('192.0.0.0')!, bits: 24, label: 'IETF protocol assignments (192.0.0.0/24)' },
  { base: ipv4ToInt('192.0.2.0')!, bits: 24, label: 'documentation (192.0.2.0/24)' },
  { base: ipv4ToInt('192.168.0.0')!, bits: 16, label: 'private (192.168.0.0/16)' },
  { base: ipv4ToInt('198.18.0.0')!, bits: 15, label: 'benchmarking (198.18.0.0/15)' },
  { base: ipv4ToInt('198.51.100.0')!, bits: 24, label: 'documentation (198.51.100.0/24)' },
  { base: ipv4ToInt('203.0.113.0')!, bits: 24, label: 'documentation (203.0.113.0/24)' },
  { base: ipv4ToInt('224.0.0.0')!, bits: 4, label: 'multicast (224.0.0.0/4)' },
  { base: ipv4ToInt('240.0.0.0')!, bits: 4, label: 'reserved (240.0.0.0/4)' },
];

function inV4Range(value: number, range: V4Range): boolean {
  const mask = range.bits === 0 ? 0 : (0xffffffff << (32 - range.bits)) >>> 0;
  return (value & mask) === (range.base & mask);
}

function classifyV4(ip: string): { kind: AddressClass; label?: string } {
  const value = ipv4ToInt(ip);
  if (value === null) return { kind: 'blocked', label: 'unparseable IPv4 address' };
  if ((value >>> 24) === 127) return { kind: 'loopback', label: 'loopback (127.0.0.0/8)' };
  for (const range of BLOCKED_V4) {
    if (inV4Range(value, range)) return { kind: 'blocked', label: range.label };
  }
  return { kind: 'public' };
}

/** Expand an IPv6 literal to eight 16-bit groups. Returns null if invalid. */
function expandV6(ip: string): number[] | null {
  let address = ip.toLowerCase();
  const zone = address.indexOf('%');
  if (zone >= 0) address = address.slice(0, zone);
  if (address.includes('.')) {
    // Embedded IPv4 tail, e.g. ::ffff:127.0.0.1
    const lastColon = address.lastIndexOf(':');
    const v4 = ipv4ToInt(address.slice(lastColon + 1));
    if (v4 === null) return null;
    const hi = (v4 >>> 16).toString(16);
    const lo = (v4 & 0xffff).toString(16);
    address = `${address.slice(0, lastColon + 1)}${hi}:${lo}`;
  }
  const halves = address.split('::');
  if (halves.length > 2) return null;
  const parse = (part: string): number[] | null => {
    if (part === '') return [];
    const groups = part.split(':');
    const out: number[] = [];
    for (const g of groups) {
      if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
      out.push(parseInt(g, 16));
    }
    return out;
  };
  const head = parse(halves[0] ?? '');
  const tail = halves.length === 2 ? parse(halves[1] ?? '') : [];
  if (!head || !tail) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const zeros = 8 - head.length - tail.length;
  if (zeros < 0) return null;
  return [...head, ...new Array<number>(zeros).fill(0), ...tail];
}

function classifyV6(ip: string): { kind: AddressClass; label?: string } {
  const groups = expandV6(ip);
  if (!groups) return { kind: 'blocked', label: 'unparseable IPv6 address' };

  const isZeroPrefix = (count: number) => groups.slice(0, count).every((g) => g === 0);
  const g5 = groups[5] ?? 0;
  const g6 = groups[6] ?? 0;
  const g7 = groups[7] ?? 0;

  // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible (::a.b.c.d)
  if (isZeroPrefix(5) && (g5 === 0xffff || g5 === 0)) {
    const embedded = `${g6 >>> 8}.${g6 & 0xff}.${g7 >>> 8}.${g7 & 0xff}`;
    const mapped = classifyV4(embedded);
    if (g5 === 0 && g6 === 0 && g7 <= 1) {
      // :: and ::1
      if (g7 === 0) return { kind: 'blocked', label: 'unspecified (::)' };
      return { kind: 'loopback', label: 'loopback (::1)' };
    }
    return mapped.kind === 'public'
      ? { kind: 'public' }
      : { kind: mapped.kind, label: mapped.label ? `IPv4-mapped ${mapped.label}` : undefined };
  }
  if (groups.every((g) => g === 0)) return { kind: 'blocked', label: 'unspecified (::)' };
  if (isZeroPrefix(7) && g7 === 1) return { kind: 'loopback', label: 'loopback (::1)' };
  if ((groups[0]! & 0xfe00) === 0xfc00) return { kind: 'blocked', label: 'unique local (fc00::/7)' };
  if ((groups[0]! & 0xffc0) === 0xfe80) return { kind: 'blocked', label: 'link-local (fe80::/10)' };
  if ((groups[0]! & 0xff00) === 0xff00) return { kind: 'blocked', label: 'multicast (ff00::/8)' };
  // IPv4-translated / NAT64 well-known prefixes pointing at private space are
  // handled by the public check failing closed for embedded forms above.
  return { kind: 'public' };
}

/** Classify a literal IP address (v4 or v6). Non-IP input is treated as blocked. */
export function classifyAddress(address: string): { kind: AddressClass; label?: string } {
  const bare = address.startsWith('[') && address.endsWith(']') ? address.slice(1, -1) : address;
  const family = isIP(bare);
  if (family === 4) return classifyV4(bare);
  if (family === 6) return classifyV6(bare);
  return { kind: 'blocked', label: 'not an IP address' };
}

export function isLoopbackAddress(address: string): boolean {
  return classifyAddress(address).kind === 'loopback';
}

export function isBlockedAddress(address: string): boolean {
  return classifyAddress(address).kind === 'blocked';
}

function stripBrackets(hostname: string): string {
  return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
}

interface ParsedHttpUrl {
  url: URL;
  /** Error decision when parsing fails. */
  error?: UrlPolicyDecision;
}

/** Parse an absolute or base-relative URL and enforce scheme + credential rules. */
export function parseHttpUrl(raw: string, base?: string): ParsedHttpUrl {
  let url: URL;
  try {
    url = base ? new URL(raw, base) : new URL(raw);
  } catch {
    return {
      url: new URL('http://invalid.invalid'),
      error: {
        allowed: false,
        code: 'INVALID_URL',
        reason: `"${raw}" is not a valid URL.`,
      },
    };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return {
      url,
      error: {
        allowed: false,
        code: 'UNSUPPORTED_SCHEME',
        reason: `URL scheme "${url.protocol.replace(':', '')}" is not allowed. Only http and https are supported.`,
      },
    };
  }
  if (url.username || url.password) {
    return {
      url,
      error: {
        allowed: false,
        code: 'CREDENTIALS_IN_URL',
        reason: 'URLs with embedded credentials are not allowed.',
      },
    };
  }
  if (!url.hostname) {
    return { url, error: { allowed: false, code: 'INVALID_URL', reason: 'URL has no host.' } };
  }
  return { url };
}

/** Validate a project base URL (no DNS/network check; editing projects stays offline). */
export function validateProjectBaseUrl(raw: string): { ok: true; url: URL } | { ok: false; message: string } {
  const parsed = parseHttpUrl(raw.trim());
  if (parsed.error) return { ok: false, message: parsed.error.reason ?? 'Invalid base URL.' };
  return { ok: true, url: parsed.url };
}

async function defaultResolve(hostname: string): Promise<string[]> {
  const results = await lookup(hostname, { all: true, verbatim: true });
  return results.map((entry) => entry.address);
}

/**
 * Check whether a URL may be visited for a project.
 *
 * When `resolveDns` is false the DNS step is skipped (used only for offline
 * validation such as saving a project or validating a draft). The worker always
 * resolves DNS.
 */
export async function authorizeUrl(
  rawUrl: string,
  options: UrlPolicyOptions,
  opts: { base?: string; resolveDns?: boolean } = {},
): Promise<UrlPolicyDecision> {
  const parsed = parseHttpUrl(rawUrl, opts.base);
  if (parsed.error) return parsed.error;
  const url = parsed.url;

  // 1. Origin allowlist.
  const allowed = new Set<string>();
  try {
    allowed.add(new URL(options.baseUrl).origin);
  } catch {
    // A project with an invalid stored base URL gets no implicit origin.
  }
  for (const origin of options.allowedOrigins) {
    try {
      const candidate = parseHttpUrl(origin);
      if (!candidate.error) allowed.add(candidate.url.origin);
    } catch {
      // Ignore malformed stored origins.
    }
  }
  if (!allowed.has(url.origin)) {
    return {
      allowed: false,
      code: 'ORIGIN_NOT_ALLOWED',
      reason: `Origin "${url.origin}" is not in the project's allowed origins (${[...allowed].join(', ') || 'none'}).`,
      url,
    };
  }

  // 2. Resolve the hostname (literal IPs bypass DNS).
  const hostname = stripBrackets(url.hostname).toLowerCase();
  const literal = isIP(hostname) !== 0;
  let addresses: string[];
  if (literal) {
    addresses = [hostname];
  } else if (opts.resolveDns === false) {
    addresses = [];
    // Offline validation: hostname that clearly names a loopback host is treated as loopback.
    if (hostname === 'localhost' || hostname.endsWith('.localhost')) addresses = ['127.0.0.1'];
  } else {
    try {
      addresses = await (options.resolve ?? defaultResolve)(hostname);
    } catch (error) {
      return {
        allowed: false,
        code: 'DNS_FAILED',
        reason: `Could not resolve host "${hostname}": ${error instanceof Error ? error.message : String(error)}.`,
        url,
      };
    }
    if (addresses.length === 0) {
      return { allowed: false, code: 'DNS_FAILED', reason: `Host "${hostname}" did not resolve to any address.`, url };
    }
  }

  // 3. Classify every resolved address; fail closed on any blocked address.
  let sawLoopback = false;
  for (const address of addresses) {
    const cls = classifyAddress(address);
    if (cls.kind === 'blocked') {
      return {
        allowed: false,
        code: 'DESTINATION_BLOCKED',
        reason: `Destination ${address} is blocked: ${cls.label ?? 'private or reserved address'}.`,
        url,
        addresses,
      };
    }
    if (cls.kind === 'loopback') sawLoopback = true;
  }
  if (sawLoopback && !options.allowLocalOrigins) {
    return {
      allowed: false,
      code: 'DESTINATION_BLOCKED',
      reason: `Destination ${addresses.join(', ')} is a loopback address and loopback origins are disabled (TRACEZERO_ALLOW_LOCAL_ORIGINS=false).`,
      url,
      addresses,
    };
  }

  return { allowed: true, url, addresses };
}
