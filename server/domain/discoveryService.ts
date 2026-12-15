import crypto from 'node:crypto';
import {
  computeDaysLeft,
  OPPORTUNITY_CATEGORIES,
  SCAN_STEP_LABELS,
  type ApplicationStatus,
  type BuilderProfileDTO,
  type BuilderStage,
  type EligibilityCheckDTO,
  type FeedRefreshResponseDTO,
  type OpportunityCardDTO,
  type OpportunityCategory,
  type OpportunityDetailDTO,
  type PreferencesDTO,
  type ScanStatusDTO,
  type SetupScanRequest,
  type UsageDTO,
} from '../../shared/types.js';
import type { AppConfig } from '../config.js';
import type { ContextDevClient, ScrapeResult } from '../context/client.js';
import type { OpportunityRow, SidequestDatabase } from '../db/database.js';
import { ScanInProgressError } from '../security/middleware.js';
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

export const MAX_INITIAL_SCRAPES = 12;
export const MAX_INITIAL_PERSISTED = 10;
export const MAX_REFRESH_UNSEEN_SCRAPES = 5;
export const MAX_REFRESH_CHANGE_CHECKS = 2;
export const MAX_FAST_ELIGIBILITY_CHECKS = 2;

const DEFAULT_DEMO_SETUP_CREDITS = 25;
const DEFAULT_DEMO_REFRESH_CREDITS = 15;
const DEFAULT_DEMO_RESCAN_CREDITS = 5;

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
      // Step 1: Scrape public builder profile
      this.scanStatuses.set(uid, buildScanStatus('running', 1));
      const profile = await this.scrapeAndBuildProfile(uid, input.profileUrl);
      const preferences: PreferencesDTO = {
        opportunityTypes: input.opportunityTypes,
        builderStage: input.builderStage,
        region: input.region,
      };
      this.saveProfileAndPreferences(uid, profile, preferences);

      // Step 2: Search live open calls tailored to profile & preferences
      currentStep = 2;
      this.scanStatuses.set(uid, buildScanStatus('running', 2));
      const searchQueries = this.buildDiscoveryQueries(profile, preferences, false);
      const rawSearchUrls: string[] = [];
      for (const query of searchQueries) {
        const items = await this.contextClient.search(uid, {
          query,
          limit: 12,
        });
        for (const item of items) {
          rawSearchUrls.push(item.url);
        }
      }

      const uniqueCandidates = deduplicateCandidateUrls(rawSearchUrls).slice(
        0,
        MAX_INITIAL_SCRAPES
      );

      // Step 3: Scrape (<= 12) + Strict Deadline Gate + Brand Cache
      currentStep = 3;
      this.scanStatuses.set(uid, buildScanStatus('running', 3));
      const { verified, filteredExpiredCount } = await this.scrapeAndVerifyCandidates(
        uid,
        uniqueCandidates,
        profile,
        preferences
      );

      // Step 4: Rank top 6-10 matches, persist, and activate daily monitors
      currentStep = 4;
      this.scanStatuses.set(uid, buildScanStatus('running', 4, verified.length, filteredExpiredCount));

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

      if (this.config.demoMode && this.contextClient.consumeDemoCredits) {
        this.contextClient.consumeDemoCredits(uid, DEFAULT_DEMO_SETUP_CREDITS);
      }
      this.contextClient.invalidateUsage(uid);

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

      const existingRows = this.database.db
        .prepare('SELECT id, canonical_url, official_url, stream_id, saved, deadline_iso FROM opportunities WHERE uid = ?')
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
      const queries = this.buildDiscoveryQueries(profile, preferences, true);
      const rawUrls: string[] = [];
      for (const query of queries) {
        const items = await this.contextClient.search(uid, {
          query,
          limit: 8,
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
        preferences
      );

      const now = Date.now();
      this.upsertOpportunities(uid, verified, now);

      // Change-detection re-checks on up to 2 saved or soonest-closing opportunities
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
              json: true,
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

      if (this.config.demoMode && this.contextClient.consumeDemoCredits) {
        this.contextClient.consumeDemoCredits(uid, DEFAULT_DEMO_REFRESH_CREDITS);
      }
      this.contextClient.invalidateUsage(uid);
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

      const profile = await this.scrapeAndBuildProfile(uid, normalizedUrl);
      const now = Date.now();
      this.database.db
        .prepare(
          'UPDATE accounts SET profile_url = ?, profile_json = ?, updated_at = ? WHERE uid = ?'
        )
        .run(profile.profileUrl, JSON.stringify(profile), now, uid);

      if (this.config.demoMode && this.contextClient.consumeDemoCredits) {
        this.contextClient.consumeDemoCredits(uid, DEFAULT_DEMO_RESCAN_CREDITS);
      }
      this.contextClient.invalidateUsage(uid);
      const usage = await this.contextClient.getUsage(uid, { forceRefresh: true });

      return { profile, usage };
    } finally {
      this.activeScans.delete(uid);
    }
  }

  private async scrapeAndBuildProfile(
    uid: string,
    normalizedUrl: string
  ): Promise<BuilderProfileDTO> {
    const scraped = await this.contextClient.scrape(uid, {
      url: normalizedUrl,
      markdown: true,
      json: true,
    });
    const parsed = new URL(normalizedUrl);
    const segs = parsed.pathname.split('/').filter(Boolean);
    const fallbackHandle =
      segs[0] || parsed.hostname.replace(/^www\./, '').split('.')[0] || 'builder';

    const skills =
      Array.isArray(scraped.json.skills) && scraped.json.skills.length > 0
        ? scraped.json.skills.slice(0, 12)
        : ['TypeScript', 'React', 'Node.js', 'AI Agents'];
    const domains =
      Array.isArray(scraped.json.domains) && scraped.json.domains.length > 0
        ? scraped.json.domains.slice(0, 8)
        : ['Developer Tools', 'Applied AI', 'Open Source'];
    const projects =
      Array.isArray(scraped.json.projects) && scraped.json.projects.length > 0
        ? scraped.json.projects.slice(0, 8)
        : [`${fallbackHandle}/flagship-project`];

    return {
      profileUrl: normalizedUrl,
      handle: scraped.json.handle || fallbackHandle,
      bio:
        scraped.json.bio ||
        `Software builder working with ${skills.slice(0, 3).join(', ')}.`,
      skills,
      domains,
      projects,
      scannedAt: new Date().toISOString(),
    };
  }

  private buildDiscoveryQueries(
    profile: BuilderProfileDTO | null,
    preferences: PreferencesDTO,
    isRefresh: boolean
  ): string[] {
    const skillsPart = (profile?.skills ?? ['TypeScript', 'AI']).slice(0, 3).join(' ');
    const typesPart = preferences.opportunityTypes.join(' ');
    const stagePart = formatStageLabel(preferences.builderStage);

    if (this.config.demoMode) {
      return [
        isRefresh
          ? `refresh open ${typesPart} ${skillsPart} ${preferences.region}`
          : `open ${typesPart} ${skillsPart} ${stagePart} ${preferences.region}`,
      ];
    }

    // Live mode: targeted queries per selected category (max 3 queries to stay credit-efficient)
    const cats = preferences.opportunityTypes.slice(0, 3);
    return cats.map(
      (cat) =>
        `open ${cat} applications 2026 software builders ${skillsPart} ${preferences.region}`
    );
  }

  private async scrapeAndVerifyCandidates(
    uid: string,
    candidates: Array<{ url: string; canonicalUrl: string }>,
    profile: BuilderProfileDTO | null,
    preferences: PreferencesDTO
  ): Promise<{ verified: ScoredCandidate[]; filteredExpiredCount: number }> {
    let filteredExpiredCount = 0;
    let fastEligibilityCalls = 0;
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

      // Optional fast eligibility check ONLY when explicitly ambiguous (capped at 2 per scan)
      let eligibilityNote: string | null = null;
      if (j.eligibilityAmbiguous && fastEligibilityCalls < MAX_FAST_ELIGIBILITY_CHECKS) {
        fastEligibilityCalls += 1;
        try {
          const ans = await this.contextClient.answers(uid, {
            query: `Is a ${formatStageLabel(preferences.builderStage)} builder in ${preferences.region} eligible?`,
            urls: [gate.normalizedUrl],
            mode: 'fast',
          });
          eligibilityNote = ans.answer;
        } catch {
          eligibilityNote = null;
        }
      }

      const category = inferCategory(j.category, `${j.title ?? ''}\n${scraped.markdown}`);
      const domain = extractNormalizedDomain(gate.normalizedUrl);
      const organization = j.organization || domain;

      // Resolve brand through global 30-day brand_cache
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
        eligibilityNote,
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
    eligibilityNote: string | null;
  }): ScoredCandidate {
    const j = params.scraped.json;
    const userSkills = new Set((params.profile?.skills ?? []).map((s) => s.toLowerCase()));
    const userDomains = new Set((params.profile?.domains ?? []).map((d) => d.toLowerCase()));

    const oppSkills = j.skills ?? [];
    const oppDomains = j.domains ?? [];

    const matchedSkills = oppSkills.filter((s) => userSkills.has(s.toLowerCase()));
    const matchedDomains = oppDomains.filter((d) => userDomains.has(d.toLowerCase()));

    let score = 74;
    if (params.preferences.opportunityTypes.includes(params.category)) {
      score += 8;
    }
    score += Math.min(10, matchedSkills.length * 4);
    score += Math.min(6, matchedDomains.length * 3);
    if ((j.valueUsd ?? 0) >= 20_000) score += 2;
    const matchScore = Math.max(70, Math.min(98, score));

    const highlightSkill = matchedSkills[0] || oppSkills[0] || params.profile?.skills[0] || 'your stack';
    const highlightDomain = matchedDomains[0] || oppDomains[0] || 'open software';
    const whyItFits = `Matches your ${highlightSkill} background and ${highlightDomain} focus as a ${formatStageLabel(params.preferences.builderStage)} builder.`;

    const locationDetail =
      j.locationRequirement || `${params.preferences.region} eligible`;
    const locationMet =
      locationDetail.toLowerCase().includes('global') ||
      locationDetail.toLowerCase().includes('remote') ||
      locationDetail.toLowerCase().includes(params.preferences.region.toLowerCase());

    const stageDetail =
      j.stageRequirement || `Open to ${formatStageLabel(params.preferences.builderStage)} builders`;
    const stageMet =
      stageDetail.toLowerCase().includes('all') ||
      stageDetail.toLowerCase().includes('solo') ||
      stageDetail.toLowerCase().includes(formatStageLabel(params.preferences.builderStage).toLowerCase().split(' ')[0]);

    const eligibilityChecks: EligibilityCheckDTO[] = [
      {
        label: 'Location',
        status: locationMet ? 'met' : 'check',
        detail: params.eligibilityNote || locationDetail,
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
      const id = `opp_${crypto.createHash('sha256').update(`${uid}:${item.canonicalUrl}`).digest('hex').slice(0, 12)}`;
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

  private async ensureDefaultMonitors(
    uid: string,
    profile: BuilderProfileDTO,
    preferences: PreferencesDTO
  ): Promise<void> {
    const existing = await this.contextClient.listMonitors(uid).catch(() => []);
    if (existing.length > 0) return;

    const topSkill = profile.skills[0] || 'TypeScript';
    const defaults = [
      {
        label: `Open Grants · ${topSkill}`,
        target: `open non-dilutive grants ${topSkill} ${preferences.region}`,
      },
      {
        label: 'Global Builder Hackathons',
        target: `upcoming online developer hackathons ${topSkill} 2026`,
      },
      {
        label: 'Indie Fellowships & Bounties',
        target: `open software builder fellowships bounties ${preferences.region}`,
      },
    ];

    for (const d of defaults) {
      try {
        await this.contextClient.createMonitor(uid, {
          label: d.label,
          target: d.target,
          kind: 'default',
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
      const parsed = JSON.parse(profileJson) as BuilderProfileDTO;
      return {
        profileUrl: parsed.profileUrl || profileUrl || '',
        handle: parsed.handle || 'builder',
        bio: parsed.bio || '',
        skills: Array.isArray(parsed.skills) ? parsed.skills : [],
        domains: Array.isArray(parsed.domains) ? parsed.domains : [],
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        scannedAt: parsed.scannedAt || new Date().toISOString(),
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

function safeParseArray<T>(raw: string): T[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}
