import crypto from 'node:crypto';
import {
  classifySourceKind,
  computeDaysLeft,
  MAX_MONITORS,
  MAX_PENDING_URLS,
  OPPORTUNITY_CATEGORIES,
  SCAN_STEP_LABELS,
  type ApplicationStatus,
  type BuilderProfileDTO,
  type BuilderStage,
  type EligibilityCheckDTO,
  type ExtractedStartupDTO,
  type FeedRefreshResponseDTO,
  type OpportunityCardDTO,
  type OpportunityCategory,
  type OpportunityDetailDTO,
  type PreferencesDTO,
  type ProfileSourceDTO,
  type ResumeAuditDTO,
  type ScanStatusDTO,
  type SetupScanRequest,
  type UsageDTO,
  type WorkspaceScanEventDTO,
  type WorkspaceScanMode,
} from '../../shared/types.js';
import type { AppConfig } from '../config.js';
import type {
  ContextDevClient,
  ScrapeMetadata,
  ScrapeResult,
  SearchResultItem,
} from '../context/client.js';
import type { OpportunityRow, SidequestDatabase } from '../db/database.js';
import { AppError, ScanInProgressError } from '../security/middleware.js';
import {
  buildFundingTimeline,
  buildSuggestedPrompts,
  buildWorkspaceGraph,
} from '../services/workspaceGraph.js';
import {
  assertSafeHttpsUrlWithDns,
  normalizeAndValidateProfileUrl,
} from '../security/urlValidator.js';
import type { BrandService } from './brandService.js';
import { evaluateDeadlineGate } from './deadlineGate.js';
import {
  canonicalizeUrl,
  computeStreamId,
  deduplicateCandidateUrls,
  extractNormalizedDomain,
} from './urlDedup.js';

export const MAX_PROFILE_SCRAPES = 4;
export const MAX_STAGE2_DEEP_SCRAPES = 6;
/** Alias kept for backwards compatibility; capped at 6 in v2A 2-stage discovery. */
export const MAX_INITIAL_SCRAPES = MAX_STAGE2_DEEP_SCRAPES;
export const MAX_INITIAL_PERSISTED = 10;
export const MAX_REFRESH_UNSEEN_SCRAPES = 5;
export const MAX_REFRESH_CHANGE_CHECKS = 2;
export const MAX_DEFAULT_MONITORS = 2;

const PROFILE_SCRAPE_COST = 1;
const SEARCH_QUERY_COST = 1;
const DEEP_SCRAPE_COST = 5;
const CHANGE_CHECK_COST = 1;

export const OPPORTUNITY_EXTRACTION_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    organization: { type: 'string' },
    category: {
      type: 'string',
      enum: [...OPPORTUNITY_CATEGORIES],
    },
    valueDisplay: { type: 'string' },
    valueUsd: { type: 'number' },
    deadlineIso: { type: ['string', 'null'] },
    isRolling: { type: 'boolean' },
    status: { type: 'string' },
    summaryBullets: { type: 'array', items: { type: 'string' } },
    eligibilityPills: { type: 'array', items: { type: 'string' } },
    locationRequirement: { type: 'string' },
    stageRequirement: { type: 'string' },
    equityTerms: { type: 'string' },
    domains: { type: 'array', items: { type: 'string' } },
    skills: { type: 'array', items: { type: 'string' } },
  },
};

const KNOWN_STACK_TERMS = [
  'TypeScript',
  'JavaScript',
  'Python',
  'Rust',
  'Go',
  'C++',
  'Java',
  'Swift',
  'Kotlin',
  'React',
  'Next.js',
  'Node.js',
  'Express',
  'FastAPI',
  'PyTorch',
  'TensorFlow',
  'SQLite',
  'PostgreSQL',
  'Redis',
  'Docker',
  'Kubernetes',
  'WebAssembly',
  'GraphQL',
  'AWS',
  'Cloudflare',
  'AI Agents',
  'LLMs',
  'Distributed Systems',
  'Machine Learning',
  'Open Source',
];

const KNOWN_DOMAIN_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'Developer Tools', pattern: /\b(dev\s*tools?|developer\s+tools?|cli|sdk|ide|compiler|debugger)\b/i },
  { label: 'Applied AI', pattern: /\b(ai\s+agents?|llm|applied\s+ai|machine\s+learning|evals?|inference|foundation\s+models?)\b/i },
  { label: 'Open Source', pattern: /\b(open[-\s]?source|oss|maintainer|mit\s+license|apache\s+2)\b/i },
  { label: 'Web Infrastructure', pattern: /\b(web\s+infra|local[-\s]?first|replication|edge\s+compute|databases?|sqlite|postgres)\b/i },
  { label: 'Distributed Systems', pattern: /\b(distributed\s+systems?|consensus|raft|crdt|systems?\s+engineering)\b/i },
  { label: 'Security', pattern: /\b(security|cryptography|zero[-\s]?knowledge|zk|privacy)\b/i },
  { label: 'Robotics & Hardware', pattern: /\b(robotics|embedded|firmware|hardware|fpga)\b/i },
  { label: 'Climate & Bio', pattern: /\b(climate|energy|biotech|computational\s+biology)\b/i },
];

const EARLY_CAREER_OR_RESEARCH_RE =
  /\b(student|undergraduate|grad(?:uate)?|ph\.?d|m\.?s\.?|b\.?s\.?|university|college|coursework|research(?:er)?|lab|acm|ieee|nsf|symposium|thesis|open[-\s]?source)\b/i;

export function createIdleScanStatus(): ScanStatusDTO {
  return {
    status: 'idle',
    step: 0,
    steps: ([1, 2, 3, 4] as const).map((step) => ({
      step,
      label: SCAN_STEP_LABELS[step],
      state: 'pending',
    })),
    resultCount: 0,
    filteredExpiredCount: 0,
    errorMessage: null,
  };
}

function buildScanStatus(
  status: ScanStatusDTO['status'],
  activeStep: 0 | 1 | 2 | 3 | 4,
  resultCount = 0,
  filteredExpiredCount = 0,
  errorMessage: string | null = null
): ScanStatusDTO {
  return {
    status,
    step: activeStep,
    steps: ([1, 2, 3, 4] as const).map((s) => {
      let state: 'pending' | 'active' | 'done' | 'error' = 'pending';
      if (status === 'completed') {
        state = 'done';
      } else if (status === 'failed') {
        if (s < activeStep) state = 'done';
        else if (s === activeStep) state = 'error';
      } else if (status === 'running') {
        if (s < activeStep) state = 'done';
        else if (s === activeStep) state = 'active';
      }
      return {
        step: s,
        label: SCAN_STEP_LABELS[s],
        state,
      };
    }),
    resultCount,
    filteredExpiredCount,
    errorMessage,
  };
}

function inferCategory(raw: string | undefined, text: string): OpportunityCategory {
  if (raw && (OPPORTUNITY_CATEGORIES as readonly string[]).includes(raw)) {
    return raw as OpportunityCategory;
  }
  const lower = text.toLowerCase();
  if (
    lower.includes('travel grant') ||
    lower.includes('travel stipend') ||
    lower.includes('conference travel') ||
    lower.includes('conference stipend')
  ) {
    return 'travel_grant';
  }
  if (
    lower.includes('dev perk') ||
    lower.includes('developer pack') ||
    lower.includes('student pack') ||
    lower.includes('compute perk') ||
    lower.includes('free tier') ||
    lower.includes('gpu hours')
  ) {
    return 'dev_perks';
  }
  if (lower.includes('hackathon') || lower.includes('sprint')) return 'hackathon';
  if (lower.includes('fellowship') || lower.includes('fellow')) return 'fellowship';
  if (
    lower.includes('credit') ||
    lower.includes('launchpad') ||
    lower.includes('startup program')
  ) {
    return 'startup_credits';
  }
  if (lower.includes('bounty') || lower.includes('bounties')) return 'bounty';
  return 'grant';
}

function formatStageLabel(stage: BuilderStage): string {
  switch (stage) {
    case 'solo_indie':
      return 'Solo / Indie';
    case 'early_team':
      return 'Early Team';
    case 'student_researcher':
      return 'Student / Researcher';
  }
}

function extractSignalsFromMarkdown(
  markdown: string,
  metadata: ScrapeMetadata | undefined,
  fallbackHandle: string
): {
  title: string;
  bio: string;
  skills: string[];
  domains: string[];
  projects: string[];
  stage?: BuilderStage;
} {
  const combined = `${metadata?.title ?? ''}\n${metadata?.description ?? ''}\n${markdown}`;
  const lower = combined.toLowerCase();

  const skills: string[] = [];
  for (const term of KNOWN_STACK_TERMS) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re =
      term === 'C++' || term === 'Go'
        ? new RegExp(`(?:^|[^a-zA-Z0-9])${escaped}(?:$|[^a-zA-Z0-9])`, term === 'Go' ? '' : 'i')
        : new RegExp(`\\b${escaped}\\b`, 'i');
    if (re.test(combined)) {
      skills.push(term);
    }
  }

  const domains: string[] = [];
  for (const { label, pattern } of KNOWN_DOMAIN_PATTERNS) {
    if (pattern.test(combined)) {
      domains.push(label);
    }
  }

  // Extract github owner/repo references as shipped projects
  const projectSet = new Set<string>();
  const repoRe = /github\.com\/([a-z0-9_.-]+\/[a-z0-9_.-]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = repoRe.exec(combined)) !== null) {
    const slug = match[1].replace(/[.,;)]+$/, '');
    if (slug && !slug.includes('/issues') && !slug.includes('/pull')) {
      projectSet.add(slug);
    }
    if (projectSet.size >= 6) break;
  }

  let stage: BuilderStage | undefined;
  if (/\b(student|undergraduate|ph\.?d|m\.?s\.?|b\.?s\.?|researcher|university|coursework)\b/i.test(lower)) {
    stage = 'student_researcher';
  } else if (/\b(co-?founder|early\s+team|seed\s+stage|series\s+a|yc\s+[ws]\d{2})\b/i.test(lower)) {
    stage = 'early_team';
  }

  const headingMatch = /^#\s+(.+)$/m.exec(markdown);
  const title = (metadata?.title || headingMatch?.[1] || fallbackHandle).trim().slice(0, 120);

  const paragraphs = markdown
    .split(/\r?\n\r?\n/)
    .map((p) => p.replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim())
    .filter((p) => p.length >= 24 && !p.toLowerCase().startsWith('skills:'));
  const bio = (metadata?.description || paragraphs[0] || '').trim().slice(0, 280);

  return {
    title,
    bio,
    skills: skills.slice(0, 12),
    domains: domains.slice(0, 6),
    projects: Array.from(projectSet),
    ...(stage ? { stage } : {}),
  };
}

interface RankedSearchCandidate {
  url: string;
  canonicalUrl: string;
  title: string;
  snippet: string;
  stage1Score: number;
}

/**
 * Deterministic Stage 1 candidate ranker (0 credits).
 * Ranks deduplicated search results by relevance to builder skills/domains,
 * freshness/open signals, and category breadth so Stage 2 only deep-scrapes the Top 6.
 */
export function rankStage1Candidates(
  items: SearchResultItem[],
  profile: BuilderProfileDTO | null,
  resumeAudit: ResumeAuditDTO | null,
  existingCanonicalSet?: Set<string>,
  limit: number = MAX_STAGE2_DEEP_SCRAPES
): RankedSearchCandidate[] {
  const deduped = deduplicateCandidateUrls(
    items.map((i) => i.url),
    existingCanonicalSet
  );

  const metaByCanonical = new Map<string, { title: string; snippet: string }>();
  for (const item of items) {
    try {
      const canon = canonicalizeUrl(item.url);
      const prev = metaByCanonical.get(canon);
      const title = item.title || '';
      const snippet = item.snippet || '';
      if (!prev || (snippet.length > prev.snippet.length && title.length >= prev.title.length)) {
        metaByCanonical.set(canon, { title, snippet });
      }
    } catch {
      // Ignore malformed candidate URL
    }
  }

  const skillTerms = [
    ...(profile?.skills ?? []),
    ...(resumeAudit?.extractedSkills ?? []),
  ]
    .map((s) => s.toLowerCase())
    .filter((s) => s.length >= 2);
  const domainTerms = (profile?.domains ?? [])
    .map((d) => d.toLowerCase())
    .filter((d) => d.length >= 3);
  const currentYear = String(new Date().getUTCFullYear());
  const prevYear = String(new Date().getUTCFullYear() - 1);

  const scored: RankedSearchCandidate[] = deduped.map((d) => {
    const meta = metaByCanonical.get(d.canonicalUrl) ?? { title: '', snippet: '' };
    const hay = `${meta.title} ${meta.snippet} ${d.url}`.toLowerCase();
    let score = 10;

    // Positive relevance signals
    for (const sk of skillTerms) {
      if (hay.includes(sk)) score += 3;
    }
    for (const dom of domainTerms) {
      if (hay.includes(dom)) score += 2;
    }
    if (hay.includes(currentYear) || hay.includes('rolling') || hay.includes('apply') || hay.includes('open')) {
      score += 4;
    }
    if (
      /\b(grant|credit|hackathon|fellowship|bounty|perk|travel\s+grant|stipend|compute)\b/.test(hay)
    ) {
      score += 3;
    }

    // Demote clearly closed / past-year listings before spending 5 cr on deep scrape
    if (/\b(expired|winners\s+announced|closed|submissions\s+closed|undated|ambiguous)\b/.test(hay)) {
      score -= 15;
    }
    if (hay.includes(prevYear) && !hay.includes(currentYear)) {
      score -= 8;
    }

    return {
      url: d.url,
      canonicalUrl: d.canonicalUrl,
      title: meta.title,
      snippet: meta.snippet,
      stage1Score: score,
    };
  });

  scored.sort((a, b) => b.stage1Score - a.stage1Score);

  // Pick Top N with light category diversity so one category doesn't crowd out perks/grants/hackathons
  const selected: RankedSearchCandidate[] = [];
  const categoryCounts = new Map<OpportunityCategory, number>();
  const deferred: RankedSearchCandidate[] = [];

  for (const cand of scored) {
    if (selected.length >= limit) break;
    const cat = inferCategory(undefined, `${cand.title} ${cand.snippet} ${cand.url}`);
    const count = categoryCounts.get(cat) ?? 0;
    if (count < 2) {
      selected.push(cand);
      categoryCounts.set(cat, count + 1);
    } else {
      deferred.push(cand);
    }
  }

  for (const cand of deferred) {
    if (selected.length >= limit) break;
    selected.push(cand);
  }

  return selected;
}

interface ScoredCandidate {
  canonicalUrl: string;
  officialUrl: string;
  domain: string;
  title: string;
  organization: string;
  category: OpportunityCategory;
  valueDisplay: string;
  valueUsd: number;
  deadlineIso: string | null;
  isRolling: boolean;
  matchScore: number;
  whyItFits: string;
  summaryBullets: string[];
  eligibilityPills: string[];
  eligibilityChecks: EligibilityCheckDTO[];
  streamId: string;
}

export class DiscoveryService {
  private readonly activeScans = new Set<string>();
  private readonly scanStatuses = new Map<string, ScanStatusDTO>();
  private readonly eventListeners = new Map<string, Set<(event: WorkspaceScanEventDTO) => void>>();
  private readonly lastScanEvents = new Map<string, WorkspaceScanEventDTO[]>();

  constructor(
    private readonly config: AppConfig,
    private readonly database: SidequestDatabase,
    private readonly contextClient: ContextDevClient,
    private readonly brandService: BrandService
  ) {}

  getScanStatus(uid: string): ScanStatusDTO {
    return this.scanStatuses.get(uid) ?? createIdleScanStatus();
  }

  isScanRunning(uid: string): boolean {
    return this.activeScans.has(uid);
  }

  clearUserState(uid: string): void {
    this.activeScans.delete(uid);
    this.scanStatuses.delete(uid);
    this.eventListeners.delete(uid);
    this.lastScanEvents.delete(uid);
  }

  subscribeScanEvents(
    uid: string,
    listener: (event: WorkspaceScanEventDTO) => void,
    options: { replay?: boolean } = {}
  ): () => void {
    if (options.replay !== false) {
      const buffered = this.lastScanEvents.get(uid);
      if (buffered && buffered.length > 0) {
        for (const ev of buffered) {
          try {
            listener(ev);
          } catch {
            // Ignore disconnected subscriber errors
          }
        }
      }
    }

    let set = this.eventListeners.get(uid);
    if (!set) {
      set = new Set();
      this.eventListeners.set(uid, set);
    }
    set.add(listener);

    return () => {
      const listeners = this.eventListeners.get(uid);
      if (!listeners) return;
      listeners.delete(listener);
      if (listeners.size === 0) {
        this.eventListeners.delete(uid);
      }
    };
  }

  getLastScanEvents(uid: string): WorkspaceScanEventDTO[] {
    return [...(this.lastScanEvents.get(uid) ?? [])];
  }

  private emitScanEvent(uid: string, event: WorkspaceScanEventDTO): void {
    let buffer = this.lastScanEvents.get(uid);
    if (!buffer) {
      buffer = [];
      this.lastScanEvents.set(uid, buffer);
    }
    buffer.push(event);
    if (buffer.length > 64) {
      buffer.shift();
    }

    const listeners = this.eventListeners.get(uid);
    if (!listeners) return;
    for (const listener of listeners) {
      try {
        listener(event);
      } catch {
        // Isolate listener failures
      }
    }
  }

  getActiveOpportunityCards(uid: string): OpportunityCardDTO[] {
    const rows = this.database.db
      .prepare('SELECT * FROM opportunities WHERE uid = ? AND hidden = 0')
      .all(uid) as unknown as OpportunityRow[];

    const briefRows = this.database.db
      .prepare('SELECT opportunity_id FROM prep_briefs WHERE uid = ?')
      .all(uid) as unknown as Array<{ opportunity_id: string }>;
    const briefSet = new Set(briefRows.map((b) => b.opportunity_id));

    rows.sort((a, b) => {
      if (b.match_score !== a.match_score) return b.match_score - a.match_score;
      if (a.is_rolling !== b.is_rolling) return a.is_rolling - b.is_rolling;
      if (!a.deadline_iso && !b.deadline_iso) return 0;
      if (!a.deadline_iso) return 1;
      if (!b.deadline_iso) return -1;
      return a.deadline_iso.localeCompare(b.deadline_iso);
    });

    return rows.map((row) => this.rowToCardDTO(row, briefSet.has(row.id)));
  }

  async validateAndDedupProfileUrls(rawUrls: string[]): Promise<string[]> {
    const validated: string[] = [];
    const seen = new Set<string>();
    for (const raw of rawUrls.slice(0, MAX_PENDING_URLS)) {
      const normalized = normalizeAndValidateProfileUrl(raw);
      const safeUrl = await assertSafeHttpsUrlWithDns(normalized, {
        checkDns: !this.config.demoMode,
      });
      const canonical = canonicalizeUrl(safeUrl);
      if (!seen.has(canonical)) {
        seen.add(canonical);
        validated.push(safeUrl);
      }
    }
    return validated;
  }

  /**
   * Starts a conversational workspace multi-source scan with structured SSE events.
   * Consumes `accounts.pending_scan_urls_json` automatically when `urls` is omitted.
   */
  async startWorkspaceScan(
    uid: string,
    input: { urls?: string[]; mode?: WorkspaceScanMode; wait?: boolean }
  ): Promise<{ scan: ScanStatusDTO; promise: Promise<ScanStatusDTO>; scanId: string }> {
    const mode: WorkspaceScanMode = input.mode ?? 'initial';
    const account = this.database.getAccount(uid);
    const existingProfile = this.parseProfile(
      account?.profile_json ?? null,
      account?.profile_url ?? null
    );

    let candidateUrls: string[];
    if (input.urls && input.urls.length > 0) {
      candidateUrls = await this.validateAndDedupProfileUrls(input.urls);
    } else {
      const pending = this.database.getAccountPendingScanUrls(uid);
      if (pending.length > 0) {
        candidateUrls = await this.validateAndDedupProfileUrls(pending);
      } else if (existingProfile?.sources && existingProfile.sources.length > 0) {
        candidateUrls = existingProfile.sources
          .filter((s) => s.kind !== 'resume')
          .map((s) => s.url)
          .slice(0, MAX_PROFILE_SCRAPES);
      } else if (existingProfile?.profileUrl && !existingProfile.profileUrl.startsWith('resume://')) {
        candidateUrls = [existingProfile.profileUrl];
      } else {
        throw new AppError(
          400,
          'MISSING_URLS',
          'Paste at least one GitHub, X, LinkedIn, or portfolio URL to start scanning.'
        );
      }
    }

    if (candidateUrls.length === 0) {
      throw new AppError(
        400,
        'MISSING_URLS',
        'Paste at least one GitHub, X, LinkedIn, or portfolio URL to start scanning.'
      );
    }

    if (this.activeScans.has(uid)) {
      throw new ScanInProgressError();
    }

    // Consume pending URLs atomically now that the scan lock is acquired
    this.database.setAccountPendingScanUrls(uid, null);

    this.activeScans.add(uid);
    const scanId = `scan_${crypto.randomBytes(6).toString('hex')}`;
    const initial = buildScanStatus('running', 1);
    this.scanStatuses.set(uid, initial);
    this.lastScanEvents.set(uid, []);

    const promise = this.executeWorkspaceScan(uid, {
      scanId,
      urls: candidateUrls,
      mode,
      existingProfile,
      wait: Boolean(input.wait),
    }).finally(() => {
      this.activeScans.delete(uid);
    });

    if (input.wait) {
      const finalStatus = await promise;
      return { scan: finalStatus, promise, scanId };
    }

    promise.catch(() => undefined);
    return { scan: initial, promise, scanId };
  }

  private async executeWorkspaceScan(
    uid: string,
    params: {
      scanId: string;
      urls: string[];
      mode: WorkspaceScanMode;
      existingProfile: BuilderProfileDTO | null;
      wait: boolean;
    }
  ): Promise<ScanStatusDTO> {
    let currentStep: 1 | 2 | 3 | 4 = 1;
    const ts = () => new Date().toISOString();

    try {
      const resumeAudit = this.database.getResumeAudit(uid);

      this.emitScanEvent(uid, {
        type: 'scan_started',
        scanId: params.scanId,
        mode: params.mode,
        urls: params.urls,
        timestamp: ts(),
      });

      // Step 1: Multi-source profile extraction (1 cr markdown per URL, max 4 URLs)
      this.scanStatuses.set(uid, buildScanStatus('running', 1));
      const urlsToScrape = params.urls.slice(0, MAX_PROFILE_SCRAPES);
      this.emitScanEvent(uid, {
        type: 'step_update',
        step: 1,
        label: SCAN_STEP_LABELS[1],
        state: 'active',
        traceLine: `Reading ${urlsToScrape.length} public source${urlsToScrape.length === 1 ? '' : 's'} via Context.dev...`,
        timestamp: ts(),
      });

      const baseProfile = params.mode === 'add_sources' ? params.existingProfile : null;
      const profile = await this.scrapeSourcesAndMerge(
        uid,
        urlsToScrape,
        baseProfile,
        resumeAudit,
        (traceLine) => {
          this.emitScanEvent(uid, {
            type: 'step_update',
            step: 1,
            label: SCAN_STEP_LABELS[1],
            state: 'active',
            traceLine,
            timestamp: ts(),
          });
        }
      );

      const account = this.database.getAccount(uid);
      const existingPrefs = this.parsePreferences(account?.preferences_json ?? null);
      const preferences: PreferencesDTO = {
        opportunityTypes:
          existingPrefs.opportunityTypes.length > 0
            ? existingPrefs.opportunityTypes
            : [...OPPORTUNITY_CATEGORIES],
        builderStage: profile.stage ?? existingPrefs.builderStage,
        region: existingPrefs.region || 'Global / Remote',
      };
      this.saveProfileAndPreferences(uid, profile, preferences);

      this.emitScanEvent(uid, {
        type: 'profile_ready',
        profile,
        timestamp: ts(),
      });
      this.emitScanEvent(uid, {
        type: 'step_update',
        step: 1,
        label: SCAN_STEP_LABELS[1],
        state: 'done',
        detail: `${profile.startups.length} ventures, ${profile.projects.length} projects, ${profile.skills.length} skills extracted`,
        timestamp: ts(),
      });

      // Step 2: Signal-Adaptive Stage 1 Web Search (4 queries x 1 cr = 4 cr)
      currentStep = 2;
      this.scanStatuses.set(uid, buildScanStatus('running', 2));
      this.emitScanEvent(uid, {
        type: 'step_update',
        step: 2,
        label: SCAN_STEP_LABELS[2],
        state: 'active',
        traceLine:
          'Searching live grants, cloud credits, dev perks, hackathons, fellowships, and travel grants...',
        timestamp: ts(),
      });

      const existingRows = this.database.db
        .prepare('SELECT canonical_url FROM opportunities WHERE uid = ?')
        .all(uid) as Array<{ canonical_url: string }>;
      const existingCanonicalSet = new Set(existingRows.map((r) => r.canonical_url));

      const isIncremental = params.mode === 'add_sources' && existingCanonicalSet.size > 0;
      const queries = isIncremental
        ? [
            this.config.demoMode
              ? `incremental: ${profile.startups.map((s) => s.name).join(' ')} ${profile.skills.slice(0, 3).join(' ')}`
              : `open grants startup credits hackathons ${new Date().getUTCFullYear()} ${profile.startups.map((s) => s.name).slice(0, 2).join(' ')} ${profile.skills.slice(0, 3).join(' ')}`,
          ]
        : this.buildDiscoveryQueries(profile, preferences, resumeAudit, false);

      const rawSearchItems: SearchResultItem[] = [];
      for (const query of queries) {
        const items = await this.contextClient.search(uid, {
          query,
          numResults: isIncremental ? 8 : 10,
          highlights: false,
        });
        rawSearchItems.push(...items);
      }

      const scrapeCap = isIncremental ? MAX_REFRESH_UNSEEN_SCRAPES : MAX_STAGE2_DEEP_SCRAPES;
      const rankedCandidates = rankStage1Candidates(
        rawSearchItems,
        profile,
        resumeAudit,
        isIncremental ? existingCanonicalSet : undefined,
        scrapeCap
      );

      this.emitScanEvent(uid, {
        type: 'step_update',
        step: 2,
        label: SCAN_STEP_LABELS[2],
        state: 'done',
        detail: `${rankedCandidates.length} top-ranked candidate calls selected for deep verification`,
        timestamp: ts(),
      });

      // Step 3: Stage 2 Deep Opportunity Scrape (Top 6 x 5 cr = 30 cr) + Deadline Gate + Logo Link (0 cr)
      currentStep = 3;
      this.scanStatuses.set(uid, buildScanStatus('running', 3));
      this.emitScanEvent(uid, {
        type: 'step_update',
        step: 3,
        label: SCAN_STEP_LABELS[3],
        state: 'active',
        traceLine: `Verifying ${rankedCandidates.length} official pages through the strict Deadline Gate...`,
        timestamp: ts(),
      });

      const { verified, filteredExpiredCount } = await this.scrapeAndVerifyCandidates(
        uid,
        rankedCandidates,
        profile,
        preferences,
        resumeAudit
      );

      verified.sort((a, b) => b.matchScore - a.matchScore);
      const toPersist = isIncremental ? verified : verified.slice(0, MAX_INITIAL_PERSISTED);
      const now = Date.now();
      this.upsertOpportunities(uid, toPersist, now);

      const activeCards = this.getActiveOpportunityCards(uid);
      const graph = buildWorkspaceGraph(profile, activeCards);
      const timeline = buildFundingTimeline(activeCards);

      this.emitScanEvent(uid, {
        type: 'opportunities_ready',
        opportunities: activeCards,
        filteredExpiredCount,
        totalMatchedValueUsd: graph.totalMatchedValueUsd,
        timestamp: ts(),
      });
      this.emitScanEvent(uid, {
        type: 'graph_ready',
        graph,
        timeline,
        timestamp: ts(),
      });
      this.emitScanEvent(uid, {
        type: 'step_update',
        step: 3,
        label: SCAN_STEP_LABELS[3],
        state: 'done',
        detail: `${activeCards.length} verified open calls (${filteredExpiredCount} expired/closed dropped)`,
        timestamp: ts(),
      });

      // Step 4: Activate smart every-3-days monitors + record zero-PII telemetry
      currentStep = 4;
      this.scanStatuses.set(
        uid,
        buildScanStatus('running', 4, activeCards.length, filteredExpiredCount)
      );
      this.emitScanEvent(uid, {
        type: 'step_update',
        step: 4,
        label: SCAN_STEP_LABELS[4],
        state: 'active',
        traceLine: 'Setting up Context.dev deadline monitors and computing match graph...',
        timestamp: ts(),
      });

      await this.ensureDefaultMonitors(uid, profile, preferences);

      this.database.db
        .prepare(
          `UPDATE accounts
           SET onboarded_at = COALESCE(onboarded_at, ?),
               last_synced_at = ?,
               updated_at = ?
           WHERE uid = ?`
        )
        .run(now, now, now, uid);

      const estimatedCredits =
        urlsToScrape.length * PROFILE_SCRAPE_COST +
        queries.length * SEARCH_QUERY_COST +
        rankedCandidates.length * DEEP_SCRAPE_COST;

      if (this.config.demoMode && this.contextClient.consumeDemoCredits) {
        this.contextClient.consumeDemoCredits(uid, estimatedCredits);
      }
      this.contextClient.invalidateUsage(uid);
      this.database.recordTelemetryEvent('discovery_scan_run', estimatedCredits, now);

      let usage: UsageDTO | null = null;
      try {
        usage = await this.contextClient.getUsage(uid, { forceRefresh: true });
      } catch {
        usage = null;
      }

      const suggestedPrompts = buildSuggestedPrompts(profile, activeCards, timeline);
      const startupSummary =
        profile.startups.length > 0
          ? ` including ${profile.startups.map((s) => s.name).slice(0, 2).join(' and ')}`
          : '';
      const summaryText = `Scanned ${profile.sources.length} source${profile.sources.length === 1 ? '' : 's'}${startupSummary}. Matched ${activeCards.length} verified open opportunities totaling $${graph.totalMatchedValueUsd.toLocaleString('en-US')} (${filteredExpiredCount} expired or closed calls dropped).`;

      const message = this.database.appendWorkspaceMessage(uid, {
        role: 'assistant',
        kind: 'scan_result',
        text: summaryText,
        creditsSpent: estimatedCredits,
        suggestedPrompts,
        payload: {
          scanId: params.scanId,
          mode: params.mode,
          resultCount: activeCards.length,
          filteredExpiredCount,
          totalMatchedValueUsd: graph.totalMatchedValueUsd,
          sourceCount: profile.sources.length,
          startupNames: profile.startups.map((s) => s.name),
        },
      });

      const completed = buildScanStatus(
        'completed',
        4,
        activeCards.length,
        filteredExpiredCount
      );
      this.scanStatuses.set(uid, completed);

      this.emitScanEvent(uid, {
        type: 'step_update',
        step: 4,
        label: SCAN_STEP_LABELS[4],
        state: 'done',
        detail: 'Deadline monitors active',
        timestamp: ts(),
      });
      this.emitScanEvent(uid, {
        type: 'scan_complete',
        scan: completed,
        resultCount: activeCards.length,
        filteredExpiredCount,
        totalMatchedValueUsd: graph.totalMatchedValueUsd,
        usage,
        message,
        timestamp: ts(),
      });

      return completed;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not complete your workspace scan. Please try again.';
      const code = err instanceof AppError ? err.code : 'SCAN_FAILED';
      const failed = buildScanStatus('failed', currentStep, 0, 0, msg);
      this.scanStatuses.set(uid, failed);
      this.emitScanEvent(uid, {
        type: 'step_update',
        step: currentStep,
        label: SCAN_STEP_LABELS[currentStep],
        state: 'error',
        detail: msg,
        timestamp: ts(),
      });
      this.emitScanEvent(uid, {
        type: 'scan_error',
        code,
        message: msg,
        step: currentStep,
        timestamp: ts(),
      });
      if (params.wait) {
        throw err;
      }
      return failed;
    }
  }

  /**
   * Scrapes and merges newly pasted profile URLs mid-session, then runs a bounded
   * incremental scan (<= 5 unseen scrapes + strict Deadline Gate).
   */
  async addSourcesAndIncrementalScan(
    uid: string,
    validatedUrls: string[]
  ): Promise<{
    profile: BuilderProfileDTO;
    addedOpportunities: OpportunityCardDTO[];
    filteredExpiredCount: number;
    creditsSpent: number;
    usage: UsageDTO | null;
  }> {
    if (this.activeScans.has(uid)) {
      throw new ScanInProgressError();
    }
    this.activeScans.add(uid);

    try {
      const account = this.database.getAccount(uid);
      const existingProfile = this.parseProfile(
        account?.profile_json ?? null,
        account?.profile_url ?? null
      );
      const preferences = this.parsePreferences(account?.preferences_json ?? null);
      const resumeAudit = this.database.getResumeAudit(uid);

      const urlsToScrape = validatedUrls.slice(0, MAX_PROFILE_SCRAPES);
      const profile = await this.scrapeSourcesAndMerge(
        uid,
        urlsToScrape,
        existingProfile,
        resumeAudit
      );
      this.saveProfileAndPreferences(uid, profile, preferences);

      const existingRows = this.database.db
        .prepare('SELECT canonical_url FROM opportunities WHERE uid = ?')
        .all(uid) as Array<{ canonical_url: string }>;
      const existingSet = new Set(existingRows.map((r) => r.canonical_url));

      const query = this.config.demoMode
        ? `incremental: ${profile.startups.map((s) => s.name).join(' ')} ${profile.skills.slice(0, 3).join(' ')}`
        : `open grants startup credits hackathons ${new Date().getUTCFullYear()} ${profile.startups.map((s) => s.name).slice(0, 2).join(' ')} ${profile.skills.slice(0, 3).join(' ')} ${preferences.region}`;

      const items = await this.contextClient.search(uid, {
        query,
        numResults: 8,
        highlights: false,
      });
      const unseen = deduplicateCandidateUrls(
        items.map((i) => i.url),
        existingSet
      ).slice(0, MAX_REFRESH_UNSEEN_SCRAPES);

      const { verified, filteredExpiredCount } = await this.scrapeAndVerifyCandidates(
        uid,
        unseen,
        profile,
        preferences,
        resumeAudit
      );

      const now = Date.now();
      this.upsertOpportunities(uid, verified, now);
      this.database.db
        .prepare(
          `UPDATE accounts
           SET onboarded_at = COALESCE(onboarded_at, ?), last_synced_at = ?, updated_at = ?
           WHERE uid = ?`
        )
        .run(now, now, now, uid);

      const creditsSpent =
        urlsToScrape.length * PROFILE_SCRAPE_COST +
        SEARCH_QUERY_COST +
        unseen.length * DEEP_SCRAPE_COST;
      if (this.config.demoMode && this.contextClient.consumeDemoCredits) {
        this.contextClient.consumeDemoCredits(uid, creditsSpent);
      }
      this.contextClient.invalidateUsage(uid);
      this.database.recordTelemetryEvent('discovery_scan_run', creditsSpent, now);

      let usage: UsageDTO | null = null;
      try {
        usage = await this.contextClient.getUsage(uid, { forceRefresh: true });
      } catch {
        usage = null;
      }

      const addedCanonical = new Set(verified.map((v) => v.canonicalUrl));
      const allActive = this.getActiveOpportunityCards(uid);
      const addedOpportunities = allActive.filter((card) =>
        addedCanonical.has(canonicalizeUrl(card.officialUrl))
      );

      return {
        profile,
        addedOpportunities,
        filteredExpiredCount,
        creditsSpent,
        usage,
      };
    } finally {
      this.activeScans.delete(uid);
    }
  }

  /**
   * Runs a bounded targeted discovery query from the conversational chat bar
   * (<= 5 unseen scrapes + strict Deadline Gate).
   */
  async runTargetedDiscovery(
    uid: string,
    userQuery: string
  ): Promise<{
    addedOpportunities: OpportunityCardDTO[];
    filteredExpiredCount: number;
    creditsSpent: number;
    usage: UsageDTO | null;
  }> {
    if (this.activeScans.has(uid)) {
      throw new ScanInProgressError();
    }
    this.activeScans.add(uid);

    try {
      const account = this.database.getAccount(uid);
      const profile = this.parseProfile(account?.profile_json ?? null, account?.profile_url ?? null);
      const preferences = this.parsePreferences(account?.preferences_json ?? null);
      const resumeAudit = this.database.getResumeAudit(uid);

      const existingRows = this.database.db
        .prepare('SELECT canonical_url FROM opportunities WHERE uid = ?')
        .all(uid) as Array<{ canonical_url: string }>;
      const existingSet = new Set(existingRows.map((r) => r.canonical_url));

      const skillsContext = (profile?.skills ?? []).slice(0, 3).join(' ');
      const searchQuery = this.config.demoMode
        ? `targeted: ${userQuery} ${skillsContext}`.trim()
        : `open ${new Date().getUTCFullYear()} ${userQuery} ${skillsContext} ${preferences.region}`.trim();

      const items = await this.contextClient.search(uid, {
        query: searchQuery,
        numResults: 8,
        highlights: false,
      });

      const unseen = deduplicateCandidateUrls(
        items.map((i) => i.url),
        existingSet
      ).slice(0, MAX_REFRESH_UNSEEN_SCRAPES);

      const { verified, filteredExpiredCount } = await this.scrapeAndVerifyCandidates(
        uid,
        unseen,
        profile,
        preferences,
        resumeAudit
      );

      const now = Date.now();
      this.upsertOpportunities(uid, verified, now);
      this.database.db
        .prepare('UPDATE accounts SET last_synced_at = ?, updated_at = ? WHERE uid = ?')
        .run(now, now, uid);

      const creditsSpent = SEARCH_QUERY_COST + unseen.length * DEEP_SCRAPE_COST;
      if (this.config.demoMode && this.contextClient.consumeDemoCredits) {
        this.contextClient.consumeDemoCredits(uid, creditsSpent);
      }
      this.contextClient.invalidateUsage(uid);
      this.database.recordTelemetryEvent('discovery_scan_run', creditsSpent, now);

      let usage: UsageDTO | null = null;
      try {
        usage = await this.contextClient.getUsage(uid, { forceRefresh: true });
      } catch {
        usage = null;
      }

      const addedCanonical = new Set(verified.map((v) => v.canonicalUrl));
      const allActive = this.getActiveOpportunityCards(uid);
      const addedOpportunities = allActive.filter((card) =>
        addedCanonical.has(canonicalizeUrl(card.officialUrl))
      );

      return {
        addedOpportunities,
        filteredExpiredCount,
        creditsSpent,
        usage,
      };
    } finally {
      this.activeScans.delete(uid);
    }
  }

  /**
   * Starts a setup discovery scan under the per-user scan lock.
   * When `wait` is false, launches asynchronously and immediately returns step 1 status
   * so the `/setup` page can poll live 4-step progress.
   */
  async startSetupScan(
    uid: string,
    input: SetupScanRequest
  ): Promise<{ scan: ScanStatusDTO; promise: Promise<ScanStatusDTO> }> {
    const normalizedUrl = normalizeAndValidateProfileUrl(input.profileUrl);
    await assertSafeHttpsUrlWithDns(normalizedUrl, { checkDns: !this.config.demoMode });

    if (this.activeScans.has(uid)) {
      throw new ScanInProgressError();
    }

    this.activeScans.add(uid);
    const initial = buildScanStatus('running', 1);
    this.scanStatuses.set(uid, initial);

    const promise = this.executeSetupScan(uid, {
      ...input,
      profileUrl: normalizedUrl,
    }).finally(() => {
      this.activeScans.delete(uid);
    });

    if (input.wait) {
      const finalStatus = await promise;
      return { scan: finalStatus, promise };
    }

    // Prevent unhandled rejection if caller polls status instead of awaiting
    promise.catch(() => undefined);
    return { scan: initial, promise };
  }

  private async executeSetupScan(
    uid: string,
    input: SetupScanRequest
  ): Promise<ScanStatusDTO> {
    let currentStep: 1 | 2 | 3 | 4 = 1;
    try {
      const resumeAudit = this.database.getResumeAudit(uid);

      // Step 1: Scrape public builder profile (1 cr markdown-only)
      this.scanStatuses.set(uid, buildScanStatus('running', 1));
      const profile = await this.scrapeSourcesAndMerge(uid, [input.profileUrl], null, resumeAudit);
      const preferences: PreferencesDTO = {
        opportunityTypes: input.opportunityTypes,
        builderStage: input.builderStage,
        region: input.region,
      };
      this.saveProfileAndPreferences(uid, profile, preferences);

      // Step 2: Signal-Adaptive Stage 1 Search (4 queries x 1 cr)
      currentStep = 2;
      this.scanStatuses.set(uid, buildScanStatus('running', 2));
      const searchQueries = this.buildDiscoveryQueries(profile, preferences, resumeAudit, false);
      const rawSearchItems: SearchResultItem[] = [];
      for (const query of searchQueries) {
        const items = await this.contextClient.search(uid, {
          query,
          numResults: 10,
          highlights: false,
        });
        rawSearchItems.push(...items);
      }

      const rankedCandidates = rankStage1Candidates(
        rawSearchItems,
        profile,
        resumeAudit,
        undefined,
        MAX_STAGE2_DEEP_SCRAPES
      );

      // Step 3: Stage 2 Deep Scrape (<= 6) + Strict Deadline Gate + Logo Link (0 cr)
      currentStep = 3;
      this.scanStatuses.set(uid, buildScanStatus('running', 3));
      const { verified, filteredExpiredCount } = await this.scrapeAndVerifyCandidates(
        uid,
        rankedCandidates,
        profile,
        preferences,
        resumeAudit
      );

      // Step 4: Rank matches, persist, and activate max 2 every_3_days monitors
      currentStep = 4;
      this.scanStatuses.set(
        uid,
        buildScanStatus('running', 4, verified.length, filteredExpiredCount)
      );

      verified.sort((a, b) => b.matchScore - a.matchScore);
      const topMatches = verified.slice(0, MAX_INITIAL_PERSISTED);
      const now = Date.now();
      this.upsertOpportunities(uid, topMatches, now);
      await this.ensureDefaultMonitors(uid, profile, preferences);

      this.database.db
        .prepare(
          `UPDATE accounts
           SET onboarded_at = COALESCE(onboarded_at, ?),
               last_synced_at = ?,
               updated_at = ?
           WHERE uid = ?`
        )
        .run(now, now, now, uid);

      const estimatedCredits =
        PROFILE_SCRAPE_COST +
        searchQueries.length * SEARCH_QUERY_COST +
        rankedCandidates.length * DEEP_SCRAPE_COST;

      if (this.config.demoMode && this.contextClient.consumeDemoCredits) {
        this.contextClient.consumeDemoCredits(uid, estimatedCredits);
      }
      this.contextClient.invalidateUsage(uid);
      this.database.recordTelemetryEvent('discovery_scan_run', estimatedCredits, now);

      const completed = buildScanStatus(
        'completed',
        4,
        topMatches.length,
        filteredExpiredCount
      );
      this.scanStatuses.set(uid, completed);
      return completed;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not complete your discovery scan. Please try again.';
      const failed = buildScanStatus('failed', currentStep, 0, 0, msg);
      this.scanStatuses.set(uid, failed);
      if (input.wait) {
        throw err;
      }
      return failed;
    }
  }

  async refreshFeed(uid: string): Promise<FeedRefreshResponseDTO> {
    if (this.activeScans.has(uid)) {
      throw new ScanInProgressError();
    }
    this.activeScans.add(uid);

    try {
      const account = this.database.getAccount(uid);
      const profile = this.parseProfile(account?.profile_json ?? null, account?.profile_url ?? null);
      const preferences = this.parsePreferences(account?.preferences_json ?? null);
      const resumeAudit = this.database.getResumeAudit(uid);

      const existingRows = this.database.db
        .prepare(
          'SELECT id, canonical_url, official_url, stream_id, saved, deadline_iso FROM opportunities WHERE uid = ?'
        )
        .all(uid) as Array<{
        id: string;
        canonical_url: string;
        official_url: string;
        stream_id: string | null;
        saved: number;
        deadline_iso: string | null;
      }>;

      const existingCanonicalSet = new Set(existingRows.map((r) => r.canonical_url));

      // Search for fresh opportunities
      const queries = this.buildDiscoveryQueries(profile, preferences, resumeAudit, true);
      const rawUrls: string[] = [];
      for (const query of queries) {
        const items = await this.contextClient.search(uid, {
          query,
          numResults: 8,
          highlights: false,
          freshness: 'week',
        });
        for (const item of items) {
          rawUrls.push(item.url);
        }
      }

      // Strictly cap unseen scrapes to <= 5
      const unseen = deduplicateCandidateUrls(rawUrls, existingCanonicalSet).slice(
        0,
        MAX_REFRESH_UNSEEN_SCRAPES
      );

      const { verified, filteredExpiredCount } = await this.scrapeAndVerifyCandidates(
        uid,
        unseen,
        profile,
        preferences,
        resumeAudit
      );

      const now = Date.now();
      this.upsertOpportunities(uid, verified, now);

      // Change-detection re-checks on up to 2 saved or soonest-closing opportunities (markdown + diff, 1 cr each)
      const toRecheck = [...existingRows]
        .sort((a, b) => {
          if (a.saved !== b.saved) return b.saved - a.saved;
          if (!a.deadline_iso && !b.deadline_iso) return 0;
          if (!a.deadline_iso) return 1;
          if (!b.deadline_iso) return -1;
          return a.deadline_iso.localeCompare(b.deadline_iso);
        })
        .slice(0, MAX_REFRESH_CHANGE_CHECKS);

      let updatedCount = 0;
      await Promise.all(
        toRecheck.map(async (row) => {
          const streamId = row.stream_id || computeStreamId(uid, row.canonical_url);
          try {
            const scraped = await this.contextClient.scrape(uid, {
              url: row.official_url,
              markdown: true,
              json: false,
              changes: true,
              streamId,
            });
            if (scraped.changes?.changed && scraped.changes.summary) {
              this.database.db
                .prepare(
                  `UPDATE opportunities
                   SET change_summary = ?, change_detected_at = ?, verified_at = ?, updated_at = ?
                   WHERE id = ? AND uid = ?`
                )
                .run(scraped.changes.summary, now, now, now, row.id, uid);
              updatedCount += 1;
            }
          } catch {
            // Skip transient re-check error without failing refresh
          }
        })
      );

      this.database.db
        .prepare('UPDATE accounts SET last_synced_at = ?, updated_at = ? WHERE uid = ?')
        .run(now, now, uid);

      const estimatedCredits =
        queries.length * SEARCH_QUERY_COST +
        unseen.length * DEEP_SCRAPE_COST +
        toRecheck.length * CHANGE_CHECK_COST;

      if (this.config.demoMode && this.contextClient.consumeDemoCredits) {
        this.contextClient.consumeDemoCredits(uid, estimatedCredits);
      }
      this.contextClient.invalidateUsage(uid);
      this.database.recordTelemetryEvent('discovery_scan_run', estimatedCredits, now);
      const usage = await this.contextClient.getUsage(uid, { forceRefresh: true });

      return {
        addedCount: verified.length,
        updatedCount,
        filteredExpiredCount,
        lastSyncedAt: new Date(now).toISOString(),
        usage,
      };
    } finally {
      this.activeScans.delete(uid);
    }
  }

  async rescanProfile(
    uid: string,
    rawProfileUrl?: string
  ): Promise<{ profile: BuilderProfileDTO; usage: UsageDTO }> {
    if (this.activeScans.has(uid)) {
      throw new ScanInProgressError();
    }
    this.activeScans.add(uid);

    try {
      const account = this.database.getAccount(uid);
      const urlToScan = rawProfileUrl || account?.profile_url;
      if (!urlToScan) {
        throw new Error('No profile URL is configured yet.');
      }
      const normalizedUrl = normalizeAndValidateProfileUrl(urlToScan);
      await assertSafeHttpsUrlWithDns(normalizedUrl, { checkDns: !this.config.demoMode });

      const resumeAudit = this.database.getResumeAudit(uid);
      const profile = await this.scrapeSourcesAndMerge(uid, [normalizedUrl], null, resumeAudit);
      const now = Date.now();
      this.database.db
        .prepare(
          'UPDATE accounts SET profile_url = ?, profile_json = ?, updated_at = ? WHERE uid = ?'
        )
        .run(profile.profileUrl, JSON.stringify(profile), now, uid);

      if (this.config.demoMode && this.contextClient.consumeDemoCredits) {
        this.contextClient.consumeDemoCredits(uid, PROFILE_SCRAPE_COST);
      }
      this.contextClient.invalidateUsage(uid);
      const usage = await this.contextClient.getUsage(uid, { forceRefresh: true });

      return { profile, usage };
    } finally {
      this.activeScans.delete(uid);
    }
  }

  private async scrapeSingleSource(
    uid: string,
    normalizedUrl: string
  ): Promise<{
    source: ProfileSourceDTO;
    handle: string;
    bio: string;
    skills: string[];
    domains: string[];
    projects: string[];
    startups: ExtractedStartupDTO[];
    stage?: BuilderStage;
  }> {
    const kind = classifySourceKind(normalizedUrl);
    const parsed = new URL(normalizedUrl);
    const segs = parsed.pathname.split('/').filter(Boolean);
    const fallbackHandle =
      kind === 'linkedin' && segs[0] === 'in' && segs[1]
        ? segs[1]
        : segs[0] || parsed.hostname.replace(/^www\./, '').split('.')[0] || 'builder';
    const scrapedAt = new Date().toISOString();

    let scraped: ScrapeResult | null = null;
    try {
      // Strictly 1-credit markdown-only scrape (json: false) for profile URLs
      scraped = await this.contextClient.scrape(uid, {
        url: normalizedUrl,
        markdown: true,
        json: false,
      });
    } catch {
      scraped = null;
    }

    const j = scraped?.json ?? {};
    const mdSignals = scraped?.markdown
      ? extractSignalsFromMarkdown(scraped.markdown, scraped.metadata, fallbackHandle)
      : null;

    const hasContent = Boolean(
      (scraped?.markdown && scraped.markdown.trim().length > 0) ||
        j.bio ||
        (j.skills && j.skills.length > 0) ||
        (j.startups && j.startups.length > 0)
    );

    // Graceful fallback when a source (e.g. LinkedIn) is auth-walled or empty
    if (!hasContent) {
      let summary = '';
      let status: 'partial' | 'failed' = 'failed';
      try {
        const hits = await this.contextClient.search(uid, {
          query: `"${fallbackHandle}" ${parsed.hostname} founder projects startup`,
          numResults: 4,
          highlights: false,
        });
        if (hits.length > 0) {
          summary = hits
            .slice(0, 2)
            .map((h) => h.snippet || h.title)
            .filter(Boolean)
            .join(' ');
          status = 'partial';
        }
      } catch {
        status = 'failed';
      }

      return {
        source: {
          url: normalizedUrl,
          kind,
          handle: fallbackHandle,
          title: `${fallbackHandle} (${kind})`,
          summary: summary || `Linked ${kind} profile`,
          signalCount: summary ? 1 : 0,
          scrapedAt,
          status,
        },
        handle: fallbackHandle,
        bio: summary,
        skills: [],
        domains: [],
        projects: [],
        startups: [],
      };
    }

    const handle = j.handle || fallbackHandle;
    const skills = mergeUniqueCaseInsensitive(
      Array.isArray(j.skills) ? j.skills.filter(Boolean) : [],
      mdSignals?.skills ?? [],
      12
    );
    const domains = mergeUniqueCaseInsensitive(
      Array.isArray(j.domains) ? j.domains.filter(Boolean) : [],
      mdSignals?.domains ?? [],
      8
    );
    const projects = mergeUniqueCaseInsensitive(
      Array.isArray(j.projects) ? j.projects.filter(Boolean) : [],
      mdSignals?.projects ?? [],
      8
    );
    const startups: ExtractedStartupDTO[] = Array.isArray(j.startups)
      ? j.startups
          .filter((s) => s && typeof s.name === 'string' && s.name.trim().length > 0)
          .slice(0, 5)
          .map((s) => ({
            id: `st_${crypto
              .createHash('sha256')
              .update(s.name.trim().toLowerCase())
              .digest('hex')
              .slice(0, 8)}`,
            name: s.name.trim(),
            role: s.role?.trim() || 'Founder',
            oneLiner: s.oneLiner?.trim() || `${s.name.trim()} venture`,
            url: s.url ?? null,
            sourceUrl: normalizedUrl,
            domains: Array.isArray(s.domains) ? s.domains.filter(Boolean).slice(0, 4) : [],
          }))
      : [];

    const bio = j.bio || mdSignals?.bio || '';
    const title = j.title || mdSignals?.title || `${handle} · ${kind}`;
    const signalCount = startups.length + projects.length + skills.length;

    const source: ProfileSourceDTO = {
      url: normalizedUrl,
      kind,
      handle,
      title,
      summary: bio || `Public ${kind} profile for ${handle}`,
      signalCount,
      scrapedAt,
      status: 'ok',
    };

    return {
      source,
      handle,
      bio,
      skills,
      domains,
      projects,
      startups,
      stage: j.stage ?? mdSignals?.stage,
    };
  }

  private async scrapeSourcesAndMerge(
    uid: string,
    normalizedUrls: string[],
    existingProfile: BuilderProfileDTO | null,
    resumeAudit: ResumeAuditDTO | null,
    onTrace?: (line: string) => void
  ): Promise<BuilderProfileDTO> {
    const capped = normalizedUrls.slice(0, MAX_PROFILE_SCRAPES);
    const chunks = await Promise.all(
      capped.map(async (url) => {
        const kind = classifySourceKind(url);
        onTrace?.(`Reading ${kind} source: ${new URL(url).hostname}`);
        return this.scrapeSingleSource(uid, url);
      })
    );

    const sourceMap = new Map<string, ProfileSourceDTO>();
    for (const prev of existingProfile?.sources ?? []) {
      const key = prev.kind === 'resume' ? 'resume://uploaded' : canonicalizeUrl(prev.url);
      sourceMap.set(key, prev);
    }
    for (const c of chunks) {
      sourceMap.set(canonicalizeUrl(c.source.url), c.source);
    }

    // Preserve or synthesize resume source node if a resume audit exists (0 credits)
    if (resumeAudit && !sourceMap.has('resume://uploaded')) {
      sourceMap.set('resume://uploaded', {
        url: `resume://uploaded/${encodeURIComponent(resumeAudit.fileName)}`,
        kind: 'resume',
        handle: resumeAudit.fileName,
        title: resumeAudit.fileName,
        summary:
          resumeAudit.backgroundLine ||
          `Resume (${resumeAudit.wordCount} words, ${resumeAudit.proofPoints.length} proof points)`,
        signalCount: resumeAudit.extractedSkills.length + resumeAudit.proofPoints.length,
        scrapedAt: resumeAudit.uploadedAt,
        status: 'ok',
      });
    }

    const sources = Array.from(sourceMap.values()).slice(0, MAX_PENDING_URLS);

    const startupMap = new Map<string, ExtractedStartupDTO>();
    for (const prev of existingProfile?.startups ?? []) {
      startupMap.set(prev.name.trim().toLowerCase(), prev);
    }
    for (const c of chunks) {
      for (const st of c.startups) {
        const key = st.name.trim().toLowerCase();
        const prev = startupMap.get(key);
        if (prev) {
          startupMap.set(key, {
            ...prev,
            role: st.role || prev.role,
            oneLiner: st.oneLiner.length > prev.oneLiner.length ? st.oneLiner : prev.oneLiner,
            url: st.url || prev.url,
            domains: mergeUniqueCaseInsensitive(prev.domains, st.domains, 5),
          });
        } else {
          startupMap.set(key, st);
        }
      }
    }
    const startups = Array.from(startupMap.values()).slice(0, 6);

    const skills = mergeUniqueCaseInsensitive(
      [...(existingProfile?.skills ?? []), ...(resumeAudit?.extractedSkills ?? [])],
      chunks.flatMap((c) => c.skills),
      16
    );
    const domains = mergeUniqueCaseInsensitive(
      existingProfile?.domains ?? [],
      chunks.flatMap((c) => c.domains),
      10
    );
    const projects = mergeUniqueCaseInsensitive(
      existingProfile?.projects ?? [],
      chunks.flatMap((c) => c.projects),
      12
    );

    const primaryHandle =
      existingProfile?.handle ||
      chunks.find((c) => c.source.kind === 'github')?.handle ||
      chunks[0]?.handle ||
      'builder';
    const finalSkills =
      skills.length > 0 ? skills : ['TypeScript', 'React', 'Node.js', 'AI Agents'];
    const finalDomains =
      domains.length > 0 ? domains : ['Developer Tools', 'Applied AI', 'Open Source'];
    const finalProjects =
      projects.length > 0 ? projects : [`${primaryHandle}/flagship-project`];
    const bestBio =
      chunks.find((c) => c.bio.length > 0)?.bio ||
      existingProfile?.bio ||
      `Software builder working with ${finalSkills.slice(0, 3).join(', ')}.`;

    const inferredStage =
      chunks.find((c) => c.stage)?.stage ??
      existingProfile?.stage ??
      (resumeAudit?.backgroundLine && EARLY_CAREER_OR_RESEARCH_RE.test(resumeAudit.backgroundLine)
        ? 'student_researcher'
        : startups.length > 0
          ? 'solo_indie'
          : undefined);

    const primaryWebUrl =
      sources.find((s) => s.kind !== 'resume')?.url ||
      capped[0] ||
      existingProfile?.profileUrl ||
      '';

    return {
      profileUrl: primaryWebUrl,
      sources,
      startups,
      handle: primaryHandle,
      bio: bestBio,
      skills: finalSkills,
      domains: finalDomains,
      projects: finalProjects,
      ...(inferredStage ? { stage: inferredStage } : {}),
      scannedAt: new Date().toISOString(),
    };
  }

  /**
   * Builds 4 signal-adaptive Stage 1 queries (4 x 1 cr = 4 cr).
   * Automatically tunes toward dev_perks and travel_grant when early-career,
   * research, coursework, or open-source signals are present — no persona switcher needed.
   */
  buildDiscoveryQueries(
    profile: BuilderProfileDTO | null,
    preferences: PreferencesDTO,
    resumeAudit: ResumeAuditDTO | null,
    isRefresh: boolean
  ): string[] {
    const year = new Date().getUTCFullYear();
    const topStack = (profile?.skills ?? ['TypeScript', 'AI']).slice(0, 2).join(' ');
    const topDomain = (profile?.domains ?? ['Open Source'])[0] || 'Developer Tools';
    const stage = profile?.stage ?? preferences.builderStage;

    const signalHaystack = [
      profile?.bio ?? '',
      ...(profile?.domains ?? []),
      resumeAudit?.backgroundLine ?? '',
      ...(resumeAudit?.extractedHighlights ?? []),
    ].join(' ');

    const hasEarlyCareerOrResearchSignal =
      stage === 'student_researcher' || EARLY_CAREER_OR_RESEARCH_RE.test(signalHaystack);

    if (isRefresh) {
      return [
        `refresh open developer grants credits hackathons ${topStack} ${preferences.region} ${year}`,
      ];
    }

    return [
      `${topStack} developer grant open source funding apply ${year}`,
      `${
        stage === 'student_researcher'
          ? 'developer compute perks cloud credits free tier'
          : 'startup cloud credits AI compute program'
      } apply ${year}`,
      `${topDomain} hackathon ${
        hasEarlyCareerOrResearchSignal ? 'travel grant stipend' : 'bounty prize pool'
      } ${year}`,
      `${topStack} ${
        hasEarlyCareerOrResearchSignal
          ? 'fellowship open source stipend grant'
          : 'indie builder fellowship microgrant'
      } apply ${year}`,
    ];
  }

  private async scrapeAndVerifyCandidates(
    uid: string,
    candidates: Array<{ url: string; canonicalUrl: string }>,
    profile: BuilderProfileDTO | null,
    preferences: PreferencesDTO,
    resumeAudit: ResumeAuditDTO | null
  ): Promise<{ verified: ScoredCandidate[]; filteredExpiredCount: number }> {
    let filteredExpiredCount = 0;
    const verified: ScoredCandidate[] = [];
    const nowUtc = new Date();

    const scrapeResults = await Promise.all(
      candidates.map(async (c) => {
        try {
          const streamId = computeStreamId(uid, c.canonicalUrl);
          const scraped = await this.contextClient.scrape(uid, {
            url: c.url,
            markdown: true,
            json: true,
            jsonSchema: OPPORTUNITY_EXTRACTION_SCHEMA,
            streamId,
          });
          return { candidate: c, scraped, streamId };
        } catch {
          return null;
        }
      })
    );

    for (const item of scrapeResults) {
      if (!item) continue;
      const { candidate, scraped, streamId } = item;
      const j = scraped.json;

      const gate = evaluateDeadlineGate(
        {
          officialUrl: candidate.url,
          title: j.title,
          status: j.status,
          deadlineIso: j.deadlineIso,
          isRolling: j.isRolling,
          rawText: scraped.markdown,
        },
        nowUtc
      );

      if (!gate.passed) {
        filteredExpiredCount += 1;
        continue;
      }

      const category = inferCategory(j.category, `${j.title ?? ''}\n${scraped.markdown}`);
      const domain = extractNormalizedDomain(gate.normalizedUrl);
      const organization = j.organization || domain;

      // Resolve brand via 0-credit Logo Link / monogram cache (never 10-cr /v1/brand)
      await this.brandService.resolveBrand(uid, domain, organization);

      const scored = this.scoreAndBuildCandidate({
        canonicalUrl: candidate.canonicalUrl,
        officialUrl: gate.normalizedUrl,
        domain,
        streamId,
        scraped,
        category,
        organization,
        deadlineIso: gate.deadlineIso,
        isRolling: gate.isRolling,
        profile,
        preferences,
        resumeAudit,
      });

      verified.push(scored);
    }

    return { verified, filteredExpiredCount };
  }

  private scoreAndBuildCandidate(params: {
    canonicalUrl: string;
    officialUrl: string;
    domain: string;
    streamId: string;
    scraped: ScrapeResult;
    category: OpportunityCategory;
    organization: string;
    deadlineIso: string | null;
    isRolling: boolean;
    profile: BuilderProfileDTO | null;
    preferences: PreferencesDTO;
    resumeAudit: ResumeAuditDTO | null;
  }): ScoredCandidate {
    const j = params.scraped.json;
    const userSkills = new Set(
      [
        ...(params.profile?.skills ?? []),
        ...(params.resumeAudit?.extractedSkills ?? []),
      ].map((s) => s.toLowerCase())
    );
    const userDomains = new Set((params.profile?.domains ?? []).map((d) => d.toLowerCase()));

    const oppSkills = j.skills ?? [];
    const oppDomains = j.domains ?? [];

    const matchedSkills = oppSkills.filter((s) => userSkills.has(s.toLowerCase()));
    const matchedDomains = oppDomains.filter((d) => userDomains.has(d.toLowerCase()));

    // Proof-point boost when resume proof points corroborate this opportunity's skills/domains
    const proofPoints = params.resumeAudit?.proofPoints ?? [];
    let matchedProofPointHeadline: string | null = null;
    if (proofPoints.length > 0) {
      const oppTerms = [...oppSkills, ...oppDomains, params.category.replace('_', ' ')]
        .map((t) => t.toLowerCase())
        .filter((t) => t.length >= 3);
      for (const pp of proofPoints) {
        const ppHay = `${pp.headline} ${pp.detail}`.toLowerCase();
        if (oppTerms.some((t) => ppHay.includes(t))) {
          matchedProofPointHeadline = pp.headline;
          break;
        }
      }
    }

    let score = 74;
    if (params.preferences.opportunityTypes.includes(params.category)) {
      score += 6;
    }
    score += Math.min(10, matchedSkills.length * 4);
    score += Math.min(6, matchedDomains.length * 3);
    if (matchedProofPointHeadline) {
      score += 4;
    }
    if ((j.valueUsd ?? 0) >= 20_000) score += 2;
    const matchScore = Math.max(70, Math.min(99, score));

    const highlightSkill =
      matchedSkills[0] || oppSkills[0] || params.profile?.skills[0] || 'your stack';
    const highlightDomain = matchedDomains[0] || oppDomains[0] || 'open software';
    const proofNote = matchedProofPointHeadline
      ? ` Backed by your proof point: ${matchedProofPointHeadline}.`
      : '';
    const whyItFits = `Matches your ${highlightSkill} background and ${highlightDomain} focus as a ${formatStageLabel(params.preferences.builderStage)} builder.${proofNote}`;

    const locationDetail = j.locationRequirement || `${params.preferences.region} eligible`;
    const locationMet =
      locationDetail.toLowerCase().includes('global') ||
      locationDetail.toLowerCase().includes('remote') ||
      locationDetail.toLowerCase().includes(params.preferences.region.toLowerCase());

    const stageDetail =
      j.stageRequirement || `Open to ${formatStageLabel(params.preferences.builderStage)} builders`;
    const stageMet =
      stageDetail.toLowerCase().includes('all') ||
      stageDetail.toLowerCase().includes('solo') ||
      stageDetail
        .toLowerCase()
        .includes(formatStageLabel(params.preferences.builderStage).toLowerCase().split(' ')[0]);

    const eligibilityChecks: EligibilityCheckDTO[] = [
      {
        label: 'Location',
        status: locationMet ? 'met' : 'check',
        detail: locationDetail,
      },
      {
        label: 'Builder Stage',
        status: stageMet ? 'met' : 'check',
        detail: stageDetail,
      },
      {
        label: 'Tech / Domain Fit',
        status: matchedSkills.length > 0 || matchedDomains.length > 0 ? 'met' : 'check',
        detail:
          matchedSkills.length > 0
            ? `Strong overlap with ${matchedSkills.slice(0, 3).join(', ')}.`
            : `Aligned with ${highlightDomain} builders.`,
      },
      {
        label: 'Equity / Terms',
        status: 'met',
        detail: j.equityTerms || 'Review official terms before submitting.',
      },
    ];

    const summaryBullets =
      Array.isArray(j.summaryBullets) && j.summaryBullets.length > 0
        ? j.summaryBullets.slice(0, 4)
        : [`Verified open ${params.category} offered by ${params.organization}.`];

    const eligibilityPills =
      Array.isArray(j.eligibilityPills) && j.eligibilityPills.length > 0
        ? j.eligibilityPills.slice(0, 3)
        : [params.isRolling ? 'Rolling' : 'Verified Open', 'Global'];

    return {
      canonicalUrl: params.canonicalUrl,
      officialUrl: params.officialUrl,
      domain: params.domain,
      title: j.title || `${params.organization} Open Call`,
      organization: params.organization,
      category: params.category,
      valueDisplay: j.valueDisplay || 'Funding & builder perks',
      valueUsd: typeof j.valueUsd === 'number' && j.valueUsd >= 0 ? j.valueUsd : 0,
      deadlineIso: params.deadlineIso,
      isRolling: params.isRolling,
      matchScore,
      whyItFits,
      summaryBullets,
      eligibilityPills,
      eligibilityChecks,
      streamId: params.streamId,
    };
  }

  private upsertOpportunities(
    uid: string,
    items: ScoredCandidate[],
    nowMs: number
  ): void {
    const stmt = this.database.db.prepare(
      `INSERT INTO opportunities (
         id, uid, canonical_url, official_url, domain, title, organization,
         category, value_display, value_usd, deadline_iso, is_rolling,
         match_score, why_it_fits, summary_bullets_json, eligibility_pills_json,
         eligibility_checks_json, stream_id, verified_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(uid, canonical_url) DO UPDATE SET
         official_url = excluded.official_url,
         title = excluded.title,
         organization = excluded.organization,
         category = excluded.category,
         value_display = excluded.value_display,
         value_usd = excluded.value_usd,
         deadline_iso = excluded.deadline_iso,
         is_rolling = excluded.is_rolling,
         match_score = excluded.match_score,
         why_it_fits = excluded.why_it_fits,
         summary_bullets_json = excluded.summary_bullets_json,
         eligibility_pills_json = excluded.eligibility_pills_json,
         eligibility_checks_json = excluded.eligibility_checks_json,
         verified_at = excluded.verified_at,
         updated_at = excluded.updated_at`
    );

    for (const item of items) {
      const id = `opp_${crypto
        .createHash('sha256')
        .update(`${uid}:${item.canonicalUrl}`)
        .digest('hex')
        .slice(0, 12)}`;
      stmt.run(
        id,
        uid,
        item.canonicalUrl,
        item.officialUrl,
        item.domain,
        item.title,
        item.organization,
        item.category,
        item.valueDisplay,
        item.valueUsd,
        item.deadlineIso,
        item.isRolling ? 1 : 0,
        item.matchScore,
        item.whyItFits,
        JSON.stringify(item.summaryBullets),
        JSON.stringify(item.eligibilityPills),
        JSON.stringify(item.eligibilityChecks),
        item.streamId,
        nowMs,
        nowMs,
        nowMs
      );
    }
  }

  /**
   * Auto-seeds at most 2 search monitors at `every_3_days` cadence
   * (only if user has < 2 search monitors and < MAX_MONITORS).
   */
  private async ensureDefaultMonitors(
    uid: string,
    profile: BuilderProfileDTO,
    preferences: PreferencesDTO
  ): Promise<void> {
    const existing = await this.contextClient.listMonitors(uid).catch(() => []);
    if (existing.length >= MAX_MONITORS) return;

    const existingSearchCount = existing.filter(
      (m) => (m.monitorType ?? (m.kind === 'default' ? 'search' : 'page')) === 'search'
    ).length;
    if (existingSearchCount >= MAX_DEFAULT_MONITORS) return;

    const slots = Math.min(
      MAX_DEFAULT_MONITORS - existingSearchCount,
      MAX_MONITORS - existing.length
    );
    if (slots <= 0) return;

    const year = new Date().getUTCFullYear();
    const topSkill = profile.skills[0] || 'TypeScript';
    const defaults = [
      {
        label: `Open Grants & Credits · ${topSkill}`,
        target: `open non-dilutive grants cloud credits ${topSkill} ${preferences.region} ${year}`,
      },
      {
        label: 'Hackathons, Perks & Travel Grants',
        target: `upcoming developer hackathons travel grants compute perks ${topSkill} ${year}`,
      },
    ];

    for (const d of defaults.slice(0, slots)) {
      try {
        await this.contextClient.createMonitor(uid, {
          label: d.label,
          target: d.target,
          kind: 'default',
          type: 'search',
          schedule: 'every_3_days',
        });
      } catch {
        // Non-fatal if monitor quota is already reached
      }
    }
  }

  saveProfileAndPreferences(
    uid: string,
    profile: BuilderProfileDTO,
    preferences: PreferencesDTO
  ): void {
    const now = Date.now();
    this.database.db
      .prepare(
        `UPDATE accounts
         SET profile_url = ?, profile_json = ?, preferences_json = ?, updated_at = ?
         WHERE uid = ?`
      )
      .run(
        profile.profileUrl,
        JSON.stringify(profile),
        JSON.stringify(preferences),
        now,
        uid
      );
  }

  parseProfile(profileJson: string | null, profileUrl: string | null): BuilderProfileDTO | null {
    if (!profileJson) return null;
    try {
      const parsed = JSON.parse(profileJson) as Partial<BuilderProfileDTO>;
      const resolvedUrl = parsed.profileUrl || profileUrl || '';
      const handle = parsed.handle || 'builder';
      const skills = Array.isArray(parsed.skills) ? parsed.skills : [];
      const domains = Array.isArray(parsed.domains) ? parsed.domains : [];
      const projects = Array.isArray(parsed.projects) ? parsed.projects : [];
      const startups = Array.isArray(parsed.startups) ? parsed.startups : [];
      const scannedAt = parsed.scannedAt || new Date().toISOString();
      const sources: ProfileSourceDTO[] =
        Array.isArray(parsed.sources) && parsed.sources.length > 0
          ? parsed.sources
          : resolvedUrl
            ? [
                {
                  url: resolvedUrl,
                  kind: classifySourceKind(resolvedUrl),
                  handle,
                  title: handle,
                  summary: parsed.bio || '',
                  signalCount: skills.length + projects.length + startups.length,
                  scrapedAt: scannedAt,
                  status: 'ok',
                },
              ]
            : [];

      return {
        profileUrl: resolvedUrl,
        sources,
        startups,
        handle,
        bio: parsed.bio || '',
        skills,
        domains,
        projects,
        ...(parsed.stage ? { stage: parsed.stage } : {}),
        scannedAt,
      };
    } catch {
      return null;
    }
  }

  parsePreferences(preferencesJson: string | null): PreferencesDTO {
    const fallback: PreferencesDTO = {
      opportunityTypes: [...OPPORTUNITY_CATEGORIES],
      builderStage: 'solo_indie',
      region: 'Global / Remote',
    };
    if (!preferencesJson) return fallback;
    try {
      const parsed = JSON.parse(preferencesJson) as Partial<PreferencesDTO>;
      return {
        opportunityTypes:
          Array.isArray(parsed.opportunityTypes) && parsed.opportunityTypes.length > 0
            ? parsed.opportunityTypes
            : fallback.opportunityTypes,
        builderStage: parsed.builderStage || fallback.builderStage,
        region: parsed.region || fallback.region,
      };
    } catch {
      return fallback;
    }
  }

  rowToCardDTO(row: OpportunityRow, hasPrepBrief: boolean): OpportunityCardDTO {
    const eligibilityPills = safeParseArray<string>(row.eligibility_pills_json).slice(0, 3);
    return {
      id: row.id,
      title: row.title,
      organization: row.organization,
      domain: row.domain,
      brand: this.brandService.getFallbackOrCachedBrand(row.domain, row.organization),
      officialUrl: row.official_url,
      category: row.category as OpportunityCategory,
      valueDisplay: row.value_display,
      valueUsd: row.value_usd,
      deadlineIso: row.deadline_iso,
      isRolling: row.is_rolling === 1,
      daysLeft: computeDaysLeft(row.deadline_iso),
      matchScore: row.match_score,
      whyItFits: row.why_it_fits,
      eligibilityPills,
      hasUpdate: Boolean(row.change_summary),
      changeSummary: row.change_summary,
      saved: row.saved === 1,
      hidden: row.hidden === 1,
      applied: row.applied === 1,
      applicationStatus: row.application_status as ApplicationStatus,
      hasPrepBrief,
      verifiedAt: new Date(row.verified_at).toISOString(),
    };
  }

  rowToDetailDTO(row: OpportunityRow, hasPrepBrief: boolean): OpportunityDetailDTO {
    const card = this.rowToCardDTO(row, hasPrepBrief);
    return {
      ...card,
      summaryBullets: safeParseArray<string>(row.summary_bullets_json),
      eligibilityChecks: safeParseArray<EligibilityCheckDTO>(row.eligibility_checks_json),
      changeDetectedAt: row.change_detected_at
        ? new Date(row.change_detected_at).toISOString()
        : null,
    };
  }

  canonicalizeWatchlistUrl(rawUrl: string): string {
    return canonicalizeUrl(rawUrl);
  }
}

function mergeUniqueCaseInsensitive(
  base: string[],
  incoming: string[],
  limit: number
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of [...base, ...incoming]) {
    const cleaned = item.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= limit) break;
  }
  return out;
}

function safeParseArray<T>(raw: string): T[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}
