import { assertSafeHttpsUrl } from '../security/urlValidator.js';

export interface DeadlineGateCandidate {
  officialUrl: string;
  title?: string;
  status?: string | null;
  deadlineIso?: string | null;
  isRolling?: boolean;
  rawText?: string;
}

export type DeadlineGateResult =
  | { passed: true; normalizedUrl: string; deadlineIso: string | null; isRolling: boolean }
  | { passed: false; reason: string };

const CLOSED_STATUSES = new Set([
  'closed',
  'ended',
  'expired',
  'winners_announced',
  'winners announced',
  'archived',
  'canceled',
  'cancelled',
  'past',
  'completed',
]);

const CLOSURE_PHRASES = [
  'applications closed',
  'applications are closed',
  'applications have closed',
  'submissions closed',
  'submissions are closed',
  'winners announced',
  'hackathon ended',
  'cohort closed',
  'registration closed',
  'no longer accepting applications',
  'deadline has passed',
];

function formatTodayUtc(nowUtc: Date): string {
  const y = nowUtc.getUTCFullYear();
  const m = String(nowUtc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(nowUtc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function evaluateDeadlineGate(
  candidate: DeadlineGateCandidate,
  nowUtc: Date = new Date()
): DeadlineGateResult {
  // 1. Official URL must pass SSRF-safe public HTTPS check
  let normalizedUrl: string;
  try {
    normalizedUrl = assertSafeHttpsUrl(candidate.officialUrl);
  } catch {
    return { passed: false, reason: 'unsafe_or_invalid_url' };
  }

  // 2. Explicit closed/ended/winners_announced status check
  const normalizedStatus = (candidate.status ?? '').trim().toLowerCase();
  if (normalizedStatus && CLOSED_STATUSES.has(normalizedStatus)) {
    return { passed: false, reason: `closed_status:${normalizedStatus}` };
  }

  // 3. Explicit closure markers in scraped text or title
  const haystack = `${candidate.title ?? ''}\n${candidate.rawText ?? ''}`.toLowerCase();
  for (const phrase of CLOSURE_PHRASES) {
    if (haystack.includes(phrase)) {
      return { passed: false, reason: `closure_phrase:${phrase}` };
    }
  }

  const deadlineRaw = candidate.deadlineIso?.trim() || null;
  const isRolling = Boolean(candidate.isRolling);

  // 4. Must have either a valid future deadlineIso OR isRolling === true
  if (!deadlineRaw && !isRolling) {
    return { passed: false, reason: 'missing_deadline_and_not_rolling' };
  }

  // 5. If deadlineIso is present, verify it is strictly >= todayUTC / nowUtc
  if (deadlineRaw) {
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(deadlineRaw);
    if (dateOnlyMatch) {
      const [, y, m, d] = dateOnlyMatch;
      const checkDate = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
      if (
        Number.isNaN(checkDate.getTime()) ||
        checkDate.getUTCFullYear() !== Number(y) ||
        checkDate.getUTCMonth() !== Number(m) - 1 ||
        checkDate.getUTCDate() !== Number(d)
      ) {
        return { passed: false, reason: 'invalid_deadline_date' };
      }

      const todayUtc = formatTodayUtc(nowUtc);
      if (deadlineRaw < todayUtc) {
        return { passed: false, reason: 'expired_deadline' };
      }
      return { passed: true, normalizedUrl, deadlineIso: deadlineRaw, isRolling };
    }

    const parsedMs = Date.parse(deadlineRaw);
    if (Number.isNaN(parsedMs)) {
      return { passed: false, reason: 'unparseable_deadline' };
    }
    if (parsedMs < nowUtc.getTime()) {
      return { passed: false, reason: 'expired_deadline' };
    }
    return {
      passed: true,
      normalizedUrl,
      deadlineIso: new Date(parsedMs).toISOString(),
      isRolling,
    };
  }

  return { passed: true, normalizedUrl, deadlineIso: null, isRolling: true };
}
