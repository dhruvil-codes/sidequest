import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  CATEGORY_QUARTZ_KIND,
  type BuilderProfileDTO,
  type OpportunityCardDTO,
  type WorkspaceScanEventDTO,
} from '../../shared/types.js';
import { createApp } from '../app.js';
import { loadConfig } from '../config.js';
import { DemoContextDevClient } from '../context/demoClient.js';
import { SidequestDatabase } from '../db/database.js';
import {
  buildFundingTimeline,
  buildWorkspaceGraph,
} from '../services/workspaceGraph.js';

const TEST_ORIGIN = 'http://localhost:3000';
const TEST_DATA_KEY_HEX =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

function makeTestConfig(overrides: Partial<NodeJS.ProcessEnv> = {}) {
  return loadConfig(
    {
      PORT: '3000',
      NODE_ENV: 'test',
      APP_ORIGIN: TEST_ORIGIN,
      DATABASE_PATH: ':memory:',
      DEMO_MODE: 'true',
      DATA_KEY: TEST_DATA_KEY_HEX,
      ...overrides,
    },
    true
  );
}

async function signInDemoAgent(app: ReturnType<typeof createApp>['app']) {
  const agent = request.agent(app);
  const start = await agent.get('/auth/context/start').expect(302);
  await agent.get(start.headers.location).expect(302);
  return agent;
}

function parseSseFrames(raw: string): Array<{ event: string; data: WorkspaceScanEventDTO }> {
  const frames: Array<{ event: string; data: WorkspaceScanEventDTO }> = [];
  const blocks = raw.split(/\r?\n\r?\n/);
  for (const block of blocks) {
    const lines = block.split(/\r?\n/).filter((l) => l.length > 0 && !l.startsWith(':'));
    if (lines.length === 0) continue;
    let eventName = '';
    let dataLine = '';
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      if (line.startsWith('data:')) dataLine += line.slice(5).trim();
    }
    if (eventName && dataLine) {
      frames.push({
        event: eventName,
        data: JSON.parse(dataLine) as WorkspaceScanEventDTO,
      });
    }
  }
  return frames;
}

function makeCard(overrides: Partial<OpportunityCardDTO>): OpportunityCardDTO {
  return {
    id: overrides.id ?? 'opp_1',
    title: overrides.title ?? 'Open AI Tooling Grant',
    organization: overrides.organization ?? 'Mozilla Builders',
    domain: overrides.domain ?? 'mozilla.org',
    brand: overrides.brand ?? {
      domain: 'mozilla.org',
      name: 'Mozilla Builders',
      logoUrl: null,
      accentColor: '#1D85FF',
    },
    officialUrl: overrides.officialUrl ?? 'https://builders.mozilla.org/grants/open-ai',
    category: overrides.category ?? 'grant',
    valueDisplay: overrides.valueDisplay ?? '$50,000 non-dilutive',
    valueUsd: overrides.valueUsd ?? 50000,
    deadlineIso: overrides.deadlineIso !== undefined ? overrides.deadlineIso : '2026-12-25',
    isRolling: overrides.isRolling ?? false,
    daysLeft: overrides.daysLeft !== undefined ? overrides.daysLeft : 10,
    matchScore: overrides.matchScore ?? 95,
    whyItFits:
      overrides.whyItFits ??
      'Matches your TypeScript background and Open Source focus for KiteSQL.',
    eligibilityPills: overrides.eligibilityPills ?? ['Non-dilutive', 'Open Source', 'Global'],
    hasUpdate: false,
    changeSummary: null,
    saved: false,
    hidden: overrides.hidden ?? false,
    applied: false,
    applicationStatus: 'drafting',
    hasPrepBrief: false,
    verifiedAt: '2026-12-15T00:00:00.000Z',
  };
}

describe('Workspace Graph, Funding Timeline, SSE Stream, Multi-Source & Chat Router', () => {
  it('enforces buildWorkspaceGraph and buildFundingTimeline invariants (valid edges, zero expired/hidden, exact totals)', () => {
    const nowUtc = new Date('2026-12-15T12:00:00.000Z');
    const profile: BuilderProfileDTO = {
      profileUrl: 'https://github.com/maya-chen',
      sources: [
        {
          url: 'https://github.com/maya-chen',
          kind: 'github',
          handle: 'maya-chen',
          title: 'maya-chen · GitHub',
          summary: 'Open-source builder',
          signalCount: 8,
          scrapedAt: nowUtc.toISOString(),
          status: 'ok',
        },
        {
          url: 'https://x.com/mayabuilds',
          kind: 'x',
          handle: 'mayabuilds',
          title: '@mayabuilds on X',
          summary: 'Founder of TraceAgent',
          signalCount: 5,
          scrapedAt: nowUtc.toISOString(),
          status: 'ok',
        },
      ],
      startups: [
        {
          id: 'st_kitesql',
          name: 'KiteSQL',
          role: 'Creator',
          oneLiner: 'Local-first SQLite sync engine for TypeScript apps.',
          url: 'https://kitesql.dev',
          sourceUrl: 'https://github.com/maya-chen',
          domains: ['Open Source', 'Web Infrastructure'],
        },
        {
          id: 'st_traceagent',
          name: 'TraceAgent',
          role: 'Founder',
          oneLiner: 'Autonomous trace debugger for production AI agents.',
          url: 'https://traceagent.dev',
          sourceUrl: 'https://x.com/mayabuilds',
          domains: ['Applied AI', 'Developer Tools'],
        },
      ],
      handle: 'maya-chen',
      bio: 'Full-stack AI & local-first builder.',
      skills: ['TypeScript', 'AI Agents', 'SQLite', 'Node.js'],
      domains: ['Open Source', 'Applied AI', 'Developer Tools'],
      projects: ['maya-chen/local-first-sync', 'maya-chen/agent-eval-kit'],
      scannedAt: nowUtc.toISOString(),
    };

    const cards: OpportunityCardDTO[] = [
      makeCard({
        id: 'opp_grant',
        title: 'Mozilla Builders Grant',
        category: 'grant',
        valueUsd: 50000,
        deadlineIso: '2026-12-20', // 5d left -> urgent_7d
        daysLeft: 5,
        matchScore: 96,
      }),
      makeCard({
        id: 'opp_credits',
        title: 'Cloudflare Workers AI Credits',
        organization: 'Cloudflare',
        category: 'startup_credits',
        valueUsd: 25000,
        deadlineIso: '2026-12-27', // 12d left -> two_weeks_14d
        daysLeft: 12,
        matchScore: 92,
      }),
      makeCard({
        id: 'opp_hack',
        title: 'Agentic Web Hackathon',
        organization: 'Devpost',
        category: 'hackathon',
        valueUsd: 15000,
        deadlineIso: '2027-01-05', // 21d left -> thirty_days_30d
        daysLeft: 21,
        matchScore: 90,
      }),
      makeCard({
        id: 'opp_rolling',
        title: 'Emergent Ventures Fellowship',
        organization: 'Emergent Ventures',
        category: 'fellowship',
        valueUsd: 20000,
        deadlineIso: null,
        isRolling: true,
        daysLeft: null,
        matchScore: 88,
      }),
      // Expired opportunity -> MUST be excluded defensively
      makeCard({
        id: 'opp_expired',
        title: 'Expired Grant',
        category: 'grant',
        valueUsd: 99000,
        deadlineIso: '2026-12-10',
        daysLeft: -5,
        matchScore: 99,
      }),
      // Undated non-rolling -> MUST be excluded defensively
      makeCard({
        id: 'opp_undated',
        title: 'Undated Bounty',
        category: 'bounty',
        valueUsd: 12000,
        deadlineIso: null,
        isRolling: false,
        daysLeft: null,
        matchScore: 97,
      }),
      // Hidden opportunity -> MUST be excluded defensively
      makeCard({
        id: 'opp_hidden',
        title: 'Hidden Grant',
        category: 'grant',
        valueUsd: 30000,
        deadlineIso: '2026-12-28',
        daysLeft: 13,
        hidden: true,
      }),
    ];

    const graph = buildWorkspaceGraph(profile, cards, nowUtc);
    const nodeIds = new Set(graph.nodes.map((n) => n.id));

    expect(graph.sources.length).toBe(2);
    expect(graph.entities.length).toBeGreaterThanOrEqual(4);
    expect(graph.opportunities.length).toBe(4);
    expect(graph.totalMatchedValueUsd).toBe(110000);

    // Zero expired, undated, or hidden opportunities in graph
    const oppIdsInGraph = graph.opportunities.map((o) => o.opportunityId);
    expect(oppIdsInGraph).not.toContain('opp_expired');
    expect(oppIdsInGraph).not.toContain('opp_undated');
    expect(oppIdsInGraph).not.toContain('opp_hidden');

    // Every edge must reference valid nodes with positive weight and reason
    expect(graph.edges.length).toBeGreaterThan(0);
    for (const edge of graph.edges) {
      expect(nodeIds.has(edge.from)).toBe(true);
      expect(nodeIds.has(edge.to)).toBe(true);
      expect(edge.weight).toBeGreaterThan(0);
      expect(edge.weight).toBeLessThanOrEqual(1);
      expect(edge.reason.length).toBeGreaterThan(0);
    }

    // Exact category totals and Quartz kind mapping
    const sumCategoryUsd = graph.totalsByCategory.reduce((s, c) => s + c.valueUsd, 0);
    expect(sumCategoryUsd).toBe(110000);
    for (const cat of graph.totalsByCategory) {
      expect(cat.quartzKind).toBe(CATEGORY_QUARTZ_KIND[cat.category]);
    }

    // Timeline invariants
    const timeline = buildFundingTimeline(cards, nowUtc);
    expect(timeline.openCount).toBe(4);
    expect(timeline.totalValueUsd).toBe(110000);
    expect(timeline.urgentCount).toBe(1);
    expect(timeline.rollingCount).toBe(1);
    expect(timeline.ticks.map((t) => t.opportunityId)).toEqual([
      'opp_grant',
      'opp_credits',
      'opp_hack',
      'opp_rolling',
    ]);
    const urgentBucket = timeline.buckets.find((b) => b.key === 'urgent_7d')!;
    expect(urgentBucket.count).toBe(1);
    expect(urgentBucket.valueUsd).toBe(50000);
    const rollingBucket = timeline.buckets.find((b) => b.key === 'rolling')!;
    expect(rollingBucket.count).toBe(1);
  });

  it('runs idempotent SQLite migrations safely on existing legacy databases', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidequest-mig-'));
    const dbPath = path.join(tmpDir, 'legacy.sqlite');

    try {
      // Simulate a pre-redesign SQLite DB without pending_urls_json / pending_scan_urls_json / workspace_messages
      const legacy = new DatabaseSync(dbPath);
      legacy.exec(`
        CREATE TABLE accounts (
          uid TEXT PRIMARY KEY,
          organization_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          user_email TEXT NOT NULL DEFAULT '',
          user_name TEXT NOT NULL DEFAULT '',
          org_name TEXT NOT NULL DEFAULT '',
          access_token_enc TEXT,
          refresh_token_enc TEXT,
          token_expires_at INTEGER NOT NULL DEFAULT 0,
          needs_reconnect INTEGER NOT NULL DEFAULT 0,
          profile_url TEXT,
          profile_json TEXT,
          preferences_json TEXT,
          monitors_json TEXT NOT NULL DEFAULT '[]',
          onboarded_at INTEGER,
          last_synced_at INTEGER,
          demo_credits_remaining INTEGER NOT NULL DEFAULT 850,
          demo_credits_limit INTEGER NOT NULL DEFAULT 1000,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE sessions (
          sid TEXT PRIMARY KEY,
          uid TEXT,
          oauth_state TEXT,
          code_verifier TEXT,
          pending_expires_at INTEGER,
          expires_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        );
        INSERT INTO accounts (uid, organization_id, user_id, created_at, updated_at)
        VALUES ('uid_legacy', 'org_1', 'usr_1', 1000, 1000);
      `);
      legacy.close();

      // Reopen via SidequestDatabase twice to prove idempotency
      const db1 = new SidequestDatabase(dbPath);
      db1.close();

      const db2 = new SidequestDatabase(dbPath);
      try {
        const accountCols = (
          db2.db.prepare('PRAGMA table_info(accounts)').all() as Array<{ name: string }>
        ).map((r) => r.name);
        const sessionCols = (
          db2.db.prepare('PRAGMA table_info(sessions)').all() as Array<{ name: string }>
        ).map((r) => r.name);
        const msgCols = (
          db2.db.prepare('PRAGMA table_info(workspace_messages)').all() as Array<{ name: string }>
        ).map((r) => r.name);

        expect(accountCols).toContain('pending_scan_urls_json');
        expect(sessionCols).toContain('pending_urls_json');
        expect(msgCols).toContain('intent');
        expect(msgCols).toContain('suggested_prompts_json');

        // Existing legacy row preserved and message persistence works
        expect(db2.getAccount('uid_legacy')?.uid).toBe('uid_legacy');
        db2.appendWorkspaceMessage('uid_legacy', {
          role: 'assistant',
          kind: 'assistant_note',
          text: 'Migrated cleanly',
        });
        expect(db2.listWorkspaceMessages('uid_legacy').length).toBe(1);
      } finally {
        db2.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('streams ordered SSE events on POST /api/workspace/scan/stream, extracts multi-source startups, and persists workspace state', async () => {
    const ctx = createApp({ config: makeTestConfig() });

    try {
      const agent = request.agent(ctx.app);

      // Prepare 3 URLs on Hero -> OAuth -> atomic handoff to /workspace?autostart=1
      await agent
        .post('/auth/context/prepare')
        .set('Origin', TEST_ORIGIN)
        .send({
          urls: [
            'github.com/maya-chen',
            'https://x.com/mayabuilds',
            'https://linkedin.com/in/maya-chen',
          ],
        })
        .expect(200);

      const startRes = await agent.get('/auth/context/start').expect(302);
      const cbRes = await agent.get(startRes.headers.location).expect(302);
      expect(cbRes.headers.location).toBe('/workspace?autostart=1');

      // Pre-scan state should expose pendingUrls
      const beforeState = await agent.get('/api/workspace/state').expect(200);
      expect(beforeState.body.pendingUrls.length).toBe(3);

      // Reject SSRF URL with JSON 400 BEFORE opening SSE stream
      const badSse = await agent
        .post('/api/workspace/scan/stream')
        .set('Origin', TEST_ORIGIN)
        .send({ urls: ['https://127.0.0.1/internal'] })
        .expect(400);
      expect(badSse.body.error.code).toBe('INVALID_URL');

      // Launch SSE scan consuming pending_scan_urls_json automatically
      const sseRes = await agent
        .post('/api/workspace/scan/stream')
        .set('Origin', TEST_ORIGIN)
        .send({})
        .expect(200);

      expect(sseRes.headers['content-type']).toContain('text/event-stream');
      const frames = parseSseFrames(sseRes.text);
      const types = frames.map((f) => f.event);

      expect(types[0]).toBe('scan_started');
      expect(types).toContain('step_update');
      expect(types).toContain('profile_ready');
      expect(types).toContain('opportunities_ready');
      expect(types).toContain('graph_ready');
      expect(types[types.length - 1]).toBe('scan_complete');

      // Verify strict event ordering
      expect(types.indexOf('scan_started')).toBeLessThan(types.indexOf('profile_ready'));
      expect(types.indexOf('profile_ready')).toBeLessThan(types.indexOf('opportunities_ready'));
      expect(types.indexOf('opportunities_ready')).toBeLessThan(types.indexOf('graph_ready'));
      expect(types.indexOf('graph_ready')).toBeLessThan(types.indexOf('scan_complete'));

      // Verify persisted hydrated state restores sources, startups, graph, timeline, messages, and cleared pendingUrls
      const afterState = await agent.get('/api/workspace/state').expect(200);
      expect(afterState.body.pendingUrls).toEqual([]);
      expect(afterState.body.profile.sources.length).toBe(3);
      const startupNames = afterState.body.profile.startups.map((s: { name: string }) => s.name);
      expect(startupNames).toContain('KiteSQL');
      expect(startupNames).toContain('TraceAgent');
      expect(afterState.body.opportunities.length).toBe(6);
      expect(afterState.body.totalMatchedValueUsd).toBeGreaterThan(0);
      expect(afterState.body.graph.sources.length).toBe(3);
      expect(afterState.body.graph.opportunities.length).toBe(6);
      expect(afterState.body.timeline.openCount).toBe(6);
      expect(afterState.body.readinessAudit.readinessScore).toBeGreaterThan(0);
      expect(afterState.body.shareCard.matchedCount).toBe(6);
      expect(afterState.body.upgradeNudge.shouldShow).toBe(false);
      expect(afterState.body.messages.length).toBeGreaterThanOrEqual(1);
      expect(afterState.body.suggestedPrompts.length).toBeGreaterThanOrEqual(2);

      // /api/workspace alias returns identical structure
      const aliasState = await agent.get('/api/workspace').expect(200);
      expect(aliasState.body.totalMatchedValueUsd).toBe(afterState.body.totalMatchedValueUsd);
    } finally {
      ctx.database.close();
    }
  });

  it('supports GET /api/workspace/scan/stream?autostart=1 for standard EventSource clients', async () => {
    const ctx = createApp({ config: makeTestConfig() });

    try {
      const agent = request.agent(ctx.app);
      await agent
        .post('/auth/context/prepare')
        .set('Origin', TEST_ORIGIN)
        .send({ urls: ['github.com/maya-chen'] })
        .expect(200);

      const start = await agent.get('/auth/context/start').expect(302);
      await agent.get(start.headers.location).expect(302);

      const sseRes = await agent.get('/api/workspace/scan/stream?autostart=1').expect(200);
      expect(sseRes.headers['content-type']).toContain('text/event-stream');
      const frames = parseSseFrames(sseRes.text);
      expect(frames[0]?.event).toBe('scan_started');
      expect(frames[frames.length - 1]?.event).toBe('scan_complete');
    } finally {
      ctx.database.close();
    }
  });

  it('routes POST /api/workspace/chat intents: SSRF URL guard, link merge, 0-credit filter, Deep Prep confirmation/cache/low-credits, and bounded discovery', async () => {
    const ctx = createApp({ config: makeTestConfig() });
    const demoClient = ctx.contextClient as DemoContextDevClient;

    try {
      const agent = await signInDemoAgent(ctx.app);

      // Initial single-source GitHub scan via POST /api/workspace/scan (wait: true)
      const initScan = await agent
        .post('/api/workspace/scan')
        .set('Origin', TEST_ORIGIN)
        .send({ urls: ['github.com/maya-chen'], wait: true })
        .expect(200);
      expect(initScan.body.status).toBe('completed');
      expect(initScan.body.state.profile.sources.length).toBe(1);

      // 1. SSRF URL pasted in chat -> 400 INVALID_URL with 0 scrapes
      const scrapesBeforeBad = demoClient.counters.scrapeCalls;
      const badChat = await agent
        .post('/api/workspace/chat')
        .set('Origin', TEST_ORIGIN)
        .send({ message: 'Please also scan https://169.254.169.254/latest/meta-data' })
        .expect(400);
      expect(badChat.body.error.code).toBe('INVALID_URL');
      expect(demoClient.counters.scrapeCalls).toBe(scrapesBeforeBad);

      const fileBad = await agent
        .post('/api/workspace/chat')
        .set('Origin', TEST_ORIGIN)
        .send({ message: 'Check file:///etc/passwd' })
        .expect(400);
      expect(fileBad.body.error.code).toBe('INVALID_URL');

      // 2. Zero-credit filter intent -> 0 upstream calls, 0 credits spent
      const scrapesBeforeFilter = demoClient.counters.scrapeCalls;
      const searchBeforeFilter = demoClient.counters.searchCalls;
      const filterRes = await agent
        .post('/api/workspace/chat')
        .set('Origin', TEST_ORIGIN)
        .send({ message: 'Only non-dilutive grants closing in 30 days' })
        .expect(200);

      expect(filterRes.body.intent).toBe('filter');
      expect(filterRes.body.creditsCost).toBe(0);
      expect(filterRes.body.creditsSpent).toBe(0);
      expect(filterRes.body.requiresConfirmation).toBe(false);
      expect(demoClient.counters.scrapeCalls).toBe(scrapesBeforeFilter);
      expect(demoClient.counters.searchCalls).toBe(searchBeforeFilter);
      expect(filterRes.body.filter.categories).toContain('grant');
      expect(filterRes.body.filter.maxDaysLeft).toBe(30);
      expect(filterRes.body.filter.matchedOpportunityIds.length).toBeGreaterThanOrEqual(2);
      expect(filterRes.body.filter.highlightedNodeIds.length).toBeGreaterThan(0);

      // 3. Paste valid X URL -> scrapes & merges TraceAgent into profile + updates graph
      const addLinkRes = await agent
        .post('/api/workspace/chat')
        .set('Origin', TEST_ORIGIN)
        .send({ message: 'Here is my X profile too: https://x.com/mayabuilds' })
        .expect(200);

      expect(addLinkRes.body.intent).toBe('add_links');
      expect(addLinkRes.body.profile.sources.length).toBe(2);
      expect(
        addLinkRes.body.profile.startups.some((s: { name: string }) => s.name === 'TraceAgent')
      ).toBe(true);
      expect(addLinkRes.body.graph.sources.length).toBe(2);
      expect(addLinkRes.body.suggestedPrompts.length).toBeGreaterThan(0);

      // 4. Deep Prep intent without confirmation -> requiresConfirmation=true, 0 upstream calls
      const targetOpp = addLinkRes.body.opportunities[0];
      const answersBeforePrep = demoClient.counters.answersCalls;
      const prepPromptRes = await agent
        .post('/api/workspace/chat')
        .set('Origin', TEST_ORIGIN)
        .send({ message: `Prep my application for ${targetOpp.title}`, opportunityId: targetOpp.id })
        .expect(200);

      expect(prepPromptRes.body.intent).toBe('deep_prep');
      expect(prepPromptRes.body.requiresConfirmation).toBe(true);
      expect(prepPromptRes.body.creditsCost).toBe(11);
      expect(prepPromptRes.body.creditsSpent).toBe(0);
      expect(prepPromptRes.body.confirmAction.canAfford).toBe(true);
      expect(demoClient.counters.answersCalls).toBe(answersBeforePrep);

      // 5. Confirm paid Fast Prep -> deducts 11 credits, returns full brief
      const creditsBeforePrep = prepPromptRes.body.usage.creditsRemaining;
      const prepConfirmedRes = await agent
        .post('/api/workspace/chat')
        .set('Origin', TEST_ORIGIN)
        .send({
          message: `Run Fast Prep for ${targetOpp.title}`,
          opportunityId: targetOpp.id,
          confirmPaidAction: true,
        })
        .expect(200);

      expect(prepConfirmedRes.body.intent).toBe('deep_prep');
      expect(prepConfirmedRes.body.requiresConfirmation).toBe(false);
      expect(prepConfirmedRes.body.creditsSpent).toBe(11);
      expect(prepConfirmedRes.body.prepBrief.mode).toBe('fast');
      expect(prepConfirmedRes.body.prepBrief.sections.fitAnalysis.verdict).toBeTruthy();
      expect(prepConfirmedRes.body.usage.creditsRemaining).toBe(creditsBeforePrep - 11);
      expect(demoClient.counters.answersCalls).toBe(answersBeforePrep + 1);

      // 6. Ask for same Deep Prep again -> served from SQLite cache at 0 credits!
      const prepCachedRes = await agent
        .post('/api/workspace/chat')
        .set('Origin', TEST_ORIGIN)
        .send({ message: `Show prep brief for ${targetOpp.title}`, opportunityId: targetOpp.id })
        .expect(200);

      expect(prepCachedRes.body.requiresConfirmation).toBe(false);
      expect(prepCachedRes.body.creditsCost).toBe(0);
      expect(prepCachedRes.body.creditsSpent).toBe(0);
      expect(prepCachedRes.body.prepBrief.id).toBe(prepConfirmedRes.body.prepBrief.id);
      expect(demoClient.counters.answersCalls).toBe(answersBeforePrep + 1);

      // 7. Low-credit guard on a different uncached opportunity (< 11 cr for fast prep)
      const secondOpp = addLinkRes.body.opportunities[1];
      await agent
        .post('/api/demo/credits')
        .set('Origin', TEST_ORIGIN)
        .send({ creditsRemaining: 5 })
        .expect(200);

      const lowWarnRes = await agent
        .post('/api/workspace/chat')
        .set('Origin', TEST_ORIGIN)
        .send({ message: 'Prep this', opportunityId: secondOpp.id })
        .expect(200);
      expect(lowWarnRes.body.requiresConfirmation).toBe(true);
      expect(lowWarnRes.body.confirmAction.canAfford).toBe(false);

      const lowBlockedRes = await agent
        .post('/api/workspace/chat')
        .set('Origin', TEST_ORIGIN)
        .send({ message: 'Prep this', opportunityId: secondOpp.id, confirmPaidAction: true })
        .expect(402);
      expect(lowBlockedRes.body.error.code).toBe('USAGE_EXCEEDED');

      // 8. Bounded targeted discovery (<= 5 scrapes + Deadline Gate drops expired candidate)
      const scrapesBeforeTargeted = demoClient.counters.scrapeCalls;
      const discoveryRes = await agent
        .post('/api/workspace/chat')
        .set('Origin', TEST_ORIGIN)
        .send({ message: 'Find GPU and cloud credits for my AI startup' })
        .expect(200);

      expect(discoveryRes.body.intent).toBe('targeted_discovery');
      expect(demoClient.counters.scrapeCalls - scrapesBeforeTargeted).toBeLessThanOrEqual(5);
      const allTitles: string[] = discoveryRes.body.opportunities.map(
        (o: { title: string }) => o.title
      );
      expect(allTitles.some((t) => t.includes('Expired'))).toBe(false);

      // Verify full conversation history is persisted in SQLite across refresh
      const stateAfter = await agent.get('/api/workspace/state').expect(200);
      expect(stateAfter.body.messages.length).toBeGreaterThanOrEqual(10);
    } finally {
      ctx.database.close();
    }
  });
});
