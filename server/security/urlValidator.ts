import dns from 'node:dns/promises';
import net from 'node:net';
import { normalizeProfileUrl } from '../../shared/types.js';

export class InvalidUrlError extends Error {
  public readonly statusCode = 400;
  public readonly code = 'INVALID_URL';

  constructor(message: string) {
    super(message);
    this.name = 'InvalidUrlError';
  }
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

const BLOCKED_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa',
  '.lan',
  '.intranet',
];

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const num = Number(part);
    if (num < 0 || num > 255) return null;
    value = ((value << 8) | num) >>> 0;
  }
  return value;
}

function isBlockedIpv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return true;
  const first = (n >>> 24) & 0xff;
  const second = (n >>> 16) & 0xff;

  // 0.0.0.0/8
  if (first === 0) return true;
  // 10.0.0.0/8
  if (first === 10) return true;
  // 100.64.0.0/10 (CGNAT)
  if (first === 100 && second >= 64 && second <= 127) return true;
  // 127.0.0.0/8 (loopback)
  if (first === 127) return true;
  // 169.254.0.0/16 (link-local & cloud metadata)
  if (first === 169 && second === 254) return true;
  // 172.16.0.0/12
  if (first === 172 && second >= 16 && second <= 31) return true;
  // 192.168.0.0/16
  if (first === 192 && second === 168) return true;
  // 192.0.0.0/24, 192.0.2.0/24, 198.18.0.0/15
  if (first === 192 && second === 0) return true;
  if (first === 198 && (second === 18 || second === 19)) return true;
  // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved/broadcast)
  if (first >= 224) return true;

  return false;
}

function parseIpv6Groups(rawIp: string): number[] | null {
  let ip = rawIp.toLowerCase();
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) ip = ip.slice(0, zoneIdx);

  // Convert trailing IPv4 portion (e.g. ::ffff:127.0.0.1) to two hex groups
  const lastColon = ip.lastIndexOf(':');
  if (lastColon !== -1 && ip.slice(lastColon + 1).includes('.')) {
    const v4Int = ipv4ToInt(ip.slice(lastColon + 1));
    if (v4Int === null) return null;
    const hi = ((v4Int >>> 16) & 0xffff).toString(16);
    const lo = (v4Int & 0xffff).toString(16);
    ip = `${ip.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = ip.split('::');
  if (halves.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(':');
    const out: number[] = [];
    for (const t of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(t)) return null;
      out.push(parseInt(t, 16));
    }
    return out;
  };

  const left = parseSide(halves[0]);
  if (!left) return null;

  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }

  const right = parseSide(halves[1]);
  if (!right) return null;

  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;

  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isBlockedIpv6(ip: string): boolean {
  const groups = parseIpv6Groups(ip);
  if (!groups) return true;

  const allZero = groups.every((g) => g === 0);
  // :: (unspecified)
  if (allZero) return true;

  // ::1 (loopback)
  if (groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1) return true;

  // fc00::/7 (unique local)
  if ((groups[0] & 0xfe00) === 0xfc00) return true;

  // fe80::/10 (link-local)
  if ((groups[0] & 0xffc0) === 0xfe80) return true;

  // ff00::/8 (multicast)
  if ((groups[0] & 0xff00) === 0xff00) return true;

  // ::ffff:0:0/96 (IPv4-mapped IPv6)
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff
  ) {
    const v4 = `${(groups[6] >>> 8) & 0xff}.${groups[6] & 0xff}.${(groups[7] >>> 8) & 0xff}.${groups[7] & 0xff}`;
    return isBlockedIpv4(v4);
  }

  // 2002::/16 (6to4 embedding IPv4)
  if (groups[0] === 0x2002) {
    const v4 = `${(groups[1] >>> 8) & 0xff}.${groups[1] & 0xff}.${(groups[2] >>> 8) & 0xff}.${groups[2] & 0xff}`;
    return isBlockedIpv4(v4);
  }

  return false;
}

export function isBlockedIpAddress(ip: string): boolean {
  const cleaned = ip.replace(/^\[|\]$/g, '');
  const version = net.isIP(cleaned);
  if (version === 4) return isBlockedIpv4(cleaned);
  if (version === 6) return isBlockedIpv6(cleaned);
  return true;
}

function looksLikeNonStandardIp(hostname: string): boolean {
  // Pure decimal integer (e.g. 2130706433) or hex (0x7f000001)
  if (/^\d+$/.test(hostname) || /^0x[0-9a-f]+$/i.test(hostname)) return true;
  // Dotted numeric with octal or hex components (e.g. 0177.0.0.1)
  const parts = hostname.split('.');
  if (parts.length >= 2 && parts.length <= 4 && parts.every((p) => /^(0x[0-9a-f]+|\d+)$/i.test(p))) {
    return true;
  }
  return false;
}

/**
 * Validates that a URL is a safe public HTTPS URL (no private/loopback/link-local IPs,
 * no embedded credentials, no localhost/internal domains, no http:// or dangerous schemes).
 */
export function assertSafeHttpsUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new InvalidUrlError('Please enter a valid public https:// URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new InvalidUrlError('Invalid URL format. Please provide a public https:// URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new InvalidUrlError('Only secure https:// URLs are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new InvalidUrlError('URLs with embedded credentials are not allowed.');
  }

  const rawHost = parsed.hostname.toLowerCase();
  const hostNoBrackets = rawHost.replace(/^\[|\]$/g, '');
  const hostname = hostNoBrackets.replace(/\.+$/, '');

  if (!hostname) {
    throw new InvalidUrlError('URL must include a valid public hostname.');
  }

  if (BLOCKED_HOSTNAMES.has(hostname) || BLOCKED_SUFFIXES.some((s) => hostname.endsWith(s))) {
    throw new InvalidUrlError('Private, local, or internal hostnames are not allowed.');
  }

  const ipVersion = net.isIP(hostname);
  if (ipVersion === 4 || ipVersion === 6) {
    if (isBlockedIpAddress(hostname)) {
      throw new InvalidUrlError('Private, loopback, or metadata IP addresses are not allowed.');
    }
    // Disallow raw IPv4/IPv6 URLs in general unless public — wait: public IP check passed,
    // still check raw hostname cleanly.
    return parsed.toString();
  }

  if (looksLikeNonStandardIp(hostname)) {
    throw new InvalidUrlError('Numeric or obfuscated IP hostnames are not allowed.');
  }

  // Must be a multi-label domain name with valid characters
  if (!hostname.includes('.')) {
    throw new InvalidUrlError('URL must use a public domain name.');
  }

  if (!/^[a-z0-9.-]+$/.test(hostname)) {
    throw new InvalidUrlError('Hostname contains invalid characters.');
  }

  const labels = hostname.split('.');
  if (labels.some((l) => !l || l.startsWith('-') || l.endsWith('-'))) {
    throw new InvalidUrlError('Hostname format is invalid.');
  }

  const tld = labels[labels.length - 1];
  if (tld.length < 2 || /^\d+$/.test(tld)) {
    throw new InvalidUrlError('URL must use a valid public top-level domain.');
  }

  return parsed.toString();
}

export async function assertSafeHttpsUrlWithDns(
  rawUrl: string,
  options: { checkDns: boolean }
): Promise<string> {
  const safeUrl = assertSafeHttpsUrl(rawUrl);
  if (!options.checkDns) {
    return safeUrl;
  }
  const hostname = new URL(safeUrl).hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(hostname) !== 0) {
    return safeUrl;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    throw new InvalidUrlError(`Could not resolve domain "${hostname}". Please check the URL.`);
  }

  if (records.length === 0) {
    throw new InvalidUrlError(`Domain "${hostname}" did not resolve to any public address.`);
  }

  for (const record of records) {
    if (isBlockedIpAddress(record.address)) {
      throw new InvalidUrlError('Target domain resolves to a private or blocked IP address.');
    }
  }

  return safeUrl;
}

export function normalizeAndValidateProfileUrl(rawInput: string): string {
  const normalized = normalizeProfileUrl(rawInput);
  return assertSafeHttpsUrl(normalized);
}
