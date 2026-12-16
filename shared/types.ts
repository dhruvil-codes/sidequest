import { z } from 'zod/v3';

export const OPPORTUNITY_CATEGORIES = [
  'grant',
  'startup_credits',
  'hackathon',
  'fellowship',
  'bounty',
  'dev_perks',
  'travel_grant',
] as const;

export type OpportunityCategory = (typeof OPPORTUNITY_CATEGORIES)[number];

export const BUILDER_STAGES = [
  'solo_indie',
  'early_team',
  'student_researcher',
] as const;

export type BuilderStage = (typeof BUILDER_STAGES)[number];

export const APPLICATION_STATUSES = [
  'drafting',
  'submitted',
  'interview',
  'won',
  'archived',
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const REGIONS = [
  'Global / Remote',
  'United States',
  'Europe / UK',
  'Asia-Pacific',
  'Latin America',
  'Canada',
] as const;

export const SOURCE_KINDS = [
  'github',
  'x',
  'linkedin',
  'portfolio',
  'startup',
  'resume',
  'other',
] as const;

export type SourceKind = (typeof SOURCE_KINDS)[number];

export const CATEGORY_QUARTZ_KIND = {
  grant: 'run',
  startup_credits: 'agent',
  hackathon: 'deploy',
  fellowship: 'key',
  bounty: 'model',
  dev_perks: 'agent',
  travel_grant: 'key',
} as const satisfies Record<OpportunityCategory, 'run' | 'agent' | 'deploy' | 'key' | 'model'>;

export type QuartzKind = (typeof CATEGORY_QUARTZ_KIND)[OpportunityCategory];

export type PrepBriefMode = 'fast' | 'ultra';
export const FAST_PREP_CREDIT_COST = 11;
export const ULTRA_PREP_CREDIT_COST = 100;
/** Legacy alias kept = 100 for backwards compatibility */
export const DEEP_PREP_CREDIT_COST = ULTRA_PREP_CREDIT_COST;
export const LOW_CREDIT_WARNING_THRESHOLD = 150;
export const MAX_MONITORS = 8;
export const MAX_PENDING_URLS = 5;
export const CONTEXT_BILLING_URL = 'https://context.dev/dashboard/subscription';

export const MONITOR_CADENCES = ['every_3_days', 'weekly', 'daily'] as const;
export type MonitorCadence = (typeof MONITOR_CADENCES)[number];

export const TELEMETRY_CLIENT_EVENTS = [
  'share_card_exported',
  'upgrade_cta_shown',
  'upgrade_cta_clicked',
] as const;
export type TelemetryClientEvent = (typeof TELEMETRY_CLIENT_EVENTS)[number];

export const SCAN_STEP_LABELS: Record<1 | 2 | 3 | 4, string> = {
  1: 'Reading your public profile and projects...',
  2: 'Scanning live grants, credits, and hackathons...',
  3: 'Verifying open deadlines and eligibility...',
  4: 'Setting up your Context.dev deadline monitors...',
};

export interface UsageDTO {
  creditsRemaining: number;
  creditsLimit: number;
  creditsUsed: number;
  planName: string;
  lowCreditWarning: boolean;
  canRunFastPrep: boolean;
  canRunDeepPrep: boolean;
  upgradeUrl: string;
  cachedAt: string;
}

export interface AccountSummaryDTO {
  uid: string;
  userName: string;
  userEmail: string;
  orgName: string;
  onboarded: boolean;
  needsReconnect: boolean;
}

export interface ProfileSourceDTO {
  url: string;
  kind: SourceKind;
  handle: string;
  title: string;
  summary: string;
  signalCount: number;
  scrapedAt: string;
  status: 'ok' | 'partial' | 'failed';
}

export interface ExtractedStartupDTO {
  id: string;
  name: string;
  role: string;
  oneLiner: string;
  url: string | null;
  sourceUrl: string;
  domains: string[];
}

export interface BuilderProfileDTO {
  profileUrl: string;
  sources: ProfileSourceDTO[];
  startups: ExtractedStartupDTO[];
  handle: string;
  bio: string;
  skills: string[];
  domains: string[];
  projects: string[];
  stage?: BuilderStage;
  scannedAt: string;
}

export interface PreferencesDTO {
  opportunityTypes: OpportunityCategory[];
  builderStage: BuilderStage;
  region: string;
}

export interface BrandDTO {
  domain: string;
  name: string;
  logoUrl: string | null;
  accentColor: string;
  logoSource?: 'logo_link' | 'brand_api' | 'monogram';
}

export interface EligibilityCheckDTO {
  label: string;
  status: 'met' | 'check';
  detail: string;
}

export interface OpportunityCardDTO {
  id: string;
  title: string;
  organization: string;
  domain: string;
  brand: BrandDTO;
  officialUrl: string;
  category: OpportunityCategory;
  valueDisplay: string;
  valueUsd: number;
  deadlineIso: string | null;
  isRolling: boolean;
  daysLeft: number | null;
  matchScore: number;
  whyItFits: string;
  eligibilityPills: string[];
  hasUpdate: boolean;
  changeSummary: string | null;
  saved: boolean;
  hidden: boolean;
  applied: boolean;
  applicationStatus: ApplicationStatus;
  hasPrepBrief: boolean;
  verifiedAt: string;
}

export interface OpportunityDetailDTO extends OpportunityCardDTO {
  summaryBullets: string[];
  eligibilityChecks: EligibilityCheckDTO[];
  changeDetectedAt: string | null;
}

export interface PrepBriefSectionsDTO {
  fitAnalysis: {
    verdict: string;
    strengths: string[];
    gapsToAddress: string[];
  };
  positioningStrategy: {
    angle: string;
    proofPoints: string[];
    differentiator: string;
  };
  applicationOutline: Array<{
    section: string;
    guidance: string;
    draftStarter: string;
  }>;
  submissionChecklist: Array<{
    item: string;
    required: boolean;
  }>;
}

export interface PrepBriefDTO {
  id: string;
  opportunityId: string;
  mode: PrepBriefMode;
  upgradedFromFast?: boolean;
  sections: PrepBriefSectionsDTO;
  markdown: string;
  creditsSpent: number;
  generatedAt: string;
}

export interface MonitorDTO {
  id: string;
  label: string;
  target: string;
  kind: 'default' | 'custom';
  monitorType?: 'search' | 'page';
  active: boolean;
  schedule: MonitorCadence;
  lastRunAt: string | null;
  changesCount: number;
}

export interface ProofPointDTO {
  id: string;
  category: 'project' | 'metric' | 'education' | 'award' | 'stack';
  headline: string;
  detail: string;
  evidenceSource: 'resume' | 'github' | 'portfolio' | 'linkedin' | 'x';
}

export interface ReadinessCheckItemDTO {
  id: string;
  label: string;
  passed: boolean;
  hint: string;
  impactWeight: number;
}

export interface ReadinessGapDTO {
  id: string;
  label: string;
  hint: string;
  impactWeight: number;
}

export interface ReadinessAuditDTO {
  readinessScore: number;
  checks: ReadinessCheckItemDTO[];
  gaps: ReadinessGapDTO[];
  proofPoints: ProofPointDTO[];
  hasResume: boolean;
  computedAt: string;
}

export interface ResumeSummaryDTO {
  fileName: string;
  extension: 'pdf' | 'docx';
  uploadedAt: string;
  wordCount: number;
  backgroundLine: string | null;
  extractedSkills: string[];
  extractedHighlights: string[];
  parseCreditsUsed: number;
}

export interface ResumeAuditDTO {
  fileName: string;
  extension: 'pdf' | 'docx';
  uploadedAt: string;
  wordCount: number;
  readinessScore: number;
  extractedSkills: string[];
  extractedHighlights: string[];
  backgroundLine: string | null;
  proofPoints: ProofPointDTO[];
  readinessChecks: ReadinessCheckItemDTO[];
  parseCreditsUsed: number;
}

export interface ShareCardDTO {
  handle: string;
  matchedCount: number;
  totalMatchedValueUsd: number;
  readinessScore: number;
  topMatchScore: number;
  topMatches: Array<{
    title: string;
    organization: string;
    category: OpportunityCategory;
    valueDisplay: string;
    valueUsd: number;
    matchScore: number;
  }>;
  categoriesBreakdown: WorkspaceGraphCategoryTotalDTO[];
  attributionLine: string;
}

export interface UpgradeNudgeDTO {
  shouldShow: boolean;
  reason: 'low_credits' | 'monitor_limit' | null;
  creditsRemaining: number | null;
  activeMonitors: number;
  maxMonitors: number;
  upgradeUrl: string;
}

export interface BatchPrepRequestDTO {
  opportunityIds?: string[];
  mode?: PrepBriefMode;
}

export type BatchPrepRequest = BatchPrepRequestDTO;

export interface BatchPrepResultItemDTO {
  opportunityId: string;
  title: string;
  status: 'generated' | 'already_prepped' | 'insufficient_credits' | 'failed';
  mode?: PrepBriefMode;
  creditsSpent: number;
  error?: string;
}

export interface BatchPrepResponseDTO {
  mode: PrepBriefMode;
  results: BatchPrepResultItemDTO[];
  totalCreditsSpent: number;
  usage: UsageDTO | null;
}

export type BatchPrepResponse = BatchPrepResponseDTO;

export interface AdminMetricsDTO {
  generatedAt: string;
  accounts: {
    total: number;
    onboarded: number;
    active7d: number;
    active30d: number;
  };
  usage: {
    totalScans: number;
    resumesParsed: number;
    fastPreps: number;
    ultraPreps: number;
    batchPrepsRun: number;
    activeMonitorsTotal: number;
    totalCreditsConsumed: number;
  };
  conversionSignals: {
    shareCardsExported: number;
    upgradeCtaShown: number;
    upgradeCtaClicked: number;
  };
}

export interface ScanStepDTO {
  step: 1 | 2 | 3 | 4;
  label: string;
  state: 'pending' | 'active' | 'done' | 'error';
}

export interface ScanStatusDTO {
  status: 'idle' | 'running' | 'completed' | 'failed';
  step: 0 | 1 | 2 | 3 | 4;
  steps: ScanStepDTO[];
  resultCount: number;
  filteredExpiredCount: number;
  errorMessage: string | null;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    needsReconnect?: boolean;
    lowCredits?: boolean;
    details?: Record<string, unknown>;
  };
}

export interface MeResponseDTO {
  authenticated: boolean;
  demoMode: boolean;
  account: AccountSummaryDTO | null;
  usage: UsageDTO | null;
  logoLinkEnabled?: boolean;
  logoClientIdConfigured?: boolean;
}

export interface OpportunitiesResponseDTO {
  items: OpportunityCardDTO[];
  counts: {
    forYou: number;
    saved: number;
    applied: number;
    hidden: number;
  };
  lastSyncedAt: string | null;
  totalMatchedValueUsd: number;
  usage: UsageDTO | null;
}

export interface FeedRefreshResponseDTO {
  addedCount: number;
  updatedCount: number;
  filteredExpiredCount: number;
  lastSyncedAt: string;
  usage: UsageDTO;
}

export interface OpportunityDetailResponseDTO {
  opportunity: OpportunityDetailDTO;
  prepBrief: PrepBriefDTO | null;
  usage: UsageDTO | null;
}

export interface PrepBriefResponseDTO {
  prepBrief: PrepBriefDTO;
  usage: UsageDTO;
  cached: boolean;
}

export interface SettingsResponseDTO {
  profile: BuilderProfileDTO | null;
  preferences: PreferencesDTO;
  monitors: MonitorDTO[];
  maxMonitors: number;
  account: AccountSummaryDTO;
  usage: UsageDTO | null;
}

// --- Conversational Workspace, Graph, Timeline & SSE DTOs ---

export interface WorkspaceGraphNodeDTO {
  id: string;
  column: 'source' | 'entity' | 'opportunity';
  entityType?: 'startup' | 'project' | 'skill' | 'domain';
  sourceKind?: SourceKind;
  label: string;
  sublabel?: string;
  kind?: OpportunityCategory;
  quartzKind?: QuartzKind;
  opportunityId?: string;
  url?: string;
  officialUrl?: string;
  valueDisplay?: string;
  valueUsd?: number;
  matchScore?: number;
  daysLeft?: number | null;
  isRolling?: boolean;
  signalCount?: number;
}

export interface WorkspaceGraphEdgeDTO {
  id: string;
  from: string;
  to: string;
  reason: string;
  weight: number;
}

export interface WorkspaceGraphCategoryTotalDTO {
  category: OpportunityCategory;
  quartzKind: QuartzKind;
  count: number;
  valueUsd: number;
  percentage: number;
}

export interface WorkspaceGraphDTO {
  nodes: WorkspaceGraphNodeDTO[];
  edges: WorkspaceGraphEdgeDTO[];
  sources: WorkspaceGraphNodeDTO[];
  entities: WorkspaceGraphNodeDTO[];
  opportunities: WorkspaceGraphNodeDTO[];
  totalsByCategory: WorkspaceGraphCategoryTotalDTO[];
  totalMatchedValueUsd: number;
}

export type DeadlineBucketKey =
  | 'urgent_7d'
  | 'two_weeks_14d'
  | 'thirty_days_30d'
  | 'later'
  | 'rolling';

export interface TimelineTickDTO {
  opportunityId: string;
  title: string;
  organization: string;
  category: OpportunityCategory;
  quartzKind: QuartzKind;
  valueDisplay: string;
  valueUsd: number;
  deadlineIso: string | null;
  daysLeft: number | null;
  isRolling: boolean;
  urgent: boolean;
  bucket: DeadlineBucketKey;
  axisPositionPct: number;
  officialUrl: string;
}

export interface TimelineBucketDTO {
  key: DeadlineBucketKey;
  label: string;
  count: number;
  valueUsd: number;
  opportunityIds: string[];
}

export interface FundingTimelineDTO {
  totalValueUsd: number;
  openCount: number;
  urgentCount: number;
  rollingCount: number;
  byCategory: WorkspaceGraphCategoryTotalDTO[];
  buckets: TimelineBucketDTO[];
  ticks: TimelineTickDTO[];
}

export type WorkspaceScanMode = 'initial' | 'add_sources' | 'rescan';

export type WorkspaceMessageKind =
  | 'user_urls'
  | 'user_prompt'
  | 'scan_result'
  | 'filter_result'
  | 'prep_confirm'
  | 'prep_brief'
  | 'targeted_discovery'
  | 'assistant_note';

export type WorkspaceChatIntent =
  | 'add_links'
  | 'filter'
  | 'deep_prep'
  | 'targeted_discovery'
  | 'explain';

export interface WorkspaceMessageDTO {
  id: string;
  role: 'user' | 'assistant';
  kind: WorkspaceMessageKind;
  intent?: WorkspaceChatIntent;
  text: string;
  payload?: Record<string, unknown>;
  creditsSpent?: number;
  suggestedPrompts?: string[];
  createdAt: string;
}

export type WorkspaceScanEventDTO =
  | {
      type: 'scan_started';
      scanId: string;
      mode: WorkspaceScanMode;
      urls: string[];
      timestamp: string;
    }
  | {
      type: 'step_update';
      step: 1 | 2 | 3 | 4;
      label: string;
      state: 'pending' | 'active' | 'done' | 'error';
      detail?: string;
      traceLine?: string;
      timestamp: string;
    }
  | {
      type: 'profile_ready';
      profile: BuilderProfileDTO;
      timestamp: string;
    }
  | {
      type: 'opportunities_ready';
      opportunities: OpportunityCardDTO[];
      filteredExpiredCount: number;
      totalMatchedValueUsd: number;
      timestamp: string;
    }
  | {
      type: 'graph_ready';
      graph: WorkspaceGraphDTO;
      timeline: FundingTimelineDTO;
      timestamp: string;
    }
  | {
      type: 'scan_complete';
      scan: ScanStatusDTO;
      resultCount: number;
      filteredExpiredCount: number;
      totalMatchedValueUsd: number;
      usage: UsageDTO | null;
      message: WorkspaceMessageDTO | null;
      timestamp: string;
    }
  | {
      type: 'scan_error';
      code: string;
      message: string;
      step: 0 | 1 | 2 | 3 | 4;
      timestamp: string;
    };

export interface PrepareOAuthResponseDTO {
  ok: true;
  urls: string[];
  alreadyAuthenticated: boolean;
  redirectTo: string;
}

export interface WorkspaceStateResponseDTO {
  account: AccountSummaryDTO;
  profile: BuilderProfileDTO | null;
  preferences: PreferencesDTO;
  pendingUrls: string[];
  opportunities: OpportunityCardDTO[];
  counts: {
    forYou: number;
    saved: number;
    applied: number;
    hidden: number;
  };
  totalMatchedValueUsd: number;
  graph: WorkspaceGraphDTO;
  timeline: FundingTimelineDTO;
  messages: WorkspaceMessageDTO[];
  suggestedPrompts: string[];
  scan: ScanStatusDTO;
  monitors: MonitorDTO[];
  maxMonitors: number;
  lastSyncedAt: string | null;
  usage: UsageDTO | null;
  resumeAudit: ResumeAuditDTO | null;
  resumeSummary: ResumeSummaryDTO | null;
  readinessAudit: ReadinessAuditDTO;
  shareCard: ShareCardDTO;
  upgradeNudge: UpgradeNudgeDTO;
  logoLinkEnabled: boolean;
  logoClientIdConfigured: boolean;
}

export interface ResumeUploadResponseDTO {
  resumeAudit: ResumeAuditDTO;
  resumeSummary: ResumeSummaryDTO;
  readinessAudit: ReadinessAuditDTO;
  workspace: WorkspaceStateResponseDTO;
  usage: UsageDTO | null;
}

export interface WorkspaceChatFilterDTO {
  categories?: OpportunityCategory[];
  maxDaysLeft?: number | null;
  rollingOnly?: boolean;
  nonDilutiveOnly?: boolean;
  searchTerms?: string[];
  matchedOpportunityIds: string[];
  highlightedNodeIds: string[];
}

export interface WorkspaceChatResponseDTO {
  intent: WorkspaceChatIntent;
  userMessage: WorkspaceMessageDTO;
  assistantMessage: WorkspaceMessageDTO;
  creditsCost: number;
  creditsSpent: number;
  requiresConfirmation: boolean;
  confirmAction?: {
    type: 'deep_prep';
    mode?: PrepBriefMode;
    opportunityId: string;
    opportunityTitle: string;
    creditsCost: number;
    canAfford: boolean;
  };
  filter?: WorkspaceChatFilterDTO;
  prepBrief?: PrepBriefDTO;
  addedOpportunityIds?: string[];
  profile: BuilderProfileDTO | null;
  opportunities: OpportunityCardDTO[];
  graph: WorkspaceGraphDTO;
  timeline: FundingTimelineDTO;
  suggestedPrompts: string[];
  usage: UsageDTO | null;
}

// --- Zod Schemas ---

export const OpportunityCategorySchema = z.enum(OPPORTUNITY_CATEGORIES);
export const BuilderStageSchema = z.enum(BUILDER_STAGES);
export const ApplicationStatusSchema = z.enum(APPLICATION_STATUSES);
export const PrepBriefModeSchema = z.enum(['fast', 'ultra']);
export const MonitorCadenceSchema = z.enum(MONITOR_CADENCES);
export const TelemetryClientEventSchema = z.enum(TELEMETRY_CLIENT_EVENTS);

export const SetupScanRequestSchema = z.object({
  profileUrl: z.string().trim().min(1, 'Profile URL is required').max(500),
  opportunityTypes: z
    .array(OpportunityCategorySchema)
    .min(1, 'Select at least one opportunity type'),
  builderStage: BuilderStageSchema,
  region: z.string().trim().min(1, 'Region is required').max(120),
  wait: z.boolean().optional(),
});

export type SetupScanRequest = z.infer<typeof SetupScanRequestSchema>;

export const FeedQuerySchema = z.object({
  tab: z.enum(['for_you', 'saved', 'applied']).default('for_you'),
  category: z.enum(['all', ...OPPORTUNITY_CATEGORIES]).default('all'),
  sort: z.enum(['best_match', 'closing_soon']).optional(),
});

export const UpdateOpportunityRequestSchema = z
  .object({
    saved: z.boolean().optional(),
    hidden: z.boolean().optional(),
    applied: z.boolean().optional(),
    applicationStatus: ApplicationStatusSchema.optional(),
  })
  .refine(
    (v) =>
      v.saved !== undefined ||
      v.hidden !== undefined ||
      v.applied !== undefined ||
      v.applicationStatus !== undefined,
    { message: 'At least one field must be provided' }
  );

export type UpdateOpportunityRequest = z.infer<typeof UpdateOpportunityRequestSchema>;

export const PrepBriefRequestSchema = z.object({
  mode: PrepBriefModeSchema.optional().default('fast'),
  regenerate: z.boolean().optional().default(false),
});

export const BatchPrepRequestSchema = z.object({
  opportunityIds: z.array(z.string().trim().min(1).max(64)).max(3).optional(),
  mode: PrepBriefModeSchema.optional().default('fast'),
});

export const PrepBriefSectionsSchema = z.object({
  fitAnalysis: z.object({
    verdict: z.string().min(1),
    strengths: z.array(z.string().min(1)).min(1),
    gapsToAddress: z.array(z.string().min(1)),
  }),
  positioningStrategy: z.object({
    angle: z.string().min(1),
    proofPoints: z.array(z.string().min(1)).min(1),
    differentiator: z.string().min(1),
  }),
  applicationOutline: z
    .array(
      z.object({
        section: z.string().min(1),
        guidance: z.string().min(1),
        draftStarter: z.string().min(1),
      })
    )
    .min(1),
  submissionChecklist: z
    .array(
      z.object({
        item: z.string().min(1),
        required: z.boolean(),
      })
    )
    .min(1),
});

export const UpdateProfileRequestSchema = z.object({
  skills: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  domains: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  projects: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  opportunityTypes: z.array(OpportunityCategorySchema).min(1).optional(),
  builderStage: BuilderStageSchema.optional(),
  region: z.string().trim().min(1).max(120).optional(),
});

export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequestSchema>;

export const RescanProfileRequestSchema = z.object({
  profileUrl: z.string().trim().min(1).max(500).optional(),
});

export const CreateMonitorRequestSchema = z.object({
  url: z.string().trim().min(1, 'Watchlist URL is required').max(500),
  label: z.string().trim().max(100).optional(),
  schedule: MonitorCadenceSchema.optional().default('weekly'),
  opportunityId: z.string().trim().min(1).max(64).optional(),
});

export const WatchOpportunityRequestSchema = z.object({
  schedule: MonitorCadenceSchema.optional().default('weekly'),
});

export const UpdateMonitorRequestSchema = z.object({
  active: z.boolean(),
});

export const DemoCreditsRequestSchema = z.object({
  creditsRemaining: z.number().int().min(0).max(100_000),
});

export const ResumeUploadRequestSchema = z.object({
  fileName: z.string().trim().min(1, 'File name is required').max(200),
  contentBase64: z.string().min(1, 'Resume file content is required'),
  extension: z.enum(['pdf', 'docx']).optional(),
});

export const TelemetryEventRequestSchema = z.object({
  eventType: TelemetryClientEventSchema,
});

export const SourceKindSchema = z.enum(SOURCE_KINDS);
export const WorkspaceScanModeSchema = z.enum(['initial', 'add_sources', 'rescan']);

export const PrepareOAuthRequestSchema = z.object({
  urls: z
    .array(z.string().trim().min(1, 'URL cannot be empty').max(500))
    .min(1, 'Enter at least one profile or portfolio URL')
    .max(MAX_PENDING_URLS, `You can submit up to ${MAX_PENDING_URLS} URLs at once`),
});

export type PrepareOAuthRequest = z.infer<typeof PrepareOAuthRequestSchema>;

export const WorkspaceScanRequestSchema = z.object({
  urls: z
    .array(z.string().trim().min(1, 'URL cannot be empty').max(500))
    .max(MAX_PENDING_URLS, `You can scan up to ${MAX_PENDING_URLS} URLs at once`)
    .optional(),
  mode: WorkspaceScanModeSchema.optional().default('initial'),
  wait: z.boolean().optional(),
});

export type WorkspaceScanRequest = z.infer<typeof WorkspaceScanRequestSchema>;

export const WorkspaceChatRequestSchema = z.object({
  message: z.string().trim().min(1, 'Message cannot be empty').max(2000),
  opportunityId: z.string().trim().min(1).max(64).optional(),
  confirmPaidAction: z.boolean().optional().default(false),
  mode: PrepBriefModeSchema.optional(),
});

export type WorkspaceChatRequest = z.infer<typeof WorkspaceChatRequestSchema>;

// --- Pure Shared Helpers ---

const BARE_HOST_SHORTHAND_RE = /^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.[a-zA-Z]{2,}(?:\/.*)?$/;

/**
 * Classifies a public profile or startup URL into its SourceKind.
 */
export function classifySourceKind(rawUrl: string): SourceKind {
  if (rawUrl.startsWith('resume://')) {
    return 'resume';
  }
  try {
    const normalized = normalizeProfileUrl(rawUrl);
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'github.com' || host.endsWith('.github.io')) {
      return host === 'github.com' ? 'github' : 'portfolio';
    }
    if (host === 'x.com' || host === 'twitter.com' || host === 'mobile.twitter.com') {
      return 'x';
    }
    if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
      return 'linkedin';
    }
    if (
      host.endsWith('.ai') ||
      host.endsWith('.io') ||
      host.endsWith('.app') ||
      host.endsWith('.co') ||
      host.endsWith('.so') ||
      host.includes('labs') ||
      host.includes('hq')
    ) {
      return 'startup';
    }
    if (
      host.endsWith('.dev') ||
      host.endsWith('.me') ||
      host.endsWith('.site') ||
      host.endsWith('.xyz') ||
      host.endsWith('.com') ||
      host.endsWith('.org')
    ) {
      return 'portfolio';
    }
    return 'other';
  } catch {
    return 'other';
  }
}

/**
 * Normalizes bare domain shorthand like `github.com/maya-chen` to `https://github.com/maya-chen`.
 * Does NOT auto-upgrade explicit `http://` or other schemes so callers can reject insecure URLs cleanly.
 */
export function normalizeProfileUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return trimmed;
  }
  if (BARE_HOST_SHORTHAND_RE.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

/**
 * Computes UTC days remaining until a deadline ISO date string (`YYYY-MM-DD` or ISO timestamp).
 */
export function computeDaysLeft(deadlineIso: string | null, nowUtc: Date = new Date()): number | null {
  if (!deadlineIso) return null;
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(deadlineIso);
  let targetMs: number;
  if (dateOnlyMatch) {
    const [, y, m, d] = dateOnlyMatch;
    targetMs = Date.UTC(Number(y), Number(m) - 1, Number(d), 23, 59, 59, 999);
  } else {
    targetMs = Date.parse(deadlineIso);
  }
  if (Number.isNaN(targetMs)) return null;
  const todayStartUtc = Date.UTC(
    nowUtc.getUTCFullYear(),
    nowUtc.getUTCMonth(),
    nowUtc.getUTCDate()
  );
  const targetDayStartUtc = Date.UTC(
    new Date(targetMs).getUTCFullYear(),
    new Date(targetMs).getUTCMonth(),
    new Date(targetMs).getUTCDate()
  );
  return Math.round((targetDayStartUtc - todayStartUtc) / 86_400_000);
}

/**
 * Formats a structured Prep Brief into clean Markdown for 1-click clipboard export.
 */
export function formatPrepBriefMarkdown(
  title: string,
  organization: string,
  sections: PrepBriefSectionsDTO
): string {
  const lines: string[] = [
    `# Deep Prep Brief: ${title}`,
    `**Organization:** ${organization}`,
    '',
    '## 1. Fit Analysis',
    sections.fitAnalysis.verdict,
    '',
    '### Strengths',
    ...sections.fitAnalysis.strengths.map((s) => `- ${s}`),
  ];

  if (sections.fitAnalysis.gapsToAddress.length > 0) {
    lines.push('', '### Gaps to Address');
    lines.push(...sections.fitAnalysis.gapsToAddress.map((g) => `- ${g}`));
  }

  lines.push(
    '',
    '## 2. Positioning Strategy',
    `**Core Angle:** ${sections.positioningStrategy.angle}`,
    '',
    `**Key Differentiator:** ${sections.positioningStrategy.differentiator}`,
    '',
    '### Proof Points',
    ...sections.positioningStrategy.proofPoints.map((p) => `- ${p}`),
    '',
    '## 3. Application Outline'
  );

  for (const item of sections.applicationOutline) {
    lines.push('', `### ${item.section}`, `**Guidance:** ${item.guidance}`, '', `> ${item.draftStarter}`);
  }

  lines.push('', '## 4. Submission Checklist');
  for (const check of sections.submissionChecklist) {
    const tag = check.required ? ' *(Required)*' : ' *(Optional)*';
    lines.push(`- [ ] ${check.item}${tag}`);
  }

  return lines.join('\n');
}

export function buildUsageDTO(params: {
  creditsRemaining: number;
  creditsLimit: number;
  creditsUsed?: number;
  planName: string;
  cachedAt: string;
}): UsageDTO {
  const creditsRemaining = Math.max(0, Math.round(params.creditsRemaining));
  const creditsLimit = Math.max(1, Math.round(params.creditsLimit));
  const creditsUsed =
    params.creditsUsed !== undefined
      ? Math.max(0, Math.round(params.creditsUsed))
      : Math.max(0, creditsLimit - creditsRemaining);
  return {
    creditsRemaining,
    creditsLimit,
    creditsUsed,
    planName: params.planName,
    lowCreditWarning: creditsRemaining < LOW_CREDIT_WARNING_THRESHOLD,
    canRunFastPrep: creditsRemaining >= FAST_PREP_CREDIT_COST,
    canRunDeepPrep: creditsRemaining >= ULTRA_PREP_CREDIT_COST,
    upgradeUrl: CONTEXT_BILLING_URL,
    cachedAt: params.cachedAt,
  };
}
