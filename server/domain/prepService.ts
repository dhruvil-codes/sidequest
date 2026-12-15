import crypto from 'node:crypto';
import {
  DEEP_PREP_CREDIT_COST,
  formatPrepBriefMarkdown,
  PrepBriefSectionsSchema,
  type PrepBriefDTO,
  type PrepBriefResponseDTO,
  type PrepBriefSectionsDTO,
} from '../../shared/types.js';
import type { AppConfig } from '../config.js';
import type { ContextDevClient } from '../context/client.js';
import type { OpportunityRow, PrepBriefRow, SidequestDatabase } from '../db/database.js';
import { AppError, LowCreditsError } from '../security/middleware.js';

export const PREP_BRIEF_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  required: [
    'fitAnalysis',
    'positioningStrategy',
    'applicationOutline',
    'submissionChecklist',
  ],
  properties: {
    fitAnalysis: {
      type: 'object',
      required: ['verdict', 'strengths', 'gapsToAddress'],
      properties: {
        verdict: { type: 'string' },
        strengths: { type: 'array', items: { type: 'string' } },
        gapsToAddress: { type: 'array', items: { type: 'string' } },
      },
    },
    positioningStrategy: {
      type: 'object',
      required: ['angle', 'proofPoints', 'differentiator'],
      properties: {
        angle: { type: 'string' },
        proofPoints: { type: 'array', items: { type: 'string' } },
        differentiator: { type: 'string' },
      },
    },
    applicationOutline: {
      type: 'array',
      items: {
        type: 'object',
        required: ['section', 'guidance', 'draftStarter'],
        properties: {
          section: { type: 'string' },
          guidance: { type: 'string' },
          draftStarter: { type: 'string' },
        },
      },
    },
    submissionChecklist: {
      type: 'array',
      items: {
        type: 'object',
        required: ['item', 'required'],
        properties: {
          item: { type: 'string' },
          required: { type: 'boolean' },
        },
      },
    },
  },
};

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
    return {
      id: row.id,
      opportunityId: row.opportunity_id,
      sections,
      markdown: formatPrepBriefMarkdown(opp.title, opp.organization, sections),
      creditsSpent: row.credits_spent,
      generatedAt: new Date(row.generated_at).toISOString(),
    };
  }

  async generateOrGetBrief(
    uid: string,
    opportunityId: string,
    options: { regenerate?: boolean } = {}
  ): Promise<PrepBriefResponseDTO> {
    const opp = this.database.db
      .prepare('SELECT * FROM opportunities WHERE id = ? AND uid = ?')
      .get(opportunityId, uid) as OpportunityRow | undefined;

    if (!opp) {
      throw new AppError(404, 'NOT_FOUND', 'Opportunity not found.');
    }

    // 1. Serve persisted brief from SQLite without spending credits unless regenerating
    if (!options.regenerate) {
      const existing = this.getPersistedBrief(uid, opp);
      if (existing) {
        const usage = await this.contextClient.getUsage(uid);
        return {
          prepBrief: existing,
          usage,
          cached: true,
        };
      }
    }

    // 2. Enforce credit guard before running expensive ~100 credit ultra answer
    const currentUsage = await this.contextClient.getUsage(uid, { forceRefresh: true });
    if (currentUsage.creditsRemaining < DEEP_PREP_CREDIT_COST) {
      throw new LowCreditsError(currentUsage.creditsRemaining, DEEP_PREP_CREDIT_COST);
    }

    // 3. Build personalized prompt from saved builder profile
    const account = this.database.getAccount(uid);
    const profileSummary = account?.profile_json || '{}';
    const query = [
      `Prepare a tailored Deep Prep Brief for "${opp.title}" by ${opp.organization} (${opp.value_display}).`,
      `Builder profile context: ${profileSummary}.`,
      'Return structured JSON with fitAnalysis, positioningStrategy, applicationOutline, and submissionChecklist.',
    ].join('\n');

    const result = await this.contextClient.answers(uid, {
      query,
      urls: [opp.official_url],
      mode: 'ultra',
      jsonFormat: PREP_BRIEF_JSON_SCHEMA,
    });

    const sections = normalizePrepSections(result.structured, opp);
    const now = Date.now();
    const id = `brief_${crypto.randomBytes(8).toString('hex')}`;

    this.database.db
      .prepare(
        `INSERT INTO prep_briefs (id, opportunity_id, uid, brief_json, credits_spent, generated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(opportunity_id) DO UPDATE SET
           brief_json = excluded.brief_json,
           credits_spent = excluded.credits_spent,
           generated_at = excluded.generated_at`
      )
      .run(id, opp.id, uid, JSON.stringify(sections), DEEP_PREP_CREDIT_COST, now);

    if (this.config.demoMode && this.contextClient.consumeDemoCredits) {
      this.contextClient.consumeDemoCredits(uid, DEEP_PREP_CREDIT_COST);
    }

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
