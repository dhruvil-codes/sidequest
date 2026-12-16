import crypto from 'node:crypto';
import {
  FAST_PREP_CREDIT_COST,
  formatPrepBriefMarkdown,
  PrepBriefSectionsSchema,
  ULTRA_PREP_CREDIT_COST,
  type BatchPrepRequestDTO,
  type BatchPrepResponseDTO,
  type BatchPrepResultItemDTO,
  type PrepBriefDTO,
  type PrepBriefMode,
  type PrepBriefResponseDTO,
  type PrepBriefSectionsDTO,
  type UsageDTO,
} from '../../shared/types.js';
import type { AppConfig } from '../config.js';
import type { ContextDevClient } from '../context/client.js';
import type { OpportunityRow, PrepBriefRow, SidequestDatabase } from '../db/database.js';
import { AppError, LowCreditsError } from '../security/middleware.js';

/**
 * Context.dev v1 POST /v1/web/answers `json_format` MUST be an example object,
 * NOT a JSON Schema (no `type`/`properties`/`required` meta-keys).
 */
export const PREP_BRIEF_JSON_FORMAT_EXAMPLE: Record<string, unknown> = {
  fitAnalysis: {
    verdict: 'One-sentence fit assessment tailored to the builder and opportunity.',
    strengths: ['Concrete technical strength aligned with program criteria.'],
    gapsToAddress: ['Specific gap to tighten before submitting.'],
  },
  positioningStrategy: {
    angle: 'Core positioning narrative connecting shipped work to sponsor goals.',
    proofPoints: ['Verifiable project, metric, or public demo link to cite.'],
    differentiator: 'What separates this submission from generic applicants.',
  },
  applicationOutline: [
    {
      section: '1. Problem & Live Proof',
      guidance: 'How to frame this section concisely.',
      draftStarter: 'Editable opening draft paragraph citing real proof points.',
    },
  ],
  submissionChecklist: [
    {
      item: 'Concrete action item before submitting.',
      required: true,
    },
  ],
};

export function getPrepCreditCost(mode: PrepBriefMode): number {
  return mode === 'ultra' ? ULTRA_PREP_CREDIT_COST : FAST_PREP_CREDIT_COST;
}

export class PrepService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: SidequestDatabase,
    private readonly contextClient: ContextDevClient
  ) {}

  getPersistedBrief(uid: string, opp: OpportunityRow): PrepBriefDTO | null {
    const row = this.database.db
      .prepare('SELECT * FROM prep_briefs WHERE opportunity_id = ? AND uid = ?')
      .get(opp.id, uid) as PrepBriefRow | undefined;

    if (!row) return null;
    const sections = JSON.parse(row.brief_json) as PrepBriefSectionsDTO;
    const mode: PrepBriefMode = row.mode === 'fast' ? 'fast' : 'ultra';
    return {
      id: row.id,
      opportunityId: row.opportunity_id,
      mode,
      ...(row.upgraded_from_fast === 1 ? { upgradedFromFast: true } : {}),
      sections,
      markdown: formatPrepBriefMarkdown(opp.title, opp.organization, sections),
      creditsSpent: row.credits_spent,
      generatedAt: new Date(row.generated_at).toISOString(),
    };
  }

  async generateOrGetBrief(
    uid: string,
    opportunityId: string,
    options: { mode?: PrepBriefMode; regenerate?: boolean } = {}
  ): Promise<PrepBriefResponseDTO> {
    const requestedMode: PrepBriefMode = options.mode ?? 'fast';
    const opp = this.database.db
      .prepare('SELECT * FROM opportunities WHERE id = ? AND uid = ?')
      .get(opportunityId, uid) as OpportunityRow | undefined;

    if (!opp) {
      throw new AppError(404, 'NOT_FOUND', 'Opportunity not found.');
    }

    const existing = this.getPersistedBrief(uid, opp);

    // 1. Serve persisted brief from SQLite without spending credits unless regenerating or upgrading fast -> ultra
    if (!options.regenerate && existing) {
      const alreadySatisfies =
        requestedMode === 'fast' || existing.mode === 'ultra';
      if (alreadySatisfies) {
        const usage = await this.contextClient.getUsage(uid);
        return {
          prepBrief: existing,
          usage,
          cached: true,
        };
      }
    }

    // 2. Enforce credit guard before running fast (11 cr) or ultra (100 cr) brief
    const creditCost = getPrepCreditCost(requestedMode);
    const currentUsage = await this.contextClient.getUsage(uid, { forceRefresh: true });
    if (currentUsage.creditsRemaining < creditCost) {
      throw new LowCreditsError(currentUsage.creditsRemaining, creditCost);
    }

    // 3. In fast mode, run a 1-cr fresh markdown scrape so the 10-cr fast answer has up-to-date portal text
    let freshPortalExcerpt = '';
    if (requestedMode === 'fast') {
      try {
        const scraped = await this.contextClient.scrape(uid, {
          url: opp.official_url,
          markdown: true,
          json: false,
        });
        freshPortalExcerpt = (scraped.markdown || '').replace(/\s+/g, ' ').trim().slice(0, 450);
      } catch {
        freshPortalExcerpt = '';
      }
    }

    // 4. Build concise task prompt (<= 2000 chars) injecting top 5 proof points
    const account = this.database.getAccount(uid);
    const resumeAudit = this.database.getResumeAudit(uid);
    const topProofPoints = (resumeAudit?.proofPoints ?? [])
      .slice(0, 5)
      .map((p) => `${p.headline}: ${p.detail}`)
      .join(' | ');

    let compactProfile = '';
    if (account?.profile_json) {
      try {
        const parsed = JSON.parse(account.profile_json) as {
          handle?: string;
          bio?: string;
          skills?: string[];
          projects?: string[];
          startups?: Array<{ name: string; oneLiner?: string }>;
        };
        compactProfile = [
          parsed.handle ? `Builder: ${parsed.handle}` : '',
          parsed.skills?.length ? `Skills: ${parsed.skills.slice(0, 8).join(', ')}` : '',
          parsed.projects?.length ? `Projects: ${parsed.projects.slice(0, 4).join(', ')}` : '',
          parsed.startups?.length
            ? `Ventures: ${parsed.startups.map((s) => `${s.name} (${s.oneLiner || ''})`).slice(0, 2).join('; ')}`
            : '',
        ]
          .filter(Boolean)
          .join('. ');
      } catch {
        compactProfile = '';
      }
    }

    const modeGuidance =
      requestedMode === 'ultra'
        ? 'Perform deep multi-source research across sponsor criteria, past winners, and rubric details. Produce an end-to-end tailored application draft incorporating the builder proof points.'
        : 'Produce a crisp, practical prep brief grounded in the official call page and builder proof points.';

    const task = [
      `Prepare a tailored ${requestedMode === 'ultra' ? 'Ultra Deep Research' : 'Fast'} Prep Brief for "${opp.title}" by ${opp.organization} (${opp.value_display}).`,
      modeGuidance,
      compactProfile ? `Profile: ${compactProfile}` : '',
      topProofPoints ? `Proof points: ${topProofPoints}` : '',
      freshPortalExcerpt ? `Portal notes: ${freshPortalExcerpt}` : '',
      'Return structured JSON matching the example with fitAnalysis, positioningStrategy, applicationOutline, and submissionChecklist.',
    ]
      .filter(Boolean)
      .join('\n')
      .slice(0, 2000);

    const result = await this.contextClient.answers(uid, {
      task,
      sources: [opp.official_url],
      mode: requestedMode,
      jsonFormatExample: PREP_BRIEF_JSON_FORMAT_EXAMPLE,
    });

    const sections = normalizePrepSections(result.structured, opp);
    const now = Date.now();
    const upgradedFromFast = Boolean(existing && existing.mode === 'fast' && requestedMode === 'ultra');
    const totalCreditsRecorded = upgradedFromFast
      ? existing!.creditsSpent + creditCost
      : creditCost;
    const id = existing?.id ?? `brief_${crypto.randomBytes(8).toString('hex')}`;

    this.database.db
      .prepare(
        `INSERT INTO prep_briefs (
           id, opportunity_id, uid, mode, upgraded_from_fast, brief_json, credits_spent, generated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(opportunity_id) DO UPDATE SET
           mode = excluded.mode,
           upgraded_from_fast = excluded.upgraded_from_fast,
           brief_json = excluded.brief_json,
           credits_spent = excluded.credits_spent,
           generated_at = excluded.generated_at`
      )
      .run(
        id,
        opp.id,
        uid,
        requestedMode,
        upgradedFromFast ? 1 : 0,
        JSON.stringify(sections),
        totalCreditsRecorded,
        now
      );

    if (this.config.demoMode && this.contextClient.consumeDemoCredits) {
      this.contextClient.consumeDemoCredits(uid, creditCost);
    }

    this.database.recordTelemetryEvent(
      requestedMode === 'ultra' ? 'prep_brief_ultra' : 'prep_brief_fast',
      creditCost,
      now
    );

    // Invalidate usage cache immediately so navbar credit pill reflects exact post-brief balance
    this.contextClient.invalidateUsage(uid);
    const updatedUsage = await this.contextClient.getUsage(uid, { forceRefresh: true });

    const saved = this.getPersistedBrief(uid, opp)!;
    return {
      prepBrief: saved,
      usage: updatedUsage,
      cached: false,
    };
  }

  /**
   * Sequentially generates Prep Briefs for up to 3 opportunities (respecting Context.dev Free's 2-concurrent limit).
   * Skips already-prepped targets at 0 credits and validates total required credits upfront.
   */
  async runBatchPrep(
    uid: string,
    input: BatchPrepRequestDTO = {}
  ): Promise<BatchPrepResponseDTO> {
    const mode: PrepBriefMode = input.mode ?? 'fast';
    const unitCost = getPrepCreditCost(mode);

    let targets: OpportunityRow[];
    if (input.opportunityIds && input.opportunityIds.length > 0) {
      const uniqueIds = Array.from(new Set(input.opportunityIds)).slice(0, 3);
      targets = [];
      for (const oppId of uniqueIds) {
        const row = this.database.db
          .prepare('SELECT * FROM opportunities WHERE id = ? AND uid = ?')
          .get(oppId, uid) as OpportunityRow | undefined;
        if (row) targets.push(row);
      }
    } else {
      const allOpen = this.database.db
        .prepare(
          'SELECT * FROM opportunities WHERE uid = ? AND hidden = 0 ORDER BY match_score DESC, updated_at DESC'
        )
        .all(uid) as unknown as OpportunityRow[];

      const unprepped = allOpen.filter((row) => {
        const brief = this.getPersistedBrief(uid, row);
        if (!brief) return true;
        return mode === 'ultra' && brief.mode === 'fast';
      });
      targets = (unprepped.length > 0 ? unprepped : allOpen).slice(0, 3);
    }

    if (targets.length === 0) {
      const usage = await this.contextClient.getUsage(uid);
      return {
        mode,
        results: [],
        totalCreditsSpent: 0,
        usage,
      };
    }

    // Count how many targets actually need generation vs are already cached for this mode
    const needsGeneration = targets.map((row) => {
      const existing = this.getPersistedBrief(uid, row);
      if (!existing) return true;
      return mode === 'ultra' && existing.mode === 'fast';
    });

    const generateCount = needsGeneration.filter(Boolean).length;
    const totalRequired = generateCount * unitCost;

    if (totalRequired > 0) {
      const currentUsage = await this.contextClient.getUsage(uid, { forceRefresh: true });
      if (currentUsage.creditsRemaining < totalRequired) {
        throw new LowCreditsError(currentUsage.creditsRemaining, totalRequired);
      }
    }

    const results: BatchPrepResultItemDTO[] = [];
    let totalCreditsSpent = 0;
    let latestUsage: UsageDTO | null = null;

    // Run sequentially to respect Context.dev concurrency caps and track exact per-item outcome
    for (let i = 0; i < targets.length; i += 1) {
      const row = targets[i];
      if (!needsGeneration[i]) {
        const existing = this.getPersistedBrief(uid, row);
        results.push({
          opportunityId: row.id,
          title: row.title,
          status: 'already_prepped',
          mode: existing?.mode ?? mode,
          creditsSpent: 0,
        });
        continue;
      }

      try {
        const res = await this.generateOrGetBrief(uid, row.id, { mode });
        const spent = res.cached ? 0 : unitCost;
        totalCreditsSpent += spent;
        latestUsage = res.usage;
        results.push({
          opportunityId: row.id,
          title: row.title,
          status: res.cached ? 'already_prepped' : 'generated',
          mode: res.prepBrief.mode,
          creditsSpent: spent,
        });
      } catch (err) {
        if (err instanceof LowCreditsError) {
          results.push({
            opportunityId: row.id,
            title: row.title,
            status: 'insufficient_credits',
            mode,
            creditsSpent: 0,
            error: err.message,
          });
        } else {
          results.push({
            opportunityId: row.id,
            title: row.title,
            status: 'failed',
            mode,
            creditsSpent: 0,
            error: err instanceof Error ? err.message : 'Failed to generate prep brief.',
          });
        }
      }
    }

    if (!latestUsage) {
      latestUsage = await this.contextClient.getUsage(uid, { forceRefresh: true }).catch(() => null);
    }

    if (totalCreditsSpent > 0) {
      this.database.recordTelemetryEvent('batch_prep_run', totalCreditsSpent);
    }

    return {
      mode,
      results,
      totalCreditsSpent,
      usage: latestUsage,
    };
  }
}

function normalizePrepSections(
  raw: unknown,
  opp: OpportunityRow
): PrepBriefSectionsDTO {
  const parsed = PrepBriefSectionsSchema.safeParse(raw);
  if (parsed.success) {
    return parsed.data;
  }

  return {
    fitAnalysis: {
      verdict: `Strong alignment with ${opp.title} (${opp.organization}) based on your public software projects.`,
      strengths: [
        'Public engineering proof points align with technical review criteria.',
        `Scope fits ${opp.value_display} funding expectations.`,
      ],
      gapsToAddress: ['Include concrete usage metrics and a short demo walkthrough.'],
    },
    positioningStrategy: {
      angle: `Lead with working software and concrete milestones tailored to ${opp.organization}.`,
      proofPoints: ['Link directly to your top public repository and live demo.'],
      differentiator: 'Shipped code with measurable deliverables over abstract proposals.',
    },
    applicationOutline: [
      {
        section: '1. Summary & Proof of Work',
        guidance: 'Open with the concrete problem solved and link immediately to your working prototype.',
        draftStarter: `We are building open developer tooling directly aligned with ${opp.title}.`,
      },
      {
        section: '2. Milestones & Delivery Plan',
        guidance: 'List two verifiable deliverables with timelines.',
        draftStarter: 'Milestone 1 delivers core production release; Milestone 2 delivers docs and community templates.',
      },
    ],
    submissionChecklist: [
      { item: 'Confirm official portal deadline in UTC', required: true },
      { item: 'Attach live repository and 90-second demo link', required: true },
    ],
  };
}
