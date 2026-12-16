import crypto from 'node:crypto';
import {
  buildUsageDTO,
  classifySourceKind,
  type MonitorCadence,
  type MonitorDTO,
  type OpportunityCategory,
  type PrepBriefSectionsDTO,
  type UsageDTO,
} from '../../shared/types.js';
import type { TokenManager } from '../auth/tokenManager.js';
import type { SidequestDatabase } from '../db/database.js';
import type {
  AnswersParams,
  AnswersResult,
  BrandRetrieveResult,
  ContextDevClient,
  CreateMonitorParams,
  ParseFileParams,
  ParseFileResult,
  ScrapeParams,
  ScrapeResult,
  ScrapedOpportunityJson,
  SearchParams,
  SearchResultItem,
} from './client.js';
import { PerUserSemaphore } from './concurrency.js';
import { UsageCache } from './usageCache.js';

interface DemoFixture {
  url: string;
  title: string;
  organization: string;
  category: OpportunityCategory;
  valueDisplay: string;
  valueUsd: number;
  offsetDays: number | null;
  isRolling: boolean;
  status: string;
  summaryBullets: string[];
  eligibilityPills: string[];
  locationRequirement: string;
  stageRequirement: string;
  equityTerms: string;
  domains: string[];
  skills: string[];
  rawText: string;
  refreshOnly?: boolean;
  changeNote?: string;
}

function addDaysUtcIso(days: number, now: Date = new Date()): string {
  const d = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days)
  );
  return d.toISOString().slice(0, 10);
}

function buildSvgLogoDataUri(initials: string, bg: string, fg: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${bg}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="24" font-weight="600" fill="${fg}">${initials}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

const DEMO_BRANDS: Record<string, { name: string; initials: string; bg: string; fg: string; accent: string }> = {
  'protocol.ai': { name: 'Protocol Labs', initials: 'PL', bg: '#EEF5FF', fg: '#1D6FE2', accent: '#1D6FE2' },
  'mozilla.org': { name: 'Mozilla Builders', initials: 'MB', bg: '#FFF0F3', fg: '#C83254', accent: '#C83254' },
  'ethglobal.com': { name: 'ETHGlobal', initials: 'EG', bg: '#FEF6E6', fg: '#B7720B', accent: '#B7720B' },
  'emergentventures.org': { name: 'Emergent Ventures', initials: 'EV', bg: '#ECF9F1', fg: '#197A4B', accent: '#197A4B' },
  'ycombinator.com': { name: 'Y Combinator', initials: 'YC', bg: '#FEF6E6', fg: '#B7720B', accent: '#F26522' },
  'gitcoin.co': { name: 'Gitcoin', initials: 'GC', bg: '#ECF9F1', fg: '#197A4B', accent: '#197A4B' },
  'devpost.com': { name: 'Devpost AI Labs', initials: 'DP', bg: '#EEF5FF', fg: '#1D6FE2', accent: '#1D85FF' },
  'cloudflare.com': { name: 'Cloudflare Workers', initials: 'CF', bg: '#FEF6E6', fg: '#B7720B', accent: '#F38020' },
  'vercel.com': { name: 'Vercel AI Grant', initials: 'VC', bg: '#F3F4F6', fg: '#111315', accent: '#111315' },
  'algora.io': { name: 'Algora Bounties', initials: 'AG', bg: '#F3EEFF', fg: '#6D3FD6', accent: '#6D3FD6' },
  'nlnet.nl': { name: 'NLnet Foundation', initials: 'NL', bg: '#EEF5FF', fg: '#1D6FE2', accent: '#1D6FE2' },
  'anthropic.com': { name: 'Anthropic Builders', initials: 'AB', bg: '#F3EEFF', fg: '#6D3FD6', accent: '#6D3FD6' },
  'github.com': { name: 'GitHub Developer Perks', initials: 'GH', bg: '#F3F4F6', fg: '#111315', accent: '#111315' },
  'linuxfoundation.org': { name: 'Linux Foundation', initials: 'LF', bg: '#EEF5FF', fg: '#1D6FE2', accent: '#1D6FE2' },
};

const DEMO_FIXTURES: DemoFixture[] = [
  // --- 11 Verified Open Opportunities spanning ALL 7 inclusive categories (Total = $200,000) ---
  {
    url: 'https://builders.mozilla.org/grants/open-ai-tooling',
    title: 'Mozilla Builders Open AI Tooling Grant',
    organization: 'Mozilla Builders',
    category: 'grant',
    valueDisplay: '$50,000 non-dilutive',
    valueUsd: 50000,
    offsetDays: 11,
    isRolling: false,
    status: 'open',
    summaryBullets: [
      'Non-dilutive micro-grant for open-source developer tools and local-first AI workflows.',
      'Fast 2-week technical review led by working open-source maintainers.',
      'Includes mentorship, demo day showcase, and distribution across Mozilla channels.',
    ],
    eligibilityPills: ['Non-dilutive', 'Open Source', 'Global / Remote'],
    locationRequirement: 'Global / Remote eligible',
    stageRequirement: 'Solo / Indie & Early Teams',
    equityTerms: '0% equity — non-dilutive grant',
    domains: ['Open Source', 'Developer Tools', 'Applied AI'],
    skills: ['TypeScript', 'Python', 'AI Agents', 'Node.js'],
    rawText: 'Applications open for independent builders shipping open-source AI tooling.',
    changeNote: 'Deadline extended by 7 days and hardware stipend increased to $5,000',
  },
  {
    url: 'https://devpost.com/hackathons/agentic-web-sprint',
    title: 'Agentic Web Builders Sprint 2026',
    organization: 'Devpost AI Labs',
    category: 'hackathon',
    valueDisplay: '$25,000 prize pool',
    valueUsd: 25000,
    offsetDays: 6,
    isRolling: false,
    status: 'open',
    summaryBullets: [
      '48-hour global online hackathon focused on reliable web agents, structured extraction, and browser automation.',
      'Tracks for solo builders, developer productivity, and autonomous research workflows.',
      'Judged live on working demos, reliability benchmarks, and clean UX.',
    ],
    eligibilityPills: ['Online Global', 'Solo or Team', 'Live Demo'],
    locationRequirement: 'Global / Remote eligible',
    stageRequirement: 'All builder stages welcome',
    equityTerms: 'No equity — cash prizes + API credits',
    domains: ['Applied AI', 'Developer Tools', 'Web Infrastructure'],
    skills: ['TypeScript', 'React', 'AI Agents', 'Node.js'],
    rawText: 'Submissions open worldwide for working agentic web applications.',
    changeNote: 'Deadline extended by 7 days and solo-builder prize track expanded by $5,000',
  },
  {
    url: 'https://grants.protocol.ai/dev-infra-rfp',
    title: 'Protocol Labs Open Dev Infrastructure Grant',
    organization: 'Protocol Labs',
    category: 'grant',
    valueDisplay: '$40,000 milestone grant',
    valueUsd: 40000,
    offsetDays: 24,
    isRolling: false,
    status: 'open',
    summaryBullets: [
      'Milestone-based funding for verifiable data pipelines, local-first storage, and developer SDKs.',
      'Open to solo engineers and 2-4 person teams with public GitHub history.',
      'Quarterly milestone payouts with light reporting.',
    ],
    eligibilityPills: ['0% Equity', 'Public Repo', 'Global'],
    locationRequirement: 'Global / Remote eligible',
    stageRequirement: 'Solo / Indie & Early Teams',
    equityTerms: '0% equity — milestone-based grant',
    domains: ['Web Infrastructure', 'Open Source', 'Developer Tools'],
    skills: ['TypeScript', 'Rust', 'SQLite', 'Node.js'],
    rawText: 'RFP currently accepting proposals for open developer infrastructure.',
  },
  {
    url: 'https://emergentventures.org/fellowships/indie-builders',
    title: 'Emergent Ventures Independent Builder Fellowship',
    organization: 'Emergent Ventures',
    category: 'fellowship',
    valueDisplay: '$20,000 fellowship',
    valueUsd: 20000,
    offsetDays: null,
    isRolling: true,
    status: 'open',
    summaryBullets: [
      'Rolling micro-fellowship backing high-agency solo builders working on zero-to-one software projects.',
      'Short 1,500-word application reviewed continuously with rapid decisions.',
      'Access to an alumni network of founders, researchers, and technical operators.',
    ],
    eligibilityPills: ['Rolling', 'Solo Builders', '0% Equity'],
    locationRequirement: 'Global / Remote eligible',
    stageRequirement: 'Solo / Indie & Student Researchers',
    equityTerms: '0% equity — unrestricted fellowship grant',
    domains: ['Applied AI', 'Developer Tools', 'Open Source'],
    skills: ['TypeScript', 'Python', 'React'],
    rawText: 'Rolling applications open year-round for ambitious independent builders.',
  },
  {
    url: 'https://startups.cloudflare.com/workers-ai-credits',
    title: 'Cloudflare for Startups — Workers & AI Credits',
    organization: 'Cloudflare Workers',
    category: 'startup_credits',
    valueDisplay: '$15,000 cloud & AI credits',
    valueUsd: 15000,
    offsetDays: 18,
    isRolling: false,
    status: 'open',
    summaryBullets: [
      'Up to $15,000 in non-dilutive Cloudflare Workers, R2, D1, and Workers AI inference credits for indie and early-stage teams.',
      'Fast online approval with direct office hours with Workers infrastructure engineers.',
      'Zero equity required and fully available to global remote builders.',
    ],
    eligibilityPills: ['0% Equity', 'Cloud & AI Credits', 'Global'],
    locationRequirement: 'Global / Remote eligible',
    stageRequirement: 'Solo / Indie & Early Teams',
    equityTerms: '0% equity — non-dilutive startup credits',
    domains: ['Web Infrastructure', 'Developer Tools', 'Applied AI'],
    skills: ['TypeScript', 'Node.js', 'React', 'SQLite'],
    rawText: 'Applications open for independent builders and startups seeking cloud and AI credits.',
  },
  {
    url: 'https://education.github.com/pack/builder-compute-perks',
    title: 'GitHub & Open Compute Developer Perks Bundle',
    organization: 'GitHub Developer Perks',
    category: 'dev_perks',
    valueDisplay: '$12,000 compute & dev perks',
    valueUsd: 12000,
    offsetDays: null,
    isRolling: true,
    status: 'open',
    summaryBullets: [
      'Bundled cloud hosting, CI/CD minutes, GPU sandboxes, observability, and domain credits for active builders and maintainers.',
      'Rolling verification via public GitHub activity or academic status with instant voucher activation.',
      'Covers edge compute, managed databases, and API inference sandboxes with 0% equity.',
    ],
    eligibilityPills: ['Rolling', 'Compute & Dev Perks', 'Global'],
    locationRequirement: 'Global / Remote eligible',
    stageRequirement: 'All builder stages welcome',
    equityTerms: '0% equity — developer tool & compute credits',
    domains: ['Open Source', 'Developer Tools', 'Web Infrastructure'],
    skills: ['TypeScript', 'Python', 'Node.js', 'React'],
    rawText: 'Rolling developer compute perks and cloud tooling credits open worldwide.',
  },
  {
    url: 'https://ethglobal.com/events/superhack-online',
    title: 'ETHGlobal Open Protocols Online Hackathon',
    organization: 'ETHGlobal',
    category: 'hackathon',
    valueDisplay: '$12,000 builder tracks',
    valueUsd: 12000,
    offsetDays: 15,
    isRolling: false,
    status: 'open',
    summaryBullets: [
      'Two-week async online sprint rewarding clean developer UX, SDKs, and verifiable web apps.',
      'Dedicated solo builder prize track and tooling bounties.',
      'Instant judging feedback and open-source showcase.',
    ],
    eligibilityPills: ['Async Remote', 'Solo Track', 'Open Source'],
    locationRequirement: 'Global / Remote eligible',
    stageRequirement: 'Solo / Indie & Students',
    equityTerms: 'No equity — direct prize payouts',
    domains: ['Web Infrastructure', 'Open Source'],
    skills: ['TypeScript', 'React', 'Node.js'],
    rawText: 'Registration open for online builders.',
  },
  {
    url: 'https://vercel.com/ai-accelerator/fellows',
    title: 'Vercel AI SDK Fellows Program',
    organization: 'Vercel AI Grant',
    category: 'fellowship',
    valueDisplay: '$10,000 + compute',
    valueUsd: 10000,
    offsetDays: 29,
    isRolling: false,
    status: 'open',
    summaryBullets: [
      '6-week cohort for builders creating production generative UI and agentic developer experiences.',
      'Weekly architecture reviews and co-marketing for launched apps.',
      'Open to individual builders and two-person founding teams.',
    ],
    eligibilityPills: ['6-Week Remote', 'TypeScript / AI', 'No Equity'],
    locationRequirement: 'Global / Remote eligible',
    stageRequirement: 'Solo / Indie & Early Teams',
    equityTerms: '0% equity — cash stipend + platform credits',
    domains: ['Applied AI', 'Developer Tools'],
    skills: ['TypeScript', 'React', 'AI Agents'],
    rawText: 'Accepting applications from builders shipping production AI apps.',
  },
  {
    url: 'https://algora.io/bounties/sqlite-wasm-sync',
    title: 'Local-First SQLite Sync Engine Bounty',
    organization: 'Algora Bounties',
    category: 'bounty',
    valueDisplay: '$8,000 fixed bounty',
    valueUsd: 8000,
    offsetDays: 9,
    isRolling: false,
    status: 'open',
    summaryBullets: [
      'Implement incremental WAL replication and deterministic conflict resolution for a popular TS SQLite library.',
      'Clear acceptance tests and responsive maintainer PR reviews within 48 hours.',
      'Paid immediately upon merged pull request.',
    ],
    eligibilityPills: ['Merged PR', 'TypeScript', 'Immediate Payout'],
    locationRequirement: 'Global / Remote eligible',
    stageRequirement: 'Solo / Indie',
    equityTerms: 'No equity — direct bounty payout',
    domains: ['Open Source', 'Web Infrastructure'],
    skills: ['TypeScript', 'SQLite', 'Node.js'],
    rawText: 'Bounty open and unclaimed; pull requests accepted until deadline.',
  },
  {
    url: 'https://gitcoin.co/bounties/eval-harness-sdk',
    title: 'Open Agent Eval Harness SDK Bounty',
    organization: 'Gitcoin',
    category: 'bounty',
    valueDisplay: '$5,000 bounty',
    valueUsd: 5000,
    offsetDays: 36,
    isRolling: false,
    status: 'open',
    summaryBullets: [
      'Build a deterministic benchmark runner and JSON diff reporter for open-source web agent evaluations.',
      'Ideal for builders already maintaining eval or CLI tooling.',
      'Milestone payout split 40% RFC / 60% merged release.',
    ],
    eligibilityPills: ['Open Source', 'CLI / SDK', 'Global'],
    locationRequirement: 'Global / Remote eligible',
    stageRequirement: 'Solo / Indie & Students',
    equityTerms: 'No equity — milestone bounty payout',
    domains: ['Applied AI', 'Open Source', 'Developer Tools'],
    skills: ['TypeScript', 'Python', 'AI Agents'],
    rawText: 'Open bounty welcoming submissions from independent contributors.',
  },
  {
    url: 'https://events.linuxfoundation.org/travel-fund/open-source-builders',
    title: 'Linux Foundation Open Source Travel Grant',
    organization: 'Linux Foundation',
    category: 'travel_grant',
    valueDisplay: '$3,000 travel stipend',
    valueUsd: 3000,
    offsetDays: 20,
    isRolling: false,
    status: 'open',
    summaryBullets: [
      'Covers airfare, lodging, and conference pass for open-source maintainers, speakers, and early-career contributors.',
      'Simple 1-page application highlighting public commits, demos, or community talks.',
      'Reimbursed directly with zero employer sponsorship required.',
    ],
    eligibilityPills: ['Travel Stipend', 'Open Source', 'Global'],
    locationRequirement: 'Global / Remote eligible',
    stageRequirement: 'All builder stages welcome',
    equityTerms: '0% equity — non-dilutive conference travel stipend',
    domains: ['Open Source', 'Web Infrastructure', 'Developer Tools'],
    skills: ['TypeScript', 'Rust', 'Node.js', 'Python'],
    rawText: 'Applications open for open-source conference travel grants and stipends.',
  },

  // --- 3 Invalid Candidates (MUST BE DROPPED BY STRICT DEADLINE GATE) ---
  {
    url: 'https://grants.expired-example.org/2025-winter-cohort',
    title: 'Winter 2025 Expired Seed Grant',
    organization: 'Expired Org',
    category: 'grant',
    valueDisplay: '$30,000 grant',
    valueUsd: 30000,
    offsetDays: -10,
    isRolling: false,
    status: 'open',
    summaryBullets: ['This grant closed 10 days ago and must never appear in the feed.'],
    eligibilityPills: ['Expired'],
    locationRequirement: 'Global',
    stageRequirement: 'Any',
    equityTerms: '0% equity',
    domains: ['Open Source'],
    skills: ['TypeScript'],
    rawText: 'Deadline was ten days ago.',
  },
  {
    url: 'https://hackathons.closed-example.org/spring-winners',
    title: 'Spring Closed Hackathon (Winners Announced)',
    organization: 'Closed Hackathon Org',
    category: 'hackathon',
    valueDisplay: '$20,000 prizes',
    valueUsd: 20000,
    offsetDays: 14,
    isRolling: false,
    status: 'winners_announced',
    summaryBullets: ['Winners announced last week.'],
    eligibilityPills: ['Closed'],
    locationRequirement: 'Global',
    stageRequirement: 'Any',
    equityTerms: 'No equity',
    domains: ['Applied AI'],
    skills: ['Python'],
    rawText: 'Submissions closed. Winners announced on our blog.',
  },
  {
    url: 'https://ambiguous-example.org/undated-program',
    title: 'Undated Ambiguous Builder Program',
    organization: 'Ambiguous Foundation',
    category: 'fellowship',
    valueDisplay: '$15,000 stipend',
    valueUsd: 15000,
    offsetDays: null,
    isRolling: false,
    status: 'open',
    summaryBullets: ['No deadline specified and not marked as rolling.'],
    eligibilityPills: ['Undated'],
    locationRequirement: 'Global',
    stageRequirement: 'Any',
    equityTerms: '0% equity',
    domains: ['Developer Tools'],
    skills: ['TypeScript'],
    rawText: 'Dates to be announced at a future time.',
  },

  // --- 2 Refresh-Only Verified Open Opportunities (discovered on POST /api/feed/refresh) ---
  {
    url: 'https://nlnet.nl/grants/ngi-zero-commons-2026',
    title: 'NLnet NGI0 Commons Open Web Grant',
    organization: 'NLnet Foundation',
    category: 'grant',
    valueDisplay: '$25,000 non-dilutive',
    valueUsd: 25000,
    offsetDays: 21,
    isRolling: false,
    status: 'open',
    summaryBullets: [
      'European-backed global grant funding open-source internet commons, privacy tooling, and developer infrastructure.',
      'Short proposal format with rolling bi-monthly cutoffs.',
      '100% non-dilutive with direct engineering support.',
    ],
    eligibilityPills: ['Non-dilutive', 'Open Source', 'Global'],
    locationRequirement: 'Global / Remote eligible',
    stageRequirement: 'Solo / Indie & Early Teams',
    equityTerms: '0% equity — public-interest grant',
    domains: ['Open Source', 'Web Infrastructure'],
    skills: ['TypeScript', 'Node.js', 'SQLite'],
    rawText: 'Open call accepting grant proposals for the next cutoff.',
    refreshOnly: true,
  },
  {
    url: 'https://anthropic.com/builders/mcp-tooling-bounty',
    title: 'Structured Tool-Use & Eval Open Bounty',
    organization: 'Anthropic Builders',
    category: 'bounty',
    valueDisplay: '$7,500 bounty',
    valueUsd: 7500,
    offsetDays: 14,
    isRolling: false,
    status: 'open',
    summaryBullets: [
      'Ship a verified open-source connector and regression test suite for structured developer workflows.',
      'Includes API credits and featured listing in builder showcase.',
      'Fast technical review by developer relations engineers.',
    ],
    eligibilityPills: ['Open Source', 'AI Tooling', 'Global'],
    locationRequirement: 'Global / Remote eligible',
    stageRequirement: 'Solo / Indie & Early Teams',
    equityTerms: 'No equity — bounty + credits',
    domains: ['Applied AI', 'Developer Tools'],
    skills: ['TypeScript', 'Python', 'AI Agents'],
    rawText: 'Bounty open for pull requests.',
    refreshOnly: true,
  },
];

const DEMO_RESUME_MARKDOWN = `# Maya Chen
Software Builder & Systems Engineer · B.S. Computer Science, UC Berkeley
GitHub: https://github.com/maya-chen · Portfolio: https://kitesql.dev

## Experience & Shipped Projects
- **KiteSQL** (Creator, https://kitesql.dev) — Built a local-first SQLite replication engine in TypeScript and Rust supporting 14,200 weekly active developers and cutting sync latency by 62% (< 18ms p95).
- **TraceAgent** (Founder, https://traceagent.dev) — Shipped an open-source evaluation harness and trace debugger for web agents with 1,850 GitHub stars and 420+ production benchmark runs per day.
- **Distributed Systems Research Assistant** — Published open benchmark suite comparing WAL replication strategies across SQLite and PostgreSQL; awarded Best Systems Demo at ACM Undergraduate Research Symposium 2025.

## Technical Skills
TypeScript, Rust, Python, Node.js, React, SQLite, PostgreSQL, Docker, AI Agents, Distributed Systems, WebAssembly

## Awards & Fellowships
- Winner, Global Open Infra Hackathon 2025 ($10,000 first prize)
- NSF Undergraduate Research Fellow — Systems & Developer Tooling
`;

export class DemoContextDevClient implements ContextDevClient {
  public readonly semaphore: PerUserSemaphore;
  public readonly usageCache: UsageCache;
  public readonly counters = {
    scrapeCalls: 0,
    searchCalls: 0,
    answersCalls: 0,
    parseFileCalls: 0,
    brandCalls: 0,
    monitorCalls: 0,
  };

  private readonly fixtureByUrl = new Map<string, DemoFixture>();

  constructor(
    private readonly database: SidequestDatabase,
    private readonly tokenManager: TokenManager,
    options?: {
      semaphore?: PerUserSemaphore;
      usageCache?: UsageCache;
    }
  ) {
    this.semaphore = options?.semaphore ?? new PerUserSemaphore(2);
    this.usageCache = options?.usageCache ?? new UsageCache();
    for (const f of DEMO_FIXTURES) {
      this.fixtureByUrl.set(f.url, f);
    }
  }

  private async runAuthenticated<T>(uid: string, fn: () => Promise<T>): Promise<T> {
    return this.semaphore.run(uid, () =>
      this.tokenManager.executeWithToken(uid, async () => {
        await new Promise((r) => setTimeout(r, 5));
        return fn();
      })
    );
  }

  consumeDemoCredits(uid: string, amount: number): void {
    const account = this.database.getAccount(uid);
    if (!account) return;
    const next = Math.max(0, account.demo_credits_remaining - amount);
    this.database.db
      .prepare('UPDATE accounts SET demo_credits_remaining = ?, updated_at = ? WHERE uid = ?')
      .run(next, Date.now(), uid);
    this.usageCache.invalidate(uid);
  }

  async scrape(uid: string, params: ScrapeParams): Promise<ScrapeResult> {
    return this.runAuthenticated(uid, async () => {
      this.counters.scrapeCalls += 1;
      const cleanUrl = params.url.split('?')[0].replace(/\/+$/, '');
      const fixture = this.fixtureByUrl.get(cleanUrl);

      if (fixture) {
        const deadlineIso =
          fixture.offsetDays !== null ? addDaysUtcIso(fixture.offsetDays) : null;
        const json: ScrapedOpportunityJson = {
          title: fixture.title,
          organization: fixture.organization,
          category: fixture.category,
          valueDisplay: fixture.valueDisplay,
          valueUsd: fixture.valueUsd,
          deadlineIso,
          isRolling: fixture.isRolling,
          status: fixture.status,
          summaryBullets: fixture.summaryBullets,
          eligibilityPills: fixture.eligibilityPills,
          locationRequirement: fixture.locationRequirement,
          stageRequirement: fixture.stageRequirement,
          equityTerms: fixture.equityTerms,
          domains: fixture.domains,
          skills: fixture.skills,
        };

        return {
          url: params.url,
          markdown: `# ${fixture.title}\n\n${fixture.rawText}\n\n${fixture.summaryBullets.join('\n')}`,
          metadata: {
            title: fixture.title,
            description: fixture.summaryBullets[0],
          },
          json,
          ...(params.changes && fixture.changeNote
            ? {
                changes: {
                  changed: true,
                  summary: fixture.changeNote,
                },
              }
            : params.changes
              ? { changes: { changed: false, summary: null } }
              : {}),
        };
      }

      // Multi-source profile extraction fallback (GitHub, X, LinkedIn, Portfolio, Startup)
      const parsed = new URL(params.url);
      const sourceKind = classifySourceKind(params.url);
      const pathSegments = parsed.pathname.split('/').filter(Boolean);
      const rawHandle =
        sourceKind === 'linkedin' && pathSegments[0] === 'in' && pathSegments[1]
          ? pathSegments[1]
          : pathSegments[0] || parsed.hostname.replace(/^www\./, '').split('.')[0] || 'builder';
      const handle = rawHandle.replace(/[^a-zA-Z0-9_-]/g, '') || 'builder';
      const hostLabel = parsed.hostname.replace(/^www\./, '');

      let json: ScrapedOpportunityJson;
      if (sourceKind === 'x') {
        json = {
          title: `@${handle} on X`,
          handle,
          bio: `Indie founder building TraceAgent and sharing open-source AI agent eval benchmarks.`,
          skills: ['AI Agents', 'TypeScript', 'Evals', 'Developer UX'],
          domains: ['Applied AI', 'Developer Tools'],
          projects: [`${handle}/trace-agent-cli`],
          stage: 'solo_indie',
          startups: [
            {
              name: 'TraceAgent',
              role: 'Founder',
              oneLiner: 'Autonomous trace debugger and eval suite for production web agents.',
              url: 'https://traceagent.dev',
              domains: ['Applied AI', 'Developer Tools'],
            },
          ],
        };
      } else if (sourceKind === 'linkedin') {
        json = {
          title: `${handle} · LinkedIn`,
          handle,
          bio: `Founder & systems engineer focused on local-first data engines, TypeScript SDKs, and developer infrastructure.`,
          skills: ['TypeScript', 'Distributed Systems', 'Node.js', 'SQLite'],
          domains: ['Web Infrastructure', 'Developer Tools', 'Open Source'],
          projects: [`${handle}/local-first-sync`],
          stage: 'early_team',
          startups: [
            {
              name: 'KiteSQL',
              role: 'Founder',
              oneLiner: 'Local-first SQLite replication engine for fast collaborative web apps.',
              url: 'https://kitesql.dev',
              domains: ['Web Infrastructure', 'Open Source'],
            },
          ],
        };
      } else if (sourceKind === 'startup') {
        const startupName =
          hostLabel.split('.')[0].replace(/(^|[-_])([a-z])/g, (_, sep: string, ch: string) =>
            (sep ? ' ' : '') + ch.toUpperCase()
          ) || 'Venture';
        json = {
          title: startupName,
          handle,
          bio: `${startupName} builds developer-first cloud and AI workflow infrastructure.`,
          skills: ['TypeScript', 'AI Agents', 'Cloud Infrastructure', 'Node.js'],
          domains: ['Applied AI', 'Web Infrastructure', 'Developer Tools'],
          projects: [`${handle}/core-sdk`],
          stage: 'early_team',
          startups: [
            {
              name: startupName,
              role: 'Founder',
              oneLiner: `${startupName} developer platform for reliable AI and web infrastructure.`,
              url: params.url,
              domains: ['Applied AI', 'Developer Tools'],
            },
          ],
        };
      } else if (sourceKind === 'portfolio') {
        json = {
          title: `${hostLabel} · Portfolio`,
          handle,
          bio: `Independent software engineer building KiteSQL, open-source developer tools, and fast local-first apps.`,
          skills: ['TypeScript', 'React', 'Node.js', 'Rust', 'AI Agents'],
          domains: ['Developer Tools', 'Open Source', 'Applied AI'],
          projects: [`${handle}/local-first-sync`, `${handle}/agent-eval-kit`],
          stage: 'solo_indie',
          startups: [
            {
              name: 'KiteSQL',
              role: 'Creator',
              oneLiner: 'Local-first SQLite sync engine for TypeScript applications.',
              url: params.url,
              domains: ['Open Source', 'Developer Tools'],
            },
          ],
        };
      } else {
        json = {
          title: `${handle} · GitHub`,
          handle,
          bio: `Full-stack software builder shipping open-source AI tooling, fast web apps, and developer infrastructure.`,
          skills: ['TypeScript', 'React', 'Node.js', 'Python', 'AI Agents', 'SQLite'],
          domains: ['Developer Tools', 'Applied AI', 'Open Source', 'Web Infrastructure'],
          projects: [
            `${handle}/agent-eval-kit`,
            `${handle}/local-first-sync`,
            `${handle}/dev-cli-workflows`,
          ],
          stage: 'solo_indie',
          startups: [
            {
              name: 'KiteSQL',
              role: 'Creator',
              oneLiner: 'Local-first SQLite sync engine for TypeScript apps.',
              url: `https://github.com/${handle}/local-first-sync`,
              domains: ['Open Source', 'Web Infrastructure'],
            },
          ],
        };
      }

      return {
        url: params.url,
        markdown: `# ${json.title || handle}\n\n${json.bio}\n\nSkills: ${(json.skills ?? []).join(', ')}`,
        metadata: { title: json.title || handle, description: json.bio },
        json,
      };
    });
  }

  async search(uid: string, params: SearchParams): Promise<SearchResultItem[]> {
    return this.runAuthenticated(uid, async () => {
      this.counters.searchCalls += 1;
      const isTargeted =
        params.query.startsWith('targeted:') || params.query.startsWith('incremental:');
      const isRefresh = params.freshness === 'week' || params.query.includes('refresh');

      if (isTargeted) {
        const refreshItems = DEMO_FIXTURES.filter((f) => f.refreshOnly).map((f) => ({
          url: f.url,
          title: f.title,
          snippet: f.summaryBullets[0],
        }));
        const expiredFixture = DEMO_FIXTURES.find((f) => f.offsetDays !== null && f.offsetDays < 0);
        return [
          ...refreshItems,
          ...(expiredFixture
            ? [
                {
                  url: expiredFixture.url,
                  title: expiredFixture.title,
                  snippet: expiredFixture.summaryBullets[0],
                },
              ]
            : []),
          {
            url: `${DEMO_FIXTURES[0].url}?utm_source=targeted`,
            title: DEMO_FIXTURES[0].title,
            snippet: DEMO_FIXTURES[0].summaryBullets[0],
          },
        ];
      }

      if (isRefresh) {
        const refreshItems = DEMO_FIXTURES.filter((f) => f.refreshOnly).map((f) => ({
          url: f.url,
          title: f.title,
          snippet: f.summaryBullets[0],
        }));
        return [
          ...refreshItems,
          {
            url: `${DEMO_FIXTURES[0].url}?utm_source=digest`,
            title: DEMO_FIXTURES[0].title,
            snippet: DEMO_FIXTURES[0].summaryBullets[0],
          },
        ];
      }

      // Initial discovery returns all 14 non-refresh fixtures (11 valid incl. dev_perks & travel_grant + 3 invalid)
      // plus 1 UTM duplicate to exercise pre-scrape canonicalization & dedup.
      const initialFixtures = DEMO_FIXTURES.filter((f) => !f.refreshOnly);
      const results: SearchResultItem[] = initialFixtures.map((f) => ({
        url: f.url,
        title: f.title,
        snippet: f.summaryBullets[0],
      }));
      results.splice(2, 0, {
        url: `${DEMO_FIXTURES[0].url}/?utm_source=hackernews&ref=frontpage`,
        title: `${DEMO_FIXTURES[0].title} (Duplicate Link)`,
        snippet: DEMO_FIXTURES[0].summaryBullets[0],
      });

      return results;
    });
  }

  async answers(uid: string, params: AnswersParams): Promise<AnswersResult> {
    return this.runAuthenticated(uid, async () => {
      this.counters.answersCalls += 1;

      const jsonExample = params.jsonFormatExample ?? params.jsonFormat;
      const isPrepBrief = Boolean(jsonExample && 'fitAnalysis' in jsonExample);

      if (!isPrepBrief && params.mode === 'fast') {
        return {
          answer: 'Eligible for independent global builders shipping open-source software.',
          structured: { eligible: true, reason: 'Open worldwide to independent builders.' },
          sources: params.sources ?? params.urls ?? [],
        };
      }

      const targetUrl = (params.sources ?? params.urls)?.[0] ?? '';
      const cleanUrl = targetUrl.split('?')[0].replace(/\/+$/, '');
      const fixture = this.fixtureByUrl.get(cleanUrl);
      const account = this.database.getAccount(uid);
      const profile = account?.profile_json
        ? (JSON.parse(account.profile_json) as {
            handle?: string;
            skills?: string[];
            projects?: string[];
          })
        : {};

      const handle = profile.handle || 'your profile';
      const topSkills = (profile.skills ?? ['TypeScript', 'Node.js', 'AI Agents']).slice(0, 3);
      const topProject = profile.projects?.[0] || 'your flagship open-source repository';
      const title = fixture?.title || 'this open opportunity';
      const org = fixture?.organization || 'the review committee';
      const value = fixture?.valueDisplay || 'the funding award';
      const isUltra = params.mode === 'ultra';

      const structured: PrepBriefSectionsDTO = {
        fitAnalysis: {
          verdict: isUltra
            ? `Deep Research verdict for ${title}: cross-referencing ${org}'s past funded recipients and rubric shows a strong fit with your shipped work in ${topSkills.join(', ')}.`
            : `Strong fit for ${title}: your public track record in ${topSkills.join(', ')} directly matches ${org}'s preference for working code over slide decks.`,
          strengths: [
            `Active public implementation (${topProject}) demonstrates shipped execution in ${topSkills[0]}.`,
            `Lean independent scope aligns cleanly with ${value} and fast milestone delivery.`,
            `Stack overlap across ${topSkills.join(' + ')} reduces technical ramp-up risk for reviewers.`,
            ...(isUltra
              ? [`Rubric cross-check: ${org} prioritizes reproducible demos and clear open-source adoption paths.`]
              : []),
          ],
          gapsToAddress: [
            'Quantify weekly active users, benchmark latency, or adoption metrics in the opening paragraph.',
            'Include a 90-second unedited screen recording proving the core workflow runs end-to-end.',
          ],
        },
        positioningStrategy: {
          angle: `Position ${handle}'s submission as a production-ready open-source primitive that solves a concrete workflow bottleneck for builders today, not a speculative roadmap.`,
          proofPoints: [
            `Link directly to ${topProject} with reproducible setup instructions and passing tests.`,
            'Highlight concrete milestone deliverables mapped to Weeks 1–4 and Weeks 5–8.',
            `Tie your architecture choices directly to ${org}'s stated ecosystem priorities.`,
          ],
          differentiator: isUltra
            ? 'Verified against recent cohort patterns: lead with concrete latency/usage proof points and an explicit 6-week adoption distribution plan.'
            : 'Ship-first credibility: reviewers evaluate dozens of abstract proposals, so opening with live benchmarks and a clear distribution plan immediately separates your application.',
        },
        applicationOutline: [
          {
            section: '1. Problem & Live Proof',
            guidance:
              'State the exact developer pain point in two sentences, then immediately link to your running demo or repo.',
            draftStarter: `Builders working with ${topSkills[0]} lose hours every week to brittle manual workflows. Over the past months I built ${topProject} to automate this reliably—here is the live demo and benchmark breakdown.`,
          },
          {
            section: '2. Technical Architecture & Milestones',
            guidance:
              'Break the funding window into 2–3 verifiable milestones with concrete open-source artifacts.',
            draftStarter: `Milestone 1 (Weeks 1–3): Ship core ${topSkills[0]}/${topSkills[1]} SDK with automated test coverage. Milestone 2 (Weeks 4–6): Publish documentation, starter templates, and community benchmark suite.`,
          },
          {
            section: '3. Ecosystem Impact & Distribution',
            guidance:
              'Explain how other builders will adopt your work after the grant or sprint concludes.',
            draftStarter: `Every component ships under a permissive MIT license with zero lock-in, targeting immediate adoption across ${org}'s developer community via reproducible templates.`,
          },
        ],
        submissionChecklist: [
          { item: 'Verify official submission portal deadline in UTC and submit 24h early', required: true },
          { item: `Update README on ${topProject} with quickstart command and architecture diagram`, required: true },
          { item: 'Record a 90-second live product walkthrough (no slides, show real output)', required: true },
          { item: 'Prepare itemized milestone budget and timeline table', required: true },
          { item: 'Ask one peer maintainer to review clarity of the opening 150 words', required: false },
        ],
      };

      return {
        answer: JSON.stringify(structured),
        structured,
        sources: params.sources ?? params.urls ?? [],
        partial: false,
      };
    });
  }

  async parseFile(uid: string, _params: ParseFileParams): Promise<ParseFileResult> {
    return this.runAuthenticated(uid, async () => {
      this.counters.parseFileCalls += 1;
      return {
        markdown: DEMO_RESUME_MARKDOWN,
        creditsUsed: 0,
      };
    });
  }

  async brandRetrieve(uid: string, domain: string): Promise<BrandRetrieveResult | null> {
    return this.runAuthenticated(uid, async () => {
      this.counters.brandCalls += 1;
      const apex = domain.replace(/^www\./, '').toLowerCase();
      const matchedKey = Object.keys(DEMO_BRANDS).find(
        (k) => apex === k || apex.endsWith(`.${k}`)
      );

      if (matchedKey) {
        const b = DEMO_BRANDS[matchedKey];
        return {
          domain: apex,
          name: b.name,
          logoUrl: buildSvgLogoDataUri(b.initials, b.bg, b.fg),
          accentColor: b.accent,
        };
      }

      const cleanLabel = apex.split('.')[0] || 'SQ';
      const initials = cleanLabel.slice(0, 2).toUpperCase();
      return {
        domain: apex,
        name: cleanLabel.charAt(0).toUpperCase() + cleanLabel.slice(1),
        logoUrl: buildSvgLogoDataUri(initials, '#EEF5FF', '#1D6FE2'),
        accentColor: '#1D85FF',
      };
    });
  }

  private readStoredMonitors(uid: string): MonitorDTO[] {
    const account = this.database.getAccount(uid);
    if (!account?.monitors_json) return [];
    try {
      const parsed = JSON.parse(account.monitors_json);
      return Array.isArray(parsed) ? (parsed as MonitorDTO[]) : [];
    } catch {
      return [];
    }
  }

  private writeStoredMonitors(uid: string, monitors: MonitorDTO[]): void {
    this.database.db
      .prepare('UPDATE accounts SET monitors_json = ?, updated_at = ? WHERE uid = ?')
      .run(JSON.stringify(monitors), Date.now(), uid);
  }

  async listMonitors(uid: string): Promise<MonitorDTO[]> {
    return this.runAuthenticated(uid, async () => {
      this.counters.monitorCalls += 1;
      return this.readStoredMonitors(uid);
    });
  }

  async createMonitor(uid: string, params: CreateMonitorParams): Promise<MonitorDTO> {
    return this.runAuthenticated(uid, async () => {
      this.counters.monitorCalls += 1;
      const monitors = this.readStoredMonitors(uid);
      const monitorType: 'search' | 'page' =
        params.type ?? (params.target.startsWith('https://') ? 'page' : 'search');
      const schedule: MonitorCadence =
        params.schedule ?? (monitorType === 'page' ? 'weekly' : 'every_3_days');
      const created: MonitorDTO = {
        id: `mon_${crypto.randomBytes(6).toString('hex')}`,
        label: params.label,
        target: params.target,
        kind: params.kind,
        monitorType,
        active: true,
        schedule,
        lastRunAt: new Date().toISOString(),
        changesCount: params.kind === 'default' ? 1 : 0,
      };
      monitors.push(created);
      this.writeStoredMonitors(uid, monitors);
      return created;
    });
  }

  async updateMonitor(
    uid: string,
    monitorId: string,
    params: { active: boolean }
  ): Promise<MonitorDTO | null> {
    return this.runAuthenticated(uid, async () => {
      this.counters.monitorCalls += 1;
      const monitors = this.readStoredMonitors(uid);
      const target = monitors.find((m) => m.id === monitorId);
      if (!target) return null;
      target.active = params.active;
      this.writeStoredMonitors(uid, monitors);
      return target;
    });
  }

  async deleteMonitor(uid: string, monitorId: string): Promise<boolean> {
    return this.runAuthenticated(uid, async () => {
      this.counters.monitorCalls += 1;
      const monitors = this.readStoredMonitors(uid);
      const next = monitors.filter((m) => m.id !== monitorId);
      if (next.length === monitors.length) return false;
      this.writeStoredMonitors(uid, next);
      return true;
    });
  }

  async cleanupMonitorsOnDisconnect(_accessToken: string, _uid: string): Promise<void> {
    // In demo mode monitors live inside accounts.monitors_json and are removed on account delete.
  }

  async getUsage(uid: string, options?: { forceRefresh?: boolean }): Promise<UsageDTO> {
    if (!options?.forceRefresh) {
      const cached = this.usageCache.get(uid);
      if (cached) return cached;
    }

    return this.runAuthenticated(uid, async () => {
      const account = this.database.getAccount(uid);
      const remaining = account?.demo_credits_remaining ?? 850;
      const limit = account?.demo_credits_limit ?? 1000;
      const usage = buildUsageDTO({
        creditsRemaining: remaining,
        creditsLimit: limit,
        planName: 'Context.dev Free (Demo)',
        cachedAt: new Date().toISOString(),
      });
      this.usageCache.set(uid, usage);
      return usage;
    });
  }

  invalidateUsage(uid: string): void {
    this.usageCache.invalidate(uid);
  }
}
