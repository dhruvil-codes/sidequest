import { z } from 'zod';

export const OPPORTUNITY_CATEGORIES = [
  'grant',
  'startup_credits',
  'hackathon',
  'fellowship',
  'bounty',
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

export const DEEP_PREP_CREDIT_COST = 100;
export const LOW_CREDIT_WARNING_THRESHOLD = 150;
export const MAX_MONITORS = 6;
export const CONTEXT_BILLING_URL = 'https://www.context.dev/settings/billing';

export const SCAN_STEP_LABELS: Record<1 | 2 | 3 | 4, string> = {
  1: 'Reading your public profile and projects...',
  2: 'Scanning live grants, credits, and hackathons...',
  3: 'Verifying open deadlines and eligibility...',
  4: 'Setting up your daily Context.dev monitors...',
};

export interface UsageDTO {
  creditsRemaining: number;
  creditsLimit: number;
  creditsUsed: number;
  planName: string;
  lowCreditWarning: boolean;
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

export interface BuilderProfileDTO {
  profileUrl: string;
  handle: string;
  bio: string;
  skills: string[];
  domains: string[];
  projects: string[];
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
  active: boolean;
  schedule: 'daily';
  lastRunAt: string | null;
  changesCount: number;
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

// --- Zod Schemas ---

export const OpportunityCategorySchema = z.enum(OPPORTUNITY_CATEGORIES);
export const BuilderStageSchema = z.enum(BUILDER_STAGES);
export const ApplicationStatusSchema = z.enum(APPLICATION_STATUSES);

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
  regenerate: z.boolean().optional().default(false),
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
});

export const UpdateMonitorRequestSchema = z.object({
  active: z.boolean(),
});

export const DemoCreditsRequestSchema = z.object({
  creditsRemaining: z.number().int().min(0).max(100_000),
});

// --- Pure Shared Helpers ---

const BARE_HOST_SHORTHAND_RE = /^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.[a-zA-Z]{2,}(?:\/.*)?$/;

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
 * Formats a structured Deep Prep Brief into clean Markdown for 1-click clipboard export.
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
    canRunDeepPrep: creditsRemaining >= DEEP_PREP_CREDIT_COST,
    upgradeUrl: CONTEXT_BILLING_URL,
    cachedAt: params.cachedAt,
  };
}
