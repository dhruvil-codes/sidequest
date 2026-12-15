import crypto from 'node:crypto';
import { assertSafeHttpsUrl } from '../security/urlValidator.js';

const STRIP_QUERY_PARAMS = new Set([
  'ref',
  'source',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'igsh',
  'si',
]);

export function canonicalizeUrl(rawUrl: string): string {
  const safe = assertSafeHttpsUrl(rawUrl);
  const parsed = new URL(safe);
  parsed.hostname = parsed.hostname.toLowerCase();
  if (parsed.port === '443') {
    parsed.port = '';
  }
  parsed.hash = '';

  const keptParams: Array<[string, string]> = [];
  for (const [k, v] of parsed.searchParams.entries()) {
    const lk = k.toLowerCase();
    if (lk.startsWith('utm_') || STRIP_QUERY_PARAMS.has(lk)) {
      continue;
    }
    keptParams.push([k, v]);
  }
  keptParams.sort(([a], [b]) => a.localeCompare(b));
  parsed.search = '';
  for (const [k, v] of keptParams) {
    parsed.searchParams.append(k, v);
  }

  if (parsed.pathname.length > 1) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '');
  }

  return parsed.toString();
}

export function extractNormalizedDomain(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return rawUrl.toLowerCase().replace(/^www\./, '');
  }
}

export function deduplicateCandidateUrls(
  candidateUrls: string[],
  existingCanonicalUrls: Set<string> = new Set()
): Array<{ url: string; canonicalUrl: string }> {
  const seen = new Set<string>(existingCanonicalUrls);
  const unique: Array<{ url: string; canonicalUrl: string }> = [];

  for (const raw of candidateUrls) {
    let canonicalUrl: string;
    try {
      canonicalUrl = canonicalizeUrl(raw);
    } catch {
      continue;
    }
    if (seen.has(canonicalUrl)) {
      continue;
    }
    seen.add(canonicalUrl);
    unique.push({ url: canonicalUrl, canonicalUrl });
  }

  return unique;
}

export function computeStreamId(uid: string, canonicalUrl: string): string {
  const urlHash = crypto.createHash('sha256').update(canonicalUrl, 'utf8').digest('hex').slice(0, 12);
  return `sq_${uid.slice(0, 12)}_${urlHash}`;
}
